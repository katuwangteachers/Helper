"""Makes the Ed25519 key pair that signs Katuwang updates (plan "update" S3). Run it ONCE on your own PC:

    python tools/update_keys.py [folder]        (default folder: tools/keygen/private)

It writes  update.key  (the PRIVATE key, 64 hex characters) and prints the PUBLIC key line to paste into backend/app/update_check.py as
UPDATE_PUBLIC_KEY_HEX. It refuses to overwrite an existing update.key. Keep an offline copy of update.key; never put it in GitHub or the app.
This is a different pair from the license keys on purpose.
"""
import os
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.app import ed25519  # noqa: E402


def make_pair(folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / "update.key"
    if target.exists():
        raise SystemExit(f"{target} already exists. Not overwritten: replacing the key would lock out every installed copy.")
    secret = secrets.token_bytes(32)
    target.write_text(secret.hex() + "\n")
    try:
        os.chmod(target, 0o600)
    except OSError:
        pass
    return secret, ed25519.public_key(secret)


if __name__ == "__main__":
    _, pub = make_pair(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent / "keygen" / "private")
    print("Private key saved to update.key. Keep a copy offline. Never share it.")
    print(f'UPDATE_PUBLIC_KEY_HEX = "{pub.hex()}"')
