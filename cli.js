#!/usr/bin/env node
// ai-hub init [folder] : pasang hub di proyek. ai-hub status [folder] : lihat tugas. ai-hub dashboard : buka dashboard.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Hub } from './hub.js';

const [perintah, folder = '.'] = process.argv.slice(2);
const root = path.resolve(folder);
const baca = (f) => (fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8') : null);

const BLOK = `<!-- ai-hub:mulai -->
## AI Hub
Beberapa AI mengerjakan proyek ini bersamaan. Tugas dan keputusan bersama ada di MCP \`ai-hub\`.
- User minta "kerjakan tugas X": panggil \`ambil_tugas\` sekali, lalu bekerja hanya di folder kerja yang diberikan. Jangan minta user menjelaskan ulang konteks.
- \`catat_keputusan\` hanya untuk hal yang memengaruhi tugas lain (format API, skema data).
- Setelah kriteria terpenuhi: \`selesai_tugas\`. Jangan commit atau merge kecuali diminta.
- Pekerjaan di luar tugas hub: jangan panggil \`ai-hub\`.
<!-- ai-hub:selesai -->`;

function init() {
  if (!fs.existsSync(root)) throw new Error(`folder ${root} tidak ada`);
  const laporan = [], cadangan = path.join(root, '.ai', 'cadangan');
  const tulis = (f, isi) => {
    const lama = baca(f);
    if (lama === isi) return;
    if (lama !== null) {
      fs.mkdirSync(cadangan, { recursive: true });
      const c = path.join(cadangan, f.replace(/[\\/]/g, '__'));
      if (!fs.existsSync(c)) fs.writeFileSync(c, lama);
    }
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), isi);
    laporan.push(`${lama === null ? 'dibuat ' : 'diubah '} ${f}`);
  };
  const server = path.join(path.dirname(fileURLToPath(import.meta.url)), 'server.js').replace(/\\/g, '/');
  const args = [server, root.replace(/\\/g, '/')];
  const tambahJson = (f, kunci, isi) => {
    let data;
    try { data = JSON.parse(baca(f) ?? '{}'); } catch { laporan.push(`DILEWATI ${f}: bukan JSON murni, tambahkan ai-hub secara manual`); return; }
    data[kunci] = { ...data[kunci], 'ai-hub': isi };
    tulis(f, JSON.stringify(data, null, 2) + '\n');
  };

  fs.mkdirSync(path.join(root, '.ai'), { recursive: true });
  if (baca('.ai/config.json') === null) tulis('.ai/config.json', JSON.stringify({ salin: ['.env', 'vendor', 'node_modules'].filter((f) => fs.existsSync(path.join(root, f))) }, null, 2) + '\n');

  const agents = baca('AGENTS.md');
  const pola = /<!-- ai-hub:mulai -->[\s\S]*?<!-- ai-hub:selesai -->/;
  tulis('AGENTS.md', agents === null ? `# AGENTS.md: ${path.basename(root)}\n\n${BLOK}\n` : pola.test(agents) ? agents.replace(pola, BLOK) : `${agents.trimEnd()}\n\n${BLOK}\n`);
  const claude = baca('CLAUDE.md');
  const tautan = claude !== null && fs.realpathSync(path.join(root, 'CLAUDE.md')) === fs.realpathSync(path.join(root, 'AGENTS.md'));
  if (!tautan && !/^@AGENTS\.md\s*$/m.test(claude ?? '')) tulis('CLAUDE.md', `@AGENTS.md\n${claude ? `\n${claude}` : ''}`);

  tambahJson('.mcp.json', 'mcpServers', { command: 'node', args });
  tambahJson('.vscode/mcp.json', 'servers', { type: 'stdio', command: 'node', args });
  const toml = baca('.codex/config.toml') ?? '';
  if (!toml.includes('[mcp_servers.ai-hub]')) tulis('.codex/config.toml', `${toml ? `${toml.trimEnd()}\n\n` : ''}[mcp_servers.ai-hub]\ncommand = "node"\nargs = ${JSON.stringify(args)}\ntool_timeout_sec = 600\n`);

  // Berkas hub tetap lokal: pakai exclude milik git, bukan .gitignore yang ikut ter-commit.
  if (fs.existsSync(path.join(root, '.git'))) {
    const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8' }).trim();
    const f = path.resolve(root, git('rev-parse', '--git-path', 'info/exclude'));
    const isi = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const perlu = ['.ai/', '.mcp.json', '.vscode/mcp.json', '.codex/config.toml', 'AGENTS.md', 'CLAUDE.md']
      .filter((p) => !git('ls-files', '--', p) && !isi.split(/\r?\n/).includes(`/${p}`));
    if (perlu.length) {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, `${isi.trimEnd()}\n${perlu.map((p) => `/${p}`).join('\n')}\n`);
      laporan.push(`diabaikan git (lokal): ${perlu.join(', ')}`);
    }
  } else laporan.push('PERHATIAN: bukan repo git, jadi tugas paralel tidak mendapat folder terpisah');
  console.log(laporan.join('\n') || 'Sudah terpasang, tidak ada perubahan.');
}

async function dashboard() {
  const { bacaConfig, buatDashboard } = await import('./dashboard.js');
  const config = bacaConfig(), alamat = `http://127.0.0.1:${config.port}/`;
  const buka = () => {
    if (folder === '--tanpa-buka') return;
    const [program, ...arg] = { win32: ['rundll32', 'url.dll,FileProtocolHandler'], darwin: ['open'] }[process.platform] ?? ['xdg-open'];
    spawn(program, [...arg, alamat], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  };
  const d = buatDashboard(config);
  try { await d.mulai(); } catch (e) {
    await d.tutup().catch(() => {});
    if (e.code !== 'EADDRINUSE') throw e;
    const punyaKita = await fetch(`${alamat}api/awal`).then((r) => r.json()).then((j) => Array.isArray(j.proyek)).catch(() => false);
    if (!punyaKita) throw new Error(`port ${config.port} dipakai program lain. Ganti "port" di config.json`);
    console.log(`Dashboard sudah berjalan di ${alamat}`);
    return buka();
  }
  console.log(`Dashboard berjalan di ${alamat}\nBiarkan jendela ini terbuka. Menutupnya menghentikan dashboard dan AI yang sedang bekerja.`);
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, () => d.tutup().then(() => process.exit(0)));
  return buka();
}

try {
  if (perintah === 'init') init();
  else if (perintah === 'dashboard') await dashboard();
  else if (perintah === 'status') console.log(new Hub(root).bacaKonteks());
  else { console.log('Pakai: ai-hub init [folder] | ai-hub status [folder] | ai-hub dashboard'); process.exitCode = 1; }
} catch (e) { console.error(`Gagal: ${e.message}`); process.exitCode = 1; }
