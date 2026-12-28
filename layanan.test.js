import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { jalankanACP, kemampuanACP } from './acp.js';
import { buatDashboard } from './dashboard.js';
import { programAI, tempat } from './umum.js';

const sini = import.meta.dirname, palsu = { program: process.execPath, awalan: [path.join(sini, 'uji', 'ai-palsu.mjs')] };

async function siapkan(t, ai) {
  const dasar = fs.mkdtempSync(path.join(os.tmpdir(), 'ailay-')), berkas = Buffer.from('MZ program contoh'), sha256 = crypto.createHash('sha256').update(berkas).digest('hex');
  tempat.alat = path.join(dasar, 'alat');
  const biner = (archive, sidik) => ({ binary: Object.fromEntries(['windows', 'darwin', 'linux'].flatMap((o) => ['x86_64', 'aarch64'].map((a) => [`${o}-${a}`, { archive, cmd: './contoh.exe', args: ['acp'], sha256: sidik }]))) });
  const server = http.createServer((req, res) => {
    const alamat = `http://127.0.0.1:${server.address().port}`, npx = (p) => ({ npx: { package: p, args: ['--acp', '--umum'], env: { UJI_MASUK: path.join(dasar, 'masuk-umum') } } });
    if (req.url === '/contoh.exe') return res.end(berkas);
    if (req.url === '/ikon.svg') return res.end('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    return res.end(JSON.stringify({ agents: [
      { id: 'umum', name: 'Umum', version: '1.0.0', description: 'x', authors: ['Pembuat'], icon: `${alamat}/ikon.svg`, website: 'javascript:alert(1)', distribution: npx('@x/umum@1.0.0') },
      { id: 'rusak', name: 'Rusak', version: '1.0.0', distribution: npx('rusak@1.0.0') }, { id: 'lambat', name: 'Lambat', version: '1.0.0', distribution: npx('lambat@1.0.0') },
      { id: 'biner', name: 'Biner', version: '2.0.0', distribution: biner(`${alamat}/contoh.exe`, sha256) }, { id: 'palsu', name: 'Palsu', version: '2.0.0', distribution: biner(`${alamat}/contoh.exe`, '0'.repeat(64)) },
      { id: 'tanpa-sidik', name: 'Tanpa sidik', version: '1', distribution: biner(`${alamat}/contoh.exe`) }, { id: '../jahat', name: 'Jahat', version: '1', distribution: npx('a@1') },
      { id: 'opsi', name: 'Opsi', version: '1', distribution: npx('--registry=http://x@1') }, { id: 'claude-acp', name: 'Claude', version: '1', distribution: npx('b@1') },
    ] }));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const simpanan = [], daftarAI = ai ?? ['claude', 'codex', 'copilot'].map((jenis) => ({ id: jenis, nama: jenis, jenis, ...palsu, env: { UJI_MASUK: path.join(dasar, `masuk-${jenis}`) } }));
  const d = buatDashboard({ dasar, data: path.join(dasar, 'data'), port: 0, ai: daftarAI, simpanAI: (a) => simpanan.push(structuredClone(a)), layanan: { npm: path.join(sini, 'uji', 'npm-palsu.mjs'), katalog: `http://127.0.0.1:${server.address().port}/` } });
  const port = await d.mulai();
  t.after(async () => { await d.tutup(); server.close(); fs.rmSync(dasar, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const baca = async (n) => (await fetch(`http://127.0.0.1:${port}/api/${n}`)).json();
  const kirim = async (nama, isi) => { const r = await fetch(`http://127.0.0.1:${port}/api/${nama}`, { method: 'POST', headers: { 'X-AI-Hub': d.token }, body: JSON.stringify(isi) }); return { kode: r.status, ...(await r.json()) }; };
  const tunggu = async (id, cek) => { let a; for (let i = 0; i < 150; i += 1) { a = (await baca('layanan')).find((x) => x.id === id); if (a && cek(a)) return a; await new Promise((ok) => setTimeout(ok, 60)); } throw new Error(`tidak tercapai: ${JSON.stringify(a)}`); };
  return { dasar, port, token: d.token, baca, kirim, tunggu, simpanan, daftarAI };
}

test('masuk: Claude lewat kode, Copilot lewat kode perangkat, dan bisa dibatalkan', async (t) => {
  const { baca, kirim, tunggu, dasar } = await siapkan(t);
  for (const id of ['claude', 'codex', 'copilot']) assert.equal((await tunggu(id, (a) => a.masuk !== undefined)).masuk, false, id);
  await kirim('masukAI', { ai: 'claude' });
  const p = await tunggu('claude', (a) => a.proses?.butuhKode);
  assert.equal(p.proses.url, 'https://masuk.example/oauth?state=x');
  assert.equal((await kirim('masukAI', { ai: 'claude' })).kode, 409);
  assert.match((await kirim('perintah', { proyek: 'x', ai: 'claude', teks: 'a' })).galat, /./);
  assert.equal((await kirim('kodeMasuk', { ai: 'claude', kode: 'a\nb c' })).kode, 400);
  await kirim('kodeMasuk', { ai: 'claude', kode: 'kode-salah' });
  assert.match((await tunggu('claude', (a) => a.proses.usai)).proses.galat, /Belum berhasil masuk.*kode salah/);
  await kirim('masukAI', { ai: 'claude' }); await tunggu('claude', (a) => a.proses?.butuhKode);
  await kirim('kodeMasuk', { ai: 'claude', kode: ' kode-benar#1 ' });
  assert.equal((await tunggu('claude', (a) => a.masuk)).proses.galat, null);
  await kirim('masukAI', { ai: 'copilot' });
  assert.equal((await tunggu('copilot', (a) => a.proses?.kode)).proses.kode, 'ABCD-1234');
  assert.equal((await tunggu('copilot', (a) => a.masuk)).proses.url, null);
  fs.rmSync(path.join(dasar, 'masuk-claude'));
  await kirim('masukAI', { ai: 'claude' }); await tunggu('claude', (a) => a.proses?.url);
  await kirim('batalProses', { ai: 'claude' });
  assert.equal((await tunggu('claude', (a) => a.proses.usai && a.masuk !== undefined)).proses.galat, 'Dibatalkan.');
  assert.doesNotMatch(JSON.stringify(await baca('layanan')), /kode-benar/);
});

test('tambah: hanya sumber yang jelas, dipasang, masuk, lalu dilepas', async (t) => {
  const { baca, kirim, tunggu, simpanan, port, token } = await siapkan(t), k = await baca('katalog');
  for (const headers of [{}, { 'X-AI-Hub': token, Origin: 'https://lain.example' }]) assert.equal((await fetch(`http://127.0.0.1:${port}/api/tambahAI`, { method: 'POST', headers, body: '{"asal":"umum"}' })).status, 403);
  assert.deepEqual(k.lain.map((x) => x.id).sort(), ['biner', 'lambat', 'palsu', 'rusak', 'umum']);
  assert.equal(k.lain.find((x) => x.id === 'umum').situs, null);
  assert.deepEqual(k.akun.map((x) => x.akun), ['claude', 'codex']);
  assert.equal((await kirim('tambahAI', { asal: 'umum' })).id, 'umum');
  assert.equal((await kirim('tambahAI', { asal: 'umum' })).kode, 409);
  const a = await tunggu('umum', (x) => x.masuk === false);
  assert.deepEqual([a.terpasang, a.dariSini, a.ikon, a.cara.map((c) => c.id)], [true, true, true, ['akun']]);
  assert.match((await fetch(`http://127.0.0.1:${port}/api/ikon?ai=umum`)).headers.get('content-type'), /svg/);
  assert.equal(simpanan.at(-1).at(-1).paket, '@x/umum');
  await kirim('masukAI', { ai: 'umum', cara: 'asing' });
  assert.match((await tunggu('umum', (x) => x.proses?.usai && x.proses.jenis === 'masuk')).proses.galat, /Pilih cara/);
  await kirim('masukAI', { ai: 'umum', cara: 'akun' });
  assert.equal((await tunggu('umum', (x) => x.masuk)).masuk, true);
  assert.equal((await kirim('lepasAI', { ai: 'umum' })).kode, 200);
  assert.deepEqual([fs.existsSync(path.join(tempat.alat, 'umum')), fs.existsSync(path.join(tempat.alat, 'umum.svg')), simpanan.at(-1).length], [false, false, 3]);
});

test('pasang: gagal, sidik jari salah, dan batal tidak meninggalkan sisa', async (t) => {
  const { kirim, tunggu, baca } = await siapkan(t);
  for (const id of ['rusak', 'palsu', 'biner', 'lambat']) await kirim('tambahAI', { asal: id });
  assert.match((await tunggu('rusak', (a) => a.proses?.usai)).proses.galat, /npm gagal.*404/);
  assert.match((await tunggu('palsu', (a) => a.proses?.usai)).proses.galat, /sidik jari/);
  const b = await tunggu('biner', (a) => a.proses?.usai);
  assert.deepEqual([b.proses.galat, b.terpasang], [null, true]);
  await kirim('batalProses', { ai: 'lambat' });
  assert.equal((await tunggu('lambat', (a) => a.proses.usai)).proses.galat, 'Dibatalkan.');
  assert.deepEqual(fs.readdirSync(tempat.alat), ['biner']);
  assert.equal((await kirim('tambahAI', { akun: 'copilot' })).kode, 400);
  assert.equal((await baca('layanan')).find((a) => a.id === 'palsu').terpasang, false);
});

test('ACP umum: ubahan di proyek jalan sendiri, yang lain ditanyakan', async (t) => {
  const { dasar, daftarAI } = await siapkan(t), proyek = path.join(dasar, 'P');
  fs.mkdirSync(proyek); execFileSync('git', ['-C', proyek, 'init', '-q']);
  const ai = { id: 'umum', nama: 'Umum', jenis: 'acp', asal: 'umum', ...palsu, arg: ['--acp', '--umum'] };
  assert.ok(daftarAI && programAI(ai));
  assert.ok((await kemampuanACP(ai, proyek)).model.length);
  const jalan = (teks, lain = {}) => new Promise((ok, gagal) => {
    const izin = [], pesan = []; let k;
    const batas = setTimeout(() => { k?.henti(); gagal(new Error(`macet: ${teks}`)); }, 15_000);
    k = jalankanACP({ ai, proyek, teks, mode: 'auto', gambar: [], ...lain }, { sesi() {}, token() {}, model() {}, pesan: (p) => pesan.push(p), izin: (i) => { izin.push(i.teks); const putusan = lain.putusan?.[izin.length - 1] ?? 'tolak'; setImmediate(() => k.izin(i.id, putusan)); }, selesai: (galat) => { clearTimeout(batas); ok({ izin, pesan, galat }); } });
  });
  fs.writeFileSync(path.join(proyek, 'a.txt'), 'a');
  // a.txt lolos; menghapus, keluar proyek, .git, patch ganda, ganti nama, dan aliran NTFS ditanyakan.
  const u = await jalan('ubah');
  assert.equal(u.pesan.at(-1).teks.split(' ').slice(0, 7).join(' '), 'allow_once reject_once reject_once reject_once reject_once reject_once reject_once');
  assert.deepEqual([(await jalan('hapus')).izin, (await jalan('baca')).izin.length], [['Remove-Item'], 2]);
  const n = await jalan('nakal'), w = await jalan('wajar');
  assert.equal(n.pesan.at(-1).teks, Array(18).fill('reject_once').join(' '));
  assert.deepEqual([w.pesan.at(-1).teks, w.izin], [Array(6).fill('allow_once').join(' '), []]);
  // "Izinkan sampai selesai" tidak menular ke perintah lain yang ditumpangi.
  for (const a of [ai, { ...ai, jenis: 'copilot' }]) assert.equal((await jalan('menyelinap', { ai: a, mode: 'manual', putusan: ['terus', 'tolak'] })).pesan.at(-1).teks, 'allow_once reject_once', a.jenis);
  const l = await jalan('halo', { sesi: 'lama', ai: { ...ai, arg: ['--acp', '--umum', '--tanpa-lanjut'] } });
  assert.deepEqual([l.pesan[0].jenis, l.pesan.at(-1).teks], ['info', 'baru: halo [auto medium]']);
});
