// Copilot CLI lewat Agent Client Protocol (JSON-RPC, satu pesan per baris).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MERUSAK, bertanya, cariProgram, hapusPohon, lingkungan, potong, satuBaris } from './umum.js';

const BELUM_LOGIN = 'Copilot belum login. Buka terminal, jalankan "copilot login", lalu muat ulang halaman ini.';

function sambung(ai, proyek, arg, { kabar, minta: diminta }) {
  const program = ai.program ?? cariProgram(ai.jenis);
  if (!program) throw new Error(`Program ${ai.nama} tidak ditemukan di komputer ini`);
  const p = spawn(program, [...(ai.awalan ?? []), '--acp', '--no-auto-update', ...arg], { cwd: proyek, env: lingkungan(ai), windowsHide: true });
  const janji = new Map();
  let nomor = 0, sisa = '', galat = '', mati = null;
  const tulis = (o) => p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...o })}\n`);
  const putus = (e) => { mati ??= e; for (const { gagal } of janji.values()) gagal(mati); janji.clear(); };
  p.stdin.on('error', () => {});
  p.on('error', putus);
  p.on('close', (kode) => putus(new Error(galat.trim() || `${ai.nama} berhenti dengan kode ${kode}`)));
  p.stderr.setEncoding('utf8').on('data', (d) => { galat = (galat + d).slice(-1500); });
  p.stdout.setEncoding('utf8').on('data', (d) => {
    sisa += d;
    const baris = sisa.split('\n');
    sisa = baris.pop();
    // Baris yang bukan JSON atau bentuknya tidak dikenal dilewati, supaya tidak menjatuhkan dashboard.
    for (const b of baris) try {
      const j = JSON.parse(b);
      if (j.method && j.id !== undefined) {
        // Permintaan yang bentuknya tidak dikenal tetap dijawab, supaya pekerjaannya tidak menggantung.
        if (j.method === 'session/request_permission') try { diminta(j.id, j.params); } catch { tulis({ id: j.id, result: { outcome: { outcome: 'cancelled' } } }); } else tulis({ id: j.id, error: { code: -32601, message: 'Tidak didukung' } });
      } else if (j.method === 'session/update') kabar(j.params.update);
      else if (janji.has(j.id)) {
        const { ok, gagal } = janji.get(j.id);
        janji.delete(j.id);
        if (j.error) gagal(new Error(j.error.code === -32000 ? BELUM_LOGIN : j.error.data?.message ?? j.error.message)); else ok(j.result ?? {});
      }
    } catch (e) { if (!(e instanceof SyntaxError || e instanceof TypeError)) throw e; }
  });
  const minta = (method, params) => new Promise((ok, gagal) => { if (mati) { gagal(mati); return; } janji.set(++nomor, { ok, gagal }); tulis({ id: nomor, method, params }); });
  return { p, tulis, minta, mulai: () => minta('initialize', { protocolVersion: 1, clientCapabilities: {}, clientInfo: { name: 'ai-hub', version: '1.0.0' } }) };
}

// Copilot hanya membaca .mcp.json di folder yang sudah dipercaya, jadi hub diserahkan langsung ke sesinya.
function mcpProyek(ai, proyek) {
  let daftar;
  try { daftar = JSON.parse(fs.readFileSync(path.join(proyek, '.mcp.json'), 'utf8')).mcpServers ?? {}; } catch { return []; }
  const pasangan = (o) => Object.entries(o ?? {}).map(([name, value]) => ({ name, value: String(value) }));
  return Object.entries(daftar).map(([name, m]) => (m.url ? { type: m.type === 'sse' ? 'sse' : 'http', name, url: m.url, headers: pasangan(m.headers) }
    : { name, command: m.command, args: m.args ?? [], env: pasangan({ ...m.env, ...(name === 'ai-hub' ? { AI_HUB_NAMA: ai.id } : {}) }) }));
}

const opsi = (buka, kategori) => (buka.configOptions ?? []).find((o) => o.category === kategori);
const pilihan = (o) => [...new Map((o?.options ?? []).flatMap((x) => x.options ?? [x]).map((x) => [x.value, x])).values()];
// Pengaturan terminal, atau yang mematikan permintaan izin, tidak ditawarkan di menu dashboard.
const SEMBUNYI = new Set(['add-dir', 'allow-all', 'permissions', 'autopilot', 'chronicle', 'cwd', 'env', 'escalate', 'every', 'after', 'index', 'list-dirs', 'mcp', 'memory', 'model', 'plugin', 'rename', 'remove-dir', 'remote', 'reset-allowed-tools', 'sandbox', 'session', 'share', 'subconscious']);

export async function kemampuanCopilot(ai, proyek) {
  let perintah = [];
  const s = sambung(ai, proyek, [], { kabar: (u) => { if (u.sessionUpdate === 'available_commands_update') perintah = u.availableCommands; }, minta: () => {} });
  bertanya.add(s.p);
  const batas = setTimeout(() => hapusPohon(s.p), 20_000);
  try {
    await s.mulai();
    const buka = await s.minta('session/new', { cwd: proyek, mcpServers: [] }), model = opsi(buka, 'model'), effort = opsi(buka, 'thought_level');
    return {
      model: pilihan(model).map((m) => ({ id: m.value, nama: m.name, effort: pilihan(effort).map((e) => e.value), lama: false })),
      bawaan: { model: model?.currentValue ?? null, effort: effort?.currentValue ?? null },
      perintah: perintah.filter((c) => !SEMBUNYI.has(c.name)).map((c) => ({ nama: c.name, ket: satuBaris(c.description, 200), arg: satuBaris(c.input?.hint, 60), tulis: `/${c.name}` })),
    };
  } finally { clearTimeout(batas); bertanya.delete(s.p); hapusPohon(s.p); }
}

// Ubahan di dalam proyek langsung jalan seperti di Claude. Menghapus, menulis di luar proyek, dan mengubah
// pengaturan alat atau git tetap ditanyakan, karena izin "write" bawaan Copilot meloloskan semuanya.
// Lokasi sebenarnya setelah tautan folder dan nama pendek Windows (GIT~1) dibuka.
function nyata(f) {
  try { return fs.realpathSync.native(f); } catch { const induk = path.dirname(f); return induk === f ? f : path.join(nyata(induk), path.basename(f)); }
}
const PENGATURAN = /^\.ai[\\/](?!kerja[\\/])|(^|[\\/])(\.git|\.gitattributes|\.gitmodules|\.vscode|\.claude|\.codex|\.github|\.mcp\.json)([\\/]|$)/i;
function ubahanBiasa(proyek, { kind, rawInput, locations }) {
  const berkas = (locations ?? []).map((l) => l.path);
  if (kind !== 'edit' || !berkas.length || typeof rawInput?.diff !== 'string' || /^\+\+\+ (b\/)?\/?dev\/null|^(rename|copy) (from|to) |^\*\*\* /m.test(rawInput.diff)) return false;
  // Berkas yang disebut diff tetapi tidak dilaporkan di locations.
  const judul = rawInput.diff.match(/^\+\+\+ .*$/gm) ?? [];
  if (judul.length > berkas.length || judul.some((j) => SEBUT_PENGATURAN.test(j) || /(^|[\\/ ])\.\.[\\/]/.test(j))) return false;
  const akar = nyata(proyek);
  return berkas.every((f) => { const r = path.relative(akar, nyata(path.resolve(proyek, f))); return r && !r.startsWith('..') && !path.isAbsolute(r) && !r.includes(':') && !PENGATURAN.test(r); });
}

// Berkas di luar proyek ditanyakan Copilot lewat permintaan terpisah, jadi di sini cukup menahan yang merusak
// dan yang menulis pengaturan alat atau git.
const BACA = /^(git (status|log|diff|show|branch|rev-parse|ls-files|blame)|Get-\w+|Select-\w+|Test-Path|Measure-Object|Sort-Object|Where-Object|ls|dir|cat|type|head|tail|rg|grep|findstr)$/i;
const SEBUT_PENGATURAN = /(^|[\s'"\\/=])(\.ai[\\/](?!kerja[\\/])[\w-]+\.\w+|\.git|\.gitattributes|\.gitmodules|\.vscode|\.claude|\.codex|\.github|\.mcp\.json)([\\/\s'"]|$)/i;
function perintahBiasa({ kind, rawInput: r }) {
  if (kind !== 'execute' || !Array.isArray(r?.commands) || !r.commands.length || typeof r.command !== 'string' || MERUSAK.test([r.command, ...r.commands].join('\n'))) return false;
  return !SEBUT_PENGATURAN.test(r.command) || (r.commands.every((c) => BACA.test(c)) && !/>/.test(r.command));
}

const NAMA_ALAT = { edit: 'Ubah file', delete: 'Hapus file', execute: 'Perintah', read: 'Baca', search: 'Cari', fetch: 'Buka web' };

// samping: sesi baru tanpa alat, karena Copilot belum bisa mencabangkan sesi yang ada.
export function jalankanCopilot({ ai, proyek, teks, sesi, model, effort, mode = 'auto', gambar = [], samping = false }, kirim) {
  const isi = [...gambar.map((g) => ({ type: 'image', mimeType: g.tipe, data: fs.readFileSync(g.berkas, 'base64') })), { type: 'text', text: teks }];
  const menunggu = new Map(), diizinkan = new Set(), ringkas = /^\/compact\b/.test(teks);
  let aktif = false, dihentikan = false, id = null, jawaban = '', idJawaban = null, pakai = model;
  const curahkan = () => { if (jawaban.trim()) kirim.pesan(ringkas ? { jenis: 'info', teks: 'Percakapan diringkas.' } : { jenis: 'ai', teks: jawaban }); jawaban = ''; };

  const s = sambung(ai, proyek, samping ? ['--available-tools=', '--disable-builtin-mcps', '--no-custom-instructions'] : ['--allow-tool=ai-hub'], {
    kabar(u) {
      if (!aktif) return; // riwayat yang diputar ulang saat sesi lama dimuat
      if (u.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text') {
        if (u.messageId !== idJawaban) { curahkan(); idJawaban = u.messageId; }
        jawaban += u.content.text;
      } else if (u.sessionUpdate === 'tool_call') {
        curahkan();
        const r = u.rawInput, patch = typeof r === 'string' ? r.match(/^\*\*\* \w+ File: (.+)$/m)?.[1] : null;
        kirim.pesan({ jenis: 'alat', nama: NAMA_ALAT[u.kind] ?? 'Alat', teks: satuBaris(patch ?? r?.command ?? r?.path ?? u.title) });
      }
    },
    minta(nomor, { toolCall, options }) {
      const pilih = (...jenis) => options.find((o) => jenis.includes(o.kind))?.optionId;
      const jawab = (optionId) => s.tulis({ id: nomor, result: { outcome: optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' } } });
      if (samping) { jawab(pilih('reject_once', 'reject_always')); return; }
      const kunci = crypto.randomUUID(), r = toolCall.rawInput ?? {}, sekali = pilih('allow_once');
      // "Izinkan sampai selesai" diingat di sini saja: pilihan "selalu" milik Copilot bisa tersimpan untuk sesi lain.
      const perintah = toolCall.kind === 'execute' && pilih('allow_always') && Array.isArray(r.commands) ? r.commands : [];
      const aman = mode === 'auto' && (ubahanBiasa(proyek, toolCall) || perintahBiasa(toolCall));
      if (sekali && (aman || (perintah.length && perintah.every((c) => diizinkan.has(c))))) { jawab(sekali); return; }
      curahkan();
      menunggu.set(kunci, (putusan) => {
        if (putusan === 'terus') perintah.forEach((c) => diizinkan.add(c));
        jawab(putusan === 'tolak' ? pilih('reject_once', 'reject_always') : sekali);
      });
      kirim.izin({ id: kunci, nama: NAMA_ALAT[toolCall.kind] ?? 'Alat', teks: r.command ?? (r.fileName && `${toolCall.title}: ${r.fileName}`) ?? r.path ?? r.url ?? (typeof r === 'string' ? r : toolCall.title), alasan: r.description ?? '', ubahan: potong(typeof r.diff === 'string' ? r.diff : ''), bisaTerus: perintah.length > 0 });
    },
  });

  (async () => {
    await s.mulai();
    const dasar = { cwd: proyek, mcpServers: samping ? [] : mcpProyek(ai, proyek) };
    const buka = sesi && !samping ? await s.minta('session/load', { sessionId: sesi, ...dasar }) : await s.minta('session/new', dasar);
    id = buka.sessionId ?? sesi;
    if (!samping) kirim.sesi(id);
    // Sesi lama mengingat mode terakhirnya, jadi mode selalu dipasang ulang.
    const sesuai = pilihan(opsi(buka, 'mode')).find((m) => m.value.endsWith(mode === 'plan' ? '#plan' : '#agent'))?.value;
    for (const [kategori, value] of [['mode', sesuai], ['model', model], ['thought_level', effort]]) {
      const o = opsi(buka, kategori);
      if (value && o && o.currentValue !== value) await s.minta('session/set_config_option', { sessionId: id, configId: o.id, value });
    }
    kirim.model?.(pakai ??= opsi(buka, 'model')?.currentValue);
    if (dihentikan) return true;
    aktif = true;
    const { stopReason, usage: u } = await s.minta('session/prompt', { sessionId: id, prompt: isi });
    curahkan();
    if (u) kirim.token(Math.max(0, u.inputTokens - (u.cachedReadTokens ?? 0)), u.cachedReadTokens ?? 0, u.outputTokens);
    const sebab = { refusal: 'Copilot menolak permintaan ini.', max_tokens: 'Jawaban terpotong karena mencapai batas token.', max_turn_requests: 'Berhenti karena mencapai batas langkah.' }[stopReason];
    if (sebab) kirim.pesan({ jenis: 'galat', teks: sebab });
    return !sebab;
  })().catch((e) => { curahkan(); if (!dihentikan) kirim.pesan({ jenis: 'galat', teks: e.message }); return false; }).then((lancar) => {
    hapusPohon(s.p);
    if (dihentikan) kirim.pesan({ jenis: 'info', teks: 'Dihentikan.' });
    kirim.selesai(lancar && !dihentikan);
  });

  return {
    izin(kunci, putusan) { const f = menunggu.get(kunci); menunggu.delete(kunci); f?.(putusan); return Boolean(f); },
    henti() {
      if (dihentikan) return;
      dihentikan = true;
      // Diberi waktu singkat supaya sesinya tersimpan rapi dan masih bisa dilanjutkan.
      if (aktif) s.tulis({ method: 'session/cancel', params: { sessionId: id } });
      setTimeout(() => hapusPohon(s.p), aktif ? 1500 : 0);
    },
    hentiPaksa() { dihentikan = true; hapusPohon(s.p); },
  };
}
