# Subsidi 1 Buku/Bulan

## 1. Ringkasan & Cara Kerja Transparan

Alat undian statis (`index.html`) ini mengambil data peserta dari Google Sheet, membuang entri duplikat per periode, dan memilih pemenang secara deterministik menggunakan random beacon publik `drand.love` Quicknet. Nomor round `drand.love` dikunci sebelum jam undian tiba sehingga angka acak tidak bisa dipilih setelah daftar peserta diketahui, dan siapa pun bisa membuka link yang sama untuk menghitung ulang pemenang yang identik.

Rumus penentuan pemenang menggunakan `SHA-256(seed|listHash) mod N`, dengan `seed` dari round `drand.love` Quicknet pada jam undian, `listHash` sebagai hash SHA-256 daftar peserta sah, dan `N` sebagai jumlah peserta sah.

Tautan data:
- Form pendaftaran Tally: https://tally.so/r/o92pZ1
- Google Sheet pendaftar: https://docs.google.com/spreadsheets/d/1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws/edit

## 2. Cara Jalan Lokal & Publish ke GitHub Pages

Untuk menjalankan di komputer lokal, buka `index.html` langsung di browser atau jalankan server lokal di folder proyek dengan `npx serve .` atau `python -m http.server`. Untuk menguji logika pengundian secara lokal, jalankan `node verify.mjs`.

Untuk publish gratis ke GitHub Pages dalam 3 langkah:
1. Push repository ini ke GitHub dengan visibilitas publik.
2. Buka menu Settings lalu Pages pada repository tersebut.
3. Pada bagian Build and deployment, pilih Deploy from a branch, arahkan ke branch `master` dengan folder `/ (root)`, lalu simpan hingga link GitHub Pages aktif.

## 3. Alur Pengundian Bulanan (Anti-Curang)

1. Sebelum waktu cutoff (misal 19:55 WIB), bagikan link verifikasi berisi parameter periode dan jadwal undian ke grup WhatsApp atau Story WhatsApp, dengan format `?month=YYYY-MM&draw=YYYY-MM-DDTHH:MM&cutoff=5`. Dari link tersebut, peserta sudah bisa melihat jam undian dan nomor round `drand.love` sebelum angkanya terbit.
2. Setelah jam undian lewat (misal 20:00 WIB), mulai rekam layar OBS satu kali tanpa cut, klik `Putar Undian`, lalu kirim video rekaman bersama link verifikasi yang sama ke grup WhatsApp.

## 4. Checklist Setting OBS & Skrip Rekam Uncut

Pastikan setting OBS berikut aktif sebelum mulai merekam:
- [ ] Atur Base dan Output Resolution ke `1920x1080` (1080p) dengan `30fps`.
- [ ] Set format rekaman Output ke `MKV`, lalu aktifkan remux otomatis ke `MP4` di OBS Settings > Advanced supaya file rekaman tetap aman jika aplikasi crash.
- [ ] Atur audio sesuai kebutuhan (pakai mic atau tanpa audio).
- [ ] Tambahkan source Window Capture yang diarahkan ke browser Chrome, dan jangan crop bagian atas jendela karena URL bar wajib terlihat jelas di video sebagai bukti alamat web dan parameter periode.

Ikuti urutan rekam 1x take tanpa cut berikut (durasi sekitar 30-45 detik):
1. Tunjukkan URL bar browser dan jam sistem (WIB) di layar.
2. Klik `Muat Data`, lalu tunjukkan daftar peserta sah beserta `Log Pengecualian` (mencakup duplikat nama maupun pendaftar yang lewat batas waktu submit) jika ada.
3. Klik `Putar Undian`, lalu tunggu sampai animasi berhenti di Kartu Pemenang.
4. Scroll ke Panel Bukti Kriptografi, lalu klik link API `drand.love` untuk menunjukkan bahwa nilai field `"randomness"` di tab JSON `api.drand.sh` sama persis dengan `drandRandomness (Seed Publik)` di halaman undian.
