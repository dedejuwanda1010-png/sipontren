# Panduan Aman Uji Online Portal Wali SIPONTREN

## Rekomendasi alamat aplikasi

Untuk aplikasi ini, pilihan utama adalah **Firebase Hosting** pada project Firebase yang sama dengan Cloud Functions dan Realtime Database. Alasannya:
- Hosting, callable Functions, App Check, dan RTDB berada dalam satu ekosistem.
- Domain hosting stabil dan dapat didaftarkan sebagai domain yang diizinkan untuk Authentication/App Check.
- Tidak perlu membuka akses database atau fungsi ke domain hosting pihak ketiga.

GitHub Pages dapat dipakai untuk pratinjau statis, tetapi bukan pilihan utama untuk portal produksi yang memakai Firebase callable Functions dan App Check. Jika pesantren sudah memiliki domain sendiri, domain tersebut dapat diarahkan ke Firebase Hosting setelah konfigurasi DNS dan verifikasi.

## Status saat dokumen ini dibuat

- Portal: `wali-online.html` tersedia pada branch `perbaikan-keamanan`.
- Cloud Function: `guardianSignIn` tersedia di source, belum dideploy.
- App Check: kode portal masih menunggu reCAPTCHA v3 site key yang terdaftar untuk domain final.
- RTDB Rules: `firebase-rtdb-rules.draft.json` adalah draft; belum dipublikasikan.
- Cloud writes aplikasi lama: tetap nonaktif.
- Tidak ada migrasi atau perubahan data produksi yang dilakukan.

## Urutan aktivasi yang aman

1. Buat project Firebase staging terpisah terlebih dahulu. Jangan memakai database produksi untuk uji coba.
2. Siapkan Firebase Hosting dan domain uji. Jika belum ada domain pesantren, gunakan domain default Firebase Hosting untuk staging.
3. Daftarkan domain uji pada daftar domain Authentication dan App Check.
4. Buat reCAPTCHA v3 site key untuk domain yang tepat. Site key boleh berada di frontend; secret key tidak boleh masuk Git.
5. Simpan `RATE_LIMIT_KEY_SECRET` sebagai secret Cloud Functions melalui Firebase/Google Cloud secret manager, bukan di file repository.
6. Deploy Cloud Functions ke staging saja.
7. Siapkan akun Auth uji dan node server-owned `authPrivate/guardianCredentials/{nis}`. PIN disimpan sebagai hash scrypt + salt; jangan simpan PIN mentah.
8. Siapkan pemetaan `authorization/guardians/{uid}/students/{nis} = true` pada staging.
9. Terapkan RTDB Rules pada staging, lalu uji wali A tidak dapat membaca profil/absensi wali B.
10. Isi data profil dan absensi contoh di jalur `students/{nis}/profile` dan `students/{nis}/attendance`.
11. Uji login, logout, pembatasan percobaan, App Check, dan listener absensi real-time.
12. Baru rencanakan migrasi produksi setelah backup lengkap, dry-run, dan rekonsiliasi jumlah data (termasuk catatan pembayaran). Migrasi produksi harus menjadi langkah persetujuan terpisah.

## Struktur data minimum untuk akun wali uji

Contoh konseptual (bukan data produksi):

- `authPrivate/guardianCredentials/TEST001/uid`: UID Firebase Auth akun wali
- `authPrivate/guardianCredentials/TEST001/active`: `true`
- `authPrivate/guardianCredentials/TEST001/pinSalt`: salt acak
- `authPrivate/guardianCredentials/TEST001/pinHash`: hasil scrypt PIN + salt
- `authorization/guardians/{uid}/students/TEST001`: `true`
- `students/TEST001/profile`: profil santri uji
- `students/TEST001/attendance`: riwayat absensi contoh

Jangan pernah membuka `authPrivate` untuk pembacaan klien. Pastikan Rules default-deny tetap berlaku.

## Catatan sebelum produksi

Draft Rules saat ini hanya mengatur pembacaan jalur terstruktur tertentu. Aplikasi lama masih menggunakan skema monolitik dan belum seluruh alur absensi guru ditulis ke jalur per-santri. Karena itu, Portal Wali tidak boleh dianggap siap produksi hanya karena halaman login dapat dibuka. Perlu migrasi terencana dan pengujian isolasi lintas akun terlebih dahulu.


## Firebase staging yang sudah dibuat

- Project ID: `sipontren-staging`
- Realtime Database: `https://sipontren-staging-default-rtdb.asia-southeast1.firebasedatabase.app`
- Region: `asia-southeast1`
- RTDB dibuat dalam locked mode.
- Web app staging terdaftar; konfigurasi Web SDK staging dipasang pada `wali-online.html`.
- Alias CLI `staging` ditambahkan pada `.firebaserc`; alias `default` tetap menunjuk emulator `demo-sipontren-emulator`.

**Batas aman:** perubahan ini hanya konfigurasi source code pada branch `perbaikan-keamanan`. Belum ada deploy Hosting/Functions/Rules, belum ada pembuatan akun Auth, belum ada secret, dan belum ada data uji yang ditulis ke Firebase. Jangan jalankan perintah deploy tanpa memilih project `staging` secara eksplisit. Project produksi `sipontren-46475` tidak ditambahkan sebagai alias CLI.
