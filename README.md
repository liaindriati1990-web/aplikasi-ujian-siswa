# SiapUjian — Platform Administrasi & Cetak Kartu Ujian Sekolah (SD, SMP, SLTA)

**SiapUjian** (*Semua Administrasi Ujian Sekolah Beres dalam Satu Sistem*) adalah aplikasi web manajemen administrasi dan cetak kartu ujian untuk jenjang **`SD/MI`**, **`SMP/MTs`**, dan **`SLTA`** (`SMA/MA` & `SMK/MAK`).

Dirancang dengan arsitektur *Single Source of Truth* (SSOT) yang rapi dan aman:
- **Frontend**: Static ES6+ modular (`index.html` + `src/`) tanpa dependensi eksternal, siap di-host di **GitHub Pages** dilengkapi *Content Security Policy (CSP)*.
- **Backend**: **Google Apps Script + Google Spreadsheet** (`backend-gas/Code.gs`) dengan RBAC (*Role-Based Access Control*), *iterated salted SHA-256*, *rate-limiting* login, pencabutan sesi otomatis, dan *chunked asset storage*.
- **Mode Demo Lokal**: Berjalan penuh di browser (`localStorage`) sebelum dihubungkan ke Google Apps Script.

---

## Alur Kerja Utama (Tanpa Tumpang Tindih)

1. **Menu Pengaturan (`Sekolah`, `Tema & Logo`, `Kelola Akun`)**
   - Pilih jenjang (`SD/MI`, `SMP/MTs`, `SLTA SMA/MA`, atau `SLTA SMK/MAK`), isi identitas sekolah & Ketua Panitia Ujian.
   - Pilih 1 dari 3 tema gradien & upload/crop manual Logo (`1:1`) serta Background Kartu (`8,5 × 5,5 cm`).
   - Kelola akun dengan hak akses berjenjang: `Super Admin`, `Admin`, `Operator`, dan `Panitia`.
2. **Menu Kelola Siswa (Satu-Satunya Sumber Data Siswa)**
   - Tambah, edit, hapus, serta Import/Export Excel `.xlsx` / CSV (NISN 10 digit nol di depan aman & nama otomatis huruf kapital).
   - Seluruh menu lain (**Cetak Kartu**, **Denah Tempat Duduk**, **Daftar Hadir**, **Dashboard**) membaca 100% langsung dari data siswa ini.
3. **Menu Cetak Kartu (2 Langkah Terarah)**
   - **Langkah 1 — Penomoran & Pembagian Ruang**: Generator nomor peserta (`STS`/`SAS`/`SAT`/`ASAS`/`US`) dan pembagian ruang (**Anti-Berdekatan antar Kelas** atau **Urut per Ruang**) dengan pengecekan kapasitas ruang otomatis.
   - **Langkah 2 — Pratinjau & Cetak Kartu**: Cetak ukuran presisi `8,5 cm × 5,5 cm` per Ruang, per Kelas, atau Perorangan dalam lembar A4 terpaginasi rapi (4 pasang lipat atau 8 kartu satu sisi per A4).
4. **Menu Atur Ujian (5 Tab)**
   - **Tata Tertib Ujian**: Otomatis tampil di sisi belakang kartu & dapat dicetak berkop sekolah.
   - **Denah Tempat Duduk**: Visualisasi meja per ruang, klik-tukar posisi duduk atau susun pola zig-zag yang langsung menyinkronkan `noKursi` siswa ke Kartu & Daftar Hadir.
   - **Jadwal Ujian**: CRUD & impor Excel jadwal mata pelajaran sesuai jenjang aktif.
   - **Jadwal Pengawas**: Master pengawas + jadwal ruang dengan deteksi otomatis bentrok guru ganda maupun ruang ganda.
   - **Daftar Hadir & Berita Acara**: Otomatis menarik daftar siswa per ruang dan nama guru pengawas dari *Jadwal Pengawas*, siap cetak tanda tangan zig-zag.

---

## Menjalankan Pengujian Otomatis

```powershell
npm test
# atau langsung:
node --test tests/app.test.mjs
```

> Lihat panduan pemasangan Google Spreadsheet & GitHub Pages di [docs/PANDUAN-DEPLOY.md](./docs/PANDUAN-DEPLOY.md).
