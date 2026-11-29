# SIM-JUDGE REPORT — best-physics-sandbox-game-20261129-0300

- Model proxy: deepseek/deepseek-v4.1-flash:free (deepseek; BUKAN juri asli z-ai/glm-5.3-flash — sinyal RELATIF, bukan prediksi rank)
- NEW: /home/hatch/workspace/makefun/physics-sandbox-game
- OLD: /tmp/physics-old-c63cc03
- Panggilan deepseek: 2 (max 8/run) | token total: 8157
- Panel win rate NEW: 1.00 (1.0/1 duel)

## Verdict: WORTH SUBMIT

new beats old and wins a majority of the panel; submit, then keep the reasons below for the next round

## Duel

### NEW vs OLD

- call order NEW-first: winner NEW margin +1, deciding criterion #5; reason: The screenshots are effectively identical, so criteria 1-4 tie; the only differentiator is the outline, where Entry A's larger, more developed materials.js gives it a slight structural/completeness edge.
  - k1: tie — Both covers show the same playable sandbox: toolbar, built structure, balls in motion, balloons, and scored result cells.
  - k2: tie — Identical visible toolset (crates, beams, ropes, wheels, balloons, kegs) and modes (Free Play, Bridge, Tower, Knockdown).
  - k3: tie — Screenshots show the same physics feel and control layout; no visible difference in precision or fairness.
  - k4: tie — Same art, palette, and effects in both entries; neither copies a commercial title.
  - k5: A — Both are split identically by function, but A's materials.js is notably larger (10.7KB vs 9.6KB), indicating a more complete material module.
- call order OLD-first: winner NEW margin +1, deciding criterion #5; reason: The screenshots are effectively identical, so the only measurable difference is B's slightly more developed input/materials modules, giving it a hair's-edge structural edge.
  - k1: tie — Both contact sheets show the same playable GravityWorks sandbox with toolbar, structures, and balls in motion.
  - k2: tie — Identical visible modes (Free Play, Bridge, Tower, Knockdown) and part set; no visible depth difference.
  - k3: tie — Same visuals of weight, impact, and placement UI in both entries.
  - k4: tie — Identical art, materials, and effects; both look built rather than dumped.
  - k5: B — Same file layout, but B's modules (input.js, materials.js) are marginally larger and more developed, e.g. spawnCrateAtClick.
- **hasil duel: NEW (avg margin +1.0)**

## Framing yang direplikasi (RULES.txt kit, dossier-view/v1)

- Contact sheet: cover di atas muat 768x480, sisanya sebaris di bawah di sel kecil (140px), tidak pernah diperbesar; satu JPEG per entry.
- Outline: outline.txt bila ada, else teks dossier.json dipotong ~3.500 karakter, else daftar file + deklarasi pertama.
- Duel: tanpa seri, margin 1-5, 2 panggilan (dua urutan), skor = rata-rata; kriteria pertama yang berbeda memutuskan kecuali kriteria berikut berbeda jauh lebih besar.

## Batasan jujur

- Model proxy (deepseek) seleranya BERBEDA dari juri asli (GLM-5.3-flash). Sim mengukur 'apakah revisi mengalahkan versi lama / referensi DI MATA MODEL INI', bukan rank asli.
- 4 anchor house tidak diketahui (screenshot/dossier mereka tidak tersedia), jadi tidak ada kalibrasi win rate absolut.
- Dinamika playoff/Swiss (Thankful: 3 game Swiss tidak cukup masuk playoff) tidak bisa disimulasikan dari duel.
- 1-2 duel per pasangan = sampel kecil; ulangi panel bila hasilnya split/imbang sebelum mengambil keputusan submit.