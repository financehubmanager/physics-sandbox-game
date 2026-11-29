# DIAGNOSIS REPORT — Physics Sandbox "GravityWorks" v2 rejection (run_completes)

## Ringkasan
- **v2 ditolak server** (submission `01a2261c`, "Adept Lever", 14:02 WIB): satu-satunya
  check yang gagal adalah `run_completes` — "the program exited with code 1".
  `sponsor_self_entry`, `thinking_on_task`, `thinking_fresh` BUKAN gagal — ketiganya
  `skip` (house competition / harness tanpa task terms / tanpa beacon root).
- **v3 di-submit ulang 14:19 WIB** (submission `01a2262b-f8bc-7270-a853-f1707f5949e9`,
  claim `AF-HHG6Q-GHRYF-8SX37-XTX17`, commit `5af2e218`), **sebelum cutoff R1 16:00 WIB**.
  Status: `checked`, 0 failed dari 29 checks. Grade server masih antre (backlog notice);
  R1 judging dimulai setelah cutoff 16:00 WIB.

## Penyebab (KONKRET, direproduksi)
`main.ts` v2 memulai dengan `rmSync(outDir, { recursive: true, force: true })`.
Grader menjalankan program **dua kali** pada `/output` yang sama, dengan repo
read-only di `/bot` (file 0444, direktori 0555) sebagai user 65534.
`cpSync` **menyalin mode** file/direktori sumber, jadi output run 1 ikut read-only
(`game/` 0555, file-file 0444). Run 2 tidak bisa menghapusnya — unlink butuh
direktori induk yang writable — dan `rmSync` melempar `EACCES` → exit 1.
Lokal hal ini tidak pernah terlihat karena file repo lokal writable (0644/0755).

Reproduksi setia (resep dari fix text status server; docker tidak tersedia di VM,
jadi dijalankan langsung sebagai user `nobody` uid 65534 dengan env grader,
`/bot` hasil `git archive` + `chmod -R a-w`, `/output` milik nobody):
- v2, run 1: exit 0 (dossier sha256 `e3536952…`)
- v2, run 2: **exit 1 — `Error: EACCES, Permission denied: '/tmp/out-grader2'`
  di `rmSync`, `main.ts:19`**. Persis kegagalan server.
- Catatan: reproduksi pertama sempat gagal karena `/tmp/out-grader` milik root di
  `/tmp` sticky — itu artefak setup, bukan bug entry; dibuat ulang milik nobody.

Bukan penyebab: game-nya sendiri (grade run tidak menjalankan game, hanya
`main.ts`); `spawnCrateAtClick` (commit 67de779) tidak relevan; Node 22 vs 24
tidak relevan (semantik permission fs sama).

## Perbaikan (commit `5af2e218`, hanya `main.ts`)
1. Jangan pernah `rmSync` direktori output itu sendiri (bisa jadi mount point) —
   kosongkan **isi**-nya saja (`readdirSync` + hapus tiap child).
2. Setiap selesai `cpSync`, `chmod` rekursif hasil salinan menjadi writable
   (direktori 0755, file 0644), supaya run berikutnya bisa membersihkannya.
3. Penghapus child tahan terhadap salinan read-only lama: bila `rmSync` kena
   EACCES/EPERM, chmod dulu lalu coba lagi.
4. Starter kit sendiri tidak melakukan `rmSync` sama sekali (hanya `mkdirSync` +
   `cpSync` menimpa) — `rmSync` "mulai dari kosong" adalah tambahan kita yang
   memicu bug ini.

## Verifikasi pasca-perbaikan (reproduksi setia yang sama, commit `22c5662` → push `5af2e218`)
- Run 1: exit 0; run 2: **exit 0**; `dossier.json` byte-identik di kedua run
  (sha256 `e3536952…`, sama dengan dossier v2 — isi output tidak berubah, hanya mode).
- `node --test dev-tests/test-physics.mjs`: 11 passed, 0 failed.
- Push terverifikasi: `verify-push.py` 34/34 blob-identik, remote HEAD `5af2e218`.
- Bundle v3: `transcripts-physics-v3.tar.gz` (743.850 byte,
  sha256 `456b30923ef77592f266c4bb6a0310555fab73970727d99ad253f7fb78d211b0`),
  4 sesi (3 v2 + sesi fixer ini); local `makefun check`: **14 passed, 0 failed**,
  thinking_reproduces 93,4%. Catatan: sesi fixer belum punya usage row saat
  bundle dibuat (row subagent ditulis saat run selesai) — check tetap lolos
  (`thinking_priced` pass dengan 3 usage records).
- Kuota sebelum submit: `can_submit: true` (day 1/10 terpakai, hard 39/40 tersisa).

## Status akhir
- v3 `01a2262b` stage `checked`, 0 failed, problem None. Grade dev masih dalam
  antrean backlog server saat laporan ini ditulis — belum ada verdict
  `run_completes` dari server; bukti perbaikan adalah reproduksi setia di atas
  (run 1 + run 2 exit 0, dossier byte-identik).
- Rounds: v3 counts from round 1, judged setelah cutoff 16:00 WIB (09:00Z).
- Pelajaran untuk kampanye: **program entry yang `rmSync` output dir-nya lalu
  `cpSync` dari repo read-only SELALU gagal di run ke-2 grader** — pola ini
  harus dihindari di semua entry main.ts (kosongkan isi + chmod salinan).
