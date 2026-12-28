export async function call<T>(
  action: string,
  params: Record<string, unknown> = {},
  upload?: File,
): Promise<T> {
  const headers: Record<string, string> = { "x-printhub": "1" };
  if (upload)
    headers["x-document"] = encodeURIComponent(JSON.stringify(params));
  const res = await fetch("/api/panel?action=" + action, {
    method: "POST",
    headers,
    body: upload || JSON.stringify(params),
  });
  if (res.status === 401) {
    window.location.replace("/login");
    throw Error("Sesiune expirată.");
  }
  if (res.ok && (action === "preview" || action === "convert"))
    return (await res.blob()) as T;
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Operația a eșuat.");
  return result;
}
