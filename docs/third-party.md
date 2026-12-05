# Third-party software (plan "comply", C1 and C1b, item 8)
C1b (2026-12-05): npm names, versions and licenses below are read from `package.json` and `package-lock.json` (lockfile v3, 156 entries). Python versions are the ranges in `backend/requirements.txt`; the exact versions inside your .exe depend on the machine that builds it (check with `pip list` there). Licenses are as the lock file and the projects state them; they were not re-checked against each project's website. Not legal advice.

## Shipped inside Katuwang.exe / the web app
| Part | Version | License | Can it go online? | Notes |
|---|---|---|---|---|
| react | 18.3.1 | MIT | no (library only) | keep the MIT notice |
| react-dom | 18.3.1 | MIT | no | keep notice |
| scheduler (inside react-dom) | 0.23.2 | MIT | no | keep notice |
| loose-envify, js-tokens (inside react) | 1.4.0, 4.0.0 | MIT | no | keep notices |
| pdfjs-dist (pdf.js) | 4.8.69 | Apache-2.0 | no; reads the PDF the teacher picks; runs a local worker file (`pdf.worker.min.mjs`) | keep license text + NOTICE |
| Flask (+ Werkzeug, Jinja2, MarkupSafe, ItsDangerous, Click, Blinker) | `>=3.0,<4.0` | BSD-3-Clause | the server listens on the LAN (audit C; F2) | keep notices |
| psutil | `>=6.0,<8.0` | BSD-3-Clause | no | keep notice |
| Python standard library (sqlite3, hashlib, hmac, secrets, urllib, ...) | with the build's Python | PSF License | see "urllib" below | |
| Own code, no package | - | yours | no | QR writer/reader (`qr.js`, `qrRead.js`), zip/xlsx reader/writer, Ed25519 verify (`ed25519.py`), scrypt login, image scan. If any code in `ed25519.py` was copied from RFC 8032 or another source, keep that notice (you confirm) |

### The "optional" entries in the lock file are not in the app
The lock file lists `canvas`, `path2d`, `prebuild-install` and about 25 small helpers (bl, tar-fs, simple-get, node-abi, ...). They are optional parts of pdfjs-dist for Node.js only. Vite builds for the browser and does not bundle them; they stay in `node_modules` on your computer. All are MIT, ISC, BSD or Apache-2.0 (one is `(MIT OR WTFPL)`, `rc` is `(BSD-2-Clause OR MIT OR Apache-2.0)`). Check once: after `npm run build`, `frontend/dist` must contain no `canvas` code.

## Tools only (not shipped to buyers)
| Part | Version | License |
|---|---|---|
| Vite | 6.4.6 | MIT |
| @vitejs/plugin-react | 4.7.0 | MIT |
| esbuild, rollup, postcss, @babel/*, browserslist, nanoid and other build helpers | see lock file | all MIT, ISC or BSD-3-Clause, except two below |
| baseline-browser-mapping | 2.11.41 | Apache-2.0 |
| caniuse-lite (data) | 1.0.30001829 | **CC-BY-4.0** (needs credit if its data were shipped; it is a build-time data file and is not in the app) |
| Node test runner (`node:test`) | with Node | MIT |
| tkinter / Tcl-Tk (the key tool window) | with Python | PSF / Tcl-Tk (BSD-style) |
| PyInstaller (`build_release.py`, `--onefile`) | not pinned | GPL-2.0 with a special exception that allows programs it packs to use any license (confirm on its site) |

Note: PyInstaller puts Python, Flask and the other Python parts inside the .exe. Their notices still apply to what you give buyers (see "To do").

## Checked in C1b: the five `urllib` uses
| File | Use | Verdict |
|---|---|---|
| `backend/app/__init__.py` (`urlopen`, `Request`, `HTTPError`, `URLError`) | `proxy_dev_frontend`: forwards a page request to the Vite dev server. Runs ONLY if the environment variable `VITE_DEV_SERVER_URL` is set (developer mode) | not an outgoing request in the release; the variable is not set for buyers. Keep it unset in `build_release.py` |
| `backend/app/auth.py` (`urlsplit`) | splits the Host/Origin header text | no network |
| `build_release.py` (`urlopen`, `URLError`) | health check `http://127.0.0.1:<port>/api/health` after a test build | local only; a developer tool, not shipped |
| `tools/keygen/*` | no `urllib` | none |

Result: no package and no own code was found that sends data out of the computer. `grep` of `src` finds one web address that is not a namespace or an example: the Facebook page link in About (opens in the user's browser when clicked).

## To do
- C11 (2026-12-05): `tools/make_notices.py` now collects the real license texts into NOTICES.txt (ship it beside the .exe; it names anything it cannot find). STILL TO DO: show it in the app (About link / Legal tab) once public/ and index.html are seen. Original wish: add an "Open-source notices" file or screen in About with the license texts of: react, react-dom, scheduler, loose-envify, js-tokens, pdfjs-dist (with its NOTICE), Flask and its helpers, psutil. The licenses of the packed Python parts must also come with the .exe (a `NOTICES.txt` beside it is enough).
- Pin the Python versions you build with (`pip freeze` on the build machine) and add them here.
- Tell me whether `ed25519.py` contains copied code.
