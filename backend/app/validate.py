"""Checks for what the screens send (plan "accounts", A6). Every function returns the CLEAN value or raises `Invalid`.

The database refuses bad rows too (A5), but a CHECK error is not a message a teacher can read, and some things (trimming, casefold
comparison, 'the same learner twice in one upload') are easier to say here. Nothing in this file touches SQL."""

import math
import re
import unicodedata

ID_RE = re.compile(r"[A-Za-z0-9_\-]{1,100}")
BIDI = set("\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069")


class Invalid(Exception):
    """A value the person can fix. `field` names the box on the screen, `message` is shown as it is."""

    def __init__(self, message, field=""):
        super().__init__(message)
        self.message, self.field = message, field


def need_object(value, what="This"):
    if not isinstance(value, dict):
        raise Invalid(f"{what} must be an object.")
    return value


def need_list(value, field, high):
    if not isinstance(value, list):
        raise Invalid("This must be a list.", field)
    if len(value) > high:
        raise Invalid(f"There are too many entries (most {high}).", field)
    return value


def text(value, field, high, required=False, label=None):
    """One line of text: only a string, white space squeezed to single spaces, no control or direction-changing characters."""
    label = label or field
    if value is None and not required:
        return ""
    if not isinstance(value, str):
        raise Invalid(f"{label} must be text.", field)
    out = re.sub(r"\s+", " ", value).strip()
    for ch in out:
        if unicodedata.category(ch) in ("Cc", "Cs", "Co", "Cn") or ch in BIDI:
            raise Invalid(f"{label} has a character that cannot be saved.", field)
    if len(out) > high:
        raise Invalid(f"{label} is too long (most {high} characters).", field)
    if required and not out:
        raise Invalid(f"{label} cannot be empty.", field)
    return out


def whole(value, field, low, high, label=None):
    """A whole number. True/False and 3.5 are refused; 3.0 and "3" are not accepted either (the screen sends numbers)."""
    label = label or field
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise Invalid(f"{label} must be a whole number from {low} to {high}.", field)
    return value


def number(value, field, low, high, label=None, exclusive_low=False):
    label = label or field
    ok = (not isinstance(value, bool)) and isinstance(value, (int, float)) and math.isfinite(value)
    if not ok or value > high or value < low or (exclusive_low and value == low):
        raise Invalid(f"{label} must be a number from {low} to {high}.", field)
    return float(value)


def one_of(value, field, allowed, label=None):
    if not isinstance(value, str) or value not in allowed:
        raise Invalid(f"{label or field} is not one of the allowed choices.", field)
    return value


def record_id(value, field="id"):
    if not isinstance(value, str) or not ID_RE.fullmatch(value):
        raise Invalid("The id is not valid.", field)
    return value


def casefolded(s):
    return unicodedata.normalize("NFC", s).casefold()


def plain_json(value, field, depth=0):
    """A free-form JSON value (a saved choice): strings without lone surrogates or NUL, nesting not deeper than 8, keys that are strings."""
    if depth > 8:
        raise Invalid("That value is nested too deeply.", field)
    if isinstance(value, str):
        try:
            value.encode("utf-8")
        except UnicodeEncodeError:
            raise Invalid("That value has a character that cannot be saved.", field)
        if "\x00" in value:
            raise Invalid("That value has a character that cannot be saved.", field)
    elif isinstance(value, list):
        for item in value:
            plain_json(item, field, depth + 1)
    elif isinstance(value, dict):
        for key, item in value.items():
            plain_json(key, field, depth + 1)
            plain_json(item, field, depth + 1)
    return value
