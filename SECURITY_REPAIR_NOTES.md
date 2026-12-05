# SIPONTREN v4.5 — Security repair notes

Status: assessment on branch `perbaikan-keamanan`. No production code, Firebase data, or Firebase Rules have been changed by this commit.

## Confirmed findings in the current `index.html`

1. The app initializes Firebase App and Realtime Database compat SDKs, but does not load the Firebase Authentication SDK.
2. The app's Realtime Database reference is `sipontren_v45_data`.
3. The sync listener reads the complete object at that single root and normalizes it into the browser's full `appState`.
4. `persistState()` writes the complete `appState` object to that same root. `persistNode()` and `persistNodes()` write selected children under it.
5. Admin login compares a submitted PIN with `appState.settings.adminPin` / `bendaharaPin` in browser code. Role visibility is applied in the client.
6. Teacher login compares a submitted PIN with teacher records in the client-side `appState`.
7. Parent login compares NIS and PIN with student records in the client-side `appState`.
8. The configured database URL is the project's Realtime Database endpoint. Firebase web config values are client configuration, not authorization credentials.

## Security consequence

A single shared data root containing student, parent, staff, finance, attendance and settings data cannot provide meaningful per-role access by merely adding a Firebase Auth sign-in screen. If all signed-in users are granted read access to this root, each can potentially read the entire application dataset. If access is denied, current sync and cloud writes fail. Client-side hidden tabs and PIN comparisons are not database authorization.

The root used by the app (`sipontren_v45_data`) differs from the root in the Rules screenshot previously reviewed (`sipontren_data`). The reviewed Rules therefore do not by themselves prove that the app's root is explicitly protected; Realtime Database default-deny behavior may block it if there are no broader ancestor grants. Check the complete Rules document, including root-level grants.

## Safe migration required before enabling cloud access

1. Keep the existing production database data intact and retain a restricted backup.
2. Define the user/role model and provision Firebase Authentication accounts. Do not put passwords, PINs, or role grants in public-readable app data.
3. Move from the monolithic `sipontren_v45_data` object to separated paths with least-privilege rules. At minimum, isolate private student/guardian records, finance, staff, attendance, PPDB, and public configuration. Define ownership/tenant checks and role grants for every path.
4. Use trusted server-side administration (for example, Firebase Admin SDK in a controlled Cloud Function or other trusted backend) to assign/verify roles and perform privileged operations. Never trust a role supplied only by browser code.
5. Replace browser PIN checks with Firebase Auth sessions; map authenticated UIDs to server-controlled roles. Keep parent access scoped to the parent's own student record(s).
6. Update sync and write functions to use the new paths and validate writes. Do not restore a blanket `.read: true` or `.write: true`.
7. Add migration tooling that copies and verifies data without deleting the source. Test against a separate Firebase project or emulator first.
8. Only after tests pass, plan a controlled production migration and publish. No production Rules or live data changes should be made as part of this branch-only preparation.

## Known application defects from the initial code review

- Some payment records lack a month value, while month filtering falls back to the currently selected month.
- Payment approval needs a pending-state check to prevent repeated approval.
- QRIS request amount and selected fee-item totals need consistency validation.
- PPDB status lookup should not reveal student identifiers or guardian credentials.
- Database-derived strings are inserted into HTML in multiple places; escape untrusted text or use safe DOM text APIs.
- Whole-state lastUpdated synchronization can overwrite concurrent edits and is sensitive to device clock differences.
- JSON import replaces app state and can be pushed to cloud; require preview, validation, backup and explicit confirmation.
- Data integrity review found references to NIS values absent from the student list and possible duplicate transaction groups; do not auto-delete without reconciliation.

## Scope of this commit

This file documents the verified starting point and safe migration sequence. It does not claim that authentication or per-role database security is implemented. No existing records are deleted or rewritten.

## Branch changes applied

- Public PPDB status lookup now requires both the exact registration number and the guardian WhatsApp number, instead of accepting a partial applicant-name search.
- Public PPDB status responses no longer disclose the assigned NIS, guardian PIN, or internal administrator notes.
- PPDB enrollment approval now refuses to process an applicant whose status is no longer `Menunggu Verifikasi`, reducing accidental repeat enrollment from stale/repeated actions.

These are client-side privacy and workflow improvements, not a replacement for server-side authorization. Because the app still downloads and stores the full shared data object in the browser, production access remains dependent on correctly restrictive Firebase Rules and a future role-scoped data migration. Do not treat this branch as production-secure yet.

## Additional finance safeguards applied on the branch

- QRIS submission now checks that selected item amounts are positive, item keys are valid, duplicate fee items are not selected, and the entered total equals the sum of selected item amounts.
- Selected fee labels are resolved from the current fee configuration rather than trusting the browser-submitted label.
- Mandatory fee item amounts are checked against the remaining balance at submission.
- QRIS approval now requires the request to still be pending, checks for a positive amount, verifies selected-item totals again, and rechecks current remaining balances before creating payment records.
- Monthly finance calculations and the monthly collection KPI no longer assign payment records with a missing month to whichever month happens to be selected/current. Undated historical transactions are left out of monthly totals until reconciled.

Important: these checks improve client-side workflow integrity but are not server-enforced. A malicious or modified browser can bypass client checks while database writes remain broadly authorized. Do not use this branch as a substitute for the planned Firebase Rules/backend migration. Historical payments missing a month must be reconciled manually before assigning them to a month; no transaction was changed or deleted by this patch.

## PPDB output encoding safeguards applied

- Added a small HTML-escaping helper and applied it to dynamic applicant text rendered in the PPDB review list.
- Removed the guardian PIN from the PPDB applicant table display.
- Applied HTML escaping to applicant text, uploaded image data URLs, and form values rendered in the PPDB review modal.
- The review modal now rejects applicant IDs that do not match the app-generated `ppdb-<digits>` format before rendering its inline actions.

Scope limitation: this hardens the PPDB rendering paths reviewed here; it is not a complete XSS audit of every template in this large single-file application. Other dynamic `innerHTML` renderers still require review and safe encoding. Client-side encoding also does not replace Firebase authorization.

## Additional santri, attendance and QRIS output hardening

- Escaped dynamic text values in the admin student list, attendance log table, and pending QRIS queue.
- Removed the student/guardian PIN column from the general student list. Staff should use a controlled credential-reset or delivery flow rather than exposing PINs in a broad table.
- Escaped the guardian-facing QRIS pending summary as well.
- The Wali dashboard's student identity fields are assigned with `textContent` rather than interpolated into HTML.

Remaining caveats:
- This is still a partial XSS hardening pass. Other renderers and inline event-handler parameters need a full review.
- Escaping HTML does not validate URL schemes or safely serialize arbitrary values into JavaScript event-handler contexts. Identifiers used by inline handlers should be constrained to their expected formats or moved to event listeners/data attributes in a future refactor.
- Photo/document data remains stored in the monolithic client-side state. Restricting visibility in the UI does not prevent anyone with database read access from retrieving it.

## Firebase empty-node bootstrap safeguard

- Removed the automatic `dbRef.set(appState)` behavior when `sipontren_v45_data` is missing or empty.
- The app now warns that cloud data is unavailable and does not silently seed the cloud from the browser's local state.
- This avoids an uncontrolled initial overwrite/seed operation. It is not a complete Firebase security fix: the app still uses a monolithic root listener and full-state writes when connected, and the current client-side role model is not server-enforced.
- Do not enable public read/write rules or use a blanket authenticated rule on this root. Before cloud sync is re-enabled for real users, implement Firebase Authentication, trusted UID-to-role mapping, role-scoped data paths, and server-enforced authorization; migrate data with a verified backup and a controlled one-time migration.

## Teacher attendance view hardening

- Escaped dynamic student identity fields in the teacher attendance checklist and recap.
- Escaped dynamic attendance fields and record identifiers in the teacher's own attendance history.
- This remains defense-in-depth in client-rendered views, not authorization. Teacher access to attendance/student records must ultimately be filtered and enforced by trusted server/database rules.

## Fail-closed Firebase pause (temporary safety mode)

- Added `FIREBASE_CLOUD_WRITES_ENABLED = false` as an explicit fail-closed feature flag.
- While the flag is false, `initFirebaseSync()` does not initialize Firebase or attach the monolithic root listener. The app operates from local browser storage and warns that cloud access is paused.
- All persistence helpers retain local saves but do not write to Firebase. The manual "force push" path also refuses to upload while the flag is disabled.
- This is an intentional temporary availability tradeoff to avoid downloading or modifying the entire student/finance dataset through a client that has no server-enforced user identity and role.
- Do not change the flag to true until Firebase Authentication is integrated into the app, role/UID mappings are established, database rules are tested with the Firebase Emulator (including unauthenticated, wali, teacher, bendahara, and pengasuh cases), and a controlled migration/rollback plan is approved.
- Existing data in Firebase is not deleted or modified by this change. Existing local browser data remains in local storage, subject to the user's browser/device storage lifecycle.
- This does not by itself secure the Firebase project against direct external access. The deployed Realtime Database Rules must be inspected and set to deny unauthorized access independently.

## Production database path and backup checkpoint (2026-12-06)

- The user inspected the Firebase Realtime Database console for project `sipontren-46475`. The visible production root node is `sipontren_data`.
- The visible child keys under that root are `announcements`, `attendanceLogs`, `customSubjects`, `feeVariables`, `lastUpdated`, `payments`, `permits`, `settings`, `students`, `subjects`, and `teachers`. This inventory is based on screenshots of key names only; nested schemas and record contents have not been inspected.
- The inspected Rules screenshot showed a deny rule for `sipontren_data`. No grant was visible in the displayed JSON. The full currently published ruleset and effective access have not been independently tested.
- Both the repository `main` and `perbaikan-keamanan` versions of `index.html` configure the Realtime Database root as `sipontren_v45_data`, not `sipontren_data`. The project configuration points to the same Firebase project shown in the console.
- This path mismatch is unresolved. Do not change the configured root path, rename nodes, copy records, or enable cloud sync until the actual deployed app/version, full schema mapping, backup contents, and migration/rollback procedure are verified.
- The user reports that they completed a manual JSON export and saved it outside the chat. This backup has not been opened or independently verified by maintainers; treat it as user-reported, not verified.
- No Firebase data or Rules were changed during this inspection. Cloud sync remains disabled by `FIREBASE_CLOUD_WRITES_ENABLED = false`.
- Next safe work: inspect the full application data model and every Firebase read/write path; produce a field-by-field migration mapping and a dry-run/validation checklist. Any migration or production Rules change requires separate explicit approval after backup verification.

## Preliminary legacy-to-v4.5 data mapping (2026-12-06)

This mapping is based on the current branch's `createInitialState()` / `normalizeState()` implementation and the user's screenshots of production root child names. It is a key-name comparison only, not a record-level schema validation.

| Production child under `sipontren_data` | v4.5 appState property | Preliminary status |
| --- | --- | --- |
| `settings` | `settings` | Same key; nested fields and credential handling still require review |
| `feeVariables` | `feeVariables` | Same key; validate each fee object's fields and amounts |
| `subjects` | `subjects` | Same key; validate element type and values |
| `customSubjects` | No separate property in current `normalizeState()` | Unresolved; do not merge into `subjects` without confirming semantics and duplicate handling |
| `students` | `students` | Same key; validate every student record and sensitive fields |
| `teachers` | `teachers` | Same key; validate every teacher record and sensitive fields |
| `attendanceLogs` | `attendanceLogs` | Same key; screenshot shows fields such as date/teacher/code, but full record schema is not verified |
| `payments` | `payments` | Same key; validate transaction IDs, amounts, months, and historical records |
| `permits` | `permits` | Same key; validate record schema |
| `announcements` | `announcements` | Same key; screenshot shows indexed announcement records; validate array/object representation |
| `lastUpdated` | `lastUpdated` | Same key; verify numeric timestamp semantics |

The current v4.5 normalizer also expects `ppdbApplicants` and `pendingQrisPayments`, defaulting each to an empty array if absent. These keys were not present in the user's screenshots of the complete top-level node list. Their absence must be verified from a private export or a trusted read-only inspection before concluding there is no historical data for either feature.

### Migration design — not yet authorized or implemented

1. Keep `sipontren_data` unchanged as the source of truth during discovery.
2. Inspect the user-held JSON backup offline. Never paste or upload its sensitive contents into chat or a public repository.
3. Validate root type, child types (array/object), record counts, duplicate IDs/NIS, missing required fields, and numeric/date formats.
4. Resolve `customSubjects` semantics with the app's read/write call sites before deciding whether it is a legacy alias, a separate list, or obsolete data.
5. Decide explicitly whether `ppdbApplicants` and `pendingQrisPayments` should be migrated, initialized empty, or recovered from another source.
6. Build a deterministic dry-run transformer that writes only a local output file and reports counts, rejects, and checksums; it must not connect to Firebase.
7. Validate transformed output against `normalizeState()` and domain invariants, then review a before/after report.
8. Only after separate approval, schedule a controlled migration with verified backup, maintenance window, rollback instructions, and post-migration reconciliation. Do not overwrite the existing source node as part of the first migration.
9. Cloud sync remains disabled. This mapping does not implement authentication, authorization, or Firebase Rules.

### Security architecture prerequisite

The existing application persists a monolithic state object and includes PIN fields in the client-side state model. Merely renaming the root to `sipontren_data`, enabling Firebase Auth, or allowing every authenticated user to read the monolithic root would still expose unrelated student, teacher, finance, and settings data. Production access must be redesigned around trusted identities and server-enforced role/record scopes before client cloud sync is restored.

## Offline backup structure validation (2026-12-06)

The user uploaded a Firebase JSON export for inspection. It was parsed locally for structure and consistency only. The export was not copied to the repository, published, or sent to any external service. No record-level personal values, PINs, bank details, or contact details are reproduced here.

### Root and top-level structure

- Export root contains only `sipontren_data`.
- Top-level children and parsed types/counts:
  - `announcements`: array, 1 record
  - `attendanceLogs`: array, 23 records
  - `customSubjects`: array, 5 string entries
  - `feeVariables`: array, 7 records
  - `lastUpdated`: integer timestamp
  - `payments`: array, 280 records
  - `permits`: array, 13 records
  - `settings`: object, 21 fields
  - `students`: array, 50 records
  - `subjects`: array, 11 string entries
  - `teachers`: array, 6 records
- `ppdbApplicants` and `pendingQrisPayments` are absent from this export. This only establishes absence in this backup snapshot, not whether the app has pending workflow data elsewhere.
- The export's record structures are not the same as a complete proof of live database state at the time of migration; the export is a snapshot.

### Structural checks

- No duplicate primary identifiers were detected in the inspected arrays for student NIS, teacher code, attendance ID, payment ID, permit ID, or announcement ID.
- Required identity fields checked for students, teachers, attendance, payments, and permits were present in all inspected records, except 3 payment records have no `month` value.
- Two payment records use the special `__CUSTOM_SELECTION__` fee key; one payment record refers to a fee key not present in the exported `feeVariables` list. Preserve these payment records; do not rewrite or discard them automatically.
- Settings include sensitive fields (including role PINs and bank/contact-related fields). Treat the JSON export as highly confidential; do not commit it to GitHub or share it in public issue/PR attachments.
- `customSubjects` contains 5 string entries and `subjects` contains 11 string entries. The v4.5 code currently reads/writes only `appState.subjects` for its custom-subject UI. A safe merge/deduplication policy is not yet approved; keep both lists intact until a human-approved reconciliation is performed.
- The v4.5 normalizer filters fee entries whose key is `seragam` or whose label contains `seragam`. The export contains a fee record with that key/label pattern. This means the current normalizer would omit that fee entry in memory. Do not migrate by simply passing this export through `normalizeState()`; first decide how to preserve or intentionally retire that fee item and reconcile historical payments referencing it.

### Migration recommendation

- The export is parseable and has a usable high-level structure, but it is **not yet safe to migrate automatically**.
- Before any transformer is written, resolve: the `customSubjects`/ `subjects` relationship; the legacy `seragam` fee handling; the orphan/special payment fee keys; and the 3 payments without a month.
- Build a local-only dry-run transformer that preserves all source records by default, emits a separate exception report, and never writes to Firebase. Compare source/target record counts and monetary totals by month and fee key. Require explicit human review of exceptions.
- Do not change `db.ref('sipontren_v45_data')`, Firebase Rules, production data, or `FIREBASE_CLOUD_WRITES_ENABLED` based on this backup inspection alone.

## Backup JSON dry-run inspection (2026-12-06)

The user supplied a local Firebase JSON export for inspection. A read-only local parse confirmed:
- Root key: `sipontren_data`.
- Top-level arrays: `students` 50, `teachers` 6, `attendanceLogs` 23, `payments` 280, `permits` 13, `announcements` 1, `feeVariables` 7, `subjects` 11, and `customSubjects` 5.
- `settings` is an object; `lastUpdated` is numeric.
- No missing/duplicate primary identifiers were found in the checked arrays (students/nis, teachers/code, attendanceLogs/id, payments/id, permits/id, announcements/id).
- Three payment records have no `month`; preserve them unchanged for finance reconciliation.
- Three payment records have a `varKey` not found in `feeVariables`: two use `__CUSTOM_SELECTION__` and one uses `infak_kelas_9_9768`. These require semantic review; do not classify them as corrupt or rewrite automatically.
- `subjects` and `customSubjects` both contain data and must remain separate until call-site semantics are approved.
- Fee variable key `seragam` exists in the export, while current v4.5 normalization filters it out. This is a material data-loss risk if the backup is passed directly through the current normalizer. Do not normalize or migrate this field until the business meaning and UI references are reconciled.
- The export contains only the observed top-level keys; `ppdbApplicants` and `pendingQrisPayments` are not present in this backup snapshot.

A local read-only dry-run utility and sanitized report were created in the working session. The utility reads a supplied JSON file, reports structural counts and anomalies, and writes only a sanitized Markdown report. It makes no network/Firebase calls and does not write a migrated JSON or modify the source. The user should run it locally against their own backup if they want to reproduce the report.

No production database, Firebase Rules, or application data were changed. Cloud sync remains disabled.

## Data-preservation fix in state normalization (2026-12-06)

- Updated `normalizeState()` so fee variables are no longer filtered out merely because the key is `seragam` or the label contains "seragam". The prior filter could silently remove a configured fee item that historical payment records reference.
- Added `customSubjects` to the initial state and preserved the production `customSubjects` array independently during normalization. It is intentionally not merged into `subjects` until the application semantics and user-facing behavior are reviewed.
- This change is limited to the repository branch `perbaikan-keamanan`; no Firebase data, Rules, or production deployment was changed.
- The cloud feature flag remains disabled.
- Validation performed in this step: source-level inspection of the updated normalization blocks and comparison against the uploaded backup's observed key structure. Browser/runtime integration tests and a production migration have not been performed.


## Client authentication and role-scope audit (2026-12-06)

A source-level review of the current login flows found the following. These are observations about the client code, not a claim that production Firebase access was tested.

### Current behavior observed

- Pengasuh/Bendahara login compares the entered PIN directly with `appState.settings.adminPin` / `bendaharaPin`. The defaults in `createInitialState()` are still present as fallbacks.
- The selected admin role is stored in `sessionStorage`. The UI hides tabs according to that role, but this is client-side presentation logic, not a server-enforced authorization boundary.
- Wali login searches the full client-side `appState.students` array for a matching NIS and PIN, then stores the selected NIS in an in-memory variable. The portal derives student, permit, and finance information from the shared app state.
- Guru login searches the client-side `appState.teachers` array for matching code and PIN. The teacher code is stored in both `sessionStorage` and `localStorage`; the latter persists across browser sessions. This stored code is not a verified identity token.
- The existing state model includes student/teacher PINs and sensitive finance/settings data in the same monolithic client-side state.
- The cloud feature flag remains false, so the current cloud initialization returns before attaching the Realtime Database listener. The login fallback paths that attempt a one-time Firebase read are therefore not active in the current fail-closed configuration.

### Security conclusion

The present PIN flows may continue to serve as a local/offline workflow, but they must not be treated as production cloud authentication. Hiding tabs, retaining a role string, or retaining a teacher code in browser storage cannot enforce data access against a modified client. Enabling Firebase Auth alone, or granting `.read` to every authenticated account on the monolithic node, would not provide the required least-privilege isolation.

### Required target design before cloud reactivation

1. Establish individual Firebase Authentication identities for staff and guardians; do not use a shared role PIN as the cloud identity.
2. Maintain a trusted UID-to-role and UID-to-record mapping in a server-controlled location. Clients must not be able to assign their own role, guardian NIS, teacher code, or class assignment.
3. Enforce authorization in Realtime Database Rules and/or trusted server functions. A guardian must be restricted to their linked student record; a teacher to assigned classes/subjects and necessary attendance workflows; finance access to authorized finance staff; pengasuh/admin access according to an explicitly approved duty matrix.
4. Split or reshape the monolithic state into role-scoped data paths before granting client reads. Avoid exposing PINs and unrelated settings/finance fields in shared read models. Prefer server-side verification for sensitive writes and approvals.
5. Design account provisioning, recovery, revocation, audit logging, and migration/rollback before production rollout.
6. Test positive and negative access cases with the Firebase Emulator Suite (including unauthenticated access, wrong UID, wrong role, cross-student reads, cross-class reads, finance reads/writes, and attempted role escalation).
7. Obtain explicit approval before changing production Rules, creating/provisioning production accounts, migrating production records, or enabling cloud sync.

### Safe status

No login code, Firebase Rules, production database, or deployment was changed as part of this audit. The only change in this step is this documentation entry on `perbaikan-keamanan`. Browser/runtime and Firebase Emulator tests remain outstanding.


## Proposed role-scoped data architecture (design only; 2026-12-06)

This section is a target design to guide a later refactor. It is not an implemented database schema, Firebase Ruleset, or migration script. Exact field-level mapping must be validated against every UI workflow and the backup before implementation.

### Design principles

- Do not expose the current monolithic `appState` to every signed-in client.
- Separate identity/authorization from business records. Client-submitted role names, NIS values, teacher codes, and class assignments are never authoritative.
- Keep private credentials and authorization mappings out of general-purpose profile records.
- Enforce access on the server (Realtime Database Rules and, where appropriate, trusted Cloud Functions); client-side hidden tabs are usability only.
- Grant least privilege per record and operation. Reads and writes are separate decisions.
- Keep an immutable pre-migration backup and perform a dry-run comparison before any production migration.

### Proposed logical data domains

The following names are illustrative and subject to review; do not create these paths in production yet.

| Logical domain | Suggested path shape | Intended consumers |
| --- | --- | --- |
| Public school configuration | `/publicConfig` | Public app and authenticated roles; only non-sensitive display values |
| Staff authorization | `/authorization/staff/{uid}` | Server provisioning only; client may read only its own minimal claims if required |
| Guardian authorization | `/authorization/guardians/{uid}` | Server provisioning only; maps UID to permitted student record(s) |
| Student private profile | `/students/{nis}/profile` | Linked guardian for own student; authorized staff according to duty |
| Student finance | `/students/{nis}/finance` | Linked guardian read-only view for own student; finance roles for maintenance |
| Student permits | `/students/{nis}/permits/{permitId}` | Linked guardian for own student; authorized permit staff |
| Teacher directory (safe view) | `/staffDirectory/{teacherId}` | Authenticated users only if needed; exclude PIN and private fields |
| Teacher assignments | `/teacherAssignments/{uid}` | Assigned teacher read-only; server/admin provisioning |
| Attendance | `/attendance/{date}/{recordId}` | Assigned teacher for permitted class/subject workflow; authorized staff |
| Finance ledger | `/finance/payments/{paymentId}` | Finance roles; guardian sees only a filtered own-student view |
| Fee catalog | `/finance/feeCatalog` | Public-safe fee descriptions if needed; write restricted to finance/admin |
| Permits queue | `/operations/permits/{permitId}` | Authorized operations staff; guardian access limited to own records |
| PPDB | `/admissions/applicants/{applicantId}` | Admissions staff; public applicant receives only a narrowly scoped status response |
| QRIS review queue | `/finance/qrisPending/{paymentId}` | Finance roles only |
| Announcements | `/announcements/{id}` | Public/authenticated read according to content; authorized publisher write |
| Subjects | `/academics/subjects` | Relevant academic staff; authorized editor write |
| Audit events | `/audit/{eventId}` | Trusted server writes; limited reviewer reads |

### Role and access matrix (initial proposal)

| Role | Read scope | Write scope |
| --- | --- | --- |
| Public visitor | Public configuration, published announcements, own PPDB status response only | Submit own PPDB application through validated endpoint |
| Guardian | Linked student's safe profile, own permit history, own finance statement | Own permitted request and profile photo workflow only after validation |
| Teacher | Own safe profile, assigned classes/subjects, attendance data needed for assigned work | Attendance records only within assigned class/subject and permitted time/workflow |
| Bendahara | Finance catalog, payment ledger, QRIS queue, minimum student identity fields needed for billing | Finance records and fee settings under approved business rules |
| Pengasuh/admin | Student, attendance, permits, teacher, admissions, and operational data required by approved duties | Corresponding operational records; sensitive finance actions remain separately permissioned if required |
| System administrator | Provisioning and technical configuration | Identity mapping, rules, and system configuration through trusted administrative process |

This matrix is a discussion baseline, not authorization approval. In particular, the exact finance visibility of Pengasuh, the guardian photo workflow, and the teacher attendance correction workflow must be confirmed with the institution.

### Migration mapping and preservation requirements

- Existing `students`, `teachers`, `attendanceLogs`, `payments`, `permits`, `settings`, `feeVariables`, `subjects`, `customSubjects`, `announcements`, `ppdbApplicants`, and `pendingQrisPayments` must be inventoried field by field before splitting.
- Do not copy student PINs, teacher PINs, admin PINs, or Bendahara PINs into the new profile paths. Replace them with individually provisioned Firebase Authentication identities and server-controlled mappings; plan credential reset/activation with the institution.
- Do not discard historical payment rows or silently infer missing months/fee keys. Preserve the original payment IDs and source records; send anomalies to a reconciliation report.
- Preserve `subjects` and `customSubjects` separately until their business meaning is confirmed.
- Preserve the legacy `seragam` fee key and any historical references until Bendahara approves a reconciliation.
- The backup snapshot did not contain `ppdbApplicants` or `pendingQrisPayments`; confirm whether they are empty, stored elsewhere, or intentionally omitted before migration.
- Keep an explicit source-to-target count and monetary-total reconciliation for payments, plus record counts and identifier checks for every migrated collection.

### Implementation and test sequence

1. Inventory all reads/writes and UI workflows by collection, including hidden modals, exports, public links, and QRIS approval.
2. Confirm the role matrix and identity provisioning process with the institution.
3. Implement a local-only data adapter and schema validator; no Firebase writes.
4. Write emulator-only Rules and trusted server functions; do not publish them to the production project.
5. Create synthetic test identities for each role and test both allowed and denied access, including cross-student, cross-class, wrong-role, and privilege-escalation cases.
6. Run migration transformation against a copy of the backup, compare record counts, payment totals, orphan references, and checksums; obtain finance and operations review.
7. Only after explicit approval, schedule production migration and Rules rollout with a tested rollback plan.
8. Re-enable cloud sync only after emulator tests, security review, and controlled production verification pass.

### Current boundary

No paths, Rules, Authentication users, Cloud Functions, or production data were created or changed by this design note. The application remains in local-only fail-closed mode. This proposal requires further field-level analysis and institutional approval before implementation.


## Collection read/write call-site inventory (2026-12-06)

A source-level inventory of `index.html` was performed on branch `perbaikan-keamanan`. This is a static search of the current file, not a complete dynamic call graph. The application continues to use one shared in-memory `appState`; the inventory below identifies the main persisted collections and workflows that must be separated before role-scoped cloud access can be implemented.

### Persisted collections and observed workflows

| Current collection | Observed workflows in the client | Access design implications |
| --- | --- | --- |
| `students` | Add/edit/delete, bulk import, class promotion, guardian portal/photo, finance category and custom fee | Split private profile, guardian-safe profile, and finance fields; enforce per-student guardian scope |
| `teachers` | Add/edit/delete teacher accounts and teacher login lookup | Remove PIN from client-readable directory; bind teacher UID to assignments server-side |
| `attendanceLogs` | Create attendance from scanner/kiosk and teacher workflow; delete logs | Scope writes to assigned class/subject and define who may correct/delete records |
| `payments` | POS payment creation, finance history and deletion, guardian finance display | Restrict ledger to finance staff; expose a filtered read-only statement for the linked guardian |
| `permits` | Guardian/staff submission, status updates, deletion, guardian history | Scope guardian access to own student's requests; restrict status transitions and deletion to authorized staff |
| `settings` | Institution profile, PIN settings, bank/contact details, branding, QRIS and other configuration | Split public branding/configuration from private financial details and authorization secrets |
| `feeVariables` | Fee catalog editing, optional/required configuration, finance calculations | Separate safe display catalog from privileged fee maintenance; preserve historical keys |
| `subjects` | Add/remove custom subjects and populate teacher/attendance options | Academic editor scope; confirm relation to the separate legacy `customSubjects` field |
| `announcements` | Publish/delete information for guardian and teacher portals | Public/published read model; restrict publishing and deletion |
| `ppdbApplicants` | Public application submission, review/status update, enrollment into student list, deletion | Public writes need validation/rate limiting; applicant status lookup must remain narrowly scoped |
| `pendingQrisPayments` | Guardian submission and finance approval/rejection | Guardian may submit/read own request status only; finance roles review and decide |
| `customSubjects` | Preserved by normalization; no active UI read/write found in the inspected current source | Keep separate pending business-owner decision; do not silently merge or drop |

### Cross-cutting findings

- Static search found 35 `persistNode(...)` call sites, 2 collection-level `persistNodes(...)` call sites, and one operational `persistState(true)` call in addition to the function definition. The writes are currently collection-level or whole-state, not record-scoped.
- There are many direct reads from the shared state in renderers and business logic. A role-scoped cloud design therefore needs a data adapter/view-model refactor, not only a Rules change.
- The guardian portal computes finance from shared student/payment data and shows permits and profile details. The teacher workflow reads teacher identity and attendance state. These workflows need purpose-built minimal data views.
- Deletion operations exist for students, teachers, attendance logs, payments, permits, announcements, PPDB applicants, subjects, and fee variables. Each requires explicit role checks, business constraints, and preferably audit history before cloud rollout.
- PPDB enrollment writes both `students` and `ppdbApplicants`; QRIS approval affects both `payments` and `pendingQrisPayments`. These multi-collection operations need atomic trusted-server handling or a carefully validated transaction design.
- The current client-side code is not yet suitable for safe multi-user concurrent editing. Last-updated timestamp comparison and whole-state replacement are not a substitute for record-level conflict handling.

### Refactor sequence recommended from this inventory

1. Define explicit record DTOs for public, guardian, teacher, operations, and finance views. Never send PINs or unrelated fields in a view model.
2. Replace direct `appState` reads in each portal with role-specific repositories/adapters, initially backed by local fixtures so existing offline behavior can be regression-tested.
3. Move sensitive transitions (PPDB enrollment, payment approval, QRIS approval, permit status changes, role assignment) behind trusted server functions or equivalent server-validated transactions.
4. Add audit events and immutable identifiers for sensitive changes; define deletion/retention policy before enabling remote deletes.
5. Implement emulator Rules and synthetic role accounts only after the data paths and operations are stable.
6. Keep the existing local-only mode and source backup intact until offline regression tests and migration reconciliation pass.

### Validation limits

This inventory was produced by static source inspection of the current `index.html`. No browser automation, live user-flow test, Firebase Emulator test, Rules deployment, data migration, or production operation was performed in this step.


## Isolated role data projection contract (2026-12-06)

Added two standalone files on `perbaikan-keamanan`:

- `role-data-contract.js`: pure allowlist projection helpers for guardian student profile, teacher profile, guardian permits, guardian payments, published announcements, and public PPDB status.
- `tests/role-data-contract.test.js`: Node built-in test coverage for field minimization, exclusion of PIN/contact/photo/document fields, invalid input handling, and non-mutation of source objects.

### Safety boundary

These helpers are a data-minimization layer only. They do not authenticate a user, determine whether a UID owns a student record, enforce teacher assignments, authorize reads/writes, or replace Firebase Rules / trusted server endpoints. They must only be called after data has already been retrieved from a server-enforced role-scoped source. Do not treat a client-side projection as an access-control mechanism.

The module is intentionally not imported by `index.html` yet. Integrating it into the current monolithic app before the server-side data scope exists could create a false sense of security while the browser still receives the full dataset. It is isolated for unit testing and review first.

### Validation performed

Ran `node --test` against the module and its test file in a local temporary workspace. Result: 5 tests passed, 0 failed. The first test run exposed that teacher class assignments may be primitive arrays; the projection helper was updated to preserve arrays containing only primitive values, and the full test suite passed on rerun.

This is a unit test of the isolated projection contract only. It is not a browser integration test, Firebase Emulator test, authorization test, or proof that the production app no longer exposes sensitive fields. No `index.html` behavior, Firebase configuration, Rules, production data, or deployment was changed in this step.

## Local role-view adapter prototype (2026-12-06)

Added two isolated files on `perbaikan-keamanan`:

- `local-role-adapter.js`: local-only adapter prototype for guardian and teacher view shaping.
- `tests/local-role-adapter.test.js`: synthetic-fixture tests for guardian NIS filtering, teacher class/teacher filtering, invalid inputs, sensitive-field exclusion, and source non-mutation.

### Validation performed

Ran the Node built-in test runner locally against both test files (`node --test tests/*.test.js`): **10 tests passed, 0 failed** (5 projection-contract tests and 5 adapter tests). The adapter tests use invented synthetic records only; no production backup records or personal data were included.

### Critical limitations

- The adapter is a prototype for view-model behavior, not a security boundary. Its identity and assignment arguments are caller-supplied and can be forged in a modified browser.
- The adapter must not be used to filter a full production dataset as a substitute for server-enforced access control.
- It is not imported by `index.html`, makes no Firebase/network calls, and performs no persistence.
- The teacher assignment list must eventually come from a trusted UID mapping; guardian student linkage must likewise come from trusted server-controlled authorization data.
- No browser integration, Firebase Emulator, Rules, production database, or deployment tests were performed.

The cloud feature flag remains disabled. Production Firebase Rules/data and the `main` branch remain untouched.

## Red-team negative tests for local role adapter (2026-12-06)

Added `tests/security-boundary-negative.test.js` with synthetic-only misuse cases. The test names intentionally mark reproduced gaps as known security gaps; a passing test here means the exploit scenario was reproduced, not that the attempted access was securely blocked.

### Results

Ran the complete local Node test suite (`node --test tests/*.test.js`) in a temporary workspace using the branch module/test contents: **14 passed, 0 failed**. This includes the 10 projection/adapter behavior tests and 4 negative boundary tests.

The negative tests confirmed:

1. **Guardian NIS spoofing is possible in the local adapter.** A caller can pass another student's NIS string and receive that student's projected profile and payments. There is no authenticated UID-to-NIS verification in this module.
2. **Teacher assignment spoofing is possible for legacy attendance rows without a `teacherCode`.** A caller can supply an expanded class list; rows without a teacher binding are included. A row explicitly bound to a different teacher was excluded in the test, but that does not solve the caller-supplied class assignment problem.
3. **Anonymous access is not modeled.** The adapter has no authentication/session input and cannot distinguish an anonymous caller from a verified user.
4. **No Bendahara/finance view is implemented in this adapter.** This is an API-scope observation only, not a test of finance authorization or production data protection.

### Required follow-up before integration

- Do not integrate this adapter as an authorization layer or use it with the full production dataset.
- Replace caller-supplied guardian NIS and teacher class lists with server-verified identity/assignment context.
- Remove legacy attendance rows without trusted teacher/class linkage from teacher-facing query results until reconciled, or expose them only through a separately authorized staff workflow.
- Enforce unauthenticated, cross-student, cross-class, wrong-role, and finance access denial in Firebase Emulator Rules and trusted server endpoints.
- Add explicit Bendahara and Pengasuh contracts only after the institution confirms the role matrix and field-level permissions.

No production Firebase Rules, data, Authentication accounts, `index.html`, or deployment were changed. Cloud sync remains disabled; this red-team exercise used synthetic fixtures only.

## Class navigation and teacher roster fail-closed update

- Added class navigation chips to the admin student panel, built from actual student data: formal grade, formal homeroom/rombel, and pondok class. Each selection filters the student table to the exact selected field/value; "Tampilkan Semua" clears the navigation filter.
- The Bendahara role can use this navigation only within its existing allowed Santri panel. Other tabs and finance authorization boundaries were not broadened.
- Teacher quick-class choices now render for every assigned class, including a single assigned class. Labels are HTML-escaped and inline handler values are URL-encoded.
- Most importantly, teacher roster lookup now returns an empty list unless a selected class exactly matches one of that teacher's recorded assigned classes. It matches formal classes against the exact jenjang or rombel field, and pondok sessions against the exact pondokKelas field. It no longer falls back to the entire student list when a class has no matches.
- The Wali portal remains scoped to the student record associated with the logged-in NIS; it does not expose a class directory or other students. This is intentional privacy behavior, not a missing class browser.
- These are client-side navigation and filtering improvements. They do not create server-enforced authorization. The app still has the previously documented monolithic local-state and client-side credential limitations. Cloud sync remains disabled and Firebase production has not been changed.
- Emulator tests and browser interaction tests have not been run in this environment. Verify the new class navigation and teacher class-scope behavior with synthetic/local data before any production release.

## Teacher attendance write-entry validation (2026-12-06)

- Added a second validation gate inside `setGuruStudentStatus()`, the function used by both checklist buttons and barcode/manual NIS entry.
- Before recording attendance, the function now verifies that the teacher session resolves to a known teacher, the NIS resolves to an existing student, the selected class is in that teacher's assigned class list, and the student belongs to that exact formal or pondok class.
- Attendance status is restricted to `Hadir`, `Sakit`, `Izin`, or `Alpa`; unsupported session categories are rejected.
- This closes a client-side workflow gap where a manually supplied NIS could reach the attendance writer without passing the roster filter.
- This remains client-side validation only. A user who can alter browser state/code may bypass it; production authorization and write validation must be enforced by trusted backend code and Firebase Rules. Emulator tests and browser interaction tests have not yet been run for this change.

## Progressive class browsing (2026-12-06)

- Admin/Pengasuh class browsing now starts with formal jenjang choices. After selecting a jenjang, the next step displays only rombel values found under that jenjang, with a back-to-jenjang action.
- Selecting a jenjang or rombel filters the student roster; pondok classes remain a separate direct navigation group.
- The all-students action clears the selected jenjang and all class filters.
- This is a navigation and usability improvement over independent simultaneous jenjang/rombel lists. It does not provide server-side access control; Wali and Guru access must continue to be enforced by trusted authorization, not by this admin browser.
- Browser regression testing has not yet been run.

## Regression automation and roster table cleanup (2026-12-06)

- Added a GitHub Actions workflow on `perbaikan-keamanan` to run inline JavaScript syntax checks, the existing local unit/negative-boundary tests, and isolated Firebase RTDB Rules Emulator tests.
- Added `tests/check-inline-js.py` to extract inline script blocks from `index.html` and run `node --check` on each block.
- Removed the stale `PIN Wali` column heading from the admin roster. The row renderer no longer emits a PIN cell, consistent with the earlier removal of guardian PIN display.
- The workflow is intended to test the draft Rules only against the synthetic emulator project ID `demo-sipontren-emulator`. It does not deploy Rules or connect to the production Firebase project.
- CI runs are pending at the time of this note; no test pass is claimed until GitHub Actions reports completion.


## Local-first save and backup-restore safeguards (2026-12-06)

- Local storage write failures are no longer silently swallowed. The app logs the error and shows a one-time warning so staff are not misled into thinking unsaved changes were safely persisted.
- JSON backup import now validates the top-level object and core students, teachers, and payments arrays before accepting it.
- Import requires explicit confirmation and triggers a download of the currently loaded data before replacement.
- The normalized candidate is written to localStorage before it replaces the in-memory appState. If parsing, validation, or localStorage persistence fails, the current in-memory data remains active.
- The file input is reset after completion/cancellation so the same backup can be selected again.
- This improves local operational safety but does not provide encrypted storage, multi-device sync, or protection against someone with direct access to the browser profile. Keep exported backups in a restricted location.
- Browser interaction and quota-exhaustion tests remain required. No production Firebase, cloud sync, database migration, or main branch changes were made.
