# AI Hub

Beberapa AI (Claude, Codex, Copilot, Gemini, Grok, dan lainnya) mengerjakan tugas berbeda di proyek yang sama tanpa penjelasan ulang.
Sesi dan riwayat chat tiap akun tetap terpisah; yang dibagi hanya tugas, keputusan, dan aturan proyek.

## Pasang program

Butuh Node.js 22 dan git. CLI tiap AI bisa dipasang lewat dashboard.

```bash
git clone https://github.com/dapakyuu/AI-Hub D:/Coding/ai-hub
cd D:/Coding/ai-hub
npm install
npm start
```

Di Windows, `Buka Dashboard.cmd` menjalankan keduanya. Program ini dibuat dan diuji di Windows; di macOS dan Linux belum diuji.

Sesuaikan `D:/Coding` di bawah ini dengan folder tempat proyekmu.

## Pasang di proyek

```bash
node D:/Coding/ai-hub/cli.js init "D:/Coding/NamaProyek"
```

Aman diulang. Berkas lama di-backup ke `.ai/cadangan/`, dan berkas hub diabaikan git secara lokal (`.git/info/exclude`).
Tulis visi dan aturan proyek di `AGENTS.md`. Saat pertama dibuka, setujui server `ai-hub` di tiap AI.

## Dashboard

Klik dua kali `Buka Dashboard.cmd` (atau `node cli.js dashboard`), lalu buka http://127.0.0.1:4747. Biarkan jendela hitamnya terbuka selama dipakai.

Panduan langkah demi langkah ada di dalam dashboard: klik ikon buku di Dock. Tombol yang harus diklik disorot satu per satu dengan data latihan, tanpa token.

1. Pilih proyek di menu atas. Ikon folder di sebelahnya memasang hub di proyek lain.
2. Klik "Tugas baru", atau minta satu AI memecah fitur jadi tugas.
3. Klik "Bagikan" untuk membagi tugas ke semua AI. Tugas lebih dari satu untuk AI yang sama masuk antrean.
4. Hasil tugas yang selesai digabung otomatis ke branch utama. Angka merah di Dock berarti ada izin, rencana, atau bentrok yang menunggu jawabanmu.
5. "Lihat hasil" menampilkan ringkasannya; kodenya dimuat setelah klik "Lihat perubahan kode". Dari sana folder tugas juga bisa dihapus.

### Kelola AI

Tombol "Kelola AI" di menu atas memasang CLI, masuk ke akun, dan menambah AI lain. Kalau belum ada AI yang siap, jendelanya terbuka sendiri.

- **Pasang**: mengunduh CLI resmi (npm, atau berkas dari pembuatnya) ke folder `alat/` tanpa izin admin. CLI yang sudah ada di komputer langsung dipakai. "Perbarui" hanya ada untuk yang dipasang dari sini.
- **Masuk**: menjalankan perintah masuk milik CLI-nya, lalu kamu menyelesaikannya di browser. Kata sandi tidak pernah lewat dashboard, dan tokennya disimpan oleh CLI-nya sendiri.
- **Tambah AI**: akun Claude atau Codex lain, atau AI dari [daftar resmi ACP](https://agentclientprotocol.com) seperti Antigravity, Gemini, Grok, dan Qwen. Berkas yang bukan dari npm hanya ditampilkan kalau punya sidik jari SHA-256, dan dicocokkan sebelum dipakai.
- **Lepas**: menghapus dari daftar beserta CLI yang dipasang dari sini. Percakapan dan akunnya tidak dihapus.
- Kunci API yang sudah ada di komputer (misalnya `GEMINI_API_KEY`) dipakai otomatis oleh CLI-nya dan bisa ditagih. Dashboard menampilkannya di baris AI itu.

AI tambahan mengikuti kemampuan CLI-nya: ada yang tidak punya mode Plan, pilihan effort, atau lanjutan sesi. Di mode auto, perintah yang tidak dikenali tetap ditanyakan.

Mode dipilih di bawah kotak perintah dan diingat per AI:

- **Auto** (bawaan): AI bekerja sendiri. Perintah yang menghapus atau membuang pekerjaan (`rm`, `git push`, `git reset --hard`, `migrate:fresh`, dan sejenisnya) tetap ditanyakan di Claude dan Copilot. Codex tidak bertanya, tetapi dibatasi sandbox folder proyek.
- **Plan**: AI menyusun rencana tanpa mengubah kode. "Setujui dan kerjakan" melanjutkannya dalam mode auto.
- **Manual**: setiap perubahan dan perintah minta izin.

Penggabungan otomatis:

- Berjalan saat dashboard menyala, memakai git commit dan merge di komputer ini, tanpa token dan tanpa push. Pesan commit memakai judul tugas.
- Kalau bentrok, branch utama tidak berubah dan tugasnya menunggu persetujuan. "Setujui, bereskan" membawa branch utama ke folder tugas, lalu satu AI menyunting berkas yang bentrok. Hasilnya digabung setelah semua tanda bentrok hilang. Untuk berkas biner, berkas yang dihapus di satu sisi, atau sisa tanda yang meragukan, dashboard meminta kamu memeriksanya dulu ("Gabungkan hasil ini").
- Ditahan kalau folder utama sedang di branch lain, ada perubahan yang belum di-commit di berkas yang sama, atau berkas seperti `.env` belum diabaikan git. Sebabnya tertulis di kartu tugas.
- Test tidak dijalankan ulang setelah digabung; AI menjalankannya di folder tugas masing-masing.
- Antrean berhenti kalau perintah sebelumnya gagal atau dihentikan, lalu bisa dilanjutkan dari jendela AI.
- "Sesi baru" memindahkan percakapan ke riwayat. 20 percakapan terakhir per AI disimpan di `data/`; yang lebih lama dihapus.
- Token yang ditampilkan hanya dari dashboard ini, bukan dari IDE. Riwayat dashboard juga terpisah dari percakapan di IDE.

Model (lengkap dengan versinya) dan effort dipilih di bawah kotak perintah. Ketik `/` untuk perintah dan skill, misalnya `/compact` dan `/clear`. Ketiganya dibaca langsung dari CLI yang terpasang, jadi ikut berubah saat CLI diperbarui.

Daftar AI dan port ada di `config.json` (dibuat otomatis). Dashboard hanya bisa dibuka dari komputer ini. Buka hanya proyek yang kamu percaya: pengaturan AI di dalam proyek itu (`.mcp.json`, `.claude/`) ikut dijalankan.

`/btw pertanyaan` membuka obrolan samping: AI menjawab dari konteks percakapan tanpa menghentikan pekerjaannya dan tanpa menambah percakapan utama. AI tidak memakai alat di sana, dan isinya hilang saat sesi baru dimulai atau dashboard ditutup. Copilot belum bisa mencabangkan sesi, jadi ia hanya menerima potongan terakhir percakapan.

Di mode auto, Copilot tetap meminta izin untuk menghapus file dan mengakses berkas di luar proyek.

## Pakai lewat IDE

Buka semua AI di folder utama proyek, lalu:

1. Di salah satu AI: "pecah fitur X menjadi beberapa tugas di hub".
2. Di tiap AI: "kerjakan tugas A", "kerjakan tugas B", dan seterusnya.
3. Lihat progres di `.ai/status.md`, atau `node D:/Coding/ai-hub/cli.js status <folder>`.

Kalau kuota satu AI habis, bilang ke AI lain: "ambil alih tugas B".

## Menggabungkan hasil

Dashboard menggabungkannya otomatis. Tanpa dashboard: tiap tugas ada di `.ai/kerja/tugas-<ID>` dengan branch sendiri. Setelah diperiksa, dari folder utama:

```bash
git -C .ai/kerja/tugas-A add -A
git -C .ai/kerja/tugas-A commit -m "Pesan"
git merge <branch tugas A>
git worktree remove .ai/kerja/tugas-A
```

## Isi `.ai/`

- `tugas.json`: data tugas. `status.md`: tampilannya, dibuat otomatis.
- `keputusan.md`: 15 keputusan terbaru. Yang lama pindah ke `keputusan-arsip.md`.
- `config.json`: berkas yang disalin ke folder tugas (misalnya `.env`, `vendor`).

## Batas token

Jawaban hub maksimal 4.500 karakter, dan `baca_konteks` berikutnya hanya mengirim perubahan. Batasnya ada di `BATAS` (`hub.js`).

## Test

```bash
npm test
```
