import webpush from "npm:web-push@3.6.7";

// Sends one alert to one device, whichever kind it is:
//  - web push (browsers / home-screen app): subscription has an https endpoint
//  - the LOCUM Android/iOS app: subscription is { fcm_token, platform }, sent
//    through Firebase Cloud Messaging with the FIREBASE_SERVICE_ACCOUNT secret
// Returns "sent", "gone" (device unsubscribed: delete it) or "failed".

export type Alert = { title: string; body: string; url?: string; tag?: string };
export type Device = { endpoint: string; subscription: Record<string, unknown> };

const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY");
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY");
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:locum.blr@gmail.com";
// Android notification channel created by the app (src/native.js): high importance, so alerts pop down.
const DUTY_CHANNEL = "duty_alerts";
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

export const pushConfigured = () => Boolean((VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) || Deno.env.get("FIREBASE_SERVICE_ACCOUNT"));

// ---- Firebase: OAuth access token from the service account (cached ~55 min) ----
type ServiceAccount = { project_id: string; client_email: string; private_key: string };
let cached: { token: string; expires: number } | null = null;

const b64url = (bytes: Uint8Array | string) => {
  const s = typeof bytes === "string" ? bytes : String.fromCharCode(...bytes);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const serviceAccount = (): ServiceAccount | null => {
  const raw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT");
  return raw ? JSON.parse(raw) : null;
};

const firebaseToken = async (sa: ServiceAccount) => {
  if (cached && cached.expires > Date.now()) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey(
    "pkcs8", Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`)));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${b64url(sig)}`,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Firebase auth failed: ${data.error_description || data.error}`);
  cached = { token: data.access_token, expires: Date.now() + 55 * 60 * 1000 };
  return cached.token;
};

const sendFcm = async (token: string, alert: Alert, ttlSeconds: number) => {
  const sa = serviceAccount();
  if (!sa) return "failed";
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await firebaseToken(sa)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: alert.title, body: alert.body },
        data: { url: alert.url || "/", tag: alert.tag || "" },
        android: { priority: "HIGH", ttl: `${ttlSeconds}s`, notification: { tag: alert.tag || undefined, channel_id: DUTY_CHANNEL } },
        apns: { headers: { "apns-priority": "10" } },
      },
    }),
  });
  if (res.ok) return "sent";
  const err = await res.json().catch(() => ({}));
  const code = err?.error?.details?.find((d: { errorCode?: string }) => d.errorCode)?.errorCode;
  if (res.status === 404 || code === "UNREGISTERED" || code === "INVALID_ARGUMENT") return "gone";
  console.error("fcm failed", res.status, err?.error?.message);
  return "failed";
};

export const sendAlert = async (device: Device, alert: Alert, ttlSeconds = 86400): Promise<"sent" | "gone" | "failed"> => {
  const fcmToken = device.subscription?.fcm_token as string | undefined;
  if (fcmToken) return sendFcm(fcmToken, alert, ttlSeconds);
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return "failed";
  try {
    await webpush.sendNotification(device.subscription as unknown as webpush.PushSubscription, JSON.stringify(alert), { TTL: ttlSeconds, urgency: "high" });
    return "sent";
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("web push failed", status, (err as Error).message);
    return "failed";
  }
};

// Sends to many devices; returns how many got it and removes dead ones.
export const sendAlerts = async (
  service: { from: (t: string) => { delete: () => { in: (c: string, v: string[]) => Promise<unknown> } } },
  devices: Device[], alert: Alert, ttlSeconds = 86400,
) => {
  let sent = 0;
  const gone: string[] = [];
  await Promise.all(devices.map(async (d) => {
    const r = await sendAlert(d, alert, ttlSeconds);
    if (r === "sent") sent++;
    else if (r === "gone") gone.push(d.endpoint);
  }));
  if (gone.length) await service.from("web_push_subscriptions").delete().in("endpoint", gone);
  return { sent, removed: gone.length };
};
