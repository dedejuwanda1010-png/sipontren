# Draf Firebase Realtime Database Rules — SIPONTREN

**STATUS: DRAF DESAIN SAJA. JANGAN DIPUBLIKASIKAN KE PROJECT PRODUKSI.**

File `firebase-rtdb-rules.draft.json` adalah rancangan awal untuk skema role-scoped baru. Ini bukan pengganti Rules produksi saat ini dan belum siap dipasang.

## Prinsip yang diterapkan

- Default deny pada root.
- Tidak ada akses baca/tulis pada node otorisasi.
- Role menggunakan custom claims `auth.token.role` yang hanya boleh diterbitkan oleh backend tepercaya.
- Relasi Wali-ke-santri dibaca dari `/authorization/guardians/{uid}/students/{nis}`; klien tidak boleh menulis pemetaan ini.
- Penugasan Guru dibaca dari `/teacherAssignments/{uid}`; klien hanya dapat membaca node miliknya.
- Tidak ada izin tulis klien pada rancangan ini. Operasi sensitif harus melewati backend tepercaya setelah validasi dan audit.
- Akses data dibatasi pada path anak, bukan memberikan izin baca ke root koleksi.

## Asumsi skema yang belum dikonfirmasi

1. Custom claim role: `teacher`, `bendahara`, `pengasuh`, `admin`, `admissions`.
2. Pemetaan Wali: `authorization/guardians/{uid}/students/{nis} = true`.
3. Penugasan Guru: `teacherAssignments/{uid}/classes/{kelas} = true` dan `subjects/{mapel} = true`.
4. Dokumen absensi memiliki field `kelas` dan `mapel`.
5. Pengumuman memiliki field `published`.
6. Jalur data target mengikuti rancangan arsitektur yang masih perlu persetujuan pemilik proses.

Asumsi-asumsi ini harus dicocokkan dengan model data final dan seluruh workflow aplikasi sebelum aturan dapat diuji atau dipakai.

## Hal yang sengaja belum diizinkan

- Seluruh operasi write dari klien.
- Pengajuan izin Wali, unggah foto, pencatatan absensi, pembayaran, persetujuan QRIS, PPDB submit/status publik, dan perubahan pengaturan.
- Endpoint publik PPDB dan akses status milik pendaftar.
- Semua operasi lintas koleksi seperti enrolment PPDB dan persetujuan QRIS.

Operasi tersebut membutuhkan Cloud Functions/API tepercaya, validasi payload, pemeriksaan transisi status, transaksi atomik, rate limiting bila relevan, dan audit.

## Catatan penting tentang Firebase Rules

- Rules bersifat cascading. Jangan menambahkan `.read: true` atau `.write: true` pada parent karena dapat membuka seluruh child.
- Rules ini mengandalkan custom claims dan data authorization yang dibuat backend. Jangan pernah menerima role, UID mapping, NIS wali, atau daftar kelas dari input klien sebagai sumber kebenaran.
- Firebase Admin SDK melewati Rules; backend wajib memvalidasi setiap operasi secara eksplisit.
- Aturan pembacaan pada child tidak otomatis memberi izin query/list pada parent. UI harus menggunakan query/path yang sesuai.
- Penggunaan `data` pada aturan absensi hanya memeriksa record yang sudah ada; rancangan write absensi belum dibuat.

## Rencana pengujian emulator sebelum persetujuan

1. Anonymous read/write ditolak pada semua data privat.
2. Wali A dapat membaca profil/izin/keuangan santri A yang dipetakan; Wali A ditolak untuk santri B.
3. Guru hanya dapat membaca absensi untuk kelas dan mapel yang ditugaskan; guru lain dan kelas lain ditolak.
4. Bendahara dapat membaca jalur keuangan yang disetujui tetapi ditolak untuk data izin dan absensi jika tidak diberi peran terkait.
5. Pengasuh/admin hanya mendapat cakupan sesuai matriks akses yang telah disahkan.
6. Semua client write ditolak sampai endpoint tepercaya tersedia.
7. Klien tidak dapat membaca atau menulis node authorization.
8. Uji query/list, bukan hanya pembacaan satu record.

## Status keamanan

Draf ini belum dijalankan terhadap Firebase Emulator dan belum melalui review semantik Rules. Tidak ada perubahan pada Firebase Console, database produksi, Rules aktif, akun Authentication, aplikasi utama, atau deployment. Cloud sync tetap nonaktif.

## Pemeriksaan kesiapan repo untuk emulator

Pada branch ini tidak ditemukan `package.json`, `firebase.json`, atau `.firebaserc` di root repo saat pemeriksaan. Karena itu belum ada konfigurasi Firebase Emulator atau dependensi `@firebase/rules-unit-testing` yang dapat dipakai langsung dari repo. Jangan menganggap draf telah lolos parser atau emulator hanya karena file JSON tersimpan.

Langkah berikutnya adalah menambahkan konfigurasi emulator yang terisolasi (tanpa project produksi), mengunci project ID emulator, menyiapkan dependensi test, lalu menjalankan test Rules positif/negatif. Sebelum itu, ekspresi Rules dan asumsi skema di draf harus ditinjau dan diperbaiki bila perlu.

## Isolated emulator harness added (2026-12-06)

Added local emulator-only project configuration:

- `package.json` with a `test:rules` script and development dependencies for Firebase CLI, Firebase client SDK, and Rules Unit Testing.
- `firebase.json` configured for the Realtime Database emulator on localhost port 9000 and the draft Rules file.
- `.firebaserc` uses only the synthetic project ID `demo-sipontren-emulator`.
- `.gitignore` excludes installed dependencies and emulator artifacts.
- `tests/firebase-rules.emulator.test.js` contains seven emulator test cases covering anonymous denial, guardian own-vs-other student, teacher assigned-vs-unassigned class/subject, Bendahara finance boundaries, authorization mapping privacy, client write denial, Pengasuh/Admin paths, and public/published announcement reads.

### How to run locally

From the repository branch `perbaikan-keamanan` on a developer machine with Node.js/npm installed:

```sh
npm install
npm run test:rules
```

The Firebase CLI command uses `--only database` and the synthetic project ID `demo-sipontren-emulator`. It is intended to start the local emulator, run the test file, and stop the emulator. Do not replace the synthetic project ID with the production project ID.

### Validation status and limitations

The harness and test source have been committed, but the emulator suite has **not yet been executed** in this environment because dependencies/emulator binaries have not been installed and run. Therefore there is no claim that the Rules parser or tests pass yet.

The tests simulate trusted custom claims by creating authenticated test contexts. They do not test production account provisioning or prove that a real client cannot mint custom claims; in production, only a trusted Firebase Admin environment may issue custom claims. The draft schema and role matrix also remain provisional.

No Firebase production project, active Rules, live database data, Authentication users, app integration, or deployment has been changed. Cloud sync remains disabled.
