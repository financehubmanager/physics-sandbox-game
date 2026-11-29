# TEST REPORT — GravityWorks (best-physics-sandbox-game-20261129-0300)

**Verdict: PERLU PERBAIKAN** — 2 cacat KRITIS pada challenge (Tower tidak bisa dimenangkan
lewat cara yang dimaksud; Bridge bisa soft-lock), selebihnya terverifikasi kuat.
JANGAN submit sebelum fixer menangani #1 dan #2 dan tester memverifikasi ulang.

**Tester:** sesi independen (subagent tester), 29 Nov 2026 ~10:30–11:15 WIB.
**Entry:** `~/workspace/makefun/physics-sandbox-game/`, commit lokal `f046017`.
**Alat uji:** skrip CDP saya sendiri (`/tmp/t-playtest.mjs`, `/tmp/t-bridge-*.mjs`,
`/tmp/t-tower-*.mjs`, `/tmp/t-knock3.mjs`) + Chrome 158 headless + `node main.ts`;
tidak memakai klaim BUILD_REPORT tanpa menguji ulang.

## Ringkasan verifikasi (yang LOLOS)

| Klaim builder | Hasil uji independen |
|---|---|
| Kit check PASS kecuali transcripts_present | **TERKONFIRMASI.** `node cli/makefun.mjs check --repo … --worktree`: 4 pass (competition_open, snapshot 23 file, license_osi MIT, entrypoint node22), 1 fail `transcripts_present` (wajar — tidak ada transkrip yang dilewatkan; parent yang membundel saat submit), 15 skip, 5 at-submission. |
| Dossier determinism sha256 `77d73a3e…` 487.277 byte | **TERKONFIRMASI PERSIS.** `main.ts` 2× → dossier byte-identik, sha256 `77d73a3e539b52777e9f6fb50cf2e8beb55ab4504f1b9300c36ebfe9159fb9c0`, 487.277 byte, kedua output tree identik. |
| 4 screenshot byte-identik re-shoot | **TERKONFIRMASI PERSIS.** Re-shoot independen (Chrome 158, 1280×720, JPEG q85): keempat sha256 sama persis dengan repo (`c22c767b…`, `ef51a710…`, `cca23455…`, `97d400e5…`), ukuran 73.279 / 73.743 / 80.944 / 79.852 byte. |
| 0 console error, 0 request eksternal | **TERKONFIRMASI.** 0 console error di semua shot + playtest live 4 mode. 56 request, 16 unik, semuanya `http://127.0.0.1:8123` — **0 eksternal**. |
| vendor/makefun-game.ts tidak diubah | **TERKONFIRMASI.** `diff` vs kit starter: identik, sha256 `dc671875…` di keduanya. `serve.ts` juga identik. |
| Bridge WON 8,1 dtk, 2 bintang | **TERKONFIRMASI (logika).** `dev-tests/test-bridge-win.mjs`: `WON in 8.1s, cart at 901 618, joints left: 12, msg: The cart crossed! 2 stars — built with 9 parts.` |
| Knockdown bisa WON | **TERKONFIRMASI.** 3 powder keg di kaki menara → `WON — Tower down! 3 stars — 3 balls left.` (uji logika saya sendiri, modul game asli). |
| 4 mode bisa dimainkan | **TERKONFIRMASI (live browser).** Free Play / Bridge / Tower / Knockdown semua load, status text benar, toolbar lengkap (10 tool), 0 error. |

## Cacat

### KRITIS-1 — Tower TIDAK BISA dimenangkan dengan membangun menara (jalur yang dimaksud)
- **Bukti:** 6 konstruksi menara 5-baris diuji dengan modul game asli (Node, `stepWorld`
  1/120 + `updateChallenge` nyata): geometri persis `shots.js` (crate 600/660, balok
  570–690), geometri saya (560/640), balok STEEL, lebar 3, piramida 4-3-3-2-1, dan
  dibangun ala pemain (jatuhkan crate satu-satu + settle). **Semuanya NOT-WON.**
  Geometri shot: topY 348 di t=0 → ambruk di bawah garis pada ~1,2 dtk (max hold
  **1,2 dtk** dari 8 dtk yang dibutuhkan), topY akhir ~502. Steel: max hold 1,2 dtk.
  3-wide: 0,9 dtk. Piramida & drop-style: **0,0 dtk** (tidak pernah mencapai garis).
- **Akar:** menara 5 baris (satu-satunya tinggi yang mencapai flag y=380) roboh
  sendiri dalam ~1–2 dtk di semua konfigurasi; weld/pin tidak cukup menahan goyangan.
- **Cacat turunan — shot 3 menampilkan keadaan yang tidak bisa terjadi dalam permainan:**
  `shots.js` meng-hardcode `state.holdTime = 3.2; state.status = 'holding'` dan pesan
  "Holding above the line… 3.2 / 8 s". Menara yang digambar memang miring dan sedang
  roboh (dibekukan pada tick ke-90, ~0,75 dtk); dalam simulasi nyata menara itu hanya
  bertahan 1,2 dtk, bukan 3,2 dtk. Screenshot adalah render asli kode game, tapi teks
  statusnya dipentaskan (staged), bukan hasil deteksi hold yang sesungguhnya.
- **Cacat turunan — celah balloon:** satu-satunya cara menang yang ditemukan adalah
  **spawn 1 balloon** — balloon naik, `topY` menghitung SEMUA body non-statis
  (termasuk balloon), timer hold jalan, `WON — 3 stars` dalam 8 dtk **tanpa membangun
  menara sama sekali**. Deteksi hold di `world.js:updateChallenge` tidak membedakan
  menara vs balloon/bola.
- **Dampak:** kriteria juri #2 (goals beyond free play) — 1 dari 3 goal rusak sebagai
  desain. Pemain sungguhan yang membangun menara sesuai instruksi tidak akan pernah menang.
- **Perbaikan yang disarankan:** (a) buat menara 5-baris benar-benar bisa berdiri 8 dtk
  (mis. perkuat weld/breakForce, tambah iterasi solver, atau turunkan flag ke ketinggian
  4 baris); (b) hitung `topY` hanya dari part struktural pemain (crate/beam), kecualikan
  balloon & ball; (c) hapus hardcode `holdTime` di shot tower — shot harus menampilkan
  hold yang benar-benar terjadi (atau bangun ulang shot dari menara yang sudah diperbaiki
  dan terverifikasi tahan 8 dtk); (d) verifikasi ulang dengan uji logika: geometri shot
  harus WON dalam simulasi nyata.

### KRITIS-2 — Bridge bisa SOFT-LOCK: "Cart rolling…" selamanya, cart terjepit starter plank
- **Bukti (live browser, Chrome 158):** urutan natural — buka game → klik keempat mode
  → kembali ke Bridge → tekan TEST CART. **2 dari 2 percobaan** dalam urutan ini:
  cart TIDAK BERGERAK (chassis x=256, y=622 = posisi spawn; roda berputar di tempat,
  angle roda −0,62 → 28,96), status "Cart rolling…" selama **30 dtk+ tanpa resolusi**
  (bukan won, bukan lost). Dump body: kedua starter plank jatuh miring (angle 0,83 &
  0,67 rad) dan bersandar pada roda kanan cart, menjepitnya.
- **Kontras:** sesi fresh (langsung Bridge → TEST) selalu `lost` dalam ~4 dtk (4/4
  percobaan: cart jatuh ke canyon, pesan lost benar). Jadi pemicunya bergantung pada
  riwayat/frame-timing — plank jatuh dengan lintasan berbeda — tapi reproduksinya
  2/2 dalam urutan natural di atas, bukan kejadian sekali.
- **Akar:** (a) starter plank di-spawn melayang di (300–400, y 560–600), tepat di
  depan roda kanan cart (x=296), lalu jatuh dan bisa mendarat menimpa cart;
  (b) `updateChallenge` TIDAK PUNYA timeout — bila cart terjepit, test tidak pernah
  berakhir; pemain tidak diberi jalan keluar selain ganti mode.
- **Perbaikan yang disarankan:** (a) pindahkan starter plank ke kiri cart / spawn
  sudah bertumpu di tanah (jangan melayang di depan roda); (b) tambah timeout test
  (mis. 20 dtk tanpa mencapai goal → `lost` "The cart is stuck…"); (c) verifikasi
  ulang dengan urutan yang sama (shots → semua mode → Bridge → TEST, 3×).

### SEDANG-1 — Knockdown: penghitung "3 balls left" tidak pernah berkurang; bintang selalu 3
- **Bukti:** `grep ballsLeft` di `game/src/` — nilai hanya DIBACA di `world.js`
  (pesan + hitung bintang), tidak pernah dikurangi di mana pun. Tool Ball (tombol 6)
  bisa di-spawn tanpa batas. Akibatnya pesan "Toppled 9 / 12 blocks. 2 balls left."
  di shot 4 juga dipentaskan (hardcode di `shots.js`), dan kemenangan Knockdown
  SELALU 3 bintang apa pun yang dilakukan pemain.
- **Perbaikan:** tegakkan batas 3 bola (kurangi `ballsLeft` tiap spawn/lempar di mode
  Knockdown; 0 bola + belum menang → `lost`), atau hapus penghitung & hitung bintang
  dari hal lain (mis. jumlah lemparan). Bila dihapus, sesuaikan pesan di shot 4.

### KECIL-1 — Kualitas visual screenshot (kritikus)
- Keempat shot bagus sebagai bukti game (toolbar lengkap, struktur, gerak/runtuh,
  hasil konstruksi terlihat — memenuhi kriteria juri #1). Catatan kecil:
  (a) ~55–60% atas frame adalah langit kosong di semua shot — adegan menempati
  sepertiga bawah; cover masih menjual, tapi lebih padat akan lebih kuat;
  (b) rope swing di cover hampir tak terlihat (kursi crate kecil, tali tipis);
  (c) shot 2: teks merah di bawah jembatan sebagian tertutup balok ("CANYON — mind
  the gap" terpotong).
- Bukan blocker; perbaiki hanya bila ada waktu setelah KRITIS-1/2.

## Catatan (bukan cacat)
- `.makefun/owner.json` BELUM ADA di repo — sesuai tugas, itu langkah parent
  berikutnya (buat repo + owner.json), bukan cacat entry ini.
- Tidak ada `README.md` di repo — bukan syarat gate; parent dapat menambahkannya
  saat pembuatan repo (badge owner financehubmanager).
- Kit check melaporkan snapshot 464.345 byte vs 464.729 byte di BUILD_REPORT —
  selisih 384 byte (kemungkinan BUILD_REPORT ditulis setelah check builder);
  dossier sha256 TIDAK terpengaruh (cocok persis), jadi bukan masalah.
- `window.__game` (debug hook, `main.js:50`) sengaja dibiarkan — berguna untuk
  playtest, tidak memengaruhi gate.

## Perintah verifikasi yang dijalankan (independen)
- `node cli/makefun.mjs check --repo ~/workspace/makefun/physics-sandbox-game --worktree`
  → 4 pass / 1 fail (transcripts_present, ekspektasi) / 15 skip / 5 at-submission.
- `MAKEFUN_OUTPUT_DIR=/tmp/t-out1|2 node main.ts` → dossier sha256 identik
  `77d73a3e539b52777e9f6fb50cf2e8beb55ab4504f1b9300c36ebfe9159fb9c0`, 487.277 byte.
- Re-shoot 4 shot via CDP (skrip sendiri) → sha256 identik dengan repo.
- Playtest live 4 mode via CDP → 0 console error, 0 request eksternal (56 req lokal).
- `node dev-tests/test-bridge-win.mjs` → WON 8,1 dtk, 2 bintang.
- Uji logika Tower (6 konstruksi) → semua NOT-WON; balloon → WON (celah).
- Uji logika Knockdown (3 keg) → WON.
- Live Bridge soft-lock → direproduksi 2/2 (urutan shots → mode → TEST);
  fresh Bridge → lost 4/4.

## Langkah berikut untuk parent
1. Spawn FIXER dengan KRITIS-1 + KRITIS-2 (+ SEDANG-1 bila sempat) sebagai brief.
2. Setelah fix: tester ulang — Tower geometri shot harus WON nyata 8 dtk, Bridge
   urutan soft-lock 3× harus berujung won/lost, lalu sim-judge → push → bundle → submit.
3. R1 cutoff 16:00 WIB hari ini — masih ada waktu, tapi jangan submit versi ini apa adanya.
