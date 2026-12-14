import { PUBLIC_VAPID_PUBLIC_KEY } from "astro:env/client";
import { rpc, supabase } from "./supabase";

export type PushState = "unsupported" | "unavailable" | "blocked" | "off" | "on";

const b64ToBytes = (s: string) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const bytesToB64 = (b: ArrayBuffer | null) =>
  b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "";

const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function registration() {
  return navigator.serviceWorker.register("/sw.js");
}

/** Is this browser able to get alerts, and has the person turned them on here? */
export async function pushState(): Promise<PushState> {
  if (!supported()) return "unsupported";
  if (!PUBLIC_VAPID_PUBLIC_KEY) return "unavailable";
  if (Notification.permission === "denied") return "blocked";
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === "granted" ? "on" : "off";
  } catch {
    return "off";
  }
}

export async function enablePush(): Promise<PushState> {
  if (!supported() || !PUBLIC_VAPID_PUBLIC_KEY) return "unavailable";
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "blocked" : "off";
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(PUBLIC_VAPID_PUBLIC_KEY) });
  await rpc(supabase(), "save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: bytesToB64(sub.getKey("p256dh")),
    p_auth: bytesToB64(sub.getKey("auth")),
    p_ua: navigator.userAgent,
  });
  return "on";
}

export async function disablePush(): Promise<PushState> {
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await rpc(supabase(), "delete_push_subscription", { p_endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe();
    }
  } catch {
    /* ignore */
  }
  return "off";
}
