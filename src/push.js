import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { supabase } from "./supabaseClient";

// Inside the LOCUM Android/iOS app alerts come through Firebase, not Web Push.
export const isNativeApp = () => Capacitor.isNativePlatform();

// Registers this phone with Firebase and saves its token for the alert functions.
const registerNative = () => new Promise((resolve, reject) => {
  PushNotifications.removeAllListeners().then(async () => {
    await PushNotifications.addListener("registration", async ({ value }) => {
      const { error } = await supabase.rpc("save_push_subscription", {
        p_subscription: { fcm_token: value, platform: Capacitor.getPlatform() },
      });
      if (error) reject(error); else resolve("on");
    });
    await PushNotifications.addListener("registrationError", (err) => reject(new Error(err.error || "Registration failed")));
    await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
      const url = notification?.data?.url;
      if (url && url.startsWith("/")) window.location.href = url;
    });
    await PushNotifications.register();
  });
});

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
  if (isNativeApp()) {
    const { receive } = await PushNotifications.checkPermissions();
    if (receive === "denied") return "denied";
    if (receive !== "granted") return "off";
    registerNative().catch((err) => console.error("push register", err)); // keeps the token current
    return "on";
  }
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
  if (isNativeApp()) {
    const { receive } = await PushNotifications.requestPermissions();
    if (receive !== "granted") return receive === "denied" ? "denied" : "off";
    return registerNative();
  }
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
