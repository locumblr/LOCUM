-- After a cover is confirmed, the professional who asked for cover no longer
-- sees that duty under Applied (their original application stayed on file as
-- not_selected/selected), and a professional booked on a duty (for example as
-- cover) sees it only under Confirmed, not also under Applied.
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
     -- Duties you're booked on (e.g. taken as cover) belong under Confirmed.
     and d.booked_by is distinct from auth.uid()
     -- A duty you handed over through a cover request is no longer yours to track here.
     and not exists (select 1 from cover_requests cr
                      where cr.duty_id = d.id and cr.requesting_doctor_id = auth.uid()
                        and cr.status = 'filled')
   order by lower(private.duty_period(d)) desc;
$$;
