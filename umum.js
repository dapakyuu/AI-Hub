// Pembantu bersama untuk menjalankan CLI tiap AI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const rumah = os.homedir();
export const satuBaris = (s, n = 160) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

function terbaru(folder, pola, ...sisa) {
  try {
    return fs.readdirSync(folder).filter((n) => pola.test(n)).map((n) => path.join(folder, n, ...sisa)).filter((f) => fs.existsSync(f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  } catch { return undefined; }
}

export const PAKET = { claude: '@anthropic-ai/claude-code', codex: '@openai/codex', copilot: '@github/copilot' };
// AI yang dipasang lewat dashboard ada di sini, satu folder per AI, jadi tidak butuh izin admin.
export const tempat = { alat: path.join(path.dirname(fileURLToPath(import.meta.url)), 'alat') };
export const kunciAlat = (ai) => ai.asal ?? ai.jenis;

const adaBerkas = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
function dariPath(nama) {
  const berkas = process.platform === 'win32' ? `${nama}.exe` : nama;
  // copilot-shim milik VS Code hanya menawarkan pemasangan, bukan CLI-nya.
  return (process.env.PATH ?? '').split(path.delimiter).filter((d) => path.isAbsolute(d) && !/copilot-shim/.test(d)).map((d) => path.join(d, berkas)).find(adaBerkas);
}
// Berkas utama sebuah paket npm: skrip dijalankan dengan Node, sisanya langsung.
function dariNpm(modul, paket) {
  try {
    const { bin } = JSON.parse(fs.readFileSync(path.join(modul, paket, 'package.json'), 'utf8')), nama = paket.split('/').pop();
    const f = path.join(modul, paket, typeof bin === 'string' ? bin : bin[nama] ?? Object.values(bin)[0]);
    const awal = Buffer.alloc(64), h = fs.openSync(f, 'r');
    try { fs.readSync(h, awal, 0, 64, 0); } finally { fs.closeSync(h); }
    return /\.[cm]?js$/.test(f) || /^#!.*\bnode\b/.test(awal.toString('latin1')) ? { program: process.execPath, awalan: [f] } : { program: f, awalan: [] };
  } catch { return null; }
}

// Dicari ulang setiap kali karena lokasinya berubah saat ekstensi Codex diperbarui. Hasil: { program, awalan } atau null.
export function programAI(ai) {
  if (ai.program) return { program: ai.program, awalan: ai.awalan ?? [] };
  const folder = path.join(tempat.alat, kunciAlat(ai)), biasa = (program) => (program ? { program, awalan: [] } : null);
  if (ai.jenis === 'acp') return ai.paket ? dariNpm(path.join(folder, 'node_modules'), ai.paket) : biasa([path.join(folder, ai.berkas ?? '')].find(adaBerkas));
  const windows = process.platform === 'win32';
  return biasa(ai.jenis === 'claude' ? [path.join(rumah, '.local', 'bin', windows ? 'claude.exe' : 'claude')].find(adaBerkas)
    : ai.jenis === 'codex' ? terbaru(path.join(rumah, '.vscode', 'extensions'), /^openai\.chatgpt-/, 'bin', 'windows-x86_64', 'codex.exe') ?? terbaru(path.join(process.env.LOCALAPPDATA ?? '', 'OpenAI', 'Codex', 'bin'), /./, 'codex.exe') : undefined)
    ?? biasa(dariPath(ai.jenis))
    ?? (windows ? dariNpm(path.join(process.env.APPDATA ?? '', 'npm', 'node_modules'), PAKET[ai.jenis]) : null)
    ?? dariNpm(path.join(folder, 'node_modules'), PAKET[ai.jenis]);
}
export function wajibProgram(ai) {
  const p = programAI(ai);
  if (!p) throw new Error(`${ai.nama} belum terpasang. Klik "Kelola AI" di menu atas untuk memasangnya.`);
  return p;
}

export function lingkungan(ai) {
  const env = { ...process.env };
  // Jangan wariskan identitas sesi Claude yang mungkin menyalakan dashboard ini.
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CONFIG_DIR']) delete env[k];
  if (ai.config) env[ai.jenis === 'codex' ? 'CODEX_HOME' : 'CLAUDE_CONFIG_DIR'] = ai.config;
  return Object.assign(env, ai.env);
}

export const hapusPohon = (p) => { if (process.platform === 'win32' && p.pid) spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else p.kill(); };

// Perintah yang menghapus atau membuang pekerjaan. Selalu ditanyakan ke user, juga di mode auto.
export const MERUSAK = /\b(rm|rmdir|rd|del|erase|unlink|shred|Remove-Item|ri|Clear-Content|truncate|drop\s+(table|database|schema)|migrate:(fresh|refresh|reset|rollback)|db:wipe|rmSync|unlinkSync|rmdirSync|rmtree|rimraf|del-cli|os\.(remove|unlink))\b|::Delete\b|\.Delete\(|\bfind\b[^|;&\n]*\s-delete\b|\brobocopy\b[^|;&\n]*\/(mir|purge|move)\b|\bgit\b[^|;&\n]*\b(push|clean|restore|reset\b[^|;&\n]*--hard|checkout\b[^|;&\n]*\s(--|\.|-f|--force)(?=[\s;]|$)|switch\b[^|;&\n]*--(discard-changes|force)|update-ref|stash\s+(drop|clear)|reflog\s+(expire|delete)|branch\b[^|;&\n]*\s-D\b)/i;

// Perubahan berkas dikirim sebagai baris +/- dan baru ditampilkan kalau diminta.
export const potong = (diff) => (diff.length > 20_000 ? `${diff.slice(0, 20_000)}\n(terpotong)` : diff);

// Proses tanya-jawab singkat yang harus ikut mati saat dashboard ditutup.
export const bertanya = new Set();
export const hentikanTanya = () => bertanya.forEach(hapusPohon);
