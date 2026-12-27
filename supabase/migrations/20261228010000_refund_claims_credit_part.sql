-- Refund reviews show how much of the fee was paid from LOCUM credit, so the
-- admin sees that a cash refund returns only the online part to the card/UPI.
drop function if exists public.get_refund_claims(text);
create function public.get_refund_claims(p_status text DEFAULT 'open'::text)
 RETURNS TABLE(claim_id uuid, status text, created_at timestamp with time zone, hospital_name text, duty_id uuid, qualification text, duty_date date, amount_paise integer, applicant_count integer, reasons jsonb, applicants jsonb, resolution text, admin_note text, refund_status text, refund_error text, razorpay_refund_id text, credit_paise integer, razorpay_payment_id text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
  select c.id, c.status, c.created_at, h.hospital_name, d.id, d.qualification, d.date,
         p.amount_paise, c.applicant_count, c.reasons,
         (select jsonb_agg(jsonb_build_object(
                   'application_id', a.id, 'name', pr.first_name || ' ' || pr.last_name,
                   'provider_type', pr.provider_type, 'qualifications', private.qualifications_of(pr),
                   'experience', pr.experience, 'registration_number', pr.registration_number,
                   'registration_council', pr.registration_council,
                   'certificates', private.certificates_of(pr), 'flagged', pr.flagged))
            from duty_applications a join private.providers pr on pr.id = a.provider_id
           where a.duty_id = d.id and a.status = 'not_selected'),
         c.resolution, c.admin_note,
         p.refund_status, p.refund_error, p.razorpay_refund_id, p.credit_paise, p.razorpay_payment_id
    from refund_claims c
    join locum_duties d on d.id = c.duty_id
    join duty_payments p on p.id = c.payment_id
    join hospitals h on h.id = c.hospital_id
   where p_status is null or c.status = p_status
   order by c.created_at;
end $function$;


revoke execute on function public.get_refund_claims(text) from public, anon;
grant execute on function public.get_refund_claims(text) to authenticated;
