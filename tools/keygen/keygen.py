"""Katuwang license key tool - for the SELLER only (plan "license" S2).

Never put the tools/ folder, or anything from tools/keygen/private/, in the client build or in a zip you send out.
Run from the project folder:  python tools/keygen/keygen.py --help

  keys                      make your signing key pair (once)
  issue --name ... --plan   make a license code for a client, and log them in clients.csv
  verify CODE-or-.lic file  read a code the way the app does
  list [--due DAYS]         your clients, newest expiry last; --due shows who needs renewal within DAYS

Needs only Python 3.9+. Flask is NOT needed: the two app files it uses are loaded directly.
"""
import argparse
import calendar
import csv
import importlib
import json
import os
import re
import sys
import types
import unicodedata
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent  # the project folder (next to backend/ and src/)


def _load_app_modules():
    """backend/app/__init__.py needs Flask, so give the two files a tiny package of their own instead of importing backend.app."""
    pkg = types.ModuleType("_ktw")
    pkg.__path__ = [str(ROOT / "backend" / "app")]
    sys.modules["_ktw"] = pkg
    return importlib.import_module("_ktw.ed25519"), importlib.import_module("_ktw.license_check")


ed, lc = _load_app_modules()

COLUMNS = ["key_id", "name", "contact", "plan", "issued", "expires", "paid", "promo_ok", "note"]
TERMS = {"trial": ("days", 7), "monthly": ("months", 1), "yearly": ("months", 12), "school": ("months", 12)}  # defaults; --expires overrides


class ToolError(Exception):
    pass


def add_months(day, months):
    year, month = divmod(day.month - 1 + months, 12)
    year, month = day.year + year, month + 1
    return date(year, month, min(day.day, calendar.monthrange(year, month)[1]))


def parse_day(text, what):
    try:
        return date.fromisoformat(text)
    except (TypeError, ValueError):
        raise ToolError(f"{what} must be a date like 2027-12-31.")


def default_expiry(plan, issued):
    unit, amount = TERMS[plan]
    return issued + timedelta(days=amount) if unit == "days" else add_months(issued, amount)


# ---- files -----------------------------------------------------------------------------------------------------------------------------

def key_path(home):
    return home / "signing.key"


def load_secret(home):
    path = key_path(home)
    if not path.is_file():
        raise ToolError(f"No signing key in {home}. Run the `keys` command first.")
    text = path.read_text(encoding="ascii").strip()
    if not re.fullmatch(r"[0-9a-f]{64}", text):
        raise ToolError(f"{path} is not a valid signing key (64 hex characters).")
    return bytes.fromhex(text)


def read_clients(home):
    path = home / "clients.csv"
    if not path.is_file():
        return []
    with open(path, newline="", encoding="utf-8-sig") as f:  # utf-8-sig: also fine after Excel re-saved it
        return list(csv.DictReader(f))


def append_client(home, row):
    path = home / "clients.csv"
    fresh = not path.is_file()
    with open(path, "a", newline="", encoding="utf-8-sig" if fresh else "utf-8") as f:  # BOM only on a new file so Excel shows ñ correctly
        writer = csv.DictWriter(f, fieldnames=COLUMNS, extrasaction="ignore")
        if fresh:
            writer.writeheader()
        writer.writerow(row)


def next_key_id(rows):
    numbers = [int(m.group(1)) for r in rows if (m := re.fullmatch(r"k(\d+)", (r.get("key_id") or "").strip()))]
    return f"k{max(numbers, default=0) + 1:03d}"


def safe_name(text):
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")  # Ñora Peña -> Nora Pena, for the file name only
    return re.sub(r"[^A-Za-z0-9]+", "_", plain).strip("_")[:40] or "client"


# ---- commands --------------------------------------------------------------------------------------------------------------------------

def cmd_keys(args, home, today):
    path = key_path(home)
    if path.exists() and not args.force:
        raise ToolError(f"{path} already exists. A new pair would make EVERY code you have issued stop working. Use --force only if you mean it.")
    home.mkdir(parents=True, exist_ok=True)
    secret = os.urandom(32)
    path.write_text(secret.hex() + "\n", encoding="ascii")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    pub = ed.public_key(secret).hex()
    (home / "public.key.txt").write_text(pub + "\n", encoding="ascii")
    print(f"Signing key written to {path}")
    print("BACK IT UP NOW in two places (not in the project, not in a zip you send out). If it is lost, every client needs a new build.")
    print()
    print("Public key (safe to share). Put it in backend/app/license_check.py:")
    print(f'PUBLIC_KEY_HEX = "{pub}"')
    return 0


def cmd_issue(args, home, today):
    secret = load_secret(home)
    name = (args.name or "").strip()
    if not name or len(name) > 120:
        raise ToolError("--name is needed (up to 120 characters).")
    if args.plan not in lc.PLANS:
        raise ToolError("--plan must be one of: " + ", ".join(lc.PLANS))
    issued = parse_day(args.issued, "--issued") if args.issued else today
    expires = parse_day(args.expires, "--expires") if args.expires else default_expiry(args.plan, issued)
    if expires < issued:
        raise ToolError("The expiry date is before the issue date.")
    rows = read_clients(home)
    key_id = next_key_id(rows)
    payload = json.dumps({"v": 1, "id": key_id, "name": name, "plan": args.plan, "issued": issued.isoformat(), "expires": expires.isoformat()},
                         separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    code = lc.PREFIX + lc.b64encode(payload) + "." + lc.b64encode(ed.sign(secret, payload))
    lc.read(code, ed.public_key(secret))  # the same check the app does; a code that fails here is never handed out
    (home / "issued").mkdir(parents=True, exist_ok=True)
    lic = home / "issued" / f"{key_id}-{safe_name(name)}.lic"
    lic.write_text(code + "\n", encoding="ascii")
    append_client(home, {"key_id": key_id, "name": name, "contact": args.contact or "", "plan": args.plan, "issued": issued.isoformat(),
                         "expires": expires.isoformat(), "paid": args.paid or "", "promo_ok": (args.promo or "").upper(), "note": args.note or ""})
    print(f"{key_id}  {name}  {args.plan}  {issued.isoformat()} -> {expires.isoformat()}")
    print(f"File: {lic}")
    print()
    print(code)
    return 0


def _public_key(args, home):
    if args.public:
        if not re.fullmatch(r"[0-9a-fA-F]{64}", args.public):
            raise ToolError("--public must be 64 hex characters.")
        return bytes.fromhex(args.public)
    return ed.public_key(load_secret(home))


def cmd_verify(args, home, today):
    text = args.code
    if len(text) < 300 and Path(text).is_file():
        text = Path(text).read_text(encoding="ascii", errors="replace")
    try:
        info = lc.read(text, _public_key(args, home))
    except lc.LicenseError as e:
        print(f"NOT VALID ({e.code}): {e.message}")
        return 1
    status, left = lc.state(info, today)
    print(f"Valid. {info['id']}  {info['name']}  {info['plan']}  {info['issued']} -> {info['expires']}")
    print(f"Today ({today.isoformat()}): {status}, {left} days left" if left >= 0 else f"Today ({today.isoformat()}): {status}, expired {-left} days ago")
    return 0


def cmd_list(args, home, today):
    out = []
    for r in read_clients(home):
        try:
            status, left = lc.state({"expires": r.get("expires", "")}, today)
        except ValueError:
            status, left = "?", 0
        out.append((r.get("expires", ""), r, status, left))
    out.sort(key=lambda t: t[0])
    if args.due is not None:
        out = [t for t in out if t[2] != "?" and t[3] <= args.due]
    if not out:
        print("No clients." if args.due is None else f"Nobody expires within {args.due} days.")
        return 0
    print(f"{'id':<6}{'name':<30}{'plan':<9}{'expires':<12}{'status':<9}{'days':>6}  {'paid':<8}promo")
    for expires, r, status, left in out:
        print(f"{r.get('key_id', ''):<6}{(r.get('name') or '')[:28]:<30}{r.get('plan', ''):<9}{expires:<12}{status:<9}{left:>6}  {(r.get('paid') or '')[:7]:<8}{r.get('promo_ok', '')}")
    return 0


# ---- entry -----------------------------------------------------------------------------------------------------------------------------

def build_parser():
    p = argparse.ArgumentParser(prog="keygen.py", description="Katuwang license key tool (seller only).")
    p.add_argument("--home", default=str(HERE / "private"), help="where the signing key, clients.csv and issued .lic files live (default: tools/keygen/private)")
    p.add_argument("--today", help="pretend today is this date (YYYY-MM-DD); for checking renewals")
    sub = p.add_subparsers(dest="cmd", required=True)
    k = sub.add_parser("keys", help="make the signing key pair (once)")
    k.add_argument("--force", action="store_true", help="replace an existing key (breaks every issued code)")
    i = sub.add_parser("issue", help="make a license code")
    i.add_argument("--name", required=True, help="licensee, shown in the app (teacher or school)")
    i.add_argument("--plan", required=True, choices=lc.PLANS)
    i.add_argument("--expires", help="expiry date YYYY-MM-DD (default: trial 7 days, monthly 1 month, yearly/school 12 months from --issued)")
    i.add_argument("--issued", help="issue date YYYY-MM-DD (default: today)")
    i.add_argument("--contact", help="phone or email, for your own record")
    i.add_argument("--paid", help="free text for your record, e.g. yes, GCash 12/05")
    i.add_argument("--promo", choices=["y", "n", "Y", "N"], help="did the client agree to promo messages?")
    i.add_argument("--note", help="anything else")
    v = sub.add_parser("verify", help="read a code or a .lic file")
    v.add_argument("code", help="the code text, or the path of a .lic file")
    v.add_argument("--public", help="check against this public key (hex) instead of your own")
    li = sub.add_parser("list", help="your clients")
    li.add_argument("--due", type=int, help="only clients with this many days or fewer left (expired ones included)")
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    home = Path(args.home)
    try:
        today = parse_day(args.today, "--today") if args.today else date.today()
        return {"keys": cmd_keys, "issue": cmd_issue, "verify": cmd_verify, "list": cmd_list}[args.cmd](args, home, today)
    except ToolError as e:
        print(f"Error: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    for stream in (sys.stdout, sys.stderr):  # a Windows console may not be UTF-8; never crash on a name
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    sys.exit(main())
