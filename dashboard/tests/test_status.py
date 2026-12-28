import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from device_status import canon_present, job_ink, job_state, same_device, status, supported

with patch.dict(sys.modules, {"cups": Mock()}):
    import bridge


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

    def test_canon_serial_presence_does_not_depend_on_usb_device_number(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.assertIsNone(canon_present(self.uri, root))
            (root / "usb1").mkdir()
            printer = root / "1-1.3"
            printer.mkdir()
            for key, value in (("idVendor", "04a9"), ("idProduct", "183a"), ("serial", "F1")):
                (printer / key).write_text(value + "\n")
            self.assertTrue(canon_present(self.uri, root))
            self.assertFalse(canon_present(self.uri.replace("F1", "F2"), root))
            self.assertIsNone(canon_present("usb://Canon/G2010%20series", root))
            (printer / "serial").unlink()
            self.assertIsNone(canon_present(self.uri, root))

    def test_busy_usb_interface_is_not_proof_of_disconnection(self):
        active = {"printer-state": 4, "printer-state-message": "Printing page 2, 11%",
                  "printer-state-reasons": ["none"]}
        self.assertEqual(status(active, self.uri, {}), ("Se imprimă", False))
        self.assertEqual(status({**active, "usb-present": False}, self.uri, None), ("Deconectată", True))
        active["printer-state-reasons"] = ["connecting-to-device"]
        self.assertEqual(status(active, self.uri, None), ("Se conectează", True))
        active["printer-state-reasons"] = ["media-empty-warning"]
        self.assertEqual(status(active, self.uri, {}), ("Fără hârtie", True))
        active["printer-state-reasons"] = ["offline-report"]
        self.assertEqual(status(active, self.uri, None), ("Deconectată", True))

    @patch.object(bridge, "canon_present", return_value=True)
    def test_wakeup_and_unplug_with_active_queue(self, presence):
        c = Mock()
        c.getPrinters.return_value = {"Canon": {"device-uri": self.uri, "printer-state": 3}}
        c.getJobs.return_value = {}

        def snapshot(state, message):
            c.getPrinterAttributes.return_value = {"printer-state": state, "printer-state-message": message}
            return bridge.execute(c, {"action": "snapshot"})["printers"][0]["status"]

        self.assertEqual(snapshot(3, ""), "Disponibilă")
        self.assertEqual(snapshot(4, "Waiting for printer to become available."), "Se conectează")
        self.assertEqual(snapshot(4, "Printing page 1, 16%"), "Se imprimă")
        presence.return_value = None  # sysfs unavailable, busy interface
        self.assertEqual(snapshot(4, "Printing page 1, 20%"), "Se imprimă")
        presence.return_value = False
        self.assertEqual(snapshot(4, "Printing page 1, 20%"), "Deconectată")
        c.getDevices.assert_not_called()

    @patch.object(bridge, "canon_present", return_value=None)
    def test_snapshot_uses_only_current_jobs_for_this_queue(self, _presence):
        c = Mock()
        c.getPrinters.side_effect = lambda: {"Canon": {"device-uri": self.uri, "printer-state": 4}}
        c.getPrinterAttributes.return_value = {"printer-state-reasons": ["none"]}
        c.getDefault.return_value = "Canon"
        def snapshot(state, **attrs):
            c.getJobs.return_value = {1: {"job-printer-uri": "ipp://localhost/printers/Canon",
                                          "job-state": state, **attrs}}
            return bridge.execute(c, {"action": "snapshot"})["printers"][0]["status"]

        for field in bridge.JOB_REPORTS:
            self.assertEqual(snapshot(6, **{field: "media-needed"}), "Fără hârtie")
            self.assertIn(field, c.getJobs.call_args.kwargs["requested_attributes"])
        self.assertEqual(snapshot(5, **{"job-state-message": "Out of paper"}), "Fără hârtie")
        for state in (3, 4, 7, 8, 9):
            self.assertEqual(snapshot(state, **{"job-state-message": "Out of paper"}), "Se imprimă")
        self.assertEqual(snapshot(5, **{"job-printer-uri": "ipp://localhost/printers/Other",
                                        "job-state-reasons": ["media-needed"]}), "Se imprimă")
        c.getDevices.assert_not_called()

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


class JobDeletion(unittest.TestCase):
    target = {"cups": 12, "title": "PrintHub-document"}
    attrs = {"job-name": target["title"], "job-state": 9}

    def test_purge_rechecks_the_current_cups_job(self):
        for state in (5, 6):
            with self.subTest(state=state):
                scheduler = Mock()
                scheduler.getJobAttributes.return_value = {**self.attrs, "job-state": state}
                with self.assertRaises(bridge.JobConflict):
                    bridge.execute(scheduler, {"action": "purge", "jobs": [self.target]})
                scheduler.cancelJob.assert_not_called()

    def test_lingering_job_blocks_local_deletion(self):
        scheduler = Mock()
        scheduler.getJobAttributes.return_value = self.attrs
        with self.assertRaises(bridge.JobConflict):
            bridge.purge(scheduler, [self.target])
        scheduler.cancelJob.assert_called_once_with(12, purge_job=True)

    def test_reused_id_and_native_job_identity(self):
        scheduler = Mock()
        scheduler.getJobAttributes.return_value = {**self.attrs, "job-uuid": "replacement"}
        bridge.purge(scheduler, [{**self.target, "title": "older"}])
        bridge.purge(scheduler, [{**self.target, "uuid": "original", "created": 0}])
        scheduler.cancelJob.assert_not_called()

    def test_completed_and_confirmed_job_can_be_deleted(self):
        scheduler = Mock()
        scheduler.getJobAttributes.side_effect = [self.attrs, {"job-name": "replacement"}]
        bridge.purge(scheduler, [self.target])
        scheduler.cancelJob.assert_called_once_with(12, purge_job=True)
