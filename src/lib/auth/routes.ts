/** none: not signed in. aal1: password only. aal2: password and 2FA. */
export type Access = "none" | "aal1" | "aal2";

/** Where to send a visitor who may not see `path`. Null means the page may open. */
export function redirectFor(path: string, access: Access): string | null {
  switch (access) {
    case "none":
      return path === "/login" ? null : "/login";
    case "aal1":
      return path === "/verify" || path === "/setup" ? null : "/verify";
    case "aal2":
      return path === "/login" || path === "/verify" ? "/" : null;
  }
}
