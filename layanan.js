// Memasang CLI, masuk ke akun, dan menambah AI lewat dashboard. Kata sandi tidak pernah lewat sini:
// proses masuk selalu dijalankan CLI resminya dan diselesaikan user di browser.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pakaiACP, sambung } from './acp.js';
import { PAKET, bertanya, hapusPohon, kunciAlat, lingkungan, programAI, rumah, satuBaris, tempat, wajibProgram } from './umum.js';

// Daftar resmi AI yang mendukung Agent Client Protocol.
const KATALOG = 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json';
const SUDAH_ADA = new Set(['claude-acp', 'codex-acp', 'github-copilot-cli']);
const UTAMA = ['antigravity-acp', 'gemini', 'grok-build', 'qwen-code', 'kimi-code', 'opencode', 'mistral-vibe'];
const MESIN = `${{ win32: 'windows', darwin: 'darwin', linux: 'linux' }[process.platform]}-${{ x64: 'x86_64', arm64: 'aarch64' }[process.arch]}`;
const ID = /^[a-z0-9][a-z0-9-]{0,40}$/, NAMA_PAKET = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/, VERSI = /^[\w.+-]{1,60}$/;
const BATAS_UNDUH = 1.5e9, LAMA_KEADAAN = 10 * 60e3, BATAS_MASUK = 10 * 60e3;
// Kunci API di komputer dipakai CLI-nya tanpa bertanya dan bisa ditagih, jadi disebutkan di dashboard.
const KUNCI = { gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], 'grok-build': ['XAI_API_KEY'], 'mistral-vibe': ['MISTRAL_API_KEY'], 'kimi-code': ['KIMI_API_KEY', 'MOONSHOT_API_KEY'], 'qwen-code': ['OPENAI_API_KEY', 'DASHSCOPE_API_KEY'], claude: ['ANTHROPIC_API_KEY'] };
const teksSaja = (a) => Array.isArray(a) && a.every((x) => typeof x === 'string');

class Galat extends Error { constructor(kode, pesan) { super(pesan); this.kode = kode; } }

function cariNpm() {
  const d = path.dirname(process.execPath);
  const f = [path.join(d, 'node_modules', 'npm', 'bin', 'npm-cli.js'), path.join(d, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'), process.env.npm_execpath].find((x) => x && /npm-cli\.js$/.test(x) && fs.existsSync(x));
  if (!f) throw new Error('npm tidak ditemukan. Pasang Node.js dari nodejs.org, lalu nyalakan ulang dashboard.');
  return f;
}

// sibuk(id): AI ini sedang bekerja. berubah(id): kemampuannya perlu ditanyakan ulang.
export function buatLayanan({ daftarAI, data, simpan = () => {}, sibuk = () => false, berubah = () => {}, npm, katalog: alamat = KATALOG }) {
  const proses = new Map(), keadaan = new Map();
  let katalog = null;
  const cari = (id) => daftarAI.find((a) => a.id === id) ?? (() => { throw new Galat(404, 'AI tidak dikenal'); })();
  const folderAlat = (ai) => path.join(tempat.alat, kunciAlat(ai));
  const jalan = (id) => { const p = proses.get(id); return p && !p.usai ? p : null; };
  const mulai = (ai, jenis, teks) => {
    if (jalan(ai.id)) throw new Galat(409, `${ai.nama} masih diproses`);
    const p = { jenis, teks, mulai: Date.now() };
    proses.set(ai.id, p);
    return p;
  };
  const lupakan = (id) => { keadaan.delete(id); berubah(id); };

  function jalankanCLI(p, program, arg, opsi, keluaran = () => {}) {
    return new Promise((ok, gagal) => {
      const anak = spawn(program, arg, { windowsHide: true, ...opsi });
      let akhir = '';
      p.anak = anak; bertanya.add(anak);
      const terima = (d) => { akhir = (akhir + d).slice(-4000); keluaran(akhir); };
      anak.stdin.on('error', () => {});
      anak.stdout.setEncoding('utf8').on('data', terima); anak.stderr.setEncoding('utf8').on('data', terima);
      anak.on('error', (e) => { bertanya.delete(anak); gagal(e); });
      anak.on('close', (kode) => { p.anak = null; bertanya.delete(anak); if (p.batal) gagal(new Error('Dibatalkan.')); else ok({ kode, akhir }); });
    });
  }

  /* Keadaan: terpasang dan sudah masuk atau belum. masuk = null kalau CLI-nya tidak bisa ditanya. */
  async function periksa(ai) {
    if (pakaiACP(ai)) {
      const s = sambung(ai, data, []), batas = setTimeout(() => hapusPohon(s.p), 30_000);
      let cara = [];
      // Kunci API tidak diminta di dashboard; itu diatur lewat variabel lingkungan.
      const rapi = () => { const akun = cara.filter((c) => !/api.?key|vertex|gateway|agent-platform/i.test(`${c.id} ${c.name}`)); return (akun.length ? akun : cara).map((c) => ({ id: String(c.id), nama: satuBaris(c.name, 60), ket: satuBaris(c.description, 140) })); };
      try {
        cara = (await s.mulai({ auth: { terminal: true }, _meta: { 'terminal-auth': true } })).authMethods ?? [];
        await s.minta('session/new', { cwd: data, mcpServers: [] });
        return { masuk: true, cara: rapi() };
      } catch (e) {
        if (!e.belumMasuk) return { masuk: null, galat: satuBaris(e.message, 300) };
        return { masuk: false, cara: rapi() };
      } finally { clearTimeout(batas); hapusPohon(s.p); }
    }
    const { program, awalan } = wajibProgram(ai), p = {}, batas = setTimeout(() => p.anak && hapusPohon(p.anak), 20_000);
    try {
      const { kode, akhir } = await jalankanCLI(p, program, [...awalan, ...(ai.jenis === 'claude' ? ['auth', 'status'] : ['login', 'status'])], { cwd: data, env: lingkungan(ai) }, () => p.anak?.stdin.end());
      if (ai.jenis === 'claude') { const m = akhir.match(/"loggedIn"\s*:\s*(true|false)/); return { masuk: m ? m[1] === 'true' : null }; }
      return { masuk: /not logged in/i.test(akhir) ? false : kode === 0 ? true : null };
    } finally { clearTimeout(batas); }
  }
  function ambilKeadaan(ai) {
    const lama = keadaan.get(ai.id);
    if (lama && Date.now() - lama.waktu < LAMA_KEADAAN) return lama;
    const k = { waktu: Date.now(), isi: null };
    keadaan.set(ai.id, k);
    k.janji = periksa(ai).catch((e) => ({ masuk: null, galat: satuBaris(e.message, 300) })).then((isi) => { k.isi = isi; });
    return k;
  }

  /* Pasang */
  async function unduh(p, sumber, folder) {
    if (!/^https:/.test(sumber.archive) && alamat === KATALOG) throw new Error('Alamat unduhan tidak aman');
    const nama = path.basename(new URL(sumber.archive).pathname), berkas = path.join(folder, nama), putus = new AbortController();
    p.putus = putus;
    const r = await fetch(sumber.archive, { signal: putus.signal });
    if (!r.ok) throw new Error(`Unduhan gagal (${r.status})`);
    const besar = Number(r.headers.get('content-length')) || 0, sidik = crypto.createHash('sha256');
    let turun = 0;
    await pipeline(Readable.fromWeb(r.body), async function* (alir) {
      for await (const b of alir) {
        turun += b.length;
        if (turun > BATAS_UNDUH) throw new Error('Unduhan terlalu besar');
        sidik.update(b);
        p.teks = `Mengunduh ${Math.round(turun / 1e6)}${besar ? ` dari ${Math.round(besar / 1e6)}` : ''} MB`; p.persen = besar ? Math.round((turun / besar) * 100) : null;
        yield b;
      }
    }, fs.createWriteStream(berkas));
    p.putus = null; p.persen = null;
    if (sidik.digest('hex') !== sumber.sha256) throw new Error('Berkas yang diunduh tidak cocok dengan sidik jari resminya, jadi tidak dipasang');
    if (/\.(zip|tar\.gz|tgz|tar\.bz2)$/.test(nama)) {
      p.teks = 'Membuka arsip';
      const zip = /\.zip$/.test(nama), windows = process.platform === 'win32';
      // tar bawaan Windows dan macOS bisa membuka zip; tar di Linux tidak.
      const [program, arg] = zip && process.platform === 'linux' ? ['unzip', ['-q', nama]] : [windows ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', nama]];
      const { kode, akhir } = await jalankanCLI(p, program, arg, { cwd: folder });
      if (kode) throw new Error(`Arsip gagal dibuka. ${satuBaris(akhir, 200)}`);
      fs.rmSync(berkas);
    }
  }
  function pasang({ ai: id }) {
    const ai = cari(id);
    if (sibuk(id)) throw new Galat(409, `${ai.nama} sedang bekerja. Tunggu sampai selesai`);
    if (daftarAI.some((a) => a !== ai && kunciAlat(a) === kunciAlat(ai) && (jalan(a.id) || sibuk(a.id)))) throw new Galat(409, 'CLI ini sedang dipakai akun lain. Tunggu sampai selesai');
    const p = mulai(ai, 'pasang', 'Menyiapkan'), tujuan = folderAlat(ai), baru = path.join(tempat.alat, `.baru-${kunciAlat(ai)}-${crypto.randomUUID().slice(0, 8)}`);
    (async () => {
      let sumber = ai.jenis === 'acp' ? null : { paket: PAKET[ai.jenis], versi: 'latest' };
      if (!sumber) {
        const k = (await ambilKatalog()).find((x) => x.id === ai.asal);
        if (!k) throw new Error('AI ini sudah tidak ada di daftar resmi');
        sumber = k.sumber;
      }
      if (p.batal) throw new Error('Dibatalkan.');
      fs.mkdirSync(baru, { recursive: true });
      if (sumber.paket) {
        p.teks = 'Mengunduh paket resmi dari npm';
        const arg = ['install', '--prefix', baru, '--no-audit', '--no-fund', '--loglevel=error', `${sumber.paket}@${sumber.versi}`];
        const { kode, akhir } = await jalankanCLI(p, process.execPath, [npm ?? cariNpm(), ...arg], { cwd: baru });
        if (kode) throw new Error(`npm gagal memasang. ${satuBaris(akhir.replace(/npm error /g, ''), 300)}`);
      } else await unduh(p, sumber, baru);
      if (p.batal) throw new Error('Dibatalkan.');
      const lama = `${baru}-lama`;
      // Antivirus atau proses yang baru berhenti kadang masih memegang berkasnya.
      const pindah = async (dari, ke) => { for (let i = 0; ; i += 1) try { fs.renameSync(dari, ke); return; } catch (e) { if (i > 20) throw e; await new Promise((ok) => setTimeout(ok, 500)); } };
      if (fs.existsSync(tujuan)) await pindah(tujuan, lama);
      try { await pindah(baru, tujuan); } catch (e) { if (fs.existsSync(lama)) fs.renameSync(lama, tujuan); throw e; }
      try { fs.rmSync(lama, { recursive: true, force: true, maxRetries: 5 }); } catch { /* dibersihkan saat dashboard dinyalakan lagi */ }
      if (ai.jenis === 'acp') {
        delete ai.paket; delete ai.berkas;
        Object.assign(ai, { versi: sumber.versi, arg: sumber.arg, env: sumber.env }, sumber.paket ? { paket: sumber.paket } : { berkas: sumber.berkas });
        if (process.platform !== 'win32' && ai.berkas) fs.chmodSync(path.join(tujuan, ai.berkas), 0o755);
        simpan();
      }
      if (!programAI(ai)) throw new Error('Pemasangan selesai, tetapi programnya tidak ditemukan');
      p.teks = 'Terpasang';
    })().catch((e) => { p.galat = p.batal ? 'Dibatalkan.' : e.message; }).finally(() => {
      try { fs.rmSync(baru, { recursive: true, force: true, maxRetries: 5 }); } catch { /* masih dipegang antivirus; dibersihkan saat dashboard dinyalakan lagi */ }
      p.usai = true;
      for (const a of daftarAI) if (kunciAlat(a) === kunciAlat(ai)) lupakan(a.id);
    });
  }

  /* Masuk */
  const bersih = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07/g, '');
  function bacaPetunjuk(p, mentah) {
    const s = bersih(mentah);
    p.url = s.match(/https:\/\/[^\s"'<>\\]+/)?.[0] ?? p.url;
    p.kode = s.match(/\bcode:?\s+([A-Z0-9]{4}-[A-Z0-9]{4,5})\b/)?.[1] ?? p.kode;
    p.butuhKode = /paste code/i.test(s);
  }
  function terminal(ai, m) {
    const { program, awalan } = wajibProgram(ai), t = m._meta?.['terminal-auth'];
    const [prog, arg] = typeof t?.command === 'string' ? [t.command, t.args ?? []] : [program, [...awalan, ...(ai.arg ?? []), ...(m.args ?? [])]];
    if (!teksSaja(arg)) throw new Error('Cara masuk ini tidak dikenali');
    if (process.platform !== 'win32') return `Jalankan ini di terminal, selesaikan di sana, lalu klik Periksa lagi: ${[prog, ...arg].map((a) => (/^[\w./:@=-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`)).join(' ')}`;
    if ([prog, ...arg].some((a) => /[&|<>^%"!\r\n]/.test(a))) throw new Error('Cara masuk ini harus dijalankan sendiri di terminal');
    spawn('cmd.exe', ['/c', 'start', 'Masuk AI', prog, ...arg], { cwd: rumah, env: { ...lingkungan(ai), ...m.env, ...t?.env }, detached: true, stdio: 'ignore' }).unref();
    return 'Selesaikan di jendela terminal yang terbuka, tutup jendelanya, lalu klik Periksa lagi.';
  }
  function masuk({ ai: id, cara }) {
    const ai = cari(id);
    wajibProgram(ai);
    if (sibuk(id)) throw new Galat(409, `${ai.nama} sedang bekerja. Tunggu sampai selesai`);
    const p = mulai(ai, 'masuk', 'Membuka halaman masuk');
    const batas = setTimeout(() => { p.lewat = true; hentikan(p); }, BATAS_MASUK);
    (async () => {
      if (ai.jenis === 'acp') {
        let catatan = '';
        const s = sambung(ai, data, []);
        p.anak = s.p;
        for (const a of [s.p.stderr, s.p.stdout]) a.on('data', (d) => { catatan = (catatan + d).slice(-8000); if (p.dimulai) bacaPetunjuk(p, catatan); });
        try {
          const semua = (await s.mulai({ auth: { terminal: true }, _meta: { 'terminal-auth': true } })).authMethods ?? [];
          const m = semua.find((x) => x.id === cara) ?? (cara === undefined && semua.length === 1 ? semua[0] : null);
          if (!m) throw new Error(semua.length ? 'Pilih cara masuknya dulu' : `${ai.nama} tidak menyediakan cara masuk dari sini. Masuk lewat CLI-nya di terminal.`);
          if (m.type === 'terminal' || m._meta?.['terminal-auth']) { p.manual = true; p.teks = terminal(ai, m); return; }
          if (m.type === 'env_var') throw new Error(`Isi variabel lingkungan ${(m.vars ?? []).map((v) => v.name).join(', ') || m.name} di komputermu, lalu nyalakan ulang dashboard.`);
          p.teks = 'Selesaikan di browser yang terbuka'; p.dimulai = true; catatan = '';
          await s.minta('authenticate', { methodId: m.id });
        } finally { p.anak = null; hapusPohon(s.p); }
      } else {
        const { program, awalan } = wajibProgram(ai);
        const arg = { claude: ['auth', 'login'], codex: ['login'], copilot: ['login', '--device-code'] }[ai.jenis];
        const { kode, akhir } = await jalankanCLI(p, program, [...awalan, ...arg], { cwd: data, env: lingkungan(ai) }, (s) => { bacaPetunjuk(p, s); if (p.url) p.teks = p.kode ? 'Buka halaman masuk, lalu ketik kode ini' : 'Selesaikan di browser yang terbuka'; });
        if (kode) throw new Error(`Belum berhasil masuk. ${satuBaris(bersih(akhir).replace(/https:\/\/\S+/g, '').split('\n').filter((b) => b.trim()).at(-1), 200)}`);
      }
      p.teks = 'Sudah masuk';
    })().catch((e) => { p.galat = p.lewat ? 'Tidak selesai dalam 10 menit. Coba lagi.' : p.batal ? 'Dibatalkan.' : e.message; }).finally(() => {
      clearTimeout(batas);
      p.usai = true; p.url = p.kode = null; p.butuhKode = false;
      lupakan(id);
    });
  }
  function hentikan(p) { p.batal = true; p.putus?.abort(); if (p.anak) hapusPohon(p.anak); }

  /* Daftar AI yang bisa ditambahkan */
  function sumberCocok(d) {
    if (d.npx) {
      const m = String(d.npx.package).match(/^(.+)@([^@]+)$/), arg = d.npx.args ?? [];
      return m && NAMA_PAKET.test(m[1]) && VERSI.test(m[2]) && teksSaja(arg) ? { paket: m[1], versi: m[2], arg, env: d.npx.env } : null;
    }
    const b = d.binary?.[MESIN];
    // Tanpa sidik jari, isi unduhannya tidak bisa dipastikan.
    if (!b?.sha256 || !teksSaja(b.args ?? []) || !/\.(exe|zip|tar\.gz|tgz|tar\.bz2)$/.test(new URL(b.archive).pathname)) return null;
    const berkas = path.normalize(String(b.cmd));
    return path.isAbsolute(berkas) || berkas.startsWith('..') || /\.(cmd|bat)$/i.test(berkas) ? null : { archive: b.archive, sha256: b.sha256.toLowerCase(), berkas, arg: b.args ?? [], env: b.env };
  }
  async function ambilKatalog() {
    if (katalog && Date.now() - katalog.waktu < 60 * 60e3) return katalog.isi;
    let daftar;
    try {
      const r = await fetch(alamat, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(String(r.status));
      daftar = (await r.json()).agents;
    } catch { throw new Galat(502, 'Daftar AI tidak bisa diambil. Periksa koneksi internet, lalu coba lagi'); }
    const isi = daftar.flatMap((a) => {
      if (!ID.test(a.id) || SUDAH_ADA.has(a.id) || /legacy/i.test(a.name)) return [];
      let sumber;
      try { sumber = sumberCocok(a.distribution ?? {}); } catch { return []; }
      if (!sumber) return [];
      return [{ id: a.id, nama: satuBaris(a.name, 40), ket: satuBaris(a.description, 140), pembuat: satuBaris((a.authors ?? []).join(', '), 60), situs: /^https:\/\//.test(a.website ?? a.repository ?? '') ? a.website ?? a.repository : null, ikon: a.icon, sumber: { ...sumber, versi: sumber.versi ?? a.version } }];
    });
    const urut = (x) => { const i = UTAMA.indexOf(x.id); return i < 0 ? UTAMA.length : i; };
    isi.sort((a, b) => urut(a) - urut(b) || a.nama.localeCompare(b.nama));
    katalog = { waktu: Date.now(), isi };
    return isi;
  }
  async function simpanIkon(k) {
    try {
      const r = await fetch(k.ikon, { signal: AbortSignal.timeout(10_000) }), s = await r.text();
      if (r.ok && s.length < 200_000 && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(s) && !/<script|<foreignObject|javascript:|\son\w+\s*=/i.test(s)) { fs.mkdirSync(tempat.alat, { recursive: true }); fs.writeFileSync(path.join(tempat.alat, `${k.id}.svg`), s); }
    } catch { /* tanpa ikon pun tetap jalan */ }
  }

  return {
    // Sisa pemasangan yang terputus. Dipanggil setelah port didapat, supaya tidak mengganggu dashboard yang sedang berjalan.
    bersihkan() { try { for (const n of fs.readdirSync(tempat.alat)) if (/^\.baru-[a-z0-9-]+$/.test(n)) fs.rmSync(path.join(tempat.alat, n), { recursive: true, force: true }); } catch { /* belum ada */ } },
    ikon(id) { const ai = daftarAI.find((a) => a.id === id && a.jenis === 'acp' && ID.test(a.asal ?? '')), f = ai && path.join(tempat.alat, `${ai.asal}.svg`); return f && fs.existsSync(f) ? f : null; },
    daftar: () => daftarAI.map((ai) => {
      const program = programAI(ai), p = proses.get(ai.id), k = program ? (jalan(ai.id) ? keadaan.get(ai.id) : ambilKeadaan(ai))?.isi : null;
      return {
        id: ai.id, nama: ai.nama, jenis: ai.jenis, versi: ai.versi ?? null, ikon: Boolean(ai.asal && fs.existsSync(path.join(tempat.alat, `${ai.asal}.svg`))), terpasang: Boolean(program), dariSini: Boolean(program) && [program.program, ...program.awalan].some((f) => f.startsWith(tempat.alat + path.sep)),
        masuk: k ? k.masuk : undefined, cara: k?.cara ?? [], kunci: k?.masuk ? KUNCI[kunciAlat(ai)]?.find((n) => process.env[n]) ?? null : null, galat: k?.galat ?? null,
        proses: p ? { jenis: p.jenis, teks: p.teks, persen: p.persen ?? null, url: p.url ?? null, kode: p.kode ?? null, butuhKode: Boolean(p.butuhKode), manual: Boolean(p.manual), galat: p.galat ?? null, usai: Boolean(p.usai), sejak: p.mulai } : null,
      };
    }),
    async katalog() {
      const akun = ['claude', 'codex', 'copilot'].filter((j) => j !== 'copilot' || !daftarAI.some((a) => a.jenis === j)).map((j) => {
        const nama = { claude: 'Claude', codex: 'Codex', copilot: 'Copilot' }[j], lain = daftarAI.some((a) => a.jenis === j);
        return { akun: j, nama: lain ? `Akun ${nama} lain` : nama, ket: lain ? 'Akun terpisah dengan kuota sendiri. CLI yang sudah terpasang dipakai bersama.' : '', pembuat: { claude: 'Anthropic', codex: 'OpenAI', copilot: 'GitHub' }[j], situs: null };
      });
      const lain = (await ambilKatalog()).filter((k) => !daftarAI.some((a) => a.asal === k.id)).map(({ sumber, ikon, ...k }) => ({ ...k, dari: sumber.paket ? 'npm' : new URL(sumber.archive).hostname }));
      return { akun, lain, utama: lain.filter((k) => UTAMA.includes(k.id)).length };
    },
    async tambah({ asal, akun }) {
      if (daftarAI.length >= 12) throw new Galat(409, 'Paling banyak 12 AI');
      let ai;
      if (akun !== undefined) {
        if (!Object.hasOwn(PAKET, akun) || (akun === 'copilot' && daftarAI.some((a) => a.jenis === 'copilot'))) throw new Galat(400, 'Akun ini tidak bisa ditambahkan');
        let n = 1;
        const id = () => (n === 1 ? akun : `${akun}${n}`);
        while (daftarAI.some((a) => a.id === id())) n += 1;
        ai = { id: id(), nama: `${akun[0].toUpperCase()}${akun.slice(1)}${n === 1 ? '' : ` ${n}`}`, jenis: akun, ...(n === 1 ? {} : { config: path.join(rumah, `.${akun}${n}`) }) };
        if (ai.config) fs.mkdirSync(ai.config, { recursive: true });
      } else {
        const k = (await ambilKatalog()).find((x) => x.id === asal);
        if (!k) throw new Galat(404, 'AI ini tidak ada di daftar');
        const id = k.id.replace(/-acp$/, '');
        if (daftarAI.some((a) => a.id === id || a.asal === k.id)) throw new Galat(409, `${k.nama} sudah ditambahkan`);
        ai = { id, nama: k.nama, jenis: 'acp', asal: k.id, versi: k.sumber.versi, arg: k.sumber.arg, env: k.sumber.env, ...(k.sumber.paket ? { paket: k.sumber.paket } : { berkas: k.sumber.berkas }) };
        if (k.ikon) await simpanIkon(k);
        if (daftarAI.some((a) => a.id === id)) throw new Galat(409, `${k.nama} sudah ditambahkan`);
      }
      daftarAI.push(ai); simpan();
      // Akun lain mungkin sedang memasang CLI yang sama.
      if (!programAI(ai) && !daftarAI.some((a) => a !== ai && kunciAlat(a) === kunciAlat(ai) && jalan(a.id))) pasang({ ai: ai.id });
      return { id: ai.id };
    },
    // Percakapan, akun, dan folder pengaturannya tidak disentuh. Hanya CLI yang dipasang dari sini yang ikut dihapus.
    lepas({ ai: id }) {
      const ai = cari(id);
      if (jalan(id)) throw new Galat(409, `${ai.nama} masih diproses. Batalkan dulu`);
      if (sibuk(id)) throw new Galat(409, `${ai.nama} sedang bekerja. Hentikan dulu`);
      if (daftarAI.length === 1) throw new Galat(409, 'Sisakan paling tidak satu AI');
      if (ID.test(kunciAlat(ai)) && !daftarAI.some((a) => a !== ai && kunciAlat(a) === kunciAlat(ai)) && fs.existsSync(folderAlat(ai))) {
        // Dipindah dulu, supaya folder yang masih dipakai tidak terhapus separuh.
        const buang = path.join(tempat.alat, `.baru-hapus-${crypto.randomUUID().slice(0, 8)}`);
        try { fs.renameSync(folderAlat(ai), buang); } catch { throw new Galat(409, `CLI ${ai.nama} masih dipakai. Coba lagi sebentar lagi`); }
        try { fs.rmSync(buang, { recursive: true, force: true, maxRetries: 5 }); fs.rmSync(`${folderAlat(ai)}.svg`, { force: true }); } catch { /* dibersihkan saat dashboard dinyalakan lagi */ }
      }
      daftarAI.splice(daftarAI.indexOf(ai), 1); simpan(); proses.delete(id); keadaan.delete(id);
    },
    pasang, masuk, 
    // Akun yang berbagi CLI ikut menunggu selama CLI-nya diganti.
    diproses: (id) => Boolean(jalan(id)) || daftarAI.some((a) => kunciAlat(a) === kunciAlat(cari(id)) && jalan(a.id)?.jenis === 'pasang'),
    batalProses({ ai: id }) { const p = jalan(id); if (!p) throw new Galat(409, 'Tidak ada yang sedang diproses'); hentikan(p); },
    kodeMasuk({ ai: id, kode }) {
      const p = jalan(id);
      if (!p?.butuhKode || !p.anak || cari(id).jenis === 'acp') throw new Galat(409, 'Kode sudah tidak diperlukan');
      if (typeof kode !== 'string' || !/^[\w#~.%+/=-]{4,2000}$/.test(kode.trim())) throw new Galat(400, 'Kode tidak sesuai');
      p.anak.stdin.write(`${kode.trim()}\n`);
    },
    periksaLagi({ ai: id }) { cari(id); if (jalan(id)) throw new Galat(409, 'Masih diproses'); proses.delete(id); lupakan(id); },
    tutup() { for (const p of proses.values()) if (!p.usai) hentikan(p); },
  };
}
