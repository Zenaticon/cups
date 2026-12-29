import { z } from "zod";

const api = "https://api.github.com/repos/Zenaticon/PrintHub-Connect/releases";
const asset = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  size: z
    .number()
    .int()
    .positive()
    .max(64 * 1024 * 1024),
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  state: z.literal("uploaded"),
});
const release = z.object({
  tag_name: z
    .string()
    .regex(/^v[1-9]\d{0,4}\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/),
  draft: z.literal(false),
  prerelease: z.literal(false),
  assets: z.array(z.unknown()),
});

function options(token: string, binary = false): RequestInit {
  return {
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(binary ? 90000 : 10000),
    headers: {
      "User-Agent": "PrintHub-Server",
      Accept: binary
        ? "application/octet-stream"
        : "application/vnd.github+json",
      Authorization: "Bearer " + token,
    },
  };
}

async function latest(token: string) {
  const response = await fetch(api + "/latest", options(token));
  if (!response.ok) throw new Error("Release unavailable");
  const parsed = release.safeParse(await response.json());
  if (!parsed.success) throw new Error("Unexpected release");
  const version = parsed.data.tag_name.slice(1);
  const name = `PrintHub-Connect-${version}-x64.exe`;
  for (const raw of parsed.data.assets) {
    const file = asset.safeParse(raw);
    if (file.success && file.data.name === name)
      return {
        version,
        id: file.data.id,
        size: file.data.size,
        sha256: file.data.digest.slice(7),
      };
  }
  throw new Error("Installer unavailable");
}

type Update = Awaited<ReturnType<typeof latest>>;
let lookup: { until: number; value: Promise<Update> } | undefined;

export async function connectUpdate(version?: string) {
  const token = process.env.CONNECT_GITHUB_TOKEN?.trim();
  if (!token) return null;
  if (!lookup || lookup.until <= Date.now()) {
    // Share one lookup across devices, including a short backoff on failure.
    const entry = { until: Date.now() + 60000, value: latest(token) };
    lookup = entry;
    entry.value.then(
      () => {
        entry.until = Date.now() + 600000;
      },
      () => {},
    );
  }
  const file = await lookup.value;
  if (version === undefined)
    return { version: file.version, size: file.size, sha256: file.sha256 };
  if (version !== file.version) return null;

  // Never send the repository credential to storage, or a signed URL to Windows.
  let response = await fetch(api + "/assets/" + file.id, options(token, true));
  if (response.status === 302) {
    const target = new URL(response.headers.get("location") || "");
    if (
      target.origin !== "https://release-assets.githubusercontent.com" ||
      target.username ||
      target.password
    )
      throw new Error("Unexpected asset host");
    response = await fetch(target, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(90000),
    });
  }
  if (
    response.status !== 200 ||
    !response.body ||
    Number(response.headers.get("content-length")) !== file.size
  )
    throw new Error("Invalid installer response");
  return new Response(response.body, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/octet-stream",
      "Content-Length": String(file.size),
      "X-Content-Type-Options": "nosniff",
    },
  });
}
