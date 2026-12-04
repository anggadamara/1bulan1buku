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
  TypeError,
  RegExp,
});
context.globalThis = context;
vm.runInContext(match[1], context);

const core = context.GachaCore;
assert.ok(core, 'GachaCore must be defined on globalThis');

// 1. CONFIG exact values
assert.equal(core.CONFIG.SHEET_ID, '1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws');
assert.equal(
  core.CONFIG.SHEET_CSV_URL,
  'https://docs.google.com/spreadsheets/d/1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws/gviz/tq?tqx=out:csv'
);
assert.equal(
  core.CONFIG.SHEET_VIEW_URL,
  'https://docs.google.com/spreadsheets/d/1jq2W1vVW4kfRHXf_EequUHqYUw2PGasJF9CgFZMpkws/edit'
);
assert.equal(
  core.CONFIG.DRAND_CHAIN,
  '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971'
);
assert.equal(core.CONFIG.DRAND_GENESIS, 1692803367);
assert.equal(core.CONFIG.DRAND_PERIOD, 3);
assert.equal(
  core.CONFIG.DRAND_PRIMARY_BASE,
  'https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public'
);
assert.equal(
  core.CONFIG.DRAND_FALLBACK_BASE,
  'https://drand.cloudflare.com/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public'
);
assert.equal(core.CONFIG.WIB_OFFSET_MS, 25200000);

// 2. RFC 4180 CSV parser: quotes, commas/newlines in quotes, escaped quotes, CRLF, empty rows
const rawCsv = [
  '"Submission ID","Respondent ID","Submitted at","Nama","Judul Buku","1 Kalimat Alasan Pengen Baca"',
  '"id1","r1","2026-11-24 5:56:53","Angga Damara Putra","Atomic Habits, Vol 1","Biar ""konsisten""\ntiap hari"',
  '"id2","r2","2026-11-30 18:00:00","Budi Santoso","Filosofi Teras","Pengen belajar stoikisme"',
  '"","","","","",""',
].join('\r\n');

const rows = core.parseCsv(rawCsv);
assert.equal(rows.length, 4);
assert.equal(rows[1][4], 'Atomic Habits, Vol 1');
assert.equal(rows[1][5], 'Biar "konsisten"\ntiap hari');

// 3. UTC -> WIB parsing, month boundary, and strict timestamp validation
const tNov = core.parseTallyUtcMs('2026-11-24 5:56:53');
assert.equal(core.formatWibDateTime(tNov), '2026-11-24 12:56:53 WIB');
assert.equal(core.getWibMonthKey(tNov), '2026-11');

const tDecBoundary = core.parseTallyUtcMs('2026-11-30 18:00:00');
assert.equal(core.formatWibDateTime(tDecBoundary), '2026-12-01 01:00:00 WIB');
assert.equal(core.getWibMonthKey(tDecBoundary), '2026-12');

assert.throws(() => core.parseTallyUtcMs('not-a-timestamp'));
assert.throws(() => core.parseTallyUtcMs('2026-02-30 12:00:00'));
assert.throws(() => core.parseTallyUtcMs('2026-12-01 25:00:00'));

// 4. WIB datetime-local parsing
const drawMs = core.parseWibDateTimeInput('2026-12-31T20:00');
assert.equal(core.formatWibDateTime(drawMs), '2026-12-31 20:00:00 WIB');
assert.throws(() => core.parseWibDateTimeInput('2026-13-01T20:00'));
assert.throws(() => core.parseWibDateTimeInput('bad-input'));

// 5. Filter period, cutoff, stable sort, tie-break, and deduplication
const decCsv = [
  '"Submission ID","Respondent ID","Submitted at","Nama","Judul Buku","1 Kalimat Alasan Pengen Baca"',
  '"s3","r3","2026-12-31 12:56:00","Terlambat","Buku Telat","Lewat 19:55 WIB"',
  '"s5","r5","2026-12-31 12:55:00","Tepat Batas","Buku Pas","Tepat 19:55 WIB"',
  '"s2","r2","2026-12-10 05:00:00","  andi   pratama ","Buku Kedua","Submit dobel"',
  '"s1","r1","2026-12-05 05:00:00","Andi Pratama","Buku Pertama","Submit pertama"',
  '"s4","r4","2026-12-05 05:00:00","Citra Dewi","Buku Citra","Sama persis waktunya"',
  '"s0","r0","2026-11-24 5:56:53","Angga","Test Nov","Bulan lalu"',
  '"","","2026-12-06 05:00:00","","Kosong","Harus diskip"',
].join('\n');

const prepared = core.prepareParticipants(decCsv, '2026-12', drawMs, 5);
assert.equal(prepared.eligible.length, 3);
assert.equal(prepared.eligible[0].submissionId, 's1');
assert.equal(prepared.eligible[1].submissionId, 's4');
assert.equal(prepared.eligible[2].submissionId, 's5');
assert.equal(prepared.duplicateEntries.length, 1);
assert.equal(prepared.duplicateEntries[0].submissionId, 's2');
assert.equal(prepared.duplicateEntries[0].excludedReason, 'Duplikat nama');
assert.equal(prepared.lateEntries.length, 1);
assert.equal(prepared.lateEntries[0].submissionId, 's3');
assert.equal(prepared.lateEntries[0].excludedReason, 'Lewat batas waktu submit');
assert.equal(prepared.totalInMonth, 5);

// 5b. Mixed-case Base62 tie-breaker: strict code-point order ('B' < 'a')
const mixedCaseTieCsv = [
  '"Submission ID","Respondent ID","Submitted at","Nama","Judul Buku","1 Kalimat Alasan Pengen Baca"',
  '"a1","r1","2026-12-05 05:00:00","Peserta Lower","Buku A","Alasan A"',
  '"B1","r2","2026-12-05 05:00:00","Peserta Upper","Buku B","Alasan B"',
].join('\n');
const mixedCasePrepared = core.prepareParticipants(mixedCaseTieCsv, '2026-12', drawMs, 5);
assert.deepEqual(
  Array.from(mixedCasePrepared.eligible, (e) => e.submissionId),
  ['B1', 'a1']
);

// 5c. Respondent ID dedup (different name, same Respondent ID) + fallback header 'Alasan Pengen Baca'
const respondentAndFallbackCsv = [
  '"Submission ID","Respondent ID","Submitted at","Nama","Judul Buku","Alasan Pengen Baca"',
  '"sub1","resp-1","2026-12-05 05:00:00","Budi — Lepkom","Clean Code","Mau rapiin kode"',
  '"sub2","resp-1","2026-12-06 05:00:00","Budi Lain — Kantor","Refactoring","Coba daftar lagi"',
  '"sub3","resp-2","2026-12-07 05:00:00","Budi Lain — Kantor","Design Patterns","Orang beda tapi nama sama yg tadi ditolak"',
].join('\n');
const respPrepared = core.prepareParticipants(respondentAndFallbackCsv, '2026-12', drawMs, 5);
assert.equal(respPrepared.eligible.length, 2);
assert.equal(respPrepared.eligible[0].submissionId, 'sub1');
assert.equal(respPrepared.eligible[0].reason, 'Mau rapiin kode');
assert.equal(respPrepared.eligible[1].submissionId, 'sub3');
assert.equal(respPrepared.duplicateEntries.length, 1);
assert.equal(respPrepared.duplicateEntries[0].submissionId, 'sub2');
assert.equal(respPrepared.duplicateEntries[0].excludedReason, 'Duplikat Respondent ID');

// 6. drand Quicknet round math (exact boundary & mid-interval)
const genesis = core.CONFIG.DRAND_GENESIS;
assert.equal(core.computeDrandRound(genesis), 1);
assert.equal(core.computeDrandRound(genesis + 3), 2);
assert.equal(core.computeDrandRound(genesis + 1), 2);
assert.equal(core.roundToUnixSec(1), genesis);
assert.equal(core.roundToUnixSec(2), genesis + 3);

// 7. Deterministic SHA-256 winner (N=0, N=1, N>1) and randomness validation
const seed = 'a'.repeat(64);
assert.equal(await core.computeWinner([], seed), null);

await assert.rejects(() => core.computeWinner(prepared.eligible, 'short'));
await assert.rejects(() => core.computeWinner(prepared.eligible, 'g'.repeat(64)));
await assert.rejects(() => core.computeWinner([], 'invalid'));

const single = await core.computeWinner([prepared.eligible[0]], seed);
assert.equal(single.winnerIndex, 0);
assert.equal(single.winner.submissionId, 's1');

const res1 = await core.computeWinner(prepared.eligible, seed);
const res2 = await core.computeWinner(prepared.eligible, seed);
assert.deepEqual(res1, res2);
assert.equal(typeof core.computeListHash, 'function');
const directListHash = await core.computeListHash(prepared.eligible);
assert.equal(directListHash, res1.listHash);
assert.equal(res1.listHash.length, 64);
assert.equal(res1.finalHash.length, 64);
assert.equal(res1.prefixHex, res1.finalHash.slice(0, 16));
assert.equal(res1.winnerIndex, Number(BigInt('0x' + res1.prefixHex) % BigInt(prepared.eligible.length)));
assert.equal(res1.winner.submissionId, prepared.eligible[res1.winnerIndex].submissionId);

console.log('ALL VERIFY CHECKS PASSED');
