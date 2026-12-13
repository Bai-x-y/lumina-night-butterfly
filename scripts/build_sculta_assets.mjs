import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCULTA_DIR = path.join(ROOT, 'scripts', 'sculta');
const MODELS_DIR = path.join(ROOT, 'assets', 'models');
const PREVIEWS_DIR = path.join(MODELS_DIR, 'sculta_previews');
const SCULTA_BIN = path.join(ROOT, 'node_modules', 'sculta-3d', 'bin', 'sculta.mjs');

if (!fs.existsSync(SCULTA_BIN)) {
  console.error('sculta-3d not found. Run: npm install -D sculta-3d');
  process.exit(1);
}

fs.mkdirSync(MODELS_DIR, { recursive: true });
fs.mkdirSync(PREVIEWS_DIR, { recursive: true });

const files = fs.readdirSync(SCULTA_DIR).filter((f) => f.endsWith('.sculta')).sort();
if (files.length === 0) {
  console.log('No .sculta scripts found in scripts/sculta');
  process.exit(0);
}

for (const file of files) {
  const stem = path.basename(file, '.sculta');
  const scriptPath = path.join(SCULTA_DIR, file);
  const outGlb = path.join(MODELS_DIR, `${stem}.glb`);
  const outPng = path.join(PREVIEWS_DIR, `${stem}.png`);

  const args = [
    SCULTA_BIN,
    'eval',
    '--scene',
    '--strict',
    '--critique',
    '--json',
    '--out',
    outGlb,
    '--render',
    outPng,
    '--size',
    '640',
    scriptPath,
  ];

  const stdout = execFileSync(process.execPath, args, {
    cwd: ROOT,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const stats = fs.statSync(outGlb);
  console.log(`Built ${stem}.glb (${stats.size} bytes) + preview sculta_previews/${stem}.png`);
  try {
    const parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() || '{}');
    if (parsed.metrics || parsed.critique || parsed.watertight !== undefined) {
      console.log('  sculta stats:', JSON.stringify(parsed.metrics || parsed));
    }
  } catch (_) {
    console.log('  sculta output:', stdout.trim().slice(0, 220));
  }
}
