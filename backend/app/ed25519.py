"""Ed25519 signatures (RFC 8032), plain Python, no outside library (plan "license" S1).

Why not the `cryptography` package: Katuwang.exe needs only Flask and psutil today, and a license check that depends on a compiled
library is one more thing that can fail to bundle. This file is the RFC 8032 reference method: slow (about 30 ms a check), which is fine
for pasting a license code. The app only ever calls `verify`. `sign` and `public_key` are here for the key tool (S2) and the tests;
the private key never goes into the client build.
"""
import hashlib

P = 2**255 - 19
Q = 2**252 + 27742317777372353535851937790883648493


def _inv(x):
    return pow(x, P - 2, P)


D = -121665 * _inv(121666) % P
_I = pow(2, (P - 1) // 4, P)  # square root of -1


def _recover_x(y, sign):
    if y >= P:
        return None
    x2 = (y * y - 1) * _inv(D * y * y + 1) % P
    if x2 == 0:
        return None if sign else 0
    x = pow(x2, (P + 3) // 8, P)
    if (x * x - x2) % P:
        x = x * _I % P
    if (x * x - x2) % P:
        return None
    if (x & 1) != sign:
        x = P - x
    return x


_GY = 4 * _inv(5) % P
_GX = _recover_x(_GY, 0)
G = (_GX, _GY, 1, _GX * _GY % P)
ZERO = (0, 1, 1, 0)


def _add(a, b):
    A = (a[1] - a[0]) * (b[1] - b[0]) % P
    B = (a[1] + a[0]) * (b[1] + b[0]) % P
    C = 2 * a[3] * b[3] * D % P
    DD = 2 * a[2] * b[2] % P
    E, F, G_, H = B - A, DD - C, DD + C, B + A
    return (E * F % P, G_ * H % P, F * G_ % P, E * H % P)


def _mul(s, point):
    out = ZERO
    while s > 0:
        if s & 1:
            out = _add(out, point)
        point = _add(point, point)
        s >>= 1
    return out


def _equal(a, b):
    return (a[0] * b[2] - b[0] * a[2]) % P == 0 and (a[1] * b[2] - b[1] * a[2]) % P == 0


def _compress(point):
    zinv = _inv(point[2])
    x, y = point[0] * zinv % P, point[1] * zinv % P
    return (y | ((x & 1) << 255)).to_bytes(32, "little")


def _decompress(data):
    if len(data) != 32:
        return None
    y = int.from_bytes(data, "little")
    sign = y >> 255
    y &= (1 << 255) - 1
    x = _recover_x(y, sign)
    if x is None:
        return None
    return (x, y, 1, x * y % P)


def _sha512_int(*parts):
    return int.from_bytes(hashlib.sha512(b"".join(parts)).digest(), "little")


def _expand(secret):
    h = hashlib.sha512(secret).digest()
    a = int.from_bytes(h[:32], "little")
    a &= (1 << 254) - 8
    a |= 1 << 254
    return a, h[32:]


def public_key(secret):
    """The 32-byte public key of a 32-byte secret."""
    a, _ = _expand(secret)
    return _compress(_mul(a, G))


def sign(secret, message):
    """A 64-byte signature of `message`. Key tool and tests only."""
    a, prefix = _expand(secret)
    pub = _compress(_mul(a, G))
    r = _sha512_int(prefix, message) % Q
    big_r = _compress(_mul(r, G))
    k = _sha512_int(big_r, pub, message) % Q
    return big_r + ((r + k * a) % Q).to_bytes(32, "little")


def verify(pub, message, signature):
    """True only for a signature made with the secret behind `pub`. Never raises on bad input."""
    try:
        if len(pub) != 32 or len(signature) != 64:
            return False
        a_point = _decompress(pub)
        r_point = _decompress(signature[:32])
        if a_point is None or r_point is None:
            return False
        s = int.from_bytes(signature[32:], "little")
        if s >= Q:
            return False
        k = _sha512_int(signature[:32], pub, message) % Q
        return _equal(_mul(s, G), _add(r_point, _mul(k, a_point)))
    except Exception:
        return False
