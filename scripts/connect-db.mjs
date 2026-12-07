#!/usr/bin/env node
/*
 * npm run db:connect
 * Connects GeM-Ready to a hosted Postgres (Supabase) without hand-editing the connection string.
 *  1. Takes the connection string already in .env.local (the one Supabase shows, with the
 *     [YOUR-DATABASE-PASSWORD] placeholder), or asks you to paste it.
 *  2. Asks for the database password with hidden typing: nothing is shown or printed.
 *  3. Writes the password into the string correctly encoded (an @ becomes %40 and so on).
 *  4. Connects, creates the gem_ready tables, and only then saves .env.local.
 * The password is never printed, logged or sent anywhere except to the database.
 *
 * Options: --env <file> (default .env.local). For tests, a password can be piped in on stdin.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { checkDatabaseUrl, connectPg, countsPg, describePg, migratePg, scrubSecrets } from "../src/lib/server/pg.ts";

const argEnv = process.argv.indexOf("--env");
const ENV_FILE = argEnv > -1 ? process.argv[argEnv + 1] : ".env.local";
const PLACEHOLDER = /\[YOUR-(?:DATABASE-)?PASSWORD\]/i;

/** One line from the keyboard, shown as typed (for the connection string, which has no password yet). */
function askVisible(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (a) => (rl.close(), resolve(a.trim()))));
}

/** One line from the keyboard with nothing echoed. Pasting works. Ctrl+C stops. */
function askHidden(question) {
  process.stdout.write(question);
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    // Piped in (tests): read the first line.
    return new Promise((resolve) => {
      let buf = "";
      stdin.setEncoding("utf8");
      stdin.on("data", (c) => (buf += c));
      stdin.on("end", () => (process.stdout.write("\n"), resolve(buf.split(/\r?\n/)[0])));
    });
  }
  return new Promise((resolve) => {
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(value);
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\nStopped. Nothing was changed.\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

/** The connection string with the password put in, encoded so any character is safe. */
function withPassword(template, password) {
  const scheme = template.slice(0, template.indexOf("://") + 3);
  const rest = template.slice(scheme.length);
  const end = rest.search(/[/?]/);
  const authority = end === -1 ? rest : rest.slice(0, end);
  const tail = end === -1 ? "" : rest.slice(end);
  const at = authority.lastIndexOf("@");
  const host = authority.slice(at + 1);
  const userinfo = at === -1 ? "" : authority.slice(0, at);
  const user = userinfo.includes(":") ? userinfo.slice(0, userinfo.indexOf(":")) : userinfo;
  return `${scheme}${user}:${encodeURIComponent(password)}@${host}${tail}`;
}

async function main() {
  if (!existsSync(ENV_FILE)) {
    writeFileSync(ENV_FILE, existsSync(".env.example") ? readFileSync(".env.example", "utf8") : "DATABASE_URL=\n");
  }
  const env = readFileSync(ENV_FILE, "utf8");
  const current = (env.match(/^DATABASE_URL=(.*)$/m)?.[1] ?? "").trim();

  // Keep the user name and host from what is there; a password already in it is replaced.
  let template = current;
  if (!/^postgres(ql)?:\/\/[^@\s]+@[^\s]+$/.test(template)) {
    console.log("In Supabase: open the project, press Connect, choose Session pooler, and copy the connection string.");
    template = await askVisible("Paste the connection string (with [YOUR-DATABASE-PASSWORD] still in it): ");
  }
  if (!/^postgres(ql)?:\/\//.test(template) || !template.includes("@")) {
    console.log("That does not look like a connection string. Nothing was changed.");
    process.exit(1);
  }
  const { host } = describePg(withPassword(template, "x"));
  console.log(`Database: ${host}`);

  const password = await askHidden("Database password (hidden, paste it and press Enter): ");
  if (!password) {
    console.log("No password given. Nothing was changed.");
    process.exit(1);
  }
  if (PLACEHOLDER.test(password) || (password.startsWith("[") && password.endsWith("]"))) {
    console.log("Paste only the password itself, without square brackets. Nothing was changed.");
    process.exit(1);
  }

  const url = withPassword(template, password);
  const problem = checkDatabaseUrl(url);
  if (problem) {
    console.log(problem + " Nothing was changed.");
    process.exit(1);
  }

  console.log("Connecting…");
  const sql = connectPg(url);
  try {
    const version = await migratePg(sql);
    const counts = await countsPg(sql);
    const { engine } = describePg(url);
    const next = env.match(/^DATABASE_URL=.*$/m) ? env.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=${url}`) : `${env.trimEnd()}\nDATABASE_URL=${url}\n`;
    writeFileSync(ENV_FILE, next);
    console.log(`Connected: ${engine}, schema version ${version}, ${counts.workspaces} workspace(s) stored.`);
    console.log(`Saved to ${ENV_FILE}${ENV_FILE === ".env.local" ? " (git ignores it)" : ""}. The running app switches over by itself.`);
  } catch (e) {
    const message = scrubSecrets(e instanceof Error ? e.message : String(e), url);
    console.log(`Could not connect: ${message}`);
    if (/password authentication failed/i.test(message)) console.log("The password was not accepted. Check it, or reset it in Supabase (Database settings, Reset password), and run this again.");
    console.log("Nothing was changed.");
    process.exitCode = 1;
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
}

main();
