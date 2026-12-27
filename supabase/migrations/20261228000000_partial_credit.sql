-- Partial credit: a hospital whose LOCUM credit doesn't cover a fee can use all
-- of it and pay the rest through Razorpay. One duty_payments row holds the full
-- fee (amount_paise, which the tax invoice uses) and the part covered by credit
-- (credit_paise); Razorpay is charged amount_paise - credit_paise.
-- The credit is only taken when the Razorpay payment is recorded, so an
-- abandoned checkout never ties it up.

alter table public.duty_payments add column if not exists credit_paise integer not null default 0;

create or replace function public.record_duty_payment(p_order_id text, p_payment_id text)
returns public.duty_payments
language plpgsql security definer set search_path = public as $$
declare
  pay duty_payments;
  d locum_duties;
  balance integer;
  void_reason text;
begin
  select * into pay from duty_payments where razorpay_order_id = p_order_id for update;
  if not found then raise exception 'Unknown order %', p_order_id; end if;
  if pay.status in ('paid', 'void') then return pay; end if;

  select * into d from locum_duties where id = pay.duty_id for update;

  if d.booking_status <> 'open'
     or lower(private.duty_period(d)) <= now()
     or exists (select 1 from duty_payments where duty_id = d.id and status = 'paid' and id <> pay.id) then
    void_reason := 'this duty had already started, closed or been paid for';
  elsif pay.credit_paise > 0 then
    perform 1 from hospital_credits where hospital_id = pay.hospital_id and used_at is null for update;
    select coalesce(sum(amount_paise), 0) into balance
      from hospital_credits where hospital_id = pay.hospital_id and used_at is null;
    if balance < pay.credit_paise then
      void_reason := 'the LOCUM credit it relied on had already been used';
    end if;
  end if;

  if void_reason is not null then
    -- Only the Razorpay part is refunded; credit is untouched because it was never taken.
    update duty_payments
       set status = 'void', razorpay_payment_id = p_payment_id, paid_at = now(), outcome = 'refunded'
     where id = pay.id
    returning * into pay;
    perform private.notify_hospital(d, 'Payment will be refunded',
      format('We received Rs.%s for the %s duty on %s, but %s. The full amount will be refunded to your original payment method within 5–7 working days.',
             to_char((pay.amount_paise - pay.credit_paise) / 100.0, 'FM99,99,999'), d.qualification,
             to_char(d.date, 'DD Mon YYYY'), void_reason));
    return pay;
  end if;

  if pay.credit_paise > 0 then
    update hospital_credits set used_at = now(), used_on_duty_id = d.id
     where hospital_id = pay.hospital_id and used_at is null;
    if balance > pay.credit_paise then
      insert into hospital_credits (hospital_id, amount_paise, reason)
      values (pay.hospital_id, balance - pay.credit_paise, 'Credit remaining after paying for a duty');
    end if;
  end if;

  update duty_payments
     set status = 'paid', razorpay_payment_id = p_payment_id, paid_at = now(),
         decision_deadline = lower(private.duty_period(d))
   where id = pay.id
  returning * into pay;

  perform private.notify_hospital(d, '💳 Payment received',
    format('Thank you. Rs.%s received for the %s duty on %s%s. Review the applicants and select one before %s. Until then the doctor you pick must attend; after that they may decline a last-minute request.',
           to_char(pay.amount_paise / 100.0, 'FM99,99,999'), d.qualification, to_char(d.date, 'DD Mon YYYY'),
           case when pay.credit_paise > 0
                then format(' (Rs.%s from your LOCUM credit)', to_char(pay.credit_paise / 100.0, 'FM99,99,999')) else '' end,
           to_char(private.selection_cutoff(d) at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI AM')));
  return pay;
end $$;

-- An approved cash refund returns the Razorpay part to the card/UPI and the
-- credit part back to LOCUM credit.
create or replace function public.resolve_refund_claim(p_claim_id uuid, p_approve boolean, p_resolution text, p_note text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  c refund_claims;
  pay duty_payments;
  d locum_duties;
  cash integer;
begin
  if not is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into c from refund_claims where id = p_claim_id for update;
  if not found or c.status <> 'open' then raise exception 'Claim not found or already resolved'; end if;
  if p_approve and p_resolution not in ('refund', 'credit') then raise exception 'Choose refund or credit'; end if;
  if length(trim(coalesce(p_note, ''))) = 0 then raise exception 'Add a note explaining the decision'; end if;

  select * into pay from duty_payments where id = c.payment_id for update;
  select * into d from locum_duties where id = c.duty_id;
  cash := pay.amount_paise - pay.credit_paise;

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
    if pay.credit_paise > 0 then
      insert into hospital_credits (hospital_id, amount_paise, reason, source_payment_id)
      values (c.hospital_id, pay.credit_paise,
              format('Credit part of the refunded fee for the %s duty on %s', d.qualification, to_char(d.date, 'DD Mon YYYY')), pay.id);
    end if;
  else
    update duty_payments set outcome = 'forfeited' where id = pay.id;
  end if;

  perform private.notify_hospital(d,
    case when p_approve then '✅ Refund review approved' else 'Refund review outcome' end,
    case
      when p_approve and p_resolution = 'credit' then
        format('Rs.%s has been added as credit for your next booking. Note from LOCUM: %s', to_char(pay.amount_paise / 100.0, 'FM99,99,999'), trim(p_note))
      when p_approve and pay.credit_paise > 0 then
        format('Rs.%s will be refunded to your original payment method within 5–7 working days, and the Rs.%s you paid from LOCUM credit is back in your credit. Note from LOCUM: %s',
               to_char(cash / 100.0, 'FM99,99,999'), to_char(pay.credit_paise / 100.0, 'FM99,99,999'), trim(p_note))
      when p_approve then
        format('Rs.%s will be refunded to your original payment method within 5–7 working days. Note from LOCUM: %s', to_char(pay.amount_paise / 100.0, 'FM99,99,999'), trim(p_note))
      else
        format('After reviewing the applicants'' credentials, the platform fee for the %s duty on %s is non-refundable. Note from LOCUM: %s', d.qualification, to_char(d.date, 'DD Mon YYYY'), trim(p_note))
    end);
end $$;

-- Refund-failed alerts quote the Razorpay part only.
create or replace function public.record_refund(p_payment_id uuid, p_refund_id text, p_status text, p_error text default null)
returns void
language plpgsql security definer set search_path = public as $$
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
                  to_char((pay.amount_paise - pay.credit_paise) / 100.0, 'FM99,99,999'), pay.razorpay_payment_id, coalesce(p_error, 'no reason given'))
      from admins ad;
  end if;
end $$;
