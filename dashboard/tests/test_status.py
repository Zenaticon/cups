import unittest

from device_status import job_ink, job_state, same_device, status, supported


class Hardware(unittest.TestCase):
    uri = "usb://Canon/G2010%20series?serial=F1&interface=1"

    def test_duplicates(self):
        self.assertTrue(same_device(self.uri, "usb://Canon/G2010 series?serial=F1"))
        self.assertTrue(same_device(self.uri, "usb://Canon/G2010%20series"))
        self.assertFalse(same_device(self.uri, "usb://Canon/G2010%20series?serial=F2"))

    def test_usb_presence_overrides_ready(self):
        ready = {"printer-state": 3}
        self.assertEqual(status(ready, self.uri, {}), ("Deconectată", True))
        self.assertEqual(status(ready, self.uri, None), ("Conexiune USB neverificată", True))
        self.assertEqual(status(ready, self.uri, [self.uri]), ("Disponibilă", False))

    def test_faults_override_processing(self):
        for reason, label in [("media-empty-error", "Fără hârtie"), ("media-jam", "Hârtie blocată"),
                              ("offline-warning", "Deconectată")]:
            self.assertEqual(status({"printer-state": 4, "printer-state-reasons": [reason]},
                                    self.uri, [self.uri]), (label, True))
        self.assertEqual(job_state({"job-state": 5, "job-state-reasons": ["job-canceled-at-device"]}), 7)

    def test_driver_capabilities(self):
        self.assertEqual(supported({"printer-commands": "none"}), [])
        self.assertEqual(supported({"printer-commands": ["Clean", "DeepClean", "PrintSelfTestPage", "Other"]}),
                         ["clean", "deepclean", "printselftestpage"])
        self.assertIsNone(job_ink({"marker-levels": [78]}))
        self.assertEqual(job_ink({"job-ink-consumption-ml": 0.3}), "0.3 ml")
