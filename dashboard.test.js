import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hentikanTanya, kemampuan } from './ai.js';
import { buatDashboard } from './dashboard.js';
import { Hub } from './hub.js';

const sini = path.dirname(fileURLToPath(import.meta.url));
const palsu = { program: process.execPath, awalan: [path.join(sini, 'uji', 'ai-palsu.mjs')] };

async function siapkan(t) {
  const dasar = fs.mkdtempSync(path.join(os.tmpdir(), 'aidash-')), p = path.join(dasar, 'Proyek');
  fs.mkdirSync(p);
  const git = (...a) => execFileSync('git', ['-C', p, '-c', 'user.name=Uji', '-c', 'user.email=uji@example.test', ...a], { stdio: ['ignore', 'pipe', 'ignore'] });
  git('init', '-q', '-b', 'main'); fs.writeFileSync(path.join(p, 'a.txt'), 'a\n'); git('add', '.'); git('commit', '-qm', 'awal');
  execFileSync(process.execPath, [path.join(sini, 'cli.js'), 'init', p]);
  const d = buatDashboard({ dasar, data: path.join(dasar, 'data'), port: 0, ai: [{ id: 'claude', nama: 'Claude', jenis: 'claude', ...palsu }, { id: 'codex', nama: 'Codex', jenis: 'codex', ...palsu }, { id: 'copilot', nama: 'Copilot', jenis: 'copilot', ...palsu }] });
  const port = await d.mulai();
  t.after(async () => { await d.tutup(); fs.rmSync(dasar, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const kirim = async (nama, isi, kepala = { 'X-AI-Hub': d.token }) => {
    const r = await fetch(`http://127.0.0.1:${port}/api/${nama}`, { method: 'POST', headers: kepala, body: JSON.stringify({ proyek: 'Proyek', ...isi }) });
    return { kode: r.status, ...(await r.json()) };
  };
  const ruang = async (ai) => {
    const c = new AbortController(), r = await fetch(`http://127.0.0.1:${port}/api/arus?proyek=Proyek`, { signal: c.signal });
    let teks = '';
    for await (const b of r.body.pipeThrough(new TextDecoderStream())) { teks += b; if (teks.includes('\n\n')) break; }
    c.abort();
    return JSON.parse(teks.match(/data: (.*)/)[1]).ruang[ai];
  };
  const tunggu = async (ai, cek) => {
    for (let i = 0; i < 100; i++) { const r = await ruang(ai); if (cek(r)) return r; await new Promise((ok) => setTimeout(ok, 50)); }
    throw new Error(`tidak tercapai: ${JSON.stringify(await ruang(ai))}`);
  };
  return { p, port, kirim, tunggu, ruang };
}
const diam = (r) => !r.jalan && r.pesan.length > 1;
const jawaban = (r) => r.pesan.filter((x) => x.jenis === 'ai').map((x) => x.teks);

test('perintah, lanjutan sesi, dan sesi baru di kedua jenis AI', async (t) => {
  const { kirim, tunggu, ruang } = await siapkan(t);
  for (const ai of ['claude', 'codex']) {
    assert.equal((await kirim('perintah', { ai, teks: 'halo' })).kode, 200);
    assert.deepEqual(jawaban(await tunggu(ai, diam)), ['baru: halo']);
    await kirim('perintah', { ai, teks: 'dua' });
    assert.deepEqual(jawaban(await tunggu(ai, (r) => diam(r) && jawaban(r).length === 2)), ['baru: halo', 'lanjut: dua']);
    await kirim('baru', { ai });
    assert.equal((await ruang(ai)).pesan.length, 0);
    await kirim('perintah', { ai, teks: 'tiga' });
    assert.deepEqual(jawaban(await tunggu(ai, diam)), ['baru: tiga']);
  }
});

test('izin dijawab, AI yang sibuk menolak perintah kedua, dan bisa dihentikan', async (t) => {
  const { kirim, tunggu } = await siapkan(t);
  await kirim('perintah', { ai: 'claude', teks: 'izin' });
  await tunggu('claude', (r) => r.pesan.some((x) => x.status === 'menunggu'));
  assert.equal((await kirim('perintah', { ai: 'claude', teks: 'lagi' })).kode, 409);
  assert.equal((await kirim('izin', { ai: 'claude', id: 'r1', putusan: 'tolak' })).kode, 200);
  const r = await tunggu('claude', diam);
  assert.deepEqual(jawaban(r), ['deny']);
  assert.equal(r.pesan.find((x) => x.izin).status, 'ditolak');
  assert.equal((await kirim('izin', { ai: 'claude', id: 'r1', putusan: 'sekali' })).kode, 409);
  await kirim('perintah', { ai: 'claude', teks: 'gantung' });
  await tunggu('claude', (x) => x.jalan);
  await kirim('henti', { ai: 'claude' });
  assert.equal((await tunggu('claude', diam)).pesan.at(-1).teks, 'Dihentikan.');
  await kirim('perintah', { ai: 'claude', teks: 'gagal' });
  assert.match((await tunggu('claude', diam)).pesan.at(-1).teks, /rusak/);
  await kirim('perintah', { ai: 'claude', teks: 'aneh' });
  assert.equal(jawaban(await tunggu('claude', diam)).at(-1), 'selamat');
});

test('tugas: sesi baru, lanjutkan, ambil alih, dan yang terhalang tidak memanggil AI', async (t) => {
  const { p, kirim, tunggu, ruang } = await siapkan(t);
  const h = new Hub(p), T = (id, butuh = []) => ({ id, judul: id, tujuan: 'x', kriteria: 'x', area: [], butuh });
  h.buatTugas({ tugas: [T('A'), T('B', ['A'])] }, 'claude');
  assert.match((await kirim('perintah', { ai: 'codex', tugas: 'B' })).galat, /menunggu tugas A/);
  assert.equal((await ruang('codex')).pesan.length, 0);
  const serentak = await Promise.all(['claude', 'codex'].map((ai) => kirim('perintah', { ai, tugas: 'A' })));
  assert.deepEqual(serentak.map((r) => r.kode).sort(), [200, 409]);
  const menang = serentak[0].kode === 200 ? 'claude' : 'codex';
  assert.deepEqual(jawaban(await tunggu(menang, diam)), ['baru: kerjakan tugas A']);
  if (menang === 'codex') { await kirim('baru', { ai: 'codex' }); await kirim('perintah', { ai: 'claude', tugas: 'A' }); await tunggu('claude', diam); }
  h.ambilTugas({ id: 'A' }, 'claude');
  await kirim('perintah', { ai: 'claude', tugas: 'A' });
  assert.equal(jawaban(await tunggu('claude', (r) => diam(r) && jawaban(r).length === 2))[1], 'lanjut: lanjutkan tugas A');
  await kirim('perintah', { ai: 'codex', tugas: 'A' });
  assert.deepEqual(jawaban(await tunggu('codex', diam)), ['baru: ambil alih tugas A']);
});

test('hasil tugas menampilkan perubahan dan berkas baru', async (t) => {
  const { p, port } = await siapkan(t);
  const h = new Hub(p);
  h.buatTugas({ tugas: [{ id: 'A', judul: 'A', tujuan: 'x', kriteria: 'x', area: [] }] }, 'claude');
  h.ambilTugas({ id: 'A' }, 'claude');
  fs.writeFileSync(path.join(p, '.ai/kerja/tugas-A/a.txt'), 'b\n'); fs.writeFileSync(path.join(p, '.ai/kerja/tugas-A/baru.txt'), 'isi\n');
  h.selesaiTugas({ id: 'A', hasil: 'ok' }, 'claude');
  const r = await (await fetch(`http://127.0.0.1:${port}/api/hasil?proyek=Proyek&id=A&kode=1`)).json();
  assert.match(r.diff, /-a\r?\n\+b/); assert.match(r.diff, /b\/baru\.txt[\s\S]*\+isi/); assert.equal(r.digabung, false);
});

test('permintaan dari luar ditolak', async (t) => {
  const { port, kirim, ruang } = await siapkan(t);
  assert.equal((await kirim('perintah', { ai: 'claude', teks: 'x' }, {})).kode, 403);
  assert.equal((await kirim('perintah', { ai: 'claude', teks: 'x', proyek: '..' })).kode, 404);
  const kode = (headers, jalur = '/api/awal') => new Promise((ok) => { http.get({ port, host: '127.0.0.1', path: jalur, headers }, (r) => { r.resume(); ok(r.statusCode); }); });
  assert.equal(await kode({ Host: 'jahat.test' }), 403);
  assert.equal(await kode({ 'Sec-Fetch-Site': 'cross-site' }), 403);
  assert.equal(await kode({}, '/../hub.js'), 404);
  assert.equal(await kode({}), 200);
  assert.equal((await ruang('claude')).pesan.length, 0);
});

test('antrean berjalan berurutan, berhenti saat dihentikan, dan tidak menggandakan tugas', async (t) => {
  const { p, kirim, tunggu, ruang } = await siapkan(t);
  new Hub(p).buatTugas({ tugas: [{ judul: 'A', tujuan: 'x', kriteria: 'x' }] }, 'user');
  await kirim('perintah', { ai: 'claude', teks: 'izin' });
  const r1 = await tunggu('claude', (r) => r.pesan.some((x) => x.status === 'menunggu'));
  assert.equal(r1.antre.length, 0);
  assert.equal((await kirim('perintah', { ai: 'claude', teks: 'dua', antre: true })).antre, true);
  assert.equal((await kirim('perintah', { ai: 'claude', tugas: 'A', antre: true })).antre, true);
  assert.match((await kirim('perintah', { ai: 'codex', tugas: 'A' })).galat, /antrean Claude/);
  assert.match((await kirim('hapusTugas', { id: 'A' })).galat, /dipegang Claude/);
  await kirim('izin', { ai: 'claude', id: 'r1', putusan: 'sekali' });
  assert.deepEqual(jawaban(await tunggu('claude', (r) => diam(r) && !r.antre.length)), ['baru: kerjakan tugas A']);
  await kirim('perintah', { ai: 'claude', teks: 'gantung' });
  await kirim('perintah', { ai: 'claude', teks: 'nanti', antre: true });
  await kirim('henti', { ai: 'claude' });
  assert.deepEqual((await tunggu('claude', diam)).antre.map((x) => x.teks), ['nanti']);
  await kirim('lanjutAntre', { ai: 'claude' });
  await tunggu('claude', (r) => diam(r) && jawaban(r).at(-1) === 'lanjut: nanti');
  assert.equal((await ruang('claude')).antre.length, 0);
});

test('riwayat menyimpan percakapan lama dan bisa dilanjutkan', async (t) => {
  const { port, kirim, tunggu, ruang } = await siapkan(t);
  const riwayat = async () => (await fetch(`http://127.0.0.1:${port}/api/riwayat?proyek=Proyek&ai=claude`)).json();
  await kirim('perintah', { ai: 'claude', teks: 'satu' }); await tunggu('claude', diam);
  await kirim('baru', { ai: 'claude' });
  const [lama] = await riwayat();
  assert.equal(lama.judul, 'satu');
  await kirim('perintah', { ai: 'claude', teks: 'dua' }); await tunggu('claude', diam);
  assert.equal((await kirim('bukaRiwayat', { ai: 'claude', id: lama.id })).kode, 200);
  assert.deepEqual(jawaban(await ruang('claude')), ['baru: satu']);
  assert.deepEqual((await riwayat()).map((r) => r.judul), ['dua']);
  await kirim('perintah', { ai: 'claude', teks: 'tiga' });
  assert.equal(jawaban(await tunggu('claude', (r) => diam(r) && jawaban(r).length === 2))[1], 'lanjut: tiga');
  assert.equal((await kirim('bukaRiwayat', { ai: 'claude', id: '../claude' })).kode, 404);
  const pakai = Object.values(await (await fetch(`http://127.0.0.1:${port}/api/pemakaian`)).json())[0].claude;
  assert.deepEqual(pakai, { perintah: 3, baru: 9, cache: 9, keluar: 12 });
});

test('gambar sampai ke kedua AI, dan berkas selain gambar ditolak', async (t) => {
  const { port, kirim, tunggu } = await siapkan(t);
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  for (const ai of ['claude', 'codex']) {
    assert.equal((await kirim('perintah', { ai, teks: 'lihat', gambar: [{ tipe: 'image/png', data: png }] })).kode, 200);
    const r = await tunggu(ai, diam);
    assert.deepEqual(jawaban(r), ['baru: lihat +1 gambar']);
    const g = await fetch(`http://127.0.0.1:${port}/api/gambar?nama=${r.pesan[0].gambar[0]}`);
    assert.equal(g.headers.get('content-type'), 'image/png');
  }
  assert.equal((await kirim('perintah', { ai: 'claude', teks: 'x', gambar: [{ tipe: 'image/png', data: 'PHN2Zz4=' }] })).kode, 400);
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/gambar?nama=..%2Fpemakaian.json`)).status, 404);
});

test('tugas dan keputusan dibuat, diubah, dan dihapus dari dashboard', async (t) => {
  const { p, kirim } = await siapkan(t);
  const isi = { judul: 'Satu', tujuan: 'x', kriteria: 'x' };
  assert.equal((await kirim('buatTugas', isi)).kode, 200);
  await kirim('buatTugas', { ...isi, judul: 'Dua', butuh: ['A'] });
  assert.match((await kirim('buatTugas', { ...isi, judul: '' })).galat, /Judul wajib diisi/);
  assert.match((await kirim('ubahTugas', { ...isi, id: 'A', butuh: ['B'] })).galat, /saling menunggu/);
  assert.match((await kirim('buatTugas', { ...isi, judul: {} })).galat, /Judul wajib diisi/);
  assert.equal((await kirim('ubahTugas', { ...isi, id: 'A', area: null })).kode, 400);
  assert.equal((await kirim('perintah', { ai: 'claude', teks: 'x', gambar: [null] })).kode, 400);
  assert.match((await kirim('hapusTugas', { id: 'A' })).galat, /ditunggu tugas B/);
  assert.equal((await kirim('ubahTugas', { ...isi, id: 'B', judul: 'Dua baru' })).kode, 200);
  assert.equal((await kirim('hapusTugas', { id: 'A' })).kode, 200);
  const h = new Hub(p);
  assert.deepEqual(h.bacaTugas().map((x) => [x.id, x.judul, x.butuh.length]), [['B', 'Dua baru', 0]]);
  h.ambilTugas({ id: 'B' }, 'claude');
  assert.match((await kirim('hapusTugas', { id: 'B' })).galat, /sudah dikerjakan/);
  await kirim('keputusan', { teks: 'Pakai UTC' });
  assert.match(h.bacaKeputusan()[0].baris, /user\): Pakai UTC/);
});

const siapGit = (p) => {
  const git = (...a) => execFileSync('git', ['-C', p, ...a], { encoding: 'utf8' }).trim();
  git('config', 'user.name', 'Uji'); git('config', 'user.email', 'uji@example.test');
  return git;
};
const papan = async (port) => {
  const c = new AbortController(), r = await fetch(`http://127.0.0.1:${port}/api/arus?proyek=Proyek`, { signal: c.signal });
  let teks = '';
  for await (const b of r.body.pipeThrough(new TextDecoderStream())) { teks += b; if (teks.includes('\n\n')) break; }
  c.abort();
  return Object.fromEntries(JSON.parse(teks.match(/data: (.*)/)[1]).papan.tugas.map((t) => [t.id, t]));
};
const sampai = async (port, cek) => { for (let i = 0; i < 100; i++) { const t = await papan(port); if (cek(t)) return t; await new Promise((ok) => setTimeout(ok, 400)); } throw new Error(`tidak tercapai: ${JSON.stringify(await papan(port))}`); };

test('gabung: otomatis, bentrok menunggu persetujuan lalu dibereskan AI, rahasia dicegah, folder dibersihkan', async (t) => {
  const { p, port, kirim } = await siapkan(t), h = new Hub(p), git = siapGit(p);
  h.buatTugas({ tugas: ['A', 'B', 'C'].map((id) => ({ id, judul: `Judul ${id}`, tujuan: 'x', kriteria: 'x' })) }, 'user');
  for (const id of ['A', 'B', 'C']) {
    h.ambilTugas({ id }, 'claude');
    fs.writeFileSync(path.join(p, `.ai/kerja/tugas-${id}`, id === 'C' ? '.env' : 'a.txt'), `${id}\n`);
  }
  assert.match((await kirim('gabung', { id: 'A' })).galat, /belum selesai/);
  assert.match((await kirim('bersihkan', { id: 'A' })).galat, /belum selesai/);
  // Perubahan user di folder utama yang belum di-commit harus selamat.
  fs.writeFileSync(path.join(p, 'b.txt'), 'lama\n'); git('add', 'b.txt'); git('commit', '-qm', 'b'); fs.writeFileSync(path.join(p, 'b.txt'), 'sedang diedit\n');
  fs.writeFileSync(path.join(p, '.ai/config.json'), '{"salin":[".env"]}');
  for (const id of ['A', 'B', 'C']) h.selesaiTugas({ id, hasil: 'ok' }, 'claude');

  const t1 = await sampai(port, (x) => x.A.digabung && x.B.tertahan && x.C.tertahan);
  assert.deepEqual(t1.B.tertahan.bentrok, ['a.txt']);
  assert.match(t1.C.tertahan.sebab, /\.env belum diabaikan/); assert.deepEqual(t1.C.tertahan.bentrok, []);
  assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf8').trim(), 'A');
  assert.equal(git('log', '--no-merges', '-1', '--format=%s|%an|%b'), 'Judul A|Uji|');
  assert.equal(git('status', '--porcelain', '--untracked-files=no'), 'M b.txt');
  assert.equal(fs.readFileSync(path.join(p, 'b.txt'), 'utf8'), 'sedang diedit\n');

  // Perubahan tetap bisa dilihat setelah digabung, dan isinya hanya dikirim kalau diminta.
  const baca = async (id, q = '') => (await fetch(`http://127.0.0.1:${port}/api/hasil?proyek=Proyek&id=${id}${q}`)).json();
  assert.deepEqual([(await baca('A')).diff, (await baca('A')).berkas], ['', 1]);
  assert.match((await baca('A', '&kode=1')).diff, /-a\n\+A/);
  assert.doesNotMatch((await baca('A', '&kode=1')).diff, /b\.txt/);

  // AI yang berhenti tanpa menghapus tanda bentrok tidak boleh meloloskan hasilnya.
  assert.equal((await kirim('bereskan', { id: 'B', ai: 'claude' })).kode, 200);
  const t2 = await sampai(port, (x) => /belum selesai dibereskan/.test(x.B.tertahan?.sebab));
  assert.deepEqual(t2.B.tertahan.bentrok, ['a.txt']);
  assert.match((await kirim('gabung', { id: 'B' })).galat, /belum selesai dibereskan/);
  assert.match(fs.readFileSync(path.join(p, '.ai/kerja/tugas-B/a.txt'), 'utf8'), /<{7} [\s\S]*\|{7} .*\r?\na\r?\n={7}/);
  assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf8').trim(), 'A');
  fs.writeFileSync(path.join(p, '.ai/kerja/tugas-B/a.txt'), 'A dan B\n');
  assert.equal((await kirim('bereskan', { id: 'B', ai: 'codex' })).kode, 200);
  await sampai(port, (x) => x.B.digabung);
  assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf8').trim(), 'A dan B');
  assert.equal(fs.readFileSync(path.join(p, 'b.txt'), 'utf8'), 'sedang diedit\n');

  fs.writeFileSync(path.join(p, '.git/info/exclude'), '/.ai/\ncatatan.txt\n'); fs.writeFileSync(path.join(p, '.ai/kerja/tugas-A/catatan.txt'), 'penting');
  assert.match((await kirim('bersihkan', { id: 'A' })).galat, /akan ikut hilang: catatan\.txt/);
  assert.equal(fs.existsSync(path.join(p, '.ai/kerja/tugas-A/catatan.txt')), true);
  assert.equal((await kirim('bersihkan', { id: 'A', tahu: ['catatan.txt'] })).kode, 200);
  assert.equal(fs.existsSync(path.join(p, '.ai/kerja/tugas-A')), false);
  assert.equal(git('branch', '--list', 'tugas/a*'), '');
  assert.match((await baca('A', '&kode=1')).diff, /-a\n\+A/);
});

test('gabung: branch lain, perubahan yang belum di-commit, dan bentrok yang dihapus tidak digabung diam-diam', async (t) => {
  const { p, port, kirim } = await siapkan(t), h = new Hub(p), git = siapGit(p);
  h.buatTugas({ tugas: ['A', 'B'].map((id) => ({ id, judul: id, tujuan: 'x', kriteria: 'x' })) }, 'user');
  h.ambilTugas({ id: 'A' }, 'claude'); h.ambilTugas({ id: 'B' }, 'claude');
  fs.writeFileSync(path.join(p, '.ai/kerja/tugas-A/a.txt'), 'A\n'); fs.rmSync(path.join(p, '.ai/kerja/tugas-B/a.txt'));
  git('checkout', '-q', '-b', 'lain');
  h.selesaiTugas({ id: 'A', hasil: 'ok' }, 'claude');
  assert.match((await sampai(port, (x) => x.A.tertahan)).A.tertahan.sebab, /dimulai dari branch main/);
  git('checkout', '-q', 'main'); fs.writeFileSync(path.join(p, 'a.txt'), 'edit user\n');
  assert.match((await kirim('gabung', { id: 'A' })).galat, /belum di-commit di folder utama/);
  assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf8'), 'edit user\n');
  git('checkout', '--', 'a.txt');
  assert.equal((await kirim('gabung', { id: 'A' })).kode, 200);
  h.selesaiTugas({ id: 'B', hasil: 'ok' }, 'claude');
  assert.deepEqual((await sampai(port, (x) => x.B.tertahan)).B.tertahan.bentrok, ['a.txt']);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(fs.readFileSync(path.join(p, 'a.txt'), 'utf8').trim(), 'A');
});

test('gabung: hasil pemberesan yang meragukan tidak masuk ke branch utama', async (t) => {
  const { p, port, kirim } = await siapkan(t), h = new Hub(p), git = siapGit(p), isi = (f) => fs.readFileSync(path.join(p, f), 'utf8').trim();
  fs.writeFileSync(path.join(p, 'b.bin'), Buffer.from([0, 1])); git('add', '.'); git('commit', '-qm', 'biner');
  h.buatTugas({ tugas: [['A', 'nakal commit'], ['B', 'nakal sisa'], ['C', 'nakal diam']].map(([id, judul]) => ({ id, judul, tujuan: 'x', kriteria: 'x' })) }, 'user');
  for (const id of ['A', 'B', 'C']) { h.ambilTugas({ id }, 'codex'); fs.writeFileSync(path.join(p, `.ai/kerja/tugas-${id}`, id === 'C' ? 'b.bin' : 'a.txt'), id === 'C' ? Buffer.from([0, 9]) : `${id}\n`); }
  fs.writeFileSync(path.join(p, 'a.txt'), 'utama\n'); fs.writeFileSync(path.join(p, 'b.bin'), Buffer.from([0, 5])); git('commit', '-qam', 'utama');
  for (const id of ['A', 'B', 'C']) h.selesaiTugas({ id, hasil: 'ok' }, 'codex');
  await sampai(port, (x) => x.A.tertahan && x.B.tertahan && x.C.tertahan);
  for (const id of ['A', 'B', 'C']) { assert.equal((await kirim('bereskan', { id, ai: 'claude' })).kode, 200); await sampai(port, (x) => /belum selesai|perlu kamu periksa/.test(x[id].tertahan?.sebab)); }
  const x = await papan(port);
  assert.match(x.A.tertahan.sebab, /belum selesai dibereskan di: a\.txt/); assert.deepEqual([x.B.tertahan.periksa, x.C.tertahan.periksa], [true, true]);
  assert.equal(isi('a.txt'), 'utama'); assert.equal(fs.readFileSync(path.join(p, 'b.bin'))[1], 5);
  assert.equal((await kirim('gabung', { id: 'C' })).kode, 409);
  assert.equal((await kirim('gabung', { id: 'C', yakin: true })).kode, 200);
  assert.equal(fs.readFileSync(path.join(p, 'b.bin'))[1], 9);
  assert.equal((await kirim('bersihkan', { id: 'C', tahu: 'x' })).kode, 400);
});

test('gabung: pekerjaan susulan ikut masuk, commit di luar branch tidak hilang', async (t) => {
  const { p, port, kirim } = await siapkan(t), h = new Hub(p), git = siapGit(p), isi = (f) => fs.readFileSync(path.join(p, f), 'utf8').trim();
  h.buatTugas({ tugas: ['A', 'B'].map((id) => ({ id, judul: id, tujuan: 'x', kriteria: 'x' })) }, 'user');
  for (const id of ['A', 'B']) { h.ambilTugas({ id }, 'codex'); fs.writeFileSync(path.join(p, `.ai/kerja/tugas-${id}/${id}.txt`), '1'); }
  const b = (...a) => execFileSync('git', ['-C', path.join(p, '.ai/kerja/tugas-B'), ...a], { stdio: 'ignore' });
  b('checkout', '-q', '--detach'); b('add', '-A'); b('commit', '-qm', 'lepas');
  h.selesaiTugas({ id: 'A', hasil: 'ok' }, 'codex'); h.selesaiTugas({ id: 'B', hasil: 'ok' }, 'codex');
  const x = await sampai(port, (y) => y.A.digabung && y.B.tertahan);
  assert.match(x.B.tertahan.sebab, /tidak sedang di branch/);
  assert.equal((await kirim('bersihkan', { id: 'B', tahu: [] })).kode, 409);
  fs.writeFileSync(path.join(p, '.ai/kerja/tugas-A/A.txt'), '2');
  assert.equal((await kirim('gabung', { id: 'A' })).kode, 200);
  assert.equal(isi('A.txt'), '2');
  const f = path.join(p, '.ai/tugas.json'), d = JSON.parse(fs.readFileSync(f, 'utf8'));
  d.tugas.find((y) => y.id === 'A').gabung.dari = '--output=bocor.txt'; fs.writeFileSync(f, JSON.stringify(d));
  await fetch(`http://127.0.0.1:${port}/api/hasil?proyek=Proyek&id=A&kode=1`);
  assert.equal(fs.existsSync(path.join(p, 'bocor.txt')), false);
});

test('mode: rencana untuk tugas yang sudah dipegang AI lain tidak dijalankan', async (t) => {
  const { p, kirim, tunggu } = await siapkan(t), h = new Hub(p);
  h.buatTugas({ tugas: [{ id: 'A', judul: 'A', tujuan: 'x', kriteria: 'x' }] }, 'user');
  await kirim('perintah', { ai: 'codex', tugas: 'A', mode: 'plan' });
  assert.equal((await tunggu('codex', diam)).pesan.at(-1).jenis, 'rencana');
  h.ambilTugas({ id: 'A' }, 'claude');
  assert.match((await kirim('setujuRencana', { ai: 'codex' })).galat, /dipegang claude/);
  assert.equal((await kirim('perintah', { ai: 'codex', teks: 'x', mode: '' })).kode, 400);
});

test('mode: sampai ke tiap CLI, plan menunggu persetujuan, dan mode asing ditolak', async (t) => {
  const { kirim, tunggu } = await siapkan(t), akhir = (r) => jawaban(r).at(-1);
  assert.equal((await kirim('perintah', { ai: 'claude', teks: 'x', mode: 'bypassPermissions' })).kode, 400);
  for (const [ai, mode, harap] of [['claude', undefined, /^auto$/], ['claude', 'manual', /^manual$/], ['codex', 'auto', /mode$/], ['copilot', 'auto', /mode .*#agent/]]) {
    await kirim('perintah', { ai, teks: 'mode', mode });
    assert.match(akhir(await tunggu(ai, diam)), harap); await kirim('baru', { ai });
  }
  for (const ai of ['codex', 'copilot']) {
    await kirim('perintah', { ai, teks: 'mode', mode: 'plan' });
    const r = await tunggu(ai, diam);
    assert.match(akhir(r), /\[Mode plan: .*mode/s); assert.match(akhir(r), ai === 'codex' ? /read-only/ : /#plan/);
    assert.equal(r.pesan.at(-1).jenis, 'rencana'); assert.equal(r.pesan[0].teks, 'mode');
    assert.equal((await kirim('setujuRencana', { ai })).kode, 200);
    assert.match(akhir(await tunggu(ai, (x) => diam(x) && jawaban(x).length === 2)), /lanjut: Rencana disetujui/);
    assert.match((await kirim('setujuRencana', { ai })).galat, /sudah lewat/);
  }
  await kirim('perintah', { ai: 'claude', teks: 'rencana', mode: 'plan' });
  const izin = (await tunggu('claude', (x) => x.pesan.some((q) => q.status === 'menunggu'))).pesan.at(-1);
  assert.deepEqual([izin.rencana, izin.teks], [true, 'Langkah 1']);
  await kirim('izin', { ai: 'claude', id: izin.izin, putusan: 'sekali' });
  assert.equal(akhir(await tunggu('claude', diam)), 'allow auto');
});

test('mode manual: perubahan ditanyakan lengkap dengan isinya di Claude dan Codex', async (t) => {
  const { kirim, tunggu } = await siapkan(t), menunggu = (x) => x.pesan.findLast((q) => q.status === 'menunggu');
  await kirim('perintah', { ai: 'claude', teks: 'edit', mode: 'manual' });
  const a = menunggu(await tunggu('claude', menunggu));
  assert.deepEqual([a.teks, a.ubahan], ['a.txt', '-a\n+b']);
  await kirim('izin', { ai: 'claude', id: a.izin, putusan: 'tolak' });
  assert.equal(jawaban(await tunggu('claude', diam)).at(-1), 'deny');
  await kirim('perintah', { ai: 'codex', teks: 'ubah', mode: 'manual' });
  const b = menunggu(await tunggu('codex', menunggu));
  assert.deepEqual([b.nama, b.teks, b.ubahan], ['Ubah file', 'a.txt', '@@ -1 +1 @@\n-a\n+b\n']);
  await kirim('izin', { ai: 'codex', id: b.izin, putusan: 'sekali' });
  const c = menunggu(await tunggu('codex', (x) => menunggu(x)?.izin !== b.izin && menunggu(x)));
  assert.deepEqual([c.nama, c.teks], ['Perintah', 'npm test']);
  await kirim('izin', { ai: 'codex', id: c.izin, putusan: 'tolak' });
  const r = await tunggu('codex', diam);
  assert.equal(jawaban(r).at(-1), 'accept accept accept decline'); // baca dan hub diterima tanpa bertanya
  assert.deepEqual([r.pesan.at(-1).baru, r.pesan.at(-1).cache, r.pesan.at(-1).keluar], [6, 4, 2]);
});

test('memasang hub di folder lain', async (t) => {
  const { p, port, kirim } = await siapkan(t), awal = async () => (await fetch(`http://127.0.0.1:${port}/api/awal`)).json();
  fs.mkdirSync(path.join(p, '..', 'Lain'));
  assert.ok((await awal()).folderLain.some((f) => f.nama === 'Lain' && !f.git));
  assert.equal((await kirim('pasang', { folder: '..' })).kode, 404);
  assert.match((await kirim('pasang', { folder: 'Lain' })).laporan, /AGENTS\.md/);
  assert.deepEqual((await awal()).proyek, ['Lain', 'Proyek']);
});

test('kemampuan: versi model, effort, dan perintah dibaca dari CLI', async (t) => {
  const { port } = await siapkan(t), baca = async (ai) => (await fetch(`http://127.0.0.1:${port}/api/kemampuan?proyek=Proyek&ai=${ai}`)).json();
  const [c, x] = await Promise.all([baca('claude'), baca('codex')]);
  assert.deepEqual(c.model.map((m) => m.nama), ['Opus 5.6', 'Haiku 5.5', 'Opus 5']);
  assert.deepEqual(c.model[0], { id: 'claude-opus-5-6', nama: 'Opus 5.6', effort: ['low', 'medium', 'high'], lama: false });
  assert.deepEqual(c.perintah.map((p) => p.tulis), ['/compact', '/clear', '/btw', '/context', '/usage', '/perbaiki-bug', '/code-review']);
  assert.deepEqual(x.model.map((m) => m.id), ['gpt-6.2-sol', 'gpt-6-luna']);
  assert.deepEqual(x.bawaan, { model: 'gpt-6.2-sol', effort: 'low' });
  assert.deepEqual(x.perintah.map((p) => p.tulis), ['/compact', '/clear', '/btw', '$documents']);
});

test('model dan effort sampai ke CLI dan tercatat, opsi selundupan ditolak', async (t) => {
  const { kirim, tunggu } = await siapkan(t);
  await kirim('perintah', { ai: 'claude', teks: 'model', model: 'claude-opus-5-6', effort: 'high' });
  const r = await tunggu('claude', diam);
  assert.deepEqual(jawaban(r), ['[claude-opus-5-6 high]']);
  assert.deepEqual([r.pesan.at(-1).model, r.pesan.at(-1).effort], ['claude-opus-5-6', 'high']);
  await kirim('perintah', { ai: 'codex', teks: 'halo', model: 'gpt-6-luna', effort: 'low' });
  assert.deepEqual(jawaban(await tunggu('codex', diam)), ['baru: halo [gpt-6-luna model_reasoning_effort="low"]']);
  for (const isi of [{ model: '--resume' }, { model: 'a b' }, { effort: 'high"' }]) assert.equal((await kirim('perintah', { ai: 'claude', teks: 'x', ...isi })).kode, 400);
});

test('/compact dan /clear berlaku di kedua AI', async (t) => {
  const { port, kirim, tunggu, ruang } = await siapkan(t);
  for (const ai of ['claude', 'codex']) {
    assert.match((await kirim('perintah', { ai, teks: '/compact' })).galat, /Belum ada percakapan/);
    await kirim('perintah', { ai, teks: 'halo' }); await tunggu(ai, diam);
    await kirim('perintah', { ai, teks: '/compact' });
    const r = await tunggu(ai, (x) => diam(x) && x.pesan.at(-1).jenis === 'info');
    assert.match(r.pesan.at(-1).teks, /diringkas dari (30\.887 menjadi 8\.574|9\.000 menjadi 1\.200) token/);
    await kirim('perintah', { ai, teks: 'lagi' });
    assert.match(jawaban(await tunggu(ai, (x) => diam(x) && jawaban(x).length === 2))[1], /^lanjut: lagi/);
    await kirim('perintah', { ai, teks: '/clear' });
    assert.equal((await ruang(ai)).pesan.length, 0);
    assert.equal((await (await fetch(`http://127.0.0.1:${port}/api/riwayat?proyek=Proyek&ai=${ai}`)).json()).length, 1);
  }
});

test('kemampuan: baris null diabaikan, dan prosesnya mati saat dashboard ditutup', async (t) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ai-hub-')), 'cli.mjs');
  t.after(() => fs.rmSync(path.dirname(f), { recursive: true, force: true }));
  fs.writeFileSync(f, "console.log('null'); process.stdin.on('data', () => { if (!process.env.DIAM) console.log(JSON.stringify({ type: 'control_response', response: { response: { models: [], commands: [] } } })); }); setTimeout(() => {}, 30000);");
  const ai = { id: 'x', nama: 'X', jenis: 'claude', program: process.execPath, awalan: [f] };
  assert.deepEqual((await kemampuan(ai, path.dirname(f))).model, []);
  process.env.DIAM = '1';
  const macet = kemampuan(ai, path.dirname(f));
  delete process.env.DIAM;
  setTimeout(hentikanTanya, 300);
  await assert.rejects(macet, /berhenti sebelum menjawab/);
});

test('copilot: sesi, model, effort, hub, gambar, /compact, dan hentikan', async (t) => {
  const { port, kirim, tunggu } = await siapkan(t), ai = 'copilot';
  const m = await (await fetch(`http://127.0.0.1:${port}/api/kemampuan?proyek=Proyek&ai=copilot`)).json();
  assert.deepEqual(m.model.map((x) => [x.id, x.effort.length]), [['auto', 3], ['gpt-6.2-sol', 3]]);
  assert.deepEqual(m.bawaan, { model: 'auto', effort: 'medium' });
  assert.deepEqual(m.perintah.map((p) => p.tulis), ['/compact', '/clear', '/btw', '/context', '/review']);
  await kirim('perintah', { ai, teks: 'halo', model: 'gpt-6.2-sol', effort: 'high' });
  const r = await tunggu(ai, diam);
  assert.deepEqual(jawaban(r), ['baru: halo [gpt-6.2-sol high] ai-hub:copilot']);
  assert.deepEqual([r.pesan.at(-1).baru, r.pesan.at(-1).cache, r.pesan.at(-1).keluar], [6, 4, 2]);
  await kirim('perintah', { ai, teks: 'dua', gambar: [{ tipe: 'image/png', data: 'iVBORw0KGgo=' }] });
  assert.equal(jawaban(await tunggu(ai, (x) => diam(x) && jawaban(x).length === 2))[1], 'lanjut: dua [auto medium] ai-hub:copilot +1 gambar');
  await kirim('perintah', { ai, teks: '/compact' });
  assert.equal((await tunggu(ai, (x) => diam(x) && x.pesan.at(-1).jenis === 'info')).pesan.at(-1).teks, 'Percakapan diringkas.');
  await kirim('perintah', { ai, teks: 'gantung' });
  await new Promise((ok) => setTimeout(ok, 400));
  await kirim('henti', { ai });
  assert.equal((await tunggu(ai, diam)).pesan.at(-1).teks, 'Dihentikan.');
});

test('copilot: ubahan biasa langsung jalan; hapus, luar proyek, dan .git ditanyakan', async (t) => {
  const { p, kirim, tunggu } = await siapkan(t), ai = 'copilot', izin = (r) => r.pesan.filter((x) => x.izin);
  const jawab = async (ke, putusan) => { const r = await tunggu(ai, (x) => izin(x).length === ke && izin(x).at(-1).status === 'menunggu'), i = izin(r).at(-1); await kirim('izin', { ai, id: i.izin, putusan }); return i; };
  fs.mkdirSync(path.join(p, '..', 'luar')); fs.symlinkSync(path.join(p, '..', 'luar'), path.join(p, 'tautan'), 'junction');
  await kirim('perintah', { ai, teks: 'ubah' });
  for (const [ke, isi] of [[1, /a\.txt/], [2, /luar\.txt/], [3, /\.git/], [4, /a\.txt/], [5, /a\.txt/], [6, /DATA/], [7, /tautan/]]) { const i = await jawab(ke, 'tolak'); assert.match(i.teks, isi); assert.equal(i.bisaTerus, false); }
  assert.deepEqual(jawaban(await tunggu(ai, diam)), ['allow_once reject_once reject_once reject_once reject_once reject_once reject_once reject_once']);
  await kirim('baru', { ai });
  // Auto: perintah biasa langsung jalan, yang menghapus tetap ditanyakan.
  await kirim('perintah', { ai, teks: 'terus' });
  assert.match((await jawab(1, 'tolak')).teks, /Remove-Item/);
  assert.deepEqual(jawaban(await tunggu(ai, diam)), ['allow_once allow_once reject_once']);
  await kirim('baru', { ai });
  await kirim('perintah', { ai, teks: 'baca' });
  assert.match((await jawab(1, 'tolak')).teks, /Set-Content \.mcp\.json/);
  await tunggu(ai, diam); await kirim('baru', { ai });
  await kirim('perintah', { ai, teks: 'terus', mode: 'manual' });
  assert.equal((await jawab(1, 'terus')).bisaTerus, true);
  assert.equal((await jawab(2, 'tolak')).bisaTerus, false);
  assert.deepEqual(jawaban(await tunggu(ai, diam)), ['allow_once allow_once reject_once']);
});

test('izin yang bentuknya rusak dijawab, dan izin di perintah berikutnya tidak tertinggal', async (t) => {
  const { kirim, tunggu } = await siapkan(t);
  for (const [ai, harap] of [['claude', 'deny'], ['copilot', 'cancelled']]) {
    await kirim('perintah', { ai, teks: 'rusak' });
    assert.deepEqual(jawaban(await tunggu(ai, diam)), [harap]);
  }
  for (const n of [1, 2]) {
    await kirim('perintah', { ai: 'copilot', teks: 'hapus' });
    const r = await tunggu('copilot', (x) => x.pesan.some((q) => q.status === 'menunggu'));
    await kirim('izin', { ai: 'copilot', id: r.pesan.find((q) => q.status === 'menunggu').izin, putusan: 'sekali' });
    assert.deepEqual((await tunggu('copilot', diam)).pesan.filter((q) => q.izin).map((q) => q.status), Array(n).fill('diizinkan'));
  }
});

test('copilot: belum login dijelaskan', async () => {
  const ai = { id: 'copilot', nama: 'Copilot', jenis: 'copilot', program: palsu.program, awalan: [...palsu.awalan, '--tanpa-login'] };
  await assert.rejects(kemampuan(ai, sini), /belum login.*copilot login/);
});

test('/btw menjawab di samping tanpa menyentuh percakapan utama', async (t) => {
  const { kirim, tunggu, ruang } = await siapkan(t), beres = (n) => (r) => !r.samping.jalan && r.samping.pesan.filter((p) => p.jenis === 'token').length === n;
  for (const [ai, awal] of [['claude', /^samping cl-1-cabang: .*Pertanyaan: apa\?$/s], ['codex', /^samping cx-1-cabang: .*Pertanyaan: apa\?$/s], ['copilot', /^samping: .*User: halo\nAI: baru: halo.*Pertanyaan: apa\? \[auto medium\]$/s]]) {
    await kirim('perintah', { ai, teks: 'halo' }); const utama = (await tunggu(ai, diam)).pesan;
    await kirim('perintah', { ai, teks: '/btw apa?' });
    const r = await tunggu(ai, beres(1));
    assert.deepEqual(r.pesan, utama);
    assert.match(r.samping.pesan[1].teks, awal);
    await kirim('samping', { ai, teks: 'lagi' });
    assert.match((await tunggu(ai, beres(2))).samping.pesan[4].teks, /sampingan sebelumnya:\nUser: apa\?\nJawaban: /);
    await kirim('perintah', { ai, teks: 'dua' });
    assert.match(jawaban(await tunggu(ai, (x) => diam(x) && jawaban(x).length === 2))[1], /^lanjut: dua/);
    await kirim('baru', { ai });
    assert.deepEqual((await ruang(ai)).samping, { pesan: [], jalan: false });
  }
  // Saat AI sibuk: tidak masuk antrean, satu pertanyaan dalam satu waktu, dan bisa dihentikan.
  await kirim('perintah', { ai: 'claude', teks: 'gantung' });
  assert.equal((await kirim('perintah', { ai: 'claude', teks: '/btw tahan', antre: true })).kode, 200);
  assert.equal((await kirim('samping', { ai: 'claude', teks: 'x' })).kode, 409);
  assert.equal((await kirim('perintah', { ai: 'claude', teks: '/btw' })).kode, 400);
  await kirim('hentiSamping', { ai: 'claude' });
  const r = await tunggu('claude', (x) => !x.samping.jalan);
  assert.equal(r.jalan, true); assert.equal(r.antre.length, 0); assert.equal(r.samping.pesan.at(-1).teks, 'Dihentikan.');
  await kirim('henti', { ai: 'claude' });
});
