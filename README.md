# Amar Desk

একজনের জন্য বানানো personal admin software। Password, document, attendance, balance, task আর AI chat এক জায়গায়। iPhone-এর Home Screen থেকে app-এর মতো চলে, আর Vercel ও Supabase-এর free plan-এ host করা যায়।

**Live:** [amar-desk.vercel.app](https://amar-desk.vercel.app)। শুধু Admin ঢুকতে পারেন, নতুন account খোলা বন্ধ।

> **অবস্থা:** PRD-র ২৪টা module-ই তৈরি, আর Supabase ও Vercel-এ live। বাকি আসল iPhone-এ চালিয়ে PRD section 10-এর তালিকা মেলানো। পুরো requirement আছে [PRD.md](./PRD.md)-তে।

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
- iPhone-এ iOS 16.4 বা নতুন। Face ID দিয়ে vault খুলতে iOS 18.4 বা নতুন, Face ID lock-এ এটা লাগে না
- একটি authenticator app

শুরুর আগে GitHub, Vercel, Supabase ও Gmail-এ 2FA চালু করুন। GitHub repo **private** রাখুন।

## Setup

### 1. Project নামানো

```bash
git clone https://github.com/MdBellalHosen/Amar-Desk.git
cd Amar-Desk
npm install
```

### 2. Supabase

1. নতুন project খুলুন। Region দিন **Singapore**, কারণ Vercel-এর server-ও সেখানে রাখা (`vercel.json`-এর `sin1`)। দুটো দূরে হলে প্রতিটা page ধীরে খুলবে। Database password-টা রেখে দিন, পরে লাগতে পারে।
2. Authentication → Sign In / Providers-এ "Allow new users to sign up" **বন্ধ** করুন।
3. Authentication → Users থেকে `your-email@example.com` দিয়ে user যোগ করুন, সঙ্গে একটি লম্বা random temporary password। প্রথম login-এ app নতুন password চাইবে।
4. Settings → API Keys থেকে **publishable** ও **secret** key নিন, না থাকলে সেখানেই বানান। পুরনো `anon` ও `service_role` key ব্যবহার করবেন না, Supabase এগুলো বন্ধ করে দিচ্ছে।
5. Table, policy আর private file bucket বসান। সব `supabase/migrations/`-এ লেখা আছে (PRD section 6.3):

```bash
npx supabase login
npx supabase link YOUR_PROJECT_REF
npm run db:push
```

   `YOUR_PROJECT_REF` হলো dashboard-এর ঠিকানায় `/project/`-এর পরের ২০ অক্ষর। `link` একবারই লাগে।

   নতুন version নামানোর পর প্রতিবার `npm run db:push` আবার চালান, তাতে শুধু নতুন table যোগ হয়। এর বদলে শুধু `npx supabase db push` লিখলে CLI নিজের computer-এর database খোঁজে, আসল project-এ যায় না।

6. SQL Editor-এ একবার চালিয়ে নিজেকে একমাত্র Admin করুন:

```sql
insert into private.app_owner (user_id)
select id from auth.users where email = 'your-email@example.com';
```

### 2ক. অথবা নিজের PC-তে, Docker দিয়ে

শুধু নিজের computer-এ চালিয়ে দেখতে চাইলে Supabase account লাগে না। Docker Desktop খুলে:

```bash
npx supabase start    # প্রথমবার বড় download, পরে দ্রুত। Table-গুলো নিজে থেকে বসে
npx supabase status   # URL ও Publishable key আবার দেখতে
```

1. `npm run keys` চালান। এটা `.env.local` বানিয়ে Supabase-এর ঠিকানা আর publishable key নিজে বসিয়ে দেয়। শুধু Groq key হাতে বসাতে হয়।
2. `http://127.0.0.1:54323` খুলে Authentication → Users থেকে নিজের user যোগ করুন (password অন্তত ১২ অক্ষর), তারপর SQL Editor-এ ২ নম্বর ধাপের `app_owner`-এর SQL চালান। Sign-up আগে থেকেই বন্ধ।
3. নতুন version নামানোর পর `npx supabase db push` চালান। এখানে `--remote` লাগবে না।

PC-তে notification দেখতে `npm run dev`-এর বদলে `npm run build` তারপর `npm start` চালান, আর Chrome-এ Settings থেকে চালু করুন। `npm run dev`-এ notification কাজ করে না।

`npx supabase stop` করলে data থেকে যায়। `npx supabase db reset` সব data মুছে ফেলে। এই data শুধু ওই PC-তে থাকে, iPhone থেকে খোলা যায় না। রোজকার ব্যবহারের জন্য উপরের ২ নম্বর ধাপ আর Vercel লাগবে।

### 3. Environment variables

`.env.example` copy করে `.env.local` বানান। **প্রথম দুটো ছাড়া app চলে না।** বাকিগুলো না থাকলে শুধু সেই অংশ বন্ধ থাকে:

```bash
cp .env.example .env.local
```

| Variable | কিসের জন্য |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Database, login ও file |
| `GROQ_API_KEY` | AI Chat। `AI_MODEL`, `AI_DAILY_REQUEST_LIMIT` ও `AI_BASE_URL` না দিলেও চলে |

`NEXT_PUBLIC_` দিয়ে শুরু নয় এমন কোনো মান browser-এ যায় না। নাম বদলে `NEXT_PUBLIC_` বসাবেন না।

নিজে বসিয়ে নেওয়া:

```bash
npm run keys   # Docker-এর Supabase থেকে ঠিকানা ও key নিয়ে .env.local-এ বসায়, কিছু দেখায় না
```

**Online-এর জন্য আলাদা file:** Docker দিয়ে চালালে `.env.local`-এ আপনার PC-র ঠিকানা থাকে, সেটা Vercel-এ কাজ করবে না। Online-এর মান রাখুন `.env.online`-এ:

```bash
npm run keys:online    # .env.online বানায়, Groq key .env.local থেকে নেয়
npm run check:online   # সব বসেছে কি না, sign-up বন্ধ কি না, table আছে কি না
```

Supabase-এর URL আর publishable key dashboard থেকে নিয়ে `.env.online`-এ নিজে বসান। এই file-ও Git-এ যায় না।

Groq key নিন [console.groq.com](https://console.groq.com) থেকে, আর সেখানকার Data Controls-এ **Zero Data Retention** চালু করুন। Card দেবেন না, free plan-ই যথেষ্ট।

`.env.local` বা `.env.online` কখনো Git-এ দেবেন না। কোনো key ফাঁস হলে সঙ্গে সঙ্গে নতুন key বানিয়ে পুরনোটা বাতিল করুন।

### 4. Local-এ চালানো

```bash
npm run check:supabase   # sign-up বন্ধ কি না, login ছাড়া কিছু পড়া যায় কি না
npm run dev
```

`http://localhost:3000` খুলুন। প্রথম login-এর পর setup wizard ধাপে ধাপে নেবে: 2FA → নতুন password → master password → recovery key → backup authenticator। Recovery key মেলানোর আগে বন্ধ করলে পরেরবার নতুন password-এর ধাপ থেকে শুরু হবে।

> Recovery key কাগজে লিখে নিরাপদ জায়গায় রাখুন। Master password ও recovery key দুটোই হারালে vault কেউ খুলতে পারবে না, Supabase বা Vercel-ও না।

### 5. Vercel-এ deploy

1. Vercel-এ Add New → Project, তারপর এই GitHub repo-টা import করুন।
2. Deploy চাপার আগে Environment Variables-এ **Import .env** চেপে `.env.online` file-টা দিন। পরে কোনোটা বদলালে আবার deploy করতে হয়।
3. Supabase-এর Authentication → URL Configuration-এ একই URL যোগ করুন।
4. **Notification:** আলাদা কিছু করতে হয় না। Migration বসালে reminder-এর cron নিজে থেকে চালু হয়, আর ফোন থেকে notification চালু করলেই পাঠানো শুরু হয়।
5. **মিলিয়ে দেখা:** `npm run check:online -- https://আপনার-app.vercel.app` চালান। Site খোলে কি না, আর Vercel-এর key ঠিক বসেছে কি না বলে দেবে।

### 6. iPhone-এ install

1. **Safari**-তে Vercel URL খুলুন।
2. Share → **Add to Home Screen** → Add।
3. Home Screen-এর icon থেকে app খুলে login করুন।
4. Settings → "Notification চালু করুন", তারপর "একটা পাঠিয়ে দেখুন" চাপুন। Notification শুধু Home Screen থেকে খোলা app-এ কাজ করে।
5. Settings → "Face ID lock চালু করুন"। এরপর app খুললেই মুখ চাইবে।

## Folder structure

```text
src/
  app/
    (auth)/            login, 2FA, setup wizard, lock screen
    (app)/             dashboard, vault, documents, money, ...
    api/chat/          AI chat
    api/cron/          সকালের message ও reminder, ডাকে শুধু database
    manifest.ts        PWA manifest
  proxy.ts             session refresh ও login check
  components/          UI, chart, animation
  features/            প্রতিটি module-এর code
  lib/
    crypto/            vault encryption
    auth/              কে কোন page দেখতে পারে, Face ID lock
    supabase/          server client
    ai/                AI service-এর সঙ্গে কথা, গোপন লেখা ধরা
    push/              notification পাঠানো
public/                icon, sw.js, offline page, pdfjs/ (build-এ নিজে তৈরি হয়)
scripts/               Supabase যাচাই
supabase/migrations/   table ও database rule
tests/                 unit, security, end-to-end
```

## Notification কীভাবে চলে

- কোনো key হাতে বসাতে হয় না। প্রথমবার "Notification চালু করুন" চাপলে app নিজের VAPID key বানিয়ে database-এ রাখে।
- Database প্রতি মিনিটে নিজে দেখে পাঠানোর কিছু আছে কি না, থাকলে তবেই app-কে ডাকে। সকালের message আসে বাংলাদেশ সময় সকাল ৭টায়।
- App-কে ডাকার গোপন code-ও database নিজে বানায়। সেটা কোনো login দিয়ে পড়া যায় না, Admin-এর login দিয়েও না।
- Address বদলালে (যেমন নিজের domain নিলে) নতুন ঠিকানা থেকে আবার "Notification চালু করুন" চাপুন।

## Face ID lock

- Settings থেকে চালু করলে app খুলতে মুখ বা আঙুল লাগে। প্রতিটা device-এ আলাদা করে চালু করতে হয়, শুরুতে বন্ধ থাকে।
- App ছেড়ে গেলেই lock হয়, আর app switcher-এ page-এর বদলে সবুজ পর্দা দেখায়। ১ মিনিটের মধ্যে ফিরলে আর মুখ চায় না।
- Face ID না মিললে iPhone নিজের passcode চায়। তাতেও না হলে "Password দিয়ে ঢুকুন" চেপে password আর 2FA দিয়ে ঢোকা যায়।
- **যা আটকায়:** কেউ আপনার খোলা ফোন হাতে নিয়ে app খুললে। **যা আটকায় না:** যে ফোনের passcode জানে, বা browser-এর cookie চুরি করতে পারে। Data-র আসল পাহারা login, 2FA আর vault-এর encryption।
- Vault-এর নিজের তালা আলাদা থাকে, app খুললেও vault খোলে না।

## Face ID দিয়ে vault খোলা

- এটা উপরের Face ID lock থেকে আলাদা। Vault খুলে নিচের "Face ID দিয়ে খোলা" চাপুন, master password দিন, তারপর Face ID। iPhone-এ iOS 18.4 বা নতুন লাগবে।
- Master password আর recovery key আগের মতোই কাজ করবে। Face ID শুধু আরেকটা চাবি, তাই master password ভুলে যাওয়া চলবে না।
- Face ID না মিললে iPhone নিজের passcode চায়। তাই যে আপনার ফোনের passcode জানে, সে vault-ও খুলতে পারবে। এটা না চাইলে Face ID চালু করবেন না।
- চাবিটা app-এর ঠিকানার সঙ্গে বাঁধা। `localhost`-এ চালু করলে Vercel-এর ঠিকানায় আবার আলাদা করে চালু করতে হবে।
- Backup থেকে ফেরানোর পর Face ID নতুন করে চালু করতে হয়।

## Journal

- লেখা browser-এ encrypt হয়ে তবেই database-এ যায়। Server শুধু জানে কোন কোন দিনে কিছু লেখা আছে, কী লেখা তা নয়।
- Vault-এর চাবি দিয়েই খোলে, তাই master password আর recovery key দুটোই হারালে ডায়েরিও আর পড়া যাবে না।
- লিখলে নিজে থেকে save হয়। App background-এ গেলে vault বন্ধ হয়, তার আগে লেখাটা save করার চেষ্টা হয়।

## AI Chat কীভাবে চলে

- শুরুতে AI কিছুই দেখতে পারে না। Chat-এর উপরের ডান দিকের button থেকে Balance, Attendance, Tasks, Bills, Notes আর Documents আলাদা করে চালু করতে হয়।
- Budget, দেনা-পাওনার page, Projects, মেয়াদ, Goals, Habits, Contacts, Bookmarks আর Learning AI দেখে না। তবে Balance চালু থাকলে ধার দেওয়া-নেওয়ার entry আর তাতে লেখা নাম দেখে।
- যেটা চালু, প্রশ্নের দরকারে শুধু সেখানকার তথ্য Groq-এর কাছে যায়। Vault, Locked document আর Journal-এর কোনো পথই নেই।
- AI কিছু লিখতে, বদলাতে বা মুছতে পারে না। সে শুধু একটা card বানায়, আপনি চাপলে তবেই save হয়।
- টাকার যোগফল database করে, AI নয়। তবু AI ভুল বলতে পারে, বড় সিদ্ধান্তের আগে Money page মিলিয়ে নিন।
- Password বা card number-এর মতো কিছু লিখলে পাঠানোর আগে থামিয়ে জিজ্ঞেস করে। এটা অনুমান, সব ধরতে পারবে না।

## Security নিয়ম

1. প্রতিটি নতুন table-এ Row Level Security ও PRD 6.3-এর policy থাকতে হবে।
2. Vault data ও Locked document browser-এ encrypt হয়ে তবেই বাইরে যাবে। Encrypt করার code শুধু `src/lib/crypto`-তে থাকবে।
3. Vault, Locked document ও Journal-এর জন্য AI tool বানানো নিষেধ।
4. Supabase-এর secret key এই app কোথাও ব্যবহার করে না। ওটা সব rule পার হয়ে যায়, তাই Vercel বা `.env` file-এ বসাবেন না।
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
npm run check:supabase             # .env.local-এর Supabase যাচাই
npm run check:online               # .env.online-এর Supabase, আর ঠিকানা দিলে site-ও
```

`npm test` আর `npm run test:e2e` চালাতে Supabase account বা Docker লাগে না। Database rule পরীক্ষা হয় আসল Postgres-এ, আমাদের migration দিয়ে। তবে e2e-তে Supabase-এর login, AI আর Apple-এর push server নকল (`tests/support/`), তাই আসলগুলো দিয়েও একবার চালিয়ে দেখুন।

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
- **যা থাকে:** সব entry, bill, budget, ধার, project, মেয়াদ, note, task, হাজিরা, লক্ষ্য, habit, journal, contact, bookmark, course, vault আর document-এর file। Trash-এর file, Activity Log ও AI chat থাকে না।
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
| Notification আসে না | App Home Screen থেকে খুলুন, iPhone Settings → Notifications দেখুন, তারপর app-এর Settings থেকে "একটা পাঠিয়ে দেখুন" চাপুন |
| পরীক্ষারটা আসে, reminder আসে না | SQL Editor-এ `select status_code, error_msg, created from net._http_response order by created desc limit 5;` চালান। উত্তর 200 হওয়ার কথা। 401 হলে app আর database আলাদা project-এর। কোনো row না থাকলে `select jobname, active from cron.job;` দেখুন, তিনটা `amar-desk-` job থাকার কথা |
| বড় file upload হয় না | File সরাসরি Supabase Storage-এ যাচ্ছে কি না দেখুন, Vercel route দিয়ে নয় |
| 2FA ফোন হারিয়েছে | দ্বিতীয় TOTP factor দিয়ে login করে Settings থেকে পুরনোটা বাদ দিন। দ্বিতীয়টা না থাকলে Supabase dashboard থেকে factor মুছুন |

## কাজের ক্রম

1. **Phase 0:** Login, 2FA, database rule, layout, PWA
2. **Phase 1:** Dashboard, Vault, Documents, Attendance, Balance, Analytics, Tasks, Notes, Search, Backup, Settings
3. **Phase 2:** AI Chat, Budget, Loans, Bills, Calendar, Projects, Expiry, Face ID unlock ও lock
4. **Phase 3:** Goals, Habits, Journal, Contacts, Bookmarks, Learning
