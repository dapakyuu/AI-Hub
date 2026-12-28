// Menjalankan CLI tiap AI dan menerjemahkan keluarannya menjadi pesan yang sama bentuknya.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { jalankanACP, kemampuanACP, pakaiACP } from './acp.js';
import { MERUSAK, bertanya, hapusPohon, lingkungan, potong, rumah, satuBaris, wajibProgram } from './umum.js';

export { hentikanTanya } from './umum.js';

export function daftarBawaan() {
  // Ketiganya selalu ditampilkan; yang belum terpasang bisa dipasang dari dashboard.
  const claude = [...new Set(['.claude', ...fs.readdirSync(rumah).filter((n) => /^\.claude\d+$/.test(n) && fs.existsSync(path.join(rumah, n, '.credentials.json'))).sort()])]
    .map((n) => ({ id: n.slice(1), nama: n.replace(/^\.claude(\d*)$/, (_, d) => `Claude ${d}`.trim()), jenis: 'claude', ...(n === '.claude' ? {} : { config: path.join(rumah, n) }) }));
  return [...claude, { id: 'codex', nama: 'Codex', jenis: 'codex' }, { id: 'copilot', nama: 'Copilot', jenis: 'copilot' }];
}

const ribuan = (n) => Number(n ?? 0).toLocaleString('id-ID');
const DASAR_CLAUDE = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config'];

// Perintah yang ditangani dashboard sendiri atau diberi penjelasan singkat, sama untuk semua AI.
const UTAMA = [
  { nama: 'compact', ket: 'Ringkas percakapan ini supaya perintah berikutnya lebih hemat token' },
  { nama: 'clear', ket: 'Mulai sesi baru. Percakapan ini pindah ke riwayat' },
  { nama: 'btw', arg: 'pertanyaan', ket: 'Tanya sampingan tanpa mengganggu atau menambah percakapan utama' },
];
const UTAMA_CLAUDE = [...UTAMA, { nama: 'context', ket: 'Lihat apa saja yang mengisi konteks percakapan' }, { nama: 'usage', ket: 'Lihat sisa kuota akun ini' }];
// Model dan effort dipilih lewat menu di dashboard; sisanya hanya berguna di terminal.
const SEMBUNYI = new Set(['model', 'effort', 'fast', 'color', 'focus', 'config', 'agents', 'mcp', 'heapdump', 'autocompact', 'auto-mode-setup', 'output-style', 'import', 'reload-skills', 'loop', 'new', 'reset']);
const gabungPerintah = (utama, lain) => [...utama.map((p) => ({ arg: '', tulis: `/${p.nama}`, ...p })), ...lain.filter((p) => !SEMBUNYI.has(p.nama) && !utama.some((u) => u.nama === p.nama))];

// Tanya-jawab JSON per baris dengan CLI, tanpa memanggil model, jadi tidak memakai token.
function tanyaCLI(ai, proyek, arg, awal, terima) {
  return new Promise((ok, gagal) => {
    const { program, awalan } = wajibProgram(ai);
    const p = spawn(program, [...awalan, ...arg], { cwd: proyek, env: lingkungan(ai), windowsHide: true });
    bertanya.add(p);
    const kirim = (o) => p.stdin.write(`${JSON.stringify(o)}\n`);
    let sisa = '';
    const akhiri = (fn, x) => { clearTimeout(batas); bertanya.delete(p); p.removeAllListeners(); p.on('error', () => {}); hapusPohon(p); fn(x); };
    const batas = setTimeout(() => akhiri(gagal, new Error(`${ai.nama} tidak menjawab`)), 20_000);
    p.stdin.on('error', () => {});
    p.on('error', (e) => akhiri(gagal, e));
    p.on('close', () => akhiri(gagal, new Error(`${ai.nama} berhenti sebelum menjawab`)));
    p.stdout.setEncoding('utf8').on('data', (d) => {
      sisa += d;
      const baris = sisa.split('\n');
      sisa = baris.pop();
      for (const b of baris) try { const j = JSON.parse(b); if (j) terima(j, kirim, (x) => akhiri(ok, x)); } catch (e) { if (!(e instanceof SyntaxError)) { akhiri(gagal, e); return; } }
    });
    kirim(awal);
  });
}

// Model, effort, dan perintah yang didukung akun ini menurut CLI-nya sendiri.
export async function kemampuan(ai, proyek) {
  if (ai.jenis === 'claude') {
    const r = await tanyaCLI(ai, proyek, DASAR_CLAUDE, { type: 'control_request', request_id: 'tanya', request: { subtype: 'initialize' } }, (j, _, ok) => { if (j.type === 'control_response') ok(j.response.response); });
    const atur = {};
    for (const f of [path.join(ai.config ?? path.join(rumah, '.claude'), 'settings.json'), path.join(proyek, '.claude', 'settings.json'), path.join(proyek, '.claude', 'settings.local.json')]) {
      try { const { model, effortLevel } = JSON.parse(fs.readFileSync(f, 'utf8')); Object.assign(atur, model && { model }, effortLevel && { effort: effortLevel }); } catch { /* tidak ada pengaturan */ }
    }
    const semua = r.models ?? [], cari = (v, bersih = String(v).replace(/\[.*\]$/, '')) => semua.find((m) => m.value === bersih || m.resolvedModel === bersih), pakai = cari(atur.model ?? 'default');
    return {
      model: semua.filter((m) => m.value !== 'default').map((m) => ({ id: m.resolvedModel ?? m.value, nama: m.displayName, effort: m.supportedEffortLevels ?? [], lama: Boolean(m.overflow) })),
      bawaan: { model: pakai?.resolvedModel ?? atur.model ?? null, effort: atur.effort ?? null },
      perintah: gabungPerintah(UTAMA_CLAUDE, (r.commands ?? []).map((c) => ({ nama: c.name, ket: satuBaris(c.description, 200), arg: satuBaris(c.argumentHint, 60), tulis: `/${c.name}` }))),
    };
  }
  if (pakaiACP(ai)) {
    const k = await kemampuanACP(ai, proyek), copilot = ai.jenis === 'copilot';
    // Di luar Copilot, /compact hanya ditawarkan kalau AI-nya memang punya.
    return { ...k, perintah: gabungPerintah([...UTAMA.filter((u) => copilot || u.nama !== 'compact' || k.perintah.some((p) => p.nama === 'compact')), ...(copilot ? [{ nama: 'context', ket: 'Lihat apa saja yang mengisi konteks percakapan' }] : [])], k.perintah) };
  }
  const isi = {};
  return tanyaCLI(ai, proyek, ['app-server'], { id: 1, method: 'initialize', params: { clientInfo: { name: 'ai-hub', version: '1.0.0' } } }, (j, kirim, ok) => {
    if (j.id === 1) {
      kirim({ method: 'initialized' });
      kirim({ id: 2, method: 'model/list', params: {} }); kirim({ id: 3, method: 'skills/list', params: { cwds: [proyek] } }); kirim({ id: 4, method: 'config/read', params: { cwd: proyek } });
    } else if ([2, 3, 4].includes(j.id)) isi[j.id] = j.result ?? {};
    if (!isi[2] || !isi[3] || !isi[4]) return;
    const c = isi[4].config ?? {}, skill = (isi[3].data ?? []).flatMap((d) => d.skills ?? []).filter((s) => s.enabled !== false);
    ok({
      model: (isi[2].data ?? []).filter((m) => !m.hidden).map((m) => ({ id: m.model, nama: m.displayName, effort: (m.supportedReasoningEfforts ?? []).map((e) => e.reasoningEffort), lama: false })),
      bawaan: { model: c.model ?? null, effort: c.model_reasoning_effort ?? null },
      perintah: gabungPerintah(UTAMA, skill.map((s) => ({ nama: s.name, ket: satuBaris(s.interface?.shortDescription ?? s.description, 200), arg: '', tulis: `$${s.name}` }))),
    });
  });
}

const ringkasAlat = (i = {}) => satuBaris(i.command ?? i.file_path ?? i.pattern ?? i.id ?? i.teks ?? i.query ?? i.description ?? '');

function terjemahClaude(j, kirim) {
  if (j.session_id && j.type === 'system' && j.subtype === 'init') { kirim.sesi(j.session_id); kirim.model?.(j.model); }
  if (j.subtype === 'compact_boundary') kirim.pesan({ jenis: 'info', teks: `Percakapan diringkas dari ${ribuan(j.compact_metadata.pre_tokens)} menjadi ${ribuan(j.compact_metadata.post_tokens)} token.` });
  if (j.subtype === 'status' && j.compact_result && j.compact_result !== 'success') kirim.pesan({ jenis: 'galat', teks: `Percakapan gagal diringkas. ${j.compact_error ?? ''}`.trim() });
  if (j.type === 'assistant' && !j.parent_tool_use_id) for (const c of j.message.content) {
    if (c.type === 'text' && c.text.trim()) kirim.pesan({ jenis: 'ai', teks: c.text });
    if (c.type === 'tool_use') kirim.pesan({ jenis: 'alat', nama: c.name.replace(/^mcp__(.+?)__/, '$1: '), teks: ringkasAlat(c.input) });
  }
  if (j.type === 'rate_limit_event' && j.rate_limit_info?.status === 'rejected') {
    const sampai = new Date(j.rate_limit_info.resetsAt * 1000).toLocaleString('id-ID', { weekday: 'long', hour: '2-digit', minute: '2-digit' });
    kirim.pesan({ jenis: 'galat', teks: `Kuota akun ini habis sampai ${sampai}. Tugasnya bisa diambil alih AI lain dari daftar tugas.` });
  }
  if (j.type === 'result') {
    if (j.is_error) kirim.pesan({ jenis: 'galat', teks: j.result || (j.errors ?? []).join('\n') || `Berhenti: ${j.subtype}` });
    const u = j.usage ?? {};
    kirim.token((u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), u.cache_read_input_tokens ?? 0, u.output_tokens ?? 0);
  }
}

function terjemahCodex(j, kirim) {
  if (j.type === 'thread.started') kirim.sesi(j.thread_id);
  if (j.type === 'item.completed') {
    const i = j.item;
    if (i.type === 'agent_message') kirim.pesan({ jenis: 'ai', teks: i.text });
    if (i.type === 'command_execution') kirim.pesan({ jenis: 'alat', nama: 'Perintah', teks: satuBaris(i.command.replace(/^"?[^"]*powershell\.exe"? -Command /i, '')) });
    if (i.type === 'file_change') kirim.pesan({ jenis: 'alat', nama: 'Ubah file', teks: satuBaris((i.changes ?? []).map((c) => c.path).join(', ')) });
    if (i.type === 'mcp_tool_call') kirim.pesan({ jenis: 'alat', nama: `${i.server}: ${i.tool}`, teks: ringkasAlat(i.arguments) });
    if (i.type === 'error') kirim.pesan({ jenis: 'info', teks: i.message });
  }
  if (j.type === 'turn.failed' || j.type === 'error') kirim.pesan({ jenis: 'galat', teks: j.error?.message ?? j.message ?? 'Codex berhenti karena galat' });
  if (j.type === 'turn.completed') kirim.token(j.usage.input_tokens - j.usage.cached_input_tokens, j.usage.cached_input_tokens, j.usage.output_tokens);
}

// Codex exec tidak mengenal /compact, jadi peringkasan lewat app-server miliknya.
function buatRingkasCodex(sesi, tulis, tutup) {
  let dulu = 0, kini = 0;
  return (j, kirim) => {
    if (j.error) { kirim.pesan({ jenis: 'galat', teks: `Percakapan gagal diringkas. ${j.error.message ?? ''}`.trim() }); tutup(); return; }
    if (j.id === 1) { tulis({ method: 'initialized' }); tulis({ id: 2, method: 'thread/resume', params: { threadId: sesi } }); }
    if (j.id === 2) tulis({ id: 3, method: 'thread/compact/start', params: { threadId: sesi } });
    if (j.method === 'thread/tokenUsage/updated') { kini = j.params.tokenUsage.last.totalTokens; dulu ||= kini; }
    if (j.method === 'turn/completed') {
      const e = j.params.turn.error;
      kirim.pesan(e ? { jenis: 'galat', teks: `Percakapan gagal diringkas. ${e.message ?? ''}`.trim() } : { jenis: 'info', teks: kini < dulu ? `Percakapan diringkas dari ${ribuan(dulu)} menjadi ${ribuan(kini)} token.` : 'Percakapan diringkas.' });
      tutup();
    }
  };
}

// Obrolan samping Codex: cabang sementara dari sesi utama, hanya baca, dan tidak disimpan.
function buatSampingCodex({ sesi, proyek, teks, model, effort }, tulis, tutup) {
  let pakai = null;
  const atur = { cwd: proyek, ephemeral: true, approvalPolicy: 'never', sandbox: 'read-only', model, ...(effort ? { config: { model_reasoning_effort: effort } } : {}) };
  return (j, kirim) => {
    if (j.error) { kirim.pesan({ jenis: 'galat', teks: j.error.message ?? 'Codex berhenti karena galat' }); tutup(); return; }
    if (j.id === 1) { tulis({ method: 'initialized' }); tulis({ id: 2, ...(sesi ? { method: 'thread/fork', params: { threadId: sesi, excludeTurns: true, ...atur } } : { method: 'thread/start', params: atur }) }); }
    if (j.id === 2) tulis({ id: 3, method: 'turn/start', params: { threadId: j.result.thread.id, input: [{ type: 'text', text: teks, text_elements: [] }] } });
    if (j.method === 'item/completed' && j.params.item.type === 'agentMessage') kirim.pesan({ jenis: 'ai', teks: j.params.item.text });
    if (j.method === 'thread/tokenUsage/updated') pakai = j.params.tokenUsage.last;
    if (j.method === 'turn/completed') {
      if (j.params.turn.error) kirim.pesan({ jenis: 'galat', teks: j.params.turn.error.message ?? 'Codex berhenti karena galat' });
      if (pakai) kirim.token(pakai.inputTokens - pakai.cachedInputTokens, pakai.cachedInputTokens, pakai.outputTokens);
      tutup();
    }
  };
}

// Obrolan samping (/btw): menjawab dari konteks sesi utama tanpa menyentuhnya. Definisi alat Claude tidak dikurangi
// supaya cache sesi utama tetap terpakai; pemakaiannya yang ditolak lewat hook.
const TANPA_ALAT = JSON.stringify({ disableAllHooks: false, hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'echo "Obrolan samping tidak memakai alat. Jawab langsung." >&2; exit 2' }] }] } });
export function tanyaSamping({ teks, riwayat = [], latar = '', ...o }, kirim) {
  const soal = ['[Pertanyaan sampingan. Jawab singkat dan langsung dari konteks yang ada. Jangan memakai alat, jangan mengubah apa pun, dan jangan melanjutkan pekerjaan utama.]',
    pakaiACP(o.ai) && latar ? `Percakapan utama sejauh ini:\n${latar}` : '',
    riwayat.length ? `Tanya jawab sampingan sebelumnya:\n${riwayat.join('\n')}` : '', `Pertanyaan: ${teks}`].filter(Boolean).join('\n\n');
  return jalankan({ ...o, teks: soal, samping: true }, { sesi() {}, izin() {}, izinBatal() {}, ...kirim });
}

// Codex exec tidak bisa meminta izin, jadi mode manual lewat app-server miliknya.
function buatManualCodex({ sesi, proyek, teks, model, effort, gambar }, tulis, tutup, menunggu) {
  const atur = { cwd: proyek, approvalPolicy: 'untrusted', approvalsReviewer: 'user', sandbox: 'workspace-write', model, ...(effort ? { config: { model_reasoning_effort: effort } } : {}) };
  const ubahan = new Map();
  let pakai = null;
  const perintah = (c) => String(c ?? '').replace(/^"?[^"]*powershell\.exe"? -Command /i, '').replace(/^'([\s\S]*)'$/, '$1');
  const minta = (j, isi, jawab, kirim) => { const id = crypto.randomUUID(); menunggu.set(id, (putusan) => tulis({ id: j.id, result: jawab(putusan) })); kirim.izin({ id, alasan: j.params.reason ?? '', bisaTerus: false, ...isi }); };
  return (j, kirim) => {
    const p = j.params ?? {}, i = p.item ?? {};
    if (j.error) { kirim.pesan({ jenis: 'galat', teks: j.error.message ?? 'Codex berhenti karena galat' }); tutup(); return; }
    if (j.method && j.id !== undefined) {
      const putus = (putusan) => ({ decision: putusan === 'tolak' ? 'decline' : 'accept' });
      if (j.method === 'item/commandExecution/requestApproval') {
        const aksi = p.commandActions ?? [];
        if (aksi.length && aksi.every((a) => ['read', 'listFiles', 'search'].includes(a.type))) tulis({ id: j.id, result: { decision: 'accept' } });
        else minta(j, { nama: 'Perintah', teks: perintah(p.command) }, putus, kirim);
      } else if (j.method === 'item/fileChange/requestApproval') {
        const u = ubahan.get(p.itemId) ?? [];
        minta(j, { nama: 'Ubah file', teks: u.map((c) => c.path).join('\n') || (p.grantRoot ?? 'Berkas'), ubahan: potong(u.map((c) => c.diff ?? '').join('\n')) }, putus, kirim);
      } else if (j.method === 'mcpServer/elicitation/request') {
        if (p.serverName === 'ai-hub') tulis({ id: j.id, result: { action: 'accept', content: {}, _meta: null } });
        else minta(j, { nama: p.serverName, teks: p.message ?? '' }, (x) => (x === 'tolak' ? { action: 'decline', content: null, _meta: null } : { action: 'accept', content: {}, _meta: null }), kirim);
      } else tulis({ id: j.id, error: { code: -32601, message: 'Tidak didukung' } });
      return;
    }
    if (j.id === 1) { tulis({ method: 'initialized' }); tulis({ id: 2, ...(sesi ? { method: 'thread/resume', params: { threadId: sesi, excludeTurns: true, ...atur } } : { method: 'thread/start', params: atur }) }); }
    if (j.id === 2) {
      kirim.sesi(j.result.thread.id);
      tulis({ id: 3, method: 'turn/start', params: { threadId: j.result.thread.id, input: [...gambar.map((g) => ({ type: 'localImage', path: g.berkas })), { type: 'text', text: teks, text_elements: [] }] } });
    }
    if (j.method === 'item/started' && i.type === 'fileChange') ubahan.set(i.id, i.changes ?? []);
    if (j.method === 'item/completed') {
      if (i.type === 'agentMessage' && i.text) kirim.pesan({ jenis: 'ai', teks: i.text });
      if (i.type === 'commandExecution') kirim.pesan({ jenis: 'alat', nama: 'Perintah', teks: satuBaris(perintah(i.command)) });
      if (i.type === 'fileChange') kirim.pesan({ jenis: 'alat', nama: 'Ubah file', teks: satuBaris((i.changes ?? []).map((c) => c.path).join(', ')) });
      if (i.type === 'mcpToolCall') kirim.pesan({ jenis: 'alat', nama: `${i.server}: ${i.tool}`, teks: ringkasAlat(i.arguments ?? {}) });
    }
    if (j.method === 'thread/tokenUsage/updated') {
      const t = p.tokenUsage.last;
      pakai = { masuk: (pakai?.masuk ?? 0) + t.inputTokens - t.cachedInputTokens, cache: (pakai?.cache ?? 0) + t.cachedInputTokens, keluar: (pakai?.keluar ?? 0) + t.outputTokens };
    }
    if (j.method === 'turn/completed') {
      if (p.turn.error) kirim.pesan({ jenis: 'galat', teks: p.turn.error.message ?? 'Codex berhenti karena galat' });
      if (pakai) kirim.token(pakai.masuk, pakai.cache, pakai.keluar);
      tutup();
    }
  };
}

// Mode auto bisa meloloskan perintah hapus di dalam proyek, jadi yang merusak selalu ditanyakan ke user.
const TANYA = JSON.stringify({ permissions: { ask: ['rm:*', 'rmdir:*', 'del:*', 'Remove-Item:*', 'git push:*', 'git clean:*', 'git reset --hard:*', 'git restore:*', 'git checkout -- *', 'git checkout .', 'git stash drop:*', 'git stash clear:*', 'git branch -D:*', '*migrate:fresh*', '*migrate:refresh*', '*migrate:reset*', '*db:wipe*'].flatMap((p) => [`Bash(${p})`, `PowerShell(${p})`]) } });

export const RENCANA = '[Mode plan: susun rencananya dulu. Jangan mengubah berkas apa pun. Hanya kalau user menyebut tugas hub tertentu, ambil tugas itu untuk membaca rinciannya. Berhenti setelah rencananya siap dan tunggu persetujuan user.]';
// Perubahan yang diminta Claude, sebagai baris +/-.
function ubahanClaude({ content, old_string: lama, new_string: baru, edits }) {
  const baris = (tanda, s) => String(s ?? '').split('\n').map((b) => tanda + b);
  if (content !== undefined) return potong(baris('+', content).join('\n'));
  const semua = edits ?? (lama === undefined && baru === undefined ? [] : [{ old_string: lama, new_string: baru }]);
  return potong(semua.map((e) => [...(e.old_string ? baris('-', e.old_string) : []), ...(e.new_string ? baris('+', e.new_string) : [])].join('\n')).join('\n\n'));
}

// kirim: { pesan, sesi, token, izin, selesai }
// gambar: [{ berkas, tipe }]. selesai(lancar): lancar = false bila galat atau dihentikan.
// mode: auto (jalan sendiri, hanya yang merusak ditanyakan), plan (rencana dulu), manual (setiap perubahan ditanyakan).
export function jalankan({ ai, proyek, teks, sesi, model, effort, mode = 'auto', gambar = [], samping = false }, kirim) {
  if (mode === 'plan' && !samping && ai.jenis !== 'claude' && !/^\/\w/.test(teks)) teks = `${RENCANA}\n\n${teks}`;
  if (pakaiACP(ai)) return jalankanACP({ ai, proyek, teks, sesi, model, effort, mode, gambar, samping }, kirim);
  const { program, awalan } = wajibProgram(ai);
  const claude = ai.jenis === 'claude';
  // Dibaca sebelum proses dinyalakan, supaya berkas yang hilang tidak meninggalkan proses menggantung.
  const isi = claude && gambar.length ? [...gambar.map((g) => ({ type: 'image', source: { type: 'base64', media_type: g.tipe, data: fs.readFileSync(g.berkas, 'base64') } })), { type: 'text', text: teks }] : teks;
  const mcp = path.join(proyek, '.mcp.json'), ringkas = !claude && /^\/compact\b/.test(teks), manual = !claude && !ringkas && !samping && mode === 'manual';
  const arg = claude
    ? [...DASAR_CLAUDE, '--permission-mode', samping ? 'default' : mode, '--permission-prompt-tool', 'stdio', '--settings', samping ? TANPA_ALAT : TANYA,
      ...(samping ? ['--no-session-persistence', ...(sesi ? ['--fork-session'] : [])] : []),
      // Hanya MCP milik proyek: konektor akun menambah token di setiap sesi.
      ...(fs.existsSync(mcp) ? ['--mcp-config', mcp] : []), ...(samping ? [] : ['--allowedTools', 'mcp__ai-hub']), '--disallowedTools', 'AskUserQuestion',
      ...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : []), ...(sesi ? ['--resume', sesi] : [])]
    : ringkas || samping || manual ? ['app-server'] : ['exec', '--json', '--sandbox', mode === 'plan' ? 'read-only' : 'workspace-write', ...(model ? ['-m', model] : []), ...(effort ? ['-c', `model_reasoning_effort="${effort}"`] : []), ...(sesi ? ['resume'] : []), ...gambar.map((g) => `--image=${g.berkas}`), ...(sesi ? [sesi] : []), '-'];
  // Codex mengabaikan .codex/config.toml di proyek yang belum dipercaya akunnya, jadi hub diserahkan lengkap.
  if (ai.jenis === 'codex' && !samping) {
    let hub;
    try { hub = JSON.parse(fs.readFileSync(path.join(proyek, '.mcp.json'), 'utf8')).mcpServers['ai-hub']; } catch { /* hub belum dipasang di folder ini */ }
    if (typeof hub?.command === 'string') arg.splice(1, 0, ...[['command', JSON.stringify(hub.command)], ['args', JSON.stringify(hub.args ?? [])], ['env', `{AI_HUB_NAMA=${JSON.stringify(ai.id)}}`], ['tool_timeout_sec', '600']].flatMap(([k, v]) => ['-c', `mcp_servers.ai-hub.${k}=${v}`]));
  }
  const p = spawn(program, [...awalan, ...arg], { cwd: proyek, env: lingkungan(ai), windowsHide: true });
  const balas = (id, response) => p.stdin.write(`${JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: id, response } })}\n`);
  const menunggu = new Map();
  let sisa = '', galat = '', beres = false, dihentikan = false, adaGalat = false, tutup = false;
  const lapor = { ...kirim, pesan: (x) => { if (x.jenis === 'galat') adaGalat = true; kirim.pesan(x); } };

  p.stdin.on('error', () => {});
  if (claude) p.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: isi } })}\n`); else if (!ringkas && !samping && !manual) p.stdin.end(teks);
  const tulis = (o) => p.stdin.write(`${JSON.stringify(o)}\n`);
  const rampung = () => { beres = true; hapusPohon(p); };
  const terjemah = claude ? terjemahClaude : samping ? buatSampingCodex({ sesi, proyek, teks, model, effort }, tulis, rampung) : manual ? buatManualCodex({ sesi, proyek, teks, model, effort, gambar }, tulis, rampung, menunggu) : ringkas ? buatRingkasCodex(sesi, tulis, rampung) : terjemahCodex;
  if (!claude && (ringkas || samping || manual)) tulis({ id: 1, method: 'initialize', params: { clientInfo: { name: 'ai-hub', version: '1.0.0' } } });
  if (!claude && (ringkas || samping)) {
    const batas = setTimeout(() => { kirim.pesan({ jenis: 'galat', teks: 'Codex tidak menjawab selama 5 menit, jadi dihentikan.' }); hapusPohon(p); }, 5 * 60e3);
    p.on('close', () => clearTimeout(batas));
  }
  p.stdout.setEncoding('utf8').on('data', (d) => {
    sisa += d;
    const baris = sisa.split('\n');
    sisa = baris.pop();
    // Baris yang bukan JSON atau bentuknya tidak dikenal dilewati, supaya tidak menjatuhkan dashboard.
    for (const b of baris) { let j; try {
      j = JSON.parse(b);
      if (samping && j.type === 'control_request' && j.request?.subtype === 'can_use_tool') balas(j.request_id, { behavior: 'deny', message: 'Obrolan samping tidak memakai alat.' });
      else if (j.type === 'control_request' && j.request?.subtype === 'can_use_tool') {
        const r = j.request, { file_path, command } = r.input, rencana = r.tool_name === 'ExitPlanMode';
        menunggu.set(j.request_id, (putusan) => balas(j.request_id, putusan === 'tolak'
          ? { behavior: 'deny', message: rencana ? 'User belum menyetujui rencana ini. Berhenti dan tunggu arahan user.' : 'User menolak lewat dashboard. Jangan ulangi; cari cara lain atau tanya user.' }
          : { behavior: 'allow', updatedInput: r.input, ...(rencana ? { updatedPermissions: [{ type: 'setMode', mode: 'auto', destination: 'session' }] } : putusan === 'terus' ? { updatedPermissions: (r.permission_suggestions ?? []).map((s) => ({ ...s, destination: 'session' })) } : {}) }));
        if (rencana) lapor.izin({ id: j.request_id, nama: 'Rencana', teks: r.input.plan ?? '', alasan: '', bisaTerus: false, rencana: true });
        else lapor.izin({ id: j.request_id, nama: r.tool_name, teks: command ?? file_path ?? JSON.stringify(r.input, null, 2), alasan: r.input.description ?? '', ubahan: ubahanClaude(file_path ? r.input : {}), bisaTerus: Boolean(r.permission_suggestions?.length) && !MERUSAK.test(command ?? '') });
      } else if (j.type === 'control_cancel_request') {
        if (menunggu.delete(j.request_id)) lapor.izinBatal(j.request_id);
      } else terjemah(j, lapor);
      if (claude && j.type === 'result') p.stdin.end();
    } catch (e) {
      if (!(e instanceof SyntaxError || e instanceof TypeError)) throw e;
      // Permintaan izin yang tidak bisa dibaca ditolak, supaya pekerjaannya tidak menggantung.
      if (j?.type === 'control_request' && j.request?.subtype === 'can_use_tool') { menunggu.delete(j.request_id); balas(j.request_id, { behavior: 'deny', message: 'Permintaan izin ini tidak bisa ditampilkan di dashboard.' }); }
    } }
  });
  p.stderr.setEncoding('utf8').on('data', (d) => { galat = (galat + d).slice(-1500); });
  const akhiri = (kode, e) => {
    if (tutup) return;
    tutup = true;
    if (beres) kode = 0;
    if (dihentikan) kirim.pesan({ jenis: 'info', teks: 'Dihentikan.' });
    else if ((kode || e) && !adaGalat) kirim.pesan({ jenis: 'galat', teks: e?.message ?? (galat.trim() || `Berhenti dengan kode ${kode}`) });
    kirim.selesai(!(dihentikan || adaGalat || kode || e));
  };
  p.on('error', (e) => akhiri(null, e));
  p.on('close', (kode) => akhiri(kode));

  return {
    izin(id, putusan) {
      const jawab = menunggu.get(id);
      menunggu.delete(id);
      jawab?.(putusan);
      return Boolean(jawab);
    },
    henti() {
      dihentikan = true;
      hapusPohon(p);
    },
  };
}
