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

## Clauses no fixed rule can foresee
Every bid's buyer ATC is free text, and a hand-written check per clause can never keep up. So, given the bid's page texts (`bid_pages`), `requirements.py` handles them in three steps:
1. **Read.** It splits the ATC into clauses, from the "Buyer Added" heading to GeM's Disclaimer (as the app does), and adds GeM's "Document required from seller" list. A bid with no ATC heading is read whole.
2. **Recognise.** It matches each clause against `rules/atc_patterns.json`, a library of 81 clause patterns kept as data. Each pattern turns a clause into one of a few generic requirement types:
   - certificate, document or declaration;
   - minimum turnover, years or net worth;
   - office location;
   - past government buyers;
   - something only the seller can confirm;
   - a clause another check already covers.
3. **Evaluate.** One evaluator per type checks the requirement against the seller's records. The result becomes a check with the clause's page and quote.

**Nothing is dropped silently:**
- A clause that matches no pattern is listed for the seller to confirm, quoted. There are two exceptions, and only these are counted as information:
  - a clause that fits an entry in `rules/atc_boilerplate.json`, such as a heading, a file link or a clause about the buyer's own rights;
  - a clause saying something is not needed, with no "must" in it.
- A boilerplate entry never takes a clause that names a seller duty, a "must" or a penalty. The list is built by `tools/build_boilerplate.py`.
- A clause with "preferably" or "need not" never fails a bid.
- `atc_coverage` accounts for every clause: checked, covered, to confirm, confirmed by the seller, or information only.
- The check "Buyer Clauses Only You Can Confirm" stays VERIFY until the seller confirms each open clause. A confirmation never clears a FAIL_FATAL: that needs the document.

**Teach once, then reuse.** When a clause isn't recognised, a rule can be taught from its key phrase. For example:
```
python -m gem_ready_engine teach "legal metrology" --kind document --title "Legal Metrology licence" --names "legal metrology"
```
The rule is plain JSON. Pass it in `custom_rules` and every later bid that uses the phrase is checked automatically.

**Rules for adding patterns:**
- New patterns go into the JSON library without code changes.
- The tests require every pattern to compile and to match its own example sentences.
- A pattern only recognises a clause; the requirement's authority is the buyer's own clause, quoted with its page.

**Measured on real bids.** `tools/measure.py` runs the engine over a labelled corpus of public bid PDFs kept outside this repo, and reports the catch rate. A requirement counts as caught if it is checked, covered, or listed to confirm. The tool also reports how many clauses a pattern recognised, whether their kind was right, and how long the confirm list is.

Figures for commit f9ef26f (10 Dec 2026):
- **Bids unseen while the patterns were written:** 46 bids, 2,269 requirement clauses, 99.96% caught (one miss).
- **On text not found word for word in the build set:** 99.82% caught.
- **Cost:** a median of 63.5 items per bid to confirm, and 73% of information clauses are listed too.

These figures hold for that corpus only, not for every future bid. The labels were made by an AI assistant and no expert has checked them.

## Rules every check follows
- A value the bid PDF did not give is VERIFY, never a guess.
- Every check carries its bid page (or `null` when it rests on GeM's rules rather than the bid), clause and quote. In catalogue mode it also carries the catalogue entries it covers, their sources (URL and date), and an evidence grade: V (primary source), R (reported) or U (unverified). The grade is the weakest of its entries.
- Verdict: NO_GO if any FAIL_FATAL, CONDITIONAL if any VERIFY, else GO, the same as the app.

## The catalogue
`gem_ready_engine/catalogue.py` lists 60 checks in 10 areas, with 18 sources:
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
python -m gem_ready_engine catalogue
python -m unittest discover -s tests -t .
```
`examples/sample_case.json` is the app's demo seller and its first sample bid, and `examples/sample_atc_pages.json` is a made-up ATC. Neither is a real bid. The parity test runs the TypeScript engine through Node (`tools/ts_audit.mjs`), and it is skipped if Node is not installed.

## Where bid values come from
The engine does not read PDFs. `extractor.py` defines an `Extractor` interface and a `JsonExtractor` for a tender saved as JSON, such as the output of the app's regex extractor.

An AI extractor could implement the same interface later. It is not built. If one is added:
- it may only fill fields, never decide a check;
- every value needs the page and exact quote it came from;
- `verify_provenance` turns any field whose quote is not on its page into an unknown field, so the check shows VERIFY.
