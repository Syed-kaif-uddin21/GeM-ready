/*
 * GeM-Ready on a hosted Postgres (Supabase, Neon, or any Postgres 14+). Used when DATABASE_URL is set.
 * Same records and the same answers as the SQLite version in repo.ts.
 *
 * Safety on Supabase: the tables live in their own schema, gem_ready, which Supabase does not expose
 * through its public Data API (that serves the "public" schema), and row level security is switched on
 * with no policies, so the anon and authenticated roles get nothing even if the schema is exposed later.
 * Only this server, connecting with the database password, reads and writes them.
 *
 * Functions take the connection, so tests run them against PGlite (Postgres compiled to WebAssembly).
 */
import postgres, { type Sql } from "postgres";
import type { CompanyProfile, TenderSpec, VaultDocument } from "../types";
import type { PaymentOrder } from "../paymentGuard";
import type { AuditRun, CatalogData, WorkspaceState } from "./repo";

const TABLES = [
  "meta",
  "workspaces",
  "company_profiles",
  "vault_documents",
  "tenders",
  "bid_unlocks",
  "payment_orders",
  "audit_runs",
  "reference_tenders",
  "seed_defaults",
  "regulatory_sources",
  "rbi_bank_rates",
  "user_profiles",
  "companies",
  "company_memberships",
  "security_audit_logs",
];

/* Each entry upgrades the schema by one version. Never edit a shipped entry; add a new one. */
const PG_MIGRATIONS: string[][] = [
  [
    `create table gem_ready.workspaces (
       id text primary key,
       selected_tender_id text,
       generated_tender_ids jsonb not null default '{}',
       saved_at text not null,
       created_at timestamptz not null default now(),
       updated_at timestamptz not null default now()
     )`,
    `create table gem_ready.company_profiles (
       workspace_id text primary key references gem_ready.workspaces(id) on delete cascade,
       legal_name text not null,
       pan text,
       gstin text,
       udyam_number text,
       seller_type text,
       data jsonb not null,
       updated_at timestamptz not null default now()
     )`,
    `create table gem_ready.vault_documents (
       workspace_id text not null references gem_ready.workspaces(id) on delete cascade,
       id text not null,
       position integer not null,
       doc_type text not null,
       title text,
       issue_date text,
       expiry_date text,
       data jsonb not null,
       primary key (workspace_id, id)
     )`,
    `create index vault_documents_expiry on gem_ready.vault_documents (workspace_id, expiry_date)`,
    `create table gem_ready.tenders (
       workspace_id text not null references gem_ready.workspaces(id) on delete cascade,
       id text not null,
       position integer not null,
       gem_bid_number text,
       buyer_name text,
       bid_end_date text,
       file_name text,
       data jsonb not null,
       primary key (workspace_id, id)
     )`,
    `create table gem_ready.payment_orders (
       workspace_id text not null references gem_ready.workspaces(id) on delete cascade,
       id text not null,
       position integer not null,
       tender_id text,
       contract text,
       buyer_name text,
       buyer_kind text,
       amount_inr double precision,
       delivered_on text,
       crac_on text,
       data jsonb not null,
       primary key (workspace_id, id)
     )`,
    `create index payment_orders_crac on gem_ready.payment_orders (workspace_id, crac_on)`,
    `create table gem_ready.audit_runs (
       id bigint generated always as identity primary key,
       workspace_id text not null references gem_ready.workspaces(id) on delete cascade,
       tender_id text not null,
       gem_bid_number text,
       verdict text not null,
       pass_count integer not null,
       fail_count integer not null,
       verify_count integer not null,
       run_at text not null
     )`,
    `create index audit_runs_ws on gem_ready.audit_runs (workspace_id, run_at)`,
    ...["workspaces", "company_profiles", "vault_documents", "tenders", "payment_orders", "audit_runs"].map(
      (t) => `alter table gem_ready.${t} enable row level security`
    ),
    // Supabase's API roles. Absent on plain Postgres, so only touched where they exist.
    `do $$
     declare r text;
     begin
       foreach r in array array['anon', 'authenticated'] loop
         if exists (select 1 from pg_roles where rolname = r) then
           execute format('revoke all on all tables in schema gem_ready from %I', r);
           execute format('revoke usage on schema gem_ready from %I', r);
         end if;
       end loop;
     end $$`,
  ],
  [
    `alter table gem_ready.workspaces add column if not exists unlocked_tender_ids jsonb not null default '{}'`,
    `alter table gem_ready.workspaces add column if not exists pro_unlocked boolean not null default false`,
    `create table if not exists gem_ready.bid_unlocks (
       workspace_id text not null references gem_ready.workspaces(id) on delete cascade,
       tender_id text not null,
       tier text not null check (tier in ('bid_299', 'pro_1999')),
       amount_inr integer not null,
       unlocked_at timestamptz not null default now(),
       primary key (workspace_id, tender_id)
     )`,
    `create table if not exists gem_ready.reference_tenders (
       id text primary key,
       position integer not null,
       gem_bid_number text not null,
       buyer_name text not null,
       bid_end_date text not null,
       pdf_url text not null,
       data jsonb not null,
       updated_at timestamptz not null default now()
     )`,
    `create table if not exists gem_ready.seed_defaults (
       key text primary key,
       category text not null,
       data jsonb not null,
       updated_at timestamptz not null default now()
     )`,
    `create table if not exists gem_ready.regulatory_sources (
       key text primary key,
       title text not null,
       url text not null
     )`,
    `create table if not exists gem_ready.rbi_bank_rates (
       effective_from text primary key,
       rate_pct double precision not null,
       source_key text references gem_ready.regulatory_sources(key),
       source_title text not null,
       source_url text not null
     )`,
    ...["bid_unlocks", "reference_tenders", "seed_defaults", "regulatory_sources", "rbi_bank_rates"].map(
      (t) => `alter table gem_ready.${t} enable row level security`
    ),
    `do $$
     declare r text;
     begin
       foreach r in array array['anon', 'authenticated'] loop
         if exists (select 1 from pg_roles where rolname = r) then
           execute format('revoke all on all tables in schema gem_ready from %I', r);
           execute format('revoke usage on schema gem_ready from %I', r);
         end if;
       end loop;
     end $$`,
  ],
  [
    `alter table gem_ready.vault_documents
       add column if not exists storage_bucket text,
       add column if not exists storage_path text,
       add column if not exists mime_type text,
       add column if not exists file_size_kb integer,
       add column if not exists extracted_text text`,
  ],
  [
    `create table if not exists gem_ready.user_profiles (
       user_id uuid primary key,
       email text not null,
       full_name text,
       avatar_url text,
       created_at timestamptz not null default now(),
       updated_at timestamptz not null default now()
     )`,
    `create table if not exists gem_ready.companies (
       id uuid primary key default gen_random_uuid(),
       legal_name text not null,
       pan text not null,
       gstin text not null,
       udyam_number text,
       seller_type text not null check (seller_type in ('manufacturer', 'reseller')),
       created_by uuid,
       created_at timestamptz not null default now(),
       updated_at timestamptz not null default now()
     )`,
    `create table if not exists gem_ready.company_memberships (
       id uuid primary key default gen_random_uuid(),
       company_id uuid not null references gem_ready.companies(id) on delete cascade,
       user_id uuid not null,
       role text not null check (role in ('owner', 'admin', 'compliance_officer', 'finance_guard', 'viewer')),
       job_title text,
       custom_permissions jsonb not null default '{}',
       status text not null default 'active' check (status in ('active', 'suspended')),
       invited_by uuid,
       created_at timestamptz not null default now(),
       updated_at timestamptz not null default now(),
       unique (company_id, user_id)
     )`,
    `create index if not exists company_memberships_user_idx on gem_ready.company_memberships (user_id, status)`,
    `create table if not exists gem_ready.company_invitations (
       id uuid primary key default gen_random_uuid(),
       company_id uuid not null references gem_ready.companies(id) on delete cascade,
       invitee_email text not null,
       role text not null check (role in ('admin', 'compliance_officer', 'finance_guard', 'viewer')),
       job_title text,
       custom_permissions jsonb not null default '{}',
       token_hash text not null unique,
       invited_by uuid not null,
       expires_at timestamptz not null,
       accepted_at timestamptz,
       revoked_at timestamptz,
       created_at timestamptz not null default now()
     )`,
    `create index if not exists company_invitations_email_idx on gem_ready.company_invitations (lower(invitee_email))`,
    `create table if not exists gem_ready.security_audit_logs (
       id bigint generated always as identity primary key,
       company_id uuid references gem_ready.companies(id) on delete set null,
       actor_user_id uuid,
       action text not null,
       target_type text,
       target_id text,
       metadata jsonb not null default '{}',
       ip_hash text,
       created_at timestamptz not null default now()
     )`,
    `create index if not exists security_audit_logs_company_idx on gem_ready.security_audit_logs (company_id, created_at desc)`,
    `alter table gem_ready.workspaces
       add column if not exists company_id uuid references gem_ready.companies(id) on delete cascade,
       add column if not exists created_by uuid`,
    `create index if not exists workspaces_company_idx on gem_ready.workspaces (company_id)`,
    `create or replace function gem_ready.try_uuid(p text)
     returns uuid language plpgsql immutable as $$
     begin return p::uuid; exception when invalid_text_representation then return null; end; $$`,
    `create or replace function gem_ready.guard_last_owner()
     returns trigger language plpgsql as $$
     declare remaining integer;
     begin
       if tg_op = 'DELETE' and not exists (select 1 from gem_ready.companies where id = old.company_id) then
         return old;
       end if;
       if (tg_op = 'DELETE' and old.role = 'owner' and old.status = 'active')
          or (tg_op = 'UPDATE' and old.role = 'owner' and old.status = 'active' and (new.role <> 'owner' or new.status <> 'active')) then
         select count(*) into remaining from gem_ready.company_memberships
         where company_id = old.company_id and user_id <> old.user_id and role = 'owner' and status = 'active';
         if remaining = 0 then
           raise exception 'cannot remove or demote the last active company owner';
         end if;
       end if;
       return coalesce(new, old);
     end; $$`,
    `drop trigger if exists trg_guard_last_owner on gem_ready.company_memberships`,
    `create trigger trg_guard_last_owner before update or delete on gem_ready.company_memberships
       for each row execute function gem_ready.guard_last_owner()`,
    ...TABLES.map((t) => `alter table gem_ready.${t} enable row level security`),
    `do $$
     declare r text;
     begin
       foreach r in array array['anon', 'authenticated'] loop
         if exists (select 1 from pg_roles where rolname = r) then
           execute format('revoke all on all tables in schema gem_ready from %I', r);
           execute format('revoke usage on schema gem_ready from %I', r);
         end if;
       end loop;
     end $$`,
  ],
  [
    // Migration 4: Remove team invitations and last-owner multi-user trigger
    `drop table if exists gem_ready.company_invitations`,
    `drop trigger if exists trg_guard_last_owner on gem_ready.company_memberships`,
    `drop function if exists gem_ready.guard_last_owner()`,
  ],
];

export const PG_SCHEMA_VERSION = PG_MIGRATIONS.length;

/**
 * Catches the usual mistakes made when pasting a connection string, before connecting, and says what to
 * fix in plain words. The messages never contain the password or any part of it.
 */
export function checkDatabaseUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "DATABASE_URL is not a valid connection string. Copy it again from Supabase (Connect, Session pooler).";
  }
  if (!/^postgres(ql)?:$/.test(u.protocol)) return "DATABASE_URL should start with postgresql://";
  let pw = u.password;
  try {
    pw = decodeURIComponent(pw);
  } catch {
    return "The password part of DATABASE_URL has a % that is not followed by two hex digits. Write % as %25.";
  }
  if (/YOUR-(DATABASE-)?PASSWORD/i.test(pw)) return "Put your database password in place of [YOUR-DATABASE-PASSWORD] in DATABASE_URL.";
  if (pw.startsWith("[") && pw.endsWith("]")) return "Remove the square brackets around the password in DATABASE_URL: they were part of the placeholder.";
  if (u.hostname.includes("%40") || u.hostname.includes("@"))
    return "DATABASE_URL has an @ in the wrong place. Keep the @ just before the host (…@aws-0-….pooler.supabase.com) and write any @ inside the password as %40.";
  if (!pw) return "DATABASE_URL has no password. Put your database password after the user name and a colon.";
  return null;
}

/** An error message with the connection string's password (in any spelling) and user name taken out. */
export function scrubSecrets(message: string, url: string): string {
  let out = message;
  try {
    const u = new URL(url);
    const secrets = new Set<string>();
    for (const x of [u.password, u.username]) {
      if (!x) continue;
      secrets.add(x);
      try {
        secrets.add(decodeURIComponent(x));
      } catch {}
    }
    for (const x of [...secrets].filter((x) => x.length >= 3).sort((a, b) => b.length - a.length)) out = out.split(x).join("***");
    // A host that swallowed part of the password (an @ in the wrong place) is not shown either.
    if (u.hostname.includes("%40") || u.hostname.includes("@")) out = out.split(u.hostname).join("(host)").split(decodeURIComponent(u.hostname)).join("(host)");
  } catch {}
  return out.replace(/postgres(ql)?:\/\/\S+/g, "postgresql://***");
}

/** A connection pool set up for hosted Postgres and for Supabase's poolers (ports 5432 and 6543). */
export function connectPg(url: string): Sql {
  const u = new URL(url);
  const local = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(u.hostname);
  const sslmode = u.searchParams.get("sslmode");
  return postgres(url, {
    ssl: sslmode === "disable" || (local && !sslmode) ? false : "require",
    prepare: false, // works through both Supabase poolers (session 5432, transaction 6543)
    max_pipeline: u.port === "6543" ? 1 : 100, // older Supavisor hangs on pipelined queries in transaction mode
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    query_timeout: 20,
    onnotice: () => {},
    transform: { undefined: null },
  });
}

/** What to show for the connection. The host only, never the user name or password. */
export function describePg(url: string): { engine: string; host: string } {
  const host = new URL(url).hostname;
  const engine = /supabase\.(co|com)$/.test(host) ? "Postgres (Supabase)" : /neon\.tech$/.test(host) ? "Postgres (Neon)" : "Postgres";
  return { engine, host };
}

/** Brings the schema up to date in one transaction. Two servers starting at once wait for each other. */
export async function migratePg(sql: Sql): Promise<number> {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(724063101)`;
    await tx.unsafe("create schema if not exists gem_ready");
    await tx.unsafe("create table if not exists gem_ready.meta (key text primary key, value text not null)");
    const [row] = await tx<{ value: string }[]>`select value from gem_ready.meta where key = 'schema_version'`;
    let v = row ? Number(row.value) : 0;
    while (v < PG_MIGRATIONS.length) {
      for (const stmt of PG_MIGRATIONS[v]) await tx.unsafe(stmt);
      v += 1;
      await tx`insert into gem_ready.meta (key, value) values ('schema_version', ${String(v)})
               on conflict (key) do update set value = excluded.value`;
    }
    return v;
  });
}

/* Values for typed columns. A half-filled form gives NULL instead of failing the save. */
const txt = (x: unknown): string | null => (x == null || x === "" ? null : String(x));
const num = (x: unknown): number | null => {
  if (x == null || x === "") return null;
  const n = typeof x === "number" ? x : Number(x);
  return Number.isFinite(n) ? n : null;
};

/**
 * A record for a jsonb column. The driver encodes jsonb itself, so it is given the value, not a string
 * (a string would be stored as one quoted JSON string). The round trip drops undefined fields first.
 */
const asJson = (sql: Pick<Sql, "json">, x: unknown) => sql.json(JSON.parse(JSON.stringify(x ?? null)));

export async function loadWorkspacePg(sql: Sql, ws: string): Promise<WorkspaceState | null> {
  // One snapshot, so a save running at the same time is seen whole or not at all.
  return sql.begin("isolation level repeatable read read only", async (tx) => {
    const [w] = await tx<{
      selected_tender_id: string | null;
      generated_tender_ids: Record<string, boolean>;
      unlocked_tender_ids: Record<string, boolean>;
      pro_unlocked: boolean;
      saved_at: string;
    }[]>`
      select selected_tender_id, generated_tender_ids, unlocked_tender_ids, pro_unlocked, saved_at
      from gem_ready.workspaces where id = ${ws}`;
    if (!w) return null;
    const [company] = await tx<{ data: CompanyProfile }[]>`select data from gem_ready.company_profiles where workspace_id = ${ws}`;
    if (!company) return null;
    const vault = await tx<{ data: VaultDocument }[]>`select data from gem_ready.vault_documents where workspace_id = ${ws} order by position`;
    const tenders = await tx<{ data: TenderSpec }[]>`select data from gem_ready.tenders where workspace_id = ${ws} order by position`;
    const orders = await tx<{ data: PaymentOrder }[]>`select data from gem_ready.payment_orders where workspace_id = ${ws} order by position`;
    return {
      company: company.data,
      vaultDocs: vault.map((r) => r.data),
      uploadedTenders: tenders.map((r) => r.data),
      orders: orders.map((r) => r.data),
      generatedTenderIds: w.generated_tender_ids ?? {},
      unlockedTenderIds: w.unlocked_tender_ids ?? {},
      proUnlocked: Boolean(w.pro_unlocked),
      selectedTenderId: w.selected_tender_id ?? undefined,
      savedAt: w.saved_at,
    };
  });
}

/** Saves the whole workspace in one transaction: records the client no longer has are removed. */
export async function saveWorkspacePg(sql: Sql, ws: string, s: WorkspaceState): Promise<void> {
  const c = s.company;
  await sql.begin(async (tx) => {
    await tx`
      insert into gem_ready.workspaces (id, selected_tender_id, generated_tender_ids, unlocked_tender_ids, pro_unlocked, saved_at)
      values (${ws}, ${txt(s.selectedTenderId)}, ${tx.json(s.generatedTenderIds ?? {})}, ${tx.json(s.unlockedTenderIds ?? {})}, ${Boolean(s.proUnlocked)}, ${s.savedAt})
      on conflict (id) do update set selected_tender_id = excluded.selected_tender_id,
        generated_tender_ids = excluded.generated_tender_ids, unlocked_tender_ids = excluded.unlocked_tender_ids,
        pro_unlocked = excluded.pro_unlocked, saved_at = excluded.saved_at, updated_at = now()`;
    await tx`
      insert into gem_ready.company_profiles (workspace_id, legal_name, pan, gstin, udyam_number, seller_type, data)
      values (${ws}, ${c.legal_name}, ${txt(c.pan)}, ${txt(c.gstin)}, ${txt(c.udyam_number)}, ${txt(c.seller_type)}, ${asJson(tx, c)})
      on conflict (workspace_id) do update set legal_name = excluded.legal_name, pan = excluded.pan, gstin = excluded.gstin,
        udyam_number = excluded.udyam_number, seller_type = excluded.seller_type, data = excluded.data, updated_at = now()`;

    await tx`delete from gem_ready.vault_documents where workspace_id = ${ws}`;
    await tx`delete from gem_ready.tenders where workspace_id = ${ws}`;
    await tx`delete from gem_ready.payment_orders where workspace_id = ${ws}`;
    await tx`delete from gem_ready.bid_unlocks where workspace_id = ${ws}`;

    const unlocks = Object.entries(s.unlockedTenderIds ?? {})
      .filter(([, v]) => Boolean(v))
      .map(([tender_id]) => ({ workspace_id: ws, tender_id, tier: "bid_299", amount_inr: 299 }));
    if (s.proUnlocked) {
      unlocks.push({ workspace_id: ws, tender_id: "__pro__", tier: "pro_1999", amount_inr: 1999 });
    }
    if (unlocks.length) await tx`insert into gem_ready.bid_unlocks ${tx(unlocks)}`;

    const vault = s.vaultDocs.map((d, i) => ({
      workspace_id: ws,
      id: d.id,
      position: i,
      doc_type: txt(d.doc_type),
      title: txt(d.title),
      issue_date: txt(d.issue_date),
      expiry_date: txt(d.expiry_date),
      storage_bucket: txt(d.storage_bucket),
      storage_path: txt(d.storage_path),
      mime_type: txt(d.mime),
      file_size_kb: num(d.file_size_kb),
      extracted_text: txt(d.extracted_text),
      data: asJson(tx, d),
    }));
    if (vault.length) await tx`insert into gem_ready.vault_documents ${tx(vault)}`;

    const tenders = s.uploadedTenders.map((t, i) => ({
      workspace_id: ws, id: t.id, position: i, gem_bid_number: txt(t.gem_bid_number), buyer_name: txt(t.buyer_name),
      bid_end_date: txt(t.bid_end_date), file_name: txt(t.file_name), data: asJson(tx, t),
    }));
    if (tenders.length) await tx`insert into gem_ready.tenders ${tx(tenders)}`;

    const orders = (s.orders ?? []).map((o, i) => ({
      workspace_id: ws, id: o.id, position: i, tender_id: txt(o.tenderId), contract: txt(o.contract), buyer_name: txt(o.buyerName),
      buyer_kind: txt(o.buyer), amount_inr: num(o.amountInr), delivered_on: txt(o.deliveredOn), crac_on: txt(o.cracOn),
      data: asJson(tx, o),
    }));
    if (orders.length) await tx`insert into gem_ready.payment_orders ${tx(orders)}`;
  });
}

export async function deleteWorkspacePg(sql: Sql, ws: string): Promise<void> {
  await sql`delete from gem_ready.workspaces where id = ${ws}`;
}

export async function recordAuditRunPg(sql: Sql, ws: string, r: AuditRun): Promise<void> {
  await sql`
    insert into gem_ready.audit_runs (workspace_id, tender_id, gem_bid_number, verdict, pass_count, fail_count, verify_count, run_at)
    values (${ws}, ${r.tenderId}, ${txt(r.gemBidNumber)}, ${r.verdict}, ${num(r.passCount) ?? 0}, ${num(r.failCount) ?? 0}, ${num(r.verifyCount) ?? 0}, ${r.runAt})`;
}

export async function listAuditRunsPg(sql: Sql, ws: string, limit = 50): Promise<AuditRun[]> {
  const rows = await sql<
    { tender_id: string; gem_bid_number: string; verdict: string; pass_count: number; fail_count: number; verify_count: number; run_at: string }[]
  >`select tender_id, gem_bid_number, verdict, pass_count, fail_count, verify_count, run_at
    from gem_ready.audit_runs where workspace_id = ${ws} order by run_at desc, id desc limit ${limit}`;
  return rows.map((r) => ({
    tenderId: r.tender_id,
    gemBidNumber: r.gem_bid_number,
    verdict: r.verdict,
    passCount: r.pass_count,
    failCount: r.fail_count,
    verifyCount: r.verify_count,
    runAt: r.run_at,
  }));
}

/** Certificates expiring within `withinDays` (or already expired) and orders not marked paid. */
export async function attentionPg(sql: Sql, ws: string, todayISO: string, withinDays = 30) {
  // A date typed in a bad format is skipped instead of failing the whole query.
  const expiring = await sql<{ id: string; doc_type: string; title: string; expiry_date: string }[]>`
    select id, doc_type, title, expiry_date from gem_ready.vault_documents
    where workspace_id = ${ws}
      and (case when expiry_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then expiry_date::date end) <= ${todayISO}::date + ${withinDays}::int
    order by expiry_date, position`;
  const unpaid = await sql<{ id: string; contract: string; buyer_name: string; amount_inr: number; crac_on: string; days_since_crac: number | null }[]>`
    select id, contract, buyer_name, amount_inr, crac_on,
      (case when crac_on ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then ${todayISO}::date - crac_on::date end) as days_since_crac
    from gem_ready.payment_orders
    where workspace_id = ${ws} and coalesce(data->>'paidOn', '') = ''
    order by crac_on, position`;
  return { expiring: [...expiring], unpaid: [...unpaid] };
}

export async function countsPg(sql: Sql) {
  const [r] = await sql<{ workspaces: number; vault_documents: number; tenders: number; bid_unlocks: number; payment_orders: number; audit_runs: number }[]>`
    select (select count(*) from gem_ready.workspaces)::int as workspaces,
           (select count(*) from gem_ready.vault_documents)::int as vault_documents,
           (select count(*) from gem_ready.tenders)::int as tenders,
           (select count(*) from gem_ready.bid_unlocks)::int as bid_unlocks,
           (select count(*) from gem_ready.payment_orders)::int as payment_orders,
           (select count(*) from gem_ready.audit_runs)::int as audit_runs`;
  return { ...r };
}

export async function loadCatalogPg(sql: Sql): Promise<CatalogData | null> {
  const refTenders = (
    await sql<{ data: TenderSpec }[]>`select data from gem_ready.reference_tenders order by position`
  ).map((r) => r.data);
  const defaults = await sql<{ key: string; data: unknown }[]>`select key, data from gem_ready.seed_defaults`;
  const srcRows = await sql<{ key: string; title: string; url: string }[]>`select key, title, url from gem_ready.regulatory_sources`;
  const rateRows = await sql<{ effective_from: string; rate_pct: number; source_title: string; source_url: string }[]>`
    select effective_from, rate_pct, source_title, source_url from gem_ready.rbi_bank_rates order by effective_from`;

  if (!refTenders.length && !defaults.length) return null;
  const defMap = Object.fromEntries(defaults.map((d) => [d.key, d.data]));
  return {
    initialCompany: (defMap.initial_company as CompanyProfile | undefined) ?? null,
    initialVaultDocs: (defMap.initial_vault_docs as VaultDocument[] | undefined) ?? null,
    sampleTenders: refTenders,
    bankRates: rateRows.map((r) => ({
      from: r.effective_from,
      rate: r.rate_pct,
      src: { t: r.source_title, u: r.source_url },
    })),
    sources: Object.fromEntries(srcRows.map((s) => [s.key, { t: s.title, u: s.url }])),
  };
}

export async function listVaultDocsPg(sql: Sql, ws: string): Promise<VaultDocument[]> {
  const rows = await sql<{ data: VaultDocument }[]>`
    select data from gem_ready.vault_documents where workspace_id = ${ws} order by position`;
  return rows.map((r) => r.data);
}

export async function deleteVaultDocPg(sql: Sql, ws: string, docId: string): Promise<VaultDocument | null> {
  const [row] = await sql<{ data: VaultDocument }[]>`
    delete from gem_ready.vault_documents where workspace_id = ${ws} and id = ${docId} returning data`;
  return row ? row.data : null;
}

export async function seedVaultDocsPg(
  sql: Sql,
  ws: string,
  fallbackCompany: CompanyProfile,
  sampleDocs: VaultDocument[]
): Promise<VaultDocument[]> {
  const now = new Date().toISOString();
  const cat = await loadCatalogPg(sql);
  const docs = cat?.initialVaultDocs?.length ? cat.initialVaultDocs : sampleDocs;
  const company = cat?.initialCompany ?? fallbackCompany;
  const existing = await loadWorkspacePg(sql, ws);
  await saveWorkspacePg(sql, ws, {
    company: existing?.company ?? company,
    vaultDocs: docs,
    uploadedTenders: existing?.uploadedTenders ?? [],
    generatedTenderIds: existing?.generatedTenderIds ?? {},
    unlockedTenderIds: existing?.unlockedTenderIds ?? {},
    proUnlocked: existing?.proUnlocked ?? false,
    selectedTenderId: existing?.selectedTenderId,
    orders: existing?.orders ?? [],
    savedAt: now,
  });
  return listVaultDocsPg(sql, ws);
}
