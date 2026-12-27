# Amar Desk

একজনের জন্য বানানো personal admin software। Password, document, attendance, balance, task আর AI chat এক জায়গায়। iPhone-এর Home Screen থেকে app-এর মতো চলে, আর Vercel ও Supabase-এর free plan-এ host করা যায়।

> **অবস্থা:** Phase 0 ও Phase 1-এর সব module তৈরি। AI Chat, Budget, Bills আর reminder Phase 2-তে আসবে। পুরো requirement আছে [PRD.md](./PRD.md)-তে।

## কী কী থাকবে

- **টাকা:** Balance, Budget, Loans, Bills, Analytics (line, bar, donut chart)
- **নিরাপদ জায়গা:** Password Vault, Documents, Journal
- **দৈনন্দিন:** Dashboard, Attendance, Tasks, Calendar, Habits, Goals
- **তথ্য:** Notes, Projects, Contacts, Bookmarks, Learning, Expiry Tracker
- **সহায়ক:** AI Chat, Search ও Quick Add, Backup, Settings ও Activity Log

## Tech stack

| অংশ | প্রযুক্তি |
|---|---|
| App | Next.js 16, TypeScript |
| UI | Tailwind CSS, shadcn/ui, Motion, Recharts |
| Database, login, file | Supabase |
| Encryption | Web Crypto (AES-256-GCM), Argon2id |
| AI | Groq API |
| Notification | Web Push, Supabase Cron |
| Hosting | Vercel Hobby |

## যা লাগবে

- Node.js 22 LTS বা নতুন
- GitHub, Vercel, Supabase ও Groq account (চারটিই free)
- iPhone-এ iOS 16.4 বা নতুন। Face ID দিয়ে vault খুলতে iOS 18.4 বা নতুন
- একটি authenticator app

শুরুর আগে GitHub, Vercel, Supabase ও Gmail-এ 2FA চালু করুন। GitHub repo **private** রাখুন।

## Setup

### 1. Project নামানো

```bash
git clone https://github.com/MdBellalHosen/Amar-Desk.git
cd Amar-Desk
npm install
```

AI SDK আর web-push-এর মতো package যে phase-এ দরকার, তখন যোগ হবে।

### 2. Supabase

1. নতুন project খুলুন। বাংলাদেশের কাছের region (যেমন Singapore বা Mumbai) বেছে নিন।
2. Authentication settings-এ নতুন user sign-up **বন্ধ** করুন।
3. Authentication → Users থেকে `your-email@example.com` দিয়ে user যোগ করুন, সঙ্গে একটি লম্বা random temporary password। প্রথম login-এ app নতুন password চাইবে।
4. API Keys থেকে **publishable** ও **secret** key নিন। পুরনো `anon` ও `service_role` key ব্যবহার করবেন না, Supabase এগুলো বন্ধ করে দিচ্ছে।
5. Table, policy আর private file bucket বসান। সব `supabase/migrations/`-এ লেখা আছে (PRD section 6.3):

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
```

   নতুন version নামানোর পর প্রতিবার `npx supabase db push` আবার চালান, তাতে শুধু নতুন table যোগ হয়।

6. SQL Editor-এ একবার চালিয়ে নিজেকে একমাত্র Admin করুন:

```sql
insert into private.app_owner (user_id)
select id from auth.users where email = 'your-email@example.com';
```

বাকি module-এর table পরে আলাদা migration-এ আসবে, একই policy দিয়ে।

### 3. Environment variables

`.env.example` copy করে `.env.local` বানান। **Phase 1 পর্যন্ত শুধু প্রথম দুটো লাগে**, বাকিগুলো পরের phase-এর জন্য:

```bash
cp .env.example .env.local
```

পুরো তালিকা:

```bash
# Browser-এ যেতে পারে
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
NEXT_PUBLIC_VAPID_PUBLIC_KEY=

# শুধু server, কখনো NEXT_PUBLIC_ দেবেন না
SUPABASE_SECRET_KEY=
GROQ_API_KEY=
AI_MODEL=openai/gpt-oss-120b
AI_DAILY_REQUEST_LIMIT=100
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:your-email@example.com
CRON_SECRET=

APP_URL=http://localhost:3000
APP_TIMEZONE=Asia/Dhaka
```

Key বানানো:

```bash
npx web-push generate-vapid-keys   # VAPID key জোড়া
openssl rand -hex 32               # CRON_SECRET
```

Groq console-এর Data Controls-এ **Zero Data Retention** চালু করুন।

`.env.local` কখনো Git-এ দেবেন না। কোনো key ফাঁস হলে সঙ্গে সঙ্গে নতুন key বানিয়ে পুরনোটা বাতিল করুন।

### 4. Local-এ চালানো

```bash
npm run check:supabase   # sign-up বন্ধ কি না, login ছাড়া কিছু পড়া যায় কি না
npm run dev
```

`http://localhost:3000` খুলুন। প্রথম login-এর পর setup wizard ধাপে ধাপে নেবে: 2FA → নতুন password → master password → recovery key → backup authenticator। Recovery key মেলানোর আগে বন্ধ করলে পরেরবার নতুন password-এর ধাপ থেকে শুরু হবে।

> Recovery key কাগজে লিখে নিরাপদ জায়গায় রাখুন। Master password ও recovery key দুটোই হারালে vault কেউ খুলতে পারবে না, Supabase বা Vercel-ও না।

### 5. Vercel-এ deploy

1. Private GitHub repo-তে push করুন, Vercel-এ import করুন।
2. `.env.local`-এর সব variable Vercel-এর Environment Variables-এ দিন। `APP_URL`-এ আসল Vercel URL বসান। পরে `NEXT_PUBLIC_` variable বদলালে আবার deploy করতে হয়।
3. Supabase-এর Authentication → URL Configuration-এ একই URL যোগ করুন।
4. `/api/cron/daily` route তৈরি হওয়ার পর `vercel.json` দিন (এখনো লাগবে না):

```json
{
  "crons": [{ "path": "/api/cron/daily", "schedule": "0 1 * * *" }]
}
```

এটা বাংলাদেশ সময় সকাল ৭:০০ থেকে ৭:৫৯-এর মধ্যে দিনে একবার চলে। Hobby plan-এ এর চেয়ে ঘন cron দিলে deploy fail করবে। ঠিক সময়ের reminder Supabase Cron থেকে `/api/cron/reminders`-এ আসবে। দুটি route-ই `CRON_SECRET` যাচাই করবে।

### 6. iPhone-এ install

1. **Safari**-তে Vercel URL খুলুন।
2. Share → **Add to Home Screen** → Add।
3. Home Screen-এর icon থেকে app খুলে login করুন।
4. Phase 2-এর পর: Settings → "Notification চালু করুন" চাপুন। Notification শুধু Home Screen থেকে খোলা app-এ কাজ করে।

## Folder structure

```text
src/
  app/
    (auth)/            login, 2FA, setup wizard
    (app)/             dashboard, vault, documents, money, ...
    api/chat/          AI chat (Phase 2)
    api/cron/          daily, reminders (পরে)
    manifest.ts        PWA manifest
  proxy.ts             session refresh ও login check
  components/          UI, chart, animation
  features/            প্রতিটি module-এর code
  lib/
    crypto/            vault encryption
    auth/              কে কোন page দেখতে পারে
    supabase/          server client
    ai/                model, tool, permission (Phase 2)
public/                icon, sw.js, offline page, pdfjs/ (build-এ নিজে তৈরি হয়)
scripts/               Supabase যাচাই
supabase/migrations/   table ও database rule
tests/                 unit, security, end-to-end
```

## Security নিয়ম

1. প্রতিটি নতুন table-এ Row Level Security ও PRD 6.3-এর policy থাকতে হবে।
2. Vault data ও Locked document browser-এ encrypt হয়ে তবেই বাইরে যাবে। Encrypt করার code শুধু `src/lib/crypto`-তে থাকবে।
3. Vault, Locked document ও Journal-এর জন্য AI tool বানানো নিষেধ।
4. `SUPABASE_SECRET_KEY` শুধু `api/cron`-এ ব্যবহার হবে।
5. Password, key বা decrypted data log করা নিষেধ।
6. Bank PIN, CVV ও OTP vault-এ রাখবেন না।
7. Supabase, Vercel, GitHub ও Gmail-এর password-এর আরেকটি copy এই app-এর বাইরে রাখুন।

## Test

```bash
npm run lint
npm run typecheck
npm test                           # encryption ও database rule
npx playwright install chromium    # শুধু প্রথমবার
npm run test:e2e                   # browser-এ login, 2FA, setup, offline
npm run build
npm run check:supabase             # আসল Supabase project যাচাই
```

`npm test` আর `npm run test:e2e` চালাতে Supabase account বা Docker লাগে না। Database rule পরীক্ষা হয় আসল Postgres-এ, আমাদের migration দিয়ে। তবে e2e-তে Supabase-এর login server-টা নকল (`tests/support/fake-supabase.mts`), তাই আসল project-এও একবার পুরো setup চালিয়ে দেখুন।

নতুন table বানালে `tests/security/database-rules.test.ts`-এর `seed`-এ যোগ করুন, না হলে test fail করবে।

Release-এর আগে PRD section 10-এর তালিকা মিলিয়ে নিন।

## Free plan-এর সীমা

২৭ ডিসেম্বর ২০২৬-এ যাচাই করা।

| Service | সীমা |
|---|---|
| Vercel Hobby | শুধু personal, non-commercial। Request body 4.5 MB |
| Supabase Free | Database 500 MB, file 1 GB, egress 5 GB। এক সপ্তাহ activity কম হলে pause হতে পারে |
| Groq Free | `openai/gpt-oss-120b`-এ মিনিটে 10, দিনে 100 request |

Supabase Free-তে automatic backup-এর ওপর ভরসা করা যাবে না। সপ্তাহে একবার app-এর Backup থেকে encrypted copy নামান।

## Backup ও restore

- **Backup নেওয়া:** More → Backup → "Backup বানান"। File browser-এ encrypt হয়, তারপর app নিজেই পুরোটা খুলে মিলিয়ে দেখে। ফোনের বাইরে কোথাও রাখুন।
- **খুলতে যা লাগে:** যেদিন backup নিয়েছেন সেদিনের master password বা recovery key। দুটোই না থাকলে backup কাজে আসবে না।
- **যা থাকে:** সব entry, note, task, হাজিরা, vault আর document-এর file। Trash-এর file ও Activity Log থাকে না।
- **ফেরানো:** নতুন Supabase project খুলে Setup-এর ২ ও ৩ নম্বর ধাপ করুন, login করে wizard পার হন, তারপর Backup page-এ file দিন। শুধু একদম খালি account-এই ফেরানো যায়, তাই এখনকার data ভুলে মুছে যাবে না।
- ফেরানোর মাঝপথে internet গেলে একই file আবার দিন, বাকি document থেকে শুরু হবে।
- "আয় ও ব্যয়ের CSV" encrypted নয়।

প্রথম backup নেওয়ার পর একবার "Backup পরীক্ষা"-য় file-টা দিয়ে দেখে নিন যে খোলে।

## সমস্যা হলে

| সমস্যা | সমাধান |
|---|---|
| সব data খালি দেখায় | 2FA code দিয়ে login হয়েছে কি না দেখুন, তারপর `private.app_owner`-এ আপনার row আছে কি না |
| App হঠাৎ database পায় না | Supabase dashboard-এ project paused কি না দেখে Restore চাপুন |
| AI বলছে limit শেষ | দৈনিক সীমা শেষ। পরে চেষ্টা করুন বা `AI_MODEL` বদলান |
| Notification আসে না | App Home Screen থেকে খুলুন, iPhone Settings → Notifications দেখুন |
| বড় file upload হয় না | File সরাসরি Supabase Storage-এ যাচ্ছে কি না দেখুন, Vercel route দিয়ে নয় |
| 2FA ফোন হারিয়েছে | দ্বিতীয় TOTP factor দিয়ে login করে Settings থেকে পুরনোটা বাদ দিন। দ্বিতীয়টা না থাকলে Supabase dashboard থেকে factor মুছুন |

## কাজের ক্রম

1. **Phase 0:** Login, 2FA, database rule, layout, PWA
2. **Phase 1:** Dashboard, Vault, Documents, Attendance, Balance, Analytics, Tasks, Notes, Search, Backup, Settings
3. **Phase 2:** AI Chat, Budget, Loans, Bills, Calendar, Projects, Expiry, Face ID unlock
4. **Phase 3:** Goals, Habits, Journal, Contacts, Bookmarks, Learning
