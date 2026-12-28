// Tur: menyorot tombol asli langkah demi langkah. Latihan: AI dan server tiruan di browser,
// jadi semua tombol bisa dicoba tanpa token dan tanpa menyentuh file proyek.
import { $, el, tombol } from './alat.js';

export function buatLatihan({ ai, kolom, gambar }) {
  const tugas = [], keputusan = [], jam = new Set();
  const ruang = new Map(ai.map((a) => [a.id, { pesan: [], antre: [], lama: [], jalan: false, tugas: null, putaran: 0 }]));
  let no = 0, mintaIzin = false;
  const nanti = (ms, fn) => { const t = setTimeout(() => { jam.delete(t); fn(); }, ms); jam.add(t); };
  const papan = () => gambar({ tugas: tugas.map((t) => ({ ...t })), keputusan: [...keputusan] });
  const kabar = (id, p) => { const m = { no: ++no, waktu: Date.now(), ...p }; ruang.get(id).pesan.push(m); kolom.get(id).terima(m); return m; };
  const cari = (id) => tugas.find((t) => t.id === id);

  function berhenti(id, lancar) {
    const r = ruang.get(id);
    Object.assign(r, { jalan: false, tugas: null, putaran: r.putaran + 1 });
    kolom.get(id).ubahJalan({ jalan: false, tugas: null, lancar });
    if (lancar && r.antre.length) nanti(500, () => { const b = r.antre.shift(); kolom.get(id).ubahAntre(r); mulai(id, b); });
  }
  function selesai(id) {
    const t = cari(ruang.get(id).tugas);
    if (t) { Object.assign(t, { status: 'selesai', digabung: false, hasil: 'Contoh hasil: perubahan dibuat dan test lolos.' }); nanti(900, () => { t.digabung = true; papan(); }); }
    kabar(id, { jenis: 'ai', teks: t ? `Tugas ${t.id} selesai. Ini jawaban contoh, tidak ada AI yang dipanggil.` : 'Ini jawaban contoh. Tidak ada AI yang dipanggil, jadi tidak memakai token.' });
    if (ruang.get(id).plan) kabar(id, { jenis: 'rencana' });
    berhenti(id, true); papan();
  }
  function kosongkan(id) {
    const r = ruang.get(id), awal = r.pesan.find((p) => p.jenis === 'anda');
    if (awal) r.lama.unshift({ id: String(++no), judul: awal.teks, waktu: Date.now(), perintah: r.pesan.filter((p) => p.jenis === 'anda').length, pesan: r.pesan });
    r.pesan = []; kolom.get(id).kosong();
  }
  function mulai(id, { teks, tugas: idTugas, mode }) {
    const r = ruang.get(id), putaran = ++r.putaran, lanjut = (ms, fn) => nanti(ms, () => { if (r.putaran === putaran) fn(); });
    if (/^\/clear\b/.test(teks ?? '')) { kosongkan(id); return; }
    Object.assign(r, { jalan: true, tugas: idTugas ?? null, plan: mode === 'plan' && !idTugas });
    if (idTugas) Object.assign(cari(idTugas), { status: 'dikerjakan', oleh: id });
    kolom.get(id).ubahJalan({ jalan: true, tugas: r.tugas, sejak: Date.now() });
    kabar(id, { jenis: 'anda', teks: idTugas ? `Tugas ${idTugas}` : teks }); papan();
    if (/^\/compact\b/.test(teks ?? '')) { lanjut(700, () => { kabar(id, { jenis: 'info', teks: 'Percakapan diringkas (contoh).' }); berhenti(id, true); }); return; }
    lanjut(500, () => kabar(id, { jenis: 'alat', nama: 'Read', teks: 'harga.js' }));
    if (idTugas && mintaIzin) {
      mintaIzin = false;
      lanjut(1000, () => kabar(id, { jenis: 'izin', izin: `latihan-${no}`, status: 'menunggu', nama: 'Bash', teks: 'rm -r hasil-lama', bisaTerus: false }));
    } else lanjut(idTugas ? 6000 : 1500, () => selesai(id));
  }

  const samping = new Map(ai.map((a) => [a.id, { pesan: [], jalan: false }]));
  const kabarSamping = (id) => kolom.get(id).ubahSamping(structuredClone(samping.get(id)));

  const aksi = {
    samping({ ai: id, teks }) {
      const s = samping.get(id);
      if (s.jalan) throw new Error('Pertanyaan sampingan sebelumnya masih dijawab');
      s.pesan.push({ jenis: 'anda', teks, waktu: Date.now() }); s.jalan = true; kabarSamping(id);
      nanti(900, () => { if (!s.jalan) return; s.pesan.push({ jenis: 'ai', teks: 'Ini jawaban contoh. Percakapan utama tidak berubah.' }); s.jalan = false; kabarSamping(id); });
      return {};
    },
    hentiSamping({ ai: id }) { samping.get(id).jalan = false; kabarSamping(id); return {}; },
    bersihkanSamping({ ai: id }) { Object.assign(samping.get(id), { pesan: [], jalan: false }); kabarSamping(id); return {}; },
    buatTugas({ judul, tujuan, kriteria, area, butuh }) {
      if (!judul || !tujuan || !kriteria) throw new Error('Isi judul, tujuan, dan kapan tugasnya selesai.');
      const id = String.fromCharCode(65 + tugas.length);
      tugas.push({ id, judul, tujuan, kriteria, area, butuh, menunggu: [], status: 'siap', oleh: null }); papan();
      return { pesan: `Tugas ${id} dibuat.` };
    },
    perintah({ ai: id, teks, tugas: idTugas, mode }) {
      const r = ruang.get(id);
      if (!r.jalan) { mulai(id, { teks, tugas: idTugas, mode }); return {}; }
      r.antre.push({ no: ++no, teks: idTugas ? `Tugas ${idTugas}` : teks, tugas: idTugas }); kolom.get(id).ubahAntre(r);
      return { antre: true };
    },
    izin({ ai: id, id: izin, putusan }) {
      const p = ruang.get(id).pesan.find((x) => x.izin === izin);
      p.status = putusan === 'tolak' ? 'ditolak' : 'diizinkan'; kolom.get(id).terima(p);
      const putaran = ruang.get(id).putaran;
      nanti(1200, () => { if (ruang.get(id).putaran === putaran) selesai(id); });
      return {};
    },
    henti({ ai: id }) { kabar(id, { jenis: 'info', teks: 'Dihentikan.' }); berhenti(id, false); return {}; },
    hapusAntre({ ai: id, no: n }) { const r = ruang.get(id); r.antre = r.antre.filter((a) => a.no !== n); kolom.get(id).ubahAntre(r); return {}; },
    baru({ ai: id }) { kosongkan(id); return {}; },
    bukaRiwayat({ ai: id, id: n }) { const r = ruang.get(id), l = r.lama.find((x) => x.id === n); r.lama = r.lama.filter((x) => x !== l); r.pesan = l.pesan; kolom.get(id).isi(r); return {}; },
    setujuRencana({ ai: id }) { mulai(id, { teks: 'Rencana disetujui. Kerjakan sekarang.' }); return {}; },
    bereskan({ ai: id, id: idTugas }) {
      const r = ruang.get(id), t = cari(idTugas);
      if (r.jalan) throw new Error('AI ini masih bekerja. Pilih AI lain.');
      Object.assign(r, { jalan: true, tugas: idTugas, plan: false }); const putaran = ++r.putaran;
      kolom.get(id).ubahJalan({ jalan: true, tugas: idTugas, sejak: Date.now() }); kabar(id, { jenis: 'anda', teks: `Bereskan bentrok tugas ${idTugas}` }); papan();
      nanti(3000, () => { if (r.putaran !== putaran) return; kabar(id, { jenis: 'ai', teks: 'Bentroknya sudah dibereskan (contoh).' }); Object.assign(t, { tertahan: null, digabung: true }); berhenti(id, true); papan(); });
      return { pesan: `Bentrok tugas ${idTugas} sedang dibereskan (contoh).` };
    },
  };
  // Kelola AI: satu AI contoh yang belum masuk, supaya alurnya bisa dicoba tanpa akun.
  const layanan = [...ai.map((a) => ({ id: a.id, nama: a.nama, jenis: a.jenis, ikon: a.ikon, terpasang: true, dariSini: false, masuk: true, cara: [], proses: null }))];
  const proses = (a, jenis, teks, ms, lain, usai) => { a.proses = { jenis, teks, persen: null, usai: false, sejak: Date.now(), ...lain }; nanti(ms, () => { if (a.proses?.usai === false) { a.proses = null; usai(); } }); };
  Object.assign(aksi, {
    tambahAI({ asal, akun }) { const a = { id: 'contoh', nama: asal ? 'AI contoh' : `Akun ${akun} contoh`, jenis: akun ?? 'acp', terpasang: false, dariSini: true, cara: [], proses: null }; layanan.push(a); proses(a, 'pasang', 'Mengunduh (contoh)', 2500, {}, () => { a.terpasang = true; a.masuk = false; }); return {}; },
    masukAI({ ai: id }) { const a = layanan.find((x) => x.id === id); proses(a, 'masuk', 'Selesaikan di browser yang terbuka (contoh, tidak ada yang dibuka)', 3000, {}, () => { a.masuk = true; }); return {}; },
    batalProses({ ai: id }) { const a = layanan.find((x) => x.id === id); a.proses = { ...a.proses, usai: true, galat: 'Dibatalkan.' }; return {}; },
    pasangAI({ ai: id }) { const a = layanan.find((x) => x.id === id); proses(a, 'pasang', 'Mengunduh (contoh)', 2500, {}, () => { a.terpasang = true; a.masuk ??= false; }); return {}; },
    lepasAI({ ai: id }) { if (id !== 'contoh') throw new Error('Di latihan, hanya AI contoh yang bisa dilepas.'); layanan.splice(layanan.findIndex((x) => x.id === id), 1); return {}; },
  });
  const baca = {
    layanan: () => layanan,
    katalog: () => ({ akun: [], utama: 1, lain: layanan.some((a) => a.id === 'contoh') ? [] : [{ id: 'contoh', nama: 'AI contoh', ket: 'Di pemakaian nyata, di sini ada Gemini, Grok, Antigravity, dan lainnya.', pembuat: 'Latihan', dari: 'latihan', situs: null }] }),
    hasil: (q) => { const t = cari(q.get('id')); return { judul: t.judul, hasil: t.hasil, oleh: t.oleh, utama: 'main', branch: 'contoh', digabung: t.digabung, tertahan: t.tertahan, berkas: 1, diabaikan: [], diff: !q.has('kode') ? '' : 'diff --git a/harga.js b/harga.js\n@@ -1,2 +1,2 @@\n-export const diskon = 0;\n+export const diskon = 0.1;\n export const ongkir = 10000;\n' }; },
    riwayat: (q) => ruang.get(q.get('ai')).lama,
  };

  return {
    ruang, samping, tugas, layanan, cari, papan, kabar,
    contohTugas: (judul) => aksi.buatTugas({ judul, tujuan: 'Contoh tugas untuk latihan.', kriteria: 'Test lolos', area: [], butuh: [] }),
    contohBentrok: () => { aksi.buatTugas({ judul: 'Ongkir gratis di atas 200 ribu', tujuan: 'Contoh tugas untuk latihan.', kriteria: 'Test lolos', area: [], butuh: [] }); Object.assign(tugas.at(-1), { status: 'selesai', oleh: ai[0].id, hasil: 'Contoh hasil.', digabung: false, tertahan: { sebab: 'Bentrok dengan main di: harga.js. Branch utama tidak berubah', bentrok: ['harga.js'] } }); papan(); },
    mintaIzin: () => { mintaIzin = true; },
    perintah: aksi.perintah,
    // undefined berarti permintaan baca yang aman diteruskan ke server asli. Aksi tidak pernah diteruskan.
    jawab(url, badan) {
      const u = new URL(url, location.href), nama = u.pathname.split('/').pop(), fn = badan ? aksi[nama] : baca[nama];
      if (!fn) return badan ? Promise.reject(new Error('Tombol ini tidak dipakai di latihan.')) : undefined;
      return (async () => structuredClone(await fn(badan ?? u.searchParams)))();
    },
    tutup() { jam.forEach(clearTimeout); jam.clear(); },
  };
}

/* Bentuk langkah: { panel, sasaran, judul, teks, ... }
   sampai + lakukan : menunggu user melakukannya sendiri di elemen yang disorot
   contoh           : isian yang harus terisi
   tanpa keduanya   : penjelasan, elemen yang disorot tidak bisa diklik */
export function mulaiTur(l, { nama, langkah }, tutup) {
  const lembar = $('lembar'), sorot = el('div', { className: 'sorot' }), kartu = el('div', { className: 'kartu' });
  const wadah = el('div', { id: 'tur', popover: 'manual', role: 'dialog', ariaLabel: `Panduan: ${nama}` }, sorot, kartu);
  let n = 0, kini = null, lanjut = null;
  const aksi = (s) => Boolean(s.sampai || s.contoh);

  // Lembar modal membuat elemen di luarnya tidak aktif, jadi tur pindah ke dalamnya selama lembar terbuka.
  function pasang() {
    const induk = lembar.open ? lembar : document.body;
    if (wadah.parentNode !== induk) { induk.append(wadah); wadah.showPopover(); }
  }
  function letak() {
    const s = langkah[n], baru = s.sasaran?.() ?? null, terlihat = baru?.getClientRects().length ? baru : null;
    if (terlihat !== kini) { kini = terlihat; kini?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (kini && aksi(s)) fokus(s); }
    wadah.classList.toggle('tanpa-sasaran', !kini);
    const k = kartu.getBoundingClientRect(), jarak = 16, tepi = 12, jepit = (x, maks) => Math.max(tepi, Math.min(x, maks - tepi));
    if (!kini) { Object.assign(kartu.style, { left: `${(innerWidth - k.width) / 2}px`, top: `${(innerHeight - k.height) / 2}px` }); return; }
    const r = kini.getBoundingClientRect(), s2 = 5;
    const kiri = Math.max(3, r.left - s2), atas = Math.max(3, r.top - s2), kanan = Math.min(innerWidth - 3, r.right + s2), bawah = Math.min(innerHeight - 3, r.bottom + s2);
    Object.assign(sorot.style, { left: `${kiri}px`, top: `${atas}px`, width: `${kanan - kiri}px`, height: `${bawah - atas}px` });
    const x = jepit(kiri, innerWidth - k.width), y = jepit(atas, innerHeight - k.height);
    const [px, py] = [[x, bawah + jarak, bawah + jarak + k.height < innerHeight - 8], [x, atas - jarak - k.height, atas - jarak - k.height > 8],
      [kanan + jarak, y, kanan + jarak + k.width < innerWidth - 8], [kiri - jarak - k.width, y, kiri - jarak - k.width > 8],
      [innerWidth - k.width - tepi, innerHeight - k.height - tepi, true]].find((p) => p[2]);
    Object.assign(kartu.style, { left: `${px}px`, top: `${py}px` });
  }
  const isian = () => kini?.querySelector('input, textarea') ?? kini;
  const fokus = (s) => (s.contoh || s.ketik ? isian() : kini.matches('button, select') ? kini : kini.querySelector('button.utama, button'))?.focus({ preventScroll: true });

  function gambar() {
    const s = langkah[n], akhir = n === langkah.length - 1;
    if (s.panel) l.buka(s.panel());
    kini = null; lanjut = null;
    const kanan = el('div', { className: 'baris' });
    if (n && !aksi(s) && !langkah[n - 1].sampai) kanan.append(tombol(null, 'Kembali', () => { n -= 1; gambar(); }));
    if (s.sampai) kanan.append(tombol(null, 'Lakukan untuk saya', () => { if (kini) (s.lakukan ?? (() => kini.click()))(kini); }));
    else {
      if (s.contoh) kanan.append(tombol(null, 'Isi contoh', () => { if (kini) { isian().value = s.contoh; lanjut.disabled = false; lanjut.focus(); } }));
      kanan.append(lanjut = tombol(null, akhir ? 'Selesai' : 'Berikutnya', () => maju(), 'utama'));
    }
    kartu.replaceChildren(
      el('div', { className: 'kepala-tur' }, el('span', { className: 'redup' }, `Langkah ${n + 1} dari ${langkah.length}`), el('button', { type: 'button', className: 'tautan', onclick: () => tutup(false) }, 'Akhiri')),
      el('progress', { max: langkah.length, value: n + 1, ariaLabel: 'Kemajuan panduan' }),
      el('div', { ariaLive: 'polite' }, el('strong', {}, s.judul), el('p', {}, s.teks)), kanan);
    detak();
    if (!aksi(s)) lanjut.focus({ preventScroll: true });
  }
  function maju() {
    langkah[n].usai?.();
    if (n === langkah.length - 1) { tutup(true); return; }
    n += 1; gambar();
  }
  function detak() {
    pasang();
    const s = langkah[n];
    if (s.sampai?.()) { maju(); return; }
    letak();
    if (s.contoh && lanjut) lanjut.disabled = !isian()?.value.trim();
  }
  // Selama tur hanya elemen yang disorot dan kartunya yang menanggapi klik.
  const jaga = (e) => {
    if (!e.isTrusted || kartu.contains(e.target) || (aksi(langkah[n]) && kini?.contains(e.target))) return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  const papanTik = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); tutup(false); } };
  for (const j of ['click', 'mousedown', 'dragover', 'drop']) document.addEventListener(j, jaga, true);
  document.addEventListener('keydown', papanTik, true);
  lembar.addEventListener('close', pasang);
  const jam = setInterval(detak, 100);
  gambar();
  return () => {
    clearInterval(jam);
    for (const j of ['click', 'mousedown', 'dragover', 'drop']) document.removeEventListener(j, jaga, true);
    document.removeEventListener('keydown', papanTik, true);
    lembar.removeEventListener('close', pasang);
    wadah.remove();
  };
}
