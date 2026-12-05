"""Katuwang sales site (plan "comply" C10): builds a small static site from the legal texts in docs/legal and site.json.

    python tools/site/build_site.py            -> site/ (refuses while a [FILL] or [DECIDE] mark is left in a legal text)
    python tools/site/build_site.py --draft    -> same, with a DRAFT banner on every page (for looking only; never publish it)

What the pages promise (checked by test_build_site.py): no cookies, no scripts, no analytics, no external fonts, images or trackers,
so no cookie banner is needed (item 5). There are no reviews or user counts (item 11): add a testimonial only with the person's
written OK, their real words and no invented numbers. An order is a plain e-mail or Facebook message (no form that stores anything).
Prices come from site.json; check_prices() compares them with backend/app/tiers.py when that file has PRICE_BY_COUNT.
"""
import argparse
import html
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LEGAL = [("terms-of-service", "Terms of Service", "terms.html"), ("privacy-policy", "Privacy Policy", "privacy.html"),
         ("refund-policy", "Refund Policy", "refund.html"), ("local-storage-notice", "What Katuwang stores", "storage.html"),
         ("price-and-fees", "Price and Fees", "price.html")]
MARK = re.compile(r"\[(FILL|DECIDE)[^\]]*\]")
CSS = """
:root{color-scheme:light dark;--bg:#F0EEE8;--surface:#fff;--ink:#1E262C;--soft:#5A6670;--line:#C9D1D8;--gold:#D4AF37;--gold-ink:#1E262C;--link:#7A5F00;--focus:#7A5F00}
@media (prefers-color-scheme:dark){:root{--bg:#12171B;--surface:#1B2329;--ink:#EDEAE0;--soft:#9DAAB2;--line:#3A464E;--link:#E3C45A;--focus:#E3C45A}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 system-ui,"Segoe UI",Roboto,Arial,sans-serif}
a{color:var(--link);text-underline-offset:3px}a:focus-visible,.btn:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.skip{position:absolute;left:8px;top:-60px;background:var(--surface);color:var(--ink);padding:8px 12px;border:2px solid var(--focus);border-radius:8px;z-index:9}.skip:focus{top:8px}
header,main,footer{max-width:860px;margin:0 auto;padding:0 20px}
header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:6px 20px;padding-top:18px;padding-bottom:10px}
header b{font-size:20px;letter-spacing:.04em}header nav{display:flex;flex-wrap:wrap;gap:4px 16px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:18px 22px;margin:16px 0}
h1{font-size:32px;line-height:1.2;margin:.5em 0 .2em}h2{font-size:22px;margin:0 0 .4em}h3{font-size:18px}
.lead{font-size:19px;color:var(--soft);margin-top:0}
.btn{display:inline-block;background:var(--gold);color:var(--gold-ink);font-weight:700;text-decoration:none;padding:10px 18px;border-radius:10px;border:2px solid var(--link)}
.btn.alt{background:transparent;color:var(--ink);border-color:var(--soft)}
.row{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0}
.wrap{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:8px 12px;border-bottom:1px solid var(--line);vertical-align:top}
.muted{color:var(--soft);font-size:15px}.draft{background:#B5422B;color:#fff;text-align:center;padding:8px;font-weight:700}
footer{padding-top:10px;padding-bottom:40px;color:var(--soft);font-size:15px}
.doc h1{font-size:28px}.doc h2{margin-top:1.2em}.doc table{margin:10px 0}
"""


def esc(s):
    return html.escape(s, quote=True)


def inline(s):
    s = esc(s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])", r"<em>\1</em>", s)
    s = re.sub(r"`(.+?)`", r"<code>\1</code>", s)
    s = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+|mailto:[^)\s]+)\)", r'<a href="\2">\1</a>', s)
    s = re.sub(r"(?<![\"'>=])(https://[^\s<)]+[^\s<).,])", r'<a href="\1">\1</a>', s)
    return s


def md_to_html(text):
    """Small converter for the legal texts: # headings, paragraphs, - lists, | tables, **bold**, *italic*, `code`, links."""
    out, para, items, rows = [], [], [], []

    def flush():
        nonlocal para, items, rows
        if para:
            out.append("<p>" + "<br>".join(inline(x) for x in para) + "</p>")
        if items:
            out.append("<ul>" + "".join(f"<li>{inline(x)}</li>" for x in items) + "</ul>")
        if rows:
            cells = [[c.strip() for c in r.strip().strip("|").split("|")] for r in rows]
            body = [r for r in cells if not all(re.fullmatch(r":?-{2,}:?", c) for c in r)]
            if body:
                head, rest = body[0], body[1:]
                out.append('<div class="wrap"><table><thead><tr>' + "".join(f'<th scope="col">{inline(c)}</th>' for c in head) + "</tr></thead><tbody>"
                           + "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in rest) + "</tbody></table></div>")
        para, items, rows = [], [], []

    for line in text.splitlines():
        s = line.rstrip()
        m = re.match(r"^(#{1,4})\s+(.*)", s)
        if m:
            flush(); n = min(len(m.group(1)), 3); out.append(f"<h{n}>{inline(m.group(2))}</h{n}>")
        elif not s.strip():
            flush()
        elif s.lstrip().startswith("|"):
            if para or items:
                flush()
            rows.append(s)
        elif re.match(r"^\s*[-*]\s+", s):
            if para or rows:
                flush()
            items.append(re.sub(r"^\s*[-*]\s+", "", s))
        else:
            if items or rows:
                flush()
            para.append(s.strip())
    flush()
    return "\n".join(out)


def page(cfg, title, body, draft, doc=False):
    nav = "".join(f'<a href="{h}">{esc(t)}</a>' for _, t, h in LEGAL[:3]) + '<a href="storage.html">What Katuwang stores</a>'
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)} - {esc(cfg['product'])}</title><meta name="description" content="Katuwang is a Windows program for teachers: class records, attendance, answer-sheet checking and printing, on your own computer.">
<style>{CSS}</style></head><body>
<a class="skip" href="#main">Skip to main content</a>
{'<div class="draft" role="note">DRAFT - do not publish: a legal text still has [FILL] or [DECIDE] marks.</div>' if draft else ''}
<header><b><a href="index.html" style="color:inherit;text-decoration:none">{esc(cfg['product']).upper()}</a></b><nav aria-label="Pages"><a href="index.html">Home</a>{nav}</nav></header>
<main id="main"{' class="doc"' if doc else ''}>
{body}
</main>
<footer>
<p>{esc(cfg['disclaimer'])}</p>
<p>Contact: <a href="mailto:{esc(cfg['email'])}">{esc(cfg['email'])}</a> &middot; <a href="{esc(cfg['facebook'])}">{esc(cfg['facebook_label'])}</a></p>
<p>This website sets no cookies, runs no scripts, and has no analytics or advertising. Not VAT-registered. Receipts are acknowledgment copies, not BIR official receipts. Texts version {esc(cfg['legal_version'])}.</p>
</footer></body></html>"""


def home(cfg):
    p, cur = cfg["prices"], cfg["currency"]
    mail = (f"mailto:{cfg['email']}?subject=" + "Katuwang%20order&body="
            + "Name%20(for%20the%20receipt)%3A%0AWhich%20terms%20(1%2C%202%20or%203)%3A%0AWhich%20school%20year%3A%0A")
    return f"""
<h1>Katuwang <span class="muted">{esc(cfg['subtitle'])}</span></h1>
<p class="lead">{esc(cfg['tagline'])} A Windows program for teachers: class records, attendance, answer-sheet checking and printing. Your records stay on your own computer.</p>
<div class="row"><a class="btn" href="{mail}">Order by email</a><a class="btn alt" href="{esc(cfg['facebook'])}">Message us on Facebook</a></div>
<p class="muted">Ordering uses only your name, the terms you want and your school year, to make your code and receipt. We keep them until your subscription ends. Details: <a href="privacy.html">Privacy Policy</a>. The email opens in your own mail program; this website stores nothing.</p>

<section class="card" aria-labelledby="h-try"><h2 id="h-try">Try it first</h2>
<p>Katuwang is free to use with limits: up to {cfg['free_classes']} classes and {cfg['free_sheets_per_term']} checked answer sheets in each term. Records, attendance, printing and backup are open on Free. You can also try all of Premium free for {cfg['trial_days']} days, once, with no code and no payment. When Free or the trial ends, nothing is deleted.</p></section>

<section class="card" aria-labelledby="h-cmp"><h2 id="h-cmp">Free and Premium</h2><div class="wrap"><table>
<thead><tr><th scope="col">What you get</th><th scope="col">Free</th><th scope="col">Premium</th></tr></thead><tbody>
<tr><th scope="row">Classes</th><td>Up to {cfg['free_classes']}</td><td>No limit</td></tr>
<tr><th scope="row">Answer sheets checked</th><td>{cfg['free_sheets_per_term']} in each term</td><td>No limit</td></tr>
<tr><th scope="row">Consolidator</th><td>Locked</td><td>Open</td></tr>
<tr><th scope="row">Fill the raw scores at random</th><td>Locked</td><td>Open</td></tr>
<tr><th scope="row">Records, attendance, printing, backup</th><td>Open</td><td>Open</td></tr></tbody></table></div></section>

<section class="card" aria-labelledby="h-price"><h2 id="h-price">Price (shown before you pay)</h2><div class="wrap"><table>
<thead><tr><th scope="col">Terms</th><th scope="col">Price</th></tr></thead><tbody>
<tr><th scope="row">1 term (121 days)</th><td><strong>{cur} {p['1']}</strong></td></tr>
<tr><th scope="row">2 terms (242 days)</th><td><strong>{cur} {p['2']}</strong></td></tr>
<tr><th scope="row">Full school year, 3 terms (365 days)</th><td><strong>{cur} {p['3']}</strong></td></tr></tbody></table></div>
<ul><li>No automatic renewal. We never charge you and never ask for a card or e-wallet number. A renewal is a new code you choose to buy.</li>
<li>Every price includes all Premium features. No charge per learner or per sheet, and no VAT is added.</li>
<li>If your payment method (GCash, a bank, and so on) charges a fee, you pay that fee. We add nothing else.</li>
<li>A term you already paid for keeps its price. Prices for later terms may change if Katuwang gets more features; this page always shows the current ones.</li>
<li>Refunds: see the <a href="refund.html">Refund Policy</a>.</li></ul></section>

<section class="card" aria-labelledby="h-how"><h2 id="h-how">How to get Premium</h2><ol>
<li>Order by email or Facebook message. Tell us your name, the terms you want and your school year.</li>
<li>Pay by the way we send you (GCash or InstaPay, manual). Account numbers are only given in the message, never on this page.</li>
<li>We send your code and a receipt copy. Paste the code in Katuwang (License page). No internet is needed.</li></ol></section>

<section class="card" aria-labelledby="h-data"><h2 id="h-data">Your data</h2>
<p>Katuwang keeps records on your computer, not on our servers. You can delete a learner, a class or a school year, or erase everything on the device from the Backup page. To ask us to erase your order record, email us: see the <a href="privacy.html">Privacy Policy</a>.</p></section>
"""


def build(out, draft=False, cfg=None, legal_dir=None):
    cfg = cfg or json.loads((HERE / "site.json").read_text(encoding="utf-8"))
    marks = []
    docs = {}
    for stem, title, name in LEGAL:
        text = (Path(legal_dir) / f"{stem}.md" if legal_dir else ROOT / "docs" / "legal" / f"{stem}.md").read_text(encoding="utf-8")
        marks += [f"{stem}: {m.group(0)}" for m in MARK.finditer(text)]
        docs[name] = (title, text)
    if marks and not draft:
        raise SystemExit("Refusing to build: fill or decide these first (or use --draft to look only):\n  " + "\n  ".join(marks))
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(page(cfg, "Teacher's Companion", home(cfg), bool(marks)), encoding="utf-8")
    for name, (title, text) in docs.items():
        (out / name).write_text(page(cfg, title, md_to_html(text), bool(marks), doc=True), encoding="utf-8")
    return sorted(p.name for p in out.glob("*.html")), marks


def check_prices(cfg):
    """Compare site.json with the app's price ladder (backend/app/tiers.py, loaded as it is); returns a list of problems ([] = fine or not checkable)."""
    f = ROOT / "backend" / "app" / "tiers.py"
    if not f.exists():
        return []
    import importlib.util
    spec = importlib.util.spec_from_file_location("katuwang_tiers_for_site", f)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)  # tiers.py is pure (re, datetime only)
    app = getattr(mod, "PRICE_BY_COUNT", None)
    if not app:
        return []
    return [f"{k} term(s): app {app.get(int(k))}, site {v}" for k, v in cfg["prices"].items() if app.get(int(k)) != v]


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("--out", default=str(ROOT / "site"))
    a = ap.parse_args()
    files, marks = build(a.out, a.draft)
    bad = check_prices(json.loads((HERE / "site.json").read_text(encoding="utf-8")))
    print("Built", ", ".join(files), "in", a.out)
    if marks:
        print(f"DRAFT: {len(marks)} marks left in the legal texts. Do not publish.")
    if bad:
        print("PRICE MISMATCH with backend/app/tiers.py:", "; ".join(bad)); sys.exit(1)
