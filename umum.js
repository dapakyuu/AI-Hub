// Pembantu bersama untuk menjalankan CLI tiap AI.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const rumah = os.homedir();
export const satuBaris = (s, n = 160) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

function terbaru(folder, pola, ...sisa) {
  try {
    return fs.readdirSync(folder).filter((n) => pola.test(n)).map((n) => path.join(folder, n, ...sisa)).filter((f) => fs.existsSync(f))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  } catch { return undefined; }
}

// Dicari ulang setiap kali karena lokasinya berubah saat ekstensi Codex diperbarui.
export function cariProgram(jenis) {
  if (jenis === 'claude') return [path.join(rumah, '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')].find((f) => fs.existsSync(f));
  if (jenis === 'codex') return terbaru(path.join(rumah, '.vscode', 'extensions'), /^openai\.chatgpt-/, 'bin', 'windows-x86_64', 'codex.exe')
    ?? terbaru(path.join(process.env.LOCALAPPDATA ?? '', 'OpenAI', 'Codex', 'bin'), /./, 'codex.exe');
  if (jenis === 'copilot') {
    const npm = path.join(process.env.APPDATA ?? '', 'npm', 'node_modules', '@github'), paket = path.join('copilot-win32-x64', 'copilot.exe');
    return [path.join(npm, 'copilot', 'node_modules', '@github', paket), path.join(npm, paket)].find((f) => fs.existsSync(f));
  }
  return undefined;
}

export function lingkungan(ai) {
  const env = { ...process.env };
  // Jangan wariskan identitas sesi Claude yang mungkin menyalakan dashboard ini.
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CONFIG_DIR']) delete env[k];
  if (ai.config) env.CLAUDE_CONFIG_DIR = ai.config;
  return env;
}

export const hapusPohon = (p) => { if (process.platform === 'win32' && p.pid) spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else p.kill(); };

// Perintah yang menghapus atau membuang pekerjaan. Selalu ditanyakan ke user, juga di mode auto.
export const MERUSAK = /\b(rm|rmdir|rd|del|erase|unlink|shred|Remove-Item|ri|Clear-Content|truncate|drop\s+(table|database|schema)|migrate:(fresh|refresh|reset|rollback)|db:wipe|rmSync|unlinkSync|rmdirSync|rmtree|os\.(remove|unlink))\b|\bgit\b[^|;&\n]*\b(push|clean|restore|reset\b[^|;&\n]*--hard|checkout\b[^|;&\n]*\s(--|\.|-f|--force)(?=[\s;]|$)|switch\b[^|;&\n]*--(discard-changes|force)|update-ref|stash\s+(drop|clear)|reflog\s+(expire|delete)|branch\b[^|;&\n]*\s-D\b)/i;

// Perubahan berkas dikirim sebagai baris +/- dan baru ditampilkan kalau diminta.
export const potong = (diff) => (diff.length > 20_000 ? `${diff.slice(0, 20_000)}\n(terpotong)` : diff);

// Proses tanya-jawab singkat yang harus ikut mati saat dashboard ditutup.
export const bertanya = new Set();
export const hentikanTanya = () => bertanya.forEach(hapusPohon);
