-- Hospitals (and the department that posted it) can cancel an open, unpaid duty.
--
-- A cancelled duty is kept, not deleted: if a Razorpay payment for it completes
-- afterwards, record_duty_payment sees the duty is no longer open, marks the
-- payment 'void' and it is refunded automatically. Deleting the row would leave
-- such a payment with nothing to attach to.

-- Allow the new 'cancelled' status if the table has a status check.
do $$
declare
  con text;
  vals text;
begin
  select c.conname into con
    from pg_constraint c
   where c.conrelid = 'public.locum_duties'::regclass and c.contype = 'c'
     and pg_get_constraintdef(c.oid) ilike '%booking_status%';
  if con is not null then
    select string_agg(quote_literal(v), ', ') into vals from (
      select distinct booking_status as v from public.locum_duties where booking_status is not null
      union select unnest(array['open', 'locked', 'confirmed', 'expired', 'completed', 'cancelled'])
    ) s;
    execute format('alter table public.locum_duties drop constraint %I', con);
    execute format('alter table public.locum_duties add constraint %I check (booking_status in (%s))', con, vals);
  end if;
end $$;

create or replace function public.cancel_duty(p_duty_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  d locum_duties;
  my_dept uuid;
begin
  select * into d from locum_duties where id = p_duty_id for update;
  if not found or d.hospital_id is distinct from my_hospital_id() then
    raise exception 'Duty not found' using errcode = '42501';
  end if;
  -- A department may cancel only the duties it posted; the main account, any.
  if auth.uid() is distinct from d.hospital_id then
    select id into my_dept from hospital_departments where auth_user_id = auth.uid();
    if my_dept is null or my_dept is distinct from d.department_id then
      raise exception 'Only your hospital''s main account can cancel this duty' using errcode = '42501';
    end if;
  end if;

  if d.booking_status <> 'open' then
    raise exception 'Only open duties can be cancelled. Once a professional is confirmed, neither side can cancel.';
  end if;
  if exists (select 1 from duty_payments where duty_id = d.id and status = 'paid') then
    raise exception 'This duty''s fee has been paid, so it can''t be cancelled. To close it, reject the applicants and request a refund review.';
  end if;

  perform private.trust_this_transaction();
  update locum_duties set booking_status = 'cancelled' where id = d.id;
  update duty_applications set status = 'not_selected', updated_at = now()
   where duty_id = d.id and status = 'applied';

  insert into notifications (user_id, title, message)
  select a.provider_id, 'Duty withdrawn',
         format('The hospital has withdrawn the %s duty in %s on %s. You don''t need to do anything.',
                d.qualification, coalesce(d.area, 'Bangalore'), to_char(d.date, 'DD Mon YYYY'))
    from duty_applications a
   where a.duty_id = d.id and a.status = 'not_selected';
end $$;

revoke execute on function public.cancel_duty(uuid) from public, anon;
grant execute on function public.cancel_duty(uuid) to authenticated;
