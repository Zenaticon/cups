"""One operation per process. Talk only to the local CUPS Unix socket."""
import json
import os
import re
import sys
import tempfile
from urllib.parse import unquote
import cups

FIELDS = ["job-id", "job-name", "job-originating-user-name", "job-printer-uri", "job-state",
          "time-at-creation", "time-at-completed", "job-media-sheets-completed",
          "job-k-octets", "job-state-message", "job-uuid", "document-format"]
OPTIONS = ("PageSize", "ColorModel", "StpQuality", "Resolution", "Duplex", "MediaType")


def require(ok, message="Parametri incorecți."):
    if not ok:
        raise ValueError(message)


def device(c, name, p):
    attrs = c.getPrinterAttributes(name=name, requested_attributes=["printer-is-accepting-jobs"])
    return dict(name=name, info=p.get("printer-info", ""), model=p.get("printer-make-and-model", ""),
                connection=p.get("device-uri", "").split(":")[0].upper(),
                state=p.get("printer-state", 0), accepting=attrs.get("printer-is-accepting-jobs", False),
                shared=p.get("printer-is-shared", False), message=p.get("printer-state-message", ""))


def job(key, j):
    return dict(cups=key, title=j.get("job-name", ""), uuid=j.get("job-uuid", ""),
                printer=unquote(j.get("job-printer-uri", "").split("/")[-1]),
                author=j.get("job-originating-user-name", ""), created=j.get("time-at-creation", 0),
                state=j.get("job-state", 0), message=j.get("job-state-message", ""))


def discover(c):
    devices = c.getDevices(include_schemes=["usb"])
    return dict(devices=[dict(uri=u, name=p.get("device-info", u)) for u, p in devices.items()
                         if u.startswith("usb://")],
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


def execute(c, data):
    action = data["action"]
    name = data.get("printer")
    if action == "snapshot":
        jobs = c.getJobs(which_jobs="all", requested_attributes=FIELDS)
        return dict(printers=[device(c, n, p) for n, p in c.getPrinters().items()], primary=c.getDefault(),
                    jobs=[job(k, j) for k, j in jobs.items()])
    if action in ("cancel", "delete", "hold", "release", "restart", "document"):
        key = data["cups"]
        try:
            attrs = c.getJobAttributes(key, requested_attributes=FIELDS)
        except cups.IPPError as e:
            if e.args[0] in (cups.IPP_NOT_FOUND, cups.IPP_GONE):
                return {"gone": True}
            raise
        # A scheduler can reuse numeric IDs. Never operate on a replacement job.
        actual = job(key, attrs)
        if any(actual[k] != data[k] for k in ("title", "uuid", "created")):
            return {"gone": True}
        if action in ("cancel", "delete"):
            c.cancelJob(key, purge_job=action == "delete")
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
        available = discover(c)
        require(data["uri"] in [d["uri"] for d in available["devices"]], "Imprimanta USB nu mai este conectată.")
        require(data["driver"] in [m["id"] for m in available["models"]], "Driver indisponibil.")
        c.addPrinter(name, device=data["uri"], ppdname=data["driver"], info=name)
        c.enablePrinter(name)
        c.acceptJobs(name)
        c.setPrinterShared(name, data.get("shared") is True)
        return {}
    require(name in printers, "Imprimanta nu a fost găsită.")
    commands = {"stop": c.disablePrinter, "start": c.enablePrinter, "primary": c.setDefault,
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
    elif action == "print":
        with tempfile.NamedTemporaryFile(suffix=".pdf") as document:
            document.write(sys.stdin.buffer.read())
            document.flush()
            return dict(id=c.printFile(name, document.name, data["title"], data["options"]))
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
        if data["action"] in ("snapshot", "cancel", "delete", "hold", "release", "restart", "document"):
            connection.adminGetServerSettings()
        result = execute(connection, data)
        if result is not None:
            print(json.dumps(result))
    except (ValueError, KeyError, TypeError) as err:
        print(json.dumps(dict(error=str(err) if isinstance(err, ValueError) else "Date incomplete.")))
    except cups.IPPError as err:
        print(json.dumps(dict(error=f"CUPS: {err.args[-1]}")))
    except (RuntimeError, OSError):
        print(json.dumps(dict(error="Nu pot comunica cu CUPS. Verifică serviciul de imprimare.")))


if __name__ == "__main__":
    main()
