-- The 12-hour rule.
--
-- * A hospital that pays sees the applicants and is committed (no cancelling).
-- * It may pick an applicant until 12 hours before the duty starts: that pick is
--   binding and the professional must attend.
-- * Inside the last 12 hours a pick is only a request: the professional may
--   accept or decline it (Accept/Decline in My Locums). The hospital may send
--   requests to several applicants; the first to accept is booked.
-- * Professionals can keep applying until someone is booked or the duty starts.
-- * When someone is booked the duty locks. Other applicants see a status on the
--   duty in My Locums (no notification or email).
-- * If the duty starts with nobody booked and no refund review requested, the
--   duty closes and the fee is forfeited. (Previously: 24 hours after paying.)
-- * When a booked professional asks for cover, earlier applicants are notified.

alter table public.duty_applications drop constraint if exists duty_applications_status_check;
alter table public.duty_applications add constraint duty_applications_status_check
  check (status in ('applied', 'withdrawn', 'selected', 'not_selected', 'offered', 'declined'));
alter table public.duty_applications add column if not exists offered_at timestamptz;

create or replace function private.selection_cutoff(d public.locum_duties) returns timestamptz
language sql stable as $$ select lower(private.duty_period(d)) - interval '12 hours' $$;

-- Payments already waiting for a selection now run until the duty starts.
update public.duty_payments p
   set decision_deadline = lower(private.duty_period(d))
  from public.locum_duties d
 where d.id = p.duty_id and p.status = 'paid' and p.outcome = 'pending';

-- Books one applicant and locks the duty. Callers have checked everything else.
create or replace function private.book_applicant(p_app public.duty_applications, p_duty public.locum_duties, p_pay public.duty_payments)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform private.trust_this_transaction();
  update locum_duties
     set booking_status = 'confirmed', booked = true, booked_by = p_app.provider_id,
         payment_status = 'paid', locked_at = now()
   where id = p_duty.id;
  update duty_applications set status = 'selected', updated_at = now() where id = p_app.id;
  -- Everyone else: shown as "the hospital selected another applicant" in My Locums.
  update duty_applications set status = 'not_selected', updated_at = now()
   where duty_id = p_duty.id and id <> p_app.id and status in ('applied', 'offered');
  update duty_payments set outcome = 'selected' where id = p_pay.id;

  -- The booked professional's other applications that clash with this shift.
  update duty_applications o set status = 'withdrawn', updated_at = now()
    from locum_duties x
   where o.provider_id = p_app.provider_id and o.status in ('applied', 'offered')
     and x.id = o.duty_id and x.id <> p_duty.id
     and private.duty_period(x) && private.duty_period(p_duty);

  insert into notifications (user_id, title, message)
  values (p_app.provider_id, '✅ Duty confirmed',
          format('You are booked for the %s duty on %s at %s. Open My Locums for the hospital''s details.',
                 p_duty.qualification, to_char(p_duty.date, 'DD Mon YYYY'), coalesce(p_duty.area, 'the hospital')));
end $$;

create or replace function public.select_applicant(p_application_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  app duty_applications;
  d locum_duties;
  pay duty_payments;
begin
  select * into app from duty_applications where id = p_application_id;
  if not found then raise exception 'Applicant not found'; end if;

  select * into d from locum_duties where id = app.duty_id for update;
  if d.hospital_id is distinct from my_hospital_id() then
    raise exception 'Applicant not found' using errcode = '42501';
  end if;
  if d.booking_status <> 'open' then raise exception 'This duty has already been filled'; end if;
  if now() >= lower(private.duty_period(d)) then raise exception 'This duty has already started'; end if;

  select * into pay from duty_payments where duty_id = d.id and status = 'paid';
  if not found then raise exception 'Pay the platform fee to select an applicant'; end if;
  if pay.outcome <> 'pending' then raise exception 'This duty''s payment has already been settled'; end if;
  if app.status = 'offered' then raise exception 'You have already sent this professional a request'; end if;
  if app.status = 'declined' then raise exception 'This professional declined your request'; end if;
  if app.status <> 'applied' then raise exception 'This applicant has withdrawn'; end if;
  if private.provider_is_busy(app.provider_id, private.duty_period(d)) then
    raise exception 'This professional has since been booked for another duty at the same time';
  end if;

  if now() < private.selection_cutoff(d) then
    perform private.book_applicant(app, d, pay);
  else
    -- Last 12 hours: the professional decides.
    perform private.trust_this_transaction();
    update duty_applications set status = 'offered', offered_at = now(), updated_at = now() where id = app.id;
    insert into notifications (user_id, title, message)
    values (app.provider_id, '⏰ Last-minute duty request',
            format('The hospital has picked you for the %s duty on %s, %s–%s, which starts in under 12 hours. Accept or decline it in My Locums.',
                   d.qualification, to_char(d.date, 'DD Mon YYYY'), d.start_time, d.end_time));
  end if;
end $$;

-- The professional's answer to a last-minute request.
create or replace function public.respond_to_offer(p_duty_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  app duty_applications;
  d locum_duties;
  pay duty_payments;
begin
  select * into app from duty_applications
   where duty_id = p_duty_id and provider_id = auth.uid() and status = 'offered' for update;
  if not found then raise exception 'There is no request waiting for your answer on this duty'; end if;
  select * into d from locum_duties where id = p_duty_id for update;

  if d.booking_status <> 'open' then raise exception 'Another professional has already been booked for this duty'; end if;
  if now() >= lower(private.duty_period(d)) then raise exception 'This duty has already started'; end if;

  if not p_accept then
    perform private.trust_this_transaction();
    update duty_applications set status = 'declined', updated_at = now() where id = app.id;
    perform private.notify_hospital(d, '❌ Request declined',
      format('A professional declined your last-minute request for the %s duty on %s. Pick another applicant.',
             d.qualification, to_char(d.date, 'DD Mon YYYY')));
    return;
  end if;

  select * into pay from duty_payments where duty_id = d.id and status = 'paid' and outcome = 'pending';
  if not found then raise exception 'This duty is no longer available'; end if;
  if private.provider_is_busy(app.provider_id, private.duty_period(d)) then
    raise exception 'You already have a confirmed duty at this time';
  end if;
  perform private.book_applicant(app, d, pay);
  perform private.notify_hospital(d, '✅ Request accepted',
    format('Your last-minute request was accepted. The %s duty on %s is now booked; see the professional''s contact details on the duty.',
           d.qualification, to_char(d.date, 'DD Mon YYYY')));
end $$;

create or replace function public.apply_to_duty(p_duty_id uuid) returns public.duty_applications
language plpgsql security definer set search_path = public as $$
declare
  me private.providers;
  d locum_duties;
  app duty_applications;
begin
  select * into me from private.providers where id = auth.uid() and status = 'active';
  if not found then
    raise exception 'Only active professionals can apply for duties' using errcode = '42501';
  end if;

  select * into d from locum_duties where id = p_duty_id for update;
  if not found or d.booking_status <> 'open' or now() >= lower(private.duty_period(d)) then
    raise exception 'This duty is no longer open';
  end if;
  if not private.provider_matches_duty(me, d) then
    raise exception 'Your registered qualifications do not match this duty';
  end if;
  if private.provider_is_busy(me.id, private.duty_period(d)) then
    raise exception 'You already have a confirmed duty at this time';
  end if;

  insert into duty_applications (duty_id, provider_id, provider_type)
  values (p_duty_id, me.id, me.provider_type)
  on conflict (duty_id, provider_id) do update
    set status = 'applied', updated_at = now()
    where duty_applications.status = 'withdrawn'
  returning * into app;

  if found then
    perform private.notify_hospital(d, '🙋 New applicant',
      format('A professional applied for your %s duty on %s.', d.qualification, to_char(d.date, 'DD Mon YYYY')));
  else
    select * into app from duty_applications where duty_id = p_duty_id and provider_id = me.id;
  end if;
  return app;
end $$;

create or replace function public.get_duty_applicants(p_duty_id uuid)
returns table (
  application_id uuid, status text, applied_at timestamptz, provider_type text,
  qualification text, qualifications text[], experience integer,
  duties_completed integer, satisfactory_reviews integer, flagged boolean,
  worked_with_you_before boolean,
  first_name text, last_name text, registration_number text, registration_council text,
  certificate_paths text[], phone text, email text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  d locum_duties;
  unlocked boolean;
begin
  select * into d from locum_duties where id = p_duty_id;
  if not found or (d.hospital_id is distinct from my_hospital_id() and not is_admin()) then
    raise exception 'Duty not found' using errcode = '42501';
  end if;
  unlocked := is_admin()
    or exists (select 1 from duty_payments where duty_id = d.id and status = 'paid');

  return query
  select a.id, a.status, a.created_at, p.provider_type,
         p.qualification, private.qualifications_of(p), p.experience,
         (select count(*)::int from locum_duties x where x.booked_by = p.id and x.completed),
         (select count(*)::int from locum_duties x where x.booked_by = p.id and x.review_status = 'satisfactory'),
         p.flagged,
         exists (select 1 from locum_duties x
                  where x.booked_by = p.id and x.hospital_id = d.hospital_id
                    and x.booking_status = 'confirmed' and x.id <> d.id),
         case when unlocked then p.first_name end,
         case when unlocked then p.last_name end,
         case when unlocked then p.registration_number end,
         case when unlocked then p.registration_council end,
         case when unlocked then private.certificates_of(p) end,
         case when unlocked and a.status = 'selected' then p.phone end,
         case when unlocked and a.status = 'selected' then p.email end
    from duty_applications a
    join private.providers p on p.id = a.provider_id
   where a.duty_id = d.id and a.status in ('applied', 'offered', 'declined', 'selected', 'not_selected')
   order by a.created_at;
end $$;

-- Applicant counts include anyone holding a last-minute request.
create or replace function public.get_duty_overview()
returns table (duty_id uuid, applicants integer, paid boolean, decision_deadline timestamptz, outcome text)
language sql stable security definer set search_path = public as $$
  select d.id,
         (select count(*)::int from duty_applications a
           where a.duty_id = d.id and a.status in ('applied', 'offered', 'selected')),
         p.id is not null,
         p.decision_deadline,
         p.outcome
    from locum_duties d
    left join duty_payments p on p.duty_id = d.id and p.status = 'paid'
   where d.hospital_id = my_hospital_id();
$$;

-- The signed-in professional's applications, with the duty's public details
-- (a booked duty is otherwise hidden from applicants who were not chosen).
create or replace function public.get_my_applications()
returns table (
  application_id uuid, status text, applied_at timestamptz, offered_at timestamptz,
  duty_id uuid, date date, start_time text, end_time text, qualification text, duty_type text,
  area text, pay numeric, notes text, duty_status text, starts_at timestamptz, pick_by timestamptz,
  cover_open boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.status, a.created_at, a.offered_at,
         d.id, d.date, d.start_time, d.end_time, d.qualification, d.duty_type,
         d.area, coalesce(d.gross_pay, d.pay), d.notes, d.booking_status,
         lower(private.duty_period(d)), private.selection_cutoff(d),
         exists (select 1 from cover_requests cr where cr.duty_id = d.id and cr.status = 'open')
    from duty_applications a
    join locum_duties d on d.id = a.duty_id
   where a.provider_id = auth.uid()
     and a.status in ('applied', 'offered', 'declined', 'not_selected')
     and coalesce(d.booking_status, 'open') <> 'cancelled'
   order by lower(private.duty_period(d)) desc;
$$;

create or replace function public.submit_refund_claim(p_duty_id uuid, p_reasons jsonb)
returns public.refund_claims
language plpgsql security definer set search_path = public as $$
declare
  d locum_duties;
  pay duty_payments;
  claim refund_claims;
  app record;
  reasons jsonb := '[]'::jsonb;
  n integer := 0;
begin
  select * into d from locum_duties where id = p_duty_id for update;
  if not found or d.hospital_id is distinct from auth.uid() then
    raise exception 'Only the hospital''s main account can request a refund review' using errcode = '42501';
  end if;
  if d.booking_status <> 'open' then raise exception 'This duty has already been filled or closed'; end if;

  select * into pay from duty_payments where duty_id = d.id and status = 'paid' for update;
  if not found then raise exception 'No payment found for this duty'; end if;
  if pay.outcome <> 'pending' then raise exception 'This payment has already been settled'; end if;
  if now() >= lower(private.duty_period(d)) then
    raise exception 'The duty has started, so a refund review can no longer be requested';
  end if;

  for app in select id from duty_applications where duty_id = d.id and status in ('applied', 'offered') loop
    if length(trim(coalesce(p_reasons ->> app.id::text, ''))) < 10 then
      raise exception 'Give a reason (at least 10 characters) for each applicant';
    end if;
    reasons := reasons || jsonb_build_object('application_id', app.id, 'reason', trim(p_reasons ->> app.id::text));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'There are no applicants to reject'; end if;

  perform private.trust_this_transaction();
  insert into refund_claims (duty_id, payment_id, hospital_id, reasons, applicant_count)
  values (d.id, pay.id, d.hospital_id, reasons, n)
  returning * into claim;
  update duty_payments set outcome = 'refund_claimed' where id = pay.id;
  update locum_duties set booking_status = 'expired' where id = d.id;
  update duty_applications set status = 'not_selected', updated_at = now()
   where duty_id = d.id and status in ('applied', 'offered');

  insert into notifications (user_id, title, message)
  select a.provider_id, 'Duty closed',
         format('The %s duty on %s has closed without a selection.', d.qualification, to_char(d.date, 'DD Mon YYYY'))
    from duty_applications a where a.duty_id = d.id and a.status = 'not_selected';
  insert into notifications (user_id, title, message)
  select ad.id, case when n > 1 then '🚩 Refund review — all ' || n || ' applicants rejected' else '🔎 Refund review requested' end,
         format('%s rejected %s applicant(s) for the %s duty on %s and asked for a refund of Rs.%s. Review in the admin panel.',
                (select hospital_name from hospitals where id = d.hospital_id), n, d.qualification,
                to_char(d.date, 'DD Mon YYYY'), to_char(pay.amount_paise / 100.0, 'FM99,99,999'))
    from admins ad;
  perform private.notify_hospital(d, 'Refund review requested',
    'Our team will review your reasons against the applicants'' credentials and let you know the outcome.');
  return claim;
end $$;

-- The duty started with nobody booked and no refund review: it closes and the fee is forfeited.
create or replace function public.process_payment_deadlines() returns integer
language plpgsql security definer set search_path = public as $$
declare
  pay duty_payments;
  d locum_duties;
  n integer := 0;
begin
  perform private.trust_this_transaction();
  for pay in
    select * from duty_payments
     where status = 'paid' and outcome = 'pending' and decision_deadline < now()
     for update skip locked
  loop
    select * into d from locum_duties where id = pay.duty_id;
    update duty_payments set outcome = 'forfeited' where id = pay.id;
    update locum_duties set booking_status = 'expired' where id = d.id and booking_status = 'open';
    update duty_applications set status = 'not_selected', updated_at = now()
     where duty_id = d.id and status in ('applied', 'offered');
    insert into notifications (user_id, title, message)
    select a.provider_id, 'Duty closed',
           format('The %s duty on %s has closed without a booking.', d.qualification, to_char(d.date, 'DD Mon YYYY'))
      from duty_applications a where a.duty_id = d.id and a.status = 'not_selected';
    perform private.notify_hospital(d, '⏰ Duty closed unfilled',
      format('Nobody was booked and no refund review was requested for the %s duty on %s before it started, so the duty has closed and the platform fee is non-refundable.',
             d.qualification, to_char(d.date, 'DD Mon YYYY')));
    n := n + 1;
  end loop;
  return n;
end $$;

-- Cover requests: also tell the duty's earlier applicants, who may want to step in.
create or replace function public.request_cover(p_duty_id uuid, p_reason text)
returns public.cover_requests
language plpgsql security definer set search_path = public as $$
declare
  d locum_duties;
  cr cover_requests;
begin
  select * into d from locum_duties where id = p_duty_id for update;
  if not found or d.booked_by is distinct from auth.uid() or d.booking_status <> 'confirmed' then
    raise exception 'You can only request cover for a duty you are booked on' using errcode = '42501';
  end if;
  if coalesce(d.completed, false) or now() >= lower(private.duty_period(d)) then
    raise exception 'This duty has already started';
  end if;
  if exists (select 1 from cover_requests where duty_id = d.id and status = 'open') then
    raise exception 'You have already requested cover for this duty';
  end if;

  insert into cover_requests (duty_id, requesting_doctor_id, reason, status)
  values (d.id, auth.uid(), nullif(trim(coalesce(p_reason, '')), ''), 'open')
  returning * into cr;

  perform private.notify_hospital(d, '🔁 Cover requested',
    format('The professional booked for your %s duty on %s has asked for cover%s. They remain responsible for the duty until you confirm a replacement. Review cover applicants in My Locums.',
           d.qualification, to_char(d.date, 'DD Mon YYYY'),
           coalesce(': "' || cr.reason || '"', '')));

  insert into notifications (user_id, title, message)
  select a.provider_id, '🔁 Cover needed',
         format('The professional booked for the %s duty on %s you applied for needs cover. Accept it on your dashboard if you can step in; the hospital confirms the replacement.',
                d.qualification, to_char(d.date, 'DD Mon YYYY'))
    from duty_applications a
   where a.duty_id = d.id and a.provider_id <> auth.uid() and a.status in ('not_selected', 'declined');
  return cr;
end $$;

-- Devices to alert about an open cover request (server only).
create or replace function public.get_cover_push_targets(p_cover_request_id uuid)
returns table (endpoint text, subscription jsonb)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.subscription
    from cover_requests cr
    join locum_duties d on d.id = cr.duty_id
    join private.providers p on p.status = 'active' and p.id <> cr.requesting_doctor_id
                            and private.provider_matches_duty(p, d)
    join web_push_subscriptions s on s.user_id = p.id
   where cr.id = p_cover_request_id and cr.status = 'open';
$$;

revoke execute on function private.selection_cutoff(public.locum_duties),
  private.book_applicant(public.duty_applications, public.locum_duties, public.duty_payments)
  from public, anon, authenticated;
revoke execute on function public.respond_to_offer(uuid, boolean), public.get_my_applications() from public, anon;
grant execute on function public.respond_to_offer(uuid, boolean), public.get_my_applications() to authenticated;
revoke execute on function public.get_cover_push_targets(uuid) from public, anon, authenticated;
grant execute on function public.get_cover_push_targets(uuid) to service_role;

-- Payments now give the hospital until the duty starts (12-hour rule above).
create or replace function public.record_duty_payment(p_order_id text, p_payment_id text)
returns public.duty_payments
language plpgsql security definer set search_path = public as $$
declare
  pay duty_payments;
  d locum_duties;
begin
  select * into pay from duty_payments where razorpay_order_id = p_order_id for update;
  if not found then raise exception 'Unknown order %', p_order_id; end if;
  if pay.status in ('paid', 'void') then return pay; end if;

  select * into d from locum_duties where id = pay.duty_id for update;

  if d.booking_status <> 'open'
     or lower(private.duty_period(d)) <= now()
     or exists (select 1 from duty_payments where duty_id = d.id and status = 'paid' and id <> pay.id) then
    update duty_payments
       set status = 'void', razorpay_payment_id = p_payment_id, paid_at = now(), outcome = 'refunded'
     where id = pay.id
    returning * into pay;
    perform private.notify_hospital(d, 'Payment will be refunded',
      format('We received Rs.%s for the %s duty on %s, but this duty had already started, closed or been paid for. The full amount will be refunded to your original payment method within 5–7 working days.',
             to_char(pay.amount_paise / 100.0, 'FM99,99,999'), d.qualification, to_char(d.date, 'DD Mon YYYY')));
    return pay;
  end if;

  -- The hospital has 24 hours to choose, or until the duty starts if sooner.
  update duty_payments
     set status = 'paid', razorpay_payment_id = p_payment_id, paid_at = now(),
         decision_deadline = lower(private.duty_period(d))
   where id = pay.id
  returning * into pay;

  perform private.notify_hospital(d, '💳 Payment received',
    format('Thank you. Rs.%s received for the %s duty on %s. Review the applicants and select one before %s. Until then the doctor you pick must attend; after that they may decline a last-minute request.',
           to_char(pay.amount_paise / 100.0, 'FM99,99,999'), d.qualification, to_char(d.date, 'DD Mon YYYY'),
           to_char(private.selection_cutoff(d) at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI AM')));
  return pay;
end $$;

