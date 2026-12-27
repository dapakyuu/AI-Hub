// Pembantu tampilan: membuat elemen, ikon, dan merapikan jawaban AI.
export const $ = (id) => document.getElementById(id);
export const el = (tag, sifat = {}, ...anak) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(sifat)) {
    if (v === undefined || v === null) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...anak.flat().filter((a) => a !== null && a !== undefined));
  return e;
};
export function ikon(nama) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  s.setAttribute('class', 'ikon'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('aria-hidden', 'true');
  u.setAttribute('href', `#g-${nama}`);
  s.append(u);
  return s;
}
export const tombol = (nama, teks, onclick, kelas = '') => el('button', { type: 'button', className: `tombol ${kelas}`, onclick }, nama ? ikon(nama) : null, teks);
export const tombolIkon = (nama, label, onclick) => el('button', { type: 'button', className: 'tombol-ikon', ariaLabel: label, title: label, onclick }, ikon(nama));

export const simpanan = {
  baca: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  tulis: (k, v) => { try { localStorage.setItem(k, v); } catch { /* mode privat */ } },
};
export const ribu = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt` : n >= 1000 ? `${(n / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} rb` : String(n));

// Teks AI dirender lewat DOM, tidak pernah lewat innerHTML.
function sebaris(teks) {
  const hasil = [];
  let akhir = 0;
  for (const m of teks.matchAll(/`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
    hasil.push(teks.slice(akhir, m.index));
    if (m[1]) hasil.push(el('code', {}, m[1]));
    else if (m[2]) hasil.push(el('strong', {}, m[2]));
    else hasil.push(el('a', { href: m[4], target: '_blank', rel: 'noopener noreferrer' }, m[3]));
    akhir = m.index + m[0].length;
  }
  return [...hasil, teks.slice(akhir)];
}
const selTabel = (baris) => baris.trim().replace(/^\||\|$/g, '').split('|').map((s) => s.trim());
export function rapikan(teks) {
  const wadah = el('div', { className: 'dari-ai' });
  teks.split(/^\s*```.*$/m).forEach((bagian, i) => {
    if (i % 2) { wadah.append(el('pre', {}, el('code', {}, bagian.replace(/^\n|\n$/g, '')))); return; }
    let paragraf = null, daftar = null, tabel = null;
    const semua = bagian.split('\n');
    semua.forEach((baris, n) => {
      if (/^\s*\|.*\|\s*$/.test(baris)) {
        paragraf = null; daftar = null;
        if (/^[\s|:-]+$/.test(baris)) return;
        const kepala = !tabel;
        if (kepala) wadah.append(el('div', { className: 'gulir-samping' }, tabel = el('table')));
        tabel.append(el('tr', {}, selTabel(baris).map((s) => el(kepala && /^[\s|:-]+$/.test(semua[n + 1] ?? 'x') ? 'th' : 'td', {}, ...sebaris(s)))));
        return;
      }
      tabel = null;
      const butir = baris.match(/^\s*(?:([-*])|\d+\.)\s+(.*)/);
      if (butir) {
        paragraf = null;
        const jenis = butir[1] ? 'UL' : 'OL';
        if (daftar?.tagName !== jenis) wadah.append(daftar = el(jenis));
        daftar.append(el('li', {}, ...sebaris(butir[2])));
      } else if (!baris.trim()) { paragraf = null; } else {
        daftar = null;
        const judul = baris.match(/^#{1,6}\s+(.*)/);
        if (judul) { wadah.append(el('p', { className: 'judul-ai' }, ...sebaris(judul[1]))); paragraf = null; } else {
          if (paragraf) paragraf.append(el('br')); else wadah.append(paragraf = el('p'));
          paragraf.append(...sebaris(baris));
        }
      }
    });
  });
  return wadah;
}
