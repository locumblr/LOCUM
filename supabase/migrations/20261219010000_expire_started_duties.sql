-- Open duties whose start time has passed without a paid booking close
-- automatically (checked every 10 minutes), and the hospital is told why:
--   * nobody applied → the request expired; a gentle note on revising the pay
--   * people applied but the fee wasn't paid → it expired unfilled
-- (Paid duties are handled by process_payment_deadlines: the fee is forfeited.)

create or replace function public.expire_started_duties() returns integer
language plpgsql security definer set search_path = public as $$
declare
  d locum_duties;
  n_apps integer;
  n integer := 0;
begin
  perform private.trust_this_transaction();
  for d in
    select * from locum_duties x
     where coalesce(x.booking_status, 'open') = 'open'
       and not coalesce(x.completed, false)
       and lower(private.duty_period(x)) <= now()
       and not exists (select 1 from duty_payments p where p.duty_id = x.id and p.status = 'paid')
     for update skip locked
  loop
    select count(*) into n_apps from duty_applications
     where duty_id = d.id and status in ('applied', 'offered');

    update locum_duties set booking_status = 'expired' where id = d.id;
    update duty_applications set status = 'not_selected', updated_at = now()
     where duty_id = d.id and status in ('applied', 'offered');

    if n_apps = 0 then
      perform private.notify_hospital(d, '⌛ Locum request expired',
        format('Your %s duty on %s at %s received no applications before it was due to start, so it has been closed. '
               || 'Tip: duties offering a more competitive fee usually attract professionals faster, so you may want to revisit the pay when you post your next request.',
               d.qualification, to_char(d.date, 'DD Mon YYYY'), d.start_time));
    else
      perform private.notify_hospital(d, '⌛ Duty expired unfilled',
        format('%s %s applied for your %s duty on %s, but the platform fee was not paid before the duty started, so it has been closed. '
               || 'Next time, pay the fee early to review applicants and confirm someone in good time.',
               n_apps, case when n_apps = 1 then 'professional' else 'professionals' end,
               d.qualification, to_char(d.date, 'DD Mon YYYY')));
      insert into notifications (user_id, title, message)
      select a.provider_id, 'Duty closed',
             format('The %s duty on %s has closed without a booking.', d.qualification, to_char(d.date, 'DD Mon YYYY'))
        from duty_applications a where a.duty_id = d.id and a.status = 'not_selected';
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function public.expire_started_duties() from public, anon, authenticated;
grant execute on function public.expire_started_duties() to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'expire-started-duties';
select cron.schedule('expire-started-duties', '*/10 * * * *', 'select public.expire_started_duties()');

-- Close everything already overdue now; shows how many were closed.
select public.expire_started_duties() as duties_closed;
