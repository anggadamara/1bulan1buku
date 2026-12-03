# Web Undian Provably Fair "Subsidi 1 Buku/Bulan" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a single-file, zero-backend, provably fair monthly book giveaway web app (`index.html`) backed by Google Sheets public CSV and `drand.love` Quicknet randomness, verified by a Node.js self-check (`verify.mjs`) and ready for OBS recording + GitHub Pages sharing.

**Architecture:** Single self-contained `index.html` split internally into two `<script>` tags: `<script id="core-logic">` (pure, DOM-free functions for CSV parsing, WIB timezone handling, deduplication, drand round math, and SHA-256 winner selection) and `<script id="app-ui">` (DOM rendering, URL query state, live fetch with fallbacks, countdown, and slot animation). `verify.mjs` loads `<script id="core-logic">` directly from `index.html` using `node:vm` so test assertions run against the exact production code with zero duplication.

**Tech Stack:** HTML5, Vanilla CSS3, Vanilla ES2022 JS, Web Crypto API (`crypto.subtle.digest`), Node.js stdlib (`node:fs`, `node:vm`, `node:assert/strict`, `node:crypto`). Zero external packages, zero build step.

**Spec:** `docs/superpowers/specs/2026-12-03-gacha-transparan-design.md`

## Global Constraints

- Workspace path: `C:\Users\ANGGA\project\1bulan1buku`
- Single-file app deliverable: `index.html` (works identically via local file/server and GitHub Pages; zero npm/bundler/external CDN dependencies)
- Google Sheet ID: `1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws`
- Sheet CSV URL: `https://docs.google.com/spreadsheets/d/1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws/gviz/tq?tqx=out:csv`
- Sheet View URL: `https://docs.google.com/spreadsheets/d/1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws/edit`
- Tally CSV header: `"Submission ID","Respondent ID","Submitted at","Nama","Judul Buku","1 Kalimat Alasan Pengen Baca"`
- `Submitted at` source timezone: UTC, format `YYYY-M-D H:m:s` (unpadded single digits allowed)
- Display & period boundary timezone: WIB (`UTC+7`, fixed offset `+25200000` ms)
- drand Quicknet chain hash: `52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971`
- drand `genesis_time`: `1692803367` (Unix sec), `period`: `3` (sec)
- drand Primary URL: `https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/{round}`
- drand Fallback URL: `https://drand.cloudflare.com/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/{round}`
- Shell on Windows: PowerShell 5.1 (use `;` instead of `&&`)

---

### Task 1: Core Provably Fair Logic & Automated Test Harness

**Files:**
- Create: `C:\Users\ANGGA\project\1bulan1buku\verify.mjs`
- Create: `C:\Users\ANGGA\project\1bulan1buku\index.html` (minimal shell + `<script id="core-logic">`)

**Interfaces:**
- Consumes: none (first task)
- Produces (exported on `globalThis.GachaCore` inside `<script id="core-logic">` in `index.html`):
  - `CONFIG`: `{ SHEET_ID, SHEET_CSV_URL, SHEET_VIEW_URL, DRAND_CHAIN, DRAND_GENESIS, DRAND_PERIOD, DRAND_PRIMARY_BASE, DRAND_FALLBACK_BASE, WIB_OFFSET_MS }`
  - `parseCsv(text: string): string[][]`
  - `parseTallyUtcMs(str: string): number` (epoch ms; throws on invalid format)
  - `getWibMonthKey(utcMs: number): string` (`"YYYY-MM"` in WIB)
  - `formatWibDateTime(utcMs: number): string` (`"YYYY-MM-DD HH:MM:SS WIB"`)
  - `parseWibDateTimeInput(str: string): number` (`"YYYY-MM-DDTHH:MM"` in WIB -> epoch ms)
  - `normalizeName(name: string): string`
  - `computeDrandRound(drawUnixSec: number): number`
  - `roundToUnixSec(round: number): number`
  - `prepareParticipants(csvText: string, monthKey: string, drawMs: number, cutoffMinutes?: number): { eligible: Entry[], duplicateEntries: ExcludedEntry[], lateEntries: ExcludedEntry[], totalInMonth: number }`
  - `sha256Hex(text: string): Promise<string>`
  - `computeWinner(eligible: Entry[], drandRandomness: string): Promise<{ winner: Entry, winnerIndex: number, listHash: string, finalHash: string, prefixHex: string, bigIntValue: string } | null>`

- [ ] **Step 1: Initialize git repo and commit the spec & plan**

Run in `C:\Users\ANGGA\project\1bulan1buku`:
```powershell
Set-Location "C:\Users\ANGGA\project\1bulan1buku"; git init; git add docs/; git commit -m "docs: add provably fair gacha spec and implementation plan"
```
Expected: git repository initialized and 2 docs files committed cleanly.

- [ ] **Step 2: Write the failing test harness (`verify.mjs`)**

Create `C:\Users\ANGGA\project\1bulan1buku\verify.mjs`:
```js
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const match = html.match(/<script id="core-logic">([\s\S]*?)<\/script>/);
assert.ok(match, 'index.html must contain <script id="core-logic">');

const context = vm.createContext({
  globalThis: {},
  crypto: webcrypto,
  TextEncoder,
  BigInt,
  Date,
  Math,
  Number,
  String,
  Array,
  Object,
  Map,
  Set,
  Error,
  RegExp,
});
context.globalThis = context;
vm.runInContext(match[1], context);

const core = context.GachaCore;
assert.ok(core, 'GachaCore must be defined on globalThis');

// 1. RFC 4180 CSV parser: quotes, commas inside quotes, escaped quotes, empty rows
const rawCsv = [
  '"Submission ID","Respondent ID","Submitted at","Nama","Judul Buku","1 Kalimat Alasan Pengen Baca"',
  '"id1","r1","2026-11-24 5:56:53","Angga Damara Putra","Atomic Habits, Vol 1","Biar ""konsisten"" tiap hari"',
  '"id2","r2","2026-11-30 18:00:00","Budi Santoso","Filosofi Teras","Pengen belajar stoikisme"',
  '"","","","","",""',
].join('\n');

const rows = core.parseCsv(rawCsv);
assert.equal(rows.length, 4);
assert.equal(rows[1][4], 'Atomic Habits, Vol 1');
assert.equal(rows[1][5], 'Biar "konsisten" tiap hari');

// 2. UTC -> WIB parsing & month boundary
const tNov = core.parseTallyUtcMs('2026-11-24 5:56:53');
assert.equal(core.formatWibDateTime(tNov), '2026-11-24 12:56:53 WIB');
assert.equal(core.getWibMonthKey(tNov), '2026-11');

const tDecBoundary = core.parseTallyUtcMs('2026-11-30 18:00:00');
assert.equal(core.formatWibDateTime(tDecBoundary), '2026-12-01 01:00:00 WIB');
assert.equal(core.getWibMonthKey(tDecBoundary), '2026-12');

// 3. WIB datetime-local parsing
const drawMs = core.parseWibDateTimeInput('2026-12-31T20:00');
assert.equal(core.formatWibDateTime(drawMs), '2026-12-31 20:00:00 WIB');

// 4. Filter period, cutoff, stable sort, and deduplication
const decCsv = [
  '"Submission ID","Respondent ID","Submitted at","Nama","Judul Buku","1 Kalimat Alasan Pengen Baca"',
  '"s3","r3","2026-12-31 12:56:00","Terlambat","Buku Telat","Lewat 19:55 WIB"',
  '"s2","r2","2026-12-10 05:00:00","  andi   pratama ","Buku Kedua","Submit dobel"',
  '"s1","r1","2026-12-05 05:00:00","Andi Pratama","Buku Pertama","Submit pertama"',
  '"s4","r4","2026-12-05 05:00:00","Citra Dewi","Buku Citra","Sama persis waktunya"',
  '"s0","r0","2026-11-24 5:56:53","Angga","Test Nov","Bulan lalu"',
].join('\n');

const prepared = core.prepareParticipants(decCsv, '2026-12', drawMs, 5);
assert.equal(prepared.eligible.length, 2);
assert.equal(prepared.eligible[0].submissionId, 's1');
assert.equal(prepared.eligible[1].submissionId, 's4');
assert.equal(prepared.duplicateEntries.length, 1);
assert.equal(prepared.duplicateEntries[0].submissionId, 's2');
assert.equal(prepared.lateEntries.length, 1);
assert.equal(prepared.lateEntries[0].submissionId, 's3');

// 5. drand Quicknet round math (exact boundary & mid-interval)
const genesis = core.CONFIG.DRAND_GENESIS; // 1692803367
assert.equal(core.computeDrandRound(genesis), 1);
assert.equal(core.computeDrandRound(genesis + 3), 2);
assert.equal(core.computeDrandRound(genesis + 1), 2);
assert.equal(core.roundToUnixSec(2), genesis + 3);

// 6. Deterministic SHA-256 winner (N=0, N=1, N>1)
const seed = 'a'.repeat(64);
assert.equal(await core.computeWinner([], seed), null);

const single = await core.computeWinner([prepared.eligible[0]], seed);
assert.equal(single.winnerIndex, 0);
assert.equal(single.winner.submissionId, 's1');

const res1 = await core.computeWinner(prepared.eligible, seed);
const res2 = await core.computeWinner(prepared.eligible, seed);
assert.deepEqual(res1, res2);
assert.equal(res1.listHash.length, 64);
assert.equal(res1.finalHash.length, 64);
assert.ok(res1.winnerIndex >= 0 && res1.winnerIndex < prepared.eligible.length);

console.log('ALL VERIFY CHECKS PASSED');
```

- [ ] **Step 3: Run test to verify it fails**

Run:
```powershell
Set-Location "C:\Users\ANGGA\project\1bulan1buku"; node verify.mjs
```
Expected: FAIL with `ENOENT: no such file or directory, open '...index.html'`.

- [ ] **Step 4: Implement minimal `index.html` with `<script id="core-logic">`**

Create `C:\Users\ANGGA\project\1bulan1buku\index.html`:
```html
<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Undian Subsidi 1 Buku/Bulan</title>
</head>
<body>
  <div id="app"></div>
  <script id="core-logic">
    (() => {
      const SHEET_ID = '1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws';
      const DRAND_CHAIN = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';

      const CONFIG = {
        SHEET_ID,
        SHEET_CSV_URL: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv`,
        SHEET_VIEW_URL: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit`,
        DRAND_CHAIN,
        DRAND_GENESIS: 1692803367,
        DRAND_PERIOD: 3,
        DRAND_PRIMARY_BASE: `https://api.drand.sh/${DRAND_CHAIN}/public`,
        DRAND_FALLBACK_BASE: `https://drand.cloudflare.com/${DRAND_CHAIN}/public`,
        WIB_OFFSET_MS: 7 * 3600 * 1000,
      };

      function parseCsv(text) {
        const rows = [];
        let row = [];
        let field = '';
        let inQuotes = false;

        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (inQuotes) {
            if (ch === '"') {
              if (text[i + 1] === '"') {
                field += '"';
                i++;
              } else {
                inQuotes = false;
              }
            } else {
              field += ch;
            }
          } else if (ch === '"') {
            inQuotes = true;
          } else if (ch === ',') {
            row.push(field);
            field = '';
          } else if (ch === '\r') {
            if (text[i + 1] === '\n') i++;
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
          } else if (ch === '\n') {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
          } else {
            field += ch;
          }
        }
        if (field.length > 0 || row.length > 0) {
          row.push(field);
          rows.push(row);
        }
        return rows;
      }

      function parseTallyUtcMs(str) {
        const m = String(str || '').trim().match(
          /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/
        );
        if (!m) throw new Error(`Format waktu tidak valid: ${str}`);
        return Date.UTC(
          Number(m[1]),
          Number(m[2]) - 1,
          Number(m[3]),
          Number(m[4]),
          Number(m[5]),
          Number(m[6])
        );
      }

      function pad2(n) {
        return String(n).padStart(2, '0');
      }

      function getWibParts(utcMs) {
        const d = new Date(utcMs + CONFIG.WIB_OFFSET_MS);
        return {
          y: d.getUTCFullYear(),
          m: d.getUTCMonth() + 1,
          d: d.getUTCDate(),
          hh: d.getUTCHours(),
          mm: d.getUTCMinutes(),
          ss: d.getUTCSeconds(),
        };
      }

      function getWibMonthKey(utcMs) {
        const p = getWibParts(utcMs);
        return `${p.y}-${pad2(p.m)}`;
      }

      function formatWibDateTime(utcMs) {
        const p = getWibParts(utcMs);
        return `${p.y}-${pad2(p.m)}-${pad2(p.d)} ${pad2(p.hh)}:${pad2(p.mm)}:${pad2(p.ss)} WIB`;
      }

      function parseWibDateTimeInput(str) {
        const m = String(str || '').trim().match(
          /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/
        );
        if (!m) throw new Error(`Format datetime WIB tidak valid: ${str}`);
        const wibAsUtc = Date.UTC(
          Number(m[1]),
          Number(m[2]) - 1,
          Number(m[3]),
          Number(m[4]),
          Number(m[5]),
          Number(m[6] || 0)
        );
        return wibAsUtc - CONFIG.WIB_OFFSET_MS;
      }

      function normalizeName(name) {
        return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
      }

      function computeDrandRound(drawUnixSec) {
        return Math.ceil((drawUnixSec - CONFIG.DRAND_GENESIS) / CONFIG.DRAND_PERIOD) + 1;
      }

      function roundToUnixSec(round) {
        return CONFIG.DRAND_GENESIS + (round - 1) * CONFIG.DRAND_PERIOD;
      }

      function prepareParticipants(csvText, monthKey, drawMs, cutoffMinutes = 5) {
        const rows = parseCsv(csvText);
        if (rows.length <= 1) {
          return { eligible: [], duplicateEntries: [], lateEntries: [], totalInMonth: 0 };
        }

        const header = rows[0].map((h) => h.trim());
        const idxId = header.indexOf('Submission ID');
        const idxTime = header.indexOf('Submitted at');
        const idxName = header.indexOf('Nama');
        const idxBook = header.indexOf('Judul Buku');
        const idxReason = header.indexOf('1 Kalimat Alasan Pengen Baca');

        if (idxId < 0 || idxTime < 0 || idxName < 0) {
          throw new Error('Header CSV tidak sesuai format Tally (Submission ID, Submitted at, Nama).');
        }

        const cutoffMs = drawMs - cutoffMinutes * 60 * 1000;
        const inMonth = [];
        const lateEntries = [];

        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          const submissionId = (r[idxId] || '').trim();
          const name = (r[idxName] || '').trim();
          if (!submissionId || !name) continue;

          const submittedAtMs = parseTallyUtcMs(r[idxTime]);
          if (getWibMonthKey(submittedAtMs) !== monthKey) continue;

          const entry = {
            submissionId,
            submittedAtMs,
            submittedAtWib: formatWibDateTime(submittedAtMs),
            name,
            normalizedName: normalizeName(name),
            book: (r[idxBook] || '').trim(),
            reason: (r[idxReason] || '').trim(),
          };

          if (submittedAtMs > cutoffMs) {
            lateEntries.push({ ...entry, excludedReason: 'Lewat batas waktu submit' });
          } else {
            inMonth.push(entry);
          }
        }

        inMonth.sort((a, b) =>
          a.submittedAtMs !== b.submittedAtMs
            ? a.submittedAtMs - b.submittedAtMs
            : a.submissionId.localeCompare(b.submissionId)
        );
        lateEntries.sort((a, b) => a.submittedAtMs - b.submittedAtMs);

        const seen = new Set();
        const eligible = [];
        const duplicateEntries = [];

        for (const entry of inMonth) {
          if (seen.has(entry.normalizedName)) {
            duplicateEntries.push({ ...entry, excludedReason: 'Duplikat nama' });
          } else {
            seen.add(entry.normalizedName);
            eligible.push(entry);
          }
        }

        return {
          eligible,
          duplicateEntries,
          lateEntries,
          totalInMonth: inMonth.length + lateEntries.length,
        };
      }

      async function sha256Hex(text) {
        const bytes = new TextEncoder().encode(text);
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      }

      async function computeWinner(eligible, drandRandomness) {
        if (!eligible || eligible.length === 0) return null;
        const canonicalList = eligible.map((e) => e.submissionId).join('\n');
        const listHash = await sha256Hex(canonicalList);
        const finalHash = await sha256Hex(`${drandRandomness}|${listHash}`);
        const prefixHex = finalHash.slice(0, 16);
        const bigIntVal = BigInt('0x' + prefixHex);
        const winnerIndex = Number(bigIntVal % BigInt(eligible.length));

        return {
          winner: eligible[winnerIndex],
          winnerIndex,
          listHash,
          finalHash,
          prefixHex,
          bigIntValue: bigIntVal.toString(),
        };
      }

      globalThis.GachaCore = {
        CONFIG,
        parseCsv,
        parseTallyUtcMs,
        getWibMonthKey,
        formatWibDateTime,
        parseWibDateTimeInput,
        normalizeName,
        computeDrandRound,
        roundToUnixSec,
        prepareParticipants,
        sha256Hex,
        computeWinner,
      };
    })();
  </script>
</body>
</html>
```

- [ ] **Step 5: Run test to verify it passes**

Run:
```powershell
Set-Location "C:\Users\ANGGA\project\1bulan1buku"; node verify.mjs
```
Expected: `ALL VERIFY CHECKS PASSED` with exit code `0`.

- [ ] **Step 6: Commit Task 1**

Run:
```powershell
Set-Location "C:\Users\ANGGA\project\1bulan1buku"; git add index.html verify.mjs; git commit -m "feat: implement provably fair core logic and verify harness"
```
Expected: clean commit with `index.html` and `verify.mjs`.

---

### Task 2: Complete UI, Spin Animation, Live Fetch & Fallbacks

**Files:**
- Modify: `C:\Users\ANGGA\project\1bulan1buku\index.html` (add `<style>`, semantic HTML layout, and `<script id="app-ui">`)

**Interfaces:**
- Consumes: `window.GachaCore` (`CONFIG`, `prepareParticipants`, `computeDrandRound`, `roundToUnixSec`, `parseWibDateTimeInput`, `formatWibDateTime`, `computeWinner`)
- Produces: complete interactive single-file web application supporting URL params `?month=YYYY-MM&draw=YYYY-MM-DDTHH:MM&cutoff=5`.

- [ ] **Step 1: Add CSS styling and 3-section HTML structure to `index.html`**

Update `index.html` (preserving `<script id="core-logic">` byte-for-byte) with:
- Clean, high-contrast typography & spacing optimized for both 1080p OBS recording and mobile WhatsApp verification (dark-slate ink on warm paper background, monospace for hashes/IDs, accessible contrast >= 4.5:1).
- Section 1 (`Kontrol Periode`): Month input (`#monthInput`), Draw datetime WIB (`#drawInput`), Cutoff minutes (`#cutoffInput`, default `5`), `Muat Data` button, `Salin Link Verifikasi` button, status pill / live countdown banner (`#statusBanner`), error banner (`#errorBanner`) + collapsible `Paste CSV Manual` (`#manualCsvBox`).
- Section 2 (`Panggung Undian`): Slot/reel viewport (`#reelWindow` + `#reelTrack`) with center pointer indicator, `Putar Undian` / `Putar Ulang Animasi` button (`#spinBtn`), and Winner Card (`#winnerCard` showing No Urut, Nama, Judul Buku, Alasan, Submission ID).
- Section 3 (`Audit & Bukti Kriptografi`):
  - Eligible Participants table (`#participantsBody`, columns: No, Submission ID, Waktu WIB, Nama, Judul Buku).
  - Collapsible Exclusion Log (`#excludedDetails` with badge count for `duplicateEntries` + `lateEntries`).
  - Cryptography Proof Panel (`#proofPanel` with clickable link to Google Sheet, clickable link to drand JSON API for the exact round, `drandRandomness`, `listHash`, `finalHash`, and `BigInt(0x...) % N = winnerIndex -> Nama`).

- [ ] **Step 2: Add `<script id="app-ui">` to `index.html`**

Implement the UI controller inside `<script id="app-ui">`:
- `initControlsFromUrl()`: reads `month`, `draw`, `cutoff` from `location.search`; defaults to current WIB month and last day of that month at `20:00` WIB (`cutoff=5`).
- `syncUrlParams()` & `copyVerificationLink()`: builds clean shareable URL and copies to clipboard with visual confirmation.
- `fetchSheetCsv()`: fetches `CONFIG.SHEET_CSV_URL` (cache-busted with `&_t=${Date.now()}`), falls back to manual CSV textarea if user pastes CSV.
- `fetchDrandRandomness(round)`: fetches `${CONFIG.DRAND_PRIMARY_BASE}/${round}`; on network/HTTP error, automatically retries `${CONFIG.DRAND_FALLBACK_BASE}/${round}` before throwing.
- `loadAll()`: fetches CSV, runs `prepareParticipants(...)`, calculates `round = computeDrandRound(drawUnixSec)` and `roundUnixSec`, starts 1-second countdown interval if `Date.now() < roundUnixSec * 1000` (auto-fetches drand when countdown reaches 0), otherwise fetches drand and runs `computeWinner(...)`, then renders table, exclusion log, and proof panel.
- `runSpinAnimation()`: builds a reel strip of ~40 items (repeating/shuffling visual filler entries) with `eligible[winnerIndex]` placed deterministically at the exact landing slot, animates `transform: translateY(...)` over 4 seconds with `cubic-bezier(0.12, 0.85, 0.18, 1)`, reveals `#winnerCard` on completion. Re-clicking always lands on the exact same `eligible[winnerIndex]`.

- [ ] **Step 3: Run `verify.mjs` regression check**

Run:
```powershell
Set-Location "C:\Users\ANGGA\project\1bulan1buku"; node verify.mjs
```
Expected: `ALL VERIFY CHECKS PASSED` with exit code `0` (confirms `<script id="core-logic">` remained intact).

- [ ] **Step 4: Commit Task 2**

Run:
```powershell
Set-Location "C:\Users\ANGGA\project\1bulan1buku"; git add index.html; git commit -m "feat: build single-file gacha UI, spin reel, live fetch, and proof panel"
```
Expected: clean commit.

---

### Task 3: Live Browser End-to-End Verification & OBS Guide (`README.md`)

**Files:**
- Create: `C:\Users\ANGGA\project\1bulan1buku\README.md`

**Interfaces:**
- Consumes: `index.html` from Task 2
- Produces: verified end-to-end live run + concise `README.md` containing GitHub Pages deploy steps and OBS uncut recording checklist.

- [ ] **Step 1: Verify live end-to-end in Chrome**

Serve `C:\Users\ANGGA\project\1bulan1buku` via a short-lived local static server (or open via Chrome DevTools MCP) with URL `?month=2026-11&draw=2026-11-30T20:00&cutoff=5` (matching the existing live test submission `"Angga Damara Putra"` on `2026-11-24`):
- Verify zero console errors.
- Verify live Google Sheet CSV fetched and 1 participant (`Angga Damara Putra` / `Test`) rendered in table.
- Verify live `drand.love` round fetched and displayed in Proof Panel with working JSON link.
- Click `Putar Undian`, verify reel animates smoothly and stops on `Angga Damara Putra`, verify Winner Card & Proof Panel match.
- Click `Putar Ulang Animasi` and reload page: verify identical winner, `listHash`, `finalHash`, and `winnerIndex`.

- [ ] **Step 2: Write concise `README.md` (GitHub Pages + OBS Uncut Checklist)**

Create `C:\Users\ANGGA\project\1bulan1buku\README.md` covering:
1. Cara jalan lokal (`index.html`) & cara publish gratis ke GitHub Pages (3 langkah singkat).
2. Alur pengundian bulanan anti-curang (umum di WA sebelum cutoff -> kunci link -> rekam OBS setelah jam undian -> share video + link verifikasi).
3. Setting OBS rekomendasi (1080p 30fps, Window/Browser Capture, tanpa cut, checklist apa yang disorot di video: URL bar -> Daftar Peserta -> Klik Putar -> Panel Bukti & klik link drand).

- [ ] **Step 3: Final verification & commit**

Run:
```powershell
Set-Location "C:\Users\ANGGA\project\1bulan1buku"; node verify.mjs; git add README.md; git commit -m "docs: add GitHub Pages deploy and OBS uncut recording guide"
```
Expected: `ALL VERIFY CHECKS PASSED` and clean `git status`.
