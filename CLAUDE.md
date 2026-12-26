# LOCUM — Claude Code Project Brief
**bookmylocum.com** | Locum duty booking platform for hospitals, doctors, and nurses

---

## Stack
- **Frontend:** React + Vite (JSX, no TypeScript)
- **Backend:** Supabase Pro (upgraded 26 Dec 2026; daily backups, no pausing). Auth emails go through Resend custom SMTP; reset links use token_hash
- **Hosting:** Vercel Pro (upgraded 22 Dec 2026, $20/mo; Hobby forbids commercial use)
- **Email:** Resend API → `LOCUM <noreply@bookmylocum.com>` (code default; override with the `EMAIL_FROM` secret), reply-to `locum.blr@gmail.com`
- **Domain:** GoDaddy (bookmylocum.com); apex redirects to www.bookmylocum.com on Vercel
- **GitHub:** locumblr/LOCUM (private)
- **Supabase project ID:** xdadenailnapeskzacyt

---

## Business Model
- Hospitals post duties **free** — only hospital area (not name) shown to doctors initially
- Doctor accepts → duty **locks** → hospital has **4 hours** to pay platform fee
- Platform fee: **20% of gross pay**, GST-inclusive (~16.95% revenue + 3.05% GST)
- If hospital doesn't pay in 4 hours → duty auto-expires, both parties notified
- Hospital name + full details revealed to doctor **only after payment confirmed**
- Neither party can cancel after doctor accepts
- Payment method: Razorpay LIVE (verified with real payments 18 Dec 2026); AK Tech is GST registered (29AYJPJ3605R2ZR); GST tax invoices LCM/YY-YY/00001, credit notes LCMCN/YY-YY/0001

---

## Database Tables
`doctors`, `nurses`, `hospitals`, `locum_duties`, `hospital_departments`, `admins`, `notifications`, `push_subscriptions`, `cover_requests`, `monthly_invoices`

**Key statuses:**
- `booking_status` on `locum_duties`: `open`, `locked`, `confirmed`, `expired`, `completed`
- Doctors/nurses: `status = pending` on signup → admin manually approves → `approved`
- Hospitals: same pending → approved flow

**RLS:** Disabled on `locum_duties`, `doctors`, `nurses`, `hospitals` (was causing silent query failures)

**Supabase grant (run for any new table):**
```sql
grant all on [table_name] to anon, authenticated;
```

---

## Key Pages & Files
```
src/pages/
  Landing.jsx / Landing.css
  Login.jsx                  (unified email + department code login)
  Register.jsx
  Profile.jsx                (+ Additional Qualifications tab with certificate upload)
  HospitalDashboard.jsx / .css
  HospitalLocums.jsx / .css  (Open / Completed sub-tabs)
  DoctorDashboard.jsx / .css
  NurseDashboard.jsx
  NurseLocums.jsx
  AdminPanel.jsx / .css      (approve/reject doctors, nurses, hospitals; NMC verify link)
  DepartmentLogin.jsx
  DepartmentDashboard.jsx
  DepartmentProfile.jsx
```

---

## Auth & Login
- Unified login page: email login OR department code login from same form
- Password reset: built into Login.jsx using `verifyOtp` with `token_hash` from URL params
- Supabase site URL: `bookmylocum.com`
- Redirect URL allowlist includes: `www.bookmylocum.com/login`

---

## Email (Resend)
- From: `LOCUM <noreply@bookmylocum.com>` (code default; override with the `EMAIL_FROM` secret)
- Privacy / legal / grievance contact: `locum.blr@gmail.com`
- Never use the owner's personal name or any medical title in the product; the operator is AK Tech
- All LOCUM contact, support and legal addresses are locum.blr@gmail.com; transactional mail sends from noreply@bookmylocum.com
- Reply-to: `locum.blr@gmail.com`
- Triggers: registration confirmation, admin approval, duty lock/expiry notifications

---

## Working Preferences
- Give terminal commands, not manual VS Code edits
- Full file rewrites preferred over partial diffs
- When VS Code fails to save: use `cat > filename << 'EOF'` in terminal
- CSS additions: paste at bottom of existing file
- New tables always need explicit Supabase grant

---

## Pending Items
- [x] GST registration (done)
- [x] GST tax invoices + credit notes (built 18 Dec 2026)
- [ ] Bank details + UPI QR to add to invoices once current account opened
- [x] www CNAME fixed (verified 26 Dec 2026: apex redirects to www, both on Vercel with HTTPS)
- [x] Razorpay integration (built; live test Dec 2026)
- [ ] Play Store / App Store via Capacitor (future)
- [ ] Trademark registration (future)

---

## People & Contacts
- Owner: AK Tech (sole proprietorship, Bengaluru, India)
- Support email: locum.blr@gmail.com
- Business structure: Sole proprietorship (AK Tech), single GSTIN across its products
