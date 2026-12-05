"""Free and Premium (plan "license", T1): the limits, the built-in 7-day trial and the school-year price calculator.

Pure rules with no database and no Flask, so license_state.py (the routes) and the tests can use them directly.

Free: 2 classes, 100 checked answer sheets in each term, no Consolidator, no random raw-score fill. Premium: none of these.
Trial: one time per installation, 7 days counted from the day it is started (day 1 = the start day), full Premium. It is judged on the
clock-guarded day from license_state, so turning the PC clock back does not extend it.
Price: a school year has PERIODS_PER_YEAR periods (terms). The buyer picks the periods to be used; the total comes from PRICE_BY_COUNT
(1 term 130, 2 terms 230, all 3 terms 299: each extra term costs less and the full year is the best price). A seller override
PRICE_PER_PERIOD (app.config) still works as count x price, never more than the full-year price.
"""
import re
from datetime import date, timedelta

TRIAL_DAYS = 7
LIMITS = {"classes": 2, "sheets": 100}

# What a license CODE can switch on, one by one (plan "features"). The seller ticks them in KatuwangKeys; they are signed inside the code as
# "feat", so no new build is needed to sell a different set. A code with no "feat" (made before this) opens all of them.
FEATURES = ("unlimited_classes", "unlimited_sheets", "consolidator", "random_fill")
FEATURE_LABEL = {"unlimited_classes": "Unlimited classes", "unlimited_sheets": "Unlimited answer sheets", "consolidator": "Consolidator", "random_fill": "Fill the raw scores at random"}
LIMIT_FEATURE = {"classes": "unlimited_classes", "sheets": "unlimited_sheets"}

PERIOD_KEYS = ("1", "2", "3")  # the term values a test can have (records.py); the Free sheet count is kept per term
PERIODS_PER_YEAR = 3  # DepEd Order No. 009, s. 2026: the school year has THREE terms from SY 2026-2027 (it was four quarters)
PERIOD_NAMES = ("1st Term", "2nd Term", "3rd Term")
CURRENCY = "PHP"
PRICE_FULL_YEAR = 299  # decided 2026-12-05: one school year (a year costs this, not 3 x PRICE_PER_PERIOD)
PRICE_BY_COUNT = {1: 130, 2: 230, 3: PRICE_FULL_YEAR}  # decided 2026-12-06: price by the NUMBER of terms bought (legal texts and site.json say the same)
PRICE_PER_PERIOD = PRICE_BY_COUNT[1]  # one term; shown as "perPeriod". Only an override in app.config makes the total count x price.
PRICE_PROMO = 200  # decided 2026-12-05: limited promo code, full school year only
PROMO_SLOTS = 10  # the first 10 buyers; counted by the seller's tool (this app is offline and cannot count them)
SCHOOL_YEAR_DAYS = 365  # a school-year license runs this many days from its start, so days left when the school year ends carry over to the next one
DAYS_PER_PERIOD = SCHOOL_YEAR_DAYS // PERIODS_PER_YEAR

_SY = re.compile(r"^(\d{4})-(\d{4})$")


class PriceError(ValueError):
    pass


# ---------------------------------------------------------------- trial
def trial_info(record, today):
    """record: the stored {\"startedOn\": ISO day} or None. Returns state available / active / ended, with daysLeft and endsOn."""
    try:
        start = date.fromisoformat(record["startedOn"])
    except (TypeError, KeyError, ValueError):
        return {"state": "available", "daysLeft": TRIAL_DAYS, "endsOn": None, "days": TRIAL_DAYS}
    ends = start + timedelta(days=TRIAL_DAYS - 1)  # the last day it still works
    left = (ends - today).days + 1
    return {"state": "active" if left > 0 else "ended", "daysLeft": max(left, 0), "endsOn": ends.isoformat(), "days": TRIAL_DAYS}


def tier_of(enforced, license_state, trial_state):
    """Returns (tier, source). Not enforced (dev build) = everything open = premium."""
    if not enforced:
        return "premium", "dev"
    if license_state in ("active", "grace"):
        return "premium", "license"
    if trial_state == "active":
        return "premium", "trial"
    return "free", "none"


def features_for(enforced, source, info=None):
    """The features that are open, as a list in FEATURES order. Dev build (not enforced) and the trial open all of them; no license means none;
    a license opens the ones its code lists (`info["feat"]`), or all of them when the code has no such list (an older code)."""
    if not enforced or source in ("dev", "trial"):
        return list(FEATURES)
    if source == "license":
        feat = (info or {}).get("feat")
        return list(FEATURES) if feat is None else [f for f in FEATURES if f in feat]
    return []


# ---------------------------------------------------------------- price
def school_year_of(day):
    """School year of a day: starts in June (2026-06 .. 2027-05 is 2026-2027)."""
    start = day.year if day.month >= 6 else day.year - 1
    return f"{start}-{start + 1}"


def quote(first, last, school_year, per_period=None, full_year=PRICE_FULL_YEAR, promo=False, promo_price=PRICE_PROMO):
    """Total for periods first..last (1-based, inclusive) of `school_year`. `promo` = the buyer holds one of the PROMO_SLOTS promo codes
    (full school year only). `validDays` is how long the license runs from its start; it is not cut at the end of the school year."""
    if not isinstance(first, int) or not isinstance(last, int) or not 1 <= first <= last <= PERIODS_PER_YEAR:
        raise PriceError(f"Choose periods from 1 to {PERIODS_PER_YEAR}, the first not after the last.")
    m = _SY.match(school_year or "")
    if not m or int(m.group(2)) != int(m.group(1)) + 1:
        raise PriceError("The school year must look like 2026-2027.")
    count = last - first + 1
    if per_period is None:  # the normal ladder
        by_period = count * PRICE_BY_COUNT[1]
        total = PRICE_BY_COUNT[count] if full_year == PRICE_FULL_YEAR or count != PERIODS_PER_YEAR else full_year
    else:  # a seller override: count x price, the full year never above its own price
        by_period = count * per_period
        total = min(by_period, full_year) if count == PERIODS_PER_YEAR else by_period
    use_promo = bool(promo) and count == PERIODS_PER_YEAR
    if use_promo:
        total = min(total, promo_price)
    days = SCHOOL_YEAR_DAYS if count == PERIODS_PER_YEAR else count * DAYS_PER_PERIOD
    return {"schoolYear": school_year, "currency": CURRENCY, "periods": [{"no": n, "name": PERIOD_NAMES[n - 1]} for n in range(first, last + 1)],
            "count": count, "perPeriod": PRICE_BY_COUNT[1] if per_period is None else per_period, "fullYear": full_year, "promo": use_promo, "total": total, "saved": by_period - total,
            "validDays": days, "carryOver": True}
