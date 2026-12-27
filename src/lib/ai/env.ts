import "server-only";

/** Null until GROQ_API_KEY is there. Any service with the same API works: the address and the model are only settings. */
export function aiEnv() {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const limit = Number(process.env.AI_DAILY_REQUEST_LIMIT || 100);
  return {
    key,
    url: (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, ""),
    model: process.env.AI_MODEL || "openai/gpt-oss-120b",
    dailyLimit: Number.isInteger(limit) && limit >= 0 ? limit : 100,
  };
}
