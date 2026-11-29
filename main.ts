// GravityWorks — entrypoint: hand the game in.
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json with the kit's buildDossier, so the
// dossier is byte for byte what the scorer rebuilds from the same files.
// Runs on Node 22+ with the standard library only; no network, no install.
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts   (outside the grader)
//   node main.ts                          (the grader: writes /output)

import { chmodSync, cpSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// --- output hygiene: the grader runs this program TWICE against the same
// /output, and hands us a read-only repository (files 0444, directories
// 0555). cpSync copies those modes, so without the chmod below the second
// run could not delete the first run's output — unlink needs a writable
// parent directory — and exited 1 (EACCES) at rmSync. That is exactly the
// run_completes failure the dev grade reported for v2. So: never remove the
// output directory itself (it may be a mount point), empty its children
// instead, and make every copy writable the moment it lands.

/** Make every file and directory under `dir` writable (dirs 0755, files 0644). */
function makeWritableTree(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      makeWritableTree(path);
      chmodSync(path, 0o755);
    } else if (entry.isFile()) {
      chmodSync(path, 0o644);
    }
  }
  chmodSync(dir, 0o755);
}

/** Remove one child of the output dir, chmod-ing it writable first when a stale read-only copy resists. */
function removeChild(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'EACCES' && code !== 'EPERM') throw err;
    const st = lstatSync(path);
    if (st.isDirectory()) makeWritableTree(path);
    else chmodSync(path, 0o644);
    rmSync(path, { recursive: true, force: true });
  }
}

// Start from an empty output directory so a stale file can never leak in.
mkdirSync(outDir, { recursive: true });
for (const entry of readdirSync(outDir)) removeChild(join(outDir, entry));

// The playable game, exactly as it is in the repository.
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
makeWritableTree(join(outDir, 'game'));

// The maker's screenshots of the game, first by name is the cover.
cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
makeWritableTree(join(outDir, 'screenshots'));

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
