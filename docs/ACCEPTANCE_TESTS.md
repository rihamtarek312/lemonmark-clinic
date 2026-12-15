# Acceptance tests

Run with `pnpm test`. This needs PostgreSQL with the `lm_clinic_test` database migrated and Redis. The suite currently has **24/24 passing**.

| Brief criterion | Test (`apps/api/test/`) | Status |
|---|---|---|
| Platform owner creates a clinic without editing code | `Platform & setup › a platform owner creates a working clinic…` (fixture builds both clinics purely via API) | ✅ |
| Two clinics cannot access each other's data | `Tenant isolation ›` header spoofing, by-id access, **raw SQL under RLS** (select + insert), WebSocket room | ✅ |
| A patient can book an available appointment | `Booking › a patient verifies by OTP, joins… and books` | ✅ |
| Concurrent requests cannot double-book | `Booking › concurrent requests cannot double-book` (8 parallel → 1 success, 7 × 409) | ✅ |
| Reception can check in and call next | `Live queue › reception checks in, calls next…` | ✅ |
| Queue updates reach the patient app in real time | same test, via socket.io `patient:queue` events | ✅ |
| Unauthorized staff cannot access restricted data | `Roles & permissions ›` marketing blocked; reception cannot manage roles; patient tokens blocked from staff routes | ✅ (clinical data arrives in Phase 3) |
| Sensitive operations are audited | `Auth & audit › sensitive operations are recorded…` | ✅ |
| Public screen shows no names/medical info | live-queue test asserts public snapshot has no names or MRN | ✅ |
| Notifications carry no clinical details | `Auth & audit › booking confirmation messages…` | ✅ |
| Arabic RTL / English LTR work | Manual: screenshot pass over 10 screens in both languages, no console errors | ✅ manual |
| Doctor finalizes encounter; patient views approved records | — | Phase 3 |
| Payment transactions recorded accurately | `Finance › invoices, idempotent cash payments, refunds, void rules and daily cash closing` (retry with same key, concurrent payments, overpayment, refund limit, cashier difference, Excel export) | ✅ |
| Restore from tested backup | — | Phase 5 |

| Marketing sees no clinical data; feedback anonymised | `CRM › tracks leads to attendance without exposing clinical data, and anonymises feedback` | ✅ |
