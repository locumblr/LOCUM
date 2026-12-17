import { supabase } from "./supabaseClient";

// LOCUM's public VAPID key. The matching private key lives only in the
// VAPID_PRIVATE_KEY Supabase secret used by the send-push function.
const VAPID_PUBLIC_KEY = "BC85GTEPlOjBc8olyBxpCjLwCmIkPW7WkOZJoJ_R9zdl1dbPA1KEaZqKZmkoqJDzwfF2u5ABuAL73mVLSphksCk";

const toUint8 = (base64url) => {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isInstalled = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

// "unsupported" | "install-first" (iPhone browser tab) | "denied" | "on" | "off"
export const getPushState = async () => {
  if (isIOS() && !isInstalled()) return "install-first";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return "off";
  // Keep the server's copy current (it may have been removed after a failed send).
  supabase.rpc("save_push_subscription", { p_subscription: sub.toJSON() });
  return "on";
};

// Must be called from a tap: iOS only shows the permission prompt then.
export const enablePush = async () => {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with the old key can't receive messages signed with the new one.
  const key = sub?.options?.applicationServerKey;
  if (sub && key && new Uint8Array(key).toString() !== toUint8(VAPID_PUBLIC_KEY).toString()) {
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toUint8(VAPID_PUBLIC_KEY) });
  }
  const { error } = await supabase.rpc("save_push_subscription", { p_subscription: sub.toJSON() });
  if (error) throw error;
  return "on";
};

// Called after a hospital or department posts a duty. Fire-and-forget: the
// server works out who matches and sends each duty at most once.
export const notifyNewDuty = (dutyId) => {
  if (!dutyId) return;
  supabase.functions.invoke("send-push", { body: { duty_id: dutyId } })
    .catch((err) => console.error("send-push failed", err));
};
