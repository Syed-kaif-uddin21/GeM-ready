"""Small pure helpers shared by the checks: dates, numbers, PAN and GSTIN.

Each one mirrors a helper in the TypeScript app so both engines give the same answer:
dates as in src/lib/rulesEngine.ts, GSTIN and PAN as in src/lib/docExtractor.ts.
"""
from __future__ import annotations

import math
import re
from datetime import date, timedelta

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def parse_iso(iso: str | None) -> date | None:
    """YYYY-MM-DD to a date, or None when empty or malformed."""
    if not iso:
        return None
    try:
        y, m, d = (int(p) for p in iso.split("-"))
        return date(y, m, d)
    except (ValueError, TypeError):
        return None


def add_days_iso(iso: str, days: int) -> str:
    """addDaysISO: the date `days` after `iso`, or "" when `iso` is empty."""
    d = parse_iso(iso)
    if d is None:
        return ""
    return (d + timedelta(days=days)).isoformat()


def diff_days_iso(from_iso: str, to_iso: str) -> float:
    """diffDaysISO: whole days from one date to another, NaN when either is missing."""
    a, b = parse_iso(from_iso), parse_iso(to_iso)
    if a is None or b is None:
        return math.nan
    return float((b - a).days)


def format_display_date(iso: str | None) -> str:
    """formatDisplayDate: 2027-04-15 -> 15-Apr-2027."""
    d = parse_iso(iso)
    if d is None:
        return "date not found"
    return f"{d.day:02d}-{MONTHS[d.month - 1]}-{d.year}"


def js_num(x: float | int) -> str:
    """A number printed the way a JavaScript template string prints it (NaN, 26, 2.5)."""
    if isinstance(x, float):
        if math.isnan(x):
            return "NaN"
        if x.is_integer():
            return str(int(x))
    return str(x)


def fixed2(x: float) -> str:
    """Number.prototype.toFixed(2)."""
    return f"{x:.2f}"


def en_in(x: float | int) -> str:
    """Number.prototype.toLocaleString("en-IN"): 4850000 -> 48,50,000 (up to 3 decimals)."""
    neg = x < 0
    x = abs(x)
    whole = int(x)
    frac = round(x - whole, 3)
    if frac >= 1:  # rounding carried over, e.g. 0.9996
        whole, frac = whole + 1, 0.0
    s = str(whole)
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        s = ",".join(groups + [tail])
    if frac:
        s += ("%.3f" % frac)[1:].rstrip("0")
    return ("-" if neg else "") + s


# --- PAN and GSTIN -------------------------------------------------------------------------------

GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
GSTIN_RE = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
PAN_RE = re.compile(r"^[A-Z]{5}\d{4}[A-Z]$")

PAN_HOLDER = {
    "P": "Individual / proprietor",
    "C": "Company",
    "H": "Hindu Undivided Family",
    "F": "Firm / LLP",
    "A": "Association of Persons",
    "T": "Trust",
    "B": "Body of Individuals",
    "L": "Local authority",
    "J": "Artificial juridical person",
    "G": "Government",
}

GST_STATES = {
    "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
    "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
    "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
    "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
    "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
    "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
    "35": "Andaman & Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
    "97": "Other Territory", "99": "Centre Jurisdiction",
}


def gstin_check_digit_ok(gstin: str) -> bool:
    """gstinCheckDigitOk: the 15th character is the mod-36 check character of the first 14."""
    g = (gstin or "").strip().upper()
    if not GSTIN_RE.match(g):
        return False
    total = 0
    for i in range(14):
        p = GST_CHARS.index(g[i]) * (2 if i % 2 else 1)
        total += p // 36 + p % 36
    return GST_CHARS[(36 - total % 36) % 36] == g[14]


def pan_holder_type(pan: str) -> str | None:
    """The 4th character of a PAN says what kind of holder it belongs to."""
    p = (pan or "").strip().upper()
    return PAN_HOLDER.get(p[3]) if len(p) >= 4 else None


def gst_state(gstin: str) -> str | None:
    """The first two digits of a GSTIN are the state code."""
    return GST_STATES.get((gstin or "").strip()[:2])


def mii_class(local_content_pct: float) -> str:
    """Make in India class from local content (as in the app): Class-I >= 50, Class-II > 20."""
    if local_content_pct >= 50:
        return "Class-I"
    if local_content_pct > 20:
        return "Class-II"
    return "Non-local"
