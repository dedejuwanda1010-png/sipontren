# Panduan Aman Uji Online Portal Wali SIPONTREN

## Prinsip dan batas biaya

- Project uji: Firebase `sipontren-staging` pada paket Spark.
- Target biaya: **Rp0**. Jangan menautkan akun penagihan, kartu pembayaran, atau mengaktifkan Blaze.
- Firebase Authentication Email/Password, Realtime Database dalam kuota Spark, App Check, dan Firebase Hosting dengan kuota gratis dapat digunakan tanpa Cloud Functions.
- Cloud Functions tidak tersedia untuk deploy pada Spark. Source Functions lama adalah artefak rancangan/tes dan **bukan bagian dari arsitektur staging gratis**.
- Jika kuota layanan berbayar Spark terlampaui, layanan terkait dapat berhenti sampai periode berikutnya. Pantau pemakaian RTDB dan Hosting.

## Arsitektur staging yang dituju

1. Wali tetap masuk menggunakan NIS + PIN 6–12 digit.
2. Browser mengubah NIS menjadi email login sintetis deterministik, lalu memanggil Firebase Authentication Email/Password langsung. PIN tidak dikirim ke RTDB dan tidak disimpan dalam kode browser.
3. UID akun Firebase Auth dipetakan ke NIS pada node privat `authorization/guardians/{uid}/students/{nis} = true`.
4. RTDB Rules mengizinkan wali membaca hanya path profil dan absensi untuk NIS yang dipetakan ke UID yang sedang login.
5. Akun dan mapping dibuat oleh alat provisioning tepercaya yang dijalankan lokal oleh pengelola menggunakan Firebase Admin SDK. File service-account dan file input kredensial tetap di komputer pengelola, tidak boleh masuk Git, browser, atau chat.
6. Akun guru dan penugasan kelas/mapel harus diprovisikan dengan proses tepercaya. Penulisan absensi guru langsung ke RTDB hanya boleh diaktifkan setelah aturan validasi write dan test emulator khusus guru lulus.

Email sintetis bukan sarana otorisasi. Otorisasi sebenarnya berasal dari Firebase Auth UID dan mapping yang hanya dapat ditulis oleh Admin SDK. Error login pada UI dibuat generik untuk mengurangi kebocoran apakah NIS terdaftar.

## Status implementasi

- `wali-online.html` menggunakan Firebase Auth Email/Password langsung; tidak lagi memanggil callable Function untuk login wali.\n- `guru-online.html` menyediakan login kode guru + PIN dan formulir pencatatan absensi ke jalur per-santri, memakai Firebase Auth + RTDB langsung.
- Konfigurasi Firebase Hosting diarahkan ke folder `hosting/` yang hanya berisi halaman portal staging; salinan portal diperiksa CI agar sama dengan sumber HTML yang ditinjau.
- PIN pada form wali dibatasi 6–12 digit.
- Draft RTDB Rules menggunakan UID mapping untuk pembacaan data wali.
- Test emulator memiliki kasus penolakan UID yang tidak dipetakan.
- Rules tetap berstatus draft; belum dipublikasikan ke project staging atau produksi.
- Konfigurasi Hosting dan halaman portal staging sudah disiapkan di branch; belum ada deploy Hosting.
- Akun staging, data uji, dan App Check belum dikonfigurasi atau dideploy.
- Portal guru dan alat provisioning guru sudah ditambahkan ke source; alur tetap berstatus draft sampai CI, uji emulator, dan uji staging aktual lulus.
- Aplikasi utama tetap offline/local; cloud writes tetap nonaktif.

## Provisioning akun wali staging (alat lokal)

Alat `functions/provision-staging-guardians.js` membuat akun Firebase Auth Email/Password dan mapping UID wali ke NIS. Contoh format input dummy tersedia di `functions/guardian-provisioning.example.json`.

- Jalankan dari komputer pengelola dengan Node.js dan dependensi Admin SDK pada `functions/package.json` telah terpasang.
- Simpan service-account JSON project staging di luar repository, lalu atur `GOOGLE_APPLICATION_CREDENTIALS` ke lokasi file tersebut.
- Buat file input lokal berisi NIS dan PIN dummy 6–12 angka. Jangan gunakan PIN nyata saat pengujian awal.
- Jalankan dry-run terlebih dahulu: `node functions/provision-staging-guardians.js path/input-lokal.json`.
- Periksa project ID, NIS, dan status akun. Hanya setelah pemeriksaan manual, tambahkan `--apply` untuk menulis ke project staging.
- File input berisi PIN mentah sementara; simpan lokal dengan akses terbatas dan hapus secara aman setelah provisioning. Jangan unggah file input atau service-account key ke Git/chat.

Alat ini menolak service-account key yang project_id-nya bukan `sipontren-staging`. Ia tidak mengubah project produksi.


## Provisioning akun guru staging (alat lokal)

Alat `functions/provision-staging-teachers.js` membuat akun Email/Password guru, menetapkan custom claim `role=teacher` melalui Admin SDK, dan menulis mapping penugasan ke `teacherAssignments/{uid}`. Contoh input dummy tersedia di `functions/teacher-provisioning.example.json`.

- Gunakan service-account JSON khusus project `sipontren-staging` dan simpan di luar repository.
- Input berisi kode guru, PIN 6–12 angka, roleType, daftar kelas, dan daftar mapel. Pastikan daftar kelas/mapel sudah disahkan pengelola; jangan mengarang penugasan.
- Jalankan dry-run terlebih dahulu: `node functions/provision-staging-teachers.js path/input-guru-lokal.json`.
- Hanya gunakan `--apply` setelah memeriksa seluruh penugasan. Skrip menolak service account dari project selain staging.
- File input mengandung PIN mentah sementara; jangan commit atau membagikannya. Hapus secara aman setelah provisioning.
- Akun guru yang dibuat belum berarti portal guru dan penulisan absensi online sudah aktif. Rules write dan portal guru masih harus dibuat serta diuji terpisah.

## Tahapan uji aman berikutnya

1. Selesaikan provisioning akun guru dan mapping penugasan tepercaya.
2. Selesaikan portal guru tanpa Cloud Functions dan aturan write absensi yang membatasi guru ke kelas/mapel yang benar.
3. Jalankan seluruh unit test dan Firebase Rules Emulator; pastikan wali A tidak dapat membaca NIS B dan guru tidak dapat menulis absensi di luar penugasannya.
4. Aktifkan provider Email/Password pada Authentication project staging saja.
5. Daftarkan domain staging pada Authentication dan App Check; App Check dapat diaktifkan setelah konfigurasi web siap.
6. Siapkan satu akun uji dan satu santri dummy (bukan data nyata), lalu uji login, logout, akses profil, listener absensi, serta akses lintas akun yang harus ditolak.
7. Setelah hasil uji lulus dan ada persetujuan eksplisit, deploy Hosting dan RTDB Rules ke project staging saja. Pastikan perintah deploy menyebut project staging secara eksplisit. Tidak ada deploy produksi sebagai bagian dari tahap ini.

## Project staging

- Project ID: `sipontren-staging`
- Realtime Database: `https://sipontren-staging-default-rtdb.asia-southeast1.firebasedatabase.app`
- Region: `asia-southeast1`
- RTDB dibuat dalam locked mode.
- Web app staging terdaftar.
- Alias CLI `staging` ditambahkan; alias `default` tetap menunjuk emulator `demo-sipontren-emulator`.

## Larangan keselamatan

- Jangan pernah mengubah project produksi `sipontren-46475`, data, Rules, atau konfigurasi Firebase produksi.
- Jangan mengaktifkan Cloud Functions, Cloud Run, atau layanan yang meminta penautan billing.
- Jangan menjalankan deploy sebelum ada persetujuan eksplisit dan pastikan project target `sipontren-staging`.
- Jangan menyimpan PIN mentah, file service-account, private key, atau secret di repository.
- Jangan mengaktifkan cloud writes pada `index.html` atau skema monolitik lama.
- Jangan menganggap portal siap produksi hanya karena halaman login terbuka. Migrasi data, backup, rekonsiliasi pembayaran, audit, dan uji isolasi lintas akun adalah pekerjaan terpisah yang memerlukan persetujuan baru.
