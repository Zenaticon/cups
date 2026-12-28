// Run only on a fresh, isolated instance with a paused PrintHub_Test queue.
import { execFileSync } from "node:child_process";
import { PDFDocument } from "pdf-lib";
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

function mailbox() {
  const raw = execFileSync(
    "docker",
    [
      "exec",
      process.env.PRINTHUB_TEST_CONTAINER || "ph-v3",
      "cat",
      "/tmp/mail.jsonl",
    ],
    { encoding: "utf8" },
  );
  return raw
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}
function link(name) {
  const message = mailbox().findLast(
    ([email, body, , subject]) =>
      email === name + "@example.com" &&
      body.includes(origin) &&
      !subject.includes("Starea imprimantei"),
  );
  assert.ok(message, "Missing verification message");
  const [, body, html, subject] = message;
  assert.ok(subject.startsWith("PrintHub · "));
  assert.match(html, /<html[^>]+lang="ro"/);
  assert.ok(
    html.includes(
      'href="' + body.match(/http:\S+/)[0].replaceAll("&", "&amp;") + '"',
    ),
    "HTML action matches the plain-text link",
  );
  const deadline =
    name === "carmen" || name === "new" ? "24 de ore" : "într-o oră";
  assert.ok(body.includes(deadline) && html.includes(deadline));
  const url = new URL(body.match(/http:\S+/)[0]);
  assert.equal(url.origin, origin);
  return url;
}
async function verify(c, name) {
  const res = await fetch(link(name), { redirect: "manual" });
  assert.ok([200, 302, 307].includes(res.status));
  await c("/api/auth/sign-in/username", { username: name, password });
}
test("First session, registration gate, ownership and PDF lifecycle", async () => {
  assert.ok(
    code,
    "Set PRINTHUB_TEST_SETUP_CODE for an isolated test installation",
  );
  const admin = client(),
    alice = client(),
    bob = client();
  for (const path of [
    "/",
    "/cont",
    "/imprimante",
    "/lucrari",
    "/utilizatori",
    "/other",
  ]) {
    const res = await fetch(origin + path, { redirect: "manual" });
    assert.equal(res.status, 307);
    assert.equal(res.headers.get("location"), "/login");
  }
  for (const path of ["/termeni", "/privacy", "/cookies"]) {
    const res = await fetch(origin + path, { redirect: "manual" });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Preferințe cookie/);
  }
  await alice(panel("snapshot"), {}, 401);
  await admin(signup, account("owner"), 403);
  await admin(signup, account("owner"), 200, { "x-setup-code": code });
  await admin(
    "/api/auth/sign-in/username",
    { username: "owner", password },
    403,
  );
  await verify(admin, "owner");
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
  await verify(alice, "alice");
  await verify(bob, "bob");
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
    "maintenance",
    "adminEdit",
    "invite",
    "defaults",
    "add",
  ]) {
    await bob(panel(action), { enabled: true, printer }, 403);
  }
  await admin(panel("registration"), { enabled: true }, 403, {
    origin: "https://other.invalid",
  });
  const owner = initial.members[0];
  assert.equal(owner.admin, true);
  await admin(panel("deleteAccount"), { id: owner.id, password }, 403);
  await admin(panel("defaultPrinter"), { printer });
  assert.equal((await admin(panel("snapshot"))).primary, printer);
  await admin(panel("invite"), {
    username: "carmen",
    email: "carmen@example.com",
    allowed: [printer],
  });
  const carmen = client();
  const token = link("carmen").searchParams.get("confirm");
  await carmen("/api/confirm", { token, password });
  await carmen("/api/confirm", { token, password }, 400);
  await carmen("/api/auth/sign-in/username", { username: "carmen", password });
  const limited = await carmen(panel("snapshot"));
  assert.deepEqual(
    limited.printers.map((p) => p.name),
    [printer],
  );
  assert.equal(limited.members.length, 0);
  await carmen(panel("defaultPrinter"), { printer: "Canon_G2010_series" }, 403);
  await carmen(panel("preferences"), { channel: "email", enabled: true });
  // With the UI closed, the monitor must still deliver a single notification per change.
  const deliveries = () =>
    mailbox().filter(
      ([recipient, body]) =>
        recipient === "carmen@example.com" && body.includes(printer + " · "),
    ).length;
  const before = deliveries();
  try {
    await admin(panel("reject"), { printer });
    for (let i = 0; i < 24 && deliveries() === before; i++)
      await new Promise((r) => setTimeout(r, 1000));
    assert.equal(deliveries(), before + 1);
    const [, text, html] = mailbox().findLast(
      ([recipient, , , subject]) =>
        recipient === "carmen@example.com" &&
        subject === "PrintHub · Starea imprimantei",
    );
    assert.ok(
      text.includes(origin + "/imprimante") &&
        html.includes('href="' + origin + '/imprimante"'),
    );
    assert.ok(html.includes(printer));
    await admin(panel("snapshot"));
    assert.equal(deliveries(), before + 1);
  } finally {
    await admin(panel("accept"), { printer });
  }
  await carmen(
    panel("preferences"),
    {
      channel: "browser",
      enabled: true,
      subscription: {
        endpoint: "http://localhost",
        keys: { auth: "", p256dh: "" },
      },
    },
    400,
  );
  await carmen(panel("preferences"), {
    channel: "browser",
    enabled: true,
    localOnly: true,
  });
  assert.equal((await carmen(panel("snapshot"))).prefs.browser, true);
  await carmen(panel("preferences"), { channel: "browser", enabled: false });
  assert.equal((await carmen(panel("snapshot"))).prefs.browser, false);
  await carmen(panel("profile"), {
    username: "carm",
    email: "new@example.com",
    password,
  });
  await carmen("/api/confirm", {
    token: link("new").searchParams.get("confirm"),
  });
  const changed = (await admin(panel("snapshot"))).members.find(
    (u) => u.username === "carm",
  );
  assert.equal(changed.email, "new@example.com");
  assert.equal(changed.emailVerified, true);
  await admin(panel("maintenance"), { printer, command: "unsupported" }, 422);
  const sample = await admin(panel("test"), { printer });
  const pdf = await admin(panel("preview"), sample);
  assert.equal(pdf.toString("ascii", 0, 5), "%PDF-");
  assert.equal(initial.uploads.maxMB, 20);
  assert.ok(initial.uploads.formats.includes("docx"));
  const restricted = { formats: ["png"], maxMB: 1 };
  await alice(panel("uploads"), restricted, 403);
  await admin(panel("uploads"), { ...restricted, maxMB: 0 }, 400);
  await admin(panel("uploads"), { ...restricted, formats: ["exe"] }, 400);
  await admin(panel("uploads"), restricted);
  assert.deepEqual((await alice(panel("snapshot"))).uploads, restricted);
  for (const title of ["demo.pdf", "demo.png"])
    await alice(panel("print"), pdf, 422, {
      "x-document": encodeURIComponent(JSON.stringify({ title, printer })),
    });
  await alice(panel("print"), Buffer.alloc(1024 * 1024 + 1), 413, {
    "x-document": encodeURIComponent(
      JSON.stringify({ title: "large.png", printer }),
    ),
  });
  await admin(panel("uploads"), initial.uploads);
  await alice(panel("alertEvents"), { channel: "email", events: ["paper"] });
  await alice(panel("alertEvents"), {
    channel: "browser",
    events: ["connected", "disconnected"],
  });
  await alice(
    panel("alertEvents"),
    { channel: "browser", events: ["bogus"] },
    400,
  );
  const updated = (await alice(panel("snapshot"))).prefs;
  assert.deepEqual(updated.emailEvents, ["paper"]);
  assert.deepEqual(updated.browserEvents, ["connected", "disconnected"]);
  assert.ok((await bob(panel("snapshot"))).prefs.emailEvents.includes("ready"));
  const job = await alice(panel("print"), pdf, 200, {
    "content-type": "application/pdf",
    "user-agent": "Mozilla/5.0 (Android; Mobile)",
    "x-document": encodeURIComponent(
      JSON.stringify({ title: "demo.pdf", printer, copies: 1 }),
    ),
  });
  const all = (await admin(panel("snapshot"))).jobs;
  assert.ok(
    all.some((j) => j.id === job.id && j.author === "alice" && j.state === 3),
  );
  assert.equal(all.find((j) => j.id === job.id).source, "Mobil");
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
  await alice(panel("cancel"), copy);
  const canceled = (await alice(panel("snapshot"))).jobs.find(
    (j) => j.id === copy.id,
  );
  assert.equal(canceled.state, 7);
  await alice(panel("delete"), copy);
  await admin(panel("preview"), copy, 404);
  // Age just one document in the isolated database. CUPS timestamps remain unchanged.
  const older = await alice(panel("reprint"), job);
  execFileSync("docker", [
    "exec",
    process.env.PRINTHUB_TEST_CONTAINER || "ph-v3",
    "python3",
    "-c",
    "import sys,sqlite3; db=sqlite3.connect('/app/data/printhub.db'); db.execute('UPDATE documents SET created=created-8*86400 WHERE id=?',(sys.argv[1],)); db.commit()",
    older.id,
  ]);
  await alice(panel("prune"), { days: 7 }, 400);
  await alice(panel("prune"), { days: 2, confirm: true }, 400);
  await alice(panel("wipe"), { confirm: true, id: owner.id }, 400);
  await admin(panel("wipe"), { confirm: true, owner: owner.id }, 400);
  for (const days of [30, 60, 90])
    assert.equal(
      (await alice(panel("prune"), { days, confirm: true })).removed,
      0,
    );
  assert.equal(
    (await alice(panel("prune"), { days: 7, confirm: true })).removed,
    1,
  );
  await alice(panel("preview"), older, 404);
  assert.deepEqual(await alice(panel("preview"), job), pdf);
  assert.equal((await admin(panel("wipe"), { confirm: true })).removed, 1);
  await admin(panel("preview"), sample, 404);
  assert.deepEqual(await alice(panel("preview"), job), pdf);
  assert.equal(
    (await alice(panel("prune"), { days: 1, confirm: true })).removed,
    0,
  );
  assert.equal((await alice(panel("wipe"), { confirm: true })).removed, 1);
  assert.equal((await alice(panel("wipe"), { confirm: true })).removed, 0);
  const leftover = (await admin(panel("snapshot"))).jobs;
  assert.ok(
    !leftover.some((j) => [older.cups, sample.cups, job.cups].includes(j.cups)),
  );
  const last = await admin(panel("test"), { printer });
  await admin(panel("delete"), last);
  await alice(panel("preview"), job, 404);

  const multi = await PDFDocument.create();
  for (const w of [100, 120, 180]) multi.addPage([w, 220]);
  const body = Buffer.from(await multi.save());
  const print = (range, status = 200) =>
    carmen(panel("print"), body, status, {
      "x-document": encodeURIComponent(JSON.stringify({ printer, range })),
    });
  await print("4", 400);
  const saved = await print("1,3");
  const [printJob] = (await carmen(panel("snapshot"))).jobs;
  assert.equal(printJob.pages, 2);
  assert.ok(printJob.bytes > 0);
  const preview = await PDFDocument.load(await carmen(panel("preview"), saved));
  assert.deepEqual(
    preview.getPages().map((p) => p.getWidth()),
    [100, 180],
  );
  await admin(panel("adminEdit"), {
    id: changed.id,
    email: changed.email,
    username: changed.username,
    allowed: [],
  });
  assert.deepEqual((await carmen(panel("snapshot"))).printers, []);
  await print("1", 403);
  await carmen(panel("reprint"), saved, 403);
  await bob(panel("deleteAccount"), { id: changed.id, password }, 403);
  await carmen(
    panel("deleteAccount"),
    { id: changed.id, password: "bad" },
    403,
  );
  await carmen(panel("deleteAccount"), { id: changed.id, password });
  await carmen(panel("snapshot"), {}, 401);
  const after = await admin(panel("snapshot"));
  assert.ok(!after.members.some((u) => u.id === changed.id));
  assert.ok(!after.jobs.some((j) => j.cups === saved.cups));
  const bobID = after.members.find((u) => u.username === "bob").id;
  await admin(panel("deleteAccount"), { id: bobID, password });
  await bob(panel("snapshot"), {}, 401);
  const remaining = (await admin(panel("snapshot"))).jobs;
  assert.ok(
    remaining.every(
      (j) => ![job.cups, sample.cups, copy.cups].includes(j.cups),
    ),
  );
});
