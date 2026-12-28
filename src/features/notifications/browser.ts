import { getPushKey, removeDevice, saveDevice } from "./actions";

// The browser's half of notifications. iPhone gives these only to an app opened from the Home Screen.

const SAVED = "push-endpoint";

export const canNotify = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!canNotify()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

function remember(endpoint: string | null) {
  try {
    if (endpoint) localStorage.setItem(SAVED, endpoint);
    else localStorage.removeItem(SAVED);
  } catch {
    // Private mode. The address is then saved again next time, which does no harm.
  }
}

const toBytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));

/** Has to run inside a tap: iPhone refuses to ask for permission at any other moment. */
export async function turnOn(): Promise<{ error?: string }> {
  if ((await Notification.requestPermission()) !== "granted") {
    return { error: "অনুমতি দেওয়া হয়নি। iPhone Settings → Notifications → Amar Desk থেকে চালু করতে পারেন।" };
  }
  if (!(await navigator.serviceWorker.getRegistration())) {
    return { error: "Notification শুধু deploy করা app-এ কাজ করে, npm run dev-এ নয়।" }; // see client-setup.tsx
  }
  const made = await getPushKey();
  if ("error" in made) return made;
  const { pushManager } = await navigator.serviceWorker.ready;
  await (await pushManager.getSubscription())?.unsubscribe(); // it may belong to an older key
  const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(made.key) });
  const result = await saveDevice(subscription.toJSON());
  if (result.error) await subscription.unsubscribe();
  else remember(subscription.endpoint);
  return result;
}

export async function turnOff(): Promise<{ error?: string }> {
  const subscription = await currentSubscription();
  if (!subscription) return {};
  const result = await removeDevice({ endpoint: subscription.endpoint });
  if (!result.error) {
    await subscription.unsubscribe();
    remember(null);
  }
  return result;
}

/** A phone can get a new address by itself. Without this, reminders would quietly stop. */
export async function keepAddress() {
  const subscription = await currentSubscription();
  if (!subscription || Notification.permission !== "granted") return;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(SAVED);
  } catch {
    return;
  }
  if (saved === null || saved === subscription.endpoint) return; // null: turned off here, or never on
  if (!(await saveDevice(subscription.toJSON())).error) {
    await removeDevice({ endpoint: saved });
    remember(subscription.endpoint);
  }
}
