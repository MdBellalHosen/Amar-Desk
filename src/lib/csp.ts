/** PRD 6.2: only our own files run. No third-party script on any page, the vault included. */
export function contentSecurityPolicy(nonce: string, options: { dev: boolean; https: boolean }) {
  const { dev, https } = options;
  return [
    "default-src 'self'",
    // wasm-unsafe-eval lets Argon2id (WebAssembly) run. It does not allow eval.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
