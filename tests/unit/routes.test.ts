import { describe, expect, it } from "vitest";
import { redirectFor } from "@/lib/auth/routes";
import { contentSecurityPolicy } from "@/lib/csp";
import { toBanglaDigits, toLatinDigits } from "@/lib/digits";

describe("কোন অবস্থায় কোন page খোলে", () => {
  it.each(["/", "/money", "/chat", "/more", "/setup/backup", "/anything"])(
    "2FA ছাড়া %s খোলে না",
    (path) => {
      expect(redirectFor(path, "none")).toBe("/login");
      expect(redirectFor(path, "aal1")).toBe("/verify");
      expect(redirectFor(path, "aal2")).toBeNull();
    },
  );

  it("login page শুধু login ছাড়া খোলে", () => {
    expect(redirectFor("/login", "none")).toBeNull();
    expect(redirectFor("/login", "aal1")).toBe("/verify");
    expect(redirectFor("/login", "aal2")).toBe("/");
    expect(redirectFor("/lock", "aal2")).toBe("/");
  });

  it("password দেওয়ার পর শুধু 2FA বা setup খোলে", () => {
    expect(redirectFor("/verify", "aal1")).toBeNull();
    expect(redirectFor("/setup", "aal1")).toBeNull();
    expect(redirectFor("/setup", "none")).toBe("/login");
  });
});

describe("Content Security Policy", () => {
  it("production-এ বাইরের script, eval বা nonce ছাড়া inline script চলে না", () => {
    const csp = contentSecurityPolicy("abc", {
      dev: false,
      https: true,
      supabaseUrl: "https://abc.supabase.co",
    });
    const scripts = csp.split("; ").find((rule) => rule.startsWith("script-src "))!;
    expect(scripts).toBe("script-src 'self' 'nonce-abc' 'strict-dynamic' 'wasm-unsafe-eval'");
    expect(csp).toContain("connect-src 'self' https://abc.supabase.co/storage/v1/object/;");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp.match(/https?:/g)).toHaveLength(1);
    expect(csp).not.toContain("*");
  });
});

it("বাংলা সংখ্যায় লেখা code-ও চলে", () => {
  expect(toLatinDigits("১২৩ ৪৫৬")).toBe("123 456");
  expect(toBanglaDigits(14)).toBe("১৪");
});

it("Face ID lock বন্ধ থাকলে সব page lock-এ যায়, আর খোলার পর আগের জায়গায় ফেরে", () => {
  expect(redirectFor("/", "locked")).toBe("/lock");
  expect(redirectFor("/tasks", "locked")).toBe("/lock?to=%2Ftasks");
  expect(redirectFor("/lock", "locked")).toBeNull();
  expect(redirectFor("/lock", "none")).toBe("/login");
});
