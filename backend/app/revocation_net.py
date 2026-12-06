"""The one outside request of the revocation list (plan "devlock" S8): fetch revoked.json from the public releases repo.

Same rules as update_net.py: THIS backend asks, never the browser; a fixed https address on github.com or githubusercontent.com; a short timeout;
only the program version leaves the computer (User-Agent); no school, license, learner or account data. Any failure raises and the caller turns it
into silence (an old computer that is offline simply keeps what it knew). Tests replace `fetch_text`.
"""
import urllib.error
import urllib.request

from .update_net import RELEASES_REPO, _SafeRedirect, _host_ok, configured
from .version import __version__

TIMEOUT_S = 6
MAX_BYTES = 400_000  # 5000 entries at about 70 bytes each, with room


class NotPublished(Exception):
    """The repository answered 404: no revoked.json yet. That means 'nothing revoked', not a failure."""


def list_url():
    """revoked.json at the top of the main branch of the releases repo (upload it there after Make revoked.json)."""
    return f"https://raw.githubusercontent.com/{RELEASES_REPO}/main/revoked.json"


def fetch_text(url=None):
    url = url or list_url()
    if not _host_ok(url):
        raise ValueError("revocation address must be https on github.com")
    req = urllib.request.Request(url, headers={"User-Agent": f"Katuwang-update-check/{__version__}"})
    try:
        with urllib.request.build_opener(_SafeRedirect).open(req, timeout=TIMEOUT_S) as r:  # noqa: S310 - https and host checked above
            body = r.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            raise NotPublished() from e
        raise
    if len(body) > MAX_BYTES:
        raise ValueError("answer too large")
    return body.decode("utf-8")


__all__ = ["configured", "fetch_text", "list_url", "NotPublished", "TIMEOUT_S"]
