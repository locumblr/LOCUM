-- Fix: payments failed to record with 'column reference "series" is ambiguous'
-- (the invoice-number function's variable had the same name as a column).
-- Razorpay keeps retrying the webhook, so payments made meanwhile are applied
-- automatically once this runs.
--
-- Also: money paid for a duty whose start time has already passed is now
-- refunded automatically, like a duty that has closed.

create or replace function private.next_invoice_no(p_prefix text) returns text
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  fy_start integer := case when extract(month from today) >= 4 then extract(year from today)::int
                           else extract(year from today)::int - 1 end;
  v_prefix text := case p_prefix when 'INV' then 'LCM' when 'CN' then 'LCMCN' else p_prefix end;
  v_digits integer := case when p_prefix = 'CN' then 4 else 5 end;
  v_series text := format('%s/%s-%s', v_prefix, lpad((fy_start % 100)::text, 2, '0'), lpad(((fy_start + 1) % 100)::text, 2, '0'));
  n integer;
begin
  insert into invoice_counters as c (series, last_no) values (v_series, 1)
  on conflict (series) do update set last_no = c.last_no + 1
  returning c.last_no into n;
  return format('%s/%s', v_series, lpad(n::text, v_digits, '0'));
end $$;

revoke execute on function private.next_invoice_no(text) from public, anon, authenticated;

-- Same as 20261211000000, plus: a duty that has already started cannot be paid for.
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
         decision_deadline = least(now() + interval '24 hours', lower(private.duty_period(d)))
   where id = pay.id
  returning * into pay;

  perform private.notify_hospital(d, '💳 Payment received',
    format('Thank you. Rs.%s received for the %s duty on %s. Review the applicants and select one before %s.',
           to_char(pay.amount_paise / 100.0, 'FM99,99,999'), d.qualification, to_char(d.date, 'DD Mon YYYY'),
           to_char(pay.decision_deadline at time zone 'Asia/Kolkata', 'DD Mon, HH12:MI AM')));
  return pay;
end $$;
