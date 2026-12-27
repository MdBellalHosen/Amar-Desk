// Where browsers get their notifications from. The server sends requests to the address a browser
// gives, so an address anywhere else is refused.
const EXACT = ["web.push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com"];
const ENDINGS = [".push.apple.com", ".notify.windows.com", ".push.services.mozilla.com"];

export function isPushService(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, port, username } = new URL(address);
  return (
    protocol === "https:" &&
    port === "" &&
    username === "" &&
    (EXACT.includes(hostname) || ENDINGS.some((ending) => hostname.endsWith(ending)))
  );
}
