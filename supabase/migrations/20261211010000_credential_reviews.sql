-- Credential reviews: the admin screens professionals' certificates at their own
-- pace. This never affects whether an account is active.
--
--   pending          → waiting for the admin (every existing and new profile starts here)
--   update_requested → admin asked for a new/clearer document; note says what
--   reviewed         → admin has checked the documents
--
-- Any change to a degree, registration detail or certificate puts the profile
-- back to 'pending', whatever page or API made the change.

-- Columns that hold credentials. Missing columns (e.g. technicians have no
-- council) read as null on both sides and never count as a change.
create or replace function private.reset_credential_review() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  col text;
begin
  foreach col in array array[
    'qualification', 'additional_qualifications', 'document_url',
    'nmc_registration_number', 'state_medical_council',
    'registration_number', 'state_nursing_council'
  ] loop
    if (to_jsonb(new) -> col) is distinct from (to_jsonb(old) -> col) then
      new.credential_review_status := 'pending';
      new.credentials_updated_at := now();
      return new;
    end if;
  end loop;
  return new;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['doctors', 'nurses', 'technicians'] loop
    execute format($f$
      alter table public.%1$I
        add column if not exists credential_review_status text not null default 'pending',
        add column if not exists credential_review_note text,
        add column if not exists credential_reviewed_at timestamptz,
        add column if not exists credential_reviewed_by uuid references auth.users(id),
        add column if not exists credentials_updated_at timestamptz not null default now();
      alter table public.%1$I drop constraint if exists %1$s_credential_review_status_check;
      alter table public.%1$I add constraint %1$s_credential_review_status_check
        check (credential_review_status in ('pending', 'update_requested', 'reviewed'));

      -- Professionals can't mark themselves reviewed.
      drop trigger if exists protect_columns on public.%1$I;
      create trigger protect_columns before update on public.%1$I
        for each row execute function private.protect_columns(
          'id', 'status', 'flagged', 'flag_reason', 'flagged_by', 'created_at',
          'credential_review_status', 'credential_review_note',
          'credential_reviewed_at', 'credential_reviewed_by', 'credentials_updated_at');

      -- Named to fire after protect_columns (triggers run in name order).
      drop trigger if exists reset_credential_review on public.%1$I;
      create trigger reset_credential_review before update on public.%1$I
        for each row execute function private.reset_credential_review();
    $f$, t);
  end loop;
end $$;

-- Admin decision on one profile.
--   p_type:   doctor | nurse | technician
--   p_action: reviewed | update_requested | pending (move back to the review list)
--   p_note:   required for update_requested; shown to the professional
create or replace function public.set_credential_review(p_type text, p_id uuid, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  tbl text := case p_type when 'doctor' then 'doctors' when 'nurse' then 'nurses' when 'technician' then 'technicians' end;
  n integer;
begin
  if not is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if tbl is null then raise exception 'Unknown profile type %', p_type; end if;
  if p_action not in ('reviewed', 'update_requested', 'pending') then raise exception 'Unknown action %', p_action; end if;
  if p_action = 'update_requested' and length(trim(coalesce(p_note, ''))) < 5 then
    raise exception 'Write a message saying what needs updating';
  end if;

  execute format(
    'update public.%I set credential_review_status = $1, credential_review_note = $2,
            credential_reviewed_at = case when $1 = ''pending'' then credential_reviewed_at else now() end,
            credential_reviewed_by = case when $1 = ''pending'' then credential_reviewed_by else auth.uid() end
      where id = $3', tbl)
  using p_action, case when p_action = 'update_requested' then trim(p_note) end, p_id;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Profile not found'; end if;

  if p_action = 'update_requested' then
    insert into notifications (user_id, title, message)
    values (p_id, '📄 Please update your documents',
            'LOCUM reviewed your credentials and needs an update: ' || trim(p_note) ||
            ' Upload the new document from My Profile → Qualification.');
  end if;
end $$;

revoke execute on function public.set_credential_review(text, uuid, text, text) from public, anon;
grant execute on function public.set_credential_review(text, uuid, text, text) to authenticated;
