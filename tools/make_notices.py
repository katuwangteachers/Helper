"""Open-source notices (plan "comply" C11, item 8): collects the real license/NOTICE files of the parts shipped to buyers into NOTICES.txt.

    python tools/make_notices.py --node-modules ../node_modules --out dist/NOTICES.txt

Ship NOTICES.txt beside Katuwang.exe (MIT, BSD and Apache-2.0 all ask that the license text travels with the program).
It stops with exit code 1 and names every package it could not find, so a missing notice is never silent.
The list below is the "Shipped" table of docs/third-party.md; update both together.
"""
import argparse
import sys
from importlib import metadata
from pathlib import Path

NODE = ["react", "react-dom", "scheduler", "loose-envify", "js-tokens", "pdfjs-dist"]
PY = ["Flask", "Werkzeug", "Jinja2", "MarkupSafe", "itsdangerous", "click", "blinker", "psutil"]
WANT = ("license", "licence", "copying", "notice")


def node_files(root, name):
    d = Path(root) / name
    pj = d / "package.json"
    ver = ""
    if pj.exists():
        import json
        ver = json.loads(pj.read_text(encoding="utf-8")).get("version", "")
    files = sorted(p for p in d.glob("*") if p.is_file() and p.name.lower().startswith(WANT)) if d.is_dir() else []
    return ver, [(p.name, p.read_text(encoding="utf-8", errors="replace")) for p in files]


def py_files(name):
    try:
        dist = metadata.distribution(name)
    except metadata.PackageNotFoundError:
        return "", []
    out = []
    for f in dist.files or []:
        if Path(f.name).name.lower().startswith(WANT):
            try:
                out.append((Path(str(f)).name, Path(str(dist.locate_file(f))).read_text(encoding="utf-8", errors="replace")))
            except OSError:
                pass
    return dist.version, out


def build(node_modules, node=NODE, py=PY):
    parts, missing = [], []
    for kind, names, getter in (("npm", node, lambda n: node_files(node_modules, n)), ("python", py, py_files)):
        for n in names:
            ver, files = getter(n)
            if not files:
                missing.append(f"{kind}: {n}")
                continue
            for fname, text in files:
                parts.append(f"{'=' * 72}\n{n} {ver}  ({kind}, {fname})\n{'=' * 72}\n{text.strip()}\n")
    head = "Katuwang includes the open-source parts below. Their license texts are reproduced as their authors wrote them.\nKatuwang itself is not open source; these notices do not change its own Terms.\n\n"
    return head + "\n".join(parts), missing


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--node-modules", default="node_modules")
    ap.add_argument("--out", default="NOTICES.txt")
    a = ap.parse_args()
    text, missing = build(a.node_modules)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(text, encoding="utf-8")
    print("Wrote", a.out, f"({len(text)} characters)")
    if missing:
        print("NOT FOUND (install them first, or the notice is missing):", ", ".join(missing)); sys.exit(1)
