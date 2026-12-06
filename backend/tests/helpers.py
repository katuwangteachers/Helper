"""Shared by the API tests: a signed-in client. The factory login is replaced the way a real first-time setup does it."""

TEST_USER = "mrs.reyes"
TEST_PASSWORD = "correct horse 7"
SCRYPT_FAST = 16  # real hashing costs ~100 ms; tests use a tiny cost


def make_config(path, **extra):
    # the release build enforces licenses (S8c); the tests behave like a dev build unless one asks for LICENSE_ENFORCE=True. Old tests use codes without a Machine ID, so
    # they allow unbound codes; the release default refuses them (devlock D4) and test_license_device.py checks that.
    return {"TESTING": True, "DATABASE": str(path), "AUTH_SCRYPT_N": SCRYPT_FAST, "LICENSE_ENFORCE": False, "LICENSE_ALLOW_UNBOUND": True, **extra}


def sign_in(client):
    """Factory login, then setup. Returns the recovery code."""
    r = client.post("/api/auth/login", json={"username": "katuwang", "password": "katuwang"})
    assert r.status_code == 200, r.json
    r = client.post("/api/auth/setup", json={
        "username": TEST_USER, "usernameAgain": TEST_USER, "password": TEST_PASSWORD, "passwordAgain": TEST_PASSWORD, "hint": "my usual phrase",
    })
    assert r.status_code == 200, r.json
    return r.json["recoveryCode"]


def signed_client(app):
    """A client that is signed in. Works for a fresh database (does the setup) and for one that was already set up by an earlier app."""
    client = app.test_client()
    r = client.post("/api/auth/login", json={"username": TEST_USER, "password": TEST_PASSWORD})
    if r.status_code != 200:
        sign_in(client)
    return client


def seed_old(app, store, record):
    """Write one record into the OLD single database (the generic /api/db routes are gone; only the move of old data reads these tables)."""
    from backend.app.database import get_db, save_record
    with app.app_context():
        db = get_db()
        save_record(db, store, record)
        db.commit()


def old_records(app, store):
    from backend.app.database import get_db, list_records
    with app.app_context():
        return list_records(get_db(), store)
