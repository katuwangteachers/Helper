import os
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, quote_from_bytes
from urllib.request import Request as URLRequest
from urllib.request import urlopen

from flask import Flask, Response, abort, jsonify, request, send_from_directory

from .auth import init_auth
from .license_state import init_license
from .database import init_db
from .storage import choose_data_dir, storage
from .backup import backup
from .phone import init_phone
from .routes import api
from .records import records
from .records_more import records_more
from .legacy import legacy_api
from .appdata import appdata
from .years import years
from .erase import erase
from .update_state import update_api
from . import update_apply, update_stage
from .sky_moon import bp as sky_moon_bp


def frontend_dist():
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS) / "frontend_dist"
    return Path(__file__).resolve().parents[2] / "frontend" / "dist"


def proxy_dev_frontend(path, server_url):
    encoded_path = quote(path, safe="/:@!$&'()*+,;=-._~")
    target = f"{server_url.rstrip('/')}/{encoded_path}"
    if request.query_string:
        target += "?" + quote_from_bytes(request.query_string, safe="=&%+;,:/?@")

    hop_by_hop = {
        "connection",
        "content-length",
        "host",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "transfer-encoding",
        "upgrade",
    }
    headers = {
        name: value
        for name, value in request.headers.items()
        if name.lower() not in hop_by_hop
    }
    body = request.get_data() if request.method not in ("GET", "HEAD") else None
    upstream_request = URLRequest(target, data=body, headers=headers, method=request.method)
    try:
        upstream = urlopen(upstream_request, timeout=15)
    except HTTPError as error:
        upstream = error
    except URLError as error:
        abort(502, description=f"Vite development server is unavailable: {error.reason}")

    with upstream:
        response = Response(upstream.read(), status=upstream.status)
        for name, value in upstream.headers.items():
            if name.lower() not in hop_by_hop:
                response.headers.add(name, value)
    return response


def create_app(test_config=None):
    app = Flask(__name__, static_folder=None)
    if test_config and test_config.get("DATABASE"):
        app.config.from_mapping(DATABASE=str(test_config["DATABASE"]), STORAGE_KIND="custom", STORAGE_NOTE="")
    else:
        folder, kind, note = choose_data_dir()  # accounts A9: portable data folder, or a clear error
        app.config.from_mapping(DATABASE=str(folder / "katuwang.sqlite3"), STORAGE_KIND=kind, STORAGE_NOTE=note)
    if test_config:
        app.config.update(test_config)
    init_db(app)
    app.register_blueprint(api)
    init_phone(app)  # s33: the phone page, and other devices may use nothing else
    init_auth(app)  # accounts A2: sign-in; registered after the phone guard so other devices still get 403 first
    init_license(app)  # license S3/S4: license status and the read-only rule; must come right after init_auth
    @app.errorhandler(RecursionError)
    def too_deep(_):
        return jsonify(error="That request is nested too deeply.", code="invalid"), 400  # a body of thousands of "[" must not become a 500

    app.register_blueprint(records)  # accounts A6: the records of one school year
    app.register_blueprint(records_more)  # accounts A6b: scores, scans, class records, export
    app.register_blueprint(legacy_api)  # accounts A7: move the old single database into the school-year files
    app.register_blueprint(appdata)  # accounts A8c: settings and the school profile (app.db)
    app.register_blueprint(backup)  # accounts A9b: whole-app backup file and restore
    app.register_blueprint(storage)  # accounts A9: where the data is, and the health check
    app.register_blueprint(update_api)  # update S2: where online updates stand (version, on/off); the sign-in gate covers it
    app.register_blueprint(erase)  # comply C4: erase all data on this device (password, typed word)
    app.register_blueprint(sky_moon_bp)  # sky S8c: today's moon from a public almanac (public route, cached, never an error, KATUWANG_SKY=off)
    app.register_blueprint(years)  # accounts A4: school years (the sign-in gate above covers these routes too)

    @app.route("/", defaults={"path": ""}, methods=["GET", "HEAD"])
    @app.route("/<path:path>", methods=["GET", "HEAD"])
    def serve_frontend(path):
        if path == "api" or path.startswith("api/"):
            abort(404)

        dev_server_url = os.environ.get("VITE_DEV_SERVER_URL")
        if dev_server_url:
            return proxy_dev_frontend(path, dev_server_url)

        dist = update_apply.web_dist(update_stage.updates_dir(app.config["DATABASE"]), frontend_dist())  # update S6a: an applied web update, else the bundled app
        index = dist / "index.html"
        if not index.is_file():
            abort(404, description="Frontend build not found. Run npm run build.")
        if path and (dist / path).is_file():
            return send_from_directory(dist, path)
        return send_from_directory(dist, "index.html")

    return app
