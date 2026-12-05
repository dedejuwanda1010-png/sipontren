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
3. Penugasan Guru: `teacherAssignments/{uid}/classes/{kelas}/subjects/{mapel} = true` (pasangan kelas–mapel yang ditugaskan).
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
- Penugasan Guru pada draf yang diperbarui memeriksa pasangan kelas–mapel secara bersarang: `classes/{kelas}/subjects/{mapel}`. Ini mencegah kombinasi silang kelas dan mapel yang masing-masing ada dalam daftar tetapi tidak ditugaskan sebagai pasangan. Struktur ini tetap asumsi desain dan wajib dicocokkan dengan sumber penugasan resmi sebelum digunakan.

## Rencana pengujian emulator sebelum persetujuan

1. Anonymous read/write ditolak pada semua data privat.
2. Wali A dapat membaca profil/izin/keuangan santri A yang dipetakan; Wali A ditolak untuk santri B.
3. Guru hanya dapat membaca absensi untuk kelas dan mapel yang ditugaskan; guru lain dan kelas lain ditolak.
4. Bendahara dapat membaca jalur keuangan yang disetujui tetapi ditolak untuk data izin dan absensi jika tidak diberi peran terkait.
5. Pengasuh/admin hanya mendapat cakupan sesuai matriks akses yang telah disahkan.
6. Semua client write ditolak sampai endpoint tepercaya tersedia.
7. Klien tidak dapat membaca atau menulis node authorization.
8. Uji query/list dan parent-path, bukan hanya pembacaan satu record.

## Status keamanan

Draf ini belum dijalankan terhadap Firebase Emulator dan belum melalui review semantik Rules. Tidak ada perubahan pada Firebase Console, database produksi, Rules aktif, akun Authentication, aplikasi utama, atau deployment. Cloud sync tetap nonaktif.

## Isolated emulator harness added (2026-12-06)

Konfigurasi emulator lokal yang terisolasi telah ditambahkan:

- `package.json` berisi script `test:rules` dan dependensi pengembangan Firebase CLI, Firebase client SDK, serta Rules Unit Testing.
- `firebase.json` mengarahkan emulator Realtime Database ke localhost port 9000 dan menggunakan file Rules draf.
- `.firebaserc` hanya menggunakan project ID sintetis `demo-sipontren-emulator`.
- `.gitignore` mengecualikan dependensi terpasang dan artefak emulator.
- `tests/firebase-rules.emulator.test.js` berisi sembilan skenario emulator: anonymous, akses Wali sendiri/lain, Guru ditugaskan/tidak, batas Bendahara, privasi mapping authorization, penolakan client write, privasi data penugasan Guru berdasarkan UID, cakupan Pengasuh/Admin, pengumuman publik, serta pembatasan baca parent/koleksi.

### Cara menjalankan secara lokal

Dari branch `perbaikan-keamanan` pada komputer pengembang dengan Node.js/npm:

```sh
npm install
npm run test:rules
```

Perintah Firebase CLI memakai `--only database` dan project ID sintetis `demo-sipontren-emulator`. Jangan mengganti project ID tersebut dengan project produksi.

### Status validasi dan keterbatasan

Harness dan sumber test sudah disimpan di branch, tetapi suite emulator **belum dijalankan** di lingkungan ini. Karena itu belum ada klaim bahwa parser Rules atau test telah lulus.

Test mensimulasikan custom claims tepercaya dengan membuat konteks autentikasi test. Test tidak memeriksa provisioning akun produksi dan tidak membuktikan bahwa klien nyata tidak dapat menerbitkan custom claims; di produksi, hanya lingkungan Firebase Admin tepercaya yang boleh menerbitkan custom claims. Skema dan matriks role juga masih sementara.

Belum ada perubahan pada project Firebase produksi, Rules aktif, data database live, akun Authentication, integrasi aplikasi, atau deployment. Cloud sync tetap nonaktif.


## Exact teacher class-subject authorization (2026-12-06)

- Updated the draft attendance read rule to require the exact nested assignment `teacherAssignments/{uid}/classes/{kelas}/subjects/{mapel} === true`.
- Updated synthetic emulator fixtures to model explicit class-subject pairs.
- Added a negative cross-pair case: a teacher assigned `VII-A/IPA` cannot read `VII-A/IPS`, even if that subject might be assigned in another class.
- This is still a draft schema assumption. Do not populate production authorization mappings or deploy these Rules until the institution confirms the authoritative assignment model. No production Firebase data or Rules were changed.
