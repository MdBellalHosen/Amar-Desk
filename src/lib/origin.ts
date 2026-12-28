/** The address the visitor typed. Behind Vercel the request itself shows an inner one. */
export function originOf(headers: Pick<Headers, "get">): string {
  return `${headers.get("x-forwarded-proto") ?? "http"}://${headers.get("x-forwarded-host") ?? headers.get("host")}`;
}
