// Run after npm run build. A fresh standalone copy, test identities and a
// recording Python bridge keep the live PrintHub DB, CUPS and SMTP out of reach.
import { spawn } from "node:child_process";
import {
  mkdtempSync,
  cpSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { test } from "node:test";
import { once } from "node:events";
import assert from "node:assert/strict";
import { hashPassword } from "better-auth/crypto";
import { PDFDocument } from "pdf-lib";

const port = 18500 + Math.floor(Math.random() * 2000);
const url = "http://127.0.0.1:" + port;
const base = url + "/api/connect/v1/";
const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
function client() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const jwk = publicKey.export({ format: "jwk" });
  return async (path, token, body, headers = {}, want = 200) => {
    const method = body ? "POST" : "GET";
    const message =
      encode({ jwk, typ: "dpop+jwt", alg: "ES256" }) +
      "." +
      encode({
        htu: (base + path).split("?")[0],
        htm: method,
        iat: Math.floor(Date.now() / 1000),
        jti: randomUUID(),
        ath: token
          ? createHash("sha256").update(token).digest("base64url")
          : undefined,
      });
    const proof =
      message +
      "." +
      sign("sha256", Buffer.from(message), {
        key: privateKey,
        dsaEncoding: "ieee-p1363",
      }).toString("base64url");
    const res = await fetch(base + path, {
      method,
      headers: {
        DPoP: proof,
        ...(token ? { authorization: "DPoP " + token } : {}),
        ...headers,
      },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    if (path === "me" && res.ok) {
      const replay = await fetch(base + path, {
        headers: { DPoP: proof, authorization: "DPoP " + token },
      });
      assert.equal(replay.status, 401);
    }
    const data = await res.json();
    assert.equal(res.status, want, path + " " + (data.error || ""));
    return data;
  };
}
test("Connect pairing, isolation, replay, rotation, PDF and uncertain delivery", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "printhub-test-"));
  cpSync(".next/standalone", dir, { recursive: true });
  cpSync(".next/static", join(dir, ".next/static"), { recursive: true });
  writeFileSync(
    join(dir, "bridge.py"),
    `import json,sys,pathlib,time
req=json.loads(sys.stdin.buffer.readline())
file=pathlib.Path("record.json")
jobs=json.loads(file.read_text()) if file.exists() else []
p=dict(name='Canon',uuid='urn:uuid:abc',media=['A4'],colors=['color'],sides=['one-sided'],maxCopies=99,accepting=True,status='Disponibilă',commands=[],state=3,info='',model='',connection='USB')
if req['action']=='snapshot':print(json.dumps(dict(jobs=jobs,printers=[p],primary='Canon')))
elif req['action']=='connect-printers':print(json.dumps([p]))
elif req['action']=='print':
 assert req['expectedUuid']==p['uuid'] and sys.stdin.buffer.read().startswith(b'%PDF')
 jobs.append(dict(ink=None,impressions=None,cups=len(jobs)+1,title=req['title'],state=5,printer='Canon',uuid='urn:uuid:job',author='admin',created=int(time.time())))
 file.write_text(json.dumps(jobs))
 # Simulate lost response AFTER CUPS accepted this document.
 sys.exit(1)
elif req['action']=='cancel':
 jobs[0]['state']=7
 file.write_text(json.dumps(jobs))
 print('{}')
else:sys.exit(2)
`,
  );
  const child = spawn(process.execPath, ["server.js"], {
    cwd: dir,
    env: {
      PATH: process.env.PATH,
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      BETTER_AUTH_URL: url,
      PRINTHUB_DATA: join(dir, "data"),
    },
    stdio: ["ignore", "ignore", "inherit"],
  });
  t.after(async () => {
    if (child.exitCode == null) {
      const end = once(child, "exit");
      child.kill();
      await end;
    }
    rmSync(dir, { recursive: true, force: true });
  });
  for (let n = 0; n < 100; n++) {
    if (child.exitCode != null) throw Error("Standalone startup failed.");
    if (
      await fetch(url + "/connect", { redirect: "manual" })
        .then((r) => r.status === 307)
        .catch(() => false)
    )
      break;
    await wait(100);
  }
  const db = new DatabaseSync(join(dir, "data/printhub.db"));
  db.function("invited", () => 1);
  t.after(() => db.close());
  async function login(name) {
    const password = randomUUID();
    const stamp = Date.now();
    db.prepare(
      "INSERT INTO user(id,name,email,username,emailVerified,createdAt,updatedAt) VALUES(?,?,?,?,1,?,?)",
    ).run(name, name, name + "@example.org", name, stamp, stamp);
    db.prepare(
      "INSERT INTO account(id,userId,providerId,accountId,password,createdAt,updatedAt) VALUES(?,?,'credential',?,?,?,?)",
    ).run(randomUUID(), name, name, await hashPassword(password), stamp, stamp);
    const response = await fetch(url + "/api/auth/sign-in/email", {
      method: "POST",
      headers: { origin: url, "content-type": "application/json" },
      body: JSON.stringify({ email: name + "@example.org", password }),
    });
    assert.equal(response.status, 200);
    const cookie = response.headers
      .getSetCookie()
      .map((s) => s.split(";")[0])
      .join("; ");
    return async (action, body = {}, expected = 200) => {
      const result = await fetch(url + "/api/panel?action=" + action, {
        method: "POST",
        headers: { cookie, origin: url, "x-printhub": "1" },
        body: JSON.stringify(body),
      });
      assert.equal(result.status, expected, action);
      return result.json();
    };
  }
  const admin = await login("owner"),
    user = await login("second");
  const pc = client(),
    other = client();
  await pc("pair", null, {}, {}, 403);
  await user("connectSetting", { enabled: true }, 403);
  await admin("connectSetting", { enabled: true });
  async function pair(api, panel) {
    const code = await api("pair", null, { name: "TEST-PC", version: "0.1" });
    assert.equal(
      (await panel("reviewDevice", { code: code.userCode })).name,
      "TEST-PC",
    );
    await panel("approveDevice", { code: code.userCode, allow: true });
    await panel("approveDevice", { code: code.userCode, allow: true }, 404);
    db.exec("UPDATE connect_codes SET poll=0");
    const info = await api("token", null, { deviceCode: code.deviceCode });
    await api("token", null, { deviceCode: code.deviceCode }, {}, 403);
    return info;
  }
  const a = await pair(pc, admin),
    b = await pair(other, user);
  const secondPc = client();
  const companion = await pair(secondPc, admin);
  const token = a.accessToken;
  await pc("updates", null, undefined, {}, 401);
  await other("updates/1.0.0", token, undefined, {}, 401);
  assert.deepEqual(await pc("updates", token), { version: null });
  await pc("updates/1.0.0", token, undefined, {}, 404);
  const profile = await pc("me", token);
  assert.equal(profile.owner, "owner");
  assert.equal(profile.email, "owner@example.org");
  await other("me", token, undefined, {}, 401);
  await user("revokeDevice", { id: a.deviceId }, 404);
  db.exec("INSERT INTO preferences(uid,allowed) VALUES('second','[]')");
  assert.equal((await other("printers", b.accessToken)).length, 0);
  const [p] = await pc("printers", token);
  const doc = await PDFDocument.create();
  doc.addPage();
  const pdf = Buffer.from(await doc.save());
  const id = randomUUID(),
    meta = {
      clientJobId: id,
      printerId: p.printerId,
      title: "șță",
      options: {
        media: "A4",
        copies: 1,
        colorMode: "color",
        sides: "one-sided",
      },
    };
  const headers = {
    "Content-Type": "application/pdf",
    "Idempotency-Key": id,
    "X-Document": encode(meta),
  };
  await other("jobs", b.accessToken, pdf, headers, 403);
  await admin("uploads", { formats: ["pdf"], maxMB: 1 });
  await pc("jobs", token, Buffer.alloc(1024 * 1024 + 1), headers, 413);
  await admin("uploads", { formats: [], maxMB: 20 });
  await pc("jobs", token, pdf, headers, 415);
  await admin("uploads", { formats: ["pdf"], maxMB: 20 });
  await pc(
    "jobs",
    token,
    pdf,
    {
      ...headers,
      "X-Document": encode({
        ...meta,
        options: { ...meta.options, media: "A5" },
      }),
    },
    422,
  );
  await pc("jobs", token, Buffer.from("not pdf"), headers, 415);
  const [first, second] = await Promise.all([
    pc("jobs", token, pdf, headers, 202),
    pc("jobs", token, pdf, headers, 202),
  ]);
  assert.equal(first.jobId, second.jobId);
  await pc(
    "jobs",
    token,
    pdf,
    { ...headers, "X-Document": encode({ ...meta, title: "alt" }) },
    409,
  );
  await other("jobs/" + first.jobId, b.accessToken, undefined, {}, 404);
  await secondPc(
    "jobs/" + first.jobId,
    companion.accessToken,
    undefined,
    {},
    404,
  );
  const saved = await pc("token", null, { refreshToken: a.refreshToken });
  await pc("token", null, { refreshToken: a.refreshToken }, {}, 403);
  await pc("me", token, undefined, {}, 401);
  const access = saved.accessToken;
  await admin("wipe", { confirm: true }, 409);
  let job;
  for (let i = 0; i < 42; i++) {
    job = await pc("jobs/" + first.jobId, access);
    if (job.status === "PROCESSING") break;
    await wait(1000);
  }
  assert.equal(job.status, "PROCESSING");
  assert.equal(job.title, meta.title);
  assert.equal(job.pages, 1);
  assert.equal(job.bytes, pdf.length);
  assert.equal(JSON.parse(readFileSync(join(dir, "record.json"))).length, 1);
  await admin("delete", { id: first.jobId }, 409);
  await pc("jobs/" + first.jobId + "/cancel", access, {}, {}, 202);
  assert.equal((await pc("jobs/" + first.jobId, access)).status, "CANCELED");
  await admin("revokeDevice", { id: a.deviceId });
  await pc("me", access, undefined, {}, 401);
  await pc("token", null, { refreshToken: saved.refreshToken }, {}, 403);
  assert.equal((await other("me", b.accessToken)).owner, "second");
  assert.equal((await secondPc("me", companion.accessToken)).owner, "owner");
  await admin("connectSetting", { enabled: false });
  await secondPc("me", companion.accessToken, undefined, {}, 403);
});
