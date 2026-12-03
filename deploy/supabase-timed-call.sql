-- Timed call from the database to the app, with Supabase Cron (pg_cron) and
-- pg_net. Run it once in the SQL editor of the Supabase project, after you
-- replace the two values in angle brackets:
--   <site-address>  the address of the Render service, without a slash at the end
--   <jobs-token>    the value of JOBS_TOKEN in the Render dashboard
-- Never commit the file with real values. docs/deployment-runbook.md has the steps.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- pg_cron works in UTC. Hours 0-17 UTC are 05:30 to 23:29 in India: the call
-- expires old guest orders, and it also keeps the free Render service awake
-- during shop hours. At night the service sleeps, which keeps the month
-- inside the free hours.
select cron.schedule(
  'expire-guest-orders',
  '*/10 0-17 * * *',
  $$
  select net.http_post(
    url := '<site-address>/api/internal/jobs/expire-guest-orders',
    headers := jsonb_build_object('X-Jobs-Token', '<jobs-token>'),
    body := '{}'::jsonb,
    timeout_milliseconds := 90000
  );
  $$
);

-- To look at the last calls and their answers:
--   select status, start_time, return_message from cron.job_run_details order by start_time desc limit 10;
--   select status_code, timed_out, error_msg, created from net._http_response order by created desc limit 10;
-- To stop the timed call:
--   select cron.unschedule('expire-guest-orders');
