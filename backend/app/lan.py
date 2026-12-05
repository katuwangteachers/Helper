"""Find this PC's LAN address(es), so phones and tablets on the same Wi-Fi can open Katuwang."""

import socket


def _is_usable(ip):
    return bool(ip) and not ip.startswith(("127.", "169.254.", "0."))


def lan_ips():
    found = []

    # Ask the OS which address it would use on the local network.
    # A UDP "connect" sends nothing and needs no internet.
    for target in ("10.255.255.255", "192.168.255.255", "172.31.255.255"):
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            probe.connect((target, 1))
            ip = probe.getsockname()[0]
            if _is_usable(ip) and ip not in found:
                found.append(ip)
        except OSError:
            pass
        finally:
            probe.close()

    # Fallback: every address registered for this computer's name.
    try:
        for ip in socket.gethostbyname_ex(socket.gethostname())[2]:
            if _is_usable(ip) and ip not in found:
                found.append(ip)
    except OSError:
        pass
    return found


def lan_urls(port):
    return [f"http://{ip}:{port}" for ip in lan_ips()]
