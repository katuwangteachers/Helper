#!/usr/bin/env python3
"""Start the Flask API and Vite frontend, then open the app in a browser."""

import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parent
FRONTEND_DIR = ROOT / "frontend"
BACKEND_PORT = int(os.environ.get("BACKEND_PORT", "5000"))
FRONTEND_PORT = int(os.environ.get("FRONTEND_PORT", "5173"))
STARTUP_TIMEOUT = 60


def project_python():
    if os.name == "nt":
        return ROOT / ".venv" / "Scripts" / "python.exe"
    return ROOT / ".venv" / "bin" / "python"


def ensure_backend_environment():
    python = project_python()
    if not python.is_file():
        print("[setup] Creating project Python environment...")
        subprocess.run([sys.executable, "-m", "venv", str(ROOT / ".venv")], check=True)
    has_flask = subprocess.run(
        [str(python), "-c", "import flask, psutil"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if has_flask.returncode != 0:
        print("[setup] Installing Flask dependencies...")
        subprocess.run(
            [
                str(python),
                "-m",
                "pip",
                "install",
                "-r",
                str(ROOT / "backend" / "requirements.txt"),
            ],
            check=True,
        )
    return str(python)


def npm_executable():
    npm = shutil.which("npm")
    if npm:
        return npm
    if os.name == "nt":
        for directory in (
            Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "nodejs",
            Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "nodejs",
            Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "nodejs",
        ):
            candidate = directory / "npm.cmd"
            if candidate.is_file():
                return str(candidate)
    return None


def npm_command(npm, *args):
    if os.name == "nt":
        npm_dir = Path(npm).resolve().parent
        node = npm_dir / "node.exe"
        npm_cli = npm_dir / "node_modules" / "npm" / "bin" / "npm-cli.js"
        if node.is_file() and npm_cli.is_file():
            return [str(node), str(npm_cli), *args]
    return [npm, *args]


def vite_command(npm, *args):
    node = shutil.which("node")
    if not node and os.name == "nt":
        sibling_node = Path(npm).resolve().parent / "node.exe"
        if sibling_node.is_file():
            node = str(sibling_node)
    if not node:
        raise RuntimeError("Node.js was not found. Install Node.js from https://nodejs.org.")
    vite = FRONTEND_DIR / "node_modules" / "vite" / "bin" / "vite.js"
    if not vite.is_file():
        raise RuntimeError(f"Vite executable was not found at {vite}. Run npm install in frontend.")
    return [node, str(vite), *args]


def require_port_available(port, service):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as server:
        try:
            server.bind(("127.0.0.1", port))
        except OSError:
            raise RuntimeError(
                f"{service} port {port} is already in use. "
                f"Set {service.upper().replace(' ', '_')}_PORT to a free port."
            )


def wait_for_url(url, process, service):
    deadline = time.monotonic() + STARTUP_TIMEOUT
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"{service} exited before becoming ready.")
        try:
            with urllib.request.urlopen(url, timeout=1):
                return
        except (urllib.error.URLError, TimeoutError, OSError):
            time.sleep(0.25)
    raise RuntimeError(f"{service} did not become ready at {url}.")


def stop_processes(processes):
    for process in processes:
        if process.poll() is None:
            process.terminate()
    for process in processes:
        if process.poll() is None:
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def main():
    npm = npm_executable()
    if not npm:
        raise RuntimeError("npm was not found. Install Node.js from https://nodejs.org.")
    python = ensure_backend_environment()
    if not (FRONTEND_DIR / "node_modules").is_dir():
        print("[setup] Installing frontend dependencies...")
        subprocess.run(npm_command(npm, "install"), cwd=FRONTEND_DIR, check=True)

    if not 1 <= BACKEND_PORT <= 65535 or not 1 <= FRONTEND_PORT <= 65535:
        raise RuntimeError("BACKEND_PORT and FRONTEND_PORT must be between 1 and 65535.")
    if BACKEND_PORT == FRONTEND_PORT:
        raise RuntimeError("BACKEND_PORT and FRONTEND_PORT must be different.")
    require_port_available(BACKEND_PORT, "backend")
    require_port_available(FRONTEND_PORT, "frontend")

    env = os.environ.copy()
    env.update(
        {
            "APP_HOST": "0.0.0.0",  # LAN: phones can reach the API
            "APP_PORT": str(BACKEND_PORT),
            "APP_WINDOW_URL": f"http://127.0.0.1:{BACKEND_PORT}",
            "BACKEND_PORT": str(BACKEND_PORT),
            "FRONTEND_PORT": str(FRONTEND_PORT),
            "VITE_DEV_SERVER_URL": f"http://127.0.0.1:{FRONTEND_PORT}",
        }
    )
    processes = []
    try:
        print(f"[frontend] Starting Vite on http://127.0.0.1:{FRONTEND_PORT} ...")
        processes.append(
            subprocess.Popen(
                vite_command(
                    npm,
                    "--host",
                    "0.0.0.0",  # LAN: phones can open the dev site
                    "--port",
                    str(FRONTEND_PORT),
                    "--strictPort",
                ),
                cwd=FRONTEND_DIR,
                env=env,
            )
        )
        vite_url = f"http://127.0.0.1:{FRONTEND_PORT}"
        wait_for_url(vite_url, processes[0], "Vite")

        app_url = f"http://127.0.0.1:{BACKEND_PORT}"
        print(f"[backend] Starting Flask on {app_url} ...")
        processes.append(
            subprocess.Popen(
                [python, "-m", "backend.run"],
                cwd=ROOT,
                env=env,
            )
        )
        wait_for_url(
            f"http://127.0.0.1:{BACKEND_PORT}/api/health",
            processes[1],
            "Flask",
        )
        wait_for_url(app_url, processes[1], "Flask app")
        print(f"\nDevelopment app ready in its own window: {app_url}", flush=True)
        print("Close the app window or press Ctrl+C to stop both servers.")

        while all(process.poll() is None for process in processes):
            time.sleep(0.5)
        for name, process in zip(("Vite", "Flask"), processes):
            if process.poll() is not None:
                if process.returncode:
                    raise RuntimeError(f"{name} exited with code {process.returncode}.")
                print(f"[{name}] Server stopped.")
    except KeyboardInterrupt:
        print("\nStopping development servers...")
    finally:
        subprocess.run(
            [
                python,
                "-c",
                "from backend.app.chromeless import close_window; close_window()",
            ],
            cwd=ROOT,
            env=env,
            check=False,
        )
        stop_processes(processes)


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, subprocess.CalledProcessError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        sys.exit(1)
