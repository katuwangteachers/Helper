"""Build frontend/src/data/psgc.json from the PSA PSGC publication datafile (sheet "PSGC").
Usage: python tools/build_psgc.py <PSGC-datafile.xlsx> <out.json>
Walks the sheet in order: Reg > Prov > City/Mun (> SubMun) > Bgy.
"""
import json, re, sys, openpyxl

src, out = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(src, read_only=True)
ws = wb["PSGC"]
pub = ""
for r in wb["Metadata"].iter_rows(values_only=True):
    if r[0] == "Publication date:": pub = r[1]

def clean(s): return re.sub(r"\s+", " ", str(s)).strip()
def code(v): return str(v).zfill(10)

R, P, C, B = [], [], [], {}
reg = prov = city = None
for i, r in enumerate(ws.iter_rows(values_only=True)):
    if i == 0 or r[1] is None or r[2] is None: continue
    lvl, name, cd = r[4], clean(r[2]), code(r[1])
    if lvl == "Reg":
        R.append([cd[:2], name]); reg = len(R) - 1; prov = city = None
    elif lvl == "Prov" or (lvl is None and "Not a Province" not in name and cd.endswith("00000")):
        P.append([cd[:5], name, reg]); prov = len(P) - 1; city = None
    elif lvl is None:            # "City of Isabela (Not a Province)": the city sits directly under the region
        prov = None; city = None
    elif lvl in ("City", "Mun"):
        C.append([cd[:7], name, -1 if prov is None else prov, reg, 1 if lvl == "City" else 0]); city = len(C) - 1
    elif lvl == "SubMun":
        pass                      # Manila districts: their barangays are filed under the City of Manila
    elif lvl == "Bgy":
        B.setdefault(city, []).append(name)

data = {"v": f"PSGC {pub}", "r": R, "p": P, "c": C, "b": {C[k][0]: v for k, v in B.items()}}
# every city/municipality should have barangays
missing = [c[1] for k, c in enumerate(C) if c[0] not in data["b"]]
json.dump(data, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("regions", len(R), "provinces", len(P), "cities/muns", len(C), "barangays", sum(len(v) for v in B.values()), "no-barangay", missing)
