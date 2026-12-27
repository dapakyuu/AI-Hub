#!/usr/bin/env node
// Server MCP: node server.js <folder proyek>. Deskripsi tool sengaja pendek karena ikut dikirim ke AI.
import path from 'node:path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { Hub, BATAS } from './hub.js';

const hub = new Hub(process.argv[2] ?? process.cwd());
const teks = (maxLength) => ({ type: 'string', maxLength });
const daftar = { type: 'array', items: { type: 'string' } };
const obj = (properties, required = []) => ({ type: 'object', properties, required });

const tools = [
  { name: 'ambil_tugas', description: 'Mulai/lanjutkan tugas; memberi konteks dan folder kerja.', inputSchema: obj({ id: teks(6), alih: { type: 'boolean', description: 'Ambil alih dari AI lain, hanya atas permintaan user' } }, ['id']) },
  { name: 'selesai_tugas', description: 'Tandai tugas selesai dengan ringkasan hasil.', inputSchema: obj({ id: teks(6), hasil: teks(BATAS.hasil) }, ['id', 'hasil']) },
  { name: 'catat_keputusan', description: 'Catat keputusan yang memengaruhi tugas lain.', inputSchema: obj({ teks: teks(BATAS.keputusan) }, ['teks']) },
  { name: 'buat_tugas', description: 'Buat beberapa tugas sekaligus, area file jangan tumpang tindih.', inputSchema: obj({ tugas: { type: 'array', items: obj({ id: teks(6), judul: teks(BATAS.judul), tujuan: teks(BATAS.tujuan), kriteria: teks(BATAS.kriteria), area: { ...daftar, description: 'Folder/file yang diubah' }, butuh: { ...daftar, description: 'Id tugas yang harus selesai dulu' } }, ['judul', 'tujuan', 'kriteria', 'area']) } }, ['tugas']) },
  { name: 'baca_konteks', description: 'Daftar tugas dan keputusan; panggilan berikutnya hanya perubahan.', inputSchema: obj({ lengkap: { type: 'boolean' } }) },
];
const aksi = { ambil_tugas: 'ambilTugas', selesai_tugas: 'selesaiTugas', catat_keputusan: 'catatKeputusan', buat_tugas: 'buatTugas', baca_konteks: 'bacaKonteks' };

const server = new Server({ name: 'ai-hub', version: '0.1.0' }, { capabilities: { tools: {} } });

// Dua akun Claude dibedakan dari folder config-nya (.claude, .claude2).
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ai';
function namaAI() {
  if (process.env.AI_HUB_NAMA) return slug(process.env.AI_HUB_NAMA);
  const klien = server.getClientVersion()?.name ?? 'ai';
  if (/claude/i.test(klien)) return slug(path.basename(process.env.CLAUDE_CONFIG_DIR || '.claude'));
  if (/codex/i.test(klien)) return 'codex';
  if (/copilot|visual studio code/i.test(klien)) return 'copilot';
  return slug(klien);
}

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  try {
    if (!Object.hasOwn(aksi, params.name)) throw new Error(`tool ${params.name} tidak ada`);
    let text = hub[aksi[params.name]](params.arguments ?? {}, namaAI());
    if (params.name === 'ambil_tugas') text += await hub.salinDependency();
    return { content: [{ type: 'text', text }] };
  } catch (e) {
    return { content: [{ type: 'text', text: `Gagal: ${e.stderr?.trim() || e.message}` }], isError: true };
  }
});
await server.connect(new StdioServerTransport());
