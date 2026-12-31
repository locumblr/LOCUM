-- New-duty alerts are sent by the database, not the hospital's browser.
-- Until now the browser asked send-push to announce a duty after posting it,
-- so an alert was late or lost whenever the browser held or dropped that
-- request (on 31 Dec 2026 Safari held it until the "Duty posted" pop-up closed). Now every new open duty queues the call itself, through
-- pg_net, once the insert commits. send-push still announces each duty once
-- (duty_push_log), so the browser's own call, if it arrives, does nothing.

create extension if not exists pg_net with schema extensions;

create or replace function private.announce_new_duty()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- The public (anon) key, as in the website's code: it only gets past the
  -- gateway. send-push decides what to send from the database, not the caller.
  perform net.http_post(
    url := 'https://xdadenailnapeskzacyt.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhkYWRlbmFpbG5hcGVza3phY3l0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NzYyNDAsImV4cCI6MjA5MzU1MjI0MH0.RCYJXt6iyoRRRU_b7Ku_OeZIFtXLZGIKloVnSSvKddY',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhkYWRlbmFpbG5hcGVza3phY3l0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NzYyNDAsImV4cCI6MjA5MzU1MjI0MH0.RCYJXt6iyoRRRU_b7Ku_OeZIFtXLZGIKloVnSSvKddY'),
    body := jsonb_build_object('duty_id', new.id)
  );
  return new;
end $$;

drop trigger if exists announce_new_duty on locum_duties;
create trigger announce_new_duty
  after insert on locum_duties
  for each row when (new.booking_status = 'open')
  execute function private.announce_new_duty();

-- Duties posted before this change are never announced late.
insert into duty_push_log (duty_id, recipients)
select id, 0 from locum_duties
 where booking_status = 'open'
on conflict (duty_id) do nothing;
