# FIX REPORT — GravityWorks (best-physics-sandbox-game-20261129-0300)

**Fixer:** sesi pasca-opening, 29 Nov 2026 ~10:45–11:30 WIB.
**Entry:** `~/workspace/makefun/physics-sandbox-game/`, berbasis commit `2ce05d0`
(TEST_REPORT.md) + `f046017`.
**Verdict tester yang diperbaiki:** PERLU PERBAIKAN — KRITIS-1 (Tower), KRITIS-2
(Bridge), SEDANG-1 (Knockdown). Ketiganya diperbaiki dan diverifikasi ulang
dengan metode yang sama seperti tester (modul game asli di Node + Chrome 158
headless + CDP + klik nyata di browser).

## Akar masalah yang ditemukan (di luar yang ditulis tester)

Diagnosis dengan skrip instrumentasi (`/tmp/f-diag.mjs`, `/tmp/f-min.mjs`,
`/tmp/f-unit.mjs`, `/tmp/f-force.mjs`) menemukan TIGA akar, bukan satu:

1. **Las (weld) geometris mustahil.** `weldBeamEnds` meng-clamp anchor pin ke
   permukaan body lain. Dua pin satu ujung balok berjarak 18 px di balok,
   tapi setelah clamp hanya 14 px di crate (ujung balok menggantung melewati
   tepi crate dan ter-clamp ke sudutnya); dan anchor garis-tengah balok
   duduk 8 px di luar permukaan atas crate (setengah tebal balok). Kedua pin
   tidak pernah bisa terpenuhi bersamaan — error pin menetap ~4 px, pin
   bertarung selamanya, tiap unit balok+crate bergoyang dan tidak pernah tidur.
2. **Starter Tower menabrak zona bangun.** `buildTower` menaruh 2 crate +
   1 balok tepat di x 540–660 — tempat yang sama dengan menara yang dibangun
   pemain/shot — sehingga apa pun yang ditaruh di sana spawn beririsan
   (overlap 12–38 px) dan terlempar ke samping.
3. **Geometri shot salah.** Plank antar-baris ditaruh menembus 8–16 px ke
   dalam crate baris di atasnya (spacing 54 px untuk crate 52 px + plank
   16 px), sehingga kontak solver meledakkan menara saat spawn.

## Perbaikan per cacat

### KRITIS-1 — Tower bisa dimenangkan dengan membangun menara
- **Engine (`materials.js` `weldBeamEnds`):** anchor pin kini koordinat lokal
  mentah titik ujung balok di frame body lain, TANPA clamp. Tiap pin lahir
  dengan error ~0,00 px (terukur di `/tmp/f-unit.mjs`: 0,00 di t=0, dari
  sebelumnya 8,94/8,00). Las memegang persis apa yang digambar.
- **Engine (`materials.js` + `physics.js`):** balok yang dilas ke crate/tanah
  tetap ber-tumbukan (`joint.collide`, pasangan tidak masuk `weldedPairs`):
  kontak muka menanggung berat balok sebagai beban terpusat, pin hanya
  menahan posisi — sebelumnya seluruh berat menggantung di sudut luar crate
  dan memiringkan tiap crate ke luar. Las balok-ke-balok tetap skip tumbukan.
- **Engine (`physics.js`):** bias pin 0,1 → 0,25 dan joint di-solve 4× (dari
  2×) per step — las lebih kaku; bridge malah lebih cepat menang (6,6 dtk).
- **`world.js` `buildTower`:** starter crate + balok DIHAPUS — mode Tower
  mulai dari tanah kosong, tidak ada lagi yang menghalangi zona bangun.
- **`world.js` `updateChallenge` (Tower):** `topY` hanya dari part struktural
  (`crate`/`wood`/`steel`). Balloon, ball, wheel, keg tidak dihitung.
- **`shots.js` shot tower:** menara 6 baris crate bertumpuk langsung (spacing
  52 px, tanpa rak plank), lalu loop `updateChallenge` NYATA sampai WON
  (~8 dtk) — tidak ada lagi hardcode `holdTime = 3.2`.

**Bukti verifikasi (Node, modul game asli):**
- Shot tower 6× crate: **WON, holdTime 8,0 dtk** — "The tower held above the
  flag line for 8 seconds. 3 stars!" (`/tmp/f-verify.mjs` K1a).
- Menara gaya pemain (jatuhkan crate satu-satu dari 80 px, 6 baris): **WON**
  (K1c). Menara exact-place 6 baris: **WON** (`/tmp/f-player.mjs` A/B).
- Balloon saja: **NOT-WON** — status idle, balloon di y=80 (K1b; celah tertutup).
- Live browser (klik nyata via CDP, `/tmp/f-live.mjs`): Tower dibangun
  12 klik crate → **won ~8 dtk, 3 stars**. 0 console error.

### KRITIS-2 — Bridge tidak soft-lock lagi
- **`world.js` `buildBridge`:** starter plank dipindah berbaring rata di tebing
  kiri (70–180, y 636/652), jauh dari roda cart (tepi kiri roda x=202);
  starter crate pindah ke x=140. Sebelumnya plank melayang di (300–400,
  y 560–600) tepat di depan roda kanan (x=296) dan jatuh menimpanya.
- **`world.js` `updateChallenge` (Bridge) + `main.js` tombol TEST:** watchdog
  test — bila cart tidak maju >5 px selama 6 dtk → `lost` "The cart is stuck…";
  batas absolut 25 dtk → `lost`. Timer di-reset tiap kali TEST ditekan.
- **Bukti verifikasi:**
  - Node: bridge shot tetap **WON 5,7 dtk, 2 bintang** (K2a); cart yang
    dijepit paksa di x=256 → **lost dalam 6,0 dtk** "The cart is stuck…" (K2b).
  - Live browser, urutan natural persis tester (4 shot → 4 mode → Bridge →
    TEST), **3×: semuanya resolved `lost` dalam 2 dtk** (cart jatuh ke canyon,
    pesan lost benar) — **0 soft-lock** dari 2/2 sebelumnya.

### SEDANG-1 — Knockdown: penghitung bola ditegakkan
- **`input.js`:** tiap spawn Ball di mode Knockdown mengurangi `ballsLeft`;
  di 0 bola tidak ada yang spawn. `world.grabbedBody` dilacak untuk aturan kalah.
- **`world.js`:** bila `ballsLeft == 0` dan semua bola lemparan sudah diam
  (dan pemain tidak sedang memegang bola) selama 2,5 dtk → `lost`
  "Out of balls! The tower still stands. Press R to try again."
  Bola di puncak menara (bagian `towerBlocks`) tidak dihitung sebagai bola
  lemparan. Bintang tetap dari sisa bola (3→3★, 2→2★, 1→1★).
- **`main.js` `undo`:** undo atas spawn bola mengembalikan 1 bola (maks. 3).
- **`shots.js` shot collapse:** hardcode "Toppled 9 / 12 blocks. 2 balls left."
  dihapus; loop `updateChallenge` nyata 72 tick (0,6 dtk) — pesan kini dari
  `knockdownProgress` yang sama dengan game live (`world.js` export baru).
- **Bukti verifikasi:**
  - Node: 1 bola dilempar → `ballsLeft: 2`, pesan "Toppled 4 / 12 blocks.
    2 balls left." (S1a); 0 bola + menara berdiri → **LOST dalam 4,2 dtk**
    (S1b); shot collapse → "Toppled 4 / 12 blocks. 3 balls left." (S1c).
  - Live browser (klik nyata): klik Ball 1→`ballsLeft 2`, 2→`1`, 3→`0`,
    klik ke-4 **tidak spawn** (Parts tetap 15/220) — penghitung tegak.
  - Knockdown 3 keg (skrip tester `/tmp/t-knock3.mjs`): tetap **WON,
    3 stars — 3 balls left.**

## Verifikasi akhir (semua di sesi ini)
- **Kit check** (kit physics `best-physics-sandbox-game-20261129-0300-kit`):
  **4 pass** (competition_open, snapshot 24 file 476.127 byte, license_osi MIT,
  entrypoint node22), **1 fail** `transcripts_present` (ekspektasi — parent yang
  membundel saat submit), 15 skip, 5 at-submission.
  Catatan: `~/workspace/makefun/kit/` adalah kit FLIGHT game — check dari sana
  salah kompetisi; kit yang benar dipakai di atas.
- **Dossier determinism:** `main.ts` 2× → dossier byte-identik,
  sha256 `2c01edca14174edf4e10d8462451a069d734d6ab6d021f277312f79ccf34c898`,
  488.197 byte; output tree identik.
- **Screenshot determinism:** 4 shot di-shoot 2× independen (Chrome 158,
  1280×720, JPEG q85) → sha256 identik semua:
  `1-start 018ebb8f…` (72.844 byte), `2-bridge 745ce0e4…` (74.137),
  `3-tower 2f86b7a7…` (80.299), `4-collapse 8266d8fc…` (77.099).
  Set kedua 0 console error (1 error di set pertama adalah event basi dari
  run sebelum perbaikan syntax shots.js).
- **Shot 3 (tower) kini menampilkan kemenangan nyata:** menara 6 baris tegak
  lurus di atas FLAG LINE, confetti, "The tower held above the flag line for
  8 seconds. 3 stars!", Stars ★★★. Shot 4: puing beterbangan + "Toppled 4 /
  12 blocks. 3 balls left." — angka nyata.
- **vendor/ tidak diubah** (diff kosong). **Tidak ada submit/push/repo.**

## Batasan yang masih ada (jujur, bukan klaim berlebih)
- **Rak plank antar-baris tetap tidak stabil di engine ini.** Menara rak
  (plank sebagai rak antar baris crate) runtuh di SEMUA tinggi yang diuji
  (2–5 baris, bahkan truss yang dilas penuh hanya tahan 3,0 dtk): pin-joint
  sequential-impulse tidak cukup kaku menahan beban multi-baris lewat plank
  tipis. Jalur menang yang terverifikasi adalah **menumpuk crate langsung**
  (drop-style maupun exact-place, 6 baris, WON 8,0 dtk) — itu konstruksi
  utama menara dan yang ditunjukkan shot 3. Pemain yang memakai rak plank
  akan melihat menaranya roboh; pesan game tidak mengarahkan ke rak, dan
  shot tidak lagi menampilkannya. Perbaikan tuntas butuh warm-start joint /
  solver constraint ulang — di luar lingkup fixer ini.
- Geometri lama tester (menara 5 baris + plank, spacing 54) tetap NOT-WON —
  itu geometri yang sama dengan rak di atas; bukan regresi, melainkan
  batasan yang sama.
- KECIL-1 tester (kualitas visual shot: langit kosong, rope swing samar,
  teks merah shot 2 terpotong) tidak disentuh — bukan blocker, di luar
  ketiga cacat yang ditugaskan.

## File yang diubah
- `game/src/physics.js` — pin bias 0,25, joint 4×/step, skip tumbukan
  hormati `joint.collide`.
- `game/src/materials.js` — anchor las lokal mentah (tanpa clamp),
  `joint.collide` untuk las balok-ke-crate/tanah.
- `game/src/world.js` — Tower tanpa starter + topY struktural; Bridge starter
  dipindah + watchdog 6 dtk/25 dtk; Knockdown `knockdownProgress` + out-of-balls.
- `game/src/input.js` — penghitung bola Knockdown + `world.grabbedBody`.
- `game/src/main.js` — reset timer TEST CART + refund bola saat undo.
- `game/src/shots.js` — shot tower 6 baris crate + loop challenge nyata;
  shot collapse loop challenge nyata 72 tick; tanpa hardcode.
- `screenshots/*.jpg` — 4 shot di-shoot ulang (byte-identik 2×).

## Langkah berikut untuk parent
1. Tester ulang (sim-judge → push → bundle → submit) — entry siap, R1 cutoff
   16:00 WIB hari ini.
2. `.makefun/owner.json` + repo GitHub masih langkah parent (bukan fixer).
