// Philippine address lists (PSA PSGC) and the search used by the dropdowns.
// Pure functions only: the data file is loaded by psgcData.js, so these run in node tests too.
// Raw file shape (see tools/build_psgc.py):
//   r: [[code2, name]]                      regions
//   p: [[code5, name, regionIndex]]         provinces
//   c: [[code7, name, provIndex|-1, regionIndex, isCity]]   cities and municipalities
//   b: { code7: [barangay names] }

// Lowercase, no accents (Dasmariñas = dasmarinas), no punctuation, "Sta."/"Sto." spelled out.
export function normalize(s) {
  return String(s ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .map((t) => (t === "sta" ? "santa" : t === "sto" ? "santo" : t))
    .join(" ")
    .trim();
}

const cache = new WeakMap();
function norm(opt) {
  let n = cache.get(opt);
  if (n === undefined) { n = normalize(opt.label); cache.set(opt, n); }
  return n;
}

// Options are { id, label, hint? }. Every word typed must appear somewhere in the label
// ("dasmarinas city" finds "City of Dasmariñas"). Names that start with the text come first.
export function searchOptions(options, query, limit = 50) {
  const q = normalize(query);
  if (!q) return options.slice(0, limit);
  const words = q.split(" ");
  const first = [], second = [], rest = [];
  for (const o of options) {
    const n = norm(o);
    if (!words.every((w) => n.includes(w))) continue;
    if (n.startsWith(q)) first.push(o);
    else if (n.split(" ").some((t) => t.startsWith(words[0]))) second.push(o);
    else rest.push(o);
    if (first.length >= limit) break;
  }
  return first.concat(second, rest).slice(0, limit);
}

const byName = (a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });

export function buildPsgc(raw) {
  const regions = raw.r.map(([code, name]) => ({ code, name }));
  const provinces = raw.p.map(([code, name, r]) => ({ code, name, region: regions[r].code })).sort(byName);
  const provByCode = new Map(provinces.map((p) => [p.code, p]));
  const rawProv = raw.p.map(([code]) => code);
  const cities = raw.c.map(([code, name, p, r, isCity]) => ({
    code, name, province: p < 0 ? "" : rawProv[p], region: regions[r].code, isCity: Boolean(isCity),
  })).sort(byName);
  return {
    version: raw.v,
    regions,
    provinces,
    cities,
    region: (code) => regions.find((r) => r.code === code),
    province: (code) => provByCode.get(code),
    city: (code) => cities.find((c) => c.code === code),
    barangays: (cityCode) => raw.b[cityCode] || [],
  };
}

// Dropdown option lists. A list narrows to what has been chosen above it.
export const regionOptions = (db) => db.regions.map((r) => ({ id: r.code, label: r.name }));

export function provinceOptions(db, regionCode) {
  return db.provinces
    .filter((p) => !regionCode || p.region === regionCode)
    .map((p) => ({ id: p.code, label: p.name, hint: regionCode ? "" : shortRegion(db.region(p.region)?.name) }));
}

export function cityOptions(db, { regionCode, provinceCode }) {
  return db.cities
    .filter((c) => (provinceCode ? c.province === provinceCode : !regionCode || c.region === regionCode))
    .map((c) => ({ id: c.code, label: c.name, hint: provinceCode ? "" : (db.province(c.province)?.name || shortRegion(db.region(c.region)?.name)) }));
}

export const barangayOptions = (db, cityCode) => db.barangays(cityCode).map((name, i) => ({ id: String(i), label: name }));

// "Region IV-A (CALABARZON)" -> "CALABARZON"; "National Capital Region (NCR)" -> "NCR".
export function shortRegion(name = "") {
  const m = /\(([^)]+)\)/.exec(name);
  return m ? m[1] : name;
}
