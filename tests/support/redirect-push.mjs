// Loaded into the app's server only by the end-to-end tests. What the app sends to Apple arrives at
// the stand-in instead, so the app itself needs no test switch.
const FAKE = `http://127.0.0.1:${process.env.FAKE_SERVICES_PORT ?? 54398}`;
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const address = typeof input === "string" ? input : (input.url ?? String(input));
  return address.startsWith("https://web.push.apple.com/")
    ? realFetch(address.replace("https://web.push.apple.com", `${FAKE}/push`), init)
    : realFetch(input, init);
};
