"""Logic of the Katuwang license tool (no window, no Flask). Plan "license" S8.

Files live beside the tool, in the folder `KatuwangKeys_data`:
  private/private.key   your secret key (64 hex characters). NEVER give or send this.
  private/clients.csv   one row per sale
  licenses/*.lic        one code file per sale
The code format is the one `backend/app/license_check.py` reads, and that file is used here to sign and to check, so they cannot drift.
"""
import csv
import importlib
import json
import os
import sys
import types
from datetime import date, datetime, timedelta
from pathlib import Path

PLANS = ("trial", "periods", "yearly", "monthly", "school")
SELL_PLANS = ("trial", "periods", "yearly")  # shown in the window; monthly and school stay readable for codes made before T7
PLAN_LABEL = {"trial": "Premium - Trial (7 days)", "periods": "Premium - Terms", "yearly": "Premium - School year", "monthly": "Premium - Monthly", "school": "Premium - School (yearly)"}
# T7: school_year, periods, promo (Y = this sale used one of the promo codes) and price were added at the END, so an older clients.csv still opens.
# comply C13: consent and erasure columns, again at the END. promo_ok_date = the day they said yes to promos; testimonial_ok = Y/N; erase_requested / erased_on = dates;
# keep_until = the day their subscription ends (the privacy text says buyer records are kept until then).
COLUMNS = ["name", "contact", "plan", "issued", "expires", "key_id", "paid", "promo_ok", "note", "file", "school_year", "periods", "promo", "price", "features",
           "promo_ok_date", "testimonial_ok", "erase_requested", "erased_on", "keep_until", "pay_ref", "receipt"]
# comply C2d: pay_ref = how it was paid and the reference (GCash ref no. ...); receipt = the file name of the saved receipt copy.
RECEIPT_DEFAULTS = {"seller": "Katuwang - Teacher's Companion", "contact": "katuwangteachers@gmail.com  |  facebook.com/KatuwangTeachers",
                    "footer": "This is an acknowledgment of payment. It is not a BIR-registered official receipt."}
REFUND_NOTE = "Refund: see the Refund Policy in Katuwang (Legal). Full refund in the first 7 days if it cannot be made to work; after that, pro-rated by unused days."
ERASED_NAME = "(erased)"


def _load_license_modules():
    """Load ed25519 + license_check from backend/app without importing Flask (the package __init__ needs it)."""
    if "kt_lic" not in sys.modules:
        base = Path(getattr(sys, "_MEIPASS", "")) / "kt_lic" if getattr(sys, "frozen", False) else Path(__file__).resolve().parents[2] / "backend" / "app"
        pkg = types.ModuleType("kt_lic")
        pkg.__path__ = [str(base)]
        sys.modules["kt_lic"] = pkg
    return importlib.import_module("kt_lic.ed25519"), importlib.import_module("kt_lic.license_check")


ed25519, lc = _load_license_modules()
tiers = importlib.import_module("kt_lic.tiers")  # the same prices and days the app's price calculator uses
FEATURES = tiers.FEATURES  # plan "features": what a code can switch on, ticked per sale in the window (signed into the code as "feat")
FEATURE_LABEL = tiers.FEATURE_LABEL
PROMO_SLOTS = tiers.PROMO_SLOTS


def data_dir():
    """KatuwangKeys_data beside the exe (or beside this file when run as a script)."""
    here = Path(sys.executable).parent if getattr(sys, "frozen", False) else Path(__file__).resolve().parent
    return here / "KatuwangKeys_data"


class Store:
    def __init__(self, root=None):
        self.root = Path(root) if root else data_dir()
        self.private = self.root / "private"
        self.licenses = self.root / "licenses"
        self.receipts = self.root / "receipts"
        self.receipt_file = self.private / "receipt.json"
        self.key_file = self.private / "private.key"
        self.csv_file = self.private / "clients.csv"

    # ---- key ----
    def has_key(self):
        return self.key_file.is_file()

    def _secret(self):
        text = "".join(self.key_file.read_text(encoding="ascii").split())
        secret = bytes.fromhex(text)
        if len(secret) != 32:
            raise ValueError("The private key file is not 64 hex characters.")
        return secret

    def public_hex(self):
        return ed25519.public_key(self._secret()).hex()

    def make_key(self):
        if self.has_key():
            raise ValueError("A key already exists. Making a new one would stop every code you sold from working in new builds.")
        self.private.mkdir(parents=True, exist_ok=True)
        self.key_file.write_text(os.urandom(32).hex(), encoding="ascii")
        return self.public_hex()

    def import_key(self, hex_text):
        secret = bytes.fromhex("".join(str(hex_text).split()))
        if len(secret) != 32:
            raise ValueError("A private key is 64 hex characters.")
        if self.has_key():
            raise ValueError("A key already exists here. Move private.key away first if you really mean to replace it.")
        self.private.mkdir(parents=True, exist_ok=True)
        self.key_file.write_text(secret.hex(), encoding="ascii")
        return self.public_hex()

    def backup_key(self, folder):
        target = Path(folder) / "KatuwangKeys-private-key-BACKUP.txt"
        target.write_text(self.key_file.read_text(encoding="ascii"), encoding="ascii")
        return target

    # ---- dates ----
    @staticmethod
    def end_for(plan, start, periods=(1, tiers.PERIODS_PER_YEAR)):
        """Where a term ends. yearly = a school year = 365 days from the start; periods = 91 days per term bought (same as the app's price page)."""
        if plan == "trial":
            return start + timedelta(days=7)
        if plan == "yearly":
            return start + timedelta(days=tiers.SCHOOL_YEAR_DAYS)
        if plan == "periods":
            first, last = periods
            if not 1 <= first <= last <= tiers.PERIODS_PER_YEAR:
                raise ValueError(f"Choose terms from 1 to {tiers.PERIODS_PER_YEAR}, the first not after the last.")
            return start + timedelta(days=(last - first + 1) * tiers.DAYS_PER_PERIOD)
        months = 1 if plan == "monthly" else 12
        month0 = start.month - 1 + months
        year, month = start.year + month0 // 12, month0 % 12 + 1
        last = [31, 29 if year % 4 == 0 and (year % 100 or year % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
        return date(year, month, min(start.day, last))

    # ---- clients ----
    def clients(self):
        if not self.csv_file.is_file():
            return []
        with self.csv_file.open(newline="", encoding="utf-8-sig") as f:
            return [dict(r) for r in csv.DictReader(f)]

    def _write_clients(self, rows):
        self.private.mkdir(parents=True, exist_ok=True)
        tmp = self.csv_file.with_suffix(".tmp")
        with tmp.open("w", newline="", encoding="utf-8") as f:
            extra = []  # columns of a newer or older sheet (for example pay_ref, receipt) are kept at the end, never dropped
            for r in rows:
                extra += [k for k in r if k not in COLUMNS and k not in extra and k is not None]
            w = csv.DictWriter(f, fieldnames=COLUMNS + extra, restval="")
            w.writeheader()
            w.writerows(rows)
        tmp.replace(self.csv_file)

    def _next_id(self):
        top = 0
        for r in self.clients():
            digits = "".join(c for c in r.get("key_id", "") if c.isdigit())
            top = max(top, int(digits or 0))
        return f"k{top + 1:03d}"

    def promo_used(self):
        return sum(1 for r in self.clients() if r.get("promo") == "Y")

    def promo_left(self):
        return max(PROMO_SLOTS - self.promo_used(), 0)

    @staticmethod
    def price(plan, periods=(1, tiers.PERIODS_PER_YEAR), promo=False, school_year=None):
        """Pesos for a sale, from the same rules as the app (tiers.quote). Trial is free; the older monthly / school plans have no price here."""
        if plan == "trial":
            return 0
        if plan not in ("yearly", "periods"):
            return None
        first, last = (1, tiers.PERIODS_PER_YEAR) if plan == "yearly" else periods
        return tiers.quote(first, last, school_year or tiers.school_year_of(date.today()), promo=promo and plan == "yearly")["total"]

    def renew_start(self, row, today=None):
        """A renewal starts from the LATER of today and the current end, so one bought early loses no days."""
        today = today or date.today()
        try:
            current = date.fromisoformat(row["expires"])
        except (KeyError, ValueError):
            return today
        return max(today, current)

    # ---- issue ----
    def issue(self, name, plan, issued, expires, contact="", paid=False, promo_ok=False, note="", periods=None, promo=False, school_year=None, features=None, pay_ref=""):
        """pay_ref: how it was paid and the reference, printed on the receipt. periods: (first, last) terms for plan "periods"; promo: this sale uses one of the PROMO_SLOTS promo codes (school year only).
        features: the names from FEATURES this code opens; None = all of them. It is always written into the code, so a feature added to the app
        later is NOT opened by codes you already made (only codes with no list at all, made before plan "features", open everything)."""
        name = (name or "").strip()
        if not name:
            raise ValueError("Type the client's name.")
        if plan not in PLANS:
            raise ValueError("Pick a plan.")
        if expires < issued:
            raise ValueError("The end date is before the start date.")
        if not self.has_key():
            raise ValueError("Make your key first (tab My key).")
        if plan == "periods":
            if not periods or not 1 <= periods[0] <= periods[1] <= tiers.PERIODS_PER_YEAR:
                raise ValueError(f"Choose terms from 1 to {tiers.PERIODS_PER_YEAR}, the first not after the last.")
        else:
            periods = (1, tiers.PERIODS_PER_YEAR) if plan == "yearly" else None
        if promo:
            if plan != "yearly":
                raise ValueError("A promo code is only for a full school year.")
            if self.promo_left() <= 0:
                raise ValueError(f"All {PROMO_SLOTS} promo codes are already used.")
        features = list(FEATURES) if features is None else [f for f in FEATURES if f in set(features)]
        if not features:
            raise ValueError("Tick at least one feature, or the code opens nothing.")
        sy = school_year or (tiers.school_year_of(issued) if plan in ("yearly", "periods") else None)
        price = self.price(plan, periods or (1, tiers.PERIODS_PER_YEAR), promo, sy)
        key_id = self._next_id()
        fields = {"v": 1, "id": key_id, "name": name, "plan": plan, "issued": issued.isoformat(), "expires": expires.isoformat()}
        if sy:
            fields["sy"] = sy
        if plan in ("yearly", "periods"):
            fields["periods"] = f"{periods[0]}-{periods[1]}"
        if promo:
            fields["promo"] = True
        fields["feat"] = features
        payload = json.dumps(fields, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        code = lc.PREFIX + lc.b64encode(payload) + "." + lc.b64encode(ed25519.sign(self._secret(), payload))
        lc.read(code, bytes.fromhex(self.public_hex()))  # never hand out a code that does not check
        self.licenses.mkdir(parents=True, exist_ok=True)
        safe = "".join(c if c.isalnum() else "_" for c in name)[:30].strip("_") or "client"
        fname = f"{key_id}_{safe}_{expires.isoformat()}.lic"
        (self.licenses / fname).write_text(code + "\n", encoding="ascii")
        rows = self.clients()
        rows.append({"name": name, "contact": contact, "plan": plan, "issued": issued.isoformat(), "expires": expires.isoformat(),
                     "key_id": key_id, "paid": "Y" if paid else "N", "promo_ok": "Y" if promo_ok else "N", "note": note, "file": fname,
                     "school_year": sy or "", "periods": fields.get("periods", ""), "promo": "Y" if promo else "N", "features": ",".join(features), "promo_ok_date": issued.isoformat() if promo_ok else "", "testimonial_ok": "N", "keep_until": expires.isoformat(), "pay_ref": (pay_ref or "").strip(), "receipt": "",
                     "price": "" if price is None else price})
        self._write_clients(rows)
        if plan in ("yearly", "periods"):  # a sale keeps a receipt copy; the free trial has nothing to pay
            self.save_receipt(key_id)
        return code, fname

    # ---- comply C2d: receipts ----
    def receipt_settings(self):
        """private/receipt.json: seller, contact and footer. Made with the defaults on first use; edit the file to change the text."""
        if not self.receipt_file.is_file():
            self.private.mkdir(parents=True, exist_ok=True)
            self.receipt_file.write_text(json.dumps(RECEIPT_DEFAULTS, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        try:
            data = json.loads(self.receipt_file.read_text(encoding="utf-8-sig"))
        except ValueError:
            data = {}
        return {k: str(data.get(k) or v) for k, v in RECEIPT_DEFAULTS.items()}

    @staticmethod
    def receipt_no(key_id):
        return "KT-" + (key_id or "")

    def receipt_text(self, row):
        """The receipt as plain text. Never prints the buyer's phone or Messenger; an erased client has no receipt."""
        if self.is_erased(row):
            raise ValueError("This client was erased, so there is no receipt.")
        cfg = self.receipt_settings()
        plan = row.get("plan", "")
        what = PLAN_LABEL.get(plan, plan)
        if row.get("school_year") and plan in ("yearly", "periods"):
            what += f", SY {row['school_year']}" + (f", terms {row['periods'].replace('-', ' to ')}" if plan == "periods" and row.get("periods") else "")
        price = (row.get("price") or "").strip()
        amount = f"PHP {price}" + (" (promo price)" if row.get("promo") == "Y" else "") if price else "(see your payment record)"
        lines = [cfg["seller"], cfg["contact"], "", "ACKNOWLEDGMENT OF PAYMENT", f"No.        {self.receipt_no(row.get('key_id'))}",
                 f"Date       {row.get('issued', '')}", f"Received from  {row.get('name', '')}", f"For        {what}",
                 f"Valid      {row.get('issued', '')} to {row.get('expires', '')}", f"Amount     {amount}",
                 f"Paid by    {(row.get('pay_ref') or '').strip() or '(not written down)'}", f"Key ID     {row.get('key_id', '')}", "", REFUND_NOTE, "", cfg["footer"]]
        return "\n".join(lines) + "\n"

    def save_receipt(self, key_id):
        """Writes receipts/KT-k001_<name>.txt (again, if it exists) and notes the file name in the clients sheet. Returns the file name."""
        row = next((r for r in self.clients() if r.get("key_id") == key_id), None)
        if row is None:
            raise ValueError("That client was not found.")
        text = self.receipt_text(row)
        safe = "".join(ch if ch.isalnum() else "_" for ch in row.get("name", ""))[:30].strip("_") or "client"
        fname = f"{self.receipt_no(key_id)}_{safe}.txt"
        self.receipts.mkdir(parents=True, exist_ok=True)
        (self.receipts / fname).write_text(text, encoding="utf-8")
        self._update(key_id, {"receipt": fname})
        return fname

    # ---- comply C13: consent and erasure (items 11, 18, 20) ----
    @staticmethod
    def is_erased(row):
        return bool((row.get("erased_on") or "").strip())

    def _update(self, key_id, changes):
        rows = self.clients()
        for r in rows:
            if r.get("key_id") == key_id:
                r.update(changes)
                self._write_clients(rows)
                return r
        raise ValueError("That client was not found.")

    def set_promo_ok(self, key_id, ok, today=None):
        """They said yes (or no) to promo messages. The day is kept as proof; saying no clears it."""
        today = today or date.today()
        return self._update(key_id, {"promo_ok": "Y" if ok else "N", "promo_ok_date": today.isoformat() if ok else ""})

    def set_testimonial_ok(self, key_id, ok):
        return self._update(key_id, {"testimonial_ok": "Y" if ok else "N"})

    def promo_list(self):
        """Clients you may send a promo to: said yes, and not erased."""
        return [r for r in self.clients() if r.get("promo_ok") == "Y" and not self.is_erased(r)]

    def due_for_erasure(self, today=None):
        """Not erased and the subscription ended before today: the privacy text says records are kept until then."""
        today = today or date.today()
        out = []
        for r in self.clients():
            try:
                end = date.fromisoformat(r.get("keep_until") or r.get("expires") or "")
            except ValueError:
                continue
            if end < today and not self.is_erased(r):
                out.append(r)
        return out

    def erase_client(self, key_id, today=None):
        """Item 20. Clears name, contact and note, deletes the .lic file (the name is written inside the code), and stamps the day.
        Kept: key id, plan, dates, school year, terms, price and paid, because those are your sales figures, not their personal data.
        The code already sent stays valid on their computer: a signed code cannot be taken back."""
        today = today or date.today()
        target = next((r for r in self.clients() if r.get("key_id") == key_id), None)
        if target is None:
            raise ValueError("That client was not found.")
        if self.is_erased(target):
            raise ValueError("This client is already erased.")
        if target.get("file"):
            try:
                (self.licenses / target["file"]).unlink()
            except FileNotFoundError:
                pass
        if target.get("receipt"):  # the receipt copy carries the buyer's name
            try:
                (self.receipts / target["receipt"]).unlink()
            except FileNotFoundError:
                pass
        changes = {"name": ERASED_NAME, "contact": "", "note": "", "file": "", "promo_ok": "N", "promo_ok_date": "", "testimonial_ok": "N",
                   "erased_on": today.isoformat(), "erase_requested": target.get("erase_requested") or today.isoformat()}
        for k in ("pay_ref", "receipt"):  # columns of a newer sheet, when present
            if k in target:
                changes[k] = ""
        return self._update(key_id, changes)

    def code_of(self, row):
        path = self.licenses / row.get("file", "")
        return path.read_text(encoding="ascii").strip() if path.is_file() else ""

    def check(self, code):
        """(info dict, state word, days left) or raises lc.LicenseError. Uses YOUR key, so it also proves the key matches."""
        info = lc.read(code, bytes.fromhex(self.public_hex()))
        st, left = lc.state(info, date.today())
        return info, st, left


PREMIUM_GIVES = "Premium gives you unlimited classes, unlimited checked answer sheets, the Consolidator and the random fill in the Builder."
GIVES_WORDS = {"unlimited_classes": "unlimited classes", "unlimited_sheets": "unlimited checked answer sheets", "consolidator": "the Consolidator", "random_fill": "the random fill in the Builder"}


def features_of(text):
    """The feature names in a clients.csv cell ("a,b"). An empty cell is a code made before plan "features": all of them."""
    names = [n for n in (text or "").split(",") if n in FEATURES]
    return names if (text or "").strip() else list(FEATURES)


def gives_text(features=None):
    """The sentence of the client message about what the code opens. `features`: a list of names, or None for all."""
    names = list(FEATURES) if features is None else [n for n in FEATURES if n in features]
    if names == list(FEATURES):
        return PREMIUM_GIVES
    if not names:
        return "This code opens no extra features."
    words = [GIVES_WORDS[n] for n in names]
    return "This code gives you " + (", ".join(words[:-1]) + " and " + words[-1] if len(words) > 1 else words[0]) + "."


def message_for(name, plan, expires, code, school_year=None, periods=None, features=None):
    """Plain delivery text for GCash / Messenger / Viber. Says what Premium unlocks and which school year and terms were bought."""
    what = PLAN_LABEL.get(plan, plan)
    if school_year and plan in ("yearly", "periods"):
        what += f", SY {school_year}" + (f", terms {periods.replace('-', ' to ')}" if plan == "periods" and periods else "")
    return (f"Hi {name}, thank you! Here is your Katuwang license ({what}, valid until {expires}).\n{gives_text(features)}\n\n"
            "How to use it:\n1. Open Katuwang.\n2. Go to License (bottom of the left menu).\n3. Paste the code below, then press Activate.\n\n"
            f"{code}\n\nPlease keep this message. Your days count every day, also on weekends and vacation. Reply here if you need help.")


def days_left(row, today=None):
    try:
        return (date.fromisoformat(row["expires"]) - (today or date.today())).days
    except (KeyError, ValueError):
        return None
