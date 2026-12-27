// Menyalin folder dependency ke folder kerja tugas, dijalankan oleh hub.js.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [asal, tujuan, ...daftar] = process.argv.slice(2);
try {
  for (const nama of daftar) {
    const dari = path.join(asal, nama), ke = path.join(tujuan, nama);
    if (process.platform === 'win32') {
      const r = spawnSync('robocopy', [dari, ke, '/E', '/MT:8', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NP'], { encoding: 'utf8', windowsHide: true });
      if (r.error || r.status >= 8) throw new Error(`gagal menyalin ${nama}: ${r.error?.message ?? r.stdout}`);
    } else fs.cpSync(dari, ke, { recursive: true, verbatimSymlinks: true });
  }
  fs.writeFileSync(`${tujuan}.siap`, 'ok\n');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
