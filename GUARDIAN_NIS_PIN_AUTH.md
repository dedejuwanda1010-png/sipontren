# Login Wali Santri — NIS + PIN

**Status: backend scaffold only; not deployed and not connected to the live application.**

## Agreed user experience

Wali enters the child's NIS and PIN. The browser sends the credentials over Firebase callable HTTPS to `guardianSignIn`. The trusted function verifies the PIN, then returns a Firebase custom token. The client must call Firebase Authentication `signInWithCustomToken` before reading any protected data.

## Server-owned credential record

Provision one record per guardian/student relationship at:

```text
/authPrivate/guardianCredentials/{nis}
  active: true
  uid: "{opaque Firebase Auth UID}"
  pinSalt: "{random per-record salt}"
  pinHash: "{scrypt PIN hash, 64-byte hex}"
```

The `uid` must be an opaque UID created by trusted provisioning, not the NIS. The PIN hash must be generated server-side using scrypt with a unique cryptographically random salt. Never store plaintext PINs, include PINs in backups, or expose `authPrivate` to client reads.

The backend issues only the `guardian` custom claim. The client cannot choose UID, role, or linked NIS. The protected authorization mapping `/authorization/guardians/{uid}/students/{nis}` must be provisioned separately by a trusted administrator workflow and must match the credential record.

## Abuse controls

- Firebase App Check is enforced on the callable.
- Failed attempts are counted per HMAC(NIS + client IP) in a server-only rate-limit path.
- Eight failures in a 15-minute window temporarily block further attempts.
- Invalid credentials return a generic message; server errors do not reveal whether a NIS exists.
- Revisit retention/cleanup of rate-limit records before production rollout.

## Required integration before launch

1. Configure the managed secret `RATE_LIMIT_KEY_SECRET` for the Functions runtime (use a long random value), then enable Firebase Authentication in the approved project and add the web App Check provider to the app.
2. Provision guardian Auth UIDs, salted scrypt hashes, and UID-to-NIS authorization mappings from a trusted admin-only process. Do not import existing plaintext PINs directly.
3. Add Firebase Auth compat SDK to the browser and call the function, then `signInWithCustomToken(token)`.
4. Replace client-side `appState.students` NIS/PIN lookup and whole-root sync with the authenticated scoped portal.
5. Add guardian-only attendance read path and test that a guardian cannot read another student's profile, attendance, finance, or permits.
6. Test App Check, lockout behavior, account disable/recovery, PIN reset, and rate-limit cleanup in emulator/staging.
7. Review Firebase Rules and deploy only after explicit production approval.

## Safety boundary

This scaffold does not modify Firebase production data, Authentication accounts, active Rules, or deployment. Do not turn on the existing monolithic cloud sync: it reads the entire `/sipontren_v45_data` root and is incompatible with role-scoped access. The current cloud-write flag must remain disabled until the new schema and client integration are complete.

## Standalone guardian portal preview

The branch now contains `wali-online.html`, a separate, minimal guardian portal. It signs in through the callable `guardianSignIn`, then reads only:

- `/students/{nis}/profile`
- `/students/{nis}/attendance`

The Rules draft grants the linked guardian read access to the attendance child path. The portal renders records using DOM text nodes rather than interpolating database values into HTML.

### Required before this page can log in

- Deploy the Functions code to an approved staging/production Firebase project.
- Configure the Functions secret `RATE_LIMIT_KEY_SECRET`.
- Register the portal domain in Firebase App Check and replace `REPLACE_WITH_RECAPTCHA_V3_SITE_KEY` with its reCAPTCHA v3 site key.
- Enable Firebase Authentication custom-token sign-in.
- Provision Auth UID, salted PIN hash and guardian-to-NIS mapping in server-only records.
- Populate the scoped profile and attendance nodes. Existing monolithic `sipontren_v45_data` records are not automatically visible at these paths.
- Deploy reviewed Rules that include the per-student attendance read rule.

The standalone page is intentionally not linked from the live app and cannot authenticate until these prerequisites are completed. It is a preview implementation, not a live service. Do not deploy it against production until the owner approves the Firebase changes and the migration has been rehearsed on a backup.


## Login guru (pratinjau backend, belum aktif)

- Callable `teacherSignIn` menerima kode guru + PIN dan memverifikasi hash scrypt pada `authPrivate/teacherCredentials/{KODE}`.
- Credential berisi `active`, `code`, `uid`, `pinSalt`, `pinHash`.
- Mapping otorisasi wajib tersedia di `authorization/teachers/{uid}` dengan `active`, `code`, `name`, `roleType` (`sekolah` atau `pondok`), `classes[]`, dan `subjects[]`.
- UID, PIN hash, role, dan penugasan harus dibuat melalui proses admin tepercaya. Jangan menaruh PIN mentah atau membuat mapping dari browser/localStorage.
- Setelah login, callable `recordStudentAttendance` memeriksa ulang mapping guru dan profil santri sebelum menulis absensi.
- Belum dideploy atau diaktifkan. Skema ini adalah kontrak staging untuk ditinjau sebelum provisioning.
