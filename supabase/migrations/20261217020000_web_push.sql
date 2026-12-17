-- Web push for new duties, rebuilt.
--
-- One row per device (a person can have a phone and a laptop). Doctors, nurses
-- and technicians alike; targets are chosen with the same matching rule that
-- decides who can see and apply to a duty (private.provider_matches_duty).
-- The old public.push_subscriptions table is no longer used.

create table if not exists public.web_push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);
create index if not exists web_push_subscriptions_user_idx on public.web_push_subscriptions (user_id);

alter table public.web_push_subscriptions enable row level security;
revoke all on public.web_push_subscriptions from anon, authenticated;
grant all on public.web_push_subscriptions to service_role;

-- Each duty is announced once, however many times the poster's browser asks.
create table if not exists public.duty_push_log (
  duty_id uuid primary key references public.locum_duties(id) on delete cascade,
  sent_at timestamptz not null default now(),
  recipients integer not null default 0
);
alter table public.duty_push_log enable row level security;
revoke all on public.duty_push_log from anon, authenticated;
grant all on public.duty_push_log to service_role;

-- A professional saves (or refreshes) this device's subscription.
create or replace function public.save_push_subscription(p_subscription jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  ep text := p_subscription ->> 'endpoint';
begin
  if my_provider_type() is null then
    raise exception 'Only doctors, nurses and technicians receive duty alerts' using errcode = '42501';
  end if;
  if ep is null or ep !~ '^https://' then raise exception 'Invalid subscription'; end if;
  insert into web_push_subscriptions (endpoint, user_id, subscription)
  values (ep, auth.uid(), p_subscription)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, subscription = excluded.subscription, created_at = now();
end $$;

-- Turns alerts off for this device.
create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from web_push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Server only: the devices of active professionals who match an open duty.
create or replace function public.get_push_targets(p_duty_id uuid)
returns table (endpoint text, subscription jsonb)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.subscription
    from locum_duties d
    join private.providers p on p.status = 'active' and private.provider_matches_duty(p, d)
    join web_push_subscriptions s on s.user_id = p.id
   where d.id = p_duty_id and d.booking_status = 'open';
$$;

revoke execute on function public.save_push_subscription(jsonb), public.delete_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(jsonb), public.delete_push_subscription(text) to authenticated;
revoke execute on function public.get_push_targets(uuid) from public, anon, authenticated;
grant execute on function public.get_push_targets(uuid) to service_role;
