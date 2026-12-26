-- Paying with LOCUM credit is refused once the duty has started (card payments
-- are refused in create-payment-order and auto-refunded by record_duty_payment).
create or replace function public.pay_with_credit(p_duty_id uuid)
returns public.duty_payments
language plpgsql security definer set search_path = public as $$
declare
  d locum_duties;
  fee integer;
  balance integer;
  pay duty_payments;
begin
  select * into d from locum_duties where id = p_duty_id for update;
  if not found or d.hospital_id is distinct from auth.uid() then
    raise exception 'Only the hospital''s main account can pay' using errcode = '42501';
  end if;
  if d.booking_status <> 'open' then raise exception 'This duty is no longer open'; end if;
  if lower(private.duty_period(d)) <= now() then
    raise exception 'This duty has already started, so it can no longer be booked';
  end if;
  if exists (select 1 from duty_payments where duty_id = d.id and status = 'paid') then
    raise exception 'This duty''s fee has already been paid';
  end if;
  if not exists (select 1 from duty_applications where duty_id = d.id and status = 'applied') then
    raise exception 'You can pay once at least one professional has applied';
  end if;

  fee := round(d.platform_fee * 100);
  select coalesce(sum(amount_paise), 0) into balance
    from hospital_credits where hospital_id = d.hospital_id and used_at is null;
  if balance < fee then raise exception 'Not enough credit for this duty'; end if;

  update hospital_credits set used_at = now(), used_on_duty_id = d.id
   where hospital_id = d.hospital_id and used_at is null;
  if balance > fee then
    insert into hospital_credits (hospital_id, amount_paise, reason)
    values (d.hospital_id, balance - fee, 'Credit remaining after paying for a duty');
  end if;

  insert into duty_payments (duty_id, hospital_id, amount_paise, razorpay_order_id, status)
  values (d.id, d.hospital_id, fee, 'credit_' || d.id, 'created');
  return public.record_duty_payment('credit_' || d.id, 'credit');
end $$;
