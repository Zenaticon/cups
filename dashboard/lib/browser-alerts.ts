import type { Snapshot } from "./model";
import { call } from "./panel-client";

const localKey = (uid: string) => "printhub-local:" + uid;

export function localAlerts(uid: string) {
  try {
    return localStorage.getItem(localKey(uid)) === "1";
  } catch {
    return false;
  }
}

async function register(publicKey: string) {
  if (!("serviceWorker" in navigator && "PushManager" in window)) throw Error();
  await navigator.serviceWorker.register("/notifications.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(
    atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")),
    (c) => c.charCodeAt(0),
  );
  const current = await pushManager.getSubscription();
  if (current) {
    const currentKey = current.options.applicationServerKey;
    if (
      currentKey &&
      currentKey.byteLength === key.length &&
      new Uint8Array(currentKey).every((n, i) => n === key[i])
    )
      return current;
    await current.unsubscribe();
  }
  return pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
}

export type AlertRules = Pick<
  Snapshot["prefs"],
  "browser" | "emailAlert" | "browserEvents" | "emailEvents"
>;

export async function saveAlertRules(
  uid: string,
  rules: AlertRules,
  publicKey: string,
  registerBrowser: boolean,
) {
  const enabled = rules.browser;
  let subscription: PushSubscription | undefined;
  const wasLocal = localAlerts(uid);
  if (enabled && registerBrowser) {
    if (!window.isSecureContext)
      throw Error("Notificările necesită o conexiune HTTPS.");
    if (!("Notification" in window))
      throw Error(
        "Browserul nu permite notificări. Pe iPhone, adaugă PrintHub pe ecranul principal și deschide-l de acolo.",
      );
    if ((await Notification.requestPermission()) !== "granted")
      throw Error(
        "Permite notificările pentru acest site în setările browserului.",
      );
    try {
      subscription = await register(publicKey);
    } catch {
      if (Notification.permission !== "granted")
        throw Error("Permite notificările pentru acest site.");
      if (!("serviceWorker" in navigator))
        throw Error("Browserul nu permite notificările push.");
      try {
        localStorage.setItem(localKey(uid), "1");
      } catch {
        throw Error(
          "Serviciul push nu răspunde, iar stocarea locală este blocată.",
        );
      }
    }
  }
  const localOnly = enabled && (registerBrowser ? !subscription : wasLocal);
  try {
    await call("alertRules", {
      ...rules,
      subscription,
      localOnly,
    });
  } catch (error) {
    if (localOnly && !wasLocal) localStorage.removeItem(localKey(uid));
    throw error;
  }
  if (!localOnly) {
    try {
      localStorage.removeItem(localKey(uid));
    } catch {}
  }
  return localOnly;
}

export function localPrinter(uid: string, data: Snapshot) {
  if (!data.prefs.browser || data.offline || !localAlerts(uid)) return;
  const p = data.printers.find((p) => p.name === data.primary);
  if (p)
    return {
      name: p.name,
      state: p.status + (p.accepting ? "" : " · coadă închisă"),
    };
}
export async function notifyLocal({
  name,
  state,
}: {
  name: string;
  state: string;
}) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    return;
  const options = {
    body: name + " · " + state,
    tag: "printer-" + name,
    icon: "/icon.svg",
  };
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration?.active)
      return await registration.showNotification("PrintHub", options);
  } catch {}
  new Notification("PrintHub", options);
}
