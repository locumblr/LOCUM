-- The LOCUM Android/iOS app registers its Firebase token through the same
-- save_push_subscription call as browsers. App devices are stored as
-- endpoint 'fcm:<token>' and subscription {"fcm_token": ..., "platform": ...};
-- the alert functions send those through Firebase (supabase/functions/_shared/push.ts).
create or replace function public.save_push_subscription(p_subscription jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  ep text := coalesce(p_subscription ->> 'endpoint',
                      case when p_subscription ? 'fcm_token' then 'fcm:' || (p_subscription ->> 'fcm_token') end);
begin
  if my_provider_type() is null then
    raise exception 'Only doctors, nurses and technicians receive duty alerts' using errcode = '42501';
  end if;
  if ep is null or not (ep ~ '^https://' or ep ~ '^fcm:[A-Za-z0-9_:\-]{20,}$') then
    raise exception 'Invalid subscription';
  end if;
  insert into web_push_subscriptions (endpoint, user_id, subscription)
  values (ep, auth.uid(), p_subscription)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, subscription = excluded.subscription, created_at = now();
end $$;
