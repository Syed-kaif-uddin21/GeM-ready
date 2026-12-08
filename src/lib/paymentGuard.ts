/*
 * Order records and reference data left from GeM-Ready's payment guard.
 * The payment screen was removed on 8 Dec 2026 so the app stays focused on the pre-bid check and the bid
 * packet. This file keeps only what stored data and the server still need:
 * - PaymentOrder: the shape of orders already saved in a workspace, so the database keeps them as they are;
 * - SOURCES and BANK_RATES: reference data, each with its source.
 * Nothing in the app shows or calculates payments now.
 */

export interface Source {
  t: string;
  u: string;
}

export const SOURCES = {
  gemOM: {
    t: "Ministry of Finance (Dept of Expenditure) OM No. F.6/18/2019-PPD, 3 Jul 2020",
    u: "https://www.staffnews.in/2020/07/charging-of-interest-on-delayed-payments-in-government-e-marketplace-gem.html",
  },
  gemIncident: {
    t: 'GeM Incident Management policy v14.10 (applies from 9 Jun 2026): item 23 "Delay in payment post CRAC generation" is raised by the seller against the buyer; clause 3.2(v) allows it from CRAC until payment shows "Completed", once that function is live',
    u: "https://assets-bg.gem.gov.in/resources/upload/shared_doc/im-policy_1785130926.pdf",
  },
  gtc: {
    t: "GeM General Terms and Conditions v1.29 (25 Mar 2026), cl.12(A)(i): goods are paid within 10 days of CRAC and online bill submission, unless the bid's own terms say otherwise",
    u: "https://assets-bg.gem.gov.in/resources/upload/shared_doc/gtc/new-GTC-on-1774431996.pdf",
  },
  msmed: {
    t: "MSMED Act 2006: s.2(a)-(b) acceptance is the delivery day unless the buyer objects in writing within 15 days; s.2(n) supplier; s.15 agreed period at most 45 days from acceptance; s.16 interest",
    u: "https://prsindia.org/files/bills_acts/acts_parliament/2006/the-micro-small-and-medium-enterprises-development-act-2006.pdf",
  },
  traders: {
    t: "MSME Ministry OM, 2 Jul 2021: Udyam benefits for retail and wholesale traders limited to priority-sector lending (RBI circular, 7 Jul 2021)",
    u: "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12126&Mode=0",
  },
  silpi: {
    t: "Silpi Industries (SC 2021) and Mahakali Foods (SC 2023): register before the contract. NBCC (SC 2025) referred this to a larger bench",
    u: "https://www.livelaw.in/articles/register-msmes-arbitration-act-287903",
  },
  odrPortal: {
    t: "MSME ODR portal: the only route for new delayed-payment cases since 15 Oct 2025, replacing MSME Samadhaan for new filings",
    u: "https://odr.msme.gov.in/",
  },
  msme1: {
    t: "MCA order, 22 Jan 2019 (Companies Act s.405): companies report dues to micro and small enterprises pending over 45 days in half-yearly Form MSME-1",
    u: "https://taxguru.in/company-law/form-msme-1-furnishing-return-roc.html/",
  },
  s43bh: {
    t: "Income-tax Act s.43B(h), from FY 2023-24 (s.37(2)(g) of the Income-tax Act 2025 from 1 Apr 2026, per a Rajya Sabha reply of Jul 2026): a buyer may deduct a payment to a micro or small enterprise only in the year it is paid, if paid after the MSMED limit",
    u: "https://taxguru.in/income-tax/finance-ministry-clarifies-section-43bh-45-day-msme-payment-rule.html",
  },
  treds: {
    t: "MSME Ministry notification, Nov 2024: all CPSEs and companies with turnover over Rs 250 crore must be on TReDS invoice-discounting platforms (by 31 Mar 2025)",
    u: "https://taxmann.com/post/blog/companies-with-turnover-above-rs-250-crore-must-get-onboarded-on-trade-receivables-discounting-platforms",
  },
  tredsCpse: {
    t: "MSME Ministry notification, 30 Jun 2026 (PIB, 10 Jul 2026): every operating CPSE must settle invoices from MSMEs through RBI-authorised TReDS platforms",
    u: "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2283195",
  },
  odr: {
    t: "Rajya Sabha reply, reported by KNN on 31 Mar 2026: 26 of 14,814 cases on the MSME ODR portal resolved by 10 Mar 2026; CPSEs owed MSEs Rs 2,406 crore in Feb 2026",
    u: "https://knnindia.co.in/news/newsdetails/msme/over-rs-2400-crore-msme-dues-pending-from-cpses",
  },
  bankRate: {
    t: "RBI Monetary Policy Statement, 4 Dec 2026: repo 6.00%, so the Bank Rate is 6.25%. Check rbi.org.in before filing",
    u: "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64116",
  },
} satisfies Record<string, Source>;

/*
 * RBI Bank Rate history since Aug 2026, so a claim can use the rate in force on a given date.
 * Which date's rate s.16 uses (the day interest starts, or each month's rate) is not settled: confirm with a CA.
 */
export const BANK_RATES: { from: string; rate: number; src: Source }[] = [
  {
    from: "2026-08-05",
    rate: 5.5,
    src: {
      t: "RBI policy, 5 Aug 2026: repo 5.25%, Bank Rate 5.50%",
      u: "https://www.business-standard.com/finance/news/rbi-mpc-repo-rate-unchanged-neutral-stance-inflation-growth-126080500325_1.html",
    },
  },
  {
    from: "2026-10-07",
    rate: 5.75,
    src: {
      t: "RBI Monetary Policy Statement, 7 Oct 2026: repo 5.50%, Bank Rate 5.75%",
      u: "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=63742",
    },
  },
  { from: "2026-12-04", rate: 6.25, src: SOURCES.bankRate },
];

export type BuyerKind = "dept" | "cpse" | "company";

export interface PaymentOrder {
  id: string;
  /** The bid this order was won from (a TenderSpec id), if known. */
  tenderId?: string;
  /** The day the buyer paid (YYYY-MM-DD). */
  paidOn?: string;
  contract: string;
  invoice: string;
  item: string;
  amountInr: number;
  orderedOn: string; // YYYY-MM-DD
  deliveredOn: string;
  cracOn: string;
  invoiceOn: string;
  /** Days agreed in writing for payment; "" if nothing was agreed. */
  agreedDays: number | "";
  buyer: BuyerKind;
  buyerName: string;
  big: boolean;
  /** Steps the seller had ticked. */
  done: string[];
  /** Bank Rate the seller chose; null meant the RBI rate in force on the day interest started. */
  bankRateOverride: number | null;
  /** True for the made-up sample order. */
  sample?: boolean;
}
