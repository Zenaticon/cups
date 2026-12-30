import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

with patch.dict(sys.modules, {"cups": Mock()}):
    import bridge


class ConnectPrinters(unittest.TestCase):
    def setUp(self):
        self.client = Mock()
        self.client.getPrinters.return_value = {"Canon": {}}
        self.client.getPrinterAttributes.return_value = {
            "printer-uuid": "urn:uuid:abc",
            "media-supported": ["iso_a4_210x297mm", "na_letter_8.5x11in", "iso_a3_297x420mm"],
            "print-color-mode-supported": ["auto", "monochrome", "color"],
            "copies-supported": (1, 200),
            "sides-supported": ["one-sided", "two-sided-long-edge"],
            "printer-is-accepting-jobs": True,
        }

    def test_intersection(self):
        [queue] = bridge.execute(self.client, {"action": "connect-printers"})
        self.assertEqual(queue["media"], ["A4", "Letter"])
        self.assertEqual(queue["maxCopies"], 99)
        self.assertEqual(queue["colors"], ["color", "monochrome"])
        self.assertEqual(queue["sides"], ["one-sided", "two-sided-long-edge"])

    def test_missing_uuid(self):
        del self.client.getPrinterAttributes.return_value["printer-uuid"]
        self.assertEqual(bridge.execute(self.client, {"action": "connect-printers"}), [])

    def test_reverse_output_for_web_and_connect_preserves_source(self):
        pdf = b"%PDF-1.7\noriginal page order"

        def capture(printer, path, title, options):
            self.assertEqual(Path(path).read_bytes(), pdf)
            self.assertEqual(printer, "Canon")
            return 42

        self.client.printFile.side_effect = capture
        for source, original, extra in [
            ("web", {"copies": "1", "media": "A4"}, {}),
            ("connect", {"copies": "2", "sides": "one-sided"}, {"Collate": "True"}),
            ("reprint", {"copies": "3", "print-color-mode": "monochrome"}, {"Collate": "True"}),
        ]:
            with self.subTest(source=source), patch.object(sys, "stdin", Mock()) as stream:
                stream.buffer.read.return_value = pdf
                data = {"action": "print", "printer": "Canon", "title": "PrintHub-test",
                        "options": original.copy()}
                if source == "connect":
                    data["expectedUuid"] = "urn:uuid:abc"
                self.assertEqual(bridge.execute(self.client, data), {"id": 42})
                sent = self.client.printFile.call_args.args[3]
                self.assertEqual(sent, {**original, "outputorder": "reverse", **extra})
                self.assertEqual(data["options"], original)
        self.assertEqual(self.client.printFile.call_count, 3)

    def test_recreated_queue(self):
        with patch.object(sys, "stdin", Mock()) as source:
            source.buffer.read.return_value = b"%PDF-"
            result = bridge.execute(self.client, {"action": "print", "printer": "Canon",
                                                   "expectedUuid": "urn:uuid:old"})
        self.assertTrue(result["rejected"])
        self.client.printFile.assert_not_called()
