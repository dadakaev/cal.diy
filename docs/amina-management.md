# Amina appointment management

Local release candidate for GET/PATCH /api/amina/management. The route was absent from the previous release, including the bearer exception in studioAccessGate. FIXMIT_AMINA_MANAGEMENT_ENABLED is required in addition to the existing READ/WRITE flags and personal azbeauty key. No new schema migration or credentials are required.

GET returns the existing Amina detail DTO. Writes accept cancel only, with current revision, a reason and confirmed=true. No hard deletion, cash or full_cash actions. canRecordFullCash and finance.canSettleCash remain false. The shared read-only finance contract also recognizes the stored manual studio-payment snapshot and confirmed full Stripe payments; ambiguous evidence remains a review case.

Cancellation calls the native handler with a server-only skipPaymentActions option. It preserves payment receipts and does not initiate refunds or no-show charges. Pending Stripe intents are checked with the current restricted/direct booking client, closed when safe, and processing/succeeded transitions cause a conflict. HOLD cases remain blocked. The external public cancellation route never forwards this internal option.

Rescheduling uses the existing /reschedule/<uid> UI and core. For azbeauty under the management flag, all original payment receipts are transferred together. Pending balance links receive a fresh generation for future idempotency keys. Stored manual payment amounts remain unchanged even if the service now requires online payment or its price has changed. Stable manual invoice references retain the original booking identity.

Revision checks and owner/payment advisory locks serialize management cancellations. External calendar, SMTP and Stripe effects cannot be rolled back by a database transaction: any ambiguous result requires reloading the booking, never assuming no change. Existing cancellation/reschedule notification behavior remains in the native handler; SMTP delivery is not asserted from a successful cancellation response alone.

Verification uses tools/tests/run_amina_management.py with a disposable PostgreSQL database and mocked email/payment side effects. Tests cover exact tenant scope, disabled management, stale revisions, explicit confirmation, native cancellation, duplicate cancellation, paid receipts without refunds, processing payment rejection and native manual-payment rescheduling. No real customer appointments or external messages are changed by these tests.

Publish only after approval of this concrete management release. GET can be verified against an existing owned booking after deployment; do not cancel or reschedule a live customer booking as a smoke test.
