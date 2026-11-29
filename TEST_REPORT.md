# TEST REPORT — GravityWorks (best-physics-sandbox-game-20261129-0300)

**Verdict: PERLU PERBAIKAN** — 1 cacat KRITIS pada Tower (jalur menang yang
dimaksud rapuh untuk klik manusia normal: 0/4 dengan imprecisi ±8 px),
selebihnya terverifikasi kuat. JANGAN submit sebelum fixer menangani #1 dan
tester memverifikasi ulang (fix diperkirakan kecil: spawn crate tanpa overlap).

**Tester:** sesi independen (subagent tester), 29 Nov 2026 ~13:15–13:45 WIB.
**Entry:** `~/workspace/makefun/physics-sandbox-game/`, commit lokal `c63cc03`
(fresh rewrite pasca-opening).
**Alat uji:** skrip CDP saya sendiri (`/tmp/t-shoot.mjs`, `/tmp/t-browser-tower*.mjs`,
`/tmp/t-bridge-softlock.mjs`, `/tmp/t-tower-*.mjs`) + Chromium 158 (Playwright
chromium-1254) + `node main.ts` + `node cli/makefun.mjs check`; tidak memakai
klaim BUILD_REPORT tanpa menguji ulang. Catatan harness: dua kegagalan awal
probe Bridge ("timeout game load") adalah bug skrip saya sendiri
(`Runtime.evaluate` + `returnByValue` pada objek world yang sirkular) — bukan
cacat game; setelah diperbaiki probe jalan normal.

## Ringkasan verifikasi (yang LOLOS)

| Klaim builder | Hasil uji independen |
|---|---|
| Node test 11/11 PASS | **TERKONFIRMASI.** `node dev-tests/test-physics.mjs` → 11 passed, 0 failed (T1–T9, termasuk T3 tower WON 8,0 dtk, T4 balloon NOT-WON, T5 ball counter, T6 watchdog, T8 knockdown WON 8/12). |
| Playtest live 11/11 PASS | **TERKONFIRMASI.** `node dev-tests/playtest.mjs` → PLAYTEST OK: Bridge single-beam WINS, Tower 6-crate WINS, Knockdown keg WINS, ball counter 3→2, 0 console error, 0 request eksternal (51 req, 16 unik, semua lokal). |
| 4 screenshot byte-identik re-shoot | **TERKONFIRMASI PERSIS.** Re-shoot independen (CDP saya sendiri, JPEG q85, clip 1280×1022): keempat sha256 sama persis dengan repo (`db7721f7…`, `6438974f…`, `9a5a6318…`, `7ec7374e…`), ukuran 100.639 / 90.186 / 112.797 / 114.263 byte. (Percobaan pertama saya DIFFER karena salah window-size 1280×1250 → capture 1280×1050; setelah disamakan ke 1280×1040 seperti `shoot.mjs`, MATCH 4/4.) |
| Dossier determinism sha256 `0b4a0da4…` | **TERKONFIRMASI PERSIS.** `main.ts` 2× → dossier byte-identik, sha256 `0b4a0da4cd5a8dbbc2bf4476f467ccf5d987e5690b7656f88b8f62b8f50c816e`, 652.989 byte, kedua output tree identik (`diff -r` bersih). |
| Kit check 4 pass / 1 expected fail | **TERKONFIRMASI.** `node cli/makefun.mjs check --kit . --repo … --worktree`: 4 pass (competition_open, snapshot 32 file / 632.800 byte, license_osi MIT, entrypoint node22), 1 fail `transcripts_present` (wajar — parent membundel transkrip saat submit), 15 skip, 5 at-submission. |
| vendor + LICENSE tak disentuh | **TERKONFIRMASI.** `diff -r` vs kit tarball: vendor identik; `makefun-game.ts` sha256 `dc671875…` di keduanya; LICENSE identik. |
| Shot 3 bukan staged | **TERKONFIRMASI.** `shots.js` menjalankan challenge loop nyata sampai WON (`runUntilWon`, tanpa hardcode holdTime/status); `world.js:structuralTopY` hanya menghitung part struktural (crate/wood/steel) — balloon/bola dikecualikan; T4 balloon-only hold 0,0. |
| Bridge soft-lock (KRITIS-2 lama) | **TERKONFIRMASI DIPERBAIKI.** Urutan repro lama (buka game → Free → Tower → Knockdown → Bridge → TEST CART) 3/3 berujung `lost` dalam 2,0 dtk ("The cart fell into the canyon…"); fresh Bridge → TEST 2/2 `lost` 2,0 dtk. Tidak ada hang. Starter plank kini terbaring di tanah kiri (x 60–190), jauh dari roda cart. |
| Knockdown ball counter (SEDANG-1 lama) | **TERKONFIRMASI DIPERBAIKI.** T5a/T5b node + playtest browser: counter 3→2, spawn ke-4 ditolak, 0 bola + menara berdiri = lost. |
| Screenshot (kritikus visual) | **BAGUS.** Shot 1: rumah plank berdiri + rope swing + bola/balon/roda/keg. Shot 2: cart di tengah jembatan, FINISH flag, label CANYON. Shot 3: "YOU DID IT!" 3 bintang + confetti, menara miring tipis tapi berdiri di atas FLAG LINE — WON asli. Shot 4: "Tower down! 3 stars — 3 balls left", confetti, puing ledakan, balok beterbangan. |

## Cacat

### KRITIS-1 — Tower: menara 6-crate hanya menang dengan klik presisi mesin; klik manusia normal menghancurkan menara saat dibangun
- **Bukti (live browser, Chrome 158, skrip CDP saya sendiri):**
  - Klik TEPAT x=640, jeda 400 ms: menang 4/5 (A-400ms WON, C2-400ms WON, 2×
    diagnostik WON) + 1 gagal (C1-400ms: status idle, hold 0,0 — tidak pernah
    mulai hold). Ditambah playtest builder + re-run saya: total klik-tepat
    **6/7 WON**.
  - Klik manusiawi (x dijitter ±8 px: 636/648/633/645/638/642 dan
    644/632/646/638/650/636, jeda 500 ms): **0/4 WON**. Semua berakhir
    status idle, hold 0,0.
  - Diagnostik jitter (log tiap klik): pada klik ke-3 peti sudah miring
    −0,37 rad dan melayang ke x=614; klik ke-4: peti di x=569 sudut −0,8 dan
    x=643 sudut −0,18; klik ke-6: peti-peti terbaring di tanah (y=634, sudut
    −1,56 / 3,15 / −4,85). Menara hancur SEBELUM hold sempat mulai.
  - Diagnostik klik-tepat yang WON: menara tetap MERAYAP selama hold —
    x peti atas bergeser 637→647, sudut tumbuh sampai 0,06 rad — stabilitas
    marginal, bukan kokoh.
- **Bukti (Node, modul game asli):** menara geometri shot yang dibangun
  satu-per-satu (jeda 48 tick ≈ 400 ms) ROBOH pada hold **7,2 dtk**; jeda 60
  tick roboh pada **7,9 dtk** — keduanya HANYA selisih 0,1–0,8 dtk dari
  kemenangan 8 dtk. Jeda 240 tick (peti sempat tidur/sleep) WON; geometri
  snap-10px WON. Menara all-at-once (T3) WON pada 960 tick tapi roboh
  sendiri bila dijalankan 2.400 tick (semua peti berakhir y=634, sudut
  1,55/3,13). Drop-style (jatuhkan peti dari y=200): peti memantul dan
  berserakan (3 dari 6 terbaring di tanah), hold 0,0.
- **Akar:** peti di-spawn TEPAT flush (jarak 52 px = tinggi peti) di atas
  peti di bawahnya yang masih bergerak/mengendap. Sedikit saja tumpang
  tindih → solver melontarkan peti ke samping. Klik spawn TIDAK snap ke grid
  (`input.js`: snap hanya untuk drag beam/rope; `spawnWithUndo('crate',
  p.x, p.y)` memakai koordinat mentah). Tidak ada toleransi untuk imprecisi
  manusia.
- **Dampak:** 1 dari 3 goal (kriteria juri #2, goals beyond free play)
  tidak bisa dimenangkan dengan cara bermain yang wajar. Pemain/juri yang
  mengklik dengan tangan akan gagal berulang kali tanpa memahami kenapa.
  Catatan penyeimbang: untuk GRADING, dampaknya terbatas — juri hanya
  melihat screenshot + dossier, dan shot 3 menampilkan WON yang asli
  (terverifikasi di atas). Cacat ini soal kualitas game yang dimainkan,
  bukan soal keaslian artefak.
- **Perbaikan yang disarankan (pilih satu, kecil):** (a) spawn peti 4–6 px
  DI ATAS posisi klik agar jatuh pelan tanpa overlap; (b) snap x spawn peti
  ke kolom peti terdekat / grid 52 px; (c) perkecil peti jadi 48 px sehingga
  jarak 52 px menyisakan celah 4 px; (d) turunkan hold ke 6 dtk ATAU
  perkuat solver. Lalu verifikasi ulang: jitter ±8 px 3× harus WON, dan
  Node incremental 48 tick harus WON.

### KECIL-1 — Kualitas visual screenshot (kritikus)
- (a) ~55% atas frame adalah langit kosong di semua shot — adegan menempati
  sepertiga bawah; cover masih menjual, tapi lebih padat akan lebih kuat.
- (b) Indikator tidur "z" kecil terlihat pada part di shot 1/2 — kosmetik.
- (c) Shot 3: menara condong ~5° — justru menjual "nyaris roboh tapi
  bertahan", bukan cacat.
- Bukan blocker; perbaiki hanya bila ada waktu setelah KRITIS-1.

## Catatan (bukan cacat)
- `.makefun/owner.json` SUDAH ADA di repo (commit `2735e9a`) — langkah repo
  GitHub + push tetap di tangan parent.
- `SIM_JUDGE_REPORT.md` (04:30) menyatakan WORTH SUBMIT panel 1,00 — itu
  untuk build ini; bila fixer mengubah Tower, sim-judge WAJIB diulang
  (screenshot/dossier berubah).
- `window.__game` (debug hook) sengaja dibiarkan — berguna untuk playtest,
  tidak memengaruhi gate.
- Probe Bridge awal saya sempat gagal karena bug harness saya (lihat atas) —
  sudah diperbaiki dan hasil akhirnya valid (5/5 resolve, 0 console error).

## Perintah verifikasi yang dijalankan (independen)
- `node dev-tests/test-physics.mjs` → 11 passed, 0 failed.
- `node dev-tests/playtest.mjs` → PLAYTEST OK (11/11).
- `node /tmp/t-shoot.mjs` (CDP sendiri) → 4/4 MATCH sha256 repo, 0 console
  error, 49 req / 16 unik / 0 eksternal.
- `MAKEFUN_OUTPUT_DIR=/tmp/t-out1|2 node main.ts` → dossier sha256 identik
  `0b4a0da4…`, 652.989 byte, tree identik.
- `diff -r` kit starter vendor + LICENSE → identik.
- `node cli/makefun.mjs check --kit . --repo … --worktree` → 4 pass / 1 fail
  (transcripts_present, ekspektasi) / 15 skip / 5 at-submission.
- Tower browser (CDP sendiri): klik-tepat 6/7 WON; jitter ±8px 0/4 WON;
  diagnostik per-klik 2× WON (klik-tepat) + 2× hancur (jitter).
- Tower Node (`/tmp/t-tower-var.mjs`, `/tmp/t-debug4.mjs`): incremental 48t
  roboh 7,2 dtk; 60t roboh 7,9 dtk; 240t WON; snapped WON; all-at-once roboh
  bila lanjut ke 2.400 tick.
- Bridge soft-lock (`/tmp/t-bridge-dbg.mjs`): SEQ 3/3 + FRESH 2/2 → `lost`
  2,0 dtk, 0 console error.
- Inspeksi visual keempat screenshot (dibaca sebagai gambar).

## Langkah berikut untuk parent
1. Spawn FIXER dengan KRITIS-1 sebagai brief (spawn peti anti-overlap).
2. Setelah fix: tester ulang — jitter ±8 px 3× WON + Node incremental 48t
   WON + re-shoot byte-identik + dossier determinism; lalu sim-judge ulang
   (artefak berubah) → push → bundle → submit.
3. R1 cutoff 16:00 WIB hari ini — masih ~2,5 jam dari laporan ini; fix
   kecil, masih terkejar. Bila waktu mepet, versi ini tetap BISA di-submit
   (artefak grading terverifikasi asli) — tapi Tower akan tetap rapuh untuk
   pemain manusia.
