// Logika hub: semua data ada di <proyek>/.ai, dipakai bersama oleh semua AI.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Batas ukuran (karakter) supaya konteks yang dikirim ke AI tetap kecil.
export const BATAS = { konteks: 4500, judul: 80, tujuan: 600, kriteria: 400, keputusan: 300, hasil: 500 };
const KEPUTUSAN_AKTIF = 15;

const RAHASIA = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(sk-|ghp_|gho_|github_pat_|xai-|AKIA|AIza)[A-Za-z0-9_-]{12,}/,
  /\b(password|passwd|secret|api[_-]?key|token)\s*[:=]\s*(?=\S*\d)\S{8,}/i,
];

const tidur = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const hidup = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

function bersih(nama, nilai, maks) {
  const teks = (typeof nilai === 'string' ? nilai : '').replace(/\s+/g, ' ').trim();
  if (!teks) throw new Error(`${nama} wajib diisi`);
  if (teks.length > maks) throw new Error(`${nama} terlalu panjang (${teks.length}/${maks} karakter), ringkas dulu`);
  if (RAHASIA.some((r) => r.test(teks))) throw new Error(`${nama} tampak berisi password/API key, jangan disimpan di hub`);
  return teks;
}

const idSah = (id) => {
  const s = String(id ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{1,6}$/.test(s)) throw new Error('id tugas harus 1-6 huruf/angka, misalnya B');
  return s;
};

function idBerikut(dipakai) {
  for (let n = 1; ; n++) {
    let id = '';
    for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) id = String.fromCharCode(65 + ((k - 1) % 26)) + id;
    if (!dipakai.has(id)) return id;
  }
}

// "app/Http/**" dan "app/Http/Kernel.php" dianggap bentrok karena satu cabang folder.
const segmen = (p) => p.replace(/\\/g, '/').replace(/^\.?\//, '').split('*')[0].split('/').filter(Boolean).map((s) => s.toLowerCase());
export function areaBentrok(a, b) {
  const x = segmen(a), y = segmen(b);
  return x.slice(0, Math.min(x.length, y.length)).every((s, i) => s === y[i]);
}

export class Hub {
  constructor(root) {
    this.root = path.resolve(root);
    this.dir = path.join(this.root, '.ai');
    this.terkirim = new Set(); // baris yang sudah dikirim ke sesi ini
    this.tugasAktif = null;
    this.perluSalin = null; // folder dependency yang masih harus disalin
  }

  berkas(nama) { return path.join(this.dir, nama); }

  tulis(nama, isi) {
    const tujuan = this.berkas(nama), tmp = `${tujuan}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, isi);
    for (let i = 0; ; i++) {
      try { return fs.renameSync(tmp, tujuan); } catch (e) {
        // Windows menolak rename saat berkas sedang dibaca proses lain
        if (i >= 50 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) { fs.rmSync(tmp, { force: true }); throw e; }
        tidur(20);
      }
    }
  }

  kunci(fn) {
    const f = this.berkas('.kunci');
    const batas = Date.now() + 45_000;
    for (;;) {
      try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); break; } catch (e) {
        if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
        if (Date.now() > batas) throw new Error('hub sedang dipakai AI lain, coba lagi');
        try {
          const pid = Number(fs.readFileSync(f, 'utf8'));
          const umur = Date.now() - fs.statSync(f).mtimeMs;
          if (umur > 2000 && (!pid || !hidup(pid))) fs.rmSync(f, { force: true });
        } catch { /* kunci baru saja dilepas */ }
        tidur(15 + Math.random() * 25);
      }
    }
    try { return fn(); } finally {
      for (let i = 0; i < 50; i++) {
        try { fs.rmSync(f, { force: true }); break; } catch { tidur(20); }
      }
    }
  }

  bacaTugas() {
    try { return JSON.parse(fs.readFileSync(this.berkas('tugas.json'), 'utf8')).tugas; } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw new Error(`.ai/tugas.json tidak bisa dibaca: ${e.message}`);
    }
  }

  isiKeputusan(nama = 'keputusan.md') {
    try { return fs.readFileSync(this.berkas(nama), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; return ''; }
  }

  bacaKeputusan(nama) {
    return this.isiKeputusan(nama).split(/\r?\n/).flatMap((baris) => {
      const m = baris.match(/^- K(\d+) \(([^,)]*), ([^,)]*)(?:, tugas (\w+))?\): (.*)$/);
      return m ? [{ no: Number(m[1]), tugas: m[4] ?? null, baris }] : [];
    });
  }

  nomorTerakhir() { return Math.max(0, ...this.bacaKeputusan().map((k) => k.no)); }

  simpanTugas(tugas) {
    this.tulis('tugas.json', JSON.stringify({ tugas }, null, 2) + '\n');
    const judul = { dikerjakan: 'Sedang dikerjakan', siap: 'Siap diambil', selesai: 'Selesai' };
    const bagian = Object.entries(judul).map(([s, j]) => {
      const isi = tugas.filter((t) => t.status === s).map((t) => this.barisTugas(t) + (t.hasil ? `\n  Hasil: ${t.hasil}` : ''));
      return `## ${j}\n${isi.join('\n') || '-'}`;
    });
    this.tulis('status.md', `# Status tugas\n<!-- Dibuat otomatis oleh ai-hub, jangan diedit. -->\n\n${bagian.join('\n\n')}\n`);
  }

  barisTugas(t) {
    return `- ${t.id} [${t.status}${t.oleh ? ` ${t.oleh}` : ''}] ${t.judul}${t.butuh.length ? ` (butuh ${t.butuh.join(', ')})` : ''}`;
  }

  git(...arg) {
    return execFileSync('git', ['-C', this.root, ...arg], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  }

  gitCoba(...arg) { try { return this.git(...arg); } catch { return null; } }

  pakaiGit() { return fs.existsSync(path.join(this.root, '.git')) && this.gitCoba('rev-parse', '--verify', 'HEAD') !== null; }

  folder(t) { return path.join(this.dir, 'kerja', `tugas-${t.id}`); }

  // Tugas selesai belum tentu sudah masuk ke branch utama.
  sudahDigabung(t) {
    if (!t.branch || this.gitCoba('rev-parse', '--verify', `refs/heads/${t.branch}`) === null) return true;
    if (fs.existsSync(this.folder(t)) && execFileSync('git', ['-C', this.folder(t), 'status', '--porcelain'], { encoding: 'utf8', windowsHide: true }).trim()) return false;
    return this.gitCoba('merge-base', '--is-ancestor', t.branch, 'HEAD') !== null && this.kepalaMasuk(t);
  }

  // AI bisa saja commit di luar branch tugasnya, misalnya setelah git checkout --detach.
  kepalaMasuk(t) {
    if (!fs.existsSync(this.folder(t))) return true;
    const kepala = execFileSync('git', ['-C', this.folder(t), 'rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true }).trim();
    return this.gitCoba('merge-base', '--is-ancestor', kepala, 'HEAD') !== null;
  }

  siapkanFolder(t) {
    const tujuan = this.folder(t), catatan = [];
    if (!fs.existsSync(tujuan)) {
      if (this.git('status', '--porcelain', '--untracked-files=no')) catatan.push('Folder utama punya perubahan yang belum di-commit; itu tidak ikut ke folder ini.');
      const adaBranch = this.gitCoba('rev-parse', '--verify', `refs/heads/${t.branch}`) !== null;
      this.git('worktree', 'add', '--quiet', ...(adaBranch ? [tujuan, t.branch] : ['-b', t.branch, tujuan]));
      fs.rmSync(`${tujuan}.siap`, { force: true });
    }
    if (fs.existsSync(`${tujuan}.siap`)) return catatan;

    let salin = [];
    try { salin = JSON.parse(fs.readFileSync(this.berkas('config.json'), 'utf8')).salin ?? []; } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const map = [];
    for (const nama of salin) {
      const asal = path.join(this.root, nama), ke = path.join(tujuan, nama);
      if (path.relative(this.root, asal).startsWith('..') || !fs.existsSync(asal)) continue;
      if (fs.statSync(asal).isDirectory()) map.push(nama); else if (!fs.existsSync(ke)) fs.copyFileSync(asal, ke);
    }
    if (salin.includes('.env')) catatan.push('.env sama dengan folder utama: database dipakai bersama, jangan migrate/seed tanpa izin user.');
    this.perluSalin = { tujuan, map };
    return catatan;
  }

  // Ditunggu di sisi hub, di luar kunci: AI yang mengecek berulang kali memboroskan token.
  async salinDependency() {
    if (!this.perluSalin) return '';
    const { tujuan, map } = this.perluSalin;
    this.perluSalin = null;
    const skrip = path.join(path.dirname(fileURLToPath(import.meta.url)), 'salin.js');
    const galat = await new Promise((selesai) => {
      let err = '';
      const p = spawn(process.execPath, [skrip, this.root, tujuan, ...map], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
      p.stderr.on('data', (b) => { err += b; });
      p.on('error', (e) => selesai(e.message));
      p.on('close', (kode) => selesai(kode ? err.trim() || `kode ${kode}` : ''));
    });
    return galat ? `\nPERINGATAN: dependency gagal disalin (${galat.slice(0, 200)}). Beri tahu user sebelum menjalankan test.` : '';
  }

  ringkasKeputusan(anggaran) {
    const semua = this.bacaKeputusan(), kirim = [];
    for (const k of semua.toReversed()) {
      if (anggaran - k.baris.length < 0) break;
      anggaran -= k.baris.length + 1;
      kirim.unshift(k.baris);
    }
    if (kirim.length < semua.length) kirim.unshift(`(${semua.length - kirim.length} keputusan lebih lama ada di .ai/keputusan.md)`);
    return kirim;
  }

  bacaKonteks({ lengkap = false } = {}) {
    if (lengkap) this.terkirim.clear();
    const aktif = this.bacaTugas().filter((t) => t.status !== 'selesai').map((t) => this.barisTugas(t));
    const selesai = this.bacaTugas().filter((t) => t.status === 'selesai').slice(-5).map((t) => `${this.barisTugas(t)}: ${t.hasil}`);
    let tugas = [...selesai, ...aktif].join('\n');
    if (tugas.length > 2500) tugas = tugas.slice(-2500).replace(/^[^\n]*\n/, '(sebagian tugas ada di .ai/status.md)\n');
    const baris = [...tugas.split('\n'), ...this.ringkasKeputusan(BATAS.konteks - tugas.length - 200)].filter(Boolean);
    const baru = baris.filter((b) => !this.terkirim.has(b));
    baru.forEach((b) => this.terkirim.add(b));
    if (!baris.length) return 'Belum ada tugas atau keputusan.';
    return baru.length ? baru.join('\n') : 'Tidak ada perubahan.';
  }

  buatTugas({ tugas: daftar }, oleh) {
    if (!Array.isArray(daftar) || !daftar.length) throw new Error('tugas harus berupa daftar');
    return this.kunci(() => {
      const semua = this.bacaTugas(), dipakai = new Set(semua.map((t) => t.id));
      const diminta = daftar.map((d) => (d.id ? idSah(d.id) : null));
      for (const id of diminta.filter(Boolean)) {
        if (dipakai.has(id)) throw new Error(`id ${id} sudah dipakai`);
        dipakai.add(id);
      }
      const baru = daftar.map((d, i) => {
        const id = diminta[i] ?? idBerikut(dipakai);
        dipakai.add(id);
        return {
          id,
          judul: bersih('judul', d.judul, BATAS.judul),
          tujuan: bersih('tujuan', d.tujuan, BATAS.tujuan),
          kriteria: bersih('kriteria', d.kriteria, BATAS.kriteria),
          area: (d.area ?? []).slice(0, 10).map((a) => bersih('area', a, 120)),
          butuh: (d.butuh ?? []).map(idSah),
          status: 'siap', dibuatOleh: oleh,
        };
      });
      for (const t of baru) for (const b of t.butuh) {
        if (b === t.id || !dipakai.has(b)) throw new Error(`tugas ${t.id} butuh ${b}, tapi tugas itu tidak ada`);
      }
      // Tugas baru hanya bisa saling menunggu dengan sesama tugas baru.
      const sisa = new Map(baru.map((t) => [t.id, t.butuh]));
      for (let maju = true; maju;) {
        maju = false;
        for (const [id, butuh] of sisa) if (!butuh.some((b) => sisa.has(b))) maju = sisa.delete(id);
      }
      if (sisa.size) throw new Error(`tugas ${[...sisa.keys()].join(', ')} saling menunggu, perbaiki butuh`);
      this.simpanTugas([...semua, ...baru]);
      const bentrok = [];
      baru.forEach((t, i) => [...semua.filter((s) => s.status !== 'selesai'), ...baru.slice(0, i)].forEach((s) => {
        if (!t.butuh.includes(s.id) && !s.butuh.includes(t.id) && t.area.some((a) => s.area.some((b) => areaBentrok(a, b)))) bentrok.push(`${s.id}-${t.id}`);
      }));
      return `Dibuat: ${baru.map((t) => t.id).join(', ')}.` + (bentrok.length ? ` Area file bentrok: ${bentrok.join(', ')}. Sebaiknya dikerjakan berurutan (butuh).` : '');
    });
  }

  // Hanya tugas yang belum diambil siapa pun yang boleh diubah atau dihapus.
  tugasSiap(semua, id) {
    const t = semua.find((x) => x.id === idSah(id));
    if (!t) throw new Error(`tugas ${id} tidak ada`);
    if (t.status !== 'siap') throw new Error(`tugas ${t.id} sudah ${t.status}, tidak bisa diubah`);
    return t;
  }

  ubahTugas({ id, judul, tujuan, kriteria, area = [], butuh = [] }) {
    return this.kunci(() => {
      const semua = this.bacaTugas(), t = this.tugasSiap(semua, id);
      butuh = butuh.map(idSah);
      const cek = [...butuh], dilihat = new Set();
      while (cek.length) {
        const b = cek.pop(), s = semua.find((x) => x.id === b);
        if (b === t.id) throw new Error(`tugas ${t.id} jadi saling menunggu, perbaiki butuh`);
        if (!s) throw new Error(`tugas ${b} tidak ada`);
        if (!dilihat.has(b)) { dilihat.add(b); cek.push(...s.butuh); }
      }
      Object.assign(t, {
        judul: bersih('judul', judul, BATAS.judul), tujuan: bersih('tujuan', tujuan, BATAS.tujuan), kriteria: bersih('kriteria', kriteria, BATAS.kriteria),
        area: area.slice(0, 10).map((a) => bersih('area', a, 120)), butuh,
      });
      this.simpanTugas(semua);
      return `Tugas ${t.id} disimpan.`;
    });
  }

  hapusTugas({ id }) {
    return this.kunci(() => {
      const semua = this.bacaTugas(), t = this.tugasSiap(semua, id);
      const penunggu = semua.filter((s) => s.butuh.includes(t.id)).map((s) => s.id);
      if (penunggu.length) throw new Error(`tugas ${t.id} masih ditunggu tugas ${penunggu.join(', ')}`);
      this.simpanTugas(semua.filter((s) => s !== t));
      return `Tugas ${t.id} dihapus.`;
    });
  }

  // Alasan tugas belum bisa dimulai, atau null.
  halangan(t, semua) {
    for (const b of t.butuh.map((x) => semua.find((s) => s.id === x)).filter(Boolean)) {
      if (b.status !== 'selesai') return `tugas ${t.id} menunggu tugas ${b.id} (${b.status})`;
      if (this.pakaiGit() && !this.sudahDigabung(b)) return `tugas ${b.id} selesai tapi branch ${b.branch} belum di-commit/digabung ke branch utama. Minta user menggabungkannya dulu`;
    }
    return null;
  }

  ambilTugas({ id, alih = false }, oleh) {
    id = idSah(id);
    return this.kunci(() => {
      const semua = this.bacaTugas(), t = semua.find((x) => x.id === id);
      if (!t) throw new Error(`tugas ${id} tidak ada. Tersedia: ${semua.filter((x) => x.status === 'siap').map((x) => x.id).join(', ') || '-'}`);
      if (t.status === 'selesai') throw new Error(`tugas ${id} sudah selesai: ${t.hasil}`);
      if (t.status === 'dikerjakan' && t.oleh !== oleh && !alih) throw new Error(`tugas ${id} sedang dikerjakan ${t.oleh}. Ambil alih hanya bila user meminta (alih: true)`);
      const git = this.pakaiGit();
      const halangan = this.halangan(t, semua);
      if (halangan) throw new Error(halangan);

      const catatan = [];
      if (t.status === 'dikerjakan') catatan.push(`Tugas ini sudah diambil ${t.oleh} sejak ${new Date(t.mulai).toLocaleString('sv-SE')}; lanjutkan dari isi folder kerja. Kalau masih ada sesi lain yang mengerjakannya, berhenti dan beri tahu user.`);
      if (git) {
        t.asal ??= this.gitCoba('symbolic-ref', '--short', 'HEAD');
        t.branch ??= `tugas/${id.toLowerCase()}-${t.judul.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30).replace(/^-|-$/g, '')}`.replace(/-$/, '');
        catatan.push(...this.siapkanFolder(t));
      }
      for (const s of semua) {
        if (s.id !== id && s.status === 'dikerjakan' && t.area.some((a) => s.area.some((b) => areaBentrok(a, b)))) catatan.push(`PERINGATAN: area file bentrok dengan tugas ${s.id} (${s.oleh}). Beri tahu user.`);
      }
      Object.assign(t, { status: 'dikerjakan', oleh, mulai: new Date().toISOString(), lihatK: this.nomorTerakhir() });
      this.simpanTugas(semua);
      this.tugasAktif = id;

      const kepala = [
        `Tugas ${id}: ${t.judul}`,
        `Tujuan: ${t.tujuan}`,
        `Kriteria selesai: ${t.kriteria}`,
        t.area.length ? `Area file: ${t.area.join(', ')}` : '',
        git ? `Folder kerja: ${this.folder(t).replace(/\\/g, '/')} (branch ${t.branch}). Baca dan ubah file hanya di sini.` : 'Folder kerja: folder proyek (bukan repo git, jadi tidak ada pemisahan folder).',
        ...catatan,
        ...t.butuh.map((b) => semua.find((s) => s.id === b)).filter(Boolean).map((b) => `Hasil tugas ${b.id}: ${b.hasil}`),
        ...semua.filter((s) => s.id !== id && s.status === 'dikerjakan').slice(0, 8).map((s) => `Tugas lain berjalan: ${s.id} (${s.oleh}) ${s.judul}`),
      ].filter(Boolean).join('\n').slice(0, 3800);
      const k = this.ringkasKeputusan(BATAS.konteks - kepala.length - 100);
      k.forEach((b) => this.terkirim.add(b));
      return kepala + (k.length ? `\nKeputusan proyek:\n${k.join('\n')}` : '');
    });
  }

  // Rentang commit yang dibawa tugas ini, supaya perubahannya tetap bisa dilihat setelah digabung.
  catatGabung(id, dari, ke) {
    this.kunci(() => {
      const semua = this.bacaTugas(), t = semua.find((x) => x.id === id);
      if (!t) return;
      t.gabung = { dari, ke };
      this.simpanTugas(semua);
    });
  }

  catatKeputusan({ teks }, oleh) {
    teks = bersih('teks', teks, BATAS.keputusan);
    return this.kunci(() => {
      const no = this.nomorTerakhir() + 1;
      const tgl = new Date().toLocaleDateString('sv-SE');
      const baris = `- K${no} (${tgl}, ${oleh}${this.tugasAktif ? `, tugas ${this.tugasAktif}` : ''}): ${teks}`;
      const awal = `# Keputusan proyek\n<!-- Satu baris per keputusan. ${KEPUTUSAN_AKTIF} terbaru; sisanya di keputusan-arsip.md. -->\n\n`;
      const arsip = [...this.bacaKeputusan().map((k) => k.baris), baris].slice(0, -KEPUTUSAN_AKTIF);
      // Hanya baris yang diarsipkan yang dikeluarkan; catatan manual user tetap di tempatnya.
      const isi = (this.isiKeputusan() || awal).split(/\r?\n/).filter((b) => !arsip.includes(b)).join('\n').trimEnd();
      if (arsip.length) fs.appendFileSync(this.berkas('keputusan-arsip.md'), arsip.join('\n') + '\n');
      this.tulis('keputusan.md', `${isi}${isi.endsWith('-->') ? '\n' : ''}\n${baris}\n`);
      this.terkirim.add(baris);
      return `K${no} dicatat.`;
    });
  }

  selesaiTugas({ id, hasil }, oleh) {
    id = idSah(id);
    hasil = bersih('hasil', hasil, BATAS.hasil);
    return this.kunci(() => {
      const semua = this.bacaTugas(), t = semua.find((x) => x.id === id);
      if (!t || t.status !== 'dikerjakan') throw new Error(`tugas ${id} tidak sedang dikerjakan`);
      if (t.oleh !== oleh) throw new Error(`tugas ${id} milik ${t.oleh}, bukan ${oleh}`);
      const baru = [...this.bacaKeputusan('keputusan-arsip.md'), ...this.bacaKeputusan()].filter((k) => k.no > (t.lihatK ?? 0) && k.tugas !== id);
      if (baru.length) {
        // Dikirim bertahap dari yang terlama supaya tidak ada yang terlewat dan tetap di bawah batas.
        while (baru.reduce((n, k) => n + k.baris.length + 1, 0) > BATAS.konteks - 300) baru.pop();
        t.lihatK = baru.at(-1).no;
        this.simpanTugas(semua);
        return `BELUM ditandai selesai. Ada keputusan baru dari AI lain:\n${baru.map((k) => k.baris).join('\n')}\nSesuaikan bila berdampak, lalu panggil selesai_tugas lagi.`;
      }
      Object.assign(t, { status: 'selesai', selesai: new Date().toISOString(), hasil });
      this.simpanTugas(semua);
      if (this.tugasAktif === id) this.tugasAktif = null;
      return `Tugas ${id} selesai.` + (t.branch ? ` Branch ${t.branch} digabung otomatis lewat dashboard. Jangan menggabungkannya sendiri kecuali user memintanya.` : '');
    });
  }
}
