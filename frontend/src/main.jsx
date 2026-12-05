import React from "react";
import ReactDOM from "react-dom/client";

import AuthGate from "./AuthGate.jsx";
import { installDevtoolsGuard } from "./lib/devtoolsGuard.js";
import "./styles.css";
import "./brand.css";
import "./depth.css";
import "./controls.css";
import "./responsive.css";
import "./transitions.css";
import "./effects.css";
import { effects } from "./lib/effectsStore.js";

// Phones with a notch: let the page use the full screen and keep content inside the safe area (see responsive.css).
try {
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp && !/viewport-fit/.test(vp.content)) vp.content = `${vp.content}, viewport-fit=cover`;
} catch { /* ignore */ }

// sky: decide Effects (Automatic / Always on / Off) before the first paint; sets <html data-effects>.
effects.start();

// Deterrent against opening the browser developer tools (off in dev mode). See lib/devtoolsGuard.js.
installDevtoolsGuard();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <AuthGate />
  </React.StrictMode>,
);

// Offline: register the service worker in the built app only (not in `dev.py`).
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("SW failed", e));
  });
}
