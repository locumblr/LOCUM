-- Hospitals (and departments) could not change a department password after the
-- RLS lockdown: "You cannot change password_hash". The function checks who is
-- calling itself, so it marks the transaction trusted before writing.

create or replace function public.set_department_password(p_department_id uuid, p_new_password text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if length(coalesce(p_new_password, '')) < 6 then
    raise exception 'Password must be at least 6 characters';
  end if;
  if not exists (
    select 1 from hospital_departments
     where id = p_department_id
       and (auth_user_id = auth.uid() or hospital_id = auth.uid() or is_admin())
  ) then
    raise exception 'Department not found' using errcode = '42501';
  end if;

  perform private.trust_this_transaction();
  update hospital_departments
     set password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
         password = null
   where id = p_department_id;
end $$;

revoke execute on function public.set_department_password(uuid, text) from public, anon;
grant execute on function public.set_department_password(uuid, text) to authenticated;
