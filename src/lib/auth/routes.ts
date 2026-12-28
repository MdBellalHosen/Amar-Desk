/** none: not signed in. aal1: password only. aal2: password and 2FA. locked: aal2, but this device's Face ID lock is closed. */
export type Access = "none" | "aal1" | "aal2" | "locked";

/** lock-watcher.tsx writes it when the app goes to the background. The next page then asks for a face. */
export const LEFT_COOKIE = "app-left";

/** Where to send a visitor who may not see `path`. Null means the page may open. */
export function redirectFor(path: string, access: Access): string | null {
  switch (access) {
    case "none":
      return path === "/login" ? null : "/login";
    case "aal1":
      return path === "/verify" || path === "/setup" ? null : "/verify";
    case "locked":
      return path === "/lock" ? null : path === "/" ? "/lock" : `/lock?to=${encodeURIComponent(path)}`;
    case "aal2":
      return path === "/login" || path === "/verify" || path === "/lock" ? "/" : null;
  }
}
