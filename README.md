# GeM-Ready

A pre-bid check for micro and small sellers on India's Government e-Marketplace (GeM).
Upload a GeM bid PDF and GeM-Ready reads its requirements, checks them against your
documents, cites the bid page for every result, and builds the document packet in the
order the bid asks for. Explanations are in English, Kannada and Hindi.

**Prototype.** It has not been tested with sellers yet. Everything runs in your browser.

## What works

| Screen | What it really does |
| --- | --- |
| **New Bid** | Reads the text of every page of a bid PDF (pdfjs) and finds: bid number, end date, validity, EMD and the "EMD required: No" case, OEM-only EMD exemption and trader exclusions in the buyer's ATC, minimum turnover and MSE relaxation, GeM's MSE experience/turnover exemption, years of experience, past-performance %, value of one similar order, ISO 9001 and its validity window, UDIN, NIC codes, declarations (with annexure letter), packet order and size limit. Each value comes with its page and sentence. Anything not found is marked **not found** for you to type in before the audit runs. Nothing is guessed. |
| **Audit** | Nine fixed rules (not AI): GSTIN check digit and PAN/GSTIN match, Udyam NIC, EMD exemption (FAIL for a reseller when the ATC limits it to OEMs; VERIFY for a reseller even without that clause, citing *Glomet Corp LLP v. Union of India*, Delhi HC, 9 May 2025), turnover with MSE relaxation, CA UDIN, experience and past order, certificate valid through bid end **plus** the validity period, declarations, packet size. A value that could not be read gives VERIFY, never a silent PASS. The PDF opens beside the results at the cited page. |
| **Vault** | Upload or drop a certificate PDF. Its text is read for type, dates, PAN, GSTIN, Udyam number, UDIN, NIC codes, enterprise type, turnover (average of the yearly figures), order value and buyer. You check every value before saving, with warnings when it differs from your profile. Offline checks: GSTIN check digit, GST state code, PAN holder type. "Add renewal reminder" downloads a calendar file for 30 days before expiry. "Copy CRAC request email" copies a draft for you to send yourself. |
| **Packet** | Merges your real uploaded files (PDF pages, or photos placed on A4) in the bid's order, with a cover index of page ranges, draft declarations (bid security, non-blacklisting, Make in India with Class-I / Class-II / Non-local worked out from your local-content %), a footer on every page, and the real size against the bid's limit. A missing file gets a marked placeholder page and is listed before you download. |
| **Storage** | Your profile and records stay in this browser (localStorage), files in IndexedDB. No server, no login. *Reset demo data* in the account menu clears them. |

GeM-Ready does **not** set prices, submit bids or sign anything. You review the packet,
sign the declarations (letterhead or DSC) and upload on GeM yourself. It does not scrape
the GeM portal.

## Not built yet

- OCR: scanned bids and photos of certificates have no text to read, so you type the details.
- Accounts and sync across devices.
- Payments: the plan prices on the Packet screen are not charged.
- The after-win payment guard (CRAC and MSMED 45-day clocks, escalation steps). It exists so far in the team's separate GeM-Ready v3 prototype.

## The two sample bids

`public/samples/*.pdf` are **made up** for the demo. Every page says so. The organisation
names are only there to look like a real bid; those organisations did not issue them.
Rebuild them with `npm run samples`.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # PDF reader on both samples, certificate reader, rules
npm run lint     # type check
npm run build
```
