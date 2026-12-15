# Implementation plan

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture, DB foundation, auth (staff + patient OTP), multi-tenancy with RLS, SaaS owner API, clinic setup API, staff permissions | **Done (API)**. MFA enforcement, SaaS owner web UI and clinic admin/setup-wizard web UI remain |
| 2 | Appointments, reception dashboard, live queue, public booking site, patient app booking and queue | **Done** |
| 3 | EMR (versioned encounters), doctor portal, prescriptions, pregnancy, basic IVF | Next |
| 4 | Advanced IVF (witnessing, chain of custody, after specialist validation), finance (invoices, cashier, Paymob), CRM, notifications (WhatsApp/push), reporting | Planned |
| 5 | Automated test expansion (web E2E, mobile), security review, clinical workflow validation, backup/restore drills, deployment, store submission | Planned |

## Recommended next sprint
1. Web: SaaS owner portal (tenants, plans, onboarding wizard) and clinic admin screens (branches, doctors, services, working hours, staff, roles, settings, setup wizard). The APIs already exist.
2. TOTP MFA for privileged roles, plus staff account lockout.
3. Production SMS provider plus WhatsApp Cloud API, behind the existing provider interface. Push notifications (FCM/APNs via expo-notifications) with generic, lock-screen-safe text.
4. Start Phase 3: data model for encounters and versioning, then the doctor workspace.

Every phase ships with migrations, API tests (including cross-tenant cases) and AR/EN UI.
