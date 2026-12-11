-- Razorpay webhook + automatic refunds.
--
-- * A payment can now be recorded by the razorpay-webhook function as well as by
--   verify-payment, so a hospital whose browser closes mid-payment is still credited.
-- * Money captured for a duty that is already paid for or no longer open is marked
--   'void' and refunded in full automatically (e.g. a hospital paid twice).
-- * An approved cash refund is issued through Razorpay's refund API, and its
--   progress (requested → processed / failed) is tracked on the payment.

alter table public.duty_payments
  add column if not exists razorpay_refund_id text unique,
  add column if not exists refund_status text,
  add column if not exists refund_error text,
  add column if not exists refunded_at timestamptz;

alter table public.duty_payments drop constraint if exists duty_payments_refund_status_check;
alter table public.duty_payments add constraint duty_payments_refund_status_check
  check (refund_status in ('requested', 'processed', 'failed'));

alter table public.duty_payments drop constraint if exists duty_payments_status_check;
alter table public.duty_payments add constraint duty_payments_status_check
  check (status in ('created', 'paid', 'failed', 'void'));

-- Called by verify-payment / razorpay-webhook (service role) once Razorpay's
-- signature checks out. Idempotent: a second call for the same order returns the
-- row unchanged. Returns status 'void' when the money cannot be applied to the
-- duty; the caller then refunds it.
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
     or exists (select 1 from duty_payments where duty_id = d.id and status = 'paid' and id <> pay.id) then
    update duty_payments
       set status = 'void', razorpay_payment_id = p_payment_id, paid_at = now(), outcome = 'refunded'
     where id = pay.id
    returning * into pay;
    perform private.notify_hospital(d, 'Payment will be refunded',
      format('We received Rs.%s for the %s duty on %s, but this duty was already paid for or had closed. The full amount will be refunded to your original payment method within 5–7 working days.',
             to_char(pay.amount_paise / 100.0, 'FM99,99,999'), d.qualification, to_char(d.date, 'DD Mon YYYY')));
    return pay;
  end if;

  -- The hospital has 24 hours to choose, or until the duty starts if sooner.
  update duty_payments
     set status = 'paid', razorpay_payment_id = p_payment_id, paid_at = now(),
         decision_deadline = least(now() + interval '24 hours', lower(private.duty_period(d)))
   where id = pay.id
  returning * into pay;

  perform private.notify_hospital(d, '💳 Payment received',
    format('Thank you. Rs.%s received for the %s duty on %s. Review the applicants and select one before %s.',
           to_char(pay.amount_paise / 100.0, 'FM99,99,999'), d.qualification, to_char(d.date, 'DD Mon YYYY'),
           to_char(pay.decision_deadline at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI AM')));
  return pay;
end $$;

-- Claims the right to call Razorpay's refund API for one payment, so two callers
-- (verify-payment and the webhook, or a double-clicked retry) never both refund.
-- Returns no row when the payment is not due a cash refund or one is under way.
create or replace function public.begin_refund(p_payment_id uuid)
returns setof public.duty_payments
language sql security definer set search_path = public as $$
  update duty_payments
     set refund_status = 'requested', refund_error = null
   where id = p_payment_id
     and outcome = 'refunded'
     and razorpay_payment_id is not null
     and razorpay_payment_id <> 'credit'
     and (refund_status is null or refund_status = 'failed')
  returning *;
$$;

-- Records what Razorpay said about a refund (from the refund call or the webhook).
create or replace function public.record_refund(p_payment_id uuid, p_refund_id text, p_status text, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  pay duty_payments;
begin
  update duty_payments
     set razorpay_refund_id = coalesce(p_refund_id, razorpay_refund_id),
         refund_status = p_status,
         refund_error = p_error,
         refunded_at = case when p_status = 'processed' then coalesce(refunded_at, now()) else refunded_at end
   where id = p_payment_id
  returning * into pay;

  if p_status = 'failed' then
    insert into notifications (user_id, title, message)
    select ad.id, '⚠️ Razorpay refund failed',
           format('The refund of Rs.%s (payment %s) failed: %s. Retry it from Admin → Refund Reviews or the Razorpay dashboard.',
                  to_char(pay.amount_paise / 100.0, 'FM99,99,999'), pay.razorpay_payment_id, coalesce(p_error, 'no reason given'))
      from admins ad;
  end if;
end $$;

-- Webhook lookup: a Razorpay refund id back to our payment row.
create or replace function public.record_refund_by_razorpay_id(p_razorpay_payment_id text, p_refund_id text, p_status text, p_error text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
begin
  select id into pid from duty_payments where razorpay_payment_id = p_razorpay_payment_id;
  if pid is null then return; end if;
  -- A late 'failed' never overwrites a refund already confirmed as processed.
  if p_status = 'failed' and exists (select 1 from duty_payments where id = pid and refund_status = 'processed') then
    return;
  end if;
  perform public.record_refund(pid, p_refund_id, p_status, p_error);
end $$;

-- Admin decision. Approve: 'credit' adds hospital credit now; 'refund' marks the
-- payment for a cash refund, which the issue-refund function sends through Razorpay.
create or replace function public.resolve_refund_claim(p_claim_id uuid, p_approve boolean, p_resolution text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c refund_claims;
  pay duty_payments;
  d locum_duties;
begin
  if not is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into c from refund_claims where id = p_claim_id for update;
  if not found or c.status <> 'open' then raise exception 'Claim not found or already resolved'; end if;
  if p_approve and p_resolution not in ('refund', 'credit') then raise exception 'Choose refund or credit'; end if;
  if length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Add a note explaining the decision'; end if;

  select * into pay from duty_payments where id = c.payment_id for update;
  select * into d from locum_duties where id = c.duty_id;

  if p_approve and p_resolution = 'refund' and pay.razorpay_payment_id = 'credit' then
    raise exception 'This fee was paid with LOCUM credit, so it can only be returned as credit';
  end if;

  update refund_claims
     set status = case when p_approve then 'approved' else 'rejected' end,
         resolution = case when p_approve then p_resolution end,
         admin_note = trim(p_note), resolved_at = now(), resolved_by = auth.uid()
   where id = c.id;

  if p_approve and p_resolution = 'credit' then
    update duty_payments set outcome = 'credited' where id = pay.id;
    insert into hospital_credits (hospital_id, amount_paise, reason, source_payment_id)
    values (c.hospital_id, pay.amount_paise,
            format('Refund review approved for the %s duty on %s', d.qualification, to_char(d.date, 'DD Mon YYYY')), pay.id);
  elsif p_approve then
    update duty_payments set outcome = 'refunded' where id = pay.id;
  else
    update duty_payments set outcome = 'forfeited' where id = pay.id;
  end if;

  perform private.notify_hospital(d,
    case when p_approve then '✅ Refund review approved' else 'Refund review outcome' end,
    case
      when p_approve and p_resolution = 'credit' then
        format('Rs.%s has been added as credit for your next booking. Note from LOCUM: %s', to_char(pay.amount_paise / 100.0, 'FM99,99,999'), trim(p_note))
      when p_approve then
        format('Rs.%s will be refunded to your original payment method within 5–7 working days. Note from LOCUM: %s', to_char(pay.amount_paise / 100.0, 'FM99,99,999'), trim(p_note))
      else
        format('After reviewing the applicants'' credentials, the platform fee for the %s duty on %s is non-refundable. Note from LOCUM: %s', d.qualification, to_char(d.date, 'DD Mon YYYY'), trim(p_note))
    end);
end $$;

-- Admin list now also carries each payment's refund progress.
drop function if exists public.get_refund_claims(text);
create function public.get_refund_claims(p_status text default 'open')
returns table (
  claim_id uuid, status text, created_at timestamptz, hospital_name text,
  duty_id uuid, qualification text, duty_date date, amount_paise integer,
  applicant_count integer, reasons jsonb, applicants jsonb, resolution text, admin_note text,
  refund_status text, refund_error text, razorpay_refund_id text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
  select c.id, c.status, c.created_at, h.hospital_name, d.id, d.qualification, d.date,
         p.amount_paise, c.applicant_count, c.reasons,
         (select jsonb_agg(jsonb_build_object(
                   'application_id', a.id, 'name', pr.first_name || ' ' || pr.last_name,
                   'provider_type', pr.provider_type, 'qualifications', private.qualifications_of(pr),
                   'experience', pr.experience, 'registration_number', pr.registration_number,
                   'registration_council', pr.registration_council,
                   'certificates', private.certificates_of(pr), 'flagged', pr.flagged))
            from duty_applications a join private.providers pr on pr.id = a.provider_id
           where a.duty_id = d.id and a.status = 'not_selected'),
         c.resolution, c.admin_note,
         p.refund_status, p.refund_error, p.razorpay_refund_id
    from refund_claims c
    join locum_duties d on d.id = c.duty_id
    join duty_payments p on p.id = c.payment_id
    join hospitals h on h.id = c.hospital_id
   where p_status is null or c.status = p_status
   order by c.created_at;
end $$;

revoke execute on function
  public.record_duty_payment(text, text), public.begin_refund(uuid),
  public.record_refund(uuid, text, text, text), public.record_refund_by_razorpay_id(text, text, text, text)
  from public, anon, authenticated;
grant execute on function
  public.record_duty_payment(text, text), public.begin_refund(uuid),
  public.record_refund(uuid, text, text, text), public.record_refund_by_razorpay_id(text, text, text, text)
  to service_role;

revoke execute on function public.resolve_refund_claim(uuid, boolean, text, text), public.get_refund_claims(text) from public, anon;
grant execute on function public.resolve_refund_claim(uuid, boolean, text, text), public.get_refund_claims(text) to authenticated;
