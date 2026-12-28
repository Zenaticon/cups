import { test } from "node:test";
import assert from "node:assert/strict";
import { wantsAlert, allEvents } from "../lib/events.ts";
import { defaultUploads, formatOf, validateFile } from "../lib/formats.ts";

test("Each notification channel can opt into just one event", () => {
  assert.equal(wantsAlert(["paper"], "Se imprimă", "Fără hârtie"), true);
  assert.equal(
    wantsAlert(["disconnected"], "Se imprimă", "Fără hârtie"),
    false,
  );
  assert.equal(wantsAlert(["connected"], "Se conectează", "Disponibilă"), true);
  assert.equal(wantsAlert(["connected"], "Se imprimă", "Disponibilă"), false);
  assert.equal(wantsAlert(["ready"], "Se imprimă", "Disponibilă"), true);
  assert.equal(wantsAlert(["ready"], "Deconectată", "Disponibilă"), false);
  assert.equal(
    wantsAlert(["queue"], "Disponibilă", "Disponibilă · coadă închisă"),
    true,
  );
  assert.equal(
    wantsAlert(["ready"], "Disponibilă", "Disponibilă · coadă închisă"),
    false,
  );
  assert.equal(wantsAlert(allEvents, "Fără hârtie", "Fără hârtie"), false);
  assert.equal(wantsAlert([], "Disponibilă", "Deconectată"), false);
});

test("Upload policy enforces limits and extension aliases", () => {
  const mb = 1024 * 1024;
  assert.equal(defaultUploads.maxMB, 20);
  assert.equal(formatOf("scan.TIF"), "tiff");
  assert.equal(formatOf("camera.HEIF"), "heic");
  assert.equal(formatOf("poza.JPG"), "jpeg");
  assert.equal(validateFile(defaultUploads, formatOf("foo.DOCX"), 20 * mb), "");
  assert.ok(validateFile(defaultUploads, formatOf("foo.DOCX"), 20 * mb + 1));
  assert.ok(validateFile(defaultUploads, formatOf("foo.DOCX.exe"), 1));
  assert.ok(
    validateFile({ maxMB: 20, formats: ["jpeg"] }, formatOf("foo.pdf"), 1),
  );
  assert.ok(validateFile({ maxMB: 20, formats: [] }, formatOf("foo.jpg"), 1));
});
