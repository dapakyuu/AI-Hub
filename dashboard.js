// Dashboard lokal: hanya mendengarkan di 127.0.0.1 karena bisa menjalankan AI di komputer ini.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Hub } from './hub.js';
import { buatLayanan } from './layanan.js';
import { programAI } from './umum.js';
import { daftarBawaan, hentikanTanya, jalankan, kemampuan, tanyaSamping } from './ai.js';

const sini = path.dirname(fileURLToPath(import.meta.url));
const jalan = promisify(execFile);
const MAKS_PESAN = 300, MAKS_ARSIP = 20, MAKS_HARI = 60, MAKS_GAMBAR = 4, MAKS_BYTE_GAMBAR = 5e6;
const BERKAS = {
  '/': ['index.html', 'text/html; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/alat.js': ['alat.js', 'text/javascript; charset=utf-8'], '/panduan.js': ['panduan.js', 'text/javascript; charset=utf-8'], '/gaya.css': ['gaya.css', 'text/css; charset=utf-8'],
  '/gambar/pagi.webp': ['gambar/pagi.webp', 'image/webp'], '/gambar/malam.webp': ['gambar/malam.webp', 'image/webp'],
  '/gambar/claude.png': ['gambar/claude.png', 'image/png'], '/gambar/codex.png': ['gambar/codex.png', 'image/png'], '/gambar/copilot.png': ['gambar/copilot.png', 'image/png'], '/tur.js': ['tur.js', 'text/javascript; charset=utf-8'], '/kelola.js': ['kelola.js', 'text/javascript; charset=utf-8'],
};
const GAMBAR = {
  'image/png': ['png', (b) => b.toString('latin1', 1, 4) === 'PNG'], 'image/jpeg': ['jpg', (b) => b[0] === 0xff && b[1] === 0xd8],
  'image/webp': ['webp', (b) => b.toString('latin1', 8, 12) === 'WEBP'], 'image/gif': ['gif', (b) => b.toString('latin1', 0, 3) === 'GIF'],
};
const tipeGambar = (nama) => Object.keys(GAMBAR).find((t) => nama.endsWith(`.${GAMBAR[t][0]}`));

const SAMPING = /^\/btw(?:\s+|$)/;
const SESI_BARU = /^\/(clear|new|reset)$/;

class Galat extends Error { constructor(kode, pesan) { super(pesan); this.kode = kode; } }
const kapital = (s) => s[0].toUpperCase() + s.slice(1);
// Pesan dari logika hub adalah salah pakai, bukan kerusakan server.
const lewatHub = (fn) => { try { return fn(); } catch (e) { if (e instanceof TypeError) throw e; throw new Galat(409, kapital(e.message)); } };

function tulisAman(berkas, isi, spasi) {
  fs.mkdirSync(path.dirname(berkas), { recursive: true });
  const tmp = `${berkas}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(isi, null, spasi));
  // Ganti nama supaya berkas lama tetap utuh bila proses mati di tengah penulisan.
  try { fs.renameSync(tmp, berkas); } catch { fs.copyFileSync(tmp, berkas); fs.rmSync(tmp, { force: true }); }
}

// Satu ruang = percakapan satu AI di satu proyek.
class Ruang {
  constructor(berkas, siarkan, { lampiran, token, usai }) {
    Object.assign(this, { berkas, siarkan, lampiran, catatToken: token, usai, kerja: null, samping: { pesan: [], kerja: null } });
    this.arsip = berkas.replace(/\.json$/, '');
    try { this.data = JSON.parse(fs.readFileSync(berkas, 'utf8')); } catch { this.data = { sesi: null, no: 0, pesan: [] }; }
    this.data.antre ??= [];
    // Permintaan izin dari proses yang sudah mati tidak bisa dijawab lagi.
    for (const p of this.data.pesan) if (p.status === 'menunggu') p.status = 'batal';
  }

  simpan() {
    clearTimeout(this.jeda);
    this.jeda = setTimeout(() => this.tulis(), 300);
  }

  tulis() {
    clearTimeout(this.jeda);
    tulisAman(this.berkas, this.data);
  }

  tambah(pesan) {
    const p = { no: ++this.data.no, waktu: Date.now(), ...pesan };
    this.data.pesan.push(p);
    if (this.data.pesan.length > MAKS_PESAN) this.data.pesan.splice(0, this.data.pesan.length - MAKS_PESAN);
    this.siarkan('pesan', p);
    this.simpan();
  }

  ubahIzin(id, status) {
    const p = this.data.pesan.findLast((x) => x.izin === id);
    if (p?.status !== 'menunggu') return;
    p.status = status;
    this.siarkan('pesan', p);
    this.simpan();
  }

  daftarAntre() { return this.data.antre.map(({ no, teks, tugas }) => ({ no, teks: tugas ? `Tugas ${tugas}` : teks })); }

  ubahAntre(antre) { this.data.antre = antre; this.siarkan('antre', { antre: this.daftarAntre() }); this.simpan(); }

  ringkas() { return { pesan: this.data.pesan, jalan: Boolean(this.kerja), tugas: this.tugas ?? null, sejak: this.sejak ?? null, antre: this.daftarAntre(), samping: this.ringkasSamping() }; }

  ringkasSamping() { return { pesan: this.samping.pesan, jalan: Boolean(this.samping.kerja) }; }

  // Obrolan samping hanya hidup di memori: tidak masuk percakapan utama, riwayat, atau antrean.
  kosongkanSamping() {
    const lama = this.samping;
    this.samping = { pesan: [], kerja: null };
    lama.kerja?.henti();
    this.siarkan('samping', this.ringkasSamping());
  }

  tanyaSamping({ ai, proyek, teks, model, effort }) {
    const s = this.samping, kabar = () => { if (this.samping === s) this.siarkan('samping', this.ringkasSamping()); };
    const baris = (daftar, sebut) => daftar.filter((p) => p.jenis === 'anda' || p.jenis === 'ai').map((p) => `${p.jenis === 'anda' ? 'User' : sebut}: ${p.teks}`);
    const riwayat = baris(s.pesan, 'Jawaban').slice(-8), latar = baris(this.data.pesan, 'AI').join('\n').slice(-6000);
    s.pesan.push({ jenis: 'anda', teks, waktu: Date.now() });
    try {
      s.kerja = tanyaSamping({ ai, proyek, teks, model, effort, sesi: this.data.sesi, riwayat, latar }, {
        pesan: (p) => { if (p.jenis !== 'alat') { s.pesan.push(p); kabar(); } },
        token: (baru, cache, keluar) => { this.catatToken(baru, cache, keluar); s.pesan.push({ jenis: 'token', baru, cache, keluar }); kabar(); },
        selesai: () => { s.kerja = null; kabar(); },
      });
    } catch (e) { s.pesan.push({ jenis: 'galat', teks: e.message }); }
    kabar();
  }

  // Percakapan lama tidak dibuang, tetapi dipindah ke riwayat supaya bisa dibuka lagi.
  arsipkan() {
    if (!this.data.pesan.length) return;
    tulisAman(path.join(this.arsip, `${Date.now()}.json`), { sesi: this.data.sesi, pesan: this.data.pesan });
    for (const lama of this.berkasArsip().slice(MAKS_ARSIP)) {
      const f = path.join(this.arsip, lama);
      try { for (const g of JSON.parse(fs.readFileSync(f, 'utf8')).pesan.flatMap((p) => p.gambar ?? [])) fs.rmSync(path.join(this.lampiran, g), { force: true }); } catch { /* arsip rusak tetap dibuang */ }
      fs.rmSync(f);
    }
  }

  berkasArsip() { try { return fs.readdirSync(this.arsip).filter((f) => /^\d+\.json$/.test(f)).sort((a, b) => parseInt(b, 10) - parseInt(a, 10)); } catch { return []; } }

  riwayat() {
    return this.berkasArsip().flatMap((f) => {
      try {
        const { pesan } = JSON.parse(fs.readFileSync(path.join(this.arsip, f), 'utf8'));
        return [{ id: parseInt(f, 10), waktu: pesan.at(-1).waktu, judul: (pesan.find((p) => p.jenis === 'anda')?.teks ?? 'Tanpa judul').slice(0, 120), perintah: pesan.filter((p) => p.jenis === 'anda').length }];
      } catch { return []; }
    });
  }

  bukaRiwayat(id) {
    const f = `${id}.json`;
    if (!this.berkasArsip().includes(f)) throw new Galat(404, 'Percakapan ini sudah tidak ada');
    const isi = JSON.parse(fs.readFileSync(path.join(this.arsip, f), 'utf8'));
    fs.rmSync(path.join(this.arsip, f));
    this.arsipkan();
    this.kosongkanSamping();
    this.data = { ...this.data, ...isi, no: Math.max(this.data.no, ...isi.pesan.map((p) => p.no)) };
    this.siarkan('isi', this.ringkas());
    this.simpan();
  }

  kosongkan() {
    this.arsipkan();
    this.kosongkanSamping();
    this.data = { ...this.data, sesi: null, pesan: [] };
    this.siarkan('kosong', {});
    this.simpan();
  }

  mulai({ ai, proyek, teks, model, effort, mode, tugas, bereskan = false, gambar = [] }) {
    let dipakai = model;
    this.tambah({ jenis: 'anda', teks, ...(gambar.length ? { gambar } : {}) });
    this.tugas = tugas;
    const selesai = (lancar) => {
      for (const p of this.data.pesan) if (p.status === 'menunggu') this.ubahIzin(p.izin, 'batal');
      if (lancar && mode === 'plan' && ai.jenis !== 'claude' && this.data.pesan.at(-1)?.jenis !== 'info') this.tambah({ jenis: 'rencana', ...(tugas && { tugas }) });
      this.kerja = null; this.tugas = null;
      this.siarkan('jalan', { jalan: false, tugas: null, lancar });
      this.usai(lancar, bereskan ? tugas : null);
    };
    try {
      this.kerja = jalankan({ ai, proyek, teks, model, effort, mode, sesi: this.data.sesi, gambar: gambar.map((g) => ({ berkas: path.join(this.lampiran, g), tipe: tipeGambar(g) })) }, {
        pesan: (p) => this.tambah(p),
        sesi: (id) => { this.data.sesi = id; this.simpan(); },
        model: (m) => { dipakai = m; },
        token: (baru, cache, keluar) => {
          if (!(baru + cache + keluar)) return; // perintah seperti /usage tidak memanggil model
          this.catatToken(baru, cache, keluar);
          this.tambah({ jenis: 'token', baru, cache, keluar, ...(dipakai && { model: dipakai }), ...(effort && { effort }) });
        },
        izin: ({ id, ...p }) => this.tambah({ jenis: 'izin', izin: id, status: 'menunggu', ...p }),
        izinBatal: (id) => this.ubahIzin(id, 'batal'),
        selesai,
      });
    } catch (e) { this.tugas = null; this.tambah({ jenis: 'galat', teks: e.message }); return; }
    this.sejak = Date.now();
    this.siarkan('jalan', { jalan: true, tugas: tugas ?? null, sejak: this.sejak });
  }
}

export function buatDashboard({ dasar, ai: daftarAI, data, port = 4747, simpanAI, layanan: opsiLayanan }) {
  const token = crypto.randomBytes(24).toString('hex');
  const ruang = new Map(), pendengar = new Map(), lampiran = path.join(data, 'lampiran');
  let tutup = false;

  const folderDasar = () => fs.readdirSync(dasar, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name);
  const terpasang = (nama) => fs.existsSync(path.join(dasar, nama, '.ai', 'config.json'));
  const proyekAda = () => folderDasar().filter(terpasang);
  const folderLain = () => folderDasar().filter((n) => !terpasang(n) && path.join(dasar, n) !== sini)
    .map((nama) => ({ nama, git: fs.existsSync(path.join(dasar, nama, '.git')) }));
  const cekProyek = (nama) => {
    if (!proyekAda().includes(nama)) throw new Galat(404, 'Proyek tidak ditemukan atau belum dipasangi hub');
    return path.join(dasar, nama);
  };
  const cekAI = (id) => daftarAI.find((a) => a.id === id) ?? (() => { throw new Galat(404, 'AI tidak dikenal'); })();

  // Pemakaian token per hari dan per AI, bertahan walau percakapannya dikosongkan.
  const berkasPakai = path.join(data, 'pemakaian.json');
  let pakai;
  try { pakai = JSON.parse(fs.readFileSync(berkasPakai, 'utf8')); } catch { pakai = {}; }
  function catatToken(idAI, baru, cache, keluar) {
    const h = (pakai[new Date().toLocaleDateString('sv-SE')] ??= {}), a = (h[idAI] ??= { perintah: 0, baru: 0, cache: 0, keluar: 0 });
    a.perintah += 1; a.baru += baru; a.cache += cache; a.keluar += keluar;
    for (const lama of Object.keys(pakai).sort().slice(0, -MAKS_HARI)) delete pakai[lama];
    tulisAman(berkasPakai, pakai);
  }

  function siarkan(proyek, jenis, isi) {
    for (const res of pendengar.get(proyek) ?? []) res.write(`event: ${jenis}\ndata: ${JSON.stringify(isi)}\n\n`);
  }
  function ambilRuang(proyek, id) {
    const kunci = `${proyek}/${id}`;
    if (!ruang.has(kunci)) {
      ruang.set(kunci, new Ruang(path.join(data, proyek, `${id}.json`), (jenis, isi) => siarkan(proyek, jenis, { ai: id, ...isi }), {
        lampiran, token: (...t) => catatToken(id, ...t),
        // Digabung dulu, karena tugas berikutnya di antrean bisa bergantung pada hasil ini.
        async usai(lancar, bereskan) { if (!tutup) await gabungOtomatis(proyek, lancar ? bereskan : null); if (lancar && !tutup) antreBerikut(proyek, id); },
      }));
    }
    return ruang.get(kunci);
  }

  const mampu = new Map();
  const sibuk = (id) => [...ruang].some(([k, r]) => k.endsWith(`/${id}`) && Boolean(r.kerja || r.samping.kerja));
  fs.mkdirSync(data, { recursive: true });
  const layanan = buatLayanan({ daftarAI, data, sibuk, simpan: () => simpanAI?.(daftarAI), berubah: (id) => { for (const k of mampu.keys()) if (k.startsWith(`${id}|`)) mampu.delete(k); }, ...opsiLayanan });
  const cekSiap = (ai) => { if (layanan.diproses(ai.id)) throw new Galat(409, `${ai.nama} masih dipasang atau sedang masuk. Tunggu sampai selesai`); };
  function ambilKemampuan(folder, ai) {
    const kunci = `${ai.id}|${folder}`, lama = mampu.get(kunci);
    if (lama && Date.now() - lama.waktu < 10 * 60e3) return lama.janji;
    const janji = kemampuan(ai, folder).catch((e) => { mampu.delete(kunci); throw new Galat(502, e.message); });
    mampu.set(kunci, { waktu: Date.now(), janji });
    return janji;
  }

  const tertahan = new Map(); // tugas selesai yang tidak bisa digabung: { sebab, bentrok: [berkas] }
  const sudahGabung = new Map(); // git tidak perlu ditanya terus; selama folder tugas masih ada, isinya bisa berubah lagi
  function digabung(hub, t) {
    const kunci = `${hub.root}|${t.branch}`;
    if (!(Date.now() < sudahGabung.get(kunci))) {
      if (hub.pakaiGit() && !hub.sudahDigabung(t)) return false;
      sudahGabung.set(kunci, fs.existsSync(hub.folder(t)) ? Date.now() + 10_000 : Infinity);
    }
    return true;
  }
  function papan(proyek) {
    const hub = new Hub(path.join(dasar, proyek)), semua = hub.bacaTugas();
    const belum = new Set(semua.filter((t) => t.status !== 'selesai').map((t) => t.id));
    return {
      tugas: semua.map((t) => {
        const { id, judul, tujuan, kriteria, status, oleh, hasil, butuh, area } = t;
        return { id, judul, tujuan, kriteria, status, oleh, hasil, butuh, area, menunggu: butuh.filter((b) => belum.has(b)), ...(status === 'selesai' ? { digabung: digabung(hub, t), tertahan: tertahan.get(`${proyek}/${id}`) ?? null } : {}) };
      }),
      keputusan: hub.bacaKeputusan().map((k) => k.baris.slice(2)).reverse(),
    };
  }
  const papanAman = (proyek) => { try { return papan(proyek); } catch (e) { return { galat: e.message, tugas: [], keputusan: [] }; } };
  const siarkanPapan = (proyek) => siarkan(proyek, 'papan', papanAman(proyek));

  // Papan dikirim ulang hanya saat berkas hub berubah.
  const cap = new Map();
  const pantau = setInterval(() => {
    for (const [proyek, set] of pendengar) {
      if (!set.size) continue;
      const kini = ['tugas.json', 'keputusan.md'].map((f) => { try { return fs.statSync(path.join(dasar, proyek, '.ai', f)).mtimeMs; } catch { return 0; } }).join();
      if (cap.has(proyek) && cap.get(proyek) !== kini) { siarkanPapan(proyek); gabungOtomatis(proyek); }
      cap.set(proyek, kini);
    }
  }, 1000);

  // Isi kodenya hanya diambil kalau diminta (kode), supaya lembar hasil terbuka ringan.
  function hasil(proyek, id, kode) {
    const hub = new Hub(cekProyek(proyek)), t = hub.bacaTugas().find((x) => x.id === id);
    if (!t) throw new Galat(404, 'Tugas tidak ditemukan');
    const folder = hub.folder(t), di = (tempat, ...a) => execFileSync('git', ['-C', tempat, ...a], { encoding: 'utf8', windowsHide: true, maxBuffer: 20e6 }), git = (...a) => di(folder, ...a);
    const jawab = { id, judul: t.judul, oleh: t.oleh ?? null, hasil: t.hasil ?? '', branch: t.branch ?? null, utama: hub.gitCoba('symbolic-ref', '--short', 'HEAD'), folder: null, diff: '', berkas: 0, digabung: digabung(hub, t), tertahan: tertahan.get(`${proyek}/${id}`) ?? null };
    const ada = Boolean(t.branch) && fs.existsSync(folder), pakaiCatatan = jawab.digabung && t.gabung && [t.gabung.dari, t.gabung.ke].every((h) => /^[0-9a-f]{40,64}$/.test(h));
    if (ada) Object.assign(jawab, { folder: folder.replace(/\\/g, '/'), diabaikan: diabaikan(hub, folder) });
    if (!ada && !pakaiCatatan) return jawab;
    const rentang = pakaiCatatan ? [t.gabung.dari, t.gabung.ke] : [git('merge-base', 'HEAD', hub.git('rev-parse', 'HEAD')).trim()];
    const banding = (...a) => di(pakaiCatatan ? hub.root : folder, 'diff', '--no-color', '--no-ext-diff', ...a, ...rentang);
    const lepas = pakaiCatatan ? [] : git('ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean);
    jawab.berkas = banding('--name-only', '-z').split('\0').filter(Boolean).length + lepas.length;
    if (!kode) return jawab;
    let diff = banding();
    if (diff && !diff.endsWith('\n')) diff += '\n';
    for (const f of lepas) {
      const lengkap = path.join(folder, f), tautan = fs.lstatSync(lengkap).isSymbolicLink();
      const isi = tautan ? Buffer.from(`(tautan ke ${fs.readlinkSync(lengkap)})`) : fs.readFileSync(lengkap);
      diff += `diff --git a/${f} b/${f}\nfile baru\n${isi.includes(0) ? '(berkas biner)' : isi.toString('utf8').trimEnd().split(/\r?\n/).map((b) => `+${b}`).join('\n')}\n`;
    }
    return { ...jawab, diff: diff.length > 200_000 ? `${diff.slice(0, 200_000)}\n(terpotong, buka folder tugas untuk melihat semuanya)` : diff };
  }

  // Berkas yang diabaikan git ikut hilang saat folder tugas dihapus. Salinan yang masih sama dengan folder utama tidak dihitung.
  function diabaikan(hub, folder) {
    const salin = JSON.parse(fs.readFileSync(hub.berkas('config.json'), 'utf8')).salin ?? [];
    const sama = (f) => {
      if (!salin.includes(f)) return false;
      const asal = path.join(hub.root, f), kini = path.join(folder, f);
      return fs.statSync(kini).isDirectory() || (fs.existsSync(asal) && fs.readFileSync(asal).equals(fs.readFileSync(kini)));
    };
    return execFileSync('git', ['-C', folder, 'status', '--porcelain', '--ignored', '-z'], { encoding: 'utf8', windowsHide: true, maxBuffer: 20e6 })
      .split('\0').filter((b) => b.startsWith('!! ')).map((b) => b.slice(3).replace(/\/$/, '')).filter((f) => !sama(f));
  }

  // Diperiksa di sini supaya AI tidak dipanggil untuk tugas yang belum bisa dimulai.
  function siapkanTugas(proyek, idAI, tugas) {
    const hub = new Hub(path.join(dasar, proyek)), semua = hub.bacaTugas(), t = semua.find((x) => x.id === tugas);
    if (!t || t.status === 'selesai') throw new Galat(409, 'Tugas ini sudah selesai atau tidak ada');
    const halangan = hub.halangan(t, semua);
    if (halangan) throw new Galat(409, `${kapital(halangan).replace('Minta user menggabungkannya dulu', 'Gabungkan dulu lewat Lihat hasil')}.`);
    // Status di tugas.json baru berubah setelah AI mengambilnya, jadi cek juga yang baru saja diperintah atau diantrekan.
    for (const a of daftarAI) {
      const r = ambilRuang(proyek, a.id);
      if (r.tugas === tugas) throw new Galat(409, `Tugas ${tugas} masih dikerjakan ${a.nama}. Hentikan dulu`);
      if (r.data.antre.some((x) => x.tugas === tugas)) throw new Galat(409, `Tugas ${tugas} sudah ada di antrean ${a.nama}`);
    }
    const milikLain = t.status === 'dikerjakan' && t.oleh !== idAI;
    return {
      teks: milikLain ? `ambil alih tugas ${tugas}` : t.status === 'dikerjakan' ? `lanjutkan tugas ${tugas}` : `kerjakan tugas ${tugas}`,
      baru: t.status === 'siap' || milikLain, // sesi baru: konteks tugas lain tidak ikut dibayar
    };
  }
  function mulai(proyek, idAI, { teks, model, effort, mode, tugas, gambar }) {
    const r = ambilRuang(proyek, idAI), siap = tugas ? siapkanTugas(proyek, idAI, tugas) : { teks };
    if (!tugas && SESI_BARU.test(teks)) { r.kosongkan(); setImmediate(antreBerikut, proyek, idAI); return; }
    if (/^\/compact\b/.test(siap.teks) && !r.data.sesi) throw new Galat(409, 'Belum ada percakapan untuk diringkas');
    if (siap.baru) r.kosongkan();
    r.mulai({ ai: cekAI(idAI), proyek: path.join(dasar, proyek), teks: siap.teks, model, effort, mode, tugas, gambar });
  }
  function antreBerikut(proyek, idAI) {
    const r = ambilRuang(proyek, idAI), [depan, ...sisa] = r.data.antre;
    if (!depan || r.kerja) return;
    r.ubahAntre(sisa);
    try { mulai(proyek, idAI, depan); } catch (e) { r.tambah({ jenis: 'galat', teks: `Antrean dilewati: ${e.message}` }); antreBerikut(proyek, idAI); }
  }

  function simpanGambar(daftar) {
    if (!Array.isArray(daftar) || daftar.length > MAKS_GAMBAR) throw new Galat(400, `Maksimal ${MAKS_GAMBAR} gambar`);
    const siap = daftar.map((g) => {
      const { tipe, data: isi } = g ?? {};
      const b = Buffer.from(String(isi ?? ''), 'base64');
      if (!Object.hasOwn(GAMBAR, tipe ?? '') || !GAMBAR[tipe][1](b)) throw new Galat(400, 'Gambar harus PNG, JPG, WebP, atau GIF');
      if (b.length > MAKS_BYTE_GAMBAR) throw new Galat(413, 'Ukuran gambar maksimal 5 MB');
      return [`${crypto.randomUUID()}.${GAMBAR[tipe][0]}`, b];
    });
    fs.mkdirSync(lampiran, { recursive: true });
    for (const [nama, b] of siap) fs.writeFileSync(path.join(lampiran, nama), b);
    return siap.map(([nama]) => nama);
  }

  // Git langsung dari dashboard: menggabungkan hasil tidak perlu memakai token.
  const giliranGit = new Map();
  function denganGit(proyek, id, fn) {
    // Berurutan per proyek: dua AI bisa selesai bersamaan.
    const kerja = (giliranGit.get(proyek) ?? Promise.resolve()).then(() => kerjaGit(proyek, id, fn));
    giliranGit.set(proyek, kerja.catch(() => {}));
    return kerja;
  }
  async function kerjaGit(proyek, id, fn) {
    const hub = new Hub(cekProyek(proyek)), t = hub.bacaTugas().find((x) => x.id === id);
    if (!t || t.status !== 'selesai') throw new Galat(409, 'Tugas ini belum selesai');
    if (!/^tugas\/[a-z0-9-]+$/.test(t.branch ?? '')) throw new Galat(409, 'Tugas ini tidak punya branch');
    const git = async (folder, ...a) => {
      try { return (await jalan('git', ['-C', folder, '-c', 'core.longpaths=true', ...a], { windowsHide: true, maxBuffer: 20e6 })).stdout.trim(); } catch (e) { throw new Galat(409, (e.stderr || e.stdout || e.message).trim().slice(-600)); }
    };
    try { return await fn({ hub, t, folder: hub.folder(t), git }); } finally { siarkanPapan(proyek); }
  }

  const pemegang = (proyek, id) => daftarAI.find((a) => ambilRuang(proyek, a.id).tugas === id);
  const tengahGabung = (folder) => { try { execFileSync('git', ['-C', folder, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'], { windowsHide: true, stdio: 'ignore' }); return true; } catch { return false; } };

  // Simpan pekerjaan di folder tugas sebagai commit di branch-nya sendiri.
  async function simpanKerja({ hub, t, folder, git }) {
    if (!fs.existsSync(folder) || !(await git(folder, 'status', '--porcelain') || tengahGabung(folder))) return;
    const baru = (await git(folder, 'ls-files', '--others', '--exclude-standard', '-z')).split('\0');
    const salin = JSON.parse(fs.readFileSync(hub.berkas('config.json'), 'utf8')).salin ?? [];
    // Salinan .env atau vendor tidak boleh ikut ter-commit.
    const bocor = salin.find((s) => baru.some((f) => f === s || f.startsWith(`${s}/`)));
    if (bocor) throw new Galat(409, `${bocor} belum diabaikan git di proyek ini. Tambahkan ke .gitignore dulu supaya tidak ikut ter-commit`);
    await git(folder, 'add', '-A');
    await git(folder, 'commit', '-m', tengahGabung(folder) ? `Bereskan bentrok tugas ${t.id}` : t.judul);
  }

  // Daftar berkas bentrok disimpan di luar git, supaya tetap diperiksa walau AI menjalankan add atau commit sendiri.
  // polos: berkas tanpa tanda bentrok, yaitu biner atau dihapus di salah satu sisi.
  const bacaBentrok = (folder) => { try { return JSON.parse(fs.readFileSync(`${folder}.bentrok`, 'utf8')); } catch { return null; } };
  async function catatBentrok(folder, git) {
    const berkas = (await git(folder, 'diff', '--name-only', '--diff-filter=U', '-z')).split('\0').filter(Boolean);
    const polos = berkas.filter((f) => { try { return !/^<{7} /m.test(fs.readFileSync(path.join(folder, f), 'latin1')); } catch { return true; } });
    fs.writeFileSync(`${folder}.bentrok`, JSON.stringify({ berkas, polos }));
  }

  // Masukkan branch tugas ke branch utama. Kalau bentrok, branch utama dikembalikan seperti semula.
  const gabungkan = (proyek, id, { otomatis = false, dibereskan = false, yakin = false } = {}) => denganGit(proyek, id, async (alat) => {
    const { hub, t, folder, git } = alat, kunci = `${proyek}/${id}`;
    if (otomatis && digabung(hub, t)) { tertahan.delete(kunci); return { pesan: '' }; }
    try {
      const a = pemegang(proyek, id);
      if (a) throw new Galat(409, `Tugas ${id} masih dikerjakan ${a.nama}`);
      const utama = hub.gitCoba('symbolic-ref', '--short', 'HEAD');
      if (!utama) throw new Galat(409, 'Folder utama tidak sedang berada di sebuah branch');
      if (otomatis && t.asal && t.asal !== utama) throw new Galat(409, `Tugas ini dimulai dari branch ${t.asal}, sedangkan folder utama sekarang di ${utama}`);
      if (otomatis && t.gabung && hub.gitCoba('merge-base', '--is-ancestor', String(t.gabung.ke), 'HEAD') === null) throw new Galat(409, 'Hasil ini pernah digabung, tetapi branch utama sudah tidak memuatnya. Kalau memang kamu batalkan, biarkan saja');
      if (tengahGabung(hub.root)) throw new Galat(409, 'Folder utama masih di tengah penggabungan lain. Selesaikan dulu di sana');
      if (fs.existsSync(folder)) {
        const di = (await git(folder, 'rev-parse', '--abbrev-ref', 'HEAD')).trim();
        if (di !== t.branch) throw new Galat(409, `Folder tugas ini tidak sedang di branch ${t.branch}, jadi sebagian commit bisa tertinggal. Pindahkan dulu commit-nya ke branch itu`);
        if (tengahGabung(folder) && !bacaBentrok(folder)) await catatBentrok(folder, git);
        const c = bacaBentrok(folder);
        if (c) {
          const isi = (f) => { try { return fs.readFileSync(path.join(folder, f), 'latin1'); } catch { return ''; } };
          const sisa = c.berkas.filter((f) => /^(<{7}|\|{7}|>{7})/m.test(isi(f)));
          if (sisa.length || !dibereskan) throw Object.assign(new Galat(409, `Bentroknya belum selesai dibereskan di: ${(sisa.length ? sisa : c.berkas).join(', ')}`), { bentrok: sisa.length ? sisa : c.berkas });
          // Tidak ada tanda yang bisa diperiksa, jadi pilihan AI harus dilihat user dulu.
          const ragu = c.berkas.filter((f) => c.polos.includes(f) || /^={7}\r?$/m.test(isi(f)));
          if (ragu.length && !yakin) throw Object.assign(new Galat(409, `Hasil pemberesan perlu kamu periksa di: ${ragu.join(', ')}`), { bentrok: ragu, periksa: true });
        }
      }
      await simpanKerja(alat);
      const dari = await git(hub.root, 'rev-parse', 'HEAD');
      try { await git(hub.root, 'merge', '--no-edit', t.branch); } catch (e) {
        const bentrok = (hub.gitCoba('diff', '--name-only', '--diff-filter=U', '-z') ?? '').split('\0').filter(Boolean);
        if (tengahGabung(hub.root)) await git(hub.root, 'merge', '--abort');
        if (bentrok.length) throw Object.assign(new Galat(409, `Bentrok dengan ${utama} di: ${bentrok.join(', ')}. Branch utama tidak berubah`), { bentrok });
        if (/would be overwritten/.test(e.message)) throw new Galat(409, 'Ada perubahan yang belum di-commit di folder utama pada berkas yang sama. Commit dulu, lalu coba lagi');
        throw e;
      }
      const ke = await git(hub.root, 'rev-parse', 'HEAD');
      if (ke !== dari) hub.catatGabung(id, dari, ke);
      tertahan.delete(kunci);
      fs.rmSync(`${folder}.bentrok`, { force: true });
      return { pesan: `Tugas ${id} sudah masuk ke ${utama}.` };
    } catch (e) {
      const lama = tertahan.get(kunci);
      if (!pemegang(proyek, id)) tertahan.set(kunci, { sebab: e.message, bentrok: e.bentrok ?? [], periksa: Boolean(e.periksa) });
      if (otomatis && lama?.sebab !== e.message) siarkan(proyek, 'gabung', { id, pesan: `Tugas ${id}: ${e.message}.`, bentrok: Boolean(e.bentrok) });
      throw e;
    }
  });

  // Tugas yang selesai langsung digabung. Yang bentrok menunggu persetujuan user di papan.
  const putaran = new Map(); // satu putaran per proyek; permintaan yang datang di tengahnya diulang sekali
  function gabungOtomatis(proyek, dibereskan = null) {
    let s = putaran.get(proyek);
    if (s) { s.lagi = true; if (dibereskan) s.beres.add(dibereskan); return s.janji; }
    putaran.set(proyek, s = { lagi: false, beres: new Set(dibereskan ? [dibereskan] : []) });
    s.janji = (async () => { do { s.lagi = false; await gabungSemua(proyek, s.beres); } while (s.lagi && !tutup); putaran.delete(proyek); })();
    return s.janji;
  }
  async function gabungSemua(proyek, beres) {
    try {
      const hub = new Hub(path.join(dasar, proyek));
      if (!hub.pakaiGit()) return;
      const siap = hub.bacaTugas().filter((t) => t.status === 'selesai' && t.branch && !digabung(hub, t)).sort((a, b) => String(a.selesai).localeCompare(String(b.selesai)));
      for (const t of siap) {
        if (tutup) return;
        if (pemegang(proyek, t.id) || (!beres.has(t.id) && tertahan.get(`${proyek}/${t.id}`)?.bentrok.length)) continue;
        try {
          const { pesan } = await gabungkan(proyek, t.id, { otomatis: true, dibereskan: beres.delete(t.id) });
          if (pesan) siarkan(proyek, 'gabung', { id: t.id, pesan, bentrok: false });
        } catch { /* sebabnya sudah dicatat di tertahan */ }
      }
    } catch { /* berkas hub rusak: papan sudah menampilkan galatnya */ }
  }

  // Nama yang salah ditolak CLI; di sini cukup dipastikan tidak bisa menyelipkan opsi lain.
  function cekPilihan(model, effort, mode) {
    if (mode !== undefined && !['auto', 'plan', 'manual'].includes(mode)) throw new Galat(400, 'Mode tidak dikenal');
    if (model && !/^\w[\w.:[\]-]{0,80}$/.test(model)) throw new Galat(400, 'Model tidak dikenal');
    if (effort && !/^[a-z]{2,12}$/.test(effort)) throw new Galat(400, 'Effort tidak dikenal');
  }

  const aksi = {
    tambahAI: ({ asal, akun }) => layanan.tambah({ asal, akun }),
    lepasAI: ({ ai }) => layanan.lepas({ ai }),
    pasangAI: ({ ai }) => layanan.pasang({ ai }),
    masukAI: ({ ai, cara }) => layanan.masuk({ ai, cara }),
    kodeMasuk: ({ ai, kode }) => layanan.kodeMasuk({ ai, kode }),
    batalProses: ({ ai }) => layanan.batalProses({ ai }),
    periksaAI: ({ ai }) => layanan.periksaLagi({ ai }),
    // Jalan sendiri di samping pekerjaan utama, jadi tidak pernah masuk antrean.
    samping({ proyek, ai: idAI, teks, model, effort }) {
      const folder = cekProyek(proyek), ai = cekAI(idAI), r = ambilRuang(proyek, idAI);
      cekPilihan(model, effort); cekSiap(ai);
      const soal = typeof teks === 'string' ? teks.replace(SAMPING, '').trim() : '';
      if (!soal) throw new Galat(400, 'Tulis pertanyaannya, misalnya: /btw apa isi folder tests?');
      if (r.samping.kerja) throw new Galat(409, 'Pertanyaan sampingan sebelumnya masih dijawab');
      r.tanyaSamping({ ai, proyek: folder, teks: soal, model, effort });
    },
    hentiSamping({ proyek, ai }) { cekProyek(proyek); ambilRuang(proyek, cekAI(ai).id).samping.kerja?.henti(); },
    bersihkanSamping({ proyek, ai }) { cekProyek(proyek); ambilRuang(proyek, cekAI(ai).id).kosongkanSamping(); },
    perintah({ proyek, ai: idAI, teks, model, effort, mode, tugas, gambar = [], antre }) {
      if (!tugas && typeof teks === 'string' && SAMPING.test(teks.trim())) { aksi.samping({ proyek, ai: idAI, teks: teks.trim(), model, effort }); return {}; }
      cekProyek(proyek);
      const ai = cekAI(idAI), r = ambilRuang(proyek, idAI);
      if (r.kerja && !antre) throw new Galat(409, `${ai.nama} masih bekerja. Tunggu selesai atau hentikan dulu`);
      cekPilihan(model, effort, mode); cekSiap(ai);
      if (!tugas && (typeof teks !== 'string' || !teks.trim())) throw new Galat(400, 'Perintah masih kosong');
      if (tugas) siapkanTugas(proyek, idAI, tugas);
      const isi = { teks: tugas ? undefined : teks.trim(), model, effort, mode, tugas, gambar: gambar.length && !SESI_BARU.test(teks?.trim() ?? '') ? simpanGambar(gambar) : [] };
      if (!r.kerja) { mulai(proyek, idAI, isi); return {}; }
      if (r.data.antre.length >= 20) throw new Galat(409, 'Antrean sudah penuh (20)');
      r.ubahAntre([...r.data.antre, { no: Math.max(0, ...r.data.antre.map((x) => x.no)) + 1, ...isi }]);
      return { antre: true };
    },
    hapusAntre({ proyek, ai, no }) { cekProyek(proyek); const r = ambilRuang(proyek, cekAI(ai).id); r.ubahAntre(r.data.antre.filter((x) => x.no !== no)); },
    lanjutAntre({ proyek, ai }) { cekProyek(proyek); antreBerikut(proyek, cekAI(ai).id); },
    henti({ proyek, ai }) { cekProyek(proyek); ambilRuang(proyek, cekAI(ai).id).kerja?.henti(); },
    izin({ proyek, ai, id, putusan }) {
      cekProyek(proyek);
      if (!['sekali', 'terus', 'tolak'].includes(putusan)) throw new Galat(400, 'Putusan tidak dikenal');
      const r = ambilRuang(proyek, cekAI(ai).id);
      if (!r.kerja?.izin(id, putusan)) throw new Galat(409, 'Permintaan izin ini sudah tidak berlaku');
      r.ubahIzin(id, putusan === 'tolak' ? 'ditolak' : 'diizinkan');
    },
    baru({ proyek, ai }) {
      cekProyek(proyek);
      const r = ambilRuang(proyek, cekAI(ai).id);
      if (r.kerja) throw new Galat(409, 'AI ini masih bekerja');
      r.kosongkan();
    },
    bukaRiwayat({ proyek, ai, id }) {
      cekProyek(proyek);
      const r = ambilRuang(proyek, cekAI(ai).id);
      if (r.kerja) throw new Galat(409, 'AI ini masih bekerja');
      r.bukaRiwayat(id);
    },
    buatTugas({ proyek, ...t }) { const hub = new Hub(cekProyek(proyek)); return { pesan: lewatHub(() => hub.buatTugas({ tugas: [t] }, 'user')) }; },
    ubahTugas({ proyek, ...t }) { cekDiam(proyek, t.id); const hub = new Hub(cekProyek(proyek)); return { pesan: lewatHub(() => hub.ubahTugas(t)) }; },
    hapusTugas({ proyek, id }) { cekDiam(proyek, id); const hub = new Hub(cekProyek(proyek)); return { pesan: lewatHub(() => hub.hapusTugas({ id })) }; },
    keputusan({ proyek, teks }) { const hub = new Hub(cekProyek(proyek)); return { pesan: lewatHub(() => hub.catatKeputusan({ teks }, 'user')) }; },
    async pasang({ folder }) {
      if (!folderLain().some((f) => f.nama === folder)) throw new Galat(404, 'Folder tidak ditemukan atau sudah dipasangi hub');
      try { return { laporan: (await jalan(process.execPath, [path.join(sini, 'cli.js'), 'init', path.join(dasar, folder)], { windowsHide: true })).stdout.trim() }; } catch (e) { throw new Galat(409, (e.stderr || e.message).trim()); }
    },
    gabung({ proyek, id, yakin }) { return gabungkan(proyek, id, { dibereskan: true, yakin: yakin === true }); },
    // Disetujui user: branch utama dibawa ke folder tugas, lalu satu AI hanya menyunting berkas yang bentrok.
    async bereskan({ proyek, id, ai: idAI, model, effort, mode }) {
      cekProyek(proyek); cekPilihan(model, effort, mode);
      const ai = cekAI(idAI), r = ambilRuang(proyek, idAI), sibuk = () => { cekSiap(ai); if (r.kerja) throw new Galat(409, `${ai.nama} masih bekerja. Pilih AI lain atau tunggu selesai`); };
      sibuk(); cekDiam(proyek, id);
      const berkas = await denganGit(proyek, id, async (alat) => {
        const { hub, t, folder, git } = alat, utama = hub.gitCoba('symbolic-ref', '--short', 'HEAD');
        if (!utama) throw new Galat(409, 'Folder utama tidak sedang berada di sebuah branch');
        if (!fs.existsSync(folder)) throw new Galat(409, 'Folder tugas ini sudah tidak ada');
        if (!tengahGabung(folder)) {
          await simpanKerja(alat);
          // diff3 ikut menulis isi asalnya, supaya AI tahu sisi mana yang benar-benar mengubah tiap baris.
          try { await git(folder, '-c', 'merge.conflictStyle=diff3', 'merge', '--no-edit', utama); } catch (e) { if (!tengahGabung(folder)) throw e; }
          if (tengahGabung(folder)) await catatBentrok(folder, git); else fs.rmSync(`${folder}.bentrok`, { force: true });
        }
        if (!tengahGabung(folder)) return [];
        if (!bacaBentrok(folder)) await catatBentrok(folder, git);
        const { berkas: sisa, polos } = bacaBentrok(folder);
        sibuk(); cekDiam(proyek, id);
        r.kosongkan();
        r.mulai({ ai, proyek: path.join(dasar, proyek), model, effort, mode: mode === 'plan' ? 'auto' : mode, tugas: id, bereskan: true,
          teks: `Bereskan bentrok tugas ${id} (${t.judul}) di folder ${folder.replace(/\\/g, '/')}. Berkas yang bentrok: ${sisa.join(', ') || 'lihat git status'}. Branch ${utama} sudah dibawa ke folder itu. Tiap bagian yang bentrok berisi: sisi tugas ${id} (<<<<<<<), isi asal (|||||||), lalu sisi ${utama} (======= sampai >>>>>>>). Bandingkan tiap baris dengan isi asal: kalau hanya satu sisi yang mengubahnya, pakai perubahan itu; kalau keduanya mengubah, satukan maksudnya, dan sebutkan pilihanmu di jawaban. ${polos.length ? `Berkas tanpa tanda karena biner atau dihapus di satu sisi: ${polos.join(', ')}; tentukan versi yang dipakai dan jelaskan alasannya. ` : ''}Hapus semua tandanya, lalu jalankan test yang terkait kalau ada. Ubah berkas hanya di folder itu, tanpa mengubah encoding atau menambah BOM. Jangan memanggil ambil_tugas atau selesai_tugas, dan jangan menjalankan git add, commit, merge, atau push: dashboard yang menyelesaikannya.` });
        if (!r.kerja) throw new Galat(409, `${ai.nama} tidak bisa dijalankan. Lihat pesannya di jendela ${ai.nama}`);
        return sisa;
      });
      if (berkas.length || r.kerja) return { pesan: `${ai.nama} sedang membereskan bentrok tugas ${id}.` };
      return gabungkan(proyek, id, { dibereskan: true });
    },
    // Rencana dari AI yang tidak bisa menunggu persetujuan di tengah jalan (Codex dan Copilot).
    setujuRencana({ proyek, ai: idAI, model, effort }) {
      cekProyek(proyek); cekPilihan(model, effort);
      const ai = cekAI(idAI), r = ambilRuang(proyek, idAI), p = r.data.pesan.at(-1);
      cekSiap(ai);
      if (r.kerja) throw new Galat(409, `${ai.nama} masih bekerja`);
      if (p?.jenis !== 'rencana') throw new Galat(409, 'Rencana ini sudah lewat. Tulis perintah baru');
      if (p.tugas) {
        cekDiam(proyek, p.tugas);
        const t = new Hub(path.join(dasar, proyek)).bacaTugas().find((x) => x.id === p.tugas);
        if (!t || t.status === 'selesai' || (t.oleh && t.oleh !== idAI)) throw new Galat(409, `Tugas ${p.tugas} sudah ${t?.status === 'dikerjakan' ? `dipegang ${t.oleh}` : 'selesai atau dihapus'}`);
      }
      r.mulai({ ai, proyek: path.join(dasar, proyek), teks: 'Rencana disetujui. Kerjakan sekarang.', model, effort, mode: 'auto', tugas: p.tugas });
    },
    bersihkan({ proyek, id, tahu = [] }) {
      if (!Array.isArray(tahu)) throw new Galat(400, 'Permintaan tidak sesuai');
      return denganGit(proyek, id, async ({ hub, t, folder, git }) => {
        if (!hub.sudahDigabung(t)) throw new Galat(409, 'Hasil tugas ini belum digabung');
        if (daftarAI.some((a) => ambilRuang(proyek, a.id).tugas === id)) throw new Galat(409, 'Tugas ini masih dikerjakan');
        // Tanpa --force: git menolak bila masih ada pekerjaan yang belum disimpan.
        if (fs.existsSync(folder)) {
          const hilang = diabaikan(hub, folder).filter((f) => !tahu.includes(f));
          if (hilang.length) throw new Galat(409, `Folder ini berisi berkas yang diabaikan git dan akan ikut hilang: ${hilang.slice(0, 8).join(', ')}. Buka lagi Lihat hasil untuk memeriksanya`);
          await git(hub.root, 'worktree', 'remove', folder);
        }
        fs.rmSync(`${folder}.siap`, { force: true }); fs.rmSync(`${folder}.bentrok`, { force: true });
        if (hub.gitCoba('rev-parse', '--verify', `refs/heads/${t.branch}`)) await git(hub.root, 'branch', '-d', t.branch);
        return { pesan: `Folder dan branch tugas ${id} dihapus.` };
      });
    },
  };
  function cekDiam(proyek, id) {
    cekProyek(proyek);
    const a = daftarAI.find((x) => { const r = ambilRuang(proyek, x.id); return r.tugas === id || r.data.antre.some((y) => y.tugas === id); });
    if (a) throw new Galat(409, `Tugas ${id} sedang dipegang ${a.nama}`);
  }

  const server = http.createServer(async (req, res) => {
    const json = (kode, isi) => { res.writeHead(kode, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(isi)); };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    try {
      // Host dicek terhadap DNS rebinding, token terhadap perintah dari situs lain.
      const nyata = server.address().port;
      if (![`127.0.0.1:${nyata}`, `localhost:${nyata}`].includes(req.headers.host)) throw new Galat(403, 'Host ditolak');
      if (['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) && req.url !== '/') throw new Galat(403, 'Asal ditolak');
      const url = new URL(req.url, 'http://lokal'), q = url.searchParams;
      if (req.method === 'GET') {
        if (Object.hasOwn(BERKAS, url.pathname)) {
          const [f, tipe] = BERKAS[url.pathname];
          res.writeHead(200, { 'Content-Type': tipe });
          return res.end(fs.readFileSync(path.join(sini, 'web', f)));
        }
        if (url.pathname === '/api/awal') return json(200, { token, proyek: proyekAda(), folderLain: folderLain(), ai: daftarAI.map((a) => ({ id: a.id, nama: a.nama, jenis: a.jenis, tersedia: Boolean(programAI(a)), ikon: Boolean(layanan.ikon(a.id)) })) });
        if (url.pathname === '/api/layanan') return json(200, layanan.daftar());
        if (url.pathname === '/api/katalog') return json(200, await layanan.katalog());
        if (url.pathname === '/api/ikon') {
          const f = layanan.ikon(q.get('ai'));
          if (!f) throw new Galat(404, 'Ikon tidak ada');
          res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
          return res.end(fs.readFileSync(f));
        }
        if (url.pathname === '/api/hasil') return json(200, hasil(q.get('proyek'), q.get('id'), q.has('kode')));
        if (url.pathname === '/api/kemampuan') { const folder = cekProyek(q.get('proyek')); return json(200, await ambilKemampuan(folder, cekAI(q.get('ai')))); }
        if (url.pathname === '/api/pemakaian') return json(200, pakai);
        if (url.pathname === '/api/riwayat') { cekProyek(q.get('proyek')); return json(200, ambilRuang(q.get('proyek'), cekAI(q.get('ai')).id).riwayat()); }
        if (url.pathname === '/api/gambar') {
          const nama = q.get('nama') ?? '', f = path.join(lampiran, nama);
          if (!/^[0-9a-f-]{36}\.(png|jpg|webp|gif)$/.test(nama) || !fs.existsSync(f)) throw new Galat(404, 'Gambar tidak ada');
          res.writeHead(200, { 'Content-Type': tipeGambar(nama) });
          return res.end(fs.readFileSync(f));
        }
        if (url.pathname === '/api/arus') {
          const nama = q.get('proyek');
          cekProyek(nama);
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write(`retry: 2000\nevent: awal\ndata: ${JSON.stringify({ papan: papanAman(nama), ruang: Object.fromEntries(daftarAI.map((a) => [a.id, ambilRuang(nama, a.id).ringkas()])) })}\n\n`);
          if (!pendengar.has(nama)) pendengar.set(nama, new Set());
          pendengar.get(nama).add(res);
          if (!putaran.has(nama)) gabungOtomatis(nama);
          req.on('close', () => pendengar.get(nama).delete(res));
          return undefined;
        }
      }
      const nama = url.pathname.match(/^\/api\/(\w+)$/)?.[1];
      if (req.method === 'POST' && Object.hasOwn(aksi, nama ?? '')) {
        if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) throw new Galat(403, 'Permintaan dari situs lain ditolak');
        if (req.headers['x-ai-hub'] !== token) throw new Galat(403, 'Halaman ini kedaluwarsa, muat ulang');
        const maks = nama === 'perintah' ? 28e6 : 200_000, potongan = [];
        let besar = 0;
        for await (const b of req) { besar += b.length; if (besar > maks) throw new Galat(413, 'Perintah terlalu panjang'); potongan.push(b); }
        let badan;
        try { badan = JSON.parse(Buffer.concat(potongan).toString('utf8')); } catch { throw new Galat(400, 'Permintaan rusak'); }
        return json(200, { ok: true, ...(await aksi[nama](badan ?? {})) });
      }
      throw new Galat(404, 'Tidak ada');
    } catch (e) {
      if (res.headersSent) return res.end();
      if (e instanceof TypeError) return json(400, { galat: 'Permintaan tidak sesuai' });
      return json(Number.isInteger(e.kode) ? e.kode : 500, { galat: e.message });
    }
  });

  // Bawaan Node (5 detik) memutus koneksi tepat saat dipakai lagi ketika komputer sedang sibuk.
  server.keepAliveTimeout = 120e3;
  return {
    server, token,
    mulai: () => new Promise((ok, gagal) => { server.once('error', gagal); server.listen(port, '127.0.0.1', () => { layanan.bersihkan(); ok(server.address().port); }); }),
    tutup() {
      tutup = true;
      clearInterval(pantau);
      layanan.tutup(); hentikanTanya();
      for (const r of ruang.values()) { for (const k of [r.kerja, r.samping.kerja]) (k?.hentiPaksa ?? k?.henti)?.(); r.tulis(); }
      for (const set of pendengar.values()) for (const res of set) res.end();
      return new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
    },
  };
}

export function bacaConfig() {
  const f = path.join(sini, 'config.json');
  if (!fs.existsSync(f)) {
    fs.writeFileSync(f, `${JSON.stringify({ port: 4747, dasar: path.dirname(sini), ai: daftarBawaan() }, null, 2)}\n`);
  }
  return { ...JSON.parse(fs.readFileSync(f, 'utf8')), data: path.join(sini, 'data'), simpanAI: (ai) => tulisAman(f, { ...JSON.parse(fs.readFileSync(f, 'utf8')), ai }, 2) };
}
