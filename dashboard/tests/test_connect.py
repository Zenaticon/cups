import sys
import unittest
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

    def test_recreated_queue(self):
        with patch.object(sys, "stdin", Mock()) as source:
            source.buffer.read.return_value = b"%PDF-"
            result = bridge.execute(self.client, {"action": "print", "printer": "Canon",
                                                   "expectedUuid": "urn:uuid:old"})
        self.assertTrue(result["rejected"])
        self.client.printFile.assert_not_called()
