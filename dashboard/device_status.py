"""Normalize hardware reports without inferring supply use from remaining levels."""
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, unquote


def identity(uri):
    parsed = urlsplit(uri)
    query = parse_qs(parsed.query)
    serial = query.get("serial", [""])[0]
    return (parsed.scheme.lower(), unquote(parsed.netloc + parsed.path).strip("/").casefold(), serial)


def same_device(a, b):
    left, right = identity(a), identity(b)
    return left[:2] == right[:2] and (not left[2] or not right[2] or left[2] == right[2])


def strings(value):
    return [str(v) for v in value] if isinstance(value, (tuple, list)) else [str(value or "")]


COMMANDS = {"clean": "Clean all", "deepclean": "DeepClean", "printselftestpage": "PrintSelfTestPage",
            "reportlevels": "ReportLevels", "reportstatus": "ReportStatus"}


def supported(attrs):
    keys = [k.lower() for row in strings(attrs.get("printer-commands")) for k in row.split()]
    return [key for key in COMMANDS if key in keys]


def canon_present(uri, root=Path("/sys/bus/usb/devices")):
    """Check the G2010 by serial without claiming/waking its USB interface."""
    scheme, model, serial = identity(uri)
    if scheme != "usb" or model != "canon/g2010 series" or not serial or serial == "?":
        return None
    try:
        entries = list(root.iterdir())
        # A masked sysfs in a container cannot prove physical absence.
        if not any(d.name.startswith("usb") for d in entries):
            return None
        for dev in entries:
            if ":" in dev.name or dev.name.startswith("usb"):
                continue
            if ((dev / "idVendor").read_text().strip() == "04a9" and
                    (dev / "idProduct").read_text().strip() == "183a" and
                    (dev / "serial").read_text().strip() == serial):
                return True
        return False
    except (OSError, UnicodeError):
        return None


def processing(p):
    return p.get("printer-state") == 4 or p.get("processing-job", False)


def status(p, uri, devices):
    message = " ".join(v for key in ("printer-state-reasons", "printer-state-message",
                       "printer-alert-description", "current-job-status") for v in strings(p.get(key))).lower()
    usb = uri.startswith("usb://")
    if usb:
        present = p.get("usb-present")
        # CUPS discovery needs an exclusive claim. The active backend may
        # already own the interface, even when it is printing normally.
        if present is None and not processing(p) and devices is not None:
            present = any(same_device(uri, other) for other in devices)
        if present is False:
            return "Deconectată", True
    problems = [
        ("Fără hârtie", ["media-empty", "media-needed", "out of paper", "no paper", "paper out", "load paper",
                         "out-of-paper", "paper-empty", "paper tray is empty", "fără hârtie",
                         "tava pentru hârtie este goală", "încărcați tava cu hârtie"]),
        ("Hârtie blocată", ["media-jam", "paper jam"]),
        ("Deconectată", ["offline", "not connected", "unplugged", "unable to connect", "not responding",
                          "timed-out", "shutdown"]),
        ("Capac deschis", ["cover-open", "door-open"]),
        ("Consumabil epuizat", ["marker-supply-empty", "toner-empty", "ink empty", "out of ink"]),
        ("Eroare", ["-error", "service-request", "stopped-partly", "backend-failed"]),
    ]
    for label, reasons in problems:
        if any(reason in message for reason in reasons):
            return label, True
    if p.get("printer-state") == 5 or "paused" in message:
        return "În pauză", True
    if "connecting-to-device" in message or "waiting for printer" in message:
        return "Se conectează", True
    if processing(p):
        return "Se imprimă", False
    if usb and present is None:
        return "Conexiune USB neverificată", True
    if "marker-supply-low" in message or "toner-low" in message:
        return "Consumabil pe terminate", False
    if p.get("printer-state") == 3:
        return "Disponibilă", False
    return "Stare necunoscută", True


def job_state(attrs):
    reasons = " ".join(strings(attrs.get("job-state-reasons")) + strings(attrs.get("job-state-message"))).lower()
    if any(reason in reasons for reason in ("job-canceled", "job-cancelled", "canceled at device", "cancelled at device",
                                               "canceled at printer", "cancelled at printer")):
        return 7
    return attrs.get("job-state", 0)


def job_ink(attrs):
    value = attrs.get("job-ink-consumption-ml")
    if isinstance(value, (int, float)):
        return str(value) + " ml"
    value = attrs.get("job-ink-consumption")
    return value[:64] if isinstance(value, str) and value else None
