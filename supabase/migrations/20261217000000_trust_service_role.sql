-- The column guards (private.protect_columns) blocked LOCUM's own server
-- functions, which connect with the service-role key. First-time department
-- sign-in failed with "You cannot change auth_user_id" because department-login
-- links the department to its hidden auth user.
--
-- The service role already bypasses row-level security, so trusting it here
-- grants nothing new. auth.role() reads the caller's JWT, so it is correct even
-- inside these security-definer functions (current_user would be the owner).

create or replace function private.is_trusted() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(current_setting('locum.trusted', true), '') = 'on'
      or coalesce(auth.role(), '') = 'service_role'
      or public.is_admin();
$$;
