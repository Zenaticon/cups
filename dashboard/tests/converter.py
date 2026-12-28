"""Run inside the converter container. Uses only synthetic documents in memory."""
import http.client
import io
import socket
import unittest
import zipfile

from PIL import Image


def convert(fmt, data):
    client = http.client.HTTPConnection("localhost")
    client.sock = socket.socket(socket.AF_UNIX)
    client.sock.settimeout(70)
    client.sock.connect("/run/convert/office.sock")
    try:
        client.request("POST", "/" + fmt, data)
        response = client.getresponse()
        return response.status, response.read()
    finally:
        client.close()


class Converter(unittest.TestCase):
    def test_text_to_pdf(self):
        code, result = convert("txt", "PrintHub · probă cu diacritice".encode())
        self.assertEqual(code, 200)
        self.assertTrue(result.startswith(b"%PDF-"))

    def test_photo_and_wrong_extension(self):
        buf = io.BytesIO()
        Image.new("RGB", (20, 15), "white").save(buf, "BMP")
        code, result = convert("bmp", buf.getvalue())
        self.assertEqual(code, 200)
        self.assertTrue(result.startswith(b"\xff\xd8\xff"))
        self.assertEqual(convert("webp", buf.getvalue())[0], 422)

    def test_unknown_corrupt_and_macro_formats(self):
        self.assertEqual(convert("exe", b"sample")[0], 422)
        self.assertEqual(convert("docx", b"not a zip")[0], 422)
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as archive:
            archive.writestr("[Content_Types].xml", b"<Types/>")
            archive.writestr("word/document.xml", b"<document/>")
            archive.writestr("word/vbaProject.bin", b"")
        self.assertEqual(convert("docx", buf.getvalue())[0], 422)


if __name__ == "__main__":
    unittest.main()
