# Skenario Aplikasi & Arsitektur: **SiapUjian v2.1**

**Tagline:** *Semua Administrasi Ujian Sekolah Beres dalam Satu Sistem*  
**Target Pengguna Nasional:** Jenjang **`SD/MI`**, **`SMP/MTs`**, dan **`SLTA`** (`SMA/MA` & `SMK/MAK`).

---

## 1. Masalah Nyata di Sekolah & Solusi SiapUjian

| Masalah Umum Panitia Ujian | Solusi Otomatis di SiapUjian v2.1 |
| :--- | :--- |
| Format NISN angka `0` di depan hilang saat buka CSV/Excel | Template `.xlsx` memakai format sel Plain Text (`@`) dan kolom terpisah sejak awal |
| Penulisan nama siswa tidak seragam (*huruf kecil/campur*) | Otomatis dikonversi ke **HURUF KAPITAL** di form UI, hasil impor, dan Spreadsheet |
| Nomor peserta, denah kursi, & daftar hadir sering tidak sinkron | **Single Source of Truth (SSOT)**: seluruh penempatan membaca & menulis langsung ke tabel `Students` |
| Siswa satu kelas duduk berdekatan saat ujian | Algoritma **Anti-Berdekatan** menyebar setiap rombel merata ke seluruh ruang |
| Jadwal pengawas bentrok antar-ruang tidak terdeteksi | Deteksi bentrok guru ganda maupun ruang ganda secara *real-time* + otomatis tersalur ke Daftar Hadir |
| Biaya server/VPS bulanan memberatkan sekolah | Arsitektur **GitHub Pages + Google Apps Script / Spreadsheet** (`0` biaya hosting) + Mode Demo Lokal |

---

## 2. Skenario Penggunaan End-to-End di Sekolah

### Hak Akses Peran (RBAC)
1. **Super Admin**: Akses penuh termasuk kelola akun panitia, URL server Apps Script, pengaturan sekolah, dan seluruh data ujian.
2. **Admin**: Mengatur identitas sekolah, jenjang, tema/logo, serta seluruh data siswa dan administrasi ujian.
3. **Operator**: Mengelola data siswa, penomoran/ruang, denah, jadwal ujian, jadwal pengawas, daftar hadir, dan cetak dokumen.
4. **Panitia**: Akses baca dan cetak kartu ujian serta dokumen ruang ujian.

### Alur Kerja 5 Tahap (Satu Pintu, Tanpa Tumpang Tindih)
1. **Tahap 1 — Setup Identitas & Branding (`Pengaturan`)**
   - Pilih jenjang (`SD/MI`, `SMP/MTs`, `SLTA SMA/MA`, atau `SLTA SMK/MAK`), isi identitas sekolah, jenis ujian, dan **Ketua Panitia Ujian**.
   - Pilih tema gradien, upload Logo Instansi & Sekolah (`1:1`), serta background kartu (`8,5 × 5,5 cm`).
2. **Tahap 2 — Master Data Siswa (`Kelola Siswa`)**
   - Tambah, edit, atau impor massal Excel `.xlsx` / CSV biodata siswa (NISN 10 digit).
   - Siswa berstatus `Nonaktif` tersimpan di master data namun otomatis dikecualikan dari penomoran, denah, kartu, dan daftar hadir.
3. **Tahap 3 — Penomoran & Pembagian Ruang (`Cetak Kartu -> 1. Penomoran & Pembagian Ruang`)**
   - Atur kode ujian (`STS`/`SAS`/`SAT`/`ASAS`/`US`), urutan penomoran, dan pembagian ruang (**Sebar Anti-Berdekatan** atau **Urut Nomor**) lengkap dengan validasi kapasitas ruang.
4. **Tahap 4 — Lengkapi Administrasi Ujian (`Atur Ujian`)**
   - **Tata Tertib**: Sesuaikan poin aturan untuk sisi belakang kartu & cetak berkop.
   - **Denah Tempat Duduk**: Tukar kursi antar meja atau susun pola zig-zag — perubahan kursi langsung menyinkronkan nomor kursi pada Kartu Ujian dan Daftar Hadir.
   - **Jadwal Ujian & Pengawas**: Muat preset mapel jenjang aktif (`SD`/`SMP`/`SMA`/`SMK`), cek bebas bentrok guru & ruang.
   - **Daftar Hadir**: Nama pengawas ruang otomatis ditarik dari *Jadwal Pengawas* sesuai ruang, tanggal, dan sesi.
5. **Tahap 5 — Pratinjau & Cetak Kartu (`Cetak Kartu -> 2. Pratinjau & Cetak Kartu`)**
   - Cetak kolektif per Ruang, per Kelas, maupun perorangan dengan paginasi A4 presisi (`4` pasang lipat atau `8` kartu satu sisi per lembar A4).
