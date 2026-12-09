"""GeM-Ready's deterministic bid-check engine, in Python.

Pure standard library: no AI, no network. It checks a GeM bid's requirements against a seller's own
records and says what to fix. It never bids, sets a price, signs or contacts GeM; the buyer evaluates
the bid, and GeM or a court settles disputes.
"""
from .engine import run_audit

__all__ = ["run_audit"]
