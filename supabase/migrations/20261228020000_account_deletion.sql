-- Self-service account deletion (required by Google Play and the App Store).
-- Called only by the delete-account edge function (service role), which then
-- removes the user's documents from storage and permanently disables the login.
--
-- Rows are anonymised rather than deleted: hospitals keep an anonymous duty
-- history and tax invoices keep their own buyer snapshot (GST requires them to
-- be retained). Personal details, documents, notifications and push
-- subscriptions are erased.
--
-- Returns {storage_paths: text[], auth_user_ids: uuid[]}. Safe to call again
-- for an account that is already deleted (the edge function retries this way).

create or replace function public.prepare_account_deletion(p_user uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  kind text;
  already boolean := false;
  n integer;
  paths text[] := '{}';
  ids uuid[] := array[p_user];
  tomb text := 'deleted-' || p_user || '@deleted.invalid';
begin
  if exists (select 1 from admins where id = p_user) then
    raise exception 'Admin accounts can''t be deleted from the app.';
  end if;
  if exists (select 1 from hospital_departments where auth_user_id = p_user) then
    raise exception 'Department logins are managed by your hospital''s main account.';
  end if;

  select k into kind from (
    select 'doctor' k from doctors where id = p_user
    union all select 'nurse' from nurses where id = p_user
    union all select 'technician' from technicians where id = p_user
    union all select 'hospital' from hospitals where id = p_user
  ) x limit 1;
  if kind is null then raise exception 'Account not found.'; end if;

  already := case kind
    when 'doctor' then (select status = 'deleted' from doctors where id = p_user)
    when 'nurse' then (select status = 'deleted' from nurses where id = p_user)
    when 'technician' then (select status = 'deleted' from technicians where id = p_user)
    else (select status = 'deleted' from hospitals where id = p_user) end;

  perform private.trust_this_transaction();

  if kind = 'hospital' then
    if not already then
      select count(*) into n from locum_duties d
       where d.hospital_id = p_user and d.booking_status in ('locked', 'confirmed')
         and upper(private.duty_period(d)) > now();
      if n > 0 then
        raise exception 'You have % booked duty(s) that haven''t finished yet. You can delete your account once they are over.', n;
      end if;
      select count(*) into n from locum_duties d
       where d.hospital_id = p_user and d.booking_status = 'open'
         and lower(private.duty_period(d)) > now()
         and exists (select 1 from duty_payments p where p.duty_id = d.id and p.status = 'paid');
      if n > 0 then
        raise exception 'You have paid the fee for % open duty(s). Select an applicant or ask for a refund review first.', n;
      end if;
      if exists (select 1 from refund_claims where hospital_id = p_user and status = 'open')
         or exists (select 1 from duty_payments where hospital_id = p_user and refund_status = 'requested') then
        raise exception 'A refund review or refund is still in progress. You can delete your account once it is settled.';
      end if;

      -- Close open, unpaid duties and tell their applicants.
      insert into notifications (user_id, title, message)
      select a.provider_id, 'Duty closed',
             format('The %s duty on %s has closed without a selection.', d.qualification, to_char(d.date, 'DD Mon YYYY'))
        from duty_applications a join locum_duties d on d.id = a.duty_id
       where d.hospital_id = p_user and d.booking_status = 'open' and a.status in ('applied', 'offered');
      update duty_applications a set status = 'not_selected', updated_at = now()
        from locum_duties d
       where d.id = a.duty_id and d.hospital_id = p_user and d.booking_status = 'open'
         and a.status in ('applied', 'offered');
      update locum_duties set booking_status = 'cancelled'
       where hospital_id = p_user and booking_status = 'open';

      -- Unused LOCUM credit can't be withdrawn as cash, so it lapses.
      update hospital_credits set used_at = now() where hospital_id = p_user and used_at is null;
    end if;

    select coalesce(array_agg(auth_user_id) filter (where auth_user_id is not null), '{}') || ids into ids
      from hospital_departments where hospital_id = p_user;
    update hospital_departments
       set password = null, password_hash = null, department_code = 'DELETED-' || left(id::text, 8)
     where hospital_id = p_user;

    select array_remove(array[document_url], null) into paths from hospitals where id = p_user;
    update hospitals
       set hospital_name = 'Deleted hospital', email = tomb, phone = null, address = null,
           registration_number = null, contact_person = null, document_url = null, gstin = null,
           status = 'deleted'
     where id = p_user;
  else
    if not already then
      select count(*) into n from locum_duties d
       where d.booked_by = p_user and d.booking_status in ('locked', 'confirmed')
         and upper(private.duty_period(d)) > now();
      if n > 0 then
        raise exception 'You are booked on % duty(s) that haven''t finished yet. Complete them, or have the hospital confirm a cover, before deleting your account.', n;
      end if;
      update duty_applications set status = 'withdrawn', updated_at = now()
       where provider_id = p_user and status in ('applied', 'offered');
      update cover_applications set status = 'withdrawn', updated_at = now()
       where provider_id = p_user and status = 'applied';
    end if;

    select private.certificates_of(pr) into paths from private.providers pr where pr.id = p_user;
    paths := coalesce(paths, '{}');

    if kind = 'doctor' then
      update doctors
         set first_name = 'Deleted', last_name = 'user', email = tomb, phone = null, id_number = null,
             nmc_registration_number = null, state_medical_council = null, document_url = null,
             additional_qualifications = '{}', status = 'deleted'
       where id = p_user;
    elsif kind = 'nurse' then
      update nurses
         set first_name = 'Deleted', last_name = 'user', email = tomb, phone = null,
             registration_number = null, state_nursing_council = null, document_url = null,
             additional_qualifications = '{}', status = 'deleted'
       where id = p_user;
    else
      update technicians
         set first_name = 'Deleted', last_name = 'user', email = tomb, phone = null,
             registration_number = null, document_url = null, status = 'deleted'
       where id = p_user;
    end if;
  end if;

  delete from notifications where user_id = any(ids);
  delete from web_push_subscriptions where user_id = any(ids);
  delete from push_subscriptions where doctor_id = p_user;

  return jsonb_build_object('kind', kind, 'storage_paths', to_jsonb(paths), 'auth_user_ids', to_jsonb(ids));
end $$;

revoke execute on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;
