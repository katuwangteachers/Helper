// School profile: the "School" step. One profile per device, stored in the `profile` store with id "school".
// It feeds the answer-sheet header and every report.

export const SCHOOL_ID = "school";

// Terms 1 to 3 are NOT part of the school profile (s6g). The term is chosen per test in the Test builder (s7).
// This list stays here only so the Test builder can import it.
export const TERMS = [
  { value: "1", en: "Term 1" },
  { value: "2", en: "Term 2" },
  { value: "3", en: "Term 3" },
];

// Common DepEd positions for the Designation search. Any other text can still be typed.
export const DESIGNATIONS = [
  ...["I", "II", "III", "IV", "V", "VI", "VII"].map((n) => `Teacher ${n}`),
  ...["I", "II", "III", "IV"].map((n) => `Master Teacher ${n}`),
  ...["I", "II", "III", "IV", "V", "VI"].map((n) => `Head Teacher ${n}`),
  "Teacher-in-Charge",
  "Officer-in-Charge",
  "Assistant School Principal I",
  "Assistant School Principal II",
  ...["I", "II", "III", "IV"].map((n) => `School Principal ${n}`),
  "Principal (Elementary)",
  "Principal (Secondary)",
  ...["I", "II", "III"].map((n) => `Guidance Counselor ${n}`),
  "Guidance Associate",
  "Special Education Teacher",
  "ALS Teacher",
  "Substitute Teacher",
  "Contractual Teacher",
  "Instructor I",
  "Librarian",
  "Administrative Officer",
  "Education Program Supervisor",
  "Public Schools District Supervisor",
  "Schools Division Superintendent",
];

// Philippine school year opens in June: June 2026 to May 2027 is "2026-2027".
export function defaultSchoolYear(date = new Date()) {
  const y = date.getFullYear();
  const start = date.getMonth() >= 5 ? y : y - 1;
  return `${start}-${start + 1}`;
}

// Last year, this year, next year, plus whatever is already saved (so it never disappears).
export function schoolYearOptions(date = new Date(), saved = "") {
  const start = Number(defaultSchoolYear(date).slice(0, 4));
  const list = [start - 1, start, start + 1].map((s) => `${s}-${s + 1}`);
  if (saved && !list.includes(saved)) list.unshift(saved);
  return list;
}

// The School year box on the School page: this school year up to 2029-2030 (the list grows past that only if today is already later).
export const LAST_YEAR_CHOICE = 2029;
export function schoolYearChoices(date = new Date()) {
  const start = Number(defaultSchoolYear(date).slice(0, 4));
  const list = [];
  for (let s = start; s <= Math.max(LAST_YEAR_CHOICE, start + 1); s += 1) list.push(`${s}-${s + 1}`);
  return list;
}

export function emptySchool(date = new Date()) {
  return {
    id: SCHOOL_ID,
    schoolName: "",
    schoolId: "",
    division: "",
    district: "",
    schoolHeadDesignation: "",
    schoolHead: "", // the School Head, printed under "Attested by" on the sheets
    region: "",
    regionCode: "",
    province: "",
    provinceCode: "",
    city: "",
    cityCode: "",
    barangay: "",
    street: "",
    address: "", // the full line, built from the parts above (see composeAddress)
    logo: "",
    teacherName: "",
    designation: "",
    schoolYear: defaultSchoolYear(date),
  };
}

// Bring a saved profile up to date. Nothing the teacher typed is lost:
// - the old `term` / `quarter` fields are dropped (the term now belongs to each test, s6g);
// - an old one-line address moves into the street line.
export function normalizeSchool(saved, date = new Date()) {
  const p = { ...emptySchool(date), ...(saved || {}) };
  delete p.term;
  delete p.quarter;
  if (saved && !("street" in saved)) p.street = String(saved.address || "").trim();
  return p;
}

// Only the school name is needed. Everything else is optional and never blocks the teacher.
export function isSchoolComplete(p) {
  return Boolean(p && typeof p.schoolName === "string" && p.schoolName.trim() && p.schoolYear);
}

// "Region IV-A (CALABARZON)" -> "CALABARZON".
function shortRegion(name = "") {
  const m = /\(([^)]+)\)/.exec(name);
  return m ? m[1] : name;
}

// One line for the sheet header: "Street, Brgy. Name, City, Province".
// A city with no province (Metro Manila, Zamboanga City) ends with its region instead.
export function composeAddress(p) {
  const brgy = (p.barangay || "").trim();
  const parts = [
    (p.street || "").trim(),
    brgy && (/^(barangay|brgy)/i.test(brgy) ? brgy : `Brgy. ${brgy}`),
    (p.city || "").trim(),
  ];
  const prov = (p.province || "").trim();
  if (prov) parts.push(prov);
  else if (parts[2] && p.region) parts.push(shortRegion(p.region));
  return parts.filter(Boolean).join(", ");
}

export function cleanSchool(p) {
  const out = { ...p };
  for (const k of ["schoolName", "schoolId", "division", "district", "schoolHead", "schoolHeadDesignation", "region", "province", "city", "barangay", "street", "teacherName", "designation"]) {
    if (typeof out[k] === "string") out[k] = out[k].trim();
  }
  out.address = composeAddress(out);
  return out;
}

// Lines for the letterhead preview (and later the sheet header).
export function headerLines(p) {
  const place = [p.division, p.region].filter((x) => x && x.trim()).join(", ");
  return {
    name: (p.schoolName || "").trim(),
    place,
    address: composeAddress(p),
    year: p.schoolYear ? `S.Y. ${p.schoolYear}` : "",
  };
}
