import { $, el, ikon, rapikan, ribu, simpanan, tombol, tombolIkon } from './alat.js';
import { bukaPanduan, mulaiBab } from './panduan.js';
import { bukaKelola } from './kelola.js';
import { buatLatihan } from './tur.js';

let latihan = null; // server tiruan selama panduan berjalan
let awal, proyek, arus, papan = { tugas: [], keputusan: [] };
const kolom = new Map();
const sempit = matchMedia('(max-width: 900px)');
const gambarTema = () => document.documentElement.dataset.tema;

// Tema
function pasangTema(t) {
  document.documentElement.dataset.tema = t;
  const label = t === 'gelap' ? 'Pakai tema terang' : 'Pakai tema gelap';
  Object.assign($('tema'), { ariaLabel: label, title: label });
  $('tema').replaceChildren(ikon(t === 'gelap' ? 'matahari' : 'bulan'));
}
pasangTema(simpanan.baca('tema') ?? 'terang');
$('tema').addEventListener('click', () => {
  const t = gambarTema() === 'gelap' ? 'terang' : 'gelap';
  pasangTema(t); simpanan.tulis('tema', t);
});

function sambungan(teks) { $('sambungan').textContent = teks ?? ''; $('sambungan').hidden = !teks; }

async function minta(url, badan) {
  const tiruan = latihan?.jawab(url, badan);
  if (tiruan) return tiruan;
  let r;
  try {
    r = await fetch(url, badan ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-AI-Hub': awal.token }, body: JSON.stringify(badan) } : {});
  } catch { throw new Error('AI Hub tidak menjawab. Buka lagi lewat Buka Dashboard.cmd'); }
  const isi = await r.json();
  if (!r.ok) throw new Error(isi.galat);
  return isi;
}
const kirimAksi = (nama, isi) => minta(`/api/${nama}`, { proyek, ...isi });

function beritahu(teks) {
  const p = el('p', {}, teks);
  $('pemberitahuan').append(p);
  setTimeout(() => p.remove(), 6000);
}

// Notifikasi sistem, supaya dashboard tidak perlu ditunggui.
const notifikasiAktif = () => 'Notification' in window && Notification.permission === 'granted' && simpanan.baca('notifikasi') !== 'mati';
function gambarNotifikasi() {
  const nyala = notifikasiAktif(), label = nyala ? 'Matikan notifikasi' : 'Nyalakan notifikasi';
  Object.assign($('notifikasi'), { ariaLabel: label, title: label });
  $('notifikasi').replaceChildren(ikon(nyala ? 'lonceng' : 'lonceng-mati'));
}
$('notifikasi').addEventListener('click', async () => {
  if (!('Notification' in window)) { beritahu('Browser ini tidak mendukung notifikasi.'); return; }
  if (notifikasiAktif()) simpanan.tulis('notifikasi', 'mati');
  else {
    if (await Notification.requestPermission() !== 'granted') { beritahu('Notifikasi diblokir browser. Izinkan lewat ikon di sebelah kiri alamat halaman.'); return; }
    simpanan.tulis('notifikasi', 'nyala');
    beritahu('Kamu akan diberi tahu saat AI selesai atau meminta izin.');
  }
  gambarNotifikasi();
});
function kabari(judul, teks, id) {
  if (latihan || !notifikasiAktif() || document.hasFocus()) return;
  const n = new Notification(judul, { body: teks.replace(/\s+/g, ' ').slice(0, 140), tag: `ai-hub-${id}` });
  n.onclick = () => { window.focus(); buka(id); n.close(); };
}

const LOGO = { claude: '/gambar/claude.png', codex: '/gambar/codex.png', copilot: '/gambar/copilot.png' };
// Ikon aplikasi: logo asli tiap AI, dengan angka untuk akun kedua dan seterusnya.
function ikonApp(id, baru) {
  if (id === 'papan' || id === 'panduan') return el('span', { className: 'app', 'data-rona': id, ariaHidden: 'true' }, ikon(id === 'papan' ? 'tugas' : 'buku'));
  const ditemukan = awal.ai.findIndex((a) => a.id === id), ai = awal.ai[ditemukan] ?? baru, urut = ditemukan < 0 ? awal.ai.length : ditemukan, angka = ai?.nama.match(/\d+$/)?.[0];
  const logo = LOGO[ai?.jenis] ?? (ai?.ikon ? `/api/ikon?${new URLSearchParams({ ai: ai.id })}` : undefined);
  return el('span', { className: `app${logo ? ` logo ${ai.jenis}` : ''}`, 'data-rona': ai ? urut % 4 : 'papan', ariaHidden: 'true' }, logo ? el('img', { src: logo, alt: '', width: 44, height: 44, draggable: false }) : ikon('kotak'), angka ? el('i', {}, angka) : null);
}
const namaAI = (id) => (id === 'user' ? 'Kamu' : kolom.get(id)?.ai.nama ?? (id ? id[0].toUpperCase() + id.slice(1) : ''));
const oleh = (id, teks) => el('span', { className: 'oleh' }, kolom.has(id) ? ikonApp(id) : null, teks);
const siap = (ai) => ai.tersedia && ai.masuk !== false;
const tersedia = () => [...kolom.values()].filter((k) => siap(k.ai));
const pilihanAI = (label, nilai, onchange) => {
  const s = el('select', { ariaLabel: label, onchange }, tersedia().map((k) => el('option', { value: k.ai.id }, k.ai.nama)));
  if (nilai) s.value = nilai;
  return s;
};

// Jendela: merah menutup ke Dock, kuning menciutkan, hijau memenuhi layar.
const jendela = (() => { try { return JSON.parse(simpanan.baca('jendela')) ?? {}; } catch { return {}; } })();
let penuh = null, tampil = 'papan';
const panel = (id) => document.querySelector(`[data-panel="${id}"]`);
function aturJendela(id, keadaan) {
  if (keadaan === 'penuh') penuh = penuh === id ? null : id;
  else { if (penuh === id || keadaan === 'buka') penuh = null; jendela[id] = keadaan; }
  simpanan.tulis('jendela', JSON.stringify(jendela));
  gambarJendela();
  if (id === 'papan' && proyek) gambarPapan();
}
function gambarJendela() {
  for (const p of document.querySelectorAll('[data-panel]')) {
    const id = p.dataset.panel, k = sempit.matches ? 'buka' : jendela[id] ?? 'buka';
    p.classList.toggle('tutup', k === 'tutup'); p.classList.toggle('ciut', k === 'ciut');
    p.classList.toggle('penuh', !sempit.matches && penuh === id); p.classList.toggle('tampil', tampil === id);
    const terlihat = sempit.matches ? tampil === id : penuh ? penuh === id : k !== 'tutup';
    $('dock').querySelector(`[data-ke="${id}"]`)?.setAttribute('aria-pressed', String(terlihat));
    const besar = p.querySelector('.lampu .hijau');
    if (besar) Object.assign(besar, { ariaLabel: penuh === id ? 'Kembalikan ukuran' : 'Penuhi layar', title: penuh === id ? 'Kembalikan ukuran' : 'Penuhi layar' });
  }
  $('meja').classList.toggle('ada-penuh', !sempit.matches && Boolean(penuh));
}
sempit.addEventListener('change', gambarJendela);
function lampu(id) {
  const b = (warna, label, glif, keadaan) => el('button', { type: 'button', className: warna, ariaLabel: label, title: label, onclick: () => { aturJendela(id, keadaan); if (keadaan !== 'penuh') $('dock').querySelector(`[data-ke="${id}"]`).focus(); } }, ikon(glif));
  return el('div', { className: 'lampu' }, b('merah', 'Tutup ke Dock', 'silang', 'tutup'), b('kuning', 'Ciutkan', 'kurang', 'ciut'), b('hijau', 'Penuhi layar', 'tambah', 'penuh'));
}
const ciutan = (id, nama) => el('button', { type: 'button', className: 'ciutan', ariaLabel: `Lebarkan ${nama}`, title: `Lebarkan ${nama}`, onclick: () => buka(id) }, ikonApp(id), el('span', {}, nama));

function buka(id) {
  tampil = id;
  if (latihan && kolom.get(id)?.menunggu.size) latihan.dibuka = true;
  if (penuh && penuh !== id) penuh = null;
  if ((jendela[id] ?? 'buka') !== 'buka') aturJendela(id, 'buka'); else gambarJendela();
  panel(id).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const k = kolom.get(id);
  if (k) k.obrolan.scrollTop = k.obrolan.scrollHeight;
}

function buatDock() {
  const butir = (id, nama, onclick) => el('button', { type: 'button', 'data-ke': id, ariaLabel: nama, onclick }, ikonApp(id), el('span', { className: 'titik' }), el('span', { className: 'label', ariaHidden: 'true' }, nama));
  const panduan = butir('panduan', 'Panduan', () => bukaPanduan(lingkup));
  $('dock').append(...['papan', ...kolom.keys()].map((id) => butir(id, id === 'papan' ? 'Tugas' : kolom.get(id).ai.nama, () => {
    buka(id);
    if (!sempit.matches) kolom.get(id)?.teks.focus();
  })), el('span', { className: 'sekat' }), panduan);
}
document.addEventListener('keydown', (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey || $('lembar').open || document.querySelector('#tur')) return;
  const id = ['papan', ...kolom.keys()][Number(e.key) - 1];
  if (id) { e.preventDefault(); buka(id); (kolom.get(id)?.teks ?? $('tugas-baru')).focus(); }
  else if (e.key.toLowerCase() === 't' && proyek) { e.preventDefault(); bukaFormTugas(); }
});

const MODE = [['auto', 'Mode auto', 'Jalan sendiri, hanya perintah yang menghapus atau membuang pekerjaan yang ditanyakan'], ['plan', 'Mode plan', 'Susun rencana dulu, kode baru diubah setelah kamu setujui'], ['manual', 'Mode manual', 'Setiap perubahan dan perintah minta izin']];
const JENIS_GAMBAR = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const base64 = (f) => new Promise((ok, gagal) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => gagal(new Error('Gambar tidak bisa dibaca')); r.readAsDataURL(f); });

class Kolom {
  constructor(ai, urut) {
    this.ai = ai; this.jalan = false; this.menunggu = new Set(); this.simpul = new Map(); this.lampiran = []; this.antre = [];
    const idTulis = `tulis-${ai.id}`, idBerkas = `berkas-${ai.id}`;
    this.keping = el('span', { className: 'keping', hidden: true });
    this.keadaan = el('span', { className: 'keadaan', role: 'status' });
    this.baru = tombolIkon('baru', 'Sesi baru (percakapan ini masuk riwayat)', () => this.aman(() => kirimAksi('baru', { ai: ai.id })));
    this.obrolan = el('div', { className: 'obrolan gulir', tabIndex: 0, role: 'log', ariaLabel: `Percakapan ${ai.nama}` });
    // Tetap di pesan terbaru saat kotak tulis atau antrean di bawahnya membesar.
    this.diBawah = true;
    this.obrolan.addEventListener('scroll', () => { if (this.obrolan.clientHeight === this.tinggi) this.diBawah = this.obrolan.scrollHeight - this.obrolan.scrollTop - this.obrolan.clientHeight < 80; });
    new ResizeObserver(() => { this.tinggi = this.obrolan.clientHeight; if (this.diBawah) this.obrolan.scrollTop = this.obrolan.scrollHeight; }).observe(this.obrolan);
    this.teks = el('textarea', {
      id: idTulis, rows: 2, placeholder: 'Tulis perintah, atau / untuk daftar perintah',
      autocomplete: 'off', 'aria-controls': `menu-${ai.id}`, oninput: () => this.gambarMenu(), onblur: () => { if (!latihan) this.tutupMenu(); },
      onkeydown: (e) => { if (this.tombolMenu(e)) return; if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.form.requestSubmit(); } },
      onpaste: (e) => { const g = [...e.clipboardData.files]; if (g.length) { e.preventDefault(); this.aman(() => this.tambahGambar(g)); } },
    });
    this.model = el('select', { ariaLabel: `Model ${ai.nama}`, title: 'Model', disabled: true, onchange: () => { simpanan.tulis(`model-${ai.id}`, this.model.value); this.gambarEffort(); } }, el('option', { value: '' }, 'Memuat model…'));
    this.effort = el('select', { ariaLabel: `Effort ${ai.nama}`, title: 'Effort: seberapa dalam AI berpikir', hidden: true, onchange: () => simpanan.tulis(`effort-${ai.id}`, this.effort.value) });
    this.mode = el('select', { ariaLabel: `Mode ${ai.nama}`, onchange: () => this.aturMode(this.mode.value) }, MODE.map(([id, nama, ket]) => el('option', { value: id, title: ket }, nama)));
    this.aturMode(simpanan.baca(`mode-${ai.id}`) ?? 'auto');
    this.menu = el('ul', { className: 'menu-perintah gulir', id: `menu-${ai.id}`, role: 'listbox', ariaLabel: `Perintah dan skill ${ai.nama}`, hidden: true });
    this.pilihBerkas = el('input', { type: 'file', id: idBerkas, accept: JENIS_GAMBAR.join(), multiple: true, hidden: true, onchange: () => { const g = [...this.pilihBerkas.files]; this.pilihBerkas.value = ''; this.aman(() => this.tambahGambar(g)); } });
    this.lampir = tombolIkon('lampir', 'Lampirkan gambar', () => this.pilihBerkas.click());
    this.tombolSamping = tombolIkon('obrolan', 'Obrolan samping (/btw)', () => this.bukaSamping(this.panelSamping.hidden));
    this.kirim = el('button', { type: 'submit', className: 'tombol utama kirim' });
    this.henti = tombol('henti', 'Hentikan', () => this.aman(() => kirimAksi('henti', { ai: ai.id })), 'kirim');
    this.pesanGalat = el('p', { className: 'galat', role: 'alert', hidden: true });
    this.wadahLampiran = el('div', { className: 'lampiran', hidden: true });
    this.wadahAntre = el('div', { className: 'antrean', hidden: true });
    const kotak = el('div', {
      className: 'kotak',
      ondragover: (e) => { if (siap(ai) && e.dataTransfer.types.includes('Files')) { e.preventDefault(); kotak.classList.add('seret'); } },
      ondragleave: () => kotak.classList.remove('seret'),
      ondrop: (e) => { e.preventDefault(); kotak.classList.remove('seret'); if (siap(ai)) this.aman(() => this.tambahGambar([...e.dataTransfer.files])); },
    }, this.wadahLampiran, this.teks, el('div', { className: 'alat-tulis' }, this.lampir, this.tombolSamping, this.pilihBerkas, this.mode, this.model, this.effort, el('div', { className: 'kirim-kanan' }, this.henti, this.kirim)));
    this.form = el('form', { className: 'tulis', 'data-tur': urut ? null : 'tulis', onsubmit: (e) => { e.preventDefault(); this.aman(() => this.perintah()); } },
      this.wadahAntre, el('label', { className: 'nama', htmlFor: idTulis }, `Perintah untuk ${ai.nama}`), el('div', { className: 'bingkai-tulis' }, this.menu, kotak), this.pesanGalat);
    this.akar = el('section', { className: 'jendela ai', 'data-panel': ai.id, 'data-rona': urut % 4, ariaLabel: ai.nama },
      el('header', { className: 'bilah', 'data-tur': urut ? null : 'bilah' }, lampu(ai.id), ikonApp(ai.id), el('div', { className: 'nama-ai' }, el('h2', {}, ai.nama), this.keadaan), this.keping,
        el('div', { className: 'alat-kanan' }, tombolIkon('riwayat', `Riwayat ${ai.nama}`, () => bukaRiwayat(this)), this.baru)),
      this.obrolan, this.buatSamping(), this.form, ciutan(ai.id, ai.nama));
    this.aturSiap();
    setInterval(() => { if (this.jalan) this.tulisKeadaan(); }, 1000);
  }

  aturSiap() { for (const x of [this.teks, this.kirim, this.lampir, this.tombolSamping]) x.disabled = !siap(this.ai); }

  async aman(fn, galat = this.pesanGalat) {
    galat.hidden = true;
    try { await fn(); } catch (e) { galat.textContent = e.message; galat.hidden = false; }
  }

  // Obrolan samping: tanya jawab singkat di luar percakapan utama, bisa dipakai saat AI sedang bekerja.
  buatSamping() {
    const { ai } = this, id = `samping-${ai.id}`, galat = wadahGalat();
    this.isiSamping = el('div', { className: 'isi-samping gulir', tabIndex: 0, role: 'log', ariaLabel: `Obrolan samping ${ai.nama}` });
    this.teksSamping = el('input', { type: 'text', id, maxLength: 4000, autocomplete: 'off', placeholder: 'Tulis pertanyaan' });
    this.kirimSamping = el('button', { type: 'submit', className: 'tombol' }, 'Tanya');
    this.hentiSamping = tombol('henti', 'Hentikan', () => this.aman(() => kirimAksi('hentiSamping', { ai: ai.id }), galat));
    this.hapusSamping = tombolIkon('hapus', 'Kosongkan obrolan samping', () => this.aman(() => kirimAksi('bersihkanSamping', { ai: ai.id }), galat));
    const tutup = () => { this.bukaSamping(false); this.teks.focus(); };
    this.panelSamping = el('section', { className: 'samping', ariaLabel: `Obrolan samping ${ai.nama}`, hidden: true, onkeydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); tutup(); } } },
      el('header', {}, ikon('obrolan'), el('label', { htmlFor: id }, 'Obrolan samping'), this.hapusSamping, tombolIkon('silang', 'Tutup obrolan samping', tutup)),
      this.isiSamping,
      el('form', { onsubmit: (e) => { e.preventDefault(); this.aman(async () => { await this.tanyaSamping(this.teksSamping.value); this.teksSamping.value = ''; }, galat); } }, this.teksSamping, this.hentiSamping, this.kirimSamping), galat);
    return this.panelSamping;
  }

  bukaSamping(tampil) {
    this.panelSamping.hidden = !tampil; this.tombolSamping.setAttribute('aria-expanded', String(tampil));
    if (tampil) { this.teksSamping.focus(); this.isiSamping.scrollTop = this.isiSamping.scrollHeight; }
  }

  async tanyaSamping(teks) {
    if (!teks.trim()) throw new Error('Tulis pertanyaannya dulu.');
    await kirimAksi('samping', { ai: this.ai.id, teks: teks.trim(), ...this.pilihan() });
  }

  ubahSamping({ pesan, jalan }) {
    this.isiSamping.replaceChildren(...(pesan.length ? pesan.map((p) => this.buat(p)) : [el('p', { className: 'redup' }, 'Tanya apa saja soal percakapan ini. AI tetap melanjutkan pekerjaannya, dan jawabannya tidak masuk ke percakapan utama.')]),
      ...(jalan ? [el('p', { className: 'redup', role: 'status' }, 'Menjawab…')] : []));
    this.isiSamping.scrollTop = this.isiSamping.scrollHeight;
    this.hentiSamping.hidden = !jalan; this.kirimSamping.hidden = jalan; this.hapusSamping.disabled = !pesan.length;
    if (pesan.at(-1)?.jenis === 'token' && !this.memuat) segarkanToken();
  }

  tambahGambar(berkas) {
    if (berkas.some((f) => !JENIS_GAMBAR.includes(f.type))) throw new Error('Hanya gambar PNG, JPG, WebP, atau GIF yang bisa dilampirkan.');
    if (berkas.some((f) => f.size > 5e6)) throw new Error('Ukuran gambar maksimal 5 MB.');
    if (this.lampiran.length + berkas.length > 4) throw new Error('Maksimal 4 gambar per perintah.');
    this.lampiran.push(...berkas.map((f) => ({ f, url: URL.createObjectURL(f) })));
    this.gambarLampiran();
  }

  gambarLampiran() {
    this.wadahLampiran.hidden = !this.lampiran.length;
    this.wadahLampiran.replaceChildren(...this.lampiran.map((l) => el('div', {}, el('img', { src: l.url, alt: l.f.name, width: 58, height: 46 }),
      tombolIkon('silang', `Hapus ${l.f.name}`, () => { URL.revokeObjectURL(l.url); this.lampiran = this.lampiran.filter((x) => x !== l); this.gambarLampiran(); }))));
  }

  // Model, effort, dan perintah ditanyakan ke CLI-nya, jadi selalu sesuai versi yang terpasang dan akunnya.
  async muatMampu() {
    this.model.hidden = !siap(this.ai); if (this.model.hidden) this.effort.hidden = true;
    if (this.model.hidden) return;
    const untuk = this.mampuUntuk = proyek;
    this.mampu = null; this.galatMampu = null;
    try {
      const m = await minta(`/api/kemampuan?${new URLSearchParams({ proyek, ai: this.ai.id })}`);
      if (untuk !== this.mampuUntuk) return;
      this.mampu = m;
      const opsi = (x) => el('option', { value: x.id }, x.nama), lama = m.model.filter((x) => x.lama);
      this.model.replaceChildren(el('option', { value: '' }, m.bawaan.model ? `Bawaan: ${this.namaModel(m.bawaan.model)}` : 'Model bawaan'), ...m.model.filter((x) => !x.lama).map(opsi), ...(lama.length ? [el('optgroup', { label: 'Versi sebelumnya' }, lama.map(opsi))] : []));
      const simpan = simpanan.baca(`model-${this.ai.id}`);
      this.model.value = m.model.some((x) => x.id === simpan) ? simpan : '';
      this.gambarEffort();
    } catch (e) {
      if (untuk !== this.mampuUntuk) return;
      this.galatMampu = e.message;
      this.model.replaceChildren(el('option', { value: '' }, 'Model bawaan'));
      if (/belum masuk/.test(e.message)) kabarAI([{ id: this.ai.id, terpasang: true, masuk: false }]);
    }
    this.model.disabled = false;
    if (!this.menu.hidden) this.gambarMenu();
  }

  namaModel(id) { const bersih = String(id).replace(/\[.*\]$/, ''); return this.mampu?.model.find((m) => m.id === bersih)?.nama ?? bersih; }

  gambarEffort() {
    const { model, bawaan } = this.mampu, pakai = model.find((m) => m.id === (this.model.value || bawaan.model)), daftar = (pakai ?? model[0])?.effort ?? [], simpan = simpanan.baca(`effort-${this.ai.id}`);
    this.effort.hidden = !daftar.length || !siap(this.ai);
    this.effort.replaceChildren(el('option', { value: '' }, bawaan.effort ? `Effort bawaan: ${bawaan.effort}` : 'Effort bawaan'), ...daftar.map((e) => el('option', { value: e }, `Effort ${e}`)));
    this.effort.value = daftar.includes(simpan) ? simpan : '';
  }

  pilihan() { return { model: this.model.value || undefined, effort: this.effort.value || undefined, mode: this.mode.value }; }

  aturMode(id) {
    const [mode, , ket] = MODE.find(([m]) => m === id) ?? MODE[0];
    this.mode.value = mode; this.mode.title = ket;
    if (!latihan) simpanan.tulis(`mode-${this.ai.id}`, mode);
  }

  // Menu garis miring: tersaring selama mengetik, dipilih dengan panah dan Enter atau Tab.
  tutupMenu() { this.menu.hidden = true; this.teks.removeAttribute('aria-activedescendant'); }

  gambarMenu() {
    const cari = this.teks.value.match(/^\/(\S*)$/)?.[1].toLowerCase();
    if (cari === undefined) { this.tutupMenu(); return; }
    if (!this.mampu) { this.saring = []; this.menu.replaceChildren(el('li', { className: 'redup' }, this.galatMampu ?? 'Memuat perintah…')); this.menu.hidden = false; return; }
    const cocok = this.mampu.perintah.filter((p) => p.nama.toLowerCase().includes(cari));
    this.saring = [...cocok.filter((p) => p.nama.toLowerCase().startsWith(cari)), ...cocok.filter((p) => !p.nama.toLowerCase().startsWith(cari))];
    if (!this.saring.length) { this.tutupMenu(); return; }
    this.menu.replaceChildren(...this.saring.map((p, i) => el('li', { role: 'option', id: `menu-${this.ai.id}-${i}`, onmousedown: (e) => e.preventDefault(), onclick: () => this.pakaiPerintah(i) },
      el('b', {}, p.tulis, p.arg ? el('span', { className: 'redup' }, ` ${p.arg}`) : null), el('span', { className: 'redup' }, p.ket))));
    this.menu.hidden = false; this.menu.scrollTop = 0;
    this.tandai(0);
  }

  tandai(i) {
    this.pilih = (i + this.saring.length) % this.saring.length;
    [...this.menu.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === this.pilih)));
    this.menu.children[this.pilih].scrollIntoView({ block: 'nearest' });
    this.teks.setAttribute('aria-activedescendant', `menu-${this.ai.id}-${this.pilih}`);
  }

  pakaiPerintah(i) { this.teks.value = `${this.saring[i].tulis} `; this.tutupMenu(); this.teks.focus(); }

  tombolMenu(e) {
    if (this.menu.hidden || e.isComposing) return false;
    if (e.key === 'Escape') { e.preventDefault(); this.tutupMenu(); return true; }
    if (!this.saring.length) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.tandai(this.pilih + (e.key === 'ArrowDown' ? 1 : -1)); return true; }
    if (e.key !== 'Tab' && (e.key !== 'Enter' || e.shiftKey)) return false;
    // Perintah yang sudah diketik lengkap langsung dikirim.
    if (e.key === 'Enter' && this.saring[this.pilih].tulis === this.teks.value) { this.tutupMenu(); return false; }
    e.preventDefault(); this.pakaiPerintah(this.pilih); return true;
  }

  async perintah() {
    const teks = this.teks.value.trim();
    if (!teks) throw new Error('Tulis perintahnya dulu.');
    if (this.mengirim) return;
    const samping = teks.match(/^\/btw(?:\s+([\s\S]+))?$/);
    if (samping) {
      if (this.lampiran.length) throw new Error('Obrolan samping belum bisa memakai gambar. Hapus dulu gambarnya.');
      if (samping[1]) await this.tanyaSamping(samping[1]);
      this.teks.value = ''; this.tutupMenu(); this.bukaSamping(true);
      return;
    }
    this.mengirim = true;
    try {
      const gambar = await Promise.all(this.lampiran.map(async ({ f }) => ({ tipe: f.type, data: await base64(f) })));
      await kirimAksi('perintah', { ai: this.ai.id, teks, gambar, antre: true, ...this.pilihan() });
    } finally { this.mengirim = false; }
    this.teks.value = ''; this.tutupMenu();
    this.lampiran.forEach((l) => URL.revokeObjectURL(l.url)); this.lampiran = [];
    this.gambarLampiran();
  }

  isi(ruang) {
    this.kosong();
    this.memuat = true;
    ruang.pesan.forEach((p) => this.terima(p));
    const samping = ruang.samping ?? { pesan: [], jalan: false }, ada = Boolean(samping.pesan.length);
    this.panelSamping.hidden = !ada; this.tombolSamping.setAttribute('aria-expanded', String(ada));
    this.ubahSamping(samping);
    this.memuat = false;
    this.ubahAntre(ruang);
    this.ubahJalan(ruang);
    this.obrolan.scrollTop = this.obrolan.scrollHeight;
  }

  kosong() {
    this.simpul.clear(); this.menunggu.clear();
    const saran = (nama, label, teks) => tombol(nama, label, () => isiPerintah(this.ai.id, teks));
    this.obrolan.replaceChildren(el('div', { className: 'kosong' }, ikonApp(this.ai.id), ...(siap(this.ai) ? [
      el('strong', {}, `${this.ai.nama} siap`), el('p', {}, 'Beri tugas dari jendela Tugas, tulis perintah di bawah, atau mulai dari sini:'),
      el('div', { className: 'saran' },
        saran('bagi', 'Pecah fitur jadi tugas', PECAH),
        saran('kotak', 'Ringkas isi proyek ini', 'Ringkas proyek ini dalam 5 poin: tujuannya, stack, struktur folder, cara menjalankan, dan cara test.'),
        saran('perisai', 'Cari penyebab bug', 'Cari penyebab bug berikut dan jelaskan dulu, jangan ubah kode: ')),
    ] : this.ai.tersedia ? [el('strong', {}, `${this.ai.nama} belum masuk`), el('p', {}, 'Masuk dengan akunmu di browser. Kata sandinya tidak pernah lewat dashboard ini.'), tombol('keluar', 'Masuk', () => kelola(this.ai.id), 'utama')]
      : [el('strong', {}, `${this.ai.nama} belum terpasang`), el('p', {}, 'CLI resminya bisa dipasang dari sini, tanpa membuka terminal.'), tombol('tambah', 'Pasang', () => kelola(this.ai.id), 'utama')])));
    this.segarkan();
  }

  terima(p) {
    const dekatBawah = this.obrolan.scrollHeight - this.obrolan.scrollTop - this.obrolan.clientHeight < 80;
    if (!this.simpul.size) this.obrolan.replaceChildren();
    // Rencana hanya bisa disetujui selama belum ada pesan baru sesudahnya.
    if (!this.simpul.has(p.no)) this.obrolan.querySelectorAll('.rencana .baris').forEach((b) => b.remove());
    if (p.jenis === 'rencana' && !this.memuat) kabari(`Rencana ${this.ai.nama} siap`, this.terakhir ?? '', this.ai.id);
    if (p.jenis === 'izin') {
      if (p.status === 'menunggu') { this.menunggu.add(p.izin); if (!this.memuat) kabari(p.rencana ? `Rencana ${this.ai.nama} siap` : `${this.ai.nama} minta izin`, `${p.nama}: ${p.teks}`, this.ai.id); } else this.menunggu.delete(p.izin);
    }
    if (p.jenis === 'ai') this.terakhir = p.teks;
    if (p.jenis === 'token' && !this.memuat) segarkanToken();
    if (p.jenis === 'alat') this.tambahLangkah(p); else {
      const baru = this.buat(p), lama = this.simpul.get(p.no);
      if (lama) lama.replaceWith(baru); else this.obrolan.append(baru);
      this.simpul.set(p.no, baru);
    }
    if (dekatBawah || p.jenis === 'anda') this.obrolan.scrollTop = this.obrolan.scrollHeight;
    if (!this.memuat) this.segarkan();
  }

  // Langkah kerja dilipat jadi satu baris supaya jawaban AI tetap menonjol.
  tambahLangkah(p) {
    let d = this.obrolan.lastElementChild;
    if (!d?.classList.contains('langkah')) this.obrolan.append(d = el('details', { className: 'langkah' }, el('summary'), el('ol')));
    d.lastElementChild.append(el('li', {}, el('b', {}, p.nama), ' ', el('span', { className: 'kode' }, p.teks)));
    d.firstElementChild.textContent = `${d.lastElementChild.childElementCount} langkah, terakhir: ${p.nama}`;
    this.simpul.set(p.no, d);
  }

  buat(p) {
    if (p.jenis === 'ai') {
      const salin = tombolIkon('salin', 'Salin jawaban', async () => {
        try { await navigator.clipboard.writeText(p.teks); salin.replaceChildren(ikon('cek')); setTimeout(() => salin.replaceChildren(ikon('salin')), 1500); } catch { beritahu('Tidak bisa menyalin. Klik halaman ini dulu, lalu coba lagi.'); }
      });
      return el('div', { className: 'jawaban' }, rapikan(p.teks), salin);
    }
    if (p.jenis === 'anda') {
      return el('div', { className: 'anda' }, p.gambar?.length ? el('div', { className: 'gambar-pesan' }, p.gambar.map((g) => { const url = `/api/gambar?${new URLSearchParams({ nama: g })}`; return el('a', { href: url, target: '_blank' }, el('img', { src: url, alt: 'Gambar terlampir, buka ukuran penuh', width: 96, height: 72 })); })) : null,
        p.teks, el('time', { dateTime: new Date(p.waktu).toISOString() }, new Date(p.waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })));
    }
    if (p.jenis === 'token') return el('p', { className: 'token' }, p.model ? `${this.namaModel(p.model)}${p.effort ? `, effort ${p.effort}` : ''}. ` : '', `Token: ${ribu(p.baru)} baru, ${ribu(p.cache)} dari cache, ${ribu(p.keluar)} jawaban`);
    if (p.jenis === 'rencana') {
      const setuju = tombol(null, 'Setujui dan kerjakan', () => { setuju.disabled = true; return this.aman(async () => { try { await kirimAksi('setujuRencana', { ai: this.ai.id, model: this.pilihan().model, effort: this.pilihan().effort }); this.aturMode('auto'); } catch (e) { setuju.disabled = false; throw e; } }); }, 'utama');
      return el('div', { className: 'izin rencana' }, el('b', {}, ikon('buku'), 'Rencana selesai, belum ada yang diubah'), el('div', { className: 'baris' }, setuju, el('span', { className: 'redup' }, 'atau tulis revisinya di bawah')));
    }
    if (p.jenis !== 'izin') return el('p', { className: p.jenis }, p.teks);
    const jawab = (putusan) => (e) => {
      const semua = [...e.currentTarget.parentElement.children];
      semua.forEach((b) => { b.disabled = true; });
      return this.aman(async () => { try { await kirimAksi('izin', { ai: this.ai.id, id: p.izin, putusan }); if (p.rencana && putusan !== 'tolak') this.aturMode('auto'); } catch (x) { semua.forEach((b) => { b.disabled = false; }); throw x; } });
    };
    const status = p.rencana ? { menunggu: 'Rencana siap, belum ada yang diubah', diizinkan: 'Rencana disetujui', ditolak: 'Rencana belum disetujui', batal: 'Rencana tidak terjawab' }[p.status] : { menunggu: `Minta izin: ${p.nama}`, diizinkan: `Diizinkan: ${p.nama}`, ditolak: `Ditolak: ${p.nama}`, batal: `Izin tidak terjawab: ${p.nama}` }[p.status];
    return el('div', { className: `izin${p.status === 'menunggu' ? '' : ' beres'}` }, el('b', {}, ikon(p.rencana ? 'buku' : 'perisai'), status), p.alasan ? el('p', {}, p.alasan) : null, p.rencana ? rapikan(p.teks) : el('pre', { tabIndex: 0 }, p.teks),
      p.ubahan ? el('details', {}, el('summary', {}, 'Lihat perubahan'), kodeUbahan(p.ubahan.split('\n'), 'Perubahan yang diminta')) : null,
      p.status === 'menunggu' ? el('div', { className: 'baris' }, tombol(null, p.rencana ? 'Setujui dan kerjakan' : 'Izinkan', jawab('sekali'), 'utama'), p.bisaTerus ? tombol(null, 'Izinkan sampai selesai', jawab('terus')) : null, tombol(null, 'Tolak', jawab('tolak'))) : null);
  }

  ubahJalan({ jalan, tugas, sejak, lancar }) {
    const tadi = this.jalan;
    Object.assign(this, { jalan, tugas, sejak });
    if (tadi && !jalan && lancar !== undefined) kabari(lancar ? `${this.ai.nama} selesai` : `${this.ai.nama} berhenti`, this.terakhir ?? '', this.ai.id);
    this.segarkan(); this.gambarAntre(); gambarPapan();
  }

  ubahAntre({ antre }) { this.antre = antre ?? []; this.gambarAntre(); gambarPapan(); }

  gambarAntre() {
    this.wadahAntre.hidden = !this.antre.length;
    this.wadahAntre.replaceChildren(el('strong', {}, `Antrean (${this.antre.length})`),
      el('ol', {}, this.antre.map((a) => el('li', {}, el('span', { title: a.teks }, a.teks), tombolIkon('silang', `Hapus dari antrean: ${a.teks.slice(0, 60)}`, () => this.aman(() => kirimAksi('hapusAntre', { ai: this.ai.id, no: a.no })))))),
      ...(this.jalan ? [] : [el('p', { className: 'redup' }, 'Antrean berhenti karena perintah terakhir tidak selesai.'), el('div', {}, tombol(null, 'Lanjutkan antrean', () => this.aman(() => kirimAksi('lanjutAntre', { ai: this.ai.id }))))]));
  }

  tulisKeadaan() {
    const dtk = Math.max(0, Math.floor((Date.now() - this.sejak) / 1000));
    const teks = this.menunggu.size ? 'Minta izin' : this.jalan ? 'Bekerja' : siap(this.ai) ? '' : this.ai.tersedia ? 'Belum masuk' : 'Belum terpasang';
    if (this.keadaan.dataset.teks !== teks) { this.keadaan.dataset.teks = teks; this.keadaan.replaceChildren(teks, el('span', { ariaHidden: 'true' })); }
    this.keadaan.lastElementChild.textContent = this.jalan && !this.menunggu.size && this.sejak ? ` ${Math.floor(dtk / 60)}:${String(dtk % 60).padStart(2, '0')}` : '';
  }

  segarkan() {
    this.akar.dataset.keadaan = this.menunggu.size ? 'izin' : this.jalan ? 'kerja' : 'diam';
    this.tulisKeadaan();
    this.keping.hidden = !this.tugas; this.keping.textContent = this.tugas ?? ''; this.keping.title = this.tugas ? `Mengerjakan tugas ${this.tugas}` : '';
    this.henti.hidden = !this.jalan;
    this.kirim.replaceChildren(ikon(this.jalan ? 'tambah' : 'kirim'), this.jalan ? 'Antrekan' : 'Kirim');
    this.baru.disabled = this.jalan || !this.simpul.size;
    const d = $('dock').querySelector(`[data-ke="${this.ai.id}"]`);
    if (d) {
      d.querySelector('.lencana')?.remove();
      if (this.menunggu.size) d.append(el('span', { className: 'lencana' }, String(this.menunggu.size)));
      d.ariaLabel = this.ai.nama + (this.menunggu.size ? ', minta izin' : this.jalan ? ', sedang bekerja' : '');
      d.querySelector('.label').textContent = d.ariaLabel;
    }
    const izin = [...kolom.values()].filter((x) => x.menunggu.size).length;
    document.title = izin ? `(${izin} minta izin) AI Hub` : 'AI Hub';
  }
}

const PECAH = 'Pecah fitur berikut menjadi beberapa tugas di hub, jangan dikerjakan dulu: ';
function isiPerintah(id, teks) {
  const k = kolom.get(id);
  k.pesanGalat.hidden = true; k.teks.value = teks; buka(id); k.teks.focus(); k.teks.setSelectionRange(teks.length, teks.length);
}

// Lembar: satu dialog dipakai bergantian untuk semua isian.
const lembar = $('lembar');
$('tutup-lembar').addEventListener('click', () => lembar.close());
lembar.addEventListener('mousedown', (e) => { if (e.target === lembar) lembar.close(); });
let nomorLembar = 0;
lembar.addEventListener('close', () => { nomorLembar += 1; });
function bukaLembar(judul, isi, lebar = false) {
  nomorLembar += 1;
  $('judul-lembar').textContent = judul;
  lembar.classList.toggle('lebar', lebar);
  $('isi-lembar').replaceChildren(...[isi].flat().filter(Boolean));
  $('isi-lembar').scrollTop = 0;
  if (!lembar.open) lembar.showModal();
}
// Lembar yang isinya diambil dari server: jawaban yang terlambat dibuang kalau lembarnya sudah ditutup atau diganti.
async function lembarMuat(judul, tunggu, lebar, ambil) {
  bukaLembar(judul, el('p', { className: 'redup' }, tunggu), lebar);
  const nomor = nomorLembar;
  let isi;
  try { isi = await ambil(); } catch (e) { isi = el('p', { className: 'galat' }, e.message); }
  if (nomor === nomorLembar) bukaLembar(judul, isi, lebar);
}
const lingkup = { bukaLembar, buka, kolom, ai: () => tersedia().map((k) => k.ai), tampil: () => tampil, sempit: () => sempit.matches, latihan: () => latihan, masuk: masukLatihan, keluar: keluarLatihan };

// Panduan memakai data tiruan. Tampilan asli disimpan dulu, lalu dikembalikan setelah selesai.
let sebelumLatihan;
function masukLatihan() {
  lembar.close();
  if (!proyek || !tersedia().length) { beritahu('Panduan butuh satu proyek dan satu AI yang siap. Siapkan AI-nya lewat Kelola AI.'); return false; }
  arus?.close(); sambungan();
  sebelumLatihan = { jendela: { ...jendela }, tampil, tulisan: [...kolom.values()].map((k) => [k, k.teks.value]) };
  const opsi = el('option', { value: '' }, 'Proyek latihan');
  $('proyek').append(opsi); $('proyek').value = '';
  for (const k of Object.keys(jendela)) delete jendela[k];
  penuh = null; tampil = 'papan'; gambarJendela();
  $('lihat-tugas').click();
  papan = { tugas: [], keputusan: [] };
  for (const k of kolom.values()) { k.teks.value = ''; k.tutupMenu(); k.isi({ pesan: [], antre: [], jalan: false }); }
  latihan = buatLatihan({ ai: tersedia().map((k) => k.ai), kolom, gambar: (p) => { papan = p; gambarPapan(); } });
  latihan.papan();
  return true;
}
function keluarLatihan() {
  lembar.close(); latihan.tutup(); latihan = null;
  for (const k of kolom.values()) k.aturMode(simpanan.baca(`mode-${k.ai.id}`) ?? 'auto');
  const { jendela: tadi, tulisan } = sebelumLatihan;
  for (const k of Object.keys(jendela)) delete jendela[k];
  Object.assign(jendela, tadi); simpanan.tulis('jendela', JSON.stringify(jendela));
  penuh = null; tampil = sebelumLatihan.tampil; gambarJendela();
  for (const [k, t] of tulisan) { k.teks.value = t; k.tutupMenu(); }
  $('proyek').querySelector('option[value=""]').remove(); $('proyek').value = proyek;
  sambung();
}

// Menjalankan aksi dari sebuah tombol: dikunci selama berjalan, galat ditulis di dekatnya.
async function jalankan(t, galat, fn) {
  t.disabled = true; galat.hidden = true;
  try { await fn(); } catch (e) { galat.textContent = e.message; galat.hidden = false; } finally { t.disabled = false; }
}
const wadahGalat = () => el('p', { className: 'galat', role: 'alert', hidden: true });
function konfirmasi(judul, teks, label, fn, kelas = 'bahaya') {
  const galat = wadahGalat(), ya = tombol(null, label, () => jalankan(ya, galat, async () => { const nomor = nomorLembar; await fn(); if (nomor === nomorLembar) lembar.close(); }), kelas);
  bukaLembar(judul, [...[teks].flat().map((t) => (typeof t === 'string' ? el('p', {}, t) : t)), galat, el('div', { className: 'kaki' }, tombol(null, 'Batal', () => lembar.close()), ya)]);
}

function bukaFormTugas(t) {
  const isian = (id, label, bantuan, tag, maks) => el('div', { className: 'isian' }, el('label', { htmlFor: id }, label), bantuan ? el('p', { className: 'redup', id: `${id}-b` }, bantuan) : null,
    el(tag, { id, maxLength: maks, value: t?.[id.slice(2)] ?? '', ...(bantuan ? { 'aria-describedby': `${id}-b` } : {}), ...(tag === 'input' ? { type: 'text' } : { rows: 3 }) }));
  const lain = papan.tugas.filter((x) => x.id !== t?.id && (x.status !== 'selesai' || t?.butuh.includes(x.id)));
  const galat = wadahGalat(), simpan = el('button', { type: 'submit', className: 'tombol utama' }, t ? 'Simpan perubahan' : 'Buat tugas');
  const f = el('form', { className: 'form', onsubmit: (e) => { e.preventDefault(); jalankan(simpan, galat, async () => {
    const nilai = (n) => f.querySelector(`#t-${n}`).value.trim();
    const isi = { judul: nilai('judul'), tujuan: nilai('tujuan'), kriteria: nilai('kriteria'), area: nilai('area').split(',').map((a) => a.trim()).filter(Boolean), butuh: [...f.querySelectorAll('.centang input:checked')].map((x) => x.value) };
    const r = await kirimAksi(t ? 'ubahTugas' : 'buatTugas', t ? { id: t.id, ...isi } : isi);
    lembar.close(); beritahu(r.pesan);
  }); } },
  isian('t-judul', 'Judul', '', 'input', 80),
  isian('t-tujuan', 'Tujuan', 'Apa yang ingin dicapai. Ini yang dibaca AI, jadi tulis hal pentingnya saja.', 'textarea', 600),
  isian('t-kriteria', 'Selesai jika', 'Tanda tugasnya benar-benar selesai, misalnya test yang harus lolos.', 'textarea', 400),
  isian('t-area', 'Area file (boleh kosong)', 'Pisahkan dengan koma. Dipakai untuk memperingatkan bila dua tugas menyentuh file yang sama.', 'input', 600),
  lain.length ? [el('h3', {}, 'Tunggu tugas lain (boleh kosong)'), el('div', { className: 'centang' }, lain.map((x) => el('label', {}, el('input', { type: 'checkbox', value: x.id, checked: t?.butuh.includes(x.id) ?? false }), `${x.id}: ${x.judul}`)))] : null,
  galat, el('div', { className: 'kaki' }, tombol(null, 'Batal', () => lembar.close()), simpan));
  if (t) f.querySelector('#t-area').value = t.area.join(', ');
  bukaLembar(t ? `Ubah tugas ${t.id}` : 'Tugas baru', f);
  f.querySelector('input').focus();
}

// Tugas siap yang tidak sedang dipegang atau diantrekan AI mana pun.
const dipegang = (id) => [...kolom.values()].find((k) => k.tugas === id || k.antre.some((a) => a.teks === `Tugas ${id}`));
const penghalang = (t) => {
  if (t.menunggu.length) return `Menunggu tugas ${t.menunggu.join(', ')} selesai`;
  const belum = t.butuh.filter((b) => papan.tugas.find((x) => x.id === b)?.digabung === false);
  return belum.length ? `Menunggu hasil tugas ${belum.join(', ')} digabung` : '';
};
const bisaDibagi = () => papan.tugas.filter((t) => t.status === 'siap' && !penghalang(t) && !dipegang(t.id));

function bukaBagikan() {
  const daftar = bisaDibagi(), urut = tersedia().sort((a, b) => a.jalan - b.jalan);
  const baris = daftar.map((t, i) => {
    const s = pilihanAI(`AI untuk tugas ${t.id}`);
    s.append(el('option', { value: '' }, 'Lewati dulu'));
    s.value = urut[i % urut.length].ai.id;
    return { t, s, info: wadahGalat() };
  });
  const galat = wadahGalat(), mulai = tombol('bagi', 'Mulai semua', () => jalankan(mulai, galat, async () => {
    let gagal = 0;
    for (const b of baris.filter((x) => x.s.value && !x.beres)) {
      try {
        await kirimAksi('perintah', { ai: b.s.value, tugas: b.t.id, antre: true, ...kolom.get(b.s.value).pilihan() });
        b.beres = true; b.s.disabled = true; b.info.hidden = true;
      } catch (e) { gagal += 1; b.info.textContent = e.message; b.info.hidden = false; }
    }
    if (!gagal) { lembar.close(); beritahu(`${baris.filter((b) => b.beres).length} tugas dibagikan.`); }
  }), 'utama');
  bukaLembar('Bagikan tugas', [el('p', {}, 'Setiap AI mengerjakan tugasnya di folder terpisah. Kalau satu AI mendapat lebih dari satu tugas, sisanya masuk antrean.'),
    el('ul', { className: 'deret' }, baris.map(({ t, s, info }) => el('li', {}, el('span', { className: 'keping' }, t.id), el('div', {}, el('strong', {}, t.judul), info), s))),
    galat, el('div', { className: 'kaki' }, tombol(null, 'Batal', () => lembar.close()), mulai)]);
}

const pilihanTugas = new Map(); // pilihan user per tugas, bertahan saat papan digambar ulang
function kendaliTugas(t) {
  if (!tersedia().length) return [];
  const bawaan = pilihanTugas.get(t.id) ?? (t.oleh && kolom.get(t.oleh)?.ai.tersedia ? t.oleh : (tersedia().find((k) => !k.jalan) ?? tersedia()[0]).ai.id);
  const pilih = pilihanAI(`AI untuk tugas ${t.id}`, bawaan, () => { pilihanTugas.set(t.id, pilih.value); label(); }), galat = wadahGalat();
  const mulai = tombol(null, '', () => jalankan(mulai, galat, async () => {
    const k = kolom.get(pilih.value), r = await kirimAksi('perintah', { ai: pilih.value, tugas: t.id, antre: true, ...k.pilihan() });
    pilihanTugas.delete(t.id);
    if (r.antre) beritahu(`Tugas ${t.id} masuk antrean ${k.ai.nama}.`); else if (!penuh) buka(pilih.value);
  }));
  const label = () => { mulai.textContent = t.status === 'siap' ? 'Kerjakan' : pilih.value === t.oleh ? 'Lanjutkan' : 'Ambil alih'; };
  label();
  return [el('div', { className: 'baris' }, pilih, mulai), galat];
}

// Hasil yang tidak bisa digabung otomatis: bentrok menunggu persetujuan, sebab lain bisa dicoba lagi.
function kendaliGabung(t) {
  const galat = wadahGalat();
  if (!t.tertahan.bentrok.length) {
    const lagi = tombol('gabung', 'Coba gabungkan lagi', () => jalankan(lagi, galat, async () => beritahu((await kirimAksi('gabung', { id: t.id })).pesan)));
    return [el('span', { className: 'belum' }, 'Belum bisa digabung'), el('p', {}, `${t.tertahan.sebab}.`), el('div', { className: 'baris' }, lagi), galat];
  }
  const berkas = el('span', { className: 'kode' }, t.tertahan.bentrok.join(', '));
  const terima = tombol('gabung', 'Gabungkan hasil ini', () => jalankan(terima, galat, async () => beritahu((await kirimAksi('gabung', { id: t.id, yakin: true })).pesan)), 'utama');
  const isi = t.tertahan.periksa ? [el('span', { className: 'belum' }, 'Periksa dulu hasilnya'), el('p', {}, 'AI sudah memilih versi untuk ', berkas, ', tetapi pilihannya tidak bisa dicek otomatis. Baca jawabannya, lalu gabungkan kalau sudah benar.'), el('div', { className: 'baris' }, terima)]
    : [el('span', { className: 'belum' }, 'Bentrok, perlu persetujuanmu'), el('p', {}, 'Tugas lain mengubah bagian yang sama di ', berkas, '. Branch utama tidak berubah.')];
  if (!tersedia().length) return isi;
  const pilih = pilihanAI(`AI yang membereskan bentrok tugas ${t.id}`, pilihanTugas.get(t.id) ?? (tersedia().find((k) => !k.jalan) ?? tersedia()[0]).ai.id, () => pilihanTugas.set(t.id, pilih.value));
  const setuju = tombol(null, t.tertahan.periksa ? 'Bereskan ulang' : 'Setujui, bereskan', () => jalankan(setuju, galat, async () => {
    const { pesan } = await kirimAksi('bereskan', { id: t.id, ai: pilih.value, ...kolom.get(pilih.value).pilihan() });
    pilihanTugas.delete(t.id); beritahu(pesan);
  }), t.tertahan.periksa ? '' : 'utama');
  return [...isi, el('div', { className: 'baris' }, pilih, setuju), galat];
}

function kartu(t) {
  const pemegang = dipegang(t.id), urut = awal.ai.findIndex((a) => a.id === (pemegang?.ai.id ?? t.oleh));
  const isi = [el('span', { className: 'keping', 'data-rona': urut >= 0 ? urut % 4 : null }, t.id), el('span', { className: 'judul' }, t.judul)];
  if (t.status === 'selesai') {
    if (!t.digabung && pemegang) isi.push(oleh(pemegang.ai.id, `${pemegang.ai.nama} membereskan bentrok`));
    else if (!t.digabung) isi.push(...(t.tertahan ? kendaliGabung(t) : [el('span', { className: 'redup' }, 'Sedang digabung…')]));
    isi.push(el('div', { className: 'baris antara' }, oleh(t.oleh, namaAI(t.oleh)), tombol(null, 'Lihat hasil', () => bukaHasil(t.id))));
  } else {
    isi.push(el('details', { open: rincianTerbuka.has(t.id), ontoggle: (e) => { if (e.target.open) rincianTerbuka.add(t.id); else rincianTerbuka.delete(t.id); } }, el('summary', {}, 'Rincian'), el('p', {}, t.tujuan), el('p', {}, `Selesai jika: ${t.kriteria}`), t.area.length ? el('p', {}, `Area: ${t.area.join(', ')}`) : null,
      t.status === 'siap' && !pemegang ? el('div', { className: 'baris' }, tombol('ubah', 'Ubah', () => bukaFormTugas(t)), tombol('hapus', 'Hapus', () => konfirmasi(`Hapus tugas ${t.id}?`, `"${t.judul}" akan dihapus dari daftar. Ini tidak bisa dibatalkan.`, 'Hapus tugas', async () => beritahu((await kirimAksi('hapusTugas', { id: t.id })).pesan)), 'bahaya')) : null));
    if (pemegang) isi.push(oleh(pemegang.ai.id, pemegang.tugas === t.id ? `${pemegang.ai.nama} sedang bekerja` : `Di antrean ${pemegang.ai.nama}`));
    else if (penghalang(t)) isi.push(el('span', { className: 'redup' }, penghalang(t)));
    else {
      if (t.oleh) isi.push(oleh(t.oleh, `Dipegang ${namaAI(t.oleh)}. Kalau masih berjalan di IDE, hentikan di sana dulu.`));
      isi.push(...kendaliTugas(t));
    }
  }
  return el('li', { className: 'tugas' }, isi);
}
const rincianTerbuka = new Set();
let selesaiTerbuka = false, tundaGambar = false;

function gambarPapan() {
  const wadah = $('daftar');
  if (wadah.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') { tundaGambar = true; return; }
  tundaGambar = false;
  const semua = papan.tugas, selesai = semua.filter((t) => t.status === 'selesai').reverse();
  const kelompok = (judul, isi) => (isi.length ? el('div', { className: 'kelompok' }, el('h3', {}, `${judul} (${isi.length})`), el('ul', {}, isi.map(kartu))) : null);
  const beres = selesai.filter((t) => t.digabung);
  const isi = [
    papan.galat ? el('p', { className: 'galat' }, papan.galat) : null,
    !semua.some((t) => t.status !== 'selesai' || !t.digabung) && !papan.galat ? el('div', { className: 'kelompok kosong' }, el('div', { className: 'pemandangan' }, [...kolom.keys()].map(ikonApp)), el('strong', {}, 'Tidak ada tugas yang menunggu'), el('p', {}, 'Buat tugas sendiri, atau minta satu AI memecah sebuah fitur menjadi beberapa tugas.'),
      tersedia().length ? tombol('bagi', 'Pecah fitur jadi tugas', () => isiPerintah(tersedia()[0].ai.id, PECAH)) : null) : null,
    kelompok('Belum digabung', selesai.filter((t) => !t.digabung)),
    kelompok('Dikerjakan', semua.filter((t) => t.status === 'dikerjakan')),
    kelompok('Siap dikerjakan', semua.filter((t) => t.status === 'siap')),
    beres.length ? el('details', { className: 'kelompok', open: selesaiTerbuka || penuh === 'papan' }, el('summary', { onclick: (e) => { if (penuh !== 'papan') selesaiTerbuka = !e.currentTarget.parentElement.open; } }, `Selesai (${beres.length})`), el('ul', {}, beres.map(kartu))) : null,
  ];
  const gulir = wadah.scrollTop;
  wadah.replaceChildren(...isi.filter(Boolean));
  wadah.scrollTop = gulir;
  const bentrok = selesai.filter((t) => t.tertahan?.bentrok.length && !dipegang(t.id)).length, d = $('dock').querySelector('[data-ke="papan"]');
  d?.querySelector('.lencana')?.remove();
  if (d) { if (bentrok) d.append(el('span', { className: 'lencana' }, String(bentrok))); d.ariaLabel = bentrok ? `Tugas, ${bentrok} bentrok` : 'Tugas'; d.querySelector('.label').textContent = d.ariaLabel; }
  $('kemajuan').hidden = !semua.length;
  $('batang').max = semua.length || 1; $('batang').value = selesai.length;
  $('teks-kemajuan').textContent = `${selesai.length} dari ${semua.length} selesai`;
  $('bagikan').disabled = !tersedia().length || !bisaDibagi().length;
  $('jumlah-keputusan').textContent = papan.keputusan.length ? `(${papan.keputusan.length})` : '';
  $('keputusan').replaceChildren(...(papan.keputusan.length ? papan.keputusan.map((k) => el('li', {}, k)) : [el('li', { className: 'redup' }, 'Belum ada. AI juga mencatat di sini saat keputusannya memengaruhi tugas lain.')]));
}
$('daftar').addEventListener('focusout', () => setTimeout(() => { if (tundaGambar) gambarPapan(); }));
$('tugas-baru').addEventListener('click', () => bukaFormTugas());
$('bagikan').addEventListener('click', bukaBagikan);
for (const [id, keputusan] of [['lihat-tugas', false], ['lihat-keputusan', true]]) {
  $(id).addEventListener('click', () => {
    $('lihat-tugas').ariaPressed = String(!keputusan); $('lihat-keputusan').ariaPressed = String(keputusan);
    $('daftar').hidden = keputusan; $('panel-keputusan').hidden = !keputusan;
  });
}
$('form-keputusan').addEventListener('submit', (e) => {
  e.preventDefault();
  jalankan(e.submitter ?? e.target.querySelector('button'), e.target.querySelector('.galat'), async () => { beritahu((await kirimAksi('keputusan', { teks: $('teks-keputusan').value })).pesan); $('teks-keputusan').value = ''; });
});

const jenisBaris = (b) => (/^\+(?!\+\+ )/.test(b) ? 'plus' : /^-(?!-- )/.test(b) ? 'minus' : '');
const kodeUbahan = (baris, ariaLabel) => el('pre', { className: 'diff', tabIndex: 0, ariaLabel }, baris.map((b) => el('span', { className: jenisBaris(b) }, b || ' ')));
function perBerkas(diff) {
  const potongan = diff.trimEnd().split(/^(?=diff --git )/m).filter(Boolean);
  return potongan.map((p) => {
    const baris = p.trimEnd().split('\n'), jenis = baris.map(jenisBaris);
    const nama = baris[0].match(/ b\/(.*)$/)?.[1] ?? baris[0], hitung = (j) => jenis.filter((x) => x === j).length;
    return el('details', { className: 'berkas', open: potongan.length === 1 }, el('summary', {}, nama, ' ', el('span', {}, `${hitung('plus')} baris ditambah, ${hitung('minus')} dihapus`)),
      kodeUbahan(baris.slice(1), `Perubahan ${nama}`));
  });
}
function bukaHasil(id) {
  const ambil = (kode) => minta(`/api/hasil?${new URLSearchParams({ proyek, id, ...(kode && { kode: 1 }) })}`);
  return lembarMuat(`Hasil tugas ${id}`, 'Memuat hasil…', true, async () => {
    const h = await ambil(false), galat = wadahGalat(), kode = el('div');
    // Kode baru diambil saat diminta, supaya ringkasannya langsung terbaca.
    const lihat = tombol('kode', `Lihat perubahan kode (${h.berkas} berkas)`, () => jalankan(lihat, galat, async () => { const { diff } = await ambil(true); kode.replaceChildren(...perBerkas(diff)); lihat.hidden = true; }));
    return [
      el('div', {}, el('strong', {}, h.judul), el('p', {}, h.hasil)),
      h.digabung ? el('div', { className: 'baris' }, ikon('cek'), el('span', {}, h.berkas ? 'Sudah masuk ke branch utama.' : 'Sudah masuk ke branch utama. Tidak ada perubahan kode yang tercatat.'))
        : el('p', { className: 'belum' }, h.tertahan ? `${h.tertahan.sebab}.` : 'Belum digabung.'),
      h.berkas ? lihat : null, galat, kode,
      h.folder ? el('div', { className: 'baris' }, el('a', { className: 'tautan', href: `vscode://file/${encodeURI(h.folder)}` }, 'Buka folder tugas di VS Code'), h.digabung && h.branch ? tombol('hapus', 'Hapus folder tugas', () => konfirmasi(`Hapus folder tugas ${id}?`, [
        'Folder kerja dan branch tugas ini dihapus untuk mengosongkan disk. Semua yang sudah digabung tetap ada di branch utama.',
        ...(h.diabaikan?.length ? [el('p', { className: 'belum' }, 'Berkas berikut diabaikan git, tidak ikut digabung, dan akan hilang:'), el('ul', { className: 'kode' }, h.diabaikan.slice(0, 20).map((f) => el('li', {}, f)), h.diabaikan.length > 20 ? el('li', {}, `dan ${h.diabaikan.length - 20} lainnya`) : null)] : []),
      ], 'Hapus folder', async () => beritahu((await kirimAksi('bersihkan', { id, tahu: h.diabaikan })).pesan)), 'bahaya') : null) : null,
    ];
  });
}

const tanggal = (w) => new Date(w).toLocaleString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function bukaRiwayat(k) {
  return lembarMuat(`Riwayat ${k.ai.nama}`, 'Memuat riwayat…', false, async () => {
    const daftar = await minta(`/api/riwayat?${new URLSearchParams({ proyek, ai: k.ai.id })}`), galat = wadahGalat();
    return daftar.length ? [el('p', { className: 'redup' }, 'Membuka percakapan lama membuat AI membaca ulang isinya, jadi lebih boros token daripada sesi baru. 20 percakapan terakhir disimpan.'), galat,
      el('ul', { className: 'deret' }, daftar.map((r) => { const b = tombol(null, 'Buka', () => jalankan(b, galat, async () => { await kirimAksi('bukaRiwayat', { ai: k.ai.id, id: r.id }); lembar.close(); buka(k.ai.id); })); return el('li', {}, el('div', {}, el('strong', {}, r.judul), el('p', { className: 'redup' }, `${tanggal(r.waktu)}, ${r.perintah} perintah`)), b); }))]
      : el('div', { className: 'kosong' }, ikonApp(k.ai.id), el('strong', {}, 'Belum ada riwayat'), el('p', {}, 'Percakapan pindah ke sini saat kamu memulai sesi baru atau tugas baru.'));
  });
}

const hari = (mundur) => { const d = new Date(); d.setDate(d.getDate() - mundur); return d.toLocaleDateString('sv-SE'); };
function jumlahkan(pakai, idAI, n) {
  const j = { perintah: 0, baru: 0, cache: 0, keluar: 0 };
  for (let i = 0; i < n; i++) for (const [k, v] of Object.entries(pakai[hari(i)]?.[idAI] ?? {})) j[k] += v;
  return j;
}
async function segarkanToken() {
  try {
    const p = await minta('/api/pemakaian'), t = awal.ai.map((a) => jumlahkan(p, a.id, 1)).reduce((n, j) => n + j.baru + j.keluar, 0);
    $('token-hari-ini').textContent = `${ribu(t)} token hari ini`;
  } catch { /* onerror sudah memberi tahu */ }
}
$('pemakaian').addEventListener('click', () => lembarMuat('Pemakaian token', 'Memuat pemakaian…', false, async () => {
    const p = await minta('/api/pemakaian');
    const tabel = (judul, n) => el('div', { className: 'gulir-samping' }, el('table', { className: 'angka' }, el('caption', { className: 'redup' }, judul),
      el('tr', {}, ['AI', 'Perintah', 'Baru', 'Jawaban', 'Dari cache'].map((x) => el('th', { scope: 'col' }, x))),
      awal.ai.map((a) => { const j = jumlahkan(p, a.id, n); return el('tr', {}, el('td', {}, oleh(a.id, a.nama)), ...[j.perintah, j.baru, j.keluar, j.cache].map((x) => el('td', {}, ribu(x)))); })));
    return [tabel('Hari ini', 1), tabel('7 hari terakhir', 7),
      el('p', { className: 'redup' }, 'Hanya perintah dari dashboard ini, di semua proyek. Pemakaian lewat IDE tidak terhitung. Token dari cache jauh lebih murah daripada token baru.'),
      el('div', { className: 'kaki' }, tombol('buku', 'Cara menghemat', () => mulaiBab(lingkup, 'token')))];
}));

function bukaPasang() {
  if (!awal.folderLain.length) { bukaLembar('Pasang di proyek lain', el('p', {}, 'Semua folder proyek sudah dipasangi hub.')); return; }
  const pilih = el('select', { id: 'folder-baru', onchange: () => info() }, awal.folderLain.map((f) => el('option', {}, f.nama)));
  const peringatan = el('p', { className: 'belum' }), galat = wadahGalat();
  const info = () => { peringatan.hidden = awal.folderLain.find((f) => f.nama === pilih.value).git; };
  peringatan.textContent = 'Folder ini belum memakai git, jadi beberapa AI akan mengubah folder yang sama. Jalankan git init dan buat commit pertama dulu supaya tiap tugas terpisah.';
  info();
  const pasang = tombol('folder', 'Pasang hub', () => jalankan(pasang, galat, async () => { await kirimAksi('pasang', { folder: pilih.value }); simpanan.tulis('proyek', pilih.value); location.reload(); }), 'utama');
  bukaLembar('Pasang di proyek lain', el('div', { className: 'form' }, el('label', { htmlFor: 'folder-baru' }, 'Folder proyek'), pilih, peringatan,
    el('p', {}, 'Yang dilakukan: membuat folder .ai, menambahkan aturan hub ke AGENTS.md, menghubungkan CLAUDE.md, dan mendaftarkan hub untuk Claude, Codex, dan VS Code. Berkas yang diubah di-backup ke .ai/cadangan, dan git mengabaikan berkas hub ini.'),
    galat, el('div', { className: 'kaki' }, tombol(null, 'Batal', () => lembar.close()), pasang)));
}
$('tambah-proyek').addEventListener('click', bukaPasang);

/* Kelola AI. Kolom baru atau yang dilepas perlu halaman dimuat ulang, dilakukan setelah lembarnya ditutup. */
let muatNanti = false;
function kabarAI(data) {
  if (latihan) return;
  for (const a of data) {
    const k = kolom.get(a.id);
    if (!k) { muatNanti = true; continue; }
    const dulu = siap(k.ai);
    if (a.terpasang) k.ai.tersedia = true;
    if (a.masuk !== undefined) k.ai.masuk = a.masuk;
    if (siap(k.ai) === dulu) continue;
    k.aturSiap();
    if (!k.simpul.size) k.kosong(); else k.segarkan();
    if (proyek) { k.muatMampu(); gambarPapan(); }
  }
}
const kelola = (fokus) => bukaKelola({ bukaLembar, beritahu, minta, kirimAksi, ikonApp, kabarAI, perluMuat: () => { if (!latihan) muatNanti = true; } }, typeof fokus === 'string' ? fokus : undefined);
$('kelola-ai').addEventListener('click', kelola);
const DRAF = 'ai-hub:draf';
lembar.addEventListener('close', () => {
  if (!muatNanti) return;
  // Gambar yang belum terkirim tidak bisa dibawa melewati muat ulang, jadi user yang menentukan waktunya.
  if ([...kolom.values()].some((k) => k.lampiran.length)) { beritahu('Muat ulang halaman setelah gambarnya terkirim untuk melihat perubahan daftar AI.'); return; }
  sessionStorage.setItem(DRAF, JSON.stringify([...kolom].map(([id, k]) => [id, k.teks.value])));
  location.reload();
});
function pulihkanDraf() {
  let draf = [];
  try { draf = JSON.parse(sessionStorage.getItem(DRAF) ?? '[]'); } catch { /* rusak: diabaikan */ }
  sessionStorage.removeItem(DRAF);
  for (const [id, teks] of draf) if (teks && kolom.has(id)) kolom.get(id).teks.value = teks;
}
// Status akun ditanyakan sekali saat halaman dibuka. Kalau belum ada AI yang siap, lembarnya langsung dibuka.
async function periksaAI() {
  for (let i = 0; i < 45; i += 1) {
    if (latihan) { i -= 1; await new Promise((ok) => setTimeout(ok, 1000)); continue; }
    const data = await minta('/api/layanan').catch(() => null);
    if (!data) return;
    kabarAI(data);
    if (data.every((a) => !a.terpasang || a.masuk !== undefined)) break;
    await new Promise((ok) => setTimeout(ok, 1500));
  }
  if (!tersedia().length && !lembar.open && !latihan) kelola();
}

let sapa = !simpanan.baca('panduan-2'); // panduan berjalan sendiri pada kunjungan pertama
function sambung() {
  arus?.close();
  arus = new EventSource(`/api/arus?${new URLSearchParams({ proyek })}`);
  const dengar = (jenis, fn) => arus.addEventListener(jenis, (e) => fn(JSON.parse(e.data)));
  dengar('awal', (d) => { sambungan(); papan = d.papan; for (const [id, r] of Object.entries(d.ruang)) kolom.get(id)?.isi(r); gambarPapan(); segarkanKunci(); segarkanToken();
    for (const k of kolom.values()) if (k.mampuUntuk !== proyek) k.muatMampu();
    if (sapa && tersedia().length && !Object.values(d.ruang).some((r) => r.jalan)) mulaiBab(lingkup, 'utama');
    sapa = false; });
  dengar('papan', (d) => { papan = d; gambarPapan(); });
  dengar('gabung', (d) => { beritahu(d.pesan); if (d.bentrok) kabari(`Tugas ${d.id} bentrok`, d.pesan, 'papan'); });
  dengar('pesan', ({ ai, ...p }) => kolom.get(ai)?.terima(p));
  dengar('jalan', ({ ai, ...d }) => kolom.get(ai)?.ubahJalan(d));
  dengar('samping', ({ ai, ...d }) => kolom.get(ai)?.ubahSamping(d));
  dengar('antre', ({ ai, ...d }) => kolom.get(ai)?.ubahAntre(d));
  dengar('isi', ({ ai, ...d }) => kolom.get(ai)?.isi(d));
  dengar('kosong', ({ ai }) => kolom.get(ai)?.kosong());
  arus.onerror = () => sambungan('Terputus. Buka lagi lewat Buka Dashboard.cmd');
}
// Kunci halaman berganti setiap kali server dinyalakan ulang.
async function segarkanKunci() { try { awal.token = (await minta('/api/awal')).token; } catch { /* onerror sudah memberi tahu */ } }

try {
  gambarNotifikasi();
  awal = await minta('/api/awal');
  awal.ai.forEach((ai, i) => kolom.set(ai.id, new Kolom(ai, i)));
  $('meja').append(...[...kolom.values()].map((k) => k.akar));
  $('bilah-papan').prepend(lampu('papan'), ikonApp('papan'));
  $('papan').append(ciutan('papan', 'Tugas'));
  buatDock();
  gambarJendela();
  $('proyek').append(...awal.proyek.map((p) => el('option', {}, p)));
  if (awal.proyek.length) {
    proyek = awal.proyek.includes(simpanan.baca('proyek')) ? simpanan.baca('proyek') : awal.proyek[0];
    $('proyek').value = proyek;
    $('proyek').addEventListener('change', () => { if (latihan) { $('proyek').value = ''; return; } proyek = $('proyek').value; simpanan.tulis('proyek', proyek); pilihanTugas.clear(); rincianTerbuka.clear(); sambung(); });
    sambung();
  } else {
    $('proyek').disabled = true; $('tugas-baru').disabled = true;
    for (const k of kolom.values()) k.akar.hidden = true;
    $('daftar').replaceChildren(el('div', { className: 'kosong' }, el('div', { className: 'pemandangan' }, [...kolom.keys()].map(ikonApp)), el('strong', {}, 'Belum ada proyek'), el('p', {}, 'Pilih folder proyek yang akan dikerjakan bersama oleh semua AI.'), tombol('folder', 'Pasang di proyek', bukaPasang, 'utama')));
  }
  pulihkanDraf();
  periksaAI();
  if (awal.proyek.length) simpanan.tulis('panduan-2', 'sudah');
} catch (e) { sambungan(e.message); $('daftar').replaceChildren(); }
