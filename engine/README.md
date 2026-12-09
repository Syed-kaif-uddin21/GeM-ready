# GeM-Ready engine (Python)

The bid checks in plain Python: standard library only, no AI and no network. It compares a GeM bid's
requirements with a seller's own records and says what to fix before upload. It never bids, sets a
price, signs or contacts GeM. The buyer evaluates the bid; GeM or a court settles disputes.

## Two modes

| Mode | What it runs | Use |
|---|---|---|
| `parity` | The app's 11 checks exactly as `src/lib/rulesEngine.ts` runs them (English text) | Regression: the tests require the same result as the TypeScript engine |
| `catalogue` (default) | The same checks with two corrections, 12 new checks, and a checklist | The sourced catalogue below |

**The two corrections.** Each comes from the sources in the catalogue:
- **ISO 9001 validity.** The certificate must be valid on the bid-opening date. It must last through bid end plus offer validity only when the bid's own clause says so (or `iso_valid_through: "offer_validity"`).
- **Packet.** Every document in the bid's list must have a file; a missing one is a rejection ground. The order is shown as a convenience. There is no 10 MB rule unless the bid states a size.

**The 12 new checks:**
- PAN format and holder type
- GSTIN state against the registered address
- Udyam category (micro or small)
- Udyam not a trader registration
- EMD amount against GeM's rules
- Startup (DPIIT) EMD exemption
- Past orders as a share of the estimated value, across all work orders
- Work orders within the bid's window
- BIS licence
- Certificates valid through bid end
- OEM authorisation for resellers
- Make in India class

**The checklist.** This holds:
- items only the seller can confirm (open until confirmed);
- dated reminders: the EMD original due 5 working days after bid opening, the bank-guarantee validity, product listing 48 hours before closing, and the representation deadline;
- information.

The checklist does not change the verdict. The report counts the items still open in `open_confirmations`.

## Rules every check follows
- A value the bid PDF did not give is VERIFY, never a guess.
- Every check carries its bid page (or `null` when it rests on GeM's rules rather than the bid), clause and quote. In catalogue mode it also carries the catalogue entries it covers, their sources (URL and date), and an evidence grade: V (primary source), R (reported) or U (unverified). The grade is the weakest of its entries.
- Verdict: NO_GO if any FAIL_FATAL, CONDITIONAL if any VERIFY, else GO, the same as the app.

## The catalogue
`gem_ready_engine/catalogue.py` lists 59 checks in 10 areas, with 18 sources:
- GeM's GTC 4.0 and seller FAQ
- two real GeM bids
- court judgments
- ICAI, MoMSME, DoE and DPIIT orders

Run `python -m gem_ready_engine catalogue` to list them all.

## Run it
```
cd engine
python -m gem_ready_engine audit examples/sample_case.json --today 2026-12-09
python -m gem_ready_engine audit examples/sample_case.json --mode parity
python -m unittest discover -s tests -t .
```
`examples/sample_case.json` is the app's demo seller and its first sample bid; it is not a real bid. The parity test runs the TypeScript engine through Node (`tools/ts_audit.mjs`), and it is skipped if Node is not installed.

## Where bid values come from
The engine does not read PDFs. `extractor.py` defines an `Extractor` interface and a `JsonExtractor` for a tender saved as JSON, such as the output of the app's regex extractor.

An AI extractor could implement the same interface later. It is not built. If one is added:
- it may only fill fields, never decide a check;
- every value needs the page and exact quote it came from;
- `verify_provenance` turns any field whose quote is not on its page into an unknown field, so the check shows VERIFY.
