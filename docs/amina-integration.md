# Amina availability and manual bookings

Local implementation. Do not publish without the joint Amina/Fixmit release approval.

GET/PATCH `/api/amina/availability` uses the existing Amina `fixmitAvailabilityInput` and response schema, copied to `apps/web/lib/amina-availability-contract.ts`. PATCH is revision-checked and tenant-scoped. Only the exact GET/PATCH path bypasses session middleware; the handler validates the personal azbeauty API key.

GET/POST `/api/amina/manual-bookings` uses `apps/web/lib/amina-manual-contract.ts`. GET without query lists services and `manuallyBookable`, `phoneRequired`, `notesRequired`; GET with eventTypeId and date returns a Studio-time-zone day of actual slots. Other required custom fields, unsupported service types and unknown prices are marked unavailable. POST accepts only paymentMode=studio, customer details, notes and empty answers. Prices, host, duration and location are server-derived. Required phone/notes are checked before reserving idempotency.

Apply migration `20261127180000_amina_manual_requests` before enabling this version. It manages the operational receipt table through parameterized SQL. Preserve this table in future schema/migration work; do not use destructive schema push on production. READ and WRITE flags and the existing personal key remain required. No new production settings are applied by this commit.

Idempotency-Key is a UUID. Authenticated owner/key plus normalized request hash identify the request. Repeat calls reconcile the original booking via a server-only metadata correlation, and never issue a second creation on an ambiguous PROCESSING record. Same key with changed input is a conflict. SENDING/UNKNOWN do not automatically resend because SMTP acknowledgement can be ambiguous. FAILED means a completed failed attempt with no reconciled booking; operator/user review is required before a new intent/key. Do not delete or expire unresolved receipts automatically.

Customer confirmation is owned by this API using a trusted internal bookingMeta flag, not a client option. The standard attendee confirmation template uses throwOnError. Response confirmation sent means SMTP acceptance, not external inbox delivery. unknown means the booking exists but confirmation acceptance is unverified. Amina must keep the same payload/key after uncertain responses. Online public bookings retain their existing behavior.

Verification: `python3 tools/tests/run_amina_integration.py` on the VPS creates an isolated PostgreSQL container without exposed ports, applies the schema and migration, tests actual slot/booking services and authenticated route handlers, and removes the test container. Customer mail delivery is mocked. The existing manual Studio SMTP regression test uses a local SMTP sink. No real customer operations are performed. The source runner requires the exact synthetic DB URL and existing workspace dependencies.

Deployment requires a normal Fixmit release plus migration and a joint Amina preview test. No invoice, cancellation, refund or wider management endpoints are added here.
