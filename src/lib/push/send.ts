import "server-only";
import { generateRequestDetails } from "web-push";
import { isPushService } from "./hosts";

export type Device = { endpoint: string; p256dh: string; auth: string };
/** `tag`: a newer message with the same tag replaces the older one on the screen. */
export type PushMessage = { title: string; body: string; url: string; tag: string };
/** gone: the device took its permission back or removed the app. */
export type Outcome = "sent" | "gone" | "failed";

/** This app's own VAPID pair (public.push_setup), and its address: Apple wants to know who is sending. */
export type PushKeys = { public_key: string; private_key: string; site_url: string };

const HOURS_12 = 12 * 3600;

/** The message is encrypted for that one device: Apple or Google only carry it. */
export async function sendPush(keys: PushKeys, device: Device, message: PushMessage): Promise<Outcome> {
  if (!isPushService(device.endpoint)) return "failed";
  try {
    const { endpoint, method, headers, body } = generateRequestDetails(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        vapidDetails: {
          subject: keys.site_url.startsWith("https://") ? keys.site_url : "https://example.com", // on one's own computer
          publicKey: keys.public_key,
          privateKey: keys.private_key,
        },
        TTL: HOURS_12,
        urgency: "high",
      },
    );
    delete headers["Content-Length"]; // fetch counts for itself
    const response = await fetch(endpoint, {
      method,
      headers: Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, String(value)])),
      body: new Uint8Array(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return "sent";
    return response.status === 404 || response.status === 410 ? "gone" : "failed";
  } catch {
    return "failed";
  }
}
