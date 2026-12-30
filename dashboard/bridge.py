"""One operation per process. Talk only to the local CUPS Unix socket."""
import json
import os
import re
import sys
import tempfile
from urllib.parse import unquote
import cups
from device_status import (COMMANDS, canon_present, job_ink, job_state, processing,
                           same_device, status, strings, supported)

JOB_REPORTS = ("job-state-reasons", "job-state-message",
               "job-printer-state-reasons", "job-printer-state-message")
FIELDS = ["job-id", "job-name", "job-originating-user-name", "job-printer-uri", "job-state",
          "time-at-creation", "time-at-completed", "job-media-sheets-completed",
          "job-k-octets", *JOB_REPORTS, "job-impressions", "job-impressions-completed",
          "job-ink-consumption", "job-ink-consumption-ml", "job-uuid", "document-format"]
OPTIONS = ("PageSize", "ColorModel", "StpQuality", "Resolution", "Duplex", "MediaType")


def require(ok, message="Parametri incorecți."):
    if not ok:
        raise ValueError(message)


def attributes(c, name):
    return c.getPrinterAttributes(name=name, requested_attributes=[
        "printer-is-accepting-jobs", "printer-state", "printer-state-reasons", "printer-state-message",
        "printer-alert-description", "printer-commands"])


def device(name, p, devices):
    label, blocked = status(p, p.get("device-uri", ""), devices)
    return dict(name=name, status=label, blocked=blocked, commands=supported(p), info=p.get("printer-info", ""), model=p.get("printer-make-and-model", ""),
                connection=p.get("device-uri", "").split(":")[0].upper(),
                state=p.get("printer-state", 0), accepting=p.get("printer-is-accepting-jobs", False),
                shared=p.get("printer-is-shared", False), message=p.get("printer-state-message", ""))


def job(key, j):
    return dict(cups=key, title=j.get("job-name", ""), uuid=j.get("job-uuid", ""),
                printer=unquote(j.get("job-printer-uri", "").split("/")[-1]),
                author=j.get("job-originating-user-name", ""), created=j.get("time-at-creation", 0),
                state=job_state(j), source="IPP / CUPS", copies=1,
                impressions=j.get("job-impressions-completed") or None, pages=j.get("job-impressions") or j.get("job-impressions-completed") or None,
                bytes=(j.get("job-k-octets") or 0) * 1024, ink=job_ink(j), message=j.get("job-state-message", ""))


def discover(c):
    devices = c.getDevices(include_schemes=["usb"])
    installed = [p.get("device-uri", "") for p in c.getPrinters().values()]
    available = []
    for uri, p in devices.items():
        if uri.startswith("usb://") and not any(same_device(uri, old) for old in installed):
            available.append(dict(uri=uri, name=p.get("device-info", uri)))
            installed.append(uri)
    return dict(devices=available,
                models=[dict(id=k, name=p.get("ppd-make-and-model", k)) for k, p in c.getPPDs().items()])


def settings(c, name):
    path = c.getPPD(name)
    try:
        ppd = cups.PPD(path)
        ppd.markDefaults()
        result = {}
        for key in OPTIONS:
            opt = ppd.findOption(key)
            if opt:
                result[key] = dict(value=opt.defchoice, choices=[
                    dict(value=item["choice"], label=item["text"]) for item in opt.choices])
        return result
    finally:
        os.unlink(path)


class JobConflict(Exception):
    pass


def find_job(c, item):
    try:
        attrs = c.getJobAttributes(item["cups"], requested_attributes=FIELDS)
    except cups.IPPError as e:
        if e.args[0] in (cups.IPP_NOT_FOUND, cups.IPP_GONE):
            return None
        raise
    # Native IPP jobs must also match UUID and creation time. PrintHub's
    # generated title already contains the unique document ID.
    actual = job(item["cups"], attrs)
    if any(actual[k] != item[k] for k in ("title", "uuid", "created") if k in item):
        return None
    return attrs


def purge(c, items):
    for item in items:
        attrs = find_job(c, item)
        if attrs is None:
            continue
        if attrs.get("job-state") not in (3, 4, 7, 8, 9):
            raise JobConflict("Așteaptă finalizarea imprimării înainte de ștergere.")
        try:
            c.cancelJob(item["cups"], purge_job=True)
        except cups.IPPError as e:
            if e.args[0] == cups.IPP_NOT_POSSIBLE:
                raise JobConflict("Lucrarea nu poate fi ștearsă acum. Reîncearcă după imprimare.")
            if e.args[0] not in (cups.IPP_NOT_FOUND, cups.IPP_GONE):
                raise
        if find_job(c, item) is not None:
            raise JobConflict("CUPS nu a confirmat ștergerea. Reîncearcă în câteva secunde.")
    return {}


def connect_printer(c, name):
    attrs = c.getPrinterAttributes(name=name, requested_attributes=[
        "printer-uuid", "media-supported", "print-color-mode-supported", "sides-supported",
        "copies-supported", "color-supported", "printer-is-accepting-jobs"])
    uuid = attrs.get("printer-uuid", "")
    if not uuid.startswith("urn:uuid:"):
        return None
    sizes = [str(x).lower() for x in strings(attrs.get("media-supported"))]
    media = [key for key, prefix in (("A4", "iso_a4_"), ("A5", "iso_a5_"), ("Letter", "na_letter_"))
             if any(v == key.lower() or v.startswith(prefix) for v in sizes)]
    colors = strings(attrs.get("print-color-mode-supported"))
    allowed = [m for m in ("color", "monochrome") if m in colors]
    if not allowed:
        allowed = ["monochrome"]
        if attrs.get("color-supported"):
            allowed.append("color")
    sides = ["one-sided"] + [v for v in strings(attrs.get("sides-supported"))
                             if v in ("two-sided-short-edge", "two-sided-long-edge")]
    copies = attrs.get("copies-supported")
    max_copies = min(99, copies[1]) if isinstance(copies, tuple) and len(copies)==2 else 1
    return dict(name=name, uuid=uuid, media=media, colors=allowed, sides=sides, maxCopies=max_copies,
                accepting=attrs.get("printer-is-accepting-jobs", False))


def execute(c, data):
    action = data["action"]
    name = data.get("printer")
    if action == "connect-printers":
        return [item for queue in c.getPrinters() if (item := connect_printer(c, queue))]
    if action == "snapshot":
        jobs = c.getJobs(which_jobs="all", requested_attributes=FIELDS)
        printers = {n: {**p, **attributes(c, n)} for n, p in c.getPrinters().items()}
        for attrs in jobs.values():
            state = job_state(attrs)
            if state in (5, 6):  # processing or processing-stopped
                queue = unquote(attrs.get("job-printer-uri", "").split("/")[-1])
                if queue in printers:
                    if state == 5:
                        printers[queue]["processing-job"] = True
                    reports = printers[queue].setdefault("current-job-status", [])
                    for key in JOB_REPORTS:
                        reports.extend(strings(attrs.get(key)))
        devices = None
        usb = [p for p in printers.values() if p.get("device-uri", "").startswith("usb://")]
        for p in usb:
            p["usb-present"] = canon_present(p["device-uri"])
        if any(p["usb-present"] is None and not processing(p) for p in usb):
            try:
                devices = c.getDevices(include_schemes=["usb"])
            except (cups.IPPError, RuntimeError):
                pass
        return dict(printers=[device(n, p, devices) for n, p in printers.items()], primary=c.getDefault(),
                    jobs=[job(k, j) for k, j in jobs.items()])
    if action == "purge":
        return purge(c, data["jobs"])
    if action in ("cancel", "hold", "release", "restart", "document"):
        key = data["cups"]
        attrs = find_job(c, data)
        if attrs is None:
            return {"gone": True}
        if action == "cancel":
            c.cancelJob(key, purge_job=False)
        elif action == "restart":
            c.restartJob(key)
        elif action == "document":
            result = c.getDocument(attrs["job-printer-uri"], key, 1)
            try:
                with open(result["file"], "rb") as f:
                    content = f.read(20 * 1024 * 1024 + 1)
                    require(len(content) <= 20 * 1024 * 1024, "Fișier prea mare.")
                    sys.stdout.buffer.write(content)
                    return None
            finally:
                os.unlink(result["file"])
        else:
            c.setJobHoldUntil(key, "indefinite" if action == "hold" else "no-hold")
        return {}
    if action == "discover":
        return discover(c)
    printers = c.getPrinters()
    if action == "add":
        require(re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,62}", name or "") and
                name.lower() not in {n.lower() for n in printers}, "Alege un nume unic, fără spații.")
        require(not any(same_device(data["uri"], p.get("device-uri", "")) for p in printers.values()),
                "Această imprimantă este deja configurată.")
        available = discover(c)
        require(data["uri"] in [d["uri"] for d in available["devices"]], "Imprimanta USB nu mai este conectată.")
        require(data["driver"] in [m["id"] for m in available["models"]], "Driver indisponibil.")
        c.addPrinter(name, device=data["uri"], ppdname=data["driver"], info=name)
        c.enablePrinter(name)
        c.acceptJobs(name)
        c.setPrinterShared(name, data.get("shared") is True)
        return {}
    require(name in printers, "Imprimanta nu a fost găsită.")
    commands = {"stop": c.disablePrinter, "start": c.enablePrinter,
                "reject": c.rejectJobs, "accept": c.acceptJobs, "remove": c.deletePrinter}
    if action in commands:
        commands[action](name)
    elif action == "share":
        require(type(data["shared"]) is bool)
        c.setPrinterShared(name, data["shared"])
    elif action == "options":
        return settings(c, name)
    elif action == "defaults":
        allowed = settings(c, name)
        for key, value in data["settings"].items():
            require(key in allowed and value in [item["value"] for item in allowed[key]["choices"]])
        for key, value in data["settings"].items():
            c.addPrinterOptionDefault(name, key, value)
    elif action == "maintenance":
        key = data["command"]
        require(key in supported(attributes(c, name)), "Comanda nu este oferită de driver.")
        with tempfile.NamedTemporaryFile(suffix=".command") as command:
            command.write(("#CUPS-COMMAND\n" + COMMANDS[key] + "\n").encode())
            command.flush()
            return dict(cups=c.printFile(name, command.name, COMMANDS[key],
                                         {"document-format": "application/vnd.cups-command"}))
    elif action == "print":
        with tempfile.NamedTemporaryFile(suffix=".pdf") as document:
            document.write(sys.stdin.buffer.read())
            document.flush()
            if "expectedUuid" in data:
                current = connect_printer(c, name)
                if not current or current["uuid"] != data["expectedUuid"] or not current["accepting"]:
                    return dict(rejected=True)
            # The Canon delivers sheets face up. Let CUPS reverse the output
            # once, after page selection, without changing the archived PDF.
            options = {**data["options"], "outputorder": "reverse"}
            if int(options.get("copies", "1")) > 1:
                options["Collate"] = "True"
            return dict(id=c.printFile(name, document.name, data["title"], options))
    else:
        raise ValueError("Operație necunoscută.")
    return {}


def main():
    cups.setUser("admin")
    cups.setServer("/run/cups/cups.sock")
    cups.setPasswordCB2(lambda *_: os.getenv("CUPS_ADMIN_PASSWORD"))
    try:
        data = json.loads(sys.stdin.buffer.readline(65536))
        connection = cups.Connection()
        # Authenticate before reading jobs. Anonymous IPP queries omit titles and owners.
        if data["action"] in ("add", "discover", "connect-printers", "snapshot", "purge", "cancel", "delete", "hold", "release", "restart", "document"):
            connection.adminGetServerSettings()
        result = execute(connection, data)
        if result is not None:
            print(json.dumps(result))
    except JobConflict as err:
        print(json.dumps(dict(error=str(err), conflict=True)))
    except (ValueError, KeyError, TypeError) as err:
        print(json.dumps(dict(error=str(err) if isinstance(err, ValueError) else "Date incomplete.")))
    except cups.IPPError as err:
        print(json.dumps(dict(error=f"CUPS: {err.args[-1]}")))
    except (RuntimeError, OSError):
        print(json.dumps(dict(error="Nu pot comunica cu CUPS. Verifică serviciul de imprimare.")))


if __name__ == "__main__":
    main()
