-- Fee model: the hospital's posted amount is the total. LOCUM's platform fee is
-- 20% of it (GST inclusive, paid upfront); the professional is shown and paid
-- the remaining 80%, stored as doctor_pay. Professionals never see the split.

create or replace function private.set_duty_fee() returns trigger
language plpgsql as $$
begin
  new.gross_pay := coalesce(new.gross_pay, new.pay);
  new.platform_fee := round(coalesce(new.gross_pay, 0) * 0.2);
  new.gst_on_fee := new.platform_fee - round(new.platform_fee / 1.18);
  new.doctor_pay := coalesce(new.gross_pay, 0) - new.platform_fee;
  return new;
end $$;

drop trigger if exists set_duty_fee on public.locum_duties;
create trigger set_duty_fee before insert or update of pay, gross_pay, platform_fee, gst_on_fee, doctor_pay
  on public.locum_duties for each row execute function private.set_duty_fee();

-- Existing duties: professional's pay = posted total minus the fee.
do $$
begin
  perform private.trust_this_transaction();
  update public.locum_duties
     set doctor_pay = coalesce(gross_pay, pay, 0) - round(coalesce(gross_pay, pay, 0) * 0.2)
   where doctor_pay is distinct from coalesce(gross_pay, pay, 0) - round(coalesce(gross_pay, pay, 0) * 0.2);
end $$;

-- The Applied tab shows the professional's pay, not the posted total.
create or replace function public.get_my_applications()
returns table (
  application_id uuid, status text, applied_at timestamptz, offered_at timestamptz,
  duty_id uuid, date date, start_time text, end_time text, qualification text, duty_type text,
  area text, pay numeric, notes text, duty_status text, starts_at timestamptz, pick_by timestamptz,
  cover_open boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.status, a.created_at, a.offered_at,
         d.id, d.date, d.start_time, d.end_time, d.qualification, d.duty_type,
         d.area, coalesce(d.doctor_pay, round(coalesce(d.gross_pay, d.pay, 0) * 0.8)), d.notes, d.booking_status,
         lower(private.duty_period(d)), private.selection_cutoff(d),
         exists (select 1 from cover_requests cr where cr.duty_id = d.id and cr.status = 'open')
    from duty_applications a
    join locum_duties d on d.id = a.duty_id
   where a.provider_id = auth.uid()
     and a.status in ('applied', 'offered', 'declined', 'not_selected')
     and coalesce(d.booking_status, 'open') <> 'cancelled'
     -- Duties you're booked on (e.g. taken as cover) belong under Confirmed.
     and d.booked_by is distinct from auth.uid()
     -- A duty you handed over through a cover request is no longer yours to track here.
     and not exists (select 1 from cover_requests cr
                      where cr.duty_id = d.id and cr.requesting_doctor_id = auth.uid()
                        and cr.status = 'filled')
   order by lower(private.duty_period(d)) desc;
$$;
