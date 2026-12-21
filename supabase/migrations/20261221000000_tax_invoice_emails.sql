-- Tax invoices and credit notes are emailed to the hospital (PDF attached) by
-- the email-tax-documents edge function. These columns record whether each
-- document has gone out, so every document is sent once.
alter table public.tax_invoices
  add column if not exists emailed_at timestamptz,
  add column if not exists email_attempts int not null default 0,
  add column if not exists email_error text;

create index if not exists tax_invoices_unsent_idx on public.tax_invoices (issued_at) where emailed_at is null;
