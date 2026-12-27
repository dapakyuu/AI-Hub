import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Hub, areaBentrok, BATAS } from './hub.js';

const sini = path.dirname(fileURLToPath(import.meta.url));
const T = (id, area = [id], butuh = []) => ({ id, judul: `Tugas ${id}`, tujuan: 'uji', kriteria: 'lolos', area, butuh });
function proyek(t, git = true) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aihub-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const g = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=Uji', '-c', 'user.email=uji@example.test', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  if (git) { g('init', '-q', '-b', 'main'); fs.writeFileSync(path.join(d, 'a.txt'), 'a'); g('add', '.'); g('commit', '-qm', 'awal'); }
  execFileSync(process.execPath, [path.join(sini, 'cli.js'), 'init', d]);
  return { d, g };
}

test('area bentrok', () => {
  assert.ok(areaBentrok('app/Http/**', 'app\\Http\\Kernel.php'));
  assert.ok(!areaBentrok('app/Http', 'app/HttpX'));
  assert.ok(!areaBentrok('tests', 'app'));
});

test('dua AI mendapat folder terpisah dan tugas terkunci', (t) => {
  const { d, g } = proyek(t);
  const x = new Hub(d), y = new Hub(d);
  x.buatTugas({ tugas: [T('A'), T('B')] }, 'claude');
  assert.match(x.ambilTugas({ id: 'a' }, 'claude'), /tugas-A/);
  assert.throws(() => y.ambilTugas({ id: 'A' }, 'codex'), /sedang dikerjakan claude/);
  assert.match(y.ambilTugas({ id: 'B' }, 'codex'), /Tugas lain berjalan: A \(claude\)/);
  fs.writeFileSync(path.join(d, '.ai/kerja/tugas-A/a.txt'), 'dari A');
  assert.equal(fs.readFileSync(path.join(d, '.ai/kerja/tugas-B/a.txt'), 'utf8'), 'a');
  assert.equal(g('status', '--porcelain'), '');
  assert.match(y.ambilTugas({ id: 'A', alih: true }, 'codex'), /tugas-A/);
});

test('keputusan AI lain muncul sebelum tugas ditutup', (t) => {
  const { d } = proyek(t);
  const x = new Hub(d), y = new Hub(d);
  x.buatTugas({ tugas: [T('A'), T('B')] }, 'claude');
  x.ambilTugas({ id: 'A' }, 'claude'); y.ambilTugas({ id: 'B' }, 'codex');
  y.catatKeputusan({ teks: 'API memakai snake_case' }, 'codex');
  assert.match(x.selesaiTugas({ id: 'A', hasil: 'ok' }, 'claude'), /BELUM[\s\S]*snake_case/);
  assert.match(x.selesaiTugas({ id: 'A', hasil: 'ok' }, 'claude'), /A selesai/);
  assert.match(y.selesaiTugas({ id: 'B', hasil: 'ok' }, 'codex'), /B selesai/);
});

test('tugas bergantung menunggu hasil digabung', (t) => {
  const { d, g } = proyek(t);
  const x = new Hub(d);
  x.buatTugas({ tugas: [T('A'), T('B', ['B'], ['A'])] }, 'claude');
  assert.throws(() => x.ambilTugas({ id: 'B' }, 'claude'), /menunggu tugas A/);
  x.ambilTugas({ id: 'A' }, 'claude');
  const w = path.join(d, '.ai/kerja/tugas-A');
  fs.writeFileSync(path.join(w, 'baru.txt'), 'x');
  x.selesaiTugas({ id: 'A', hasil: 'baru.txt dibuat' }, 'claude');
  assert.throws(() => x.ambilTugas({ id: 'B' }, 'claude'), /belum di-commit/);
  g('-C', w, 'add', '.'); g('-C', w, 'commit', '-qm', 'A');
  assert.throws(() => x.ambilTugas({ id: 'B' }, 'claude'), /digabung/);
  g('merge', '-q', x.bacaTugas()[0].branch);
  assert.match(x.ambilTugas({ id: 'B' }, 'claude'), /Hasil tugas A: baru.txt dibuat/);
  assert.ok(fs.existsSync(path.join(d, '.ai/kerja/tugas-B/baru.txt')));
});

test('rahasia dan teks kepanjangan ditolak', (t) => {
  const { d } = proyek(t, false);
  const x = new Hub(d);
  assert.throws(() => x.catatKeputusan({ teks: 'password=rahasia123' }, 'a'), /API key/);
  assert.throws(() => x.catatKeputusan({ teks: 'x'.repeat(301) }, 'a'), /terlalu panjang/);
  assert.match(x.catatKeputusan({ teks: 'login memakai token: string biasa' }, 'a'), /K1/);
});

test('konteks tidak melewati batas dan panggilan kedua hanya perubahan', (t) => {
  const { d } = proyek(t);
  const x = new Hub(d);
  const panjang = (n) => 'kata '.repeat(200).slice(0, n - 1) + '.';
  x.buatTugas({ tugas: Array.from({ length: 40 }, (_, i) => ({ judul: panjang(80), tujuan: panjang(600), kriteria: panjang(400), area: [`f${i}`] })) }, 'a');
  for (let i = 0; i < 30; i++) x.catatKeputusan({ teks: panjang(290) + i }, 'b');
  assert.equal(x.bacaKeputusan().length, 15);
  assert.equal(fs.readFileSync(path.join(d, '.ai/keputusan-arsip.md'), 'utf8').trim().split('\n').length, 15);
  const y = new Hub(d);
  assert.ok(y.bacaKonteks().length <= BATAS.konteks);
  assert.equal(y.bacaKonteks(), 'Tidak ada perubahan.');
  x.catatKeputusan({ teks: 'baru' }, 'b');
  assert.ok(y.bacaKonteks().length < 200);
  assert.ok(y.ambilTugas({ id: 'A' }, 'c').length <= BATAS.konteks);
});

test('catatan manual dan keputusan yang terarsip tidak hilang', (t) => {
  const { d } = proyek(t);
  const x = new Hub(d), y = new Hub(d);
  x.buatTugas({ tugas: [T('A')] }, 'claude');
  x.ambilTugas({ id: 'A' }, 'claude');
  y.catatKeputusan({ teks: 'pertama' }, 'codex');
  fs.appendFileSync(path.join(d, '.ai/keputusan.md'), 'Catatan manual user\n');
  for (let i = 2; i <= 25; i++) y.catatKeputusan({ teks: `ke-${i} ${'x'.repeat(250)}` }, 'codex');
  assert.match(fs.readFileSync(path.join(d, '.ai/keputusan.md'), 'utf8'), /Catatan manual user/);
  assert.equal(y.bacaKeputusan().length, 15);
  let terlihat = '', r;
  while (/BELUM/.test(r = x.selesaiTugas({ id: 'A', hasil: 'ok' }, 'claude'))) { assert.ok(r.length <= BATAS.konteks); terlihat += r; }
  assert.equal(new Set(terlihat.match(/^- K\d+/gm)).size, 25);
});

test('tugas yang saling menunggu ditolak', (t) => {
  const { d } = proyek(t, false);
  const x = new Hub(d);
  assert.throws(() => x.buatTugas({ tugas: [T('A', [], ['B']), T('B', [], ['A'])] }, 'a'), /saling menunggu/);
  assert.match(x.buatTugas({ tugas: [T('A', [], ['B']), T('B', [], ['C']), T('C')] }, 'a'), /A, B, C/);
});

test('init aman diulang dan mempertahankan isi lama', (t) => {
  const { d } = proyek(t);
  fs.writeFileSync(path.join(d, '.mcp.json'), '{"mcpServers":{"lain":{"command":"x"}}}');
  fs.writeFileSync(path.join(d, 'CLAUDE.md'), '# Aturan lama\n');
  const jalan = () => execFileSync(process.execPath, [path.join(sini, 'cli.js'), 'init', d], { encoding: 'utf8' });
  jalan();
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(d, '.mcp.json'))).mcpServers), ['lain', 'ai-hub']);
  assert.match(fs.readFileSync(path.join(d, 'CLAUDE.md'), 'utf8'), /^@AGENTS\.md\n\n# Aturan lama/);
  assert.match(jalan(), /tidak ada perubahan/);
});

test('8 proses menulis bersamaan tanpa ada yang hilang', async (t) => {
  const { d } = proyek(t, false);
  const kode = `import {Hub} from ${JSON.stringify(new URL('./hub.js', import.meta.url).href)};
    const h=new Hub(process.argv[1]);for(let i=0;i<10;i++){h.catatKeputusan({teks:process.argv[2]+'-'+i},'p');h.buatTugas({tugas:[{judul:'j',tujuan:'t',kriteria:'k',area:[]}]},'p');}`;
  await Promise.all(Array.from({ length: 8 }, (_, n) => new Promise((ok, gagal) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', kode, d, `P${n}`], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; p.stderr.on('data', (b) => { err += b; });
    p.on('exit', (c) => (c ? gagal(new Error(err)) : ok()));
  })));
  const h = new Hub(d);
  assert.equal(new Set(h.bacaTugas().map((x) => x.id)).size, 80);
  const semua = ['keputusan-arsip.md', 'keputusan.md'].map((f) => fs.readFileSync(path.join(d, '.ai', f), 'utf8')).join('\n').match(/^- K\d+/gm);
  assert.equal(new Set(semua).size, 80);
});

test('server MCP mengenali tiap AI dan definisi tool tetap kecil', async (t) => {
  const { d } = proyek(t);
  const sambung = async (nama, env = {}) => {
    const c = new Client({ name: nama, version: '1' });
    await c.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(sini, 'server.js'), d], env: { PATH: process.env.PATH, ...env } }));
    return c;
  };
  const [a, b, c] = await Promise.all([sambung('claude-code'), sambung('claude-code', { CLAUDE_CONFIG_DIR: 'C:/Users/x/.claude2' }), sambung('codex-mcp-client')]);
  try {
    const { tools } = await a.listTools();
    assert.ok(JSON.stringify(tools).length < 2500, `definisi tool ${JSON.stringify(tools).length} karakter`);
    fs.mkdirSync(path.join(d, 'vendor')); fs.writeFileSync(path.join(d, 'vendor/x.php'), 'x');
    fs.writeFileSync(path.join(d, '.ai/config.json'), '{"salin":["vendor"]}');
    await a.callTool({ name: 'buat_tugas', arguments: { tugas: [T('A'), T('B'), T('C')] } });
    await Promise.all([a, b, c].map((k, i) => k.callTool({ name: 'ambil_tugas', arguments: { id: 'ABC'[i] } })));
    assert.deepEqual(new Hub(d).bacaTugas().map((x) => x.oleh), ['claude', 'claude2', 'codex']);
    for (const id of 'ABC') assert.equal(fs.readFileSync(path.join(d, `.ai/kerja/tugas-${id}/vendor/x.php`), 'utf8'), 'x');
    assert.equal((await c.callTool({ name: 'ambil_tugas', arguments: { id: 'A' } })).isError, true);
  } finally { await Promise.all([a, b, c].map((k) => k.close())); }
});
