"""Normalize hardware reports without inferring supply use from remaining levels."""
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


def status(p, uri, devices):
    message = " ".join(v for key in ("printer-state-reasons", "printer-state-message",
                       "printer-alert-description", "current-job-status") for v in strings(p.get(key))).lower()
    if uri.startswith("usb://"):
        if devices is None:
            return "Conexiune USB neverificată", True
        if not any(same_device(uri, other) for other in devices):
            return "Deconectată", True
    problems = [
        ("Fără hârtie", ["media-empty", "media-needed", "out of paper", "no paper", "paper out", "load paper", "out-of-paper", "paper-empty"]),
        ("Hârtie blocată", ["media-jam", "paper jam"]),
        ("Deconectată", ["offline", "not connected", "unplugged", "unable to connect", "not responding",
                          "connecting-to-device", "waiting for printer", "timed-out", "shutdown"]),
        ("Capac deschis", ["cover-open", "door-open"]),
        ("Consumabil epuizat", ["marker-supply-empty", "toner-empty", "ink empty", "out of ink"]),
        ("Eroare", ["-error", "service-request", "stopped-partly", "backend-failed"]),
    ]
    for label, reasons in problems:
        if any(reason in message for reason in reasons):
            return label, True
    if p.get("printer-state") == 5 or "paused" in message:
        return "În pauză", True
    if p.get("printer-state") == 4:
        return "Se imprimă", False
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
