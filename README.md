# GeM-Ready

A pre-bid check for micro and small sellers on India's Government e-Marketplace (GeM).
Upload a GeM bid PDF and GeM-Ready reads its requirements, checks them against your
documents, cites the bid page for every result, and builds the document packet in the
order the bid asks for. Explanations are in English, Kannada and Hindi.

**Prototype.** It has not been tested with sellers yet. Your records are kept in the browser and,
in the app's database: a local SQLite file, or a hosted Postgres such as Supabase (see [Database](#database)).

## What works

| Screen | What it really does |
| --- | --- |
| **New Bid** | Reads the text of every page of a bid PDF (pdfjs) and finds: bid number, end date, validity, EMD and the "EMD required: No" case, OEM-only EMD exemption and trader exclusions in the buyer's ATC, minimum turnover and MSE relaxation, GeM's MSE experience/turnover exemption, years of experience, past-performance %, value of one similar order, ISO 9001 and its validity window, UDIN, NIC codes, declarations (with annexure letter), packet order and size limit. On GeM's own bilingual bid layout it also reads GeM's "Document required from seller" list, OEM average turnover, ePBG % and months, MSE and Make in India purchase preference, type of bid, and past orders asked as a % of the estimated value. Each value comes with its page and sentence. Anything not found is marked **not found** for you to type in before the audit runs. Nothing is guessed. |
| **Audit** | Nine fixed rules (not AI): GSTIN check digit and PAN/GSTIN match, Udyam NIC, EMD exemption (FAIL for a reseller when the ATC limits it to OEMs; VERIFY for a reseller even without that clause, citing *Glomet Corp LLP v. Union of India*, Delhi HC, 9 May 2025), turnover with MSE relaxation (and GeM's separate OEM turnover: VERIFY with the question to ask the buyer when you fall short), CA UDIN, experience and past order, certificate valid through bid end **plus** the validity period, declarations, packet size. A value that could not be read gives VERIFY, never a silent PASS. The PDF opens beside the results at the cited page. |
| **Vault** | Upload or drop a certificate PDF. Its text is read for type, dates, PAN, GSTIN, Udyam number, UDIN, NIC codes, enterprise type, turnover (average of the yearly figures), order value and buyer. You check every value before saving, with warnings when it differs from your profile. Offline checks: GSTIN check digit, GST state code, PAN holder type. "Add renewal reminder" downloads a calendar file for 30 days before expiry. "Copy CRAC request email" copies a draft for you to send yourself. |
| **Packet** | Merges your real uploaded files (PDF pages, or photos placed on A4) in the bid's order, with a cover index of page ranges, draft declarations (bid security, non-blacklisting, Make in India with Class-I / Class-II / Non-local worked out from your local-content %), a footer on every page, and the real size against the bid's limit. A missing file gets a marked placeholder page and is listed before you download. |
| **Payment** | After you win. "If you win this bid" shows what the bid ties up or offers after an award: ePBG % and months (in rupees on your order value), MSE and Make in India purchase preference. Then each order you win is tracked from delivery to payment, in a list showing which are waiting and how much MSMED interest is owed in total. An order can be linked to the bid it was won from, which fills in the item, buyer and bid terms. Add the date you were paid and the clocks stop there; if the payment came after the MSMED limit, the reminder becomes an interest claim. For each order: GeM's 10-day rule from CRAC (Ministry of Finance OM, 3 Jul 2020), the MSMED Act 45-day limit from delivery (s.2(a), s.15), compound interest at 3 × the RBI Bank Rate in force when interest starts (s.16; rate history from Aug 2026), whether you can claim it (micro/small, not a trader, Udyam before the order), and the escalation steps for this buyer type, fastest first: reminder, GeM incident, Form MSME-1, s.43B(h), TReDS, MSME ODR portal. It drafts the reminder and the ODR summary for you to copy and send yourself, and downloads the three deadlines as a calendar file. Every rule links its source. Estimates, not legal advice. |
| **Storage** | Your profile, certificates, bids read and payment orders are saved in this browser first (localStorage), then copied to the app's database (local SQLite, or hosted Postgres when `DATABASE_URL` is set) half a second after each change. On the next visit the newer copy wins, so clearing the browser does not lose your work. The uploaded PDFs themselves stay in this browser (IndexedDB). The header shows where your work is saved (*Database*, *This browser* or *Not saved*); the account menu shows your workspace and the bids you audited, newest first. *Reset demo data* clears both copies. |

GeM-Ready does **not** set prices, submit bids or sign anything. You review the packet,
sign the declarations (letterhead or DSC) and upload on GeM yourself. It does not scrape
the GeM portal.

## Not built yet

- OCR: scanned bids and photos of certificates have no text to read, so you type the details.
- Accounts. The database has no login yet: a workspace is a random id kept in your browser, so another browser starts a new workspace and sync across devices does not work yet.
- Payments: the plan prices on the Packet screen are not charged.
- Payment guard: English only, and the GeM incident's own response timers are not tracked yet.

## Tested on real bids

[docs/demo](docs/demo/README.md) walks through the app on two real, already-closed GeM bids (HMT Machine Tools and IIT Kanpur), screen by screen. The PDFs are not in this repo; their public URLs are listed there.

## The two sample bids

`public/samples/*.pdf` are **made up** for the demo. Every page says so. The organisation
names are only there to look like a real bid; those organisations did not issue them.
Rebuild them with `npm run samples`.

## Database

Two engines answer the same API, so the app works the same on either:

- **Local SQLite** (default): `npm run dev` uses Node's built-in `node:sqlite`, so nothing extra to install (needs Node 22.13 or newer). It is one file, `data/gem-ready.sqlite`, which git ignores.
- **Hosted Postgres** when `DATABASE_URL` is set: Supabase, Neon or any Postgres 14+. Tables are created on first start in their own schema, `gem_ready`. Supabase's public Data API serves only the `public` schema by default, and row level security is on with no policies, so the tables are reachable only through this app's server, which connects with the database password.

### Use Supabase

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard). Pick the region nearest your sellers (for India, Mumbai) and keep the database password you set. The app does not use Supabase's Data API, so you can switch it off when creating the project.
2. Press **Connect** and copy the **Session pooler** connection string. Supabase recommends it for IPv4 networks; the direct connection needs IPv6.
3. Run `npm run db:connect`, paste the connection string when asked (with `[YOUR-DATABASE-PASSWORD]` still in it), then the password. The password is typed hidden and written in correctly encoded (an `@` becomes `%40`). The command connects, creates the tables, and only then saves `.env.local`; a wrong password changes nothing.
4. The running app switches over by itself. `GET /api/db` says `"engine": "Postgres (Supabase)"`, and the header chip says *Database*. The browser's current workspace is copied up on its next save.

By hand instead: `cp .env.example .env.local` and set `DATABASE_URL=...` with your password in place of `[YOUR-DATABASE-PASSWORD]` (brackets included), writing `@ : / # ? %` in the password as `%40 %3A %2F %23 %3F %25`. If something is off, `GET /api/db` says what to fix without showing the password.

The transaction pooler (port 6543) works too; the app turns off prepared statements and pipelining for it. `.env.local` is git-ignored: never commit the connection string.

| Table | Holds |
| --- | --- |
| `workspaces` | One per browser: which bid is open, when it was last saved |
| `company_profiles` | Legal name, PAN, GSTIN, Udyam, turnover |
| `vault_documents` | Certificates with type, issue and expiry dates |
| `tenders` | Bids read from PDFs, with every extracted value and its page |
| `payment_orders` | Orders won, with contract, buyer, amount, delivery, CRAC and paid dates |
| `audit_runs` | Each audit: bid number, verdict, pass / block / check counts, time |

Schema changes are numbered migrations, applied once at start-up. Deleting a workspace deletes its rows in every table.

| API | Does |
| --- | --- |
| `GET /api/db` | Is the database on, schema version, row counts |
| `GET / PUT / DELETE /api/workspace` | Load, save (whole workspace, one transaction) or delete this browser's workspace |
| `GET / POST /api/audit-runs` | Audit history, newest first |
| `GET /api/attention?today=YYYY-MM-DD` | Certificates expiring in the next 30 days and unpaid orders with days since CRAC |

Every call carries the workspace id in the `x-gem-ready-workspace` header. If the database cannot be reached, the API answers 503 and the app keeps saving in the browser; it tries the database again after 30 seconds. Settings (see `.env.example`):

- `DATABASE_URL` uses a hosted Postgres instead of the SQLite file.
- `GEM_READY_DB=off` turns it off; the app then keeps everything in the browser, as before.
- `GEM_READY_DB=on` is needed in production (`npm run build && npm start`), where it is off by default. Turn it on only where you control who can reach the app, because there is no login yet.
- `GEM_READY_DB_PATH` puts the SQLite file somewhere else.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # PDF reader (samples and real GeM layout), certificate reader, rules, payment guard, database (SQLite, and Postgres through PGlite)
npm run lint     # type check
npm run build
npm run db:connect   # optional: connect a hosted Postgres (Supabase) instead of the local SQLite file
```
