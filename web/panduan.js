// Isi panduan: tiap bab adalah rangkaian langkah yang disorot di layar dengan data latihan.
import { $, el, ikon, simpanan } from './alat.js';
import { mulaiTur } from './tur.js';

const isiTeks = (form, teks) => { const t = form.querySelector('textarea'); t.value = teks; t.dispatchEvent(new Event('input')); return t; };
const tombolBerisi = (wadah, teks) => [...(wadah?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim() === teks) ?? null;

function daftarBab(l) {
  const satu = () => l.ai()[0].id, k = () => l.kolom.get(satu()), lat = () => l.latihan();
  const lembar = $('lembar'), diLembar = (s) => (lembar.open ? lembar.querySelector(s) : null), kolomIsian = (id) => () => diLembar(`#${id}`)?.closest('.isian') ?? null;
  const peminta = () => [...l.kolom.values()].find((x) => x.menunggu.size);
  const tombolKode = () => [...(lembar.open ? lembar.querySelectorAll('button') : [])].find((b) => /^Lihat perubahan kode/.test(b.textContent)) ?? null;
  const papan = () => 'papan', kartuIzin = () => peminta()?.obrolan.querySelector('.izin:not(.beres)') ?? null;
  const langkahModel = [
    { panel: satu, sasaran: () => k().mode, judul: 'Pilih mode', teks: 'Auto: AI bekerja sendiri dan hanya bertanya sebelum menghapus atau membuang pekerjaan. Plan: AI menyusun rencana dulu, dan kode berubah setelah kamu setujui. Manual: setiap perubahan dan perintah minta izin.' },
    { panel: satu, sasaran: () => k().model, judul: 'Pilih model dan versinya', teks: 'Misalnya Opus 5.6 untuk pekerjaan sulit, atau Haiku 5.5 untuk yang ringan. Pilihanmu diingat untuk tiap AI dan juga dipakai saat mengerjakan tugas.' },
    { panel: satu, sasaran: () => k().effort, judul: 'Atur effort', teks: 'Effort adalah seberapa dalam AI berpikir. High lebih teliti, tetapi lebih lama dan lebih banyak memakai token. Low cocok untuk pekerjaan sederhana.' },
  ];

  return [
    { id: 'utama', nama: 'Dari tugas sampai digabung', ket: 'Alur lengkap, mulai dari sini', ikon: 'puncak', siap: () => { lat().contohTugas('Perbaiki warna tombol bayar'); lat().mintaIzin(); }, langkah: [
      { sasaran: () => document.querySelector('[data-tur="proyek"]'), judul: 'Ini latihan, jadi aman dicoba', teks: 'Di sini kamu memilih proyek. Sekarang dipakai proyek latihan: AI-nya tiruan, tidak ada token terpakai, dan tidak ada file yang berubah.' },
      { panel: papan, sasaran: () => $('tugas-baru'), judul: 'Klik Tugas baru', teks: 'Tugas cukup ditulis sekali. Semua AI bisa membacanya tanpa dijelaskan ulang.', sampai: () => Boolean(diLembar('#t-judul')) },
      { sasaran: kolomIsian('t-judul'), judul: 'Tulis judulnya', teks: 'Pendek saja, satu tugas satu tujuan.', contoh: 'Tambah diskon di keranjang' },
      { sasaran: kolomIsian('t-tujuan'), judul: 'Tulis tujuannya', teks: 'Ini yang dibaca AI, jadi tulis hal yang penting saja.', contoh: 'Pembeli melihat potongan 10% di total keranjang.' },
      { sasaran: kolomIsian('t-kriteria'), judul: 'Tulis tanda selesainya', teks: 'AI berhenti setelah ini terpenuhi.', contoh: 'Test keranjang lolos.' },
      { sasaran: () => diLembar('button[type="submit"]'), judul: 'Klik Buat tugas', teks: 'Tugasnya masuk ke daftar di jendela Tugas.', sampai: () => lat().tugas.length > 1 && !lembar.open },
      { panel: papan, sasaran: () => $('bagikan'), judul: 'Klik Bagikan', teks: 'Sekarang ada dua tugas yang siap. Keduanya bisa dibagi ke AI yang berbeda sekaligus.', sampai: () => Boolean(diLembar('.deret')) },
      { sasaran: () => diLembar('.deret'), judul: 'Satu tugas untuk satu AI', teks: 'Tiap tugas sudah dipasangkan dengan AI yang sedang kosong. Di pemakaian nyata, kamu bisa mengganti AI-nya di sini.' },
      { sasaran: () => tombolBerisi(lembar, 'Mulai semua'), judul: 'Klik Mulai semua', teks: 'Semua AI mulai bekerja bersamaan di folder masing-masing.', sampai: () => lat().tugas.some((t) => t.status !== 'siap') && !lembar.open },
      { sasaran: () => $('dock').querySelector('.lencana')?.closest('button'), judul: 'Ada AI yang minta izin', teks: 'Di mode auto ini jarang terjadi, hanya sebelum AI menghapus sesuatu. Angka merah di Dock berarti AI itu menunggu jawabanmu. Klik ikonnya.', sampai: () => l.tampil() === peminta()?.ai.id && lat().dibuka, lakukan: (s) => s.click() },
      { panel: () => peminta().ai.id, sasaran: () => kartuIzin()?.querySelector('.baris'), judul: 'Baca perintahnya, lalu jawab', teks: 'Izinkan menjalankannya sekali. Tolak membuat AI mencari cara lain.', sampai: () => !peminta(), lakukan: (s) => s.querySelector('button').click() },
      { panel: papan, sasaran: () => (lat().tugas.some((t) => t.digabung) ? $('daftar').querySelector('details.kelompok > summary') : null), judul: 'Hasilnya digabung otomatis', teks: 'Tunggu sebentar sampai tugasnya selesai. Hasil yang tidak bentrok langsung masuk ke branch utama di komputermu, tanpa token dan tanpa push. Lalu klik Selesai.', sampai: () => lat().tugas.some((t) => t.digabung) && Boolean($('daftar').querySelector('details.kelompok')?.open) },
      { panel: papan, sasaran: () => tombolBerisi($('daftar'), 'Lihat hasil'), judul: 'Klik Lihat hasil', teks: 'Ringkasan dari AI muncul lebih dulu. Kodenya tidak langsung ditampilkan.', sampai: () => Boolean(tombolKode()) },
      { sasaran: () => tombolKode(), judul: 'Klik Lihat perubahan kode', teks: 'Kodenya baru dimuat setelah kamu minta.', sampai: () => Boolean(diLembar('.berkas')) },
      { sasaran: () => diLembar('.berkas'), judul: 'Periksa perubahannya', teks: 'Hijau berarti baris ditambah, merah berarti baris dihapus.', usai: () => lembar.close() },
      { sasaran: () => $('dock').querySelector('[data-ke="panduan"]'), judul: 'Selesai', teks: 'Itu seluruh alurnya. Klik ikon buku ini kapan saja untuk mengulang atau mencoba panduan lain.' },
    ] },
    { id: 'bentrok', nama: 'Membereskan bentrok', ket: 'Saat dua tugas mengubah baris yang sama', ikon: 'gabung', siap: () => lat().contohBentrok(), langkah: [
      { panel: papan, sasaran: () => $('daftar').querySelector('.tugas'), judul: 'Tugas ini bentrok', teks: 'Tugas lain sudah lebih dulu mengubah bagian yang sama. Ini satu-satunya penggabungan yang menunggu persetujuanmu, dan branch utama belum berubah.' },
      { panel: papan, sasaran: () => tombolBerisi($('daftar'), 'Setujui, bereskan')?.closest('.baris'), judul: 'Pilih AI, lalu setujui', teks: 'AI itu hanya menyunting berkas yang bentrok di folder tugasnya. Setelah beres, hasilnya digabung otomatis.', sampai: () => !lat().tugas[0].tertahan || [...l.kolom.values()].some((x) => x.tugas), lakukan: (s) => s.querySelector('button').click() },
      { panel: papan, sasaran: () => (lat().tugas[0].digabung ? $('daftar').querySelector('details.kelompok > summary') : $('daftar').querySelector('.tugas')), judul: 'Selesai sendiri', teks: 'Begitu AI selesai, tugasnya pindah ke Selesai. Kalau tanda bentroknya masih tersisa, tugasnya kembali menunggu di sini.' },
    ] },
    { id: 'perintah', nama: 'Memberi perintah', ket: 'Mode, model, effort, gambar, dan perintah /', ikon: 'obrolan', siap: () => {}, langkah: [
      ...langkahModel,
      { panel: satu, sasaran: () => k().form, judul: 'Tulis perintah, lalu tekan Enter', teks: 'Shift+Enter membuat baris baru.', ketik: true, sampai: () => lat().ruang.get(satu()).pesan.length > 0, lakukan: (f) => { isiTeks(f, 'Ringkas proyek ini'); f.requestSubmit(); } },
      { panel: satu, sasaran: () => k().obrolan, judul: 'Jawaban muncul di sini', teks: 'Baris "langkah" bisa diklik untuk melihat apa saja yang dilakukan AI.' },
      { panel: satu, sasaran: () => k().lampir, judul: 'Lampirkan gambar', teks: 'Klik ikon ini, atau tempel tangkapan layar dengan Ctrl+V langsung di kotak perintah.' },
      { panel: satu, sasaran: () => k().form, judul: 'Ketik garis miring /', teks: 'Garis miring membuka daftar perintah dan skill yang dimiliki AI ini.', ketik: true, sampai: () => !k().menu.hidden, lakukan: (f) => isiTeks(f, '/').focus() },
      { panel: satu, sasaran: () => k().menu, judul: 'Pilih perintah atau skill', teks: '/compact meringkas percakapan supaya hemat token, dan /clear memulai sesi baru. Pilih dengan panah atas dan bawah, lalu Enter. Lanjutkan mengetik untuk mencari.', usai: () => isiTeks(k().form, '') },
      { panel: satu, sasaran: () => k().form, judul: 'Tanya sampingan dengan /btw', teks: 'Ketik /btw lalu pertanyaanmu, dan tekan Enter. Ini bisa dipakai saat AI masih bekerja.', ketik: true, sampai: () => lat().samping.get(satu()).pesan.length > 0, lakukan: (f) => { isiTeks(f, '/btw kenapa memakai cara itu?'); f.requestSubmit(); } },
      { panel: satu, sasaran: () => k().panelSamping, judul: 'Jawabannya ada di obrolan samping', teks: 'Percakapan utama tidak bertambah panjang, jadi perintah berikutnya tetap hemat. Ikon balon di bawah kotak perintah membuka panel ini lagi.', usai: () => k().bukaSamping(false) },
      { panel: satu, sasaran: () => k().kirim, judul: 'AI masih bekerja? Antrekan', teks: 'Selama AI bekerja, tombol ini berubah menjadi Antrekan. Perintahmu berjalan otomatis setelah pekerjaan sekarang selesai.' },
    ] },
    { id: 'izin', nama: 'Menjawab izin', ket: 'Saat AI ingin menjalankan sesuatu', ikon: 'perisai', siap: () => { lat().contohTugas('Perbaiki warna tombol bayar'); lat().mintaIzin(); lat().perintah({ ai: satu(), tugas: 'A' }); }, langkah: [
      { sasaran: () => $('dock').querySelector('.lencana')?.closest('button'), judul: 'Angka merah di Dock', teks: 'AI ini berhenti sejenak dan menunggu jawabanmu. AI lain tetap bekerja.' },
      { panel: satu, sasaran: () => kartuIzin()?.querySelector('pre'), judul: 'Baca perintahnya', teks: 'Ini yang akan dijalankan di komputermu. Di mode auto, hanya perintah seperti ini yang ditanyakan. Codex di mode auto tidak bertanya, tetapi ia dibatasi di dalam folder proyek.' },
      { panel: satu, sasaran: () => kartuIzin()?.querySelector('.baris'), judul: 'Pilih jawabanmu', teks: 'Coba salah satunya.', sampai: () => !peminta() && lat().ruang.get(satu()).pesan.some((p) => p.jenis === 'izin'), lakukan: (s) => s.querySelector('button').click() },
      { sasaran: () => $('notifikasi'), judul: 'Nyalakan notifikasi', teks: 'Setelah panduan ini, klik lonceng supaya kamu diberi tahu saat ada izin yang menunggu, walau sedang membuka aplikasi lain.' },
    ] },
    { id: 'ai', nama: 'Menambah AI dan masuk', ket: 'Pasang CLI dan masuk tanpa membuka terminal', ikon: 'colokan', siap: () => {}, langkah: [
      { sasaran: () => $('kelola-ai'), judul: 'Klik Kelola AI', teks: 'Semua AI diatur dari sini: pasang, masuk, tambah, dan lepas.', sampai: () => Boolean(diLembar('.kelola')) },
      { sasaran: () => diLembar('.kelola li[data-ai]'), judul: 'Lihat statusnya', teks: 'Tiap AI menunjukkan apakah sudah terpasang dan sudah masuk. Kalau belum, tombolnya ada di sebelah kanan.' },
      { sasaran: () => diLembar('.katalog .kelola button'), judul: 'Klik Tambah', teks: 'CLI-nya langsung diunduh dari pembuatnya. Di sini hanya contoh, jadi tidak ada yang dipasang.', sampai: () => lat().layanan.some((a) => a.id === 'contoh') },
      { sasaran: () => tombolBerisi(diLembar('[data-ai="contoh"]'), 'Masuk') ?? diLembar('[data-ai="contoh"]'), judul: 'Tunggu, lalu klik Masuk', teks: 'Setelah terpasang, tombol Masuk muncul. Halaman resmi pembuatnya terbuka di browser, jadi kata sandimu tidak pernah lewat dashboard.', sampai: () => { const a = lat().layanan.find((x) => x.id === 'contoh'); return Boolean(a?.masuk || a?.proses?.jenis === 'masuk'); }, lakukan: () => tombolBerisi(diLembar('[data-ai="contoh"]'), 'Masuk')?.click() },
      { sasaran: () => diLembar('[data-ai="contoh"]'), judul: 'Siap dipakai', teks: 'Setelah kamu masuk, AI itu mendapat jendelanya sendiri dan ikut muncul di pilihan tugas.', usai: () => lembar.close() },
    ] },
    { id: 'sesi', nama: 'Sesi baru dan riwayat', ket: 'Ganti topik tanpa kehilangan percakapan', ikon: 'riwayat', siap: () => { lat().kabar(satu(), { jenis: 'anda', teks: 'Jelaskan alur login' }); lat().kabar(satu(), { jenis: 'ai', teks: 'Ini jawaban contoh dari percakapan lama.' }); }, langkah: [
      { panel: satu, sasaran: () => k().baru, judul: 'Klik ikon pensil', teks: 'Mulai sesi baru setiap ganti topik, karena percakapan panjang dibaca ulang di setiap perintah. Mengetik /clear hasilnya sama.', sampai: () => !lat().ruang.get(satu()).pesan.length },
      { panel: satu, sasaran: () => k().akar.querySelector('.alat-kanan button'), judul: 'Klik ikon jam', teks: 'Percakapan tadi tidak hilang. Ia pindah ke riwayat.', sampai: () => Boolean(diLembar('.deret')) },
      { sasaran: () => tombolBerisi(diLembar('.deret'), 'Buka'), judul: 'Klik Buka', teks: 'Percakapan lama terbuka lagi dan bisa dilanjutkan.', sampai: () => lat().ruang.get(satu()).pesan.length > 0 && !lembar.open },
    ] },
    ...(l.sempit() ? [] : [{ id: 'jendela', nama: 'Mengatur jendela', ket: 'Tombol merah, kuning, hijau, dan Dock', ikon: 'kotak', siap: () => {}, langkah: [
      { panel: satu, sasaran: () => k().akar.querySelector('.merah'), judul: 'Klik tombol merah', teks: 'Jendela tertutup ke Dock. AI-nya tetap bekerja.', sampai: () => k().akar.classList.contains('tutup') },
      { sasaran: () => $('dock').querySelector(`[data-ke="${satu()}"]`), judul: 'Buka lagi dari Dock', teks: 'Titik di bawah ikon berarti jendelanya sedang terbuka.', sampai: () => !k().akar.classList.contains('tutup') },
      { sasaran: () => k().akar.querySelector('.kuning'), judul: 'Klik tombol kuning', teks: 'Jendela menciut jadi kolom kecil supaya jendela lain lebih lebar.', sampai: () => k().akar.classList.contains('ciut') },
      { sasaran: () => k().akar.querySelector('.ciutan'), judul: 'Klik untuk melebarkan', teks: 'Kolom kecil ini mengembalikan jendelanya.', sampai: () => !k().akar.classList.contains('ciut') },
      { sasaran: () => k().akar.querySelector('.hijau'), judul: 'Klik tombol hijau', teks: 'Jendela memenuhi layar. Pada jendela Tugas, tampilannya jadi papan lebar.', sampai: () => k().akar.classList.contains('penuh') },
      { sasaran: () => k().akar.querySelector('.hijau'), judul: 'Klik sekali lagi', teks: 'Ukurannya kembali seperti semula.', sampai: () => !k().akar.classList.contains('penuh') },
    ] }]),
    { id: 'token', nama: 'Menghemat token', ket: 'Memantau dan mengurangi pemakaian', ikon: 'token', siap: () => { lat().kabar(satu(), { jenis: 'anda', teks: 'Jelaskan alur login' }); }, langkah: [
      { sasaran: () => $('pemakaian'), judul: 'Klik angka token', teks: 'Ini pemakaianmu hari ini dari dashboard.', sampai: () => Boolean(diLembar('table')) },
      { sasaran: () => diLembar('table'), judul: 'Rincian per AI', teks: 'Angka di tabel ini pemakaianmu yang asli. Token dari cache jauh lebih murah daripada token baru.', usai: () => lembar.close() },
      ...langkahModel,
      { panel: satu, sasaran: () => k().form, judul: 'Ringkas percakapan panjang', teks: 'Ketik /compact, lalu tekan Enter. Perintah berikutnya membaca ringkasannya saja, bukan seluruh percakapan.', ketik: true, sampai: () => lat().ruang.get(satu()).pesan.some((p) => p.jenis === 'info'), lakukan: (f) => { isiTeks(f, '/compact'); f.requestSubmit(); } },
      { panel: papan, sasaran: () => $('tugas-baru'), judul: 'Pakai tombol, bukan AI', teks: 'Membuat tugas lewat tombol tidak memakai token sama sekali. Penggabungan otomatis juga tidak, kecuali ada bentrok yang perlu dibereskan AI.' },
    ] },
  ];
}

const MASALAH = [
  ['Muncul tulisan "Terputus"', 'Jendela hitam AI Hub tertutup. Klik dua kali Buka Dashboard.cmd lagi. Percakapan dan antrean tetap ada, tetapi AI yang sedang bekerja ikut berhenti. Klik Lanjutkan di kartu tugasnya.'],
  ['Kuota akun habis', 'Pilih AI lain di kartu tugas, lalu klik Ambil alih. AI itu melanjutkan dari file yang sudah dibuat.'],
  ['Gagal digabung karena bentrok', 'Dua tugas mengubah baris yang sama. Branch utama tidak berubah. Pilih AI di kartu tugasnya, lalu klik Setujui, bereskan.'],
  ['Tertulis "Belum bisa digabung"', 'Sebabnya tertulis di kartu, misalnya ada perubahanmu yang belum di-commit di folder utama. Bereskan itu dulu, lalu klik Coba gabungkan lagi.'],
  ['Tertulis "Belum masuk" atau "Belum terpasang"', 'Klik Kelola AI di menu atas, lalu Pasang atau Masuk di baris AI itu.'],
  ['Browser tidak terbuka saat masuk', 'Klik Buka halaman masuk di baris AI itu. Kalau halamannya memberi kode, tempel di kolom Kode.'],
  ['Proyek saya tidak muncul', 'Klik Pasang di proyek lain di menu atas.'],
];
const PINTASAN = [['Alt + 1', 'Jendela Tugas'], ['Alt + 2 dan seterusnya', 'Jendela AI sesuai urutan di Dock'], ['Alt + T', 'Tugas baru'], ['/', 'Daftar perintah dan skill'], ['/btw', 'Tanya sampingan'], ['Enter', 'Kirim perintah'], ['Shift + Enter', 'Baris baru'], ['Esc', 'Tutup lembar atau akhiri panduan']];
const tamat = () => (simpanan.baca('bab') ?? '').split(',');

export function mulaiBab(l, id) {
  if (!l.masuk()) return;
  const bab = daftarBab(l).find((b) => b.id === id);
  bab.siap();
  const lepas = mulaiTur(l, bab, (sampaiAkhir) => {
    lepas(); l.keluar();
    if (sampaiAkhir) { simpanan.tulis('bab', [...new Set([...tamat(), id])].filter(Boolean).join()); bukaPanduan(l); }
  });
}

export function bukaPanduan(l) {
  const sudah = tamat();
  l.bukaLembar('Panduan', [
    el('p', {}, 'Pilih satu. Tombol yang harus diklik akan disorot di layar, dengan data latihan yang tidak memakai token.'),
    el('div', { className: 'daftar-bab' }, daftarBab(l).map((b, i) => el('button', { type: 'button', onclick: () => mulaiBab(l, b.id) },
      el('span', { className: 'app', 'data-rona': i % 4, ariaHidden: 'true' }, ikon(b.ikon)), el('span', {}, el('strong', {}, b.nama), el('span', { className: 'redup' }, b.ket)),
      sudah.includes(b.id) ? el('span', { className: 'redup tamat' }, ikon('cek'), 'Sudah') : el('span', { className: 'redup' }, `${b.langkah.length} langkah`)))),
    el('details', {}, el('summary', {}, 'Kalau ada masalah'), el('dl', {}, MASALAH.flatMap(([t, j]) => [el('dt', {}, t), el('dd', {}, j)]))),
    el('details', {}, el('summary', {}, 'Pintasan papan ketik'), el('div', { className: 'gulir-samping' }, el('table', {}, PINTASAN.map(([t, a]) => el('tr', {}, el('td', {}, el('kbd', {}, t)), el('td', {}, a)))))),
  ]);
}
