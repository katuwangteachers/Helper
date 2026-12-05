"""The one outside request of the update feature (plan "update" S4): fetch latest.json from the public releases repo.

Same rules as sky_moon.py: THIS backend asks, never the browser; a fixed https address; a short timeout; only the program version leaves the
computer (in the User-Agent, because GitHub needs some name); no school, license, learner or account data. Any failure raises, and the caller
turns it into silence. Redirects (GitHub sends the file from its own storage host) are followed only to https on github.com or
githubusercontent.com. Tests replace `fetch_text`.
"""
import urllib.error
import urllib.request
from urllib.parse import urlparse

from .version import __version__

# The public releases-only repository (decision D1). Put your GitHub name here once it exists; with the placeholder nothing is fetched.
RELEASES_REPO = "OWNER/katuwang-releases"
TIMEOUT_S = 6
MAX_BYTES = 20_000  # a manifest is small; update_check.read refuses more than this anyway
_HOSTS = ("github.com", "githubusercontent.com")


class NoRelease(Exception):
    """The repository answered 404: nothing has been published yet. That is 'no update', not a failure."""


def configured():
    return "OWNER" not in RELEASES_REPO and RELEASES_REPO.count("/") == 1


def manifest_url():
    return f"https://github.com/{RELEASES_REPO}/releases/latest/download/latest.json"


def _host_ok(url):
    parts = urlparse(url)
    host = (parts.hostname or "").lower()
    return parts.scheme == "https" and any(host == h or host.endswith("." + h) for h in _HOSTS)


class _SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _host_ok(newurl):
            raise urllib.error.URLError("redirect to an address that is not allowed")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_text(url=None):
    """The manifest text. Raises NoRelease on 404 and OSError/URLError/ValueError on any other trouble."""
    url = url or manifest_url()
    if not _host_ok(url):
        raise ValueError("update address must be https on github.com")
    req = urllib.request.Request(url, headers={"User-Agent": f"Katuwang-update-check/{__version__}"})
    opener = urllib.request.build_opener(_SafeRedirect)
    try:
        with opener.open(req, timeout=TIMEOUT_S) as r:  # noqa: S310 - https and host checked above
            body = r.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise NoRelease() from e
        raise
    if len(body) > MAX_BYTES:
        raise ValueError("answer too large")
    return body.decode("utf-8")


def download_url(version, file):
    """Where a release file lives: the release tagged v<version> in the releases repo (the release script, S8, must use this tag)."""
    return f"https://github.com/{RELEASES_REPO}/releases/download/v{version}/{file}"


class _Stream:
    """A download in progress: `.status` (200 whole file, 206 from the asked place), `.start` (first byte of this answer), `.read(n)`."""

    def __init__(self, response, status, start):
        self._response, self.status, self.start = response, status, start

    def read(self, n):
        return self._response.read(n)

    def close(self):
        self._response.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def open_download(url, offset=0):
    """Open a release file, from byte `offset` when the server agrees. Raises on any trouble. Same address rules as fetch_text. Tests replace it."""
    if not _host_ok(url):
        raise ValueError("update address must be https on github.com")
    headers = {"User-Agent": f"Katuwang-update-check/{__version__}"}
    if offset > 0:
        headers["Range"] = f"bytes={int(offset)}-"
    opener = urllib.request.build_opener(_SafeRedirect)
    response = opener.open(urllib.request.Request(url, headers=headers), timeout=TIMEOUT_S)  # noqa: S310 - https and host checked above
    status = getattr(response, "status", 200)
    start = 0
    if status == 206:
        text = response.headers.get("Content-Range", "")
        try:
            start = int(text.split(" ")[1].split("-")[0])
        except (IndexError, ValueError):
            start = -1
    return _Stream(response, status, start)
