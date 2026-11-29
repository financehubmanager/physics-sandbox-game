// GravityWorks — entrypoint: hand the game in.
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json with the kit's buildDossier, so the
// dossier is byte for byte what the scorer rebuilds from the same files.
// Runs on Node 22+ with the standard library only; no network, no install.
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts   (outside the grader)
//   node main.ts                          (the grader: writes /output)

import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Start from an empty output directory so a stale file can never leak in.
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// The playable game, exactly as it is in the repository.
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });

// The maker's screenshots of the game, first by name is the cover.
cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

// The dossier: same caps the gate applies, so a failure here is a failure
// there, never a surprise at submission time.
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
