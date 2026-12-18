-- GST tax invoices and credit notes for platform fees.
--
-- * Every fee that becomes 'paid' (Razorpay or hospital credit) gets a tax invoice
--   with a consecutive number per financial year: INV/26-27/00001.
-- * When that fee is later refunded in cash (refund processed) or turned into
--   hospital credit, a credit note reverses it: CN/26-27/00001.
-- * The buyer's name, address, GSTIN and place of supply are copied onto the
--   invoice when it is issued, so later profile edits never change an invoice.
-- * The fee is GST-inclusive: taxable value = total / 1.18. Same state as the
--   supplier (Karnataka, 29) → CGST 9% + SGST 9%; any other state → IGST 18%.
-- Issued by a trigger on duty_payments, so no payment function had to change.
-- Payments made before this migration are not invoiced.

-- Hospital billing details (optional GSTIN; state for place of supply).
alter table public.hospitals
  add column if not exists gstin text,
  add column if not exists billing_state_code text not null default '29';

alter table public.hospitals drop constraint if exists hospitals_gstin_check;
alter table public.hospitals add constraint hospitals_gstin_check
  check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$');
alter table public.hospitals drop constraint if exists hospitals_billing_state_code_check;
alter table public.hospitals add constraint hospitals_billing_state_code_check
  check (billing_state_code ~ '^[0-9]{2}$');

create table if not exists public.invoice_counters (
  series text primary key,          -- e.g. 'INV/26-27'
  last_no integer not null default 0
);

create table if not exists public.tax_invoices (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('invoice', 'credit_note')),
  invoice_no text not null unique,
  issued_at timestamptz not null default now(),
  payment_id uuid not null references public.duty_payments(id) on delete restrict,
  hospital_id uuid not null references public.hospitals(id) on delete restrict,
  duty_id uuid not null references public.locum_duties(id) on delete restrict,
  ref_invoice_no text,              -- credit note → the invoice it reverses
  reason text,                      -- credit note reason
  buyer_name text not null,
  buyer_address text,
  buyer_gstin text,
  place_of_supply text not null,    -- 2-digit state code
  description text not null,
  sac text not null default '998599',
  total_paise integer not null,
  taxable_paise integer not null,
  cgst_paise integer not null default 0,
  sgst_paise integer not null default 0,
  igst_paise integer not null default 0,
  payment_ref text,                 -- Razorpay payment id or 'credit'
  unique (payment_id, kind)
);
create index if not exists tax_invoices_hospital_idx on public.tax_invoices (hospital_id, issued_at desc);

alter table public.invoice_counters enable row level security;
alter table public.tax_invoices enable row level security;
revoke all on public.invoice_counters, public.tax_invoices from anon, authenticated;
grant select on public.tax_invoices to authenticated;
drop policy if exists "Own invoices or admin" on public.tax_invoices;
create policy "Own invoices or admin" on public.tax_invoices
  for select to authenticated using (hospital_id = public.my_hospital_id() or public.is_admin());

-- Next number in a series, e.g. private.next_invoice_no('INV') → 'INV/26-27/00001'.
-- Financial year runs April–March, India time.
create or replace function private.next_invoice_no(p_prefix text) returns text
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  fy_start integer := case when extract(month from today) >= 4 then extract(year from today)::int
                           else extract(year from today)::int - 1 end;
  series text := format('%s/%s-%s', p_prefix, lpad((fy_start % 100)::text, 2, '0'), lpad(((fy_start + 1) % 100)::text, 2, '0'));
  n integer;
begin
  insert into invoice_counters (series, last_no) values (series, 1)
  on conflict (series) do update set last_no = invoice_counters.last_no + 1
  returning last_no into n;
  return format('%s/%s', series, lpad(n::text, 5, '0'));
end $$;

create or replace function private.issue_tax_document(p_pay public.duty_payments, p_kind text, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  h hospitals;
  d locum_duties;
  orig tax_invoices;
  pos text;
  total integer := p_pay.amount_paise;
  taxable integer := round(p_pay.amount_paise / 1.18);
  tax integer;
  cg integer := 0; sg integer := 0; ig integer := 0;
begin
  if exists (select 1 from tax_invoices where payment_id = p_pay.id and kind = p_kind) then return; end if;

  if p_kind = 'credit_note' then
    -- Reverse the original invoice exactly; nothing to reverse if none was issued.
    select * into orig from tax_invoices where payment_id = p_pay.id and kind = 'invoice';
    if not found then return; end if;
    insert into tax_invoices (kind, invoice_no, payment_id, hospital_id, duty_id, ref_invoice_no, reason,
                              buyer_name, buyer_address, buyer_gstin, place_of_supply, description, sac,
                              total_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, payment_ref)
    values ('credit_note', private.next_invoice_no('CN'), orig.payment_id, orig.hospital_id, orig.duty_id,
            orig.invoice_no, p_reason, orig.buyer_name, orig.buyer_address, orig.buyer_gstin, orig.place_of_supply,
            orig.description, orig.sac, orig.total_paise, orig.taxable_paise, orig.cgst_paise, orig.sgst_paise,
            orig.igst_paise, orig.payment_ref);
    return;
  end if;

  select * into h from hospitals where id = p_pay.hospital_id;
  select * into d from locum_duties where id = p_pay.duty_id;
  pos := coalesce(left(h.gstin, 2), h.billing_state_code, '29');
  tax := total - taxable;
  if pos = '29' then
    cg := tax / 2;
    sg := tax - cg;
  else
    ig := tax;
  end if;

  insert into tax_invoices (kind, invoice_no, payment_id, hospital_id, duty_id,
                            buyer_name, buyer_address, buyer_gstin, place_of_supply, description,
                            total_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, payment_ref)
  values ('invoice', private.next_invoice_no('INV'), p_pay.id, p_pay.hospital_id, p_pay.duty_id,
          coalesce(h.hospital_name, 'Hospital'), h.address, h.gstin, pos,
          format('Platform service fee for locum duty booking — %s, %s', coalesce(d.qualification, 'duty'), to_char(d.date, 'DD Mon YYYY')),
          total, taxable, cg, sg, ig, p_pay.razorpay_payment_id);
end $$;

create or replace function private.tax_documents_on_payment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    perform private.issue_tax_document(new, 'invoice');
  end if;
  if new.refund_status = 'processed' and old.refund_status is distinct from 'processed' then
    perform private.issue_tax_document(new, 'credit_note', 'Fee refunded');
  end if;
  if new.outcome = 'credited' and old.outcome is distinct from 'credited' then
    perform private.issue_tax_document(new, 'credit_note', 'Fee converted to LOCUM credit');
  end if;
  return new;
end $$;

drop trigger if exists tax_documents on public.duty_payments;
create trigger tax_documents after update on public.duty_payments
  for each row execute function private.tax_documents_on_payment();

revoke execute on function private.next_invoice_no(text), private.issue_tax_document(public.duty_payments, text, text)
  from public, anon, authenticated;
