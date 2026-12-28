// Copilot dan AI lain yang ditambahkan dari dashboard, lewat Agent Client Protocol (JSON-RPC, satu pesan per baris).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MERUSAK, bertanya, hapusPohon, lingkungan, potong, satuBaris, wajibProgram } from './umum.js';

export const pakaiACP = (ai) => ai.jenis === 'copilot' || ai.jenis === 'acp';
const belumMasuk = (ai) => Object.assign(new Error(`${ai.nama} belum masuk. Klik "Kelola AI" di menu atas, lalu Masuk.`), { belumMasuk: true });

export function sambung(ai, proyek, arg, { kabar = () => {}, minta: diminta = () => {} } = {}) {
  const { program, awalan } = wajibProgram(ai);
  const p = spawn(program, [...awalan, ...(ai.jenis === 'copilot' ? ['--acp', '--no-auto-update', ...arg] : ai.arg ?? [])], { cwd: proyek, env: lingkungan(ai), windowsHide: true });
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
        if (j.error) gagal(j.error.code === -32000 ? belumMasuk(ai) : new Error(j.error.data?.message ?? j.error.message ?? 'Galat tanpa keterangan')); else ok(j.result ?? {});
      }
    } catch (e) { if (!(e instanceof SyntaxError || e instanceof TypeError)) throw e; }
  });
  const minta = (method, params) => new Promise((ok, gagal) => { if (mati) { gagal(mati); return; } janji.set(++nomor, { ok, gagal }); tulis({ id: nomor, method, params }); });
  return { p, tulis, minta, mulai: (mampu = {}) => minta('initialize', { protocolVersion: 1, clientCapabilities: mampu, clientInfo: { name: 'ai-hub', version: '1.0.0' } }) };
}

// Copilot hanya membaca .mcp.json di folder yang sudah dipercaya, jadi hub diserahkan langsung ke sesinya.
function mcpProyek(ai, proyek) {
  let daftar;
  try { daftar = JSON.parse(fs.readFileSync(path.join(proyek, '.mcp.json'), 'utf8')).mcpServers ?? {}; } catch { return []; }
  const pasangan = (o) => Object.entries(o ?? {}).map(([name, value]) => ({ name, value: String(value) }));
  return Object.entries(daftar).map(([name, m]) => (m.url ? { type: m.type === 'sse' ? 'sse' : 'http', name, url: m.url, headers: pasangan(m.headers) }
    : { name, command: m.command, args: m.args ?? [], env: pasangan({ ...m.env, ...(name === 'ai-hub' ? { AI_HUB_NAMA: ai.id } : {}) }) }));
}

// Bentuk lama protokolnya memisahkan mode dan model dari configOptions.
function opsi(buka, kategori) {
  const o = (buka.configOptions ?? []).find((x) => x.category === kategori);
  if (o) return o;
  if (kategori === 'mode' && buka.modes) return { lama: ['session/set_mode', 'modeId'], currentValue: buka.modes.currentModeId, options: (buka.modes.availableModes ?? []).map((m) => ({ value: m.id, name: m.name })) };
  if (kategori === 'model' && buka.models) return { lama: ['session/set_model', 'modelId'], currentValue: buka.models.currentModelId, options: (buka.models.availableModels ?? []).map((m) => ({ value: m.modelId, name: m.name })) };
  return undefined;
}
const pilihan = (o) => [...new Map((o?.options ?? []).flatMap((x) => x.options ?? [x]).map((x) => [x.value, x])).values()];
// Pengaturan terminal, atau yang mematikan permintaan izin, tidak ditawarkan di menu dashboard.
const SEMBUNYI = new Set(['add-dir', 'allow-all', 'permissions', 'autopilot', 'chronicle', 'cwd', 'env', 'escalate', 'every', 'after', 'index', 'list-dirs', 'mcp', 'memory', 'model', 'plugin', 'rename', 'remove-dir', 'remote', 'reset-allowed-tools', 'sandbox', 'session', 'share', 'subconscious']);

export async function kemampuanACP(ai, proyek) {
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

// AI selain Copilot: bentuk permintaannya beragam, jadi hanya yang jelas-jelas biasa yang diloloskan.
const milikHub = (t) => !['edit', 'delete', 'move', 'execute'].includes(t.kind) && !teksPerintah(t) && !t.locations?.length && !beda(t).length && !jalurIsian(t.rawInput).length && /ai[-_]?hub/i.test(t.title ?? '') && /(ambil_tugas|selesai_tugas|catat_keputusan|buat_tugas|baca_konteks)/.test(t.title);
const beda = (t) => (t.content ?? []).filter((c) => c.type === 'diff');
const teksPerintah = ({ rawInput: r }) => { const c = r?.command ?? r?.cmd; return Array.isArray(c) ? c.join(' ') : typeof c === 'string' ? c : ''; };
function diDalam(proyek, f) {
  const r = path.relative(nyata(proyek), nyata(path.resolve(proyek, f)));
  return !r.startsWith('..') && !path.isAbsolute(r) && !r.includes(':');
}
// Satu patch bisa menyentuh beberapa berkas, jadi semua tujuannya ikut dihitung.
const semuaTeks = (x) => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(semuaTeks) : []);
const tujuanPatch = (t) => semuaTeks(t.rawInput).flatMap((s) => [...s.matchAll(/^(?:\+\+\+ (?:b\/)?|--- (?:a\/)?(?!\/dev\/null)|(?:rename|copy) (?:from|to) |\*\*\* (?:Update File|Add File|Delete File|Move to): )([^\t\r\n]+)/gm)].map((m) => m[1]));
// Isian yang bernama jalur berkas, supaya tidak bergantung pada lokasi yang disebut AI-nya saja.
const jalurIsian = (x) => (x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => (typeof v === 'string' ? (/^(file|source|target|.*(path|file_?name|dir|directory|cwd|uri|url|destination))$/i.test(k) && v ? [v] : []) : jalurIsian(v))) : []);
const LUAR = /(\$(env:|\{)?|%)(HOME|USERPROFILE|HOMEPATH|HOMEDRIVE|(LOCAL)?APPDATA|TE?MP|TMPDIR|PUBLIC|ProgramData|ProgramFiles|SystemRoot|windir|OneDrive|XDG_\w+)\b|homedir|expanduser|Path\.home|process\.env|os\.environ|GetFolderPath/i;
function biasaUmum(proyek, t) {
  const berkas = [...(t.locations ?? []), ...beda(t)].map((x) => x.path).concat(tujuanPatch(t), jalurIsian(t.rawInput)).filter((f) => typeof f === 'string');
  if (t.kind !== 'execute' && teksPerintah(t)) return false;
  if (t.kind === 'edit') return berkas.length > 0 && !/dev\/null|\*\*\* Delete File|"(delete|remove)/i.test(JSON.stringify(t.rawInput ?? '')) && berkas.every((f) => diDalam(proyek, f) && !PENGATURAN.test(path.relative(nyata(proyek), nyata(path.resolve(proyek, f)))));
  if (t.kind === 'read' || t.kind === 'search') return berkas.length > 0 && berkas.every((f) => diDalam(proyek, f));
  const c = teksPerintah(t);
  if (t.kind !== 'execute' || !c || MERUSAK.test(`${c}\n${t.title ?? ''}\n${JSON.stringify(t.rawInput)}`) || SEBUT_PENGATURAN.test(c) || LUAR.test(c)) return false;
  const cwd = t.rawInput.cwd ?? t.rawInput.workdir ?? t.rawInput.directory;
  if (cwd && !diDalam(proyek, String(cwd))) return false;
  // Jalur mutlak, ~, dan .. harus tetap menunjuk ke dalam proyek.
  return (c.match(/(?<![\w/\\:.])(~|[A-Za-z]:[\\/]|\/(?!dev\/null)|\.\.(?=[\\/\s]|$))[^\s'"|;&<>]*/g) ?? []).every((f) => !f.startsWith('~') && diDalam(proyek, f));
}
const ubahanUmum = (t) => beda(t).map((d) => [...(d.oldText ? d.oldText.split('\n').map((b) => `-${b}`) : []), ...String(d.newText ?? '').split('\n').map((b) => `+${b}`)].join('\n')).join('\n\n');
// Mode milik AI-nya yang paling dekat. Mode yang mematikan permintaan izin tidak pernah dipilih.
function cariMode(buka, mode) {
  const semua = pilihan(opsi(buka, 'mode')).map((m) => m.value), cari = (...pola) => pola.map((p) => semua.find((v) => p.test(v))).find(Boolean);
  return mode === 'plan' ? cari(/#plan$/, /^plan$/i, /plan/i, /read-?only/i, /^ask$/i) : cari(/#agent$/, /^default$/i, /^(agent|code|build|normal|manual)$/i);
}

// samping: sesi baru tanpa alat, karena Copilot belum bisa mencabangkan sesi yang ada.
export function jalankanACP({ ai, proyek, teks, sesi, model, effort, mode = 'auto', gambar = [], samping = false }, kirim) {
  const isi = [...gambar.map((g) => ({ type: 'image', mimeType: g.tipe, data: fs.readFileSync(g.berkas, 'base64') })), { type: 'text', text: teks }];
  const menunggu = new Map(), diizinkan = new Set(), ringkas = /^\/compact\b/.test(teks);
  const copilot = ai.jenis === 'copilot';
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
        kirim.pesan({ jenis: 'alat', nama: NAMA_ALAT[u.kind] ?? 'Alat', teks: satuBaris(patch ?? (teksPerintah(u) || (r?.path ?? u.title))) });
      }
    },
    minta(nomor, { toolCall, options }) {
      const pilih = (...jenis) => options.find((o) => jenis.includes(o.kind))?.optionId;
      const jawab = (optionId) => s.tulis({ id: nomor, result: { outcome: optionId ? { outcome: 'selected', optionId } : { outcome: 'cancelled' } } });
      if (samping) { jawab(pilih('reject_once', 'reject_always')); return; }
      if (!copilot && milikHub(toolCall) && pilih('allow_once')) { jawab(pilih('allow_once')); return; }
      const kunci = crypto.randomUUID(), r = toolCall.rawInput ?? {}, sekali = pilih('allow_once');
      // "Izinkan sampai selesai" diingat di sini saja: pilihan "selalu" milik Copilot bisa tersimpan untuk sesi lain.
      // Yang merusak tidak pernah diingat, dan AI selain Copilot hanya diingat untuk perintah yang persis sama.
      const lengkap = teksPerintah(toolCall), perintah = toolCall.kind !== 'execute' || MERUSAK.test(lengkap) ? [] : copilot ? (pilih('allow_always') && Array.isArray(r.commands) ? r.commands.filter((c) => !MERUSAK.test(c)).length === r.commands.length ? r.commands : [] : []) : lengkap ? [lengkap] : [];
      const aman = mode === 'auto' && (copilot ? ubahanBiasa(proyek, toolCall) || perintahBiasa(toolCall) : biasaUmum(proyek, toolCall));
      if (sekali && (aman || (perintah.length && perintah.every((c) => diizinkan.has(c))))) { jawab(sekali); return; }
      curahkan();
      menunggu.set(kunci, (putusan) => {
        if (putusan === 'terus') perintah.forEach((c) => diizinkan.add(c));
        jawab(putusan === 'tolak' ? pilih('reject_once', 'reject_always') : sekali ?? pilih('allow_always'));
      });
      kirim.izin({ id: kunci, nama: NAMA_ALAT[toolCall.kind] ?? 'Alat', teks: teksPerintah(toolCall) || ((r.fileName && `${toolCall.title}: ${r.fileName}`) ?? r.path ?? r.url ?? (typeof r === 'string' ? r : toolCall.title) ?? 'Tanpa keterangan'), alasan: typeof r.description === 'string' ? r.description : '', ubahan: potong(typeof r.diff === 'string' ? r.diff : ubahanUmum(toolCall)), bisaTerus: perintah.length > 0 });
    },
  });

  (async () => {
    const { agentCapabilities: bisa = {} } = await s.mulai();
    if (gambar.length && !copilot && !bisa.promptCapabilities?.image) throw new Error(`${ai.nama} belum bisa membaca gambar.`);
    const dasar = { cwd: proyek, mcpServers: samping ? [] : mcpProyek(ai, proyek) }, lanjut = sesi && !samping && (copilot || bisa.loadSession);
    if (sesi && !samping && !lanjut) kirim.pesan({ jenis: 'info', teks: `${ai.nama} tidak bisa melanjutkan sesi lama, jadi ini dimulai dari awal.` });
    const buka = lanjut ? await s.minta('session/load', { sessionId: sesi, ...dasar }) : await s.minta('session/new', dasar);
    id = buka.sessionId ?? (lanjut ? sesi : undefined);
    if (!samping) kirim.sesi(id);
    // Sesi lama mengingat mode terakhirnya, jadi mode selalu dipasang ulang.
    const sesuai = cariMode(buka, samping && !copilot ? 'plan' : mode);
    for (const [kategori, value] of [['mode', sesuai], ['model', model], ['thought_level', effort]]) {
      const o = opsi(buka, kategori);
      if (!value || !o || o.currentValue === value) continue;
      if (o.lama) await s.minta(o.lama[0], { sessionId: id, [o.lama[1]]: value });
      else await s.minta('session/set_config_option', { sessionId: id, configId: o.id, value });
    }
    kirim.model?.(pakai ??= opsi(buka, 'model')?.currentValue);
    if (dihentikan) return true;
    aktif = true;
    const { stopReason, usage: u } = await s.minta('session/prompt', { sessionId: id, prompt: isi });
    curahkan();
    if (u) kirim.token(Math.max(0, (u.inputTokens ?? 0) - (u.cachedReadTokens ?? 0)), u.cachedReadTokens ?? 0, u.outputTokens ?? 0);
    const sebab = { refusal: `${ai.nama} menolak permintaan ini.`, max_tokens: 'Jawaban terpotong karena mencapai batas token.', max_turn_requests: 'Berhenti karena mencapai batas langkah.' }[stopReason];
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
