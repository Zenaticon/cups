"""Loopback-only mail sink for tests/integration.mjs. Run in an isolated test container."""
from email import policy, message_from_bytes
import json
from socketserver import StreamRequestHandler, ThreadingTCPServer


class Capture(StreamRequestHandler):
    def handle(self):
        self.wfile.write(b"220 localhost\r\n")
        while line := self.rfile.readline():
            command = line.split()[0].upper()
            if command == b"QUIT":
                self.wfile.write(b"221 Bye\r\n")
                return
            if command == b"DATA":
                self.wfile.write(b"354 end with dot\r\n")
                lines = []
                while data := self.rfile.readline():
                    if data == b".\r\n":
                        break
                    lines.append(data)
                email = message_from_bytes(b"".join(lines), policy=policy.default)
                with open("/tmp/mail.jsonl", "a", encoding="utf-8") as file:
                    text = email.get_body(preferencelist=("plain",))
                    html = email.get_body(preferencelist=("html",))
                    print(json.dumps([str(email["To"]), text.get_content() if text else "",
                                      html.get_content() if html else "", str(email["Subject"])]), file=file)
            self.wfile.write(b"250 OK\r\n")


if __name__ == "__main__":
    ThreadingTCPServer(("127.0.0.1", 2525), Capture).serve_forever()
