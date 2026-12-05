import os
import sys
import threading

from werkzeug.serving import make_server

from .app import create_app
from .app.lan import lan_urls


app = create_app()


def announce(host, port):
    """Say where the app can be opened. Safe when there is no console (the .exe has none)."""
    try:
        print(f"[katuwang] This PC:  http://127.0.0.1:{port}", flush=True)
        if host not in ("127.0.0.1", "localhost"):
            for url in lan_urls(port):
                print(f"[katuwang] On Wi-Fi: {url}", flush=True)
    except Exception:
        pass


def main():
    # 0.0.0.0 = reachable on this PC (127.0.0.1) and on the LAN (phones, tablets).
    # Set APP_HOST=127.0.0.1 to keep it private to this PC.
    host = os.environ.get("APP_HOST", "0.0.0.0")
    port = int(os.environ.get("APP_PORT", "5000"))
    window_url = os.environ.get("APP_WINDOW_URL")
    if not window_url and getattr(sys, "frozen", False):
        window_url = f"http://127.0.0.1:{port}"

    if window_url:
        from .app import chromeless

    server = make_server(host, port, app, threaded=True)
    announce(host, port)
    if not window_url:
        server.serve_forever()
        return

    server_thread = threading.Thread(target=server.serve_forever, name="flask-server")
    server_thread.start()
    try:
        opened = chromeless.open_window(window_url, required=getattr(sys, "frozen", False))
        if opened:
            chromeless.watch()
        else:
            server_thread.join()
    finally:
        server.shutdown()
        server_thread.join()
        server.server_close()
        chromeless.close_window()


if __name__ == "__main__":
    main()
