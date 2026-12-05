# Audit Kesiapan SIPONTREN — Fokus Operasional

Tanggal audit: 2026-12-06
Branch: `perbaikan-keamanan`
Status: evaluasi kode; bukan persetujuan rilis.

## Hasil yang sudah terverifikasi

- GitHub Actions run #32 pada commit `dc4b93150616afb74bf96d051f5cdf997a5f335a` berhasil.
- Job mencakup pemeriksaan sintaks JavaScript inline pada aplikasi utama dan portal wali, unit/negative-boundary tests, serta Firebase RTDB Rules Emulator tests.
- Portal wali mandiri tersedia di `wali-online.html`.
- Login wali menggunakan callable Cloud Function `guardianSignIn`, validasi PIN dengan scrypt, App Check enforced, dan rate limit berbasis HMAC.
- Cloud write flag aplikasi lama masih `false`; fungsi sinkronisasi monolitik keluar lebih awal dan tidak memasang listener root.
- Rules yang baru masih berupa draft dan tidak dipublikasikan ke Firebase produksi.

## Perkembangan pratinjau backend absensi dan login guru (belum dideploy)\n\n- Ditambahkan helper validasi absensi dan otorisasi guru di `functions/attendance-core.js`.\n- Ditambahkan callable `recordStudentAttendance` di `functions/index.js`, dengan syarat Firebase Auth custom claim `role=teacher`, App Check, mapping guru tepercaya di `authorization/teachers/{uid}`, profil santri di `students/{nis}/profile`, validasi kelas/mapel/role, dan penulisan idempotent ke `students/{nis}/attendance/{requestId}`.\n- Kontrak mapping guru staging: `{ active, code, name, roleType, classes[], subjects[] }`. Mapping harus diprovisikan server-side; tidak boleh diambil dari localStorage atau input browser.\n- Ditambahkan tes unit untuk payload, pembatasan kelas/mapel/role, kelas pondok, dan retry idempotent.\n- Endpoint ini belum dihubungkan ke UI guru lama, belum dideploy, dan belum diuji dengan Firebase Emulator untuk transaksi RTDB. Integrasi UI harus menunggu backend login guru tepercaya; login kode/PIN di browser saat ini belum layak menjadi identitas online.\n\n## Perkembangan tambahan\n\n- Ditambahkan callable `teacherSignIn` untuk login kode guru + PIN. Verifikasi memakai hash scrypt di `authPrivate/teacherCredentials/{kode}` dan mapping aktif `authorization/teachers/{uid}`; token hanya diterbitkan jika keduanya cocok. Percobaan gagal dibatasi melalui rate limit HMAC.\n- Ditambahkan callable `recordStudentAttendance`, dengan syarat Firebase Auth custom claim `role=teacher`, App Check, mapping guru tepercaya di `authorization/teachers/{uid}`, profil santri di `students/{nis}/profile`, validasi kelas/mapel/role, dan penulisan idempotent ke `students/{nis}/attendance/{requestId}`.\n- Kedua callable belum dideploy atau diuji end-to-end dengan Firebase Emulator. Belum ada integrasi UI guru lama. Kredensial dan mapping wajib diprovisikan server-side.\n\n## Penghambat utama sebelum aplikasi dapat dipakai online

### 1. Skema absensi belum tersambung

Alur aplikasi utama saat ini:
- `recordStudentAttendance()` menambahkan catatan ke `appState.attendanceLogs`.
- Fungsi tersebut memanggil `persistNode('attendanceLogs')`.
- `persistNode()` menyimpan lokal; penulisan cloud hanya terjadi bila flag cloud write diaktifkan.
- Portal wali justru membaca `students/{nis}/attendance`.

Akibatnya, meskipun login portal nanti aktif, absensi yang dibuat melalui alur utama belum otomatis muncul di portal wali. Diperlukan endpoint/backend tepercaya untuk menerima absensi yang tervalidasi, memeriksa identitas/penugasan guru, lalu menulis record ke jalur per-santri. Jangan mengaktifkan flag monolitik sebagai jalan pintas.

### 2. Data profil dan mapping akun belum diprovisikan

Portal memerlukan:
- `students/{nis}/profile`
- `students/{nis}/attendance`
- `authPrivate/guardianCredentials/{nis}`
- `authorization/guardians/{uid}/students/{nis}`

Data tersebut belum dimigrasikan/dibuat pada staging. Credential harus berupa hash scrypt + salt, bukan PIN mentah. UID dan mapping harus dibuat melalui proses tepercaya.

### 3. Konfigurasi App Check dan Functions belum selesai

- Site key reCAPTCHA v3 pada portal masih placeholder.
- Secret `RATE_LIMIT_KEY_SECRET` belum dipasang pada runtime Functions.
- Cloud Function belum dideploy.
- Belum ada domain hosting final yang didaftarkan untuk App Check.

### 4. Rules masih perlu review skema

Rules draft mengasumsikan model role, mapping guardian, dan pasangan kelas–mapel guru. Asumsi ini harus dicocokkan dengan data otoritatif dan kebutuhan seluruh role sebelum digunakan. Tidak boleh mengganti Rules produksi dengan draft ini.

### 5. Perlu periksa kredensial contoh di frontend

Seed/default data pada aplikasi utama memuat contoh PIN untuk akun contoh guru. Sebelum rilis online:
- Pastikan data tersebut hanya fixture/demo dan tidak digunakan sebagai akun nyata.
- Hapus atau nonaktifkan kredensial contoh dari build produksi.
- Semua autentikasi harus diverifikasi backend; jangan mengandalkan PIN di browser/localStorage.

## Rencana kerja yang direkomendasikan

1. Buat Firebase project staging terpisah dan pastikan project ID tidak sama dengan project produksi.
2. Tetapkan schema final per-santri dan kontrak absensi.
3. Buat endpoint callable absensi yang memverifikasi role guru, pasangan kelas–mapel, NIS, status, tanggal, dan idempotensi.
4. Buat unit tests serta emulator tests untuk endpoint absensi dan isolasi lintas santri.
5. Tambahkan proses provisioning akun wali uji dan fixture data staging.
6. Deploy Functions, Rules, App Check, dan Hosting ke staging saja.
7. Uji skenario ujung-ke-ujung: guru mencatat absensi -> backend menyimpan -> wali anak tersebut melihat update -> wali lain ditolak.
8. Setelah staging lulus, lakukan backup produksi, dry-run migrasi, dan rekonsiliasi semua koleksi sebelum rencana produksi disetujui terpisah.

## Batas keselamatan

Tidak ada perubahan pada Firebase produksi, Authentication, Rules aktif, data live, hosting, atau branch `main`. Jangan mengaktifkan `FIREBASE_CLOUD_WRITES_ENABLED` sampai autentikasi role-scoped dan migrasi selesai serta teruji.
