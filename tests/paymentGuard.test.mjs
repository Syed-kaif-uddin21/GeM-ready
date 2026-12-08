// Payment guard: ported from the GeM-Ready v3 prototype tests (paylaw.test.js), plus tests for the
// order screen, the reminder and the after-you-win costs. Each test names the rule and its source.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../src/lib/paymentGuard.ts";


const near = (a, b, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test('GeM rule: the Ministry of Finance worked example (OM F.6/18/2019-PPD, 3 Jul 2020)', () => {
  // "if CRAC is generated on the 1st day of a month and payment is made ... on the 20th day ...
  //  interest for 10 days will be charged ... 10/30 multiplied by 1% i.e. 0.33%"
  const g = P.gemClock(20 - 1);
  assert.equal(g.late, 10);
  near(g.penalPct, 0.333, 0.001);
});

test('GeM rule: on time up to the 10th calendar day, late from the 11th', () => {
  assert.equal(P.gemClock(9).late, 0);   // paid on the 10th
  assert.equal(P.gemClock(10).late, 1);  // paid on the 11th
  assert.equal(P.gemClock(0).daysLeft, 9);
});

test('GeM rule: the 1% penalty is not paid to the seller (OM para 3)', () => {
  assert.equal(P.gemClock(40).paidToSeller, false);
});

test('MSMED s.15 and s.2(b): agreed days capped at 45, with 15 days if nothing was agreed', () => {
  assert.equal(P.msmedDueDays(''), 15);
  assert.equal(P.msmedDueDays(undefined), 15);
  assert.equal(P.msmedDueDays(30), 30);
  assert.equal(P.msmedDueDays(90), 45);
});

test('MSMED s.16: no interest before the limit', () => {
  assert.equal(P.msmedInterest(100000, 0, 6), 0);
  assert.equal(P.msmedClock(100000, 45, 45, 6).interest, 0);
});

test('MSMED s.16: 3 x Bank Rate, monthly rests (6% Bank Rate means 1.5% a month)', () => {
  near(P.msmedInterest(100000, 30, 6), 1500);           // one full month
  near(P.msmedInterest(100000, 60, 6), 3022.5);         // compounding: 100000 x (1.015^2 - 1)
  near(P.msmedInterest(100000, 45, 6), 2261.25);        // 1.5 months: 1.015 x (1 + 0.0075) - 1
});

test('Prototype sample: Rs 12.4 lakh, 60 days after CRAC, 45 agreed, 5.50% Bank Rate', () => {
  const m = P.msmedClock(1240000, 60, 45, 5.5);
  assert.equal(m.late, 15);
  near(m.interest, 8525);                               // 1240000 x (0.01375 x 15/30)
  assert.equal(P.gemClock(60).late, 51);
});

test('Entitlement E1: a medium enterprise cannot claim (s.2(n))', () => {
  const e = P.entitlement({ size: 'medium', activity: 'manufacturer', udyamBeforeOrder: true });
  assert.equal(e.verdict, 'no');
  assert.equal(e.checks[0].status, 'no');
});

test('Entitlement E2: a trader is flagged (MSME Ministry OM, 2 Jul 2021)', () => {
  const e = P.entitlement({ size: 'micro', activity: 'trader', udyamBeforeOrder: true });
  assert.equal(e.verdict, 'risk');
  assert.equal(e.checks[1].status, 'risk');
});

test('Entitlement E3: Udyam after the order is flagged (Silpi Industries, SC 2021)', () => {
  const e = P.entitlement({ size: 'small', activity: 'services', udyamBeforeOrder: false });
  assert.equal(e.verdict, 'risk');
  assert.equal(e.checks[2].status, 'risk');
});

test('Entitlement: micro manufacturer registered before the order passes all three', () => {
  const e = P.entitlement({ size: 'micro', activity: 'manufacturer', udyamBeforeOrder: true });
  assert.equal(e.verdict, 'ok');
});

test('Every source has a title and an https link', () => {
  for (const s of Object.values(P.SOURCES)) {
    assert.ok(s.t.length > 10);
    assert.match(s.u, /^https:\/\//);
  }
});

const lev = (o) => Object.fromEntries(P.buyerLevers(o).map(l => [l.id, l.status]));

test('Buyer levers: a government department gets the GeM incident and Samadhaan, not company-only levers', () => {
  const s = lev({ buyer: 'dept', covered: true, daysSinceAcceptance: 60, msmedLate: true });
  assert.deepEqual(s, { L1: 'now', L2: 'now', L3: 'na', L4: 'na', L5: 'na' });
});

test('Buyer levers: a CPSE adds Form MSME-1, s.43B(h) and TReDS', () => {
  const s = lev({ buyer: 'cpse', covered: true, daysSinceAcceptance: 60, msmedLate: true });
  assert.deepEqual(s, { L1: 'now', L2: 'now', L3: 'now', L4: 'now', L5: 'ready' });
});

test('Buyer levers: TReDS for a non-CPSE company only above Rs 250 crore turnover', () => {
  assert.equal(lev({ buyer: 'company', big: false, covered: true }).L5, 'na');
  assert.equal(lev({ buyer: 'company', big: true, covered: true }).L5, 'ready');
});

test('Buyer levers: nothing fires before the GeM and MSMED deadlines', () => {
  const s = lev({ buyer: 'cpse', covered: true, daysSinceAcceptance: 5, msmedLate: false });
  assert.equal(s.L1, 'wait'); assert.equal(s.L2, 'wait'); assert.equal(s.L3, 'wait'); assert.equal(s.L4, 'wait');
});

test('Buyer levers: a medium enterprise loses the micro-and-small-only levers', () => {
  const s = lev({ buyer: 'cpse', covered: false, daysSinceAcceptance: 60, msmedLate: true });
  assert.equal(s.L2, 'na'); assert.equal(s.L3, 'na'); assert.equal(s.L4, 'na');
  assert.equal(s.L1, 'now'); assert.equal(s.L5, 'ready');
});

test('Calendar: three deadlines on the dates the timeline shows (CRAC 6 Oct 2026, 45 days)', () => {
  const ev = P.paymentEvents({ acceptedOn: new Date(2026, 9, 6), agreedDays: 45, contract: 'GEMC-S-0097' });
  const d = e => [e.date.getFullYear(), e.date.getMonth() + 1, e.date.getDate()].join('-');
  assert.deepEqual(ev.map(d), ['2026-10-15', '2026-10-16', '2026-11-21']);
});

test('Calendar: valid iCalendar text (CRLF, 3 events, all-day dates, 9 am alerts, stable UIDs)', () => {
  const ev = P.paymentEvents({ acceptedOn: new Date(2026, 9, 6), agreedDays: 45, contract: 'GEMC-S-0097' });
  const txt = P.ics(ev, new Date(Date.UTC(2026, 11, 5, 4, 0, 0)));
  assert.ok(txt.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(txt.endsWith('END:VCALENDAR\r\n'));
  assert.equal((txt.match(/BEGIN:VEVENT/g) || []).length, 3);
  assert.match(txt, /DTSTART;VALUE=DATE:20261015\r\n/);
  assert.match(txt, /DTSTAMP:20261205T040000Z\r\n/);
  assert.equal((txt.match(/TRIGGER:PT9H/g) || []).length, 3);
  assert.match(txt, /UID:gemready-GEMC-S-0097-msmed@gem-ready/);
  assert.ok(!/[^\r]\n/.test(txt), 'every line ends in CRLF');
});

test('Calendar: commas and semicolons escaped, and no line longer than 75 octets', () => {
  const txt = P.ics([{ uid: 'x', date: new Date(2026, 0, 1), title: 'a, b; c', note: 'Rs 12,40,000; '.repeat(20) + '₹ ಕನ್ನಡ' }], new Date(0));
  assert.ok(txt.includes('SUMMARY:a' + String.fromCharCode(92) + ', b' + String.fromCharCode(92) + '; c'));
  for (const line of txt.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, line);
});

test('Calendar: no agreed date means the MSMED event moves to day 16', () => {
  const ev = P.paymentEvents({ acceptedOn: new Date(2026, 9, 6), agreedDays: '', contract: 'C1' });
  assert.equal(ev[2].date.getDate(), 22); // 6 Oct + 16 days
});

const ids = l => l.steps.map(s => s.id);

test('Ladder: a CPSE buyer gets every lever, fastest first, with the formal claim last', () => {
  const l = P.ladder({ buyer: 'cpse', covered: true, daysSinceAcceptance: 60, msmedLate: true });
  assert.deepEqual(ids(l), ['R0', 'L1', 'L3', 'L4', 'L5', 'L2']);
  assert.deepEqual(l.steps.map(s => s.step), [1, 2, 3, 4, 5, 6]);
  assert.equal(l.next, 'R0');
  assert.deepEqual(l.notForBuyer, []);
});

test('Ladder: ticking steps moves "next" along; TReDS is optional so it is skipped', () => {
  const base = { buyer: 'cpse', covered: true, daysSinceAcceptance: 60, msmedLate: true };
  assert.equal(P.ladder({ ...base, done: ['R0'] }).next, 'L1');
  assert.equal(P.ladder({ ...base, done: ['R0', 'L1', 'L3', 'L4'] }).next, 'L2');
  assert.equal(P.ladder({ ...base, done: ['R0', 'L1', 'L3', 'L4', 'L2'] }).next, null);
});

test('Ladder: a government department gets three steps, and the rest are listed as not for this buyer', () => {
  const l = P.ladder({ buyer: 'dept', covered: true, daysSinceAcceptance: 60, msmedLate: true });
  assert.deepEqual(ids(l), ['R0', 'L1', 'L2']);
  assert.deepEqual(l.notForBuyer, ['L3', 'L4', 'L5']);
});

test('Ladder: nothing to do before the GeM deadline', () => {
  const l = P.ladder({ buyer: 'cpse', covered: true, daysSinceAcceptance: 5, msmedLate: false });
  assert.equal(l.next, null);
  assert.equal(l.steps[0].status, 'wait');
});

test('Bank Rate history: 5.50% from 5 Aug, 5.75% from 7 Oct, 6.25% from 4 Dec 2026 (RBI policy statements)', () => {
  assert.equal(P.bankRateOn(new Date(2026, 8, 1)).rate, 5.5);
  assert.equal(P.bankRateOn(new Date(2026, 9, 6)).rate, 5.5);
  assert.equal(P.bankRateOn(new Date(2026, 9, 7)).rate, 5.75);
  assert.equal(P.bankRateOn(new Date(2026, 11, 3)).rate, 5.75);
  assert.equal(P.bankRateOn(new Date(2026, 11, 5)).rate, 6.25);
  assert.equal(P.bankRateOn(new Date(2026, 0, 1)), null);
  assert.match(P.bankRateOn(new Date(2026, 11, 5)).src.u, /rbi\.org\.in/);
});

test('MSMED s.2(a): the 45 days run from delivery, not CRAC (CRAC 8 days after delivery)', () => {
  const m = P.msmedClock(1240000, 60, 45, 6.25, { cracLag: 8 });
  assert.equal(m.sinceDelivery, 68);
  assert.equal(m.late, 23);
  assert.ok(m.interest > P.msmedClock(1240000, 60, 45, 6.25).interest);
});

test('GeM 10-day term as the agreed date counts from CRAC, still capped at 45 days from delivery', () => {
  assert.equal(P.msmedClock(100000, 30, 10, 6.25, { cracLag: 8, agreedFromCrac: true }).dueDays, 18);
  assert.equal(P.msmedClock(100000, 30, 10, 6.25, { cracLag: 40, agreedFromCrac: true }).dueDays, 45);
  assert.equal(P.msmedClock(100000, 30, '', 6.25, { cracLag: 8, agreedFromCrac: true }).dueDays, 15);
});

test('Calendar: with delivery 8 days before CRAC, the MSMED event moves 8 days earlier', () => {
  const ev = P.paymentEvents({ acceptedOn: new Date(2026, 9, 6), agreedDays: 45, contract: 'C1', cracLag: 8 });
  assert.equal(ev[2].date.getMonth() + 1, 11);
  assert.equal(ev[2].date.getDate(), 13); // 6 Oct - 8 + 46 days
  assert.match(ev[2].note, /odr\.msme\.gov\.in/);
});

test('Levers: a CPSE must settle MSME invoices on TReDS (notification of 30 Jun 2026); Form MSME-1 counts from delivery', () => {
  const L = Object.fromEntries(P.buyerLevers({ buyer: 'cpse', covered: true, daysSinceAcceptance: 40, cracLag: 8, msmedLate: true }).map(l => [l.id, l]));
  assert.match(L.L5.src.u, /pib\.gov\.in/);
  assert.equal(L.L3.status, 'now'); // 48 days since delivery
  assert.match(L.L2.label, /ODR portal/);
  assert.match(L.L1.src.t, /v14\.10/);
});

// ---- New in Kaif's app: one order end to end, the reminder, and the after-you-win costs ----

const seller = { size: "small", activity: "manufacturer", udyamRegisteredOn: "2022-05-14", udyamNumber: "UDYAM-KR-03-0048192", name: "Demo Seller" };

test("Order screen: the sample order (CRAC 60 days ago, delivered 8 days earlier, 45 agreed) is late on both clocks", () => {
  const today = new Date(2026, 11, 6);
  const o = P.sampleOrder(today);
  const r = P.evaluateOrder(o, seller, today);
  assert.equal(r.cracLag, 8);
  assert.equal(r.sinceCrac, 60);
  assert.equal(r.gem.late, 51);
  assert.equal(r.msmed.late, 23, "68 days since delivery, 45-day limit");
  assert.equal(r.claim, true);
  assert.equal(r.entitlement.verdict, "ok");
  assert.equal(r.ladder.next, "R0");
  assert.match(r.headline, /23 days past the MSMED limit/);
  assert.match(r.reminder, /10 days of CRAC/);
  assert.match(r.reminder, /Form MSME-1/, "a CPSE buyer more than 45 days after delivery");
  assert.match(r.odrSummary, /odr\.msme\.gov\.in/);
});

test("Order screen: the Bank Rate is the one in force the day interest starts (RBI history)", () => {
  const today = new Date(2026, 11, 6);
  const o = { ...P.sampleOrder(today), deliveredOn: "2026-09-01", cracOn: "2026-09-09", orderedOn: "2026-08-10", invoiceOn: "2026-09-10" };
  const r = P.evaluateOrder(o, seller, today);
  assert.equal(r.bankRate, 5.75, "limit 16 Oct 2026, interest from 17 Oct: 5.75% from 7 Oct");
  const r2 = P.evaluateOrder({ ...o, bankRateOverride: 6.25 }, seller, today);
  assert.equal(r2.bankRate, 6.25);
  assert.ok(r2.msmed.interest > r.msmed.interest);
});

test("Order screen: not due yet means nothing to send and no next step", () => {
  const today = new Date(2026, 11, 6);
  const o = { ...P.sampleOrder(today), cracOn: "2026-12-02", deliveredOn: "2026-11-30", invoiceOn: "2026-12-03", orderedOn: "2026-11-01" };
  const r = P.evaluateOrder(o, seller, today);
  assert.equal(r.gem.late, 0);
  assert.equal(r.ladder.next, null);
  assert.match(r.reminder, /Nothing to send yet/);
});

test("Order screen: Udyam dated after the order is a risk, and a medium enterprise gets no MSMED claim", () => {
  const today = new Date(2026, 11, 6);
  const o = P.sampleOrder(today);
  assert.equal(P.evaluateOrder(o, { ...seller, udyamRegisteredOn: "2026-12-01" }, today).entitlement.verdict, "risk");
  const med = P.evaluateOrder(o, { ...seller, size: "medium" }, today);
  assert.equal(med.claim, false);
  assert.match(med.odrSummary, /only for micro and small/);
  assert.doesNotMatch(med.reminder, /MSMED Act/);
});

test("Order screen: GeM's 10-day term read as the agreed date gives the earlier limit, shown as a second reading", () => {
  const today = new Date(2026, 11, 6);
  const r = P.evaluateOrder(P.sampleOrder(today), seller, today);
  assert.ok(r.alt, "45 agreed is later than CRAC + 10");
  assert.equal(r.alt.dueDays, 18);
  assert.ok(r.alt.interest > r.msmed.interest);
});

test("After you win: ePBG 4% for 38 months and both purchase preferences come from the bid", () => {
  const t = { epbg_pct: 4, epbg_months: 38, mse_purchase_preference: { l1_plus_pct: 15, max_qty_pct: null, page: 4 }, mii_purchase_preference: { l1_plus_pct: 20, max_qty_pct: 50, page: 3 } };
  const items = P.afterWin(t, 2000000);
  const e = items.find((i) => i.label.startsWith("Performance security"));
  assert.match(e.value, /4% of the order value, held for 38 months/);
  assert.match(e.why, /₹80,000/);
  assert.match(items.find((i) => i.label.startsWith("MSE")).value, /L1\+15%/);
  assert.match(items.find((i) => i.label.startsWith("Make in India")).value, /up to 50%/);
  assert.match(items.find((i) => i.label === "Getting paid").value, /10 days from CRAC/);
});

test("After you win: no ePBG is said plainly; a bid with no ePBG field says nothing about it", () => {
  assert.equal(P.afterWin({ epbg_pct: 0 }).find((i) => i.label.startsWith("Performance")).value, "Not required");
  assert.equal(P.afterWin({}).some((i) => i.label.startsWith("Performance")), false);
});

/* ---------- Cash clock ---------- */

const CC = (x) => P.cashClock({ deliveredOn: "2026-12-01", amountInr: 1000000, buyer: "dept", ...x }, new Date(2026, 11, 8));
const iso = (d) => P.toISO(d);

test("Cash clock: no proof of delivery yet means upload it today; the auto-CRAC and due date are projected from today", () => {
  const c = CC({});
  assert.equal(c.stage, "pod");
  assert.equal(iso(c.autoCracOn), "2026-12-18", "10 days from a POD uploaded today");
  assert.equal(iso(c.dueOn), "2026-12-27", "CRAC day counts as day 1 of 10");
  assert.equal(c.projected, true);
  assert.match(c.action.title, /proof of delivery/);
  assert.match(c.action.why, /delivered 7 days ago/);
  assert.match(c.action.warn, /item 51/);
  assert.equal(c.steps[0].state, "now");
});

test("Cash clock: auto-CRAC day passed with no CRAC points to the order page and incident item 21", () => {
  const c = CC({ podOn: "2026-11-20" });
  assert.equal(c.stage, "crac");
  assert.match(c.action.title, /auto-CRAC was due on 30 Nov 2026/);
  assert.match(c.action.why, /Delay in CRAC generation/);
  assert.equal(c.action.src, P.SOURCES.cracIncident);
});

test("Cash clock: a 30-day auto-CRAC contract still flags a CRAC more than 10 days after the POD", () => {
  const c = CC({ podOn: "2026-11-20", autoCracDays: 30 });
  assert.equal(iso(c.autoCracOn), "2026-12-20");
  assert.match(c.action.title, /No CRAC 18 days after your proof of delivery/);
  assert.equal(c.steps[1].state, "late");
  assert.equal(CC({ podOn: "2026-11-20", autoCracDays: 90 }).autoCracDays, 60, "GeM caps auto-CRAC at 60 days");
});

test("Cash clock: the 10 days run from CRAC and bill, so a late bill moves the due date (GTC cl.12)", () => {
  const c = CC({ cracOn: "2026-11-25", invoiceOn: "2026-12-05" });
  assert.equal(c.stage, "wait");
  assert.equal(iso(c.dueOn), "2026-12-14");
  assert.equal(c.daysToDue, 6);
  const noBill = CC({ cracOn: "2026-12-01" });
  assert.equal(noBill.stage, "bill");
  assert.match(noBill.action.title, /Submit your bill/);
  assert.equal(iso(noBill.dueOn), "2026-12-17", "a bill sent today makes it due 9 days on");
});

test("Cash clock: the bid's own payment term replaces GeM's 10 days", () => {
  assert.equal(iso(CC({ cracOn: "2026-12-01", invoiceOn: "2026-12-01", payDays: 30 }).dueOn), "2026-12-30");
});

test("Cash clock: TReDS cost uses the financier's rate, or the reported 7.5-10% range", () => {
  const x = { buyer: "cpse", cracOn: "2026-12-01", invoiceOn: "2026-12-02" };
  const c = P.cashClock({ deliveredOn: "2026-11-28", amountInr: 1000000, ...x, tredsRatePct: 9 }, new Date(2026, 11, 3));
  const t = c.levers.find((l) => l.id === "treds");
  assert.equal(t.status, "ready");
  assert.ok(Math.abs(t.cost[0] - 1726.03) < 0.01, "10 lakh x 9% x 7 days / 365");
  const r = P.cashClock({ deliveredOn: "2026-11-28", amountInr: 1000000, ...x }, new Date(2026, 11, 3)).levers[0];
  assert.ok(Math.abs(r.cost[0] - 1438.36) < 0.01 && Math.abs(r.cost[1] - 1917.81) < 0.01);
  assert.match(r.costNote, /Type the rate/);
  assert.equal(CC({ cracOn: "2026-12-01" }).levers[0].status, "na", "a department need not be on TReDS");
});

test("Cash clock: GeM Sahay only before the invoice, and only for PFMS, GeM Pool or CRPF Online orders", () => {
  const s = (x) => CC({ cracOn: "2026-12-01", ...x }).levers.find((l) => l.id === "sahay");
  const now = s({ paymentMode: "pfms" });
  assert.equal(now.status, "now");
  assert.ok(Math.abs(now.cost[0] - 2367.12) < 0.01, "80% of 10 lakh x 12% x 9 days / 365");
  assert.equal(s({ paymentMode: "pfms", invoiceOn: "2026-12-02" }).status, "closed");
  assert.equal(s({}).status, "check");
  assert.equal(s({ paymentMode: "other" }).status, "na");
});

test("Cash clock for saved orders: a new order starts at the POD step; the sample is 50 days late", () => {
  const today = new Date(2026, 11, 8);
  assert.equal(P.cashClockFor(P.newOrder(today), today).stage, "pod");
  const s = P.cashClockFor(P.sampleOrder(today), today);
  assert.equal(s.stage, "late");
  assert.equal(s.lateDays, 50);
  assert.equal(s.levers[0].status, "now");
  assert.equal(s.levers[0].cost, null, "nothing left to discount early");
  const paid = P.cashClockFor({ ...P.sampleOrder(today), paidOn: "2026-10-20" }, today);
  assert.equal(paid.stage, "paid");
  assert.match(paid.action.title, /Paid on 20 Oct 2026/);
});
