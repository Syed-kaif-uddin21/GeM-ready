# GeM-Ready on two real GeM bids

A walkthrough of the full flow on two real, already-closed GeM bid PDFs: drop the PDF, see what was read and from which page, run the audit, check the Vault, build the packet.
Screens captured on 6 Dec 2026 from this branch, running locally. The bid PDFs themselves are not in this repo; their public URLs are in step 1. The seller profile is made up.
For presenting, open `GeM-Ready-real-bid-walkthrough.html` (one file, arrow keys to step through).

## 1. Setup: Two real GeM bids, read by the app

- Both PDFs are real GeM bid documents, downloaded from the buyers' own websites. Both bids are already closed.
- Bid A: HMT Machine Tools Limited, GEM/2026/B/7169996, hydraulic power pack, 7 pages. Source: hmtmachinetools.com/wp-content/uploads/2026/01/GeM-Bidding-8907254.pdf
- Bid B: Indian Institute of Technology Kanpur, GEM/2026/B/8075502, simultaneous DSC & TGA instrument, 12 pages. Source: iitk.ac.in/data/tender/file/GeM-Bidding-9937410-24-09-26.pdf
- The seller is a made-up demo profile (Sri Lakshmi Precision Engineering, a Bengaluru manufacturer with ₹64.2 lakh turnover). Its Vault holds sample details, not real certificates.
- Nothing was typed in by hand: the screenshots show what the reader pulled out of each PDF.

> **Say this:** We didn't make up these bids. These are two real GeM bids, straight off the buyers' websites. Watch what the app reads from them.

## 2. Bid A · HMT: Drop the bid PDF

![1. Drop the bid PDF](shots/01-new-bid.jpg)

- The seller drops the bid PDF they downloaded from GeM.
- The PDF is read in the browser with pdf.js. GeM-Ready does not log in to GeM and does not scrape the portal.

> **Say this:** You download the bid from GeM like you always do, and drop it here. That's the only input.

## 3. Bid A · HMT: Check what we found, with the page for each value

![2. Check what we found, with the page for each value](shots/02-hmt-review.jpg)

- 10 values found in a 7-page bilingual PDF. Each one shows its page and the exact line it came from.
- EMD: not required (p.2). Performance security (ePBG): not required (p.2). Offer validity: 180 days (p.1).
- Turnover, experience and order value: the bid sets none, and the screen says so, rather than inventing a number.
- MSE purchase preference (p.2): an MSE manufacturer within L1+15% may match the lowest price, for up to 25% of the quantity.
- The seller can correct any value before the audit.

> **Say this:** Every number has a page and a quote. If the app can't find something, it says 'not found', and it never guesses.

## 4. Bid A · HMT: The audit: 8 of 9 checks pass

![3. The audit: 8 of 9 checks pass](shots/03-hmt-audit.jpg)

- 0 blockers. The one open item is assembling the document packet.
- This bid has no 'Document required from seller' list, so the app says it is using a standard order and tells the seller to check the ATC. It doesn't pretend the bid set an order.
- The deadline banner shows this bid closed on 20 Feb 2026.

> **Say this:** For a small, clean bid, it tells you in seconds: you qualify, here's the one thing left to do.

## 5. Bid A · HMT: Click any check, and the PDF opens at the page

![4. Click any check, and the PDF opens at the page](shots/03b-hmt-citation.jpg)

- Clicking the p.2 · EMD clause opens the original bid on page 2, at 'EMD Detail · Required: No'.
- The same page also shows the MSE purchase preference rows (15% and 25%).

> **Say this:** You don't have to trust us. Click and you see the line in the buyer's own PDF.

## 6. Bid A · HMT: The Vault: certificates once, reused for every bid

![5. The Vault: certificates once, reused for every bid](shots/04-vault.jpg)

- Udyam, PAN, GST, ISO, CA turnover certificate, work orders: stored once, with their expiry dates.
- Certificate PDFs are read in the browser for dates, PAN, GSTIN, Udyam, UDIN and NIC codes. The seller confirms each value. Scans and photos are stored, but there is no OCR yet.

> **Say this:** You upload your certificates once. Every new bid is checked against them automatically.

## 7. Bid A · HMT: The packet: ordered, drafts filled in, human signs

![6. The packet: ordered, drafts filled in, human signs](shots/05-hmt-packet.jpg)

- 4 standard sections, because the bid lists none. No declaration drafts appear, because this bid asks for none.
- Two boxes must be ticked: the seller has read the drafts, and will sign them personally. GeM-Ready does not sign, set prices or upload.
- Planned pricing (₹699 a bid, ₹1,999 a month) is a hypothesis. The prototype takes no payment.

> **Say this:** It builds the file in the right order. You check it, you sign it with your own DSC, and you upload it yourself.

## 8. Bid B · IIT Kanpur: A harder bid: 19 values, three traps flagged before the audit

![7. A harder bid: 19 values, three traps flagged before the audit](shots/06-iitk-review.jpg)

- EMD ₹2,01,000 (p.2), with an exemption for MSE manufacturers only; traders are excluded (p.10).
- Bidder turnover ₹32 lakh (p.1), but also OEM turnover of ₹200 lakh (p.1). Experience 3 years. MSE relaxation: Yes, complete (p.1).
- Past orders are asked as a share of the estimated value (p.9): one order of 35%, or two of 20%, or three of 15%. The PDF never states the estimated value, so the field is marked 'not found: type it'.
- Performance security after winning: 4% of order value, held for 38 months (p.3).
- GeM's own 'Document required from seller' list (p.2) becomes the packet order.

> **Say this:** Same drop, much harder bid. Look: it caught the ₹200 lakh OEM turnover hiding next to the ₹32 lakh one.

## 9. Bid B · IIT Kanpur: The audit: 5 pass, 4 to check, each with the reason and the page

![8. The audit: 5 pass, 4 to check, each with the reason and the page](shots/07-iitk-audit.jpg)

- OEM turnover: the demo seller is the manufacturer, so it is the OEM, and ₹64.2 lakh is below ₹200 lakh. The bid does not say whether the MSE relaxation covers OEM turnover, so the app says: ask the buyer through a GeM clarification before bidding.
- Past orders: cites the p.9 clause and explains that, without the estimated value, the 35% cannot be turned into rupees.
- Two declarations are needed: non-blacklisting (ATC p.7) and Make in India local content. The app drafts both.
- Packet: 9 sections from GeM's list. Items that need the same proof share one section.

> **Say this:** It doesn't just say pass or fail. It tells you the exact question to ask the buyer, and the page to quote.

## 10. Bid B · IIT Kanpur: The packet follows GeM's own list

![9. The packet follows GeM's own list](shots/08-iitk-packet.jpg)

- Sections come straight from 'Document required from seller' on p.2, plus the Udyam certificate as proof for the MSE exemption.
- Declaration drafts are filled from the Vault (PAN, GSTIN, address, bid number, bid end date) and marked 'unsigned'.
- Anything the app can't produce (OEM authorisation, 'Additional Doc 1') is marked 'Attach yourself'.

> **Say this:** Nine sections, in GeM's order, drafts filled in. What it can't make, it tells you to attach.

## 11. Honest status: What this shows, and what it doesn't

- **Shown:** the reader works on real, messy, bilingual GeM PDFs, with a page and quote for every value. It found the OEM turnover trap, the trader-EMD exclusion, purchase preferences and the 4% ePBG for 38 months.
- **Not yet:** no OCR for scanned PDFs. The estimated bid value is often missing from the PDF. The after-win payment guard (the 10-day CRAC and 45-day MSMED clocks) is not in this app yet; it is the next round of work.
- **Evidence gap:** zero MSME seller interviews so far. Pricing and demand are hypotheses until we talk to sellers.
- **Never:** no scraping of bidplus.gem.gov.in, no bid pricing, no automatic bid submission, no DSC signing. Final review, DSC e-sign and portal upload stay 100% with the seller.

> **Say this:** This is a working reader on real bids, not a mock-up. Next we build the after-win payment guard and test it with real sellers.
