-- ঠিক সময়ে reminder পাঠাতে এটা একবার চালান: Supabase → SQL Editor।
-- আগে নিচের দুই জায়গায় নিজের মান বসান। এই file বদলে Git-এ দেবেন না, শুধু SQL Editor-এ বদলান।

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select vault.create_secret('https://YOUR-APP.vercel.app', 'amar_desk_url');
select vault.create_secret('YOUR_CRON_SECRET', 'amar_desk_cron_secret'); -- Vercel-এর CRON_SECRET-এর সমান

-- প্রতি মিনিটে database নিজে দেখে পাঠানোর কিছু আছে কি না। থাকলে তবেই app-কে ডাকে।
select cron.schedule('amar-desk-reminders', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'amar_desk_url') || '/api/cron/reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'amar_desk_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  )
  where private.reminders_waiting();
$$);

-- Cron-এর নিজের খাতা যেন জায়গা না খায়।
select cron.schedule('amar-desk-cron-cleanup', '30 21 * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '3 days';
$$);

-- বন্ধ করতে চাইলে: select cron.unschedule('amar-desk-reminders');
