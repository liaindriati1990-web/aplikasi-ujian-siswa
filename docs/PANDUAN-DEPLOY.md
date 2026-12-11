# Panduan Deploy: Upload Google Apps Script (CLASP / Manual) + GitHub Pages

Ikuti langkah berikut untuk mengunggah backend ke **Google Apps Script & Spreadsheet** (menggunakan **CLASP** dari terminal ataupun copy-paste manual) dan hosting frontend di **GitHub Pages**.

---

## Bagian 1: Upload `Code.gs` dengan CLASP (Direkomendasikan)

Seluruh kode backend Apps Script sudah digabungkan menjadi **1 file tunggal** di `backend-gas/Code.gs` (beserta `backend-gas/appsscript.json`).

### Langkah A — Aktifkan Google Apps Script API
1. Buka [script.google.com/home/usersettings](https://script.google.com/home/usersettings).
2. Pastikan toggle **Google Apps Script API** dalam posisi **ON**.

### Langkah B — Install & Login CLASP di Windows PowerShell
> **Catatan Windows**: Jika perintah `npm` atau `clasp` terblokir kebijakan PowerShell (*Execution Policy*), jalankan salah satu:
> - Izinkan script untuk user saat ini: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
> - Atau gunakan ekstensi `.cmd` (`npm.cmd` dan `clasp.cmd`).

1. Install CLASP secara global:
   ```powershell
   npm.cmd install -g @google/clasp
   ```
2. Login ke akun Google Anda (akan membuka browser untuk otorisasi):
   ```powershell
   clasp.cmd login
   ```

### Langkah C — Buat Project & Push `backend-gas/Code.gs`
Masuk ke folder `backend-gas`:
```powershell
cd "d:\web\aplikasi cetak kartu ujian v2\backend-gas"
```

Pilih **salah satu** skenario di bawah ini:

#### Opsi 1: Buat Project Sheets + Apps Script Baru Otomatis (Paling Praktis)
```powershell
clasp.cmd create --type sheets --title "Database - SiapUjian"
clasp.cmd push -f
clasp.cmd open
```
- Perintah di atas otomatis membuat Google Spreadsheet baru + project Apps Script yang terhubung, mengunggah `Code.gs` dan `appsscript.json`, lalu membuka editor Apps Script di browser.

#### Opsi 2: Hubungkan ke Spreadsheet yang Sudah Ada
1. Buka Google Spreadsheet Anda → klik **Extensions → Apps Script**.
2. Buka **Project Settings (ikon roda gigi)** → salin **Script ID**.
3. Jalankan di folder `backend-gas`:
   ```powershell
   clasp.cmd clone "<PASTE_SCRIPT_ID>"
   ```
   *(Jika `clasp clone` menimpa file lokal, pastikan `Code.gs` dan `appsscript.json` dari repo tetap dipakai lalu jalankan `clasp.cmd push -f` — atau langsung copy `.clasp.json` lalu `clasp.cmd push -f`)*.
   Cara paling aman untuk project yang sudah ada tanpa menimpa `Code.gs` lokal: buat file `backend-gas/.clasp.json` berisi:
   ```json
   {
     "scriptId": "PASTE_SCRIPT_ID_ANDA_DI_SINI",
     "rootDir": "."
   }
   ```
   Lalu jalankan:
   ```powershell
   clasp.cmd push -f
   clasp.cmd open
   ```

### Langkah D — Jalankan `setupDatabase` & Deploy Web App
1. Di editor Apps Script yang terbuka:
   - Pilih fungsi **`setupDatabase`** pada dropdown toolbar → klik **Run** → izinkan akses (**Review permissions → Advanced → Go to ... → Allow**).
   - Ini otomatis membuat seluruh sheet database (`Settings`, `Assets`, `Users`, `Sessions`, `Students`, `SiswaPerRombel`, `SebaranRuang`, `TataTertib`, `DenahRuang`, `JadwalUjian`, `Pengawas`, `JadwalPengawas`, `DaftarHadir`), akun default (`admin` / `admin123`), dan data awal.
2. Deploy sebagai Web App:
   - Bisa lewat terminal:
     ```powershell
     clasp.cmd deploy --description "SiapUjian v1"
     ```
   - **Penting**: Pastikan akses Web App diset **Execute as: Me** dan **Who has access: Anyone** (cek di editor Apps Script: **Deploy → Manage deployments → Edit → Who has access: Anyone → Deploy**), lalu **salin Web App URL (`/exec`)**.

> **Update kode di kemudian hari**: Cukup edit `backend-gas/Code.gs`, lalu jalankan `clasp.cmd push -f` dan buat versi deployment baru (`Deploy → Manage deployments → Edit → New version → Deploy`).

---

## Bagian 2: Alternatif Upload Manual (Tanpa CLASP)

1. Buat Google Spreadsheet baru → klik **Extensions → Apps Script**.
2. Hapus isi `Kode.gs` bawaan, lalu salin seluruh isi `backend-gas/Code.gs` ke dalamnya dan simpan (`Ctrl + S`).
3. Jalankan fungsi **`setupDatabase`**, lalu klik **Deploy → New deployment → Web app (`Execute as: Me`, `Who has access: Anyone`)** dan salin URL `/exec`.

---

## Bagian 3: Setup Frontend di GitHub Pages

1. Buka file `src/config/app.config.js` dan tempelkan URL `/exec` Anda pada `DEFAULT_GAS_URL` (atau tempelkan nanti lewat tombol **Koneksi Spreadsheet** / menu **Pengaturan → Pengaturan Sekolah**):
   ```js
   DEFAULT_GAS_URL: 'https://script.google.com/macros/s/AKfycbxxxx/exec',
   ```
2. Push folder proyek ke GitHub (branch `main`).
3. Buka **Settings → Pages** di repository GitHub:
   - **Source**: **Deploy from a branch**
   - **Branch**: `main`, folder **`/ (root)`**, lalu **Save**.
4. Buka URL GitHub Pages Anda, login dengan akun awal **`admin` / `admin123`**, lalu **wajib segera ganti password** (minimal 8 karakter) di menu **Pengaturan → Kelola Akun**.
