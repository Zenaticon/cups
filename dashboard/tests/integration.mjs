// Run only on a fresh, isolated instance with a paused PrintHub_Test queue.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const origin = "http://localhost:3334";
const code = process.env.PRINTHUB_TEST_SETUP_CODE;
const password = randomBytes(24).toString("base64url");
const printer = "PrintHub_Test";
function client() {
  const cookies = new Map();
  return async function post(path, body = {}, expected = 200, extra = {}) {
    const res = await fetch(origin + path, {
      method: "POST",
      headers: {
        origin,
        "x-printhub": "1",
        "content-type": "application/json",
        cookie: [...cookies].map(([key, v]) => key + "=" + v).join("; "),
        ...extra,
      },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    for (const entry of res.headers.getSetCookie()) {
      const [key, ...value] = entry.split(";")[0].split("=");
      cookies.set(key, value.join("="));
    }
    assert.equal(res.status, expected, path);
    if (res.headers.get("content-type")?.startsWith("application/pdf"))
      return Buffer.from(await res.arrayBuffer());
    return res.json();
  };
}
const panel = (action) => "/api/panel?action=" + action;
const signup = "/api/auth/sign-up/email";
const account = (username) => ({
  username,
  name: username,
  email: username + "@example.com",
  password,
});

test("First session, registration gate, ownership and PDF lifecycle", async () => {
  assert.ok(
    code,
    "Set PRINTHUB_TEST_SETUP_CODE for an isolated test installation",
  );
  const admin = client(),
    alice = client(),
    bob = client();
  for (const path of ["/", "/cont", "/imprimante", "/lucrari", "/other"]) {
    const res = await fetch(origin + path, { redirect: "manual" });
    assert.equal(res.status, 307);
    assert.equal(res.headers.get("location"), "/login");
  }
  await alice(panel("snapshot"), {}, 401);
  await admin(signup, account("owner"), 403);
  await admin(signup, account("owner"), 200, { "x-setup-code": code });
  const initial = await admin(panel("snapshot"));
  assert.equal(initial.signup, false);
  assert.ok(
    initial.printers.some((p) => p.name === printer && p.state === 5),
    "Use a paused PrintHub_Test queue",
  );
  await alice(signup, account("alice"), 403);
  await admin(panel("registration"), { enabled: true });
  await alice(signup, account("alice"));
  await bob(signup, account("bob"));
  await admin(panel("registration"), { enabled: false });
  await client()(signup, account("closed"), 403);
  await client()("/api/auth/sign-in/email", {
    email: account("alice").email,
    password,
  });
  await client()("/api/auth/sign-in/username", { username: "bob", password });
  for (const action of [
    "registration",
    "test",
    "start",
    "stop",
    "remove",
    "options",
    "discover",
    "defaults",
    "add",
  ]) {
    await bob(panel(action), { enabled: true, printer }, 403);
  }
  await admin(panel("registration"), { enabled: true }, 403, {
    origin: "https://other.invalid",
  });
  const sample = await admin(panel("test"), { printer });
  const pdf = await admin(panel("preview"), sample);
  assert.equal(pdf.toString("ascii", 0, 5), "%PDF-");
  const job = await alice(panel("print"), pdf, 200, {
    "content-type": "application/pdf",
    "x-document": encodeURIComponent(
      JSON.stringify({ title: "demo.pdf", printer, copies: 1 }),
    ),
  });
  const all = (await admin(panel("snapshot"))).jobs;
  assert.ok(
    all.some((j) => j.id === job.id && j.author === "alice" && j.state === 3),
  );
  assert.ok(all.some((j) => j.id === sample.id && j.author === "owner"));
  assert.deepEqual((await bob(panel("snapshot"))).jobs, []);
  assert.deepEqual(
    (await alice(panel("snapshot"))).jobs.map((j) => j.id),
    [job.id],
  );
  for (const action of [
    "preview",
    "delete",
    "reprint",
    "cancel",
    "hold",
    "release",
  ]) {
    await bob(panel(action), job, 404);
    await alice(panel(action), sample, 404);
  }
  assert.deepEqual(await admin(panel("preview"), job), pdf);
  assert.deepEqual(await alice(panel("preview"), job), pdf);
  await alice(panel("hold"), job);
  await alice(panel("release"), job);
  const copy = await alice(panel("reprint"), job);
  assert.notEqual(job.cups, copy.cups);
  await alice(panel("delete"), copy);
  await admin(panel("preview"), copy, 404);
  await admin(panel("delete"), job);
  await alice(panel("preview"), job, 404);
  await admin(panel("delete"), sample);
  const remaining = (await admin(panel("snapshot"))).jobs;
  assert.ok(
    remaining.every(
      (j) => ![job.cups, sample.cups, copy.cups].includes(j.cups),
    ),
  );
});
