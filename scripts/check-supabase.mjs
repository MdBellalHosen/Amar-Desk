// Checks the real Supabase project against the first release tests in PRD section 10:
// nobody can sign up, and without a login no table or file can be read.
// Run: npm run check:supabase

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error(
    ".env.local file-টা নেই, বা তাতে NEXT_PUBLIC_SUPABASE_URL ও NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY বসানো নেই।\n" +
      "cp .env.example .env.local চালিয়ে মান দুটো বসান। কোথায় পাবেন: README, Setup-এর ২ ও ৩।",
  );
  process.exit(1);
}

let failed = false;
function report(ok, text, fix) {
  console.log(`${ok ? "✓" : "✗"} ${text}`);
  if (!ok) {
    failed = true;
    console.log(`  ${fix}`);
  }
}

async function call(path, body) {
  const response = await fetch(url + path, {
    method: body ? "POST" : "GET",
    headers: { apikey: key, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

try {
  // Read the setting first. The sign-up call is made only when it is expected to be refused.
  const settings = await call("/auth/v1/settings");
  const closed = settings.body?.disable_signup === true;
  report(closed, "নতুন user sign-up বন্ধ (setting)", "Supabase → Authentication-এ sign-up বন্ধ করুন।");
  if (closed) {
    const signup = await call("/auth/v1/signup", {
      email: `signup-check-${Date.now()}@example.com`,
      password: crypto.randomUUID(),
    });
    report(signup.status >= 400 && signup.status < 500, "Sign-up API নতুন user বানায় না", "Authentication → Users দেখুন, test user হয়ে থাকলে মুছুন।");
  }

  const tables = [
    "settings",
    "vault_keys",
    "tasks",
    "accounts",
    "categories",
    "transactions",
    "attendance_places",
    "attendance_records",
    "vault_items",
    "documents",
    "notes",
    "activity_log",
    "recurring_entries",
    "bills",
    "budgets",
    "loans",
    "loan_payments",
    "projects",
    "expiries",
    "goals",
    "habits",
    "habit_logs",
    "journal_entries",
    "contacts",
    "bookmarks",
    "courses",
    "study_logs",
    "reminders",
    "push_subscriptions",
    "chat_threads",
    "chat_messages",
    "chat_proposals",
    "ai_usage",
  ];
  for (const table of tables) {
    const { status, body } = await call(`/rest/v1/${table}?select=*&limit=1`);
    const missing = status === 404;
    report(
      status === 401 || status === 403,
      `Login ছাড়া ${table} পড়া যায় না`,
      missing ? "Table নেই। npm run db:push চালান।" : `Server বলেছে ${status}: ${JSON.stringify(body)?.slice(0, 120)}`,
    );
  }

  const files = await call("/storage/v1/object/list/documents", { prefix: "", limit: 1 });
  report(!Array.isArray(files.body) || files.body.length === 0, "Login ছাড়া কোনো file দেখা যায় না", "storage.objects-এর policy দেখুন।");
} catch (error) {
  console.error(`Supabase-এ পৌঁছানো গেল না: ${error.cause?.code ?? error.message}. URL ঠিক কি না আর project paused কি না দেখুন।`);
  process.exit(1);
}
process.exit(failed ? 1 : 0);
