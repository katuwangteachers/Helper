from flask import Blueprint, jsonify, request

from .lan import lan_urls
from .version import __version__


# The generic /api/db/<store> routes (read, overwrite or clear any store) are gone (accounts A8c part 3): every screen now uses the
# school-year routes (records.py, records_more.py), settings and school (appdata.py) and the move of old data (legacy.py).
api = Blueprint("api", __name__, url_prefix="/api")


@api.get("/health")
def health():
    return jsonify(status="ok", service="flask-api", version=__version__)


@api.get("/lan")
def lan():
    """Addresses a phone on the same Wi-Fi can type in to reach this app."""
    port = int(request.environ.get("SERVER_PORT", "5000"))
    return jsonify(port=port, urls=lan_urls(port))
