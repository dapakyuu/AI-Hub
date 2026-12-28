// Lembar Kelola AI: memasang CLI, masuk ke akun, dan menambah AI lain.
import { $, el, ikon, tombol } from './alat.js';

const lama = (sejak) => { const d = Math.max(0, Math.floor((Date.now() - sejak) / 1000)); return `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}`; };
const STATUS = (a) => (a.proses && !a.proses.usai ? '' : !a.terpasang ? 'Belum terpasang' : a.masuk === undefined ? 'Memeriksa…' : a.masuk ? 'Siap dipakai' : a.masuk === false ? 'Terpasang, belum masuk' : 'Terpasang, status akun tidak bisa dicek');

export function bukaKelola(l, fokus) {
  const lembar = $('lembar'), baris = new Map(), galat = el('p', { className: 'galat', role: 'alert', hidden: true });
  const daftar = el('ul', { className: 'kelola' }, el('li', { className: 'redup' }, 'Memeriksa AI di komputer ini…')), lain = el('div', { className: 'katalog' });
  const isi = el('div', { className: 'form' }, daftar, galat, lain);
  let jeda, segera = false;

  async function lakukan(nama, badan, b) {
    galat.hidden = true;
    if (b) b.disabled = true;
    try { await l.kirimAksi(nama, badan); await muat(); return true; } catch (e) { galat.textContent = e.message; galat.hidden = false; if (b) b.disabled = false; return false; }
  }

  function panelProses(a) {
    const p = a.proses;
    if (!p) return null;
    if (p.galat) return el('p', { className: 'galat' }, p.galat);
    if (p.usai) return p.manual && a.masuk !== true ? el('p', { className: 'petunjuk' }, p.teks) : null;
    const jam = el('span', { className: 'redup' }, lama(p.sejak));
    const jeda1 = setInterval(() => { if (!jam.isConnected) clearInterval(jeda1); else jam.textContent = lama(p.sejak); }, 1000);
    const batal = tombol(null, 'Batalkan', () => lakukan('batalProses', { ai: a.id }, batal));
    const kotakKode = el('input', { type: 'text', id: `kode-${a.id}`, autocomplete: 'off', spellcheck: false });
    return el('div', { className: 'proses' },
      el('div', { className: 'baris', role: 'status' }, el('strong', {}, p.teks), jam),
      p.jenis === 'pasang' ? el('progress', { max: 100, ariaLabel: 'Kemajuan unduhan', ...(p.persen === null ? {} : { value: p.persen }) }) : null,
      p.kode ? el('div', { className: 'baris' }, el('code', { className: 'kode-masuk' }, p.kode), tombol('salin', 'Salin kode', () => navigator.clipboard.writeText(p.kode).then(() => l.beritahu('Kode disalin.')))) : null,
      el('div', { className: 'baris' }, p.url ? el('a', { className: 'tombol utama', href: p.url, target: '_blank', rel: 'noopener noreferrer' }, ikon('keluar'), 'Buka halaman masuk') : null, batal),
      p.butuhKode ? el('details', {}, el('summary', {}, 'Halaman itu memberi kode untuk ditempel?'), el('form', { className: 'baris', onsubmit: (e) => { e.preventDefault(); lakukan('kodeMasuk', { ai: a.id, kode: kotakKode.value }); } }, el('label', { htmlFor: kotakKode.id }, 'Kode'), kotakKode, el('button', { type: 'submit', className: 'tombol' }, 'Kirim'))) : null);
  }

  function gambarBaris(a) {
    const jalan = a.proses && !a.proses.usai, aksi = [];
    const kerja = (gambar, teks, nama, badan = {}, kelas = '') => { const b = tombol(gambar, teks, () => lakukan(nama, { ai: a.id, ...badan }, b), kelas); return b; };
    if (!jalan) {
      if (!a.terpasang) aksi.push(kerja('tambah', 'Pasang', 'pasangAI', {}, 'utama'));
      else if (a.masuk === false && a.cara.length) aksi.push(...a.cara.map((c, i) => { const b = kerja(i ? null : 'keluar', a.cara.length > 1 ? c.nama : 'Masuk', 'masukAI', { cara: c.id }, i ? '' : 'utama'); b.title = c.ket; return b; }));
      else if (a.masuk === false) aksi.push(kerja('keluar', 'Masuk', 'masukAI', {}, 'utama'));
      else if (a.masuk && (a.jenis !== 'acp' || a.cara.length === 1)) aksi.push(kerja(null, 'Ganti akun', 'masukAI', a.jenis === 'acp' ? { cara: a.cara[0].id } : {}));
      if (a.terpasang && (a.masuk === null || a.masuk === false || a.proses?.manual)) aksi.push(kerja(null, 'Periksa lagi', 'periksaAI'));
      if (a.dariSini) aksi.push(kerja(null, 'Perbarui', 'pasangAI'));
      const lepas = tombol('hapus', 'Lepas', () => {
        if (lepas.dataset.yakin) { lakukan('lepasAI', { ai: a.id }, lepas).then((ok) => { if (ok) l.perluMuat(); }); return; }
        lepas.dataset.yakin = '1'; lepas.lastChild.textContent = 'Ya, lepas dari daftar';
        setTimeout(() => { if (lepas.isConnected) { delete lepas.dataset.yakin; lepas.lastChild.textContent = 'Lepas'; } }, 5000);
      });
      lepas.title = a.dariSini ? 'Hapus dari daftar beserta CLI yang dipasang dari sini. Percakapan tetap disimpan.' : 'Hapus dari daftar. Percakapan dan CLI-nya tidak dihapus.';
      if (baris.size > 1) aksi.push(lepas);
    }
    return [l.ikonApp(a.id, a), el('div', { className: 'keterangan' }, el('strong', {}, a.nama), el('span', { className: a.masuk === false || !a.terpasang ? 'belum' : 'redup' }, STATUS(a)),
      a.kunci ? el('span', { className: 'belum' }, `Memakai kunci API ${a.kunci} dari komputermu. Pemakaiannya bisa ditagih oleh pembuatnya.`) : null,
      a.galat && a.masuk === null ? el('span', { className: 'redup' }, a.galat) : null), aksi.length ? el('div', { className: 'baris' }, aksi) : null, panelProses(a)].filter(Boolean);
  }

  async function muat() {
    clearTimeout(jeda);
    if (!isi.isConnected || !lembar.open) return;
    let data;
    try { data = await l.minta('/api/layanan'); } catch (e) { daftar.replaceChildren(el('li', { className: 'galat' }, e.message)); return; }
    if (!isi.isConnected) return;
    const ada = new Set(data.map((a) => a.id));
    for (const [id, b] of baris) if (!ada.has(id)) { b.simpul.remove(); baris.delete(id); }
    if (!baris.size) daftar.replaceChildren();
    const baruDatang = data.filter((a) => !baris.has(a.id));
    for (const a of baruDatang) { const b = { simpul: el('li', { 'data-ai': a.id }), isi: '' }; baris.set(a.id, b); daftar.append(b.simpul); }
    // Baris yang tidak berubah tidak digambar ulang, supaya isian dan fokusnya tidak hilang.
    for (const a of data) {
      const b = baris.get(a.id), kini = JSON.stringify([a, baris.size > 1]);
      if (b.isi === kini) continue;
      b.isi = kini;
      const fokusDi = b.simpul.contains(document.activeElement);
      b.simpul.replaceChildren(...gambarBaris(a));
      if (fokusDi) (b.simpul.querySelector('a, button') ?? lembar.querySelector('button')).focus();
    }
    l.kabarAI(data);
    if (segera) { segera = false; baris.get(data.at(-1).id).simpul.scrollIntoView({ block: 'nearest' }); }
    jeda = setTimeout(muat, data.some((a) => (a.proses && !a.proses.usai) || (a.terpasang && a.masuk === undefined)) ? 1000 : 5000);
  }

  async function muatKatalog() {
    lain.replaceChildren(el('h3', {}, 'Tambah AI'), el('p', { className: 'redup' }, 'Mengambil daftar AI…'));
    let k;
    try { k = await l.minta('/api/katalog'); } catch (e) {
      lain.replaceChildren(el('h3', {}, 'Tambah AI'), el('p', { className: 'galat' }, e.message), tombol(null, 'Coba lagi', muatKatalog)); return;
    }
    const butir = (x) => {
      const b = tombol('tambah', 'Tambah', async () => { segera = true; if (await lakukan('tambahAI', x.akun ? { akun: x.akun } : { asal: x.id }, b)) { l.perluMuat(); muatKatalog(); } else segera = false; });
      b.ariaLabel = `Tambah ${x.nama}`;
      return el('li', { 'data-cari': `${x.nama} ${x.pembuat} ${x.ket}`.toLowerCase() }, el('div', { className: 'keterangan' }, el('strong', {}, x.nama),
        el('span', { className: 'redup' }, [x.pembuat, x.dari && `diunduh dari ${x.dari}`].filter(Boolean).join(', ')), x.ket ? el('span', {}, x.ket) : null, x.situs ? el('a', { href: x.situs, target: '_blank', rel: 'noopener noreferrer' }, 'Situs dan ketentuan') : null), b);
    };
    const utama = [...k.akun, ...k.lain.slice(0, k.utama)], sisa = k.lain.slice(k.utama), semua = el('ul', { className: 'kelola' }, sisa.map(butir)), kosong = el('p', { className: 'redup', hidden: true }, 'Tidak ada yang cocok.');
    const cari = el('input', { type: 'text', id: 'cari-ai', autocomplete: 'off', oninput: () => { const q = cari.value.trim().toLowerCase(); let n = 0; for (const s of semua.children) { s.hidden = !s.dataset.cari.includes(q); n += !s.hidden; } kosong.hidden = n > 0; } });
    lain.replaceChildren(el('h3', {}, 'Tambah AI'), el('p', { className: 'redup' }, 'CLI diunduh langsung dari pembuatnya, lalu kamu masuk dengan akunmu sendiri di browser. Biaya dan ketentuannya mengikuti pembuatnya.'),
      el('ul', { className: 'kelola' }, utama.map(butir)), sisa.length ? el('details', {}, el('summary', {}, `AI lain dari daftar resmi ACP (${sisa.length})`), el('div', { className: 'isian' }, el('label', { htmlFor: 'cari-ai' }, 'Cari'), cari), semua, kosong) : '');
  }

  l.bukaLembar('Kelola AI', isi, true);
  muat().then(() => { if (fokus) baris.get(fokus)?.simpul.querySelector('button')?.focus(); });
  muatKatalog();
}
