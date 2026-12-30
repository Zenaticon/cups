import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { connectUpdate } from "../lib/connect/updates.ts";

test("private release proxy pins the latest asset and strips credentials at redirect", async (t) => {
  const previous = process.env.CONNECT_GITHUB_TOKEN;
  t.after(() => {
    if (previous === undefined) delete process.env.CONNECT_GITHUB_TOKEN;
    else process.env.CONNECT_GITHUB_TOKEN = previous;
  });
  const sha256 = createHash("sha256").update("test").digest("hex");
  let location = "https://release-assets.githubusercontent.com/a?hidden=signed";
  const request = t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url instanceof URL) {
      assert.equal(init.headers, undefined);
      assert.equal(init.redirect, "error");
      return new Response("test", { headers: { "content-length": "4" } });
    }
    assert.equal(init.headers.Authorization, "Bearer fake");
    assert.equal(init.redirect, "manual");
    assert.ok(
      url.startsWith(
        "https://api.github.com/repos/Zenaticon/PrintHub-Connect/releases/",
      ),
    );
    if (url.endsWith("/latest"))
      return Response.json({
        tag_name: "v1.1.0",
        draft: false,
        prerelease: false,
        assets: [
          {
            id: 42,
            name: "PrintHub-Connect-1.1.0-x64.exe",
            size: 4,
            state: "uploaded",
            digest: "sha256:" + sha256,
          },
        ],
      });
    assert.ok(url.endsWith("/assets/42"));
    return new Response(null, { status: 302, headers: { location } });
  });
  delete process.env.CONNECT_GITHUB_TOKEN;
  assert.equal(await connectUpdate(), null);
  assert.equal(request.mock.callCount(), 0);
  process.env.CONNECT_GITHUB_TOKEN = "fake";
  assert.deepEqual(await connectUpdate(), {
    version: "1.1.0",
    size: 4,
    sha256,
  });
  assert.equal(await connectUpdate("1.0.0"), null);
  const response = await connectUpdate("1.1.0");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(await response.text(), "test");
  assert.equal(request.mock.callCount(), 3);
  location = "https://example.com/redirect";
  await assert.rejects(() => connectUpdate("1.1.0"), /Unexpected asset host/);
});
