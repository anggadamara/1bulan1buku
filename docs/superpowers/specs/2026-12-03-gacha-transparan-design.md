# Spec: Web Undian Provably Fair "Subsidi 1 Buku/Bulan"

Workspace: `C:\Users\ANGGA\project\1bulan1buku`
Arsitektur: **single-file** `index.html` (HTML + CSS + Vanilla JS, native Web APIs) yang jalan identik secara lokal maupun di GitHub Pages, plus 1 file `verify.mjs` (Node stdlib) yang mengevaluasi blok `<script id="core-logic">` langsung dari `index.html` lewat `node:vm` (single source of truth).

## 1. Konstanta & Sumber Data (Single Source of Truth)

| Key | Nilai Terverifikasi |
|---|---|
| Tally Form | `https://tally.so/r/o92pZ1` |
| Google Sheet ID | `1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws` |
| Sheet CSV URL | `https://docs.google.com/spreadsheets/d/1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws/gviz/tq?tqx=out:csv` |
| Sheet View URL | `https://docs.google.com/spreadsheets/d/1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws/edit` |
| drand Chain | Quicknet (`52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971`) |
| drand `genesis_time` / `period` | `1692803367` (Unix sec) / `3` (sec) |
| drand Primary URL | `https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/{round}` |
| drand Fallback URL | `https://drand.cloudflare.com/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/{round}` |
| WIB Offset | `+25200000` ms (`UTC+7` eksplisit) |

Format CSV aktual:
- Header: `"Submission ID","Respondent ID","Submitted at","Nama","Judul Buku","1 Kalimat Alasan Pengen Baca"`
- `Submitted at` tersimpan dalam UTC dengan angka jam/bulan/tanggal bisa 1 digit (contoh: `2026-11-24 5:56:53`).

## 2. Pipeline Data & Algoritma Deterministik (`<script id="core-logic">`)

Seluruh fungsi di blok ini murni (tanpa DOM) agar bisa dieksekusi identik di browser dan `verify.mjs`.

1. **Parse CSV (RFC 4180)**: tangani koma dan newline di dalam kutip ganda serta escaped quote `""`; lewati baris dengan `Submission ID` atau `Nama` kosong.
2. **Parse Waktu WIB-eksplisit**: pecah `Submitted at` dengan regex `^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$` -> `Date.UTC(...)`. Hitung bulan/tahun peserta dan batas waktu menggunakan offset tetap WIB (`+7h`).
3. **Filter Periode & Cutoff**:
   - Cocokkan `YYYY-MM` (WIB) dengan bulan terpilih.
   - `cutoffMs = drawMs - cutoffMinutes * 60_000` (default `cutoffMinutes = 5`).
   - Pisahkan entri bulan terpilih dengan `submittedAtMs > cutoffMs` ke array `lateEntries`.
4. **Sort Stabil & Deduplikasi**:
   - Sort ascending berdasarkan `submittedAtMs`, lalu `submissionId` (lexicographical).
   - Normalisasi nama: `nama.trim().toLowerCase().replace(/\s+/g, ' ')`.
   - Pertahankan entri pertama per nama ternormalisasi ke array `eligible`; pindahkan entri berikutnya ke array `duplicateEntries`.
5. **Kalkulasi Round drand**:
   - `round = Math.ceil((drawUnixSec - 1692803367) / 3) + 1` (mengunci round pertama tepat pada atau setelah `drawUnixSec`).
   - `roundUnixSec = 1692803367 + (round - 1) * 3`.
   - Status terkunci jika `nowMs < roundUnixSec * 1000`.
6. **Kalkulasi Pemenang (SHA-256)**:
   - `canonicalList = eligible.map(e => e.submissionId).join('\n')`
   - `listHash = sha256Hex(canonicalList)`
   - `finalHash = sha256Hex(drandRandomness + '|' + listHash)`
   - `winnerIndex = Number(BigInt('0x' + finalHash.slice(0, 16)) % BigInt(eligible.length))`
   - Edge cases: `eligible.length === 0` mengembalikan `null`; `eligible.length === 1` menghasilkan `winnerIndex = 0`.

## 3. UI, URL State & Fallback

URL query params (mengisi form otomatis saat link dibuka):
- `?month=YYYY-MM&draw=YYYY-MM-DDTHH:MM&cutoff=5` (waktu dalam WIB).

Tiga bagian layar:
1. **Kontrol Periode**: input Bulan (`type="month"`), Waktu Undian WIB (`type="datetime-local"`), Cutoff menit (default `5`), tombol `Muat Data` & `Salin Link Verifikasi`, status countdown/siap.
2. **Panggung Undian**: tombol `Putar Undian` (aktif saat `eligible.length >= 1`, waktu lewat, dan seed drand ter-load), animasi reel/slot ~4 detik yang berhenti tepat di `eligible[winnerIndex]`, dan kartu pemenang (No, Nama, Judul Buku, Alasan, Submission ID). Putar ulang animasi selalu mendarat di pemenang yang sama.
3. **Audit & Bukti Kriptografi**:
   - Tabel `eligible` (No, Submission ID, Waktu Submit WIB, Nama, Judul Buku).
   - Bagian collapsible untuk `duplicateEntries` & `lateEntries` (tampilkan badge jumlah).
   - Panel Bukti: link Sheet asli, `round` + link API drand asli, `drandRandomness`, `listHash`, `finalHash`, dan baris rumus `BigInt(0x...) % N = winnerIndex`.

Fallback jaringan:
- drand: coba Primary URL dulu; jika gagal, otomatis jatuh ke Fallback URL Cloudflare sebelum menampilkan error + tombol `Coba Lagi`.
- Google Sheet: jika fetch gagal, tampilkan error + tombol `Coba Lagi` + collapsible `Paste CSV Manual` agar undian tetap bisa jalan dan diverifikasi.

## 4. Kriteria Selesai (Checkable & Exhaustive)

Pekerjaan selesai jika seluruh kondisi berikut terpenuhi:
1. `node verify.mjs` keluar dengan exit code `0` dan seluruh assert berikut lulus terhadap `<script id="core-logic">` milik `index.html`:
   - Parser CSV menangani koma dalam kutip, `""` escaped, dan baris kosong.
   - Parsing `2026-11-24 5:56:53` menghasilkan `2026-11-24 12:56:53 WIB`; `2026-11-30 18:00:00` masuk bulan `2026-12` WIB.
   - Deduplikasi nama case-insensitive & spasi berlebih menyimpan submit paling awal dan mencatat sisanya ke `duplicateEntries`.
   - Submit setelah cutoff masuk `lateEntries`.
   - Kalkulasi `round` drand akurat pada kelipatan pas 3 detik dan di tengah interval.
   - `listHash`, `finalHash`, dan `winnerIndex` 100% deterministik untuk `N = 1` dan `N > 1`.
2. `index.html` diverifikasi langsung di browser: berhasil fetch CSV live dari Sheet kamu, fetch seed live dari drand, memutar animasi sampai kartu pemenang, dan menampilkan seluruh nilai di Panel Bukti.
