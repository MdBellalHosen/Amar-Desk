# PRD: Amar Desk (personal admin software)

| বিষয় | তথ্য |
|---|---|
| Product name | Amar Desk (আপাতত নাম, পরে বদলানো যাবে) |
| Version | 1.0 draft |
| তারিখ | ২৭ ডিসেম্বর ২০২৬ |
| User | একজন, শুধু Admin |
| Admin email | `your-email@example.com` |
| Platform | Web app, iPhone Home Screen-এ install করা যাবে (PWA) |
| Hosting | Vercel Hobby (free) |
| মাসিক খরচের লক্ষ্য | ০ টাকা |

## 1. সমস্যা ও লক্ষ্য

ব্যক্তিগত document, password, attendance, টাকার হিসাব আর কাজের তালিকা এখন আলাদা আলাদা জায়গায় থাকে। Amar Desk এগুলো এক জায়গায় আনবে, আর ঢুকতে পারবে শুধু Admin।

**লক্ষ্য**

1. iPhone থেকে ১০ সেকেন্ডের মধ্যে খরচ, attendance বা task যোগ করা যাবে।
2. Password এমনভাবে থাকবে যে database চুরি হলেও পড়া যাবে না।
3. টাকা, attendance আর কাজের অবস্থা chart-এ দেখা যাবে।
4. AI chatbot নিজের data থেকে উত্তর দেবে, কিন্তু password কখনো দেখবে না।
5. পুরোটা free tier-এ চলবে।

**এই version-এ থাকবে না**

- একাধিক user, public sign-up, team বা role management
- Bank বা bKash account-এর সঙ্গে সরাসরি connection (হিসাব হাতে বা CSV দিয়ে ঢুকবে)
- App Store app
- Browser-এ password autofill
- Vercel Hobby শুধু personal, non-commercial কাজের জন্য। তাই client বা ব্যবসার customer-দের জন্য এই deployment ব্যবহার করা যাবে না।

## 2. যেসব সীমা design ঠিক করে দিয়েছে

২৭ ডিসেম্বর ২০২৬-এ যাচাই করা। Free plan বদলায়, তাই build শুরুর আগে আবার দেখতে হবে। Source শেষের Appendix-এ।

| Service | বর্তমান সীমা | Design-এ প্রভাব |
|---|---|---|
| Vercel Function | Request body 4.5 MB, সময় সর্বোচ্চ 300 সেকেন্ড | File browser থেকে সরাসরি Supabase Storage-এ যাবে, Vercel হয়ে নয় |
| Vercel Cron (Hobby) | দিনে একবার, নির্ধারিত ঘণ্টার যেকোনো মিনিটে | ব্যবহার হবে না। সকালের summary আর ঠিক সময়ের reminder দুটোই চালাবে Supabase Cron |
| Supabase database | 500 MB | লেখা ও হিসাবের জন্য যথেষ্ট |
| Supabase Storage | 1 GB, মাসে 5 GB egress | ছবি upload-এর আগে compress হবে, storage meter থাকবে |
| Supabase pause | এক সপ্তাহ database activity খুব কম হলে project pause হয় | প্রতিদিনের cron database query চালাবে। এতে pause-এর ঝুঁকি কমে, তবে নিশ্চয়তা নেই |
| Supabase backup | Automatic daily backup paid plan-এর feature | নিজস্ব encrypted backup module (M23) বাধ্যতামূলক |
| Groq free API | প্রতি model-এ মিনিটে 10 এবং দিনে 100 request, মিনিটে 8K token (`openai/gpt-oss-120b`) | ছোট context পাঠানো হবে, দৈনিক ব্যবহারের meter থাকবে |
| Gemini free API | Prompt Google-এর product উন্নয়নে ব্যবহার হয়, মানুষ review করতে পারে। Google নিজেই personal তথ্য পাঠাতে মানা করেছে | Personal data-সহ chat-এ Gemini free ব্যবহার নিষেধ |
| iPhone web push | iOS 16.4+, শুধু Home Screen-এ যোগ করা app-এ, user button চাপলে | Settings-এ "Notification চালু করুন" button |

## 3. মূল সিদ্ধান্ত

| বিষয় | সিদ্ধান্ত | কারণ |
|---|---|---|
| Framework | Next.js 16 (App Router), TypeScript | Vercel-এ সরাসরি চলে |
| UI | Tailwind CSS, shadcn/ui, Lucide icon | Modern, নিজের মতো বদলানো যায় |
| Animation | Motion | Page, card আর list transition |
| Chart | Recharts | Line, bar ও donut, responsive |
| Database, Auth, Storage | Supabase | এক জায়গায় সব, TOTP 2FA free |
| AI | Groq, model নাম env থেকে | Default-এ prompt জমা রাখে না (সমস্যা বা অপব্যবহার তদন্তে সর্বোচ্চ ৩০ দিন log হতে পারে), Zero Data Retention দিয়ে সেটাও বন্ধ করা যায় |
| Vault encryption | Browser-এ Argon2id + AES-256-GCM | Server কখনো আসল password পায় না |
| Reminder | Supabase Cron + Web Push | মিনিট পর্যায়ে চালানো যায় |

```mermaid
flowchart LR
  A[iPhone PWA / Browser] -->|login, data, chat| V[Vercel: Next.js]
  A -->|file, signed upload URL দিয়ে সরাসরি| ST[Supabase Storage]
  V -->|শুধু অনুমোদিত data| G[Groq API]
  V -->|Admin-এর নিজের session| S[(Supabase)]
  S -->|reminder cron| V
  V -->|Web Push| A
```

## 4. Module তালিকা

মোট ২৪টি। **R** মানে আপনি চেয়েছেন (৭টি), **A** মানে আমি যোগ করেছি (১৭টি)।

| ID | Module | কে | Phase | কাজ |
|---|---|---|---|---|
| M01 | Dashboard | R | 1 | আজকের কাজ, balance, attendance, পরবর্তী bill |
| M02 | AI Chat | R | 2 | নিজের data নিয়ে প্রশ্ন, কথায় entry যোগ |
| M03 | Password Vault | R | 1 | GitHub, Facebook, email ইত্যাদির password |
| M04 | Documents | R | 1 | PDF, ছবি, সনদ, folder ও tag |
| M05 | Attendance | R | 1 | উপস্থিতি, শতকরা হার |
| M06 | Balance | R | 1 | Account, আয়, ব্যয়, transfer |
| M07 | Analytics | R | 1 | Line, bar ও pie/donut chart |
| M08 | Budget | A | 2 | Category অনুযায়ী মাসিক সীমা |
| M09 | Loans (দেনা-পাওনা) | A | 2 | কে কত পাবে, কে কত দেবে |
| M10 | Bills & Subscriptions | A | 2 | Internet, hosting, app-এর নবায়ন |
| M11 | Goals | A | 3 | সঞ্চয় ও ব্যক্তিগত লক্ষ্য |
| M12 | Tasks | A | 1 | Priority, due date, subtask |
| M13 | Calendar & Reminders | A | 2 | সব তারিখ এক calendar-এ |
| M14 | Notes | A | 1 | Markdown note, pin, tag |
| M15 | Projects | A | 2 | Kanban board, repo link |
| M16 | Habits | A | 3 | Streak ও heatmap |
| M17 | Journal | A | 3 | Encrypted ব্যক্তিগত ডায়েরি |
| M18 | Contacts | A | 3 | ফোন, সম্পর্ক, note |
| M19 | Bookmarks | A | 3 | Link, tag, পরে পড়ব |
| M20 | Learning | A | 3 | Course, অগ্রগতি, পড়ার সময় |
| M21 | Expiry Tracker | A | 2 | Passport, domain, warranty-র মেয়াদ |
| M22 | Search & Quick Add | A | 1 | সব জায়গায় খোঁজা, `+` button |
| M23 | Backup & Export | A | 1 | Encrypted backup, CSV export |
| M24 | Settings & Activity Log | A | 1 | 2FA, theme, session, কার্যকলাপের তালিকা |

## 5. বিস্তারিত requirement

### M01 Dashboard
- উপরে মোট balance, এই মাসের আয় ও ব্যয়, আজকের attendance, বাকি task।
- তার নিচে আগামী ৭ দিনের bill, reminder ও মেয়াদ।
- Balance এক tap-এ লুকানো যাবে, পছন্দটা মনে থাকবে।
- Card-এর ক্রম বদলানো যাবে।
- Data না থাকলে প্রথম entry যোগ করার button দেখাবে।

### M02 AI Chat
- উত্তর streaming হবে। বাংলা, Banglish ও English বুঝবে।
- উদাহরণ: "এই মাসে খাবারে কত খরচ হলো?", "আজ class-এ present দাও", "কাল ৫টায় bill reminder দাও"।
- AI কিছু লেখা, বদলানো বা মোছার আগে confirm card দেখাবে। Admin চাপ না দিলে কিছু save হবে না।
- টাকার যোগফল database হিসাব করবে, AI নয়। AI শুধু ফলাফল ব্যাখ্যা করবে।
- **AI কখনো পাবে না:** Vault, Locked document, Journal। এই module-গুলোর জন্য কোনো AI tool code-এ থাকবেই না।
- অন্য module-এর জন্য আলাদা on/off switch থাকবে, শুরুতে সব off।
- Note বা document-এর ভেতরের লেখা AI-এর কাছে data, নির্দেশ নয়।
- User message-এ password, card number বা OTP-র মতো কিছু ধরা পড়লে পাঠানোর আগে সতর্ক করবে।
- আজ কত request হয়েছে তা দেখাবে। Tool ব্যবহার করলে এক প্রশ্নে সাধারণত ২টি request লাগে, তাই দিনে ১০০ request মানে প্রায় ৫০টি প্রশ্ন।
- সীমা শেষ হলে (HTTP 429) স্পষ্ট message দেখাবে। Billing চালু হবে না।

### M03 Password Vault
- Field: site, username, password, URL, note, category, tag, শেষ বদলের তারিখ। সব field encrypted, site-এর নামও।
- Vault খুলতে আলাদা **master password** লাগবে, যেটা login password থেকে ভিন্ন হতে হবে।
- ৫ মিনিট নিষ্ক্রিয় থাকলে বা app background-এ গেলে lock হবে।
- Password generator, strength meter, একই password বারবার ব্যবহারের সতর্কতা।
- Password ঢাকা থাকবে। Copy করলে ৩০ সেকেন্ড পর clipboard মোছার চেষ্টা হবে। iOS এটা আটকাতে পারে, তাই নিশ্চয়তা দেখানো হবে না।
- Setup-এ একটি **recovery key** একবার দেখাবে। Master password ও recovery key দুটোই হারালে vault আর খোলা যাবে না, এটা setup screen-এ স্পষ্ট লেখা থাকবে।
- Phase 2: passkey দিয়ে Face ID unlock (WebAuthn PRF, iOS 18.4+)। না চললে master password-এ ফিরবে।

**Vault-এ রাখা উচিত নয়**
- Bank PIN, card CVV ও OTP।
- এই software-এর নিজের login, master password ও recovery key।
- Supabase, Vercel, GitHub, Gmail ও Apple ID-র password এখানে রাখা যাবে, তবে আরেকটি copy বাইরে (যেমন iPhone-এর Passwords app-এ) রাখতে হবে। শুধু এখানে থাকলে app বন্ধ হলে সব একসঙ্গে আটকে যাবে।

### M04 Documents
- PDF, JPG, PNG, HEIC, DOCX, XLSX। প্রতি file সর্বোচ্চ 20 MB।
- দুই ধরন: **Normal** (private storage) ও **Locked** (upload-এর আগে browser-এ encrypted)।
- NID, passport, bank ও certificate category শুরু থেকেই Locked।
- Folder, tag, মেয়াদ, preview, download, iPhone camera দিয়ে ছবি।
- ছবি upload-এর আগে compress করার option।
- Normal file খুলবে ৬০ সেকেন্ড মেয়াদের signed URL দিয়ে।
- মোছা file ৩০ দিন Trash-এ থাকবে, তারপর স্থায়ীভাবে মুছবে।

### M05 Attendance
- Class, office বা অন্য যেকোনো জায়গা "Place" হিসেবে যোগ হবে, সঙ্গে সাপ্তাহিক routine।
- Status: Present, Absent, Late, Leave, Cancelled।
- হার = (Present + Late) ÷ (Present + Late + Absent) × 100। Leave ও Cancelled গণনায় আসবে না। Late গণনা হবে কি না তা Place অনুযায়ী বদলানো যাবে।
- Target (শুরুতে 75%)-এর নিচে নামলে সতর্ক করবে এবং আর কয়টা class লাগবে তা বলবে।
- একই Place, তারিখ ও session-এ দুইবার entry হবে না।
- মাসিক calendar view ও CSV export।

### M06 Balance
- Account: Cash, bKash, Nagad, Bank, Card। মুদ্রা শুরুতে BDT।
- Balance = opening + income − expense + transfer in − transfer out ± adjustment।
- Transfer আয় বা ব্যয় হিসেবে গণনা হবে না।
- টাকা পয়সায় (integer) জমা থাকবে, decimal ভুল এড়াতে।
- Category, note, receipt ছবি, recurring entry, CSV import।
- Account number পুরোটা রাখা হবে না, শুধু শেষ ৪ সংখ্যা।

### M07 Analytics

| প্রশ্ন | Chart |
|---|---|
| Balance কীভাবে বদলাচ্ছে? | Line |
| মাসে কত আয়, কত ব্যয়? | পাশাপাশি bar |
| কোন খাতে বেশি খরচ? | Donut (শীর্ষ ৫ + Other) |
| Budget কতটা শেষ? | Progress bar |
| Attendance কেমন? | মাসিক bar + target line |
| Habit কতটা নিয়মিত? | Heatmap |

- সময়: ৭ দিন, ৩০ দিন, এ মাস, এ বছর, custom।
- Chart-এ tap করলে সেই entry-গুলোর তালিকা খুলবে।
- শুধু রং দিয়ে অর্থ বোঝানো হবে না, label ও সংখ্যা থাকবে।

### M08 থেকে M24

| ID | Done বলতে যা বোঝাবে |
|---|---|
| M08 | 80% ও 100%-এ সতর্কতা। আগের মাসের budget copy করা যায় |
| M09 | আংশিক শোধ, বাকি টাকা ও তারিখ দেখা যায়। শোধ করলে M06-এ entry হয়, তবে সেটা আয় বা ব্যয়ে ধরা হয় না |
| M10 | Weekly, monthly, yearly cycle। "Paid" চাপলে expense হয় ও পরের তারিখ বসে |
| M11 | লক্ষ্য, শেষ তারিখ, অগ্রগতি, মাসে কত লাগবে |
| M12 | Today, Upcoming, Done view। Recurring task ও swipe করে শেষ করা |
| M13 | Task, bill, মেয়াদ ও class এক calendar-এ। একই reminder দুইবার যায় না। Notification চালু করতে কোনো key হাতে বসাতে হয় না |
| M14 | Autosave, checklist, pin, tag, search |
| M15 | Todo, Doing, Done board। GitHub ও live link |
| M16 | Daily বা সাপ্তাহিক habit, current ও best streak |
| M17 | Vault-এর key দিয়ে encrypted। শুধু unlock অবস্থায় খোলা যায় |
| M18 | নাম, ফোন, সম্পর্ক, জন্মদিন (calendar ও reminder সহ)। Tap করে call |
| M19 | URL থেকে title আনা, tag, read/unread। Title আনার সময় server নিজের ভেতরের network-এর কোনো ঠিকানায় যাবে না |
| M20 | Course, lesson, সময় ও অগ্রগতি |
| M21 | ৩০, ৭ ও ১ দিন আগে reminder |
| M22 | সব module-এ search। Vault-এর ফল শুধু unlock থাকলে, এবং browser-এর ভেতরেই |
| M23 | এক tap-এ encrypted backup ও restore test। সাপ্তাহিক reminder |
| M24 | Password বদল, 2FA, অন্য device থেকে logout, theme, Activity Log, Face ID lock |

## 6. Login ও security

### 6.1 প্রথমবার setup

1. Supabase dashboard-এ `your-email@example.com` দিয়ে একজন user তৈরি হবে, একটি random temporary password সহ। এই password code, README বা chat-এ লেখা হবে না।
2. Supabase-এ public sign-up বন্ধ করা হবে।
3. প্রথম login-এর পর setup wizard ছাড়া আর কিছু খুলবে না: 2FA QR scan → code যাচাই → নতুন password → master password → recovery key সংরক্ষণ।
4. Wizard আরেকটি device বা authenticator app-এ দ্বিতীয় TOTP factor যোগ করতে বলবে, ফোন হারালে সেটাই backup।

### 6.2 নিয়ম
- একটাই role: Admin। Register page থাকবে না।
- TOTP 2FA (Google Authenticator, iPhone Passwords app ইত্যাদি) বাধ্যতামূলক। SMS OTP নেই, কারণ সেটা free নয়।
- 2FA শুধু screen-এ নয়, **database-এও** যাচাই হবে: `aal2` session ছাড়া কোনো row পড়া যাবে না।
- Login error কখনো বলবে না email ভুল নাকি password ভুল।
- Session cookie server থেকে `Secure`, `HttpOnly`, `SameSite=Lax`। তাই browser সরাসরি database ডাকবে না: data যাবে Next.js server হয়ে, আর file upload হবে server থেকে পাওয়া স্বল্পমেয়াদি signed upload URL দিয়ে।
- কড়া Content Security Policy। Vault page-এ কোনো third-party script নয়।
- Activity Log-এ login, vault unlock, export ও delete থাকবে, কিন্তু কোনো গোপন মান নয়।
- `SUPABASE_SECRET_KEY` কোথাও ব্যবহার হবে না, কারণ ওটা সব rule পার হয়ে যায়। Cron app-কে ডাকে database-এর নিজের বানানো গোপন code দিয়ে, আর সেই code দিয়ে শুধু reminder পাঠানোর দুটো function চলে।
- **Face ID lock (ঐচ্ছিক):** Settings থেকে প্রতিটা device-এ আলাদা চালু হয়। App ছেড়ে ১ মিনিটের বেশি গেলে বা নতুন করে খুললে মুখ বা আঙুল লাগবে, উত্তরটা server যাচাই করবে। না মিললে password ও 2FA দিয়ে ঢোকা যাবে। এটা হাতে ফোন পাওয়া মানুষকে আটকায়, data-র পাহারা login, 2FA ও encryption।

### 6.3 Database rule

প্রতিটি public table-এ এই একই pattern। এই SQL একটি test Postgres-এ চালানো হয়েছে: Admin + `aal2` পড়তে ও লিখতে পারে, আর Admin + `aal1`, অন্য user ও anonymous কেউই পারে না।

```sql
create schema if not exists private;

create table private.app_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id)
);

create function private.is_owner_aal2() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal' = 'aal2', false)
     and exists (select 1 from private.app_owner where user_id = auth.uid());
$$;

revoke all on function private.is_owner_aal2() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_owner_aal2() to authenticated;

-- উদাহরণ: tasks। প্রতিটি table-এ একই নিয়ম।
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id),
  title text not null
);

alter table public.tasks enable row level security;
revoke all on public.tasks from anon;
grant select, insert, update, delete on public.tasks to authenticated;

create policy "owner with 2fa" on public.tasks
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_owner_aal2()))
  with check (user_id = (select auth.uid()) and (select private.is_owner_aal2()));
```

`storage.objects`-এও একই function দিয়ে policy বসবে, bucket হবে private।

### 6.4 Vault encryption

```text
master password --Argon2id--> KEK --unwrap--> Vault Key (random 256-bit)
recovery key    --HKDF------> KEK --unwrap--> একই Vault Key
passkey PRF     --HKDF------> KEK --unwrap--> একই Vault Key

Vault Key --AES-256-GCM--> প্রতিটি vault item, Journal, Locked file
```

- Argon2id: memory 64 MiB, iteration 3, parallelism 1। OWASP-এর ন্যূনতম (19 MiB, 2, 1) থেকে বেশি। Parameter database-এ থাকবে, যাতে পরে বাড়ানো যায়।
- Recovery key হবে random 256-bit, মানুষের বানানো নয়।
- প্রতিবার save-এ নতুন random 96-bit IV। Item ID ও version AAD হিসেবে যাবে।
- Vault Key শুধু memory-তে থাকবে, `localStorage` বা IndexedDB-তে নয়।
- Master password বদলালে শুধু Vault Key আবার wrap হবে, সব item নয়।
- নিজে crypto algorithm লেখা যাবে না: Web Crypto API ও পরীক্ষিত Argon2id library ব্যবহার হবে।

### 6.5 যে ঝুঁকি থেকেই যায়
- Web app-এর code প্রতিবার server থেকে আসে। কেউ GitHub বা Vercel account দখল করলে code বদলে master password চুরি করতে পারে। তাই GitHub, Vercel, Supabase, Gmail ও Apple ID-তে 2FA বাধ্যতামূলক।
- Unlock করা ফোন অন্যের হাতে গেলে auto-lock পর্যন্ত data খোলা থাকে।
- নিজের বানানো vault কোনো বাইরের security audit পায়নি। Phase 1-এ শুধু কম গুরুত্বপূর্ণ password দিয়ে শুরু করা এবং section 10-এর test পাশের পর বাকিগুলো আনা উচিত।

## 7. Data model

সব table-এ `id`, `user_id`, `created_at`, `updated_at` থাকবে।

| Table | মূল field |
|---|---|
| `settings` | theme, timezone (`Asia/Dhaka`), currency, onboarding_done, ai_scopes, hide_balance, dashboard_order, last_backup_at |
| `vault_keys` | type (master/recovery/passkey), label, salt, kdf_params, wrapped_key, iv |
| `vault_items` | ciphertext, iv, version |
| `documents` | storage_path, mode (normal/locked), title, mime_type, tags, category, folder, size, expires_on, file_iv, meta_ciphertext, meta_iv, version, uploaded_at, deleted_at, restoring |
| `attendance_places` | name, weekdays, sessions_per_day, target_percent, count_late, archived_at |
| `attendance_records` | place_id, date, session_no, status, note |
| `accounts` | name, type, opening_minor, currency, last4, archived_at |
| `transactions` | account_id, type (income, expense, transfer_in/out, adjustment_in/out, loan_in/out), amount_minor, category_id, transfer_id, occurred_on, note, receipt_id, recurring_id, bill_id, bill_due_on |
| `recurring_entries` | type, account_id, category_id, amount_minor, note, repeat_rule, anchor, next_on |
| `categories` | name, kind, color, icon |
| `budgets` | category_id, month, limit_minor |
| `loans` | person, direction (lent/borrowed), amount_minor, started_on, due_on, note, transaction_id |
| `loan_payments` | loan_id, amount_minor, paid_on, transaction_id |
| `expiries` | title, kind, expires_on, note। Document-এর মেয়াদ থাকে `documents.expires_on`-এ |
| `bills` | name, amount_minor, cycle, anchor, next_due_on, account_id, category_id, remind_days, note |
| `goals` | title, kind (money/count), unit, target, current, due_on, note |
| `tasks` | title, priority, due_on, due_time, repeat_rule, subtasks, note, project_id, started_at, done_at |
| `reminders` | source_type (task, bill, loan, expiry, document, birthday, daily), source_id, remind_at, sent_at। যা পাঠানো হয়ে গেছে তার খাতা, লেখে শুধু cron |
| `notes` | title, body (Markdown), tags, pinned_at, version |
| `projects` | name, note, repo_url, live_url, archived_at |
| `contacts` | name, phone, relation, birth_day, birth_month, birth_year (না জানলে খালি), note |
| `bookmarks` | url, title, tags, read_at |
| `habits` | name, frequency (daily/weekly), times_per_week, archived_at |
| `habit_logs` | habit_id, date |
| `journal_entries` | ciphertext, iv, entry_date, version। দিনে একটা |
| `courses` | title, url, lessons_total, lessons_before, note, archived_at |
| `study_logs` | course_id, studied_on, minutes, lessons |
| `chat_threads`, `chat_messages` | title / role, content |
| `chat_proposals` | message_id, kind, payload, status (waiting/saved/dismissed)। AI-এর বানানো card |
| `ai_usage` | date, model, requests, tokens |
| `push_subscriptions` | endpoint, p256dh, auth, device |
| `push_setup` | public_key, private_key, site_url। Notification-এর VAPID key, প্রথমবার চালু করার সময় app বানায় |
| `activity_log` | action, entity, device (গোপন মান ছাড়া)। শুধু যোগ ও পড়া যায়, বদলানো বা মোছা যায় না, তাই `updated_at` নেই |

**Constraint:** `attendance_records (place_id, date, session_no)`, `budgets (category_id, month)`, `habit_logs (habit_id, date)`, `journal_entries (entry_date)`, `bookmarks (url)` ও `push_subscriptions (endpoint)` unique। `amount_minor > 0`। Locked document-এর আসল নাম `title`-এ নয়, encrypted metadata-তে থাকবে।

## 8. UI ও animation

- Mobile-first: 390px iPhone screen আগে, তারপর desktop।
- নিচে ৫টি tab: Home, Money, `+`, Chat, More। Desktop-এ বাঁয়ে sidebar।
- Light, dark ও system theme। Font: Inter ও Noto Sans Bengali।
- iPhone notch ও home bar-এর জন্য safe area। Tap target কমপক্ষে 44px। Input font 16px, যাতে iOS zoom না করে।
- Animation: page transition, card stagger, সংখ্যা count-up, chart draw, bottom sheet, swipe action, task শেষ হলে check animation।
- সময় 150 থেকে 300 ms, শুধু `transform` ও `opacity`। `prefers-reduced-motion` থাকলে বন্ধ।
- প্রতিটি screen-এ loading, empty, error ও offline অবস্থা।
- Text contrast WCAG AA।

## 9. PWA ও performance

- Manifest: `display: standalone`, icon, theme color, `apple-touch-icon`।
- Service worker শুধু app shell ও static file cache করবে। API উত্তর, document ও vault data কখনো নয়।
- Offline-এ app খুলবে ও offline message দেখাবে। Offline-এ data লেখা Phase 1-এ নেই।
- লক্ষ্য: 4G-তে প্রথম দৃশ্য 2.5 সেকেন্ডের কম, module বদল 300 ms-এর কম।
- Chart ও Argon2 code দরকারের সময় load হবে।

## 10. Release-এর আগে যে test পাশ করতে হবে

- [ ] Sign-up API দিয়ে নতুন user তৈরি হয় না।
- [ ] 2FA ছাড়া session দিয়ে কোনো table বা file পড়া যায় না (প্রতিটি table-এ automated test)।
- [ ] Network log ও database-এ কোনো vault password plain text-এ নেই।
- [ ] ভুল master password-এ vault খোলে না। Recovery key দিয়ে খোলে।
- [ ] Ciphertext-এর এক byte বদলালে decrypt ব্যর্থ হয়।
- [ ] AI-এর কাছে যাওয়া request-এ Vault, Locked document বা Journal নেই।
- [ ] Transfer করলে মোট balance বদলায় না।
- [ ] Attendance হার Leave ও Cancelled বাদ দিয়ে ঠিক আসে।
- [ ] 10 MB PDF iPhone থেকে upload হয়।
- [ ] iPhone Home Screen থেকে install, login, push ও logout কাজ করে।
- [ ] Backup থেকে খালি database-এ restore সফল হয়।
- [ ] `GROQ_API_KEY` browser bundle-এ নেই, আর Supabase-এর secret key কোথাও নেই।
- [ ] Face ID lock চালু থাকলে app ছেড়ে ১ মিনিট পরে ফিরলে মুখ চায়।

## 11. Phase

| Phase | Module | শেষ হবে যখন |
|---|---|---|
| 0. Foundation | Login, 2FA, database rule, layout, PWA | Section 10-এর প্রথম ২টি test পাশ |
| 1. Core | M01, M03, M04, M05, M06, M07, M12, M14, M22, M23, M24 | Section 10-এর AI ও push বাদে সব test পাশ |
| 2. Smart | M02, M08, M09, M10, M13, M15, M21, Face ID unlock | AI ও push test পাশ |
| 3. Life | M11, M16, M17, M18, M19, M20 | প্রতিটির "Done" শর্ত পূরণ |

২৪টি module একসঙ্গে শুরু করা যাবে না। Phase 1 অন্তত এক সপ্তাহ নিজে ব্যবহার করে তারপর Phase 2।

## 12. ঝুঁকি

| ঝুঁকি | ব্যবস্থা |
|---|---|
| Supabase project pause | দৈনিক cron, email alert খেয়াল রাখা, নিয়মিত backup |
| Free limit আবার কমে যাওয়া | AI provider ও model env-এ, তাই code না বদলে পাল্টানো যাবে |
| ফোন হারানো | দ্বিতীয় TOTP factor, অন্য device থেকে session বাতিল |
| সব TOTP factor হারানো | Supabase dashboard থেকে factor মুছে নতুন করে setup |
| Master password ভুলে যাওয়া | কাগজে বা নিরাপদ জায়গায় recovery key |
| 1 GB storage শেষ | Compression, storage meter, পুরনো file নামিয়ে মোছা |

## 13. আমার ধরে নেওয়া বিষয়

1. "passbook" বলতে Facebook ধরেছি। Bank passbook বোঝালে সেই হিসাব M06 Balance-এ যাবে।
2. Attendance নিজের জন্য, কর্মচারীর জন্য নয়।
3. মুদ্রা BDT, সময় Asia/Dhaka।
4. নাম "Amar Desk" আপাতত।

## Appendix: Source

- Vercel Function limits: https://vercel.com/docs/functions/limitations
- Vercel Hobby plan: https://vercel.com/docs/plans/hobby
- Supabase pricing: https://supabase.com/pricing
- Supabase project pausing: https://supabase.com/kb/faqs/platform/free-project-pausing
- Supabase TOTP 2FA: https://supabase.com/docs/guides/auth/auth-mfa/totp
- Supabase API keys: https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys
- Supabase Cron: https://supabase.com/docs/guides/cron
- Groq rate limits: https://console.groq.com/docs/rate-limits
- Groq data handling: https://console.groq.com/docs/your-data
- Gemini API terms: https://ai.google.dev/gemini-api/terms
- WebKit, iPhone web push: https://webkit.org/?p=13878
- OWASP Password Storage: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- Passkey PRF support: https://www.corbado.com/blog/passkeys-prf-webauthn
