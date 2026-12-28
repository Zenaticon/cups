"""One disposable conversion at a time. Only the local PrintHub socket is exposed."""
import os
import signal
import socketserver
import subprocess
import tempfile
import warnings
import zipfile
from http.server import BaseHTTPRequestHandler
from pathlib import Path

import olefile
from PIL import Image, ImageOps

MB = 1024 * 1024
MAX_BYTES = 100 * MB
SOCKET = Path("/run/convert/office.sock")
OOXML = {"docx": "word/document.xml", "xlsx": "xl/workbook.xml", "pptx": "ppt/presentation.xml"}
ODF = {"odt": "text", "ods": "spreadsheet", "odp": "presentation", "odg": "graphics"}
OLE = {"doc": "WordDocument", "xls": "Workbook", "ppt": "PowerPoint Document"}
TEXT = {"txt", "md", "csv", "tsv"}
PHOTOS = {"webp": "WEBP", "bmp": "BMP", "gif": "GIF", "heic": "JPEG", "avif": "JPEG", "tiff": "TIFF"}
FORMATS = set(OOXML) | set(ODF) | set(OLE) | TEXT | set(PHOTOS) | {"rtf"}
Image.MAX_IMAGE_PIXELS = 32_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)


def require(ok):
    if not ok:
        raise ValueError("Invalid input")


def office_filter(path, fmt):
    if fmt in OOXML or fmt in ODF:
        with zipfile.ZipFile(path) as archive:
            entries = archive.infolist()
            names = set(archive.namelist())
            require(0 < len(entries) == len(names) <= 5000)
            require(sum(e.file_size for e in entries) <= 250 * MB)
            for e in entries:
                name = e.filename.lower()
                require(not (e.flag_bits & 1 or name.endswith("vbaproject.bin") or
                             name.startswith(("basic/", "scripts/"))))
            if fmt in OOXML:
                require(OOXML[fmt] in names and archive.getinfo("[Content_Types].xml").file_size < MB)
                require(b"macroenabled" not in archive.read("[Content_Types].xml").lower())
            else:
                require("content.xml" in names and archive.getinfo("mimetype").file_size < 200)
                require(archive.read("mimetype") == ("application/vnd.oasis.opendocument." + ODF[fmt]).encode())
    elif fmt in OLE:
        with olefile.OleFileIO(str(path)) as doc:
            require(doc.exists(OLE[fmt]))
            require(not any("vba" in part.lower() for item in doc.listdir() for part in item))
    elif fmt == "rtf":
        with path.open("rb") as f:
            require(f.read(5) == b"{\\rtf")
    elif fmt in TEXT:
        with path.open(encoding="utf-8-sig") as f:
            for line in f:
                require("\x00" not in line)
        if fmt in ("csv", "tsv"):
            sep = 44 if fmt == "csv" else 9
            return [f"--infilter=Text - txt - csv (StarCalc):{sep},34,76,1,,0,true,false,false,false,false,false"]
        return ["--infilter=Text (encoded):UTF8,LF"]
    return []


def run(cmd, work):
    proc = subprocess.Popen(cmd, cwd=work, start_new_session=True, env={
        "PATH": "/usr/bin:/bin", "HOME": str(work), "TMPDIR": str(work), "LANG": "C.UTF-8",
        "SAL_USE_VCLPLUGIN": "svp"
    }, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        require(proc.wait(timeout=55) == 0)
    except subprocess.TimeoutExpired:
        os.killpg(proc.pid, signal.SIGKILL)
        proc.wait()
        raise


def convert(path, fmt):
    work = path.parent
    if fmt in PHOTOS:
        if fmt in ("heic", "avif"):
            with path.open("rb") as f:
                require(f.read(12)[4:] in ((b"ftypavif", b"ftypavis") if fmt == "avif" else (b"ftypheic", b"ftypheix", b"ftypmif1")))
            run(["heif-convert", "-q", "95", str(path), "photo.jpg"], work)
            path = sorted(work.glob("photo*.jpg"))[0]
        with Image.open(path, formats=[PHOTOS[fmt]]) as image:
            frames = []
            pixels = 0
            for index in range(image.n_frames if fmt == "tiff" else 1):
                image.seek(index)
                pixels += image.width * image.height
                require(pixels <= Image.MAX_IMAGE_PIXELS and index < 200)
                page = ImageOps.exif_transpose(image).convert("RGBA")
                sheet = Image.new("RGB", page.size, "white")
                sheet.paste(page, mask=page.getchannel("A"))
                frames.append(sheet)
            if fmt == "tiff":
                out = work / "document.pdf"
                frames[0].save(out, save_all=True, append_images=frames[1:], resolution=150, quality=95)
            else:
                out = work / "document.jpg"
                frames[0].save(out, quality=95)
            return out
    filters = office_filter(path, fmt)
    profile = work / "profile"
    user = profile / "user"
    user.mkdir(parents=True)
    (user / "registrymodifications.xcu").write_text(
        '<oor:items xmlns:oor="http://openoffice.org/2001/registry">'
        '<item oor:path="/org.openoffice.Office.Common/Security/Scripting">'
        '<prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop>'
        '<prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop>'
        '</item></oor:items>')
    run(["soffice", "-env:UserInstallation=" + profile.as_uri(), "--headless", "--norestore",
         "--nodefault", "--nofirststartwizard", *filters, "--convert-to", "pdf",
         "--outdir", str(work), str(path)], work)
    return work / "document.pdf"


class Handler(BaseHTTPRequestHandler):
    timeout = 15
    def log_message(self, *args):
        pass

    def do_POST(self):
        try:
            fmt = self.path[1:]
            length = int(self.headers.get("Content-Length", "0"))
            require(fmt in FORMATS and 0 < length <= MAX_BYTES)
            with tempfile.TemporaryDirectory() as tmp:
                source = Path(tmp) / ("document." + fmt)
                with source.open("wb") as f:
                    while length:
                        chunk = self.rfile.read(min(length, MB))
                        require(chunk)
                        f.write(chunk)
                        length -= len(chunk)
                result = convert(source, fmt)
                require(not result.is_symlink() and 0 < result.stat().st_size <= MAX_BYTES)
                with result.open("rb") as f:
                    self.send_response(200)
                    self.send_header("Content-Type", "application/pdf" if result.suffix == ".pdf" else "image/jpeg")
                    self.send_header("Content-Length", str(result.stat().st_size))
                    self.end_headers()
                    while chunk := f.read(MB):
                        self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:
            self.send_error(422, "Cannot convert this document")


if __name__ == "__main__":
    os.umask(0o077)
    SOCKET.unlink(missing_ok=True)
    with socketserver.UnixStreamServer(str(SOCKET), Handler) as server:
        server.serve_forever()
