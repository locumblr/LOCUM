-- LOCUM-specific invoice prefixes, since AK Tech's GSTIN is shared with its
-- other products and numbers must never repeat under one GSTIN.
--   Tax invoice: LCM/26-27/00001    (15 characters)
--   Credit note: LCMCN/26-27/0001   (16 characters, the GST maximum)
-- issue_tax_document still asks for 'INV' / 'CN'; they are mapped here.
create or replace function private.next_invoice_no(p_prefix text) returns text
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  fy_start integer := case when extract(month from today) >= 4 then extract(year from today)::int
                           else extract(year from today)::int - 1 end;
  prefix text := case p_prefix when 'INV' then 'LCM' when 'CN' then 'LCMCN' else p_prefix end;
  digits integer := case when p_prefix = 'CN' then 4 else 5 end;
  series text := format('%s/%s-%s', prefix, lpad((fy_start % 100)::text, 2, '0'), lpad(((fy_start + 1) % 100)::text, 2, '0'));
  n integer;
begin
  insert into invoice_counters (series, last_no) values (series, 1)
  on conflict (series) do update set last_no = invoice_counters.last_no + 1
  returning last_no into n;
  return format('%s/%s', series, lpad(n::text, digits, '0'));
end $$;

revoke execute on function private.next_invoice_no(text) from public, anon, authenticated;

-- Should be empty: any invoice issued before this change used the old INV/ prefix.
select invoice_no, kind, issued_at from public.tax_invoices order by issued_at;
