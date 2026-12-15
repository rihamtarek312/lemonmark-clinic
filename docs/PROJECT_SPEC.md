# Project specification

Multi-tenant, white-label platform for gynecology, obstetrics, pregnancy-care and IVF clinics. LemonMark owns and operates it and licenses it to independent clinics. The first deployment serves one clinic, one doctor and one branch. It runs on the same multi-tenant code as every later clinic, with nothing hard-coded for that clinic.

## Applications

| # | Application | Tech | Status in this delivery |
|---|---|---|---|
| 1 | SaaS owner portal | API ✔ / web UI ✖ | API: create and configure tenants, plans, tenant status, platform audit log |
| 2 | Clinic administration | API ✔ / web UI ✖ | API: settings, branding, branches, services, doctors, schedules, exceptions, staff, roles, setup-complete |
| 3 | Doctor portal | — | Phase 3 |
| 4 | Reception and live queue | Next.js ✔ | Reception board, live queue, appointments, new appointment, patients, waiting list, walk-in, waiting-room screen |
| 5 | Patient mobile app | Expo ✔ | Onboarding, clinic code, OTP login, home, booking, appointment details/cancel, live queue, records placeholder, profile, AR/EN with RTL |
| 6 | Public booking website | Next.js ✔ | Doctor → service → date → slot → OTP → details → confirm → reference |
| 7 | CRM and finance | — | Phase 4 |

## Non-negotiables (from the brief)
- Strict tenant isolation, enforced on the backend and by PostgreSQL RLS. A client-supplied tenant id is never trusted on its own.
- The platform owner has no routine access to patient data.
- No autonomous diagnosis, dosing or treatment decisions.
- No sensitive health data in notifications, on public screens or sent to advertising platforms.
- Arabic and English, RTL and LTR, EGP, Africa/Cairo. No clinic name, doctor, price or working hours in code.
- Synthetic demo data only. Demo credentials are disabled in production.

## Screen inventory (requested) → status
**Reception & Booking:** Appointment Calendar ✔ · Create Appointment ✔ · Patient Registration ✔ · Live Queue ✔ · Check-in ✔ · Waiting List ✔ · Cancelled Appointments ✔ (status filter) · Cashier ✖ (Phase 4, finance)

**Patient Application:** Splash ✔ (native splash) · Onboarding ✔ · OTP Login ✔ · Home ✔ · Doctor Profile ~ (shown in booking) · Book Appointment ✔ · Booking Confirmation ✔ · Live Queue ✔ · My Appointments ✔ · Medical Records ~ (placeholder until EMR) · Notifications ✖ · Payments ✖ · Profile ✔ · Help & Support ~ (disabled entry) · Prescriptions / Pregnancy Tracker / IVF Journey ✖ (Phases 3–4)

All other groups (SaaS owner UI, clinic admin UI, doctor portal, pregnancy, IVF, finance and CRM) are scheduled in IMPLEMENTATION_PLAN.md.
