// Loads the address list on first use (a separate file, so the app still opens fast) and keeps it.
import { buildPsgc } from "./psgc.js";

let pending = null;
export function loadPsgc() {
  if (!pending) {
    pending = import("../data/psgc.json")
      .then((m) => buildPsgc(m.default || m))
      .catch((e) => { pending = null; throw e; });
  }
  return pending;
}
