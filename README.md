# Flask + Vite + React

A small full-stack starter with a Flask JSON API and a Vite-powered React
frontend. The frontend proxies API requests to Flask during development.

## Project structure

```text
dev.py                # starts the local development servers
build_release.py      # builds and launches the standalone executable
launcher.py           # PyInstaller entry point
requirements-build.txt
backend/
  app/
    __init__.py       # Flask application factory
    database.py       # SQLite connection and shared record storage
    routes.py         # API endpoints
  requirements.txt
  run.py              # Development entry point
frontend/
  src/
    App.jsx
    main.jsx
    styles.css
  index.html
  vite.config.js
```

## Run locally

From the project root, run:

```powershell
py dev.py
```

On first run, the launcher creates `.venv`, installs Flask and frontend
dependencies, starts Flask and Vite, and opens the Flask run app in a dedicated
browser window. Flask proxies frontend requests to Vite, so hot reload continues
to work.

Press Ctrl+C or close that window to stop both servers. The default URLs are
`http://127.0.0.1:5000` for the app and `http://127.0.0.1:5173` for Vite's
development assets and hot-reload connection.

Both servers bind to the LAN. Other devices on the same network can open
`http://<this-PC-LAN-IP>:5000`. Vite also uses port 5173 for hot reload; allow
both ports through Windows Firewall if prompted.

## Shared SQLite database

The Flask host stores app records in SQLite. In development the database is
`data/katuwang.sqlite3`; the standalone executable stores it in
`%LOCALAPPDATA%\Katuwang\katuwang.sqlite3`. Set `KATUWANG_DB_PATH` to use a
different database file. Browser data from older Katuwang versions is merged
into the server database the first time each browser connects. Backups continue
to use the existing `.katuwang` JSON snapshot format.

All devices connected to this app use the host's data, so editing requires a
connection to the host. The database API currently has no sign-in; only run it
on a trusted private network and use Windows Firewall to limit access.

To select different ports, set `BACKEND_PORT` and `FRONTEND_PORT` before
launching.

### Run the servers separately

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
py -m backend.run
```

In another terminal:
```powershell
cd frontend
npm install
npm run dev
```

## Build and launch a standalone executable

```powershell
py build_release.py --no-launch
```

The script builds the Vite frontend and packages Flask and the frontend into
`dist\Katuwang\Katuwang.exe`. It also creates a versioned archive such as
`dist\Katuwang-0.1.5.zip`, containing the complete `Katuwang` folder and a
`README.txt` with Windows installation, launch, and data-backup instructions.
Extract the ZIP before running the EXE;
keep the executable and its `data` folder together. The executable opens in a
dedicated Chrome, Edge, or Brave app window (no tabs or address bar) and has no
console window. Close the app window to stop the server.

The script creates `.venv` and installs build requirements automatically the
first time. Omit `--no-launch` to build and start the executable, or use
`py build_release.py --port 5050` to use another port. The executable listens
on the LAN on the selected port; allow access through Windows Firewall only on
private networks if other devices need to connect.

The build prints numbered progress steps. To also create a local, versioned Git
commit after every requested build step succeeds, add `--commit`, for example:

```powershell
py build_release.py --no-launch --commit
```

This calls `commit.py` with `--no-push`; it does not push to a remote or create a
GitHub Release. The helper reads the version from `backend\app\version.py` and
tags only if it differs from the last commit. Set the version there before
building if you want the archive and local tag to use a new version. The helper
stages all non-ignored changes, so review your working tree before using this
option. Set the commit message with `--commit-message "Your message"`.

The development launcher also opens the Flask run app in an app window. Its
terminal remains visible for logs and Ctrl+C; closing the app window stops both
development servers.
