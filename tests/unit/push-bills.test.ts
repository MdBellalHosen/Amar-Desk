import { createECDH, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { dailyText, isCron, reminderText } from "@/app/api/cron/shared";
import { dueText } from "@/features/bills/types";
import { budgetText, budgetTone } from "@/features/budget/types";
import { expiryText } from "@/features/expiry/types";
import { withoutLinks, parseMarkdown } from "@/lib/markdown";
import { isPushService } from "@/lib/push/hosts";
import { sendPush } from "@/lib/push/send";

const ece = createRequire(createRequire(import.meta.url).resolve("web-push"))("http_ece") as {
  decrypt(body: Buffer, options: { version: string; privateKey: ReturnType<typeof createECDH>; authSecret: string }): Buffer;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Notification", () => {
  const phone = createECDH("prime256v1");
  const device = {
    endpoint: "https://web.push.apple.com/abc",
    p256dh: phone.generateKeys("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
  const message = { title: "Bill: Internet", body: "কাল শেষ দিন।", url: "/bills", tag: "x" };
  const setKeys = () => {
    const { publicKey, privateKey } = generateVAPIDKeys();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:owner@example.com");
  };
  const service = (status: number) => vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status })));

  it("পথে কেউ পড়তে পারে না, শুধু ওই ফোন পারে", async () => {
    setKeys();
    service(201);
    expect(await sendPush(device, message)).toBe("sent");
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe(device.endpoint);
    const body = Buffer.from(init.body as Uint8Array);
    expect(body.includes("Internet")).toBe(false);
    const opened = ece.decrypt(body, { version: "aes128gcm", privateKey: phone, authSecret: device.auth });
    expect(JSON.parse(opened.toString())).toEqual(message);
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toMatch(/^vapid t=.+, k=.+/);
    expect(headers.get("content-encoding")).toBe("aes128gcm");
  });

  it("হারানো ফোন আর সাময়িক সমস্যা আলাদা করে", async () => {
    setKeys();
    for (const [status, outcome] of [[410, "gone"], [404, "gone"], [500, "failed"], [429, "failed"]] as const) {
      service(status);
      expect(await sendPush(device, message)).toBe(outcome);
    }
  });

  it("Key না থাকলে বা অচেনা ঠিকানায় কিছুই পাঠায় না", async () => {
    service(201);
    expect(await sendPush(device, message)).toBe("failed");
    setKeys();
    expect(await sendPush({ ...device, endpoint: "https://evil.example/x" }, message)).toBe("failed");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("শুধু browser কোম্পানির push server", () => {
    for (const good of ["https://web.push.apple.com/a", "https://fcm.googleapis.com/fcm/send/a", "https://updates.push.services.mozilla.com/a", "https://db5p.notify.windows.com/w/?t=a"]) {
      expect(isPushService(good), good).toBe(true);
    }
    for (const bad of ["http://web.push.apple.com/a", "https://web.push.apple.com.evil.io/a", "https://169.254.169.254/", "https://web.push.apple.com:8443/a", "https://a@web.push.apple.com/", "https://notify.windows.com/", "x"]) {
      expect(isPushService(bad), bad).toBe(false);
    }
  });

  it("Cron route ঠিক secret ছাড়া, আর secret বসানো না থাকলে, বন্ধ", () => {
    const call = (authorization?: string) => isCron(new Request("https://x/", { headers: authorization ? { authorization } : {} }));
    vi.stubEnv("CRON_SECRET", "");
    expect(call("Bearer ")).toBe(false);
    vi.stubEnv("CRON_SECRET", "short");
    expect(call("Bearer short")).toBe(false);
    vi.stubEnv("CRON_SECRET", "a-long-enough-secret");
    expect([call(), call("Bearer nope"), call("a-long-enough-secret"), call("Bearer a-long-enough-secret")]).toEqual([false, false, false, true]);
  });

  it("সকালের কথা ছোট, যা নেই তা বলে না", () => {
    expect(dailyText({ tasks_today: 3, tasks_late: 0, bills_today: 1, bills_late: 0 })).toBe("৩টা কাজ আজ, ১টা bill-এর আজ শেষ দিন।");
  });
});

it("Reminder-এর কথা: locked document-এর নাম থাকে না", () => {
  const say = (source_type: Parameters<typeof reminderText>[0]["source_type"], title: string | null, due_on: string) => {
    const { title: head, body, url } = reminderText({ source_type, title, due_on }, "2026-12-28");
    return `${head} | ${body} | ${url}`;
  };
  expect(say("task", "Call", "2026-12-28")).toBe("Call | এখন সময় হয়েছে। | /tasks");
  expect(say("bill", "Internet", "2026-12-29")).toBe("Bill: Internet | কাল শেষ দিন। | /bills");
  expect(say("loan", "Rahim", "2026-12-28")).toBe("দেনা-পাওনা: Rahim | আজ শেষ দিন। | /loans");
  expect(say("expiry", "ollyex.com", "2027-01-27")).toBe("মেয়াদ: ollyex.com | ৩০ দিন বাকি। | /expiry");
  expect(say("birthday", "Rahim", "2026-12-28")).toBe("জন্মদিন: Rahim | আজ শুভেচ্ছা জানাতে ভুলবেন না। | /contacts");
  expect(say("birthday", "Rahim", "2026-12-27")).toBe("জন্মদিন: Rahim | গতকাল ছিল। | /contacts");
  expect(say("document", null, "2027-01-04")).toBe("মেয়াদ: একটা locked document | ৭ দিন বাকি। | /expiry");
});

it("Budget ৮০% আর ১০০%-এ আলাদা কথা বলে", () => {
  const budget = (spent_minor: number) => ({ spent_minor, limit_minor: 100_000 });
  expect(budgetTone(budget(79_999))).toBe("ok"); // 79.999% is not 80%
  expect(budgetTone(budget(80_000))).toBe("near");
  expect(budgetTone(budget(99_999))).toBe("near");
  expect(budgetTone(budget(100_000))).toBe("over");
  expect(budgetText(budget(80_000))).toBe("৮০% শেষ, বাকি ৳200");
  expect(budgetText(budget(100_000))).toBe("পুরোটা শেষ");
  expect(budgetText(budget(112_550))).toBe("৳125.50 বেশি খরচ হয়ে গেছে");
});

it("মেয়াদ কথায়", () => {
  const today = "2026-12-28";
  expect(expiryText("2026-12-28", today)).toBe("আজ শেষ দিন");
  expect(expiryText("2026-12-29", today)).toBe("কাল শেষ দিন");
  expect(expiryText("2027-01-04", today)).toBe("৭ দিন বাকি");
  expect(expiryText("2026-12-20", today)).toBe("শেষ হয়ে গেছে ২০ ডিসেম্বর");
  expect(expiryText("2028-02-10", today)).toMatch(/^১০ .*২০২৮$/); // far away: the date itself
});

it("Bill-এর তারিখ কথায়", () => {
  const today = "2026-12-28";
  expect(["2026-12-28", "2026-12-29", "2027-01-02", "2026-12-25"].map((due) => dueText(due, today))).toEqual([
    "আজ শেষ দিন",
    "কাল শেষ দিন",
    "৫ দিন বাকি",
    "৩ দিন পার হয়েছে",
  ]);
});

it("AI-এর লেখায় link চাপা যায় না, আর আসল ঠিকানা চোখে পড়ে", () => {
  const blocks = parseMarkdown("[এখানে চাপুন](https://evil.example/?q=balance)\n\n- https://x.example/a").map(withoutLinks);
  expect(JSON.stringify(blocks)).not.toContain('"type":"link"');
  expect(JSON.stringify(blocks)).toContain("এখানে চাপুন (https://evil.example/?q=balance)");
});
