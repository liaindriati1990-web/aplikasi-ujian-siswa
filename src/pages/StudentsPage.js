/**
 * StudentsPage.js
 * Menu Kelola Siswa — Single Source of Truth (SSOT) Master Data Siswa:
 * - Satu-satunya pintu tambah, edit, hapus, dan import/export biodata siswa
 * - Mendukung jenjang SD/MI, SMP/MTs, dan SLTA (SMA/MA & SMK/MAK)
 * - Toolbar bersih tanpa tombol duplikat yang membingungkan
 * - Menyesuaikan field Jurusan secara dinamis (sembunyi untuk SD & SMP)
 */

import { escapeHtml, getInitials } from '../utils/dom.js';
import { getJenjangConfig, JENJANG_LIST } from '../config/jenjang.config.js';
import { getMergedRombelList, normalizeRombelName } from '../config/rombels.config.js';
import { APP_CONFIG } from '../config/app.config.js';
import { studentService, extractClassGradeRank } from '../services/studentService.js';
import { openModal, confirmDialog } from '../components/Modal.js';
import { openImageCropperModal } from '../components/ImageCropperModal.js';
import { showToast } from '../components/Toast.js';
import { isValidNisn, normalizeStudentName, safeImageAttr, canEditData } from '../utils/validators.js';
import {
  studentsToXlsxBytes,
  buildStudentTemplateXlsxBytes,
  triggerFileDownload,
  parseSpreadsheetFile
} from '../utils/csvExcel.js';

let filterState = {
  search: '',
  kelas: 'ALL',
  sortBy: 'rombel-asc',
  selectedIds: new Set(),
  lastStudentsRef: null
};

function getFilteredStudents(students) {
  const q = filterState.search.trim().toLowerCase();
  const list = students.filter(s => {
    if (filterState.kelas !== 'ALL' && s.kelas !== filterState.kelas) return false;
    if (q) {
      const hay = `${s.nama} ${s.nis} ${s.nisn} ${s.kelas} ${s.tingkat} ${s.noPeserta || ''} ${s.ruang || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (filterState.sortBy === 'nama-asc') {
      return String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
    }
    const ra = extractClassGradeRank(a.kelas, a.tingkat);
    const rb = extractClassGradeRank(b.kelas, b.tingkat);
    if (filterState.sortBy === 'rombel-desc') {
      if (ra !== rb) return rb - ra;
    } else if (ra !== rb) {
      return ra - rb;
    }
    const cls = String(a.kelas || '').localeCompare(String(b.kelas || ''), 'id', { numeric: true, sensitivity: 'base' });
    if (cls !== 0) return cls;
    return String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
  });

  return list;
}

export function renderStudentsPage(state) {
  if (filterState.lastStudentsRef !== state.students) {
    const validIds = new Set((state.students || []).map(s => s.id));
    for (const sid of [...filterState.selectedIds]) {
      if (!validIds.has(sid)) filterState.selectedIds.delete(sid);
    }
    filterState.lastStudentsRef = state.students;
  }
  const { students, settings, user } = state;
  const editable = canEditData(user);
  const jenjangCfg = getJenjangConfig(settings.jenjang);
  const classes = getMergedRombelList(students, settings.jenjang);
  if (filterState.kelas !== 'ALL' && !classes.includes(filterState.kelas)) {
    filterState.kelas = 'ALL';
  }
  const filtered = getFilteredStudents(students);
  const rombelCounts = classes.map(c => ({
    kelas: c,
    count: students.filter(s => s.kelas === c).length
  }));

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Kelola Siswa (Data Induk Peserta)</h1>
        <p class="page-desc">
          Basis data induk peserta ujian (<strong>${escapeHtml(jenjangCfg.label)}</strong> &bull; ${students.length} siswa dari ${classes.length} rombel). Seluruh data pada menu Kartu &amp; Nomor, Denah Ruang, dan Daftar Hadir bersumber langsung dari halaman ini.
        </p>
      </div>
      <div class="toolbar-group">
        ${editable ? `<button type="button" class="btn btn-secondary" id="std-import-btn">Impor Excel / CSV</button>` : ''}
        <button type="button" class="btn btn-secondary" id="std-export-btn">Ekspor Excel (.xlsx)</button>
        ${editable ? `<button type="button" class="btn btn-primary" id="std-add-btn">+ Tambah Siswa</button>` : ''}
      </div>
    </div>

    ${rombelCounts.length > 0 ? `
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;align-items:center;">
        <span style="font-size:12px;font-weight:700;color:var(--text-secondary);">Rombel Kelas:</span>
        <button type="button" class="btn btn-sm ${filterState.kelas === 'ALL' ? 'btn-primary' : 'btn-secondary'} std-rombel-chip" data-rombel="ALL">
          Semua (${students.length})
        </button>
        ${rombelCounts.map(rc => `
          <button type="button" class="btn btn-sm ${filterState.kelas === rc.kelas ? 'btn-primary' : 'btn-secondary'} std-rombel-chip" data-rombel="${escapeHtml(rc.kelas)}">
            ${escapeHtml(rc.kelas)} (${rc.count})
          </button>
        `).join('')}
      </div>
    ` : ''}

    <div class="panel">
      <div class="panel-header">
        <div class="toolbar" style="margin-bottom:0;width:100%;">
          <div class="toolbar-group" style="flex:1;min-width:240px;">
            <input type="search" id="std-search" class="form-control" style="max-width:300px;" value="${escapeHtml(filterState.search)}" placeholder="Cari nama, NISN, NIS, kelas, ruang..." />
            <select id="std-sort-by" class="form-control" style="width:auto;">
              <option value="rombel-asc" ${filterState.sortBy === 'rombel-asc' ? 'selected' : ''}>Urut: Kelas Terendah + Abjad</option>
              <option value="rombel-desc" ${filterState.sortBy === 'rombel-desc' ? 'selected' : ''}>Urut: Kelas Tertinggi + Abjad</option>
              <option value="nama-asc" ${filterState.sortBy === 'nama-asc' ? 'selected' : ''}>Urut: Nama Siswa (A–Z)</option>
            </select>
          </div>

          <div class="toolbar-group">
            ${editable && filterState.selectedIds.size > 0 ? `
              <button type="button" class="btn btn-danger btn-sm" id="std-bulk-delete-btn">
                Hapus Terpilih (${filterState.selectedIds.size})
              </button>
            ` : ''}
            <span class="badge badge-neutral">Menampilkan ${filtered.length} dari ${students.length}</span>
          </div>
        </div>
      </div>

      <div class="panel-body" style="padding:0;">
        <div class="table-wrap" style="border:none;border-radius:0;">
          <table class="table">
            <thead>
              <tr>
                ${editable ? `<th style="width:36px;"><input type="checkbox" id="std-select-all" aria-label="Pilih semua" ${filtered.length > 0 && filtered.every(s => filterState.selectedIds.has(s.id)) ? 'checked' : ''} /></th>` : ''}
                <th>Nama Peserta</th>
                <th>NISN (10 Digit)</th>
                <th>NIS</th>
                <th>Kelas / Tingkat</th>
                <th>Status</th>
                ${editable ? `<th style="text-align:right;">Aksi</th>` : ''}
              </tr>
            </thead>
            <tbody>
              ${filtered.length === 0 ? `
                <tr>
                  <td colspan="${editable ? 7 : 5}" style="text-align:center;padding:34px;color:var(--text-muted);">
                    ${students.length === 0
                      ? (state.mode === 'gas'
                        ? 'Belum ada data siswa di sheet <strong>Students</strong> pada Spreadsheet. Isi langsung di Google Spreadsheet atau klik <strong>Import Excel / CSV</strong> / <strong>+ Tambah Siswa</strong>.'
                        : 'Belum ada data siswa. Hubungkan Google Spreadsheet di Pengaturan/Login, atau klik <strong>Import Excel / CSV</strong> / <strong>+ Tambah Siswa</strong>.')
                      : (filterState.kelas !== 'ALL'
                        ? `Data rombel <strong>${escapeHtml(filterState.kelas)}</strong> masih kosong. Silakan gunakan <strong>Import Excel / CSV</strong> atau <strong>+ Tambah Siswa</strong>.`
                        : 'Tidak ada data siswa yang cocok dengan pencarian.')}
                  </td>
                </tr>
              ` : filtered.map(s => {
                const photoSrc = safeImageAttr(s.foto);
                return `
                  <tr>
                    ${editable ? `<td><input type="checkbox" class="std-row-check" data-id="${escapeHtml(s.id)}" ${filterState.selectedIds.has(s.id) ? 'checked' : ''} /></td>` : ''}
                    <td>
                      <div style="display:flex;align-items:center;gap:10px;">
                        <div style="width:36px;height:36px;border-radius:9px;background:var(--theme-soft-bg);color:var(--theme-soft-text);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;overflow:hidden;flex-shrink:0;">
                          ${photoSrc ? `<img src="${escapeHtml(photoSrc)}" alt="" style="width:100%;height:100%;object-fit:cover;" />` : escapeHtml(getInitials(s.nama))}
                        </div>
                        <div>
                          <div style="font-weight:700;">${escapeHtml(normalizeStudentName(s.nama))}</div>
                          <div style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(s.jk === 'P' ? 'Perempuan' : 'Laki-laki')}${s.tempatLahir ? ` • ${escapeHtml(s.tempatLahir)}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td><code style="font-weight:700;font-size:13px;">${escapeHtml(s.nisn || '-')}</code></td>
                    <td>${escapeHtml(s.nis || '-')}</td>
                    <td>
                      <div style="font-weight:600;">${escapeHtml(s.kelas || '-')}</div>
                      <div style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(s.tingkat || '')}${jenjangCfg.showJurusan && s.jurusan ? ` • ${escapeHtml(s.jurusan)}` : ''}</div>
                    </td>
                    <td><span class="badge ${(s.status || 'Aktif') === 'Aktif' ? 'badge-success' : (s.status === 'Nonaktif' ? 'badge-neutral' : 'badge-warning')}">${escapeHtml(s.status || 'Aktif')}</span></td>
                    ${editable ? `
                      <td style="text-align:right;white-space:nowrap;">
                        <button type="button" class="btn btn-secondary btn-sm std-edit-btn" data-id="${escapeHtml(s.id)}">Edit</button>
                        <button type="button" class="btn btn-ghost btn-sm std-del-btn" data-id="${escapeHtml(s.id)}" style="color:var(--danger);">Hapus</button>
                      </td>
                    ` : ''}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function openStudentFormModal(student = null, settings) {
  const isEdit = Boolean(student);
  const activeJenjang = getJenjangConfig((student && student.jenjang) || settings.jenjang).id;
  const jenjangCfg = getJenjangConfig(activeJenjang);
  let photoDataUrl = safeImageAttr(student && student.foto);

  const bodyHtml = `
    <form id="student-form" class="form-grid">
      <div class="form-full" style="display:flex;align-items:center;gap:16px;padding:12px;background:var(--bg-subtle);border-radius:12px;border:1px solid var(--border-color);">
        <div id="std-photo-preview" style="width:60px;height:80px;border-radius:8px;border:1px dashed var(--border-strong);background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;">
          ${photoDataUrl ? `<img src="${escapeHtml(photoDataUrl)}" alt="Foto" style="width:100%;height:100%;object-fit:cover;" />` : `<span style="font-size:11px;color:var(--text-muted);">3:4</span>`}
        </div>
        <div>
          <div style="font-weight:700;font-size:13px;">Pas Foto Peserta (Opsional)</div>
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">Crop manual rasio 3:4 agar pas di kartu ujian dan hemat ruang database.</div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-soft btn-sm" id="std-crop-photo-btn">Upload &amp; Crop Foto</button>
            <button type="button" class="btn btn-ghost btn-sm" id="std-clear-photo-btn">Hapus Foto</button>
          </div>
        </div>
      </div>

      <div class="form-group form-full">
        <label class="form-label">Nama Lengkap * (Otomatis Huruf Kapital)</label>
        <input name="nama" id="std-nama-input" class="form-control" style="text-transform:uppercase;font-weight:600;" value="${escapeHtml(normalizeStudentName(student?.nama || ''))}" placeholder="KETIK NAMA LENGKAP SISWA..." required />
      </div>

      <div class="form-group">
        <label class="form-label">NISN * (Wajib 10 Digit Angka)</label>
        <input name="nisn" id="std-nisn-input" type="text" inputmode="numeric" maxlength="10" minlength="10" pattern="\\d{10}" class="form-control" value="${escapeHtml(student?.nisn || '')}" placeholder="Contoh: 0081234501" required />
        <span class="form-hint">Tepat 10 digit angka sesuai Dapodik/EMIS.</span>
      </div>
      <div class="form-group">
        <label class="form-label">NIS / Nomor Induk Lokal</label>
        <input name="nis" class="form-control" value="${escapeHtml(student?.nis || '')}" placeholder="Opsional" />
      </div>

      <div class="form-group">
        <label class="form-label">No. Urut Absen / Dapodik</label>
        <input name="noUrutDapodik" type="number" min="1" class="form-control" value="${escapeHtml(student?.noUrutDapodik || '')}" placeholder="Contoh: 1, 2, 3..." />
      </div>
      <div class="form-group">
        <label class="form-label">Jenis Kelamin</label>
        <select name="jk" class="form-control">
          <option value="L" ${(student?.jk || 'L') === 'L' ? 'selected' : ''}>Laki-laki (L)</option>
          <option value="P" ${student?.jk === 'P' ? 'selected' : ''}>Perempuan (P)</option>
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">Tempat Lahir</label>
        <input name="tempatLahir" class="form-control" value="${escapeHtml(student?.tempatLahir || '')}" />
      </div>
      <div class="form-group">
        <label class="form-label">Tanggal Lahir</label>
        <input name="tanggalLahir" type="date" class="form-control" value="${escapeHtml(student?.tanggalLahir || '')}" />
      </div>

      <div class="form-group">
        <label class="form-label">Jenjang</label>
        <select name="jenjang" id="std-jenjang-select" class="form-control">
          ${JENJANG_LIST.map(j => `<option value="${j.id}" ${activeJenjang === j.id ? 'selected' : ''}>${escapeHtml(j.label)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Status Kepesertaan</label>
        <select name="status" class="form-control">
          <option value="Aktif" ${(student?.status || 'Aktif') === 'Aktif' ? 'selected' : ''}>Aktif (Ikut Ujian)</option>
          <option value="Susulan" ${student?.status === 'Susulan' ? 'selected' : ''}>Susulan</option>
          <option value="Nonaktif" ${student?.status === 'Nonaktif' ? 'selected' : ''}>Nonaktif (Tidak Ikut Ujian)</option>
        </select>
      </div>

      <div class="form-group">
        <label class="form-label">Tingkat Kelas</label>
        <input name="tingkat" id="std-tingkat-input" list="tingkat-datalist" class="form-control" value="${escapeHtml(student?.tingkat || jenjangCfg.tingkatOptions[jenjangCfg.tingkatOptions.length - 1] || '')}" />
        <datalist id="tingkat-datalist">
          ${jenjangCfg.tingkatOptions.map(t => `<option value="${escapeHtml(t)}"></option>`).join('')}
        </datalist>
      </div>
      <div class="form-group">
        <label class="form-label">Nama Rombel / Kelas *</label>
        <input name="kelas" list="kelas-datalist" class="form-control" value="${escapeHtml(student?.kelas || '')}" placeholder="Contoh: ${escapeHtml((jenjangCfg.sampleRombels || ['6A'])[0])}" required />
        <datalist id="kelas-datalist">
          ${(jenjangCfg.sampleRombels || []).map(r => `<option value="${escapeHtml(r)}"></option>`).join('')}
        </datalist>
      </div>

      <div class="form-group form-full" id="std-jurusan-wrap" style="${jenjangCfg.showJurusan ? '' : 'display:none;'}">
        <label class="form-label" id="std-jurusan-label">${escapeHtml(jenjangCfg.jurusanLabel)}</label>
        <input name="jurusan" class="form-control" value="${escapeHtml(student?.jurusan || '')}" placeholder="Opsional sesuai jenjang SLTA" />
      </div>

      <div class="form-full" style="padding:10px 12px;border-radius:8px;background:var(--theme-soft-bg);color:var(--theme-soft-text);font-size:12px;">
        Catatan: Setelah biodata peserta dilengkapi pada halaman ini, lanjutkan ke menu <strong>Kartu &amp; Nomor</strong> untuk menetapkan nomor ujian dan pembagian ruang.
      </div>
    </form>
  `;

  openModal({
    title: isEdit ? `Edit Siswa — ${normalizeStudentName(student.nama)}` : 'Tambah Siswa Baru',
    size: 'lg',
    bodyHtml,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="button" class="btn btn-primary" id="std-save-modal-btn">Simpan Data Siswa</button>
    `,
    onMount(modalEl, close) {
      const previewEl = modalEl.querySelector('#std-photo-preview');
      const namaInput = modalEl.querySelector('#std-nama-input');
      const nisnInput = modalEl.querySelector('#std-nisn-input');
      const jenjangSelect = modalEl.querySelector('#std-jenjang-select');
      const jurusanWrap = modalEl.querySelector('#std-jurusan-wrap');
      const jurusanLabel = modalEl.querySelector('#std-jurusan-label');

      jenjangSelect.addEventListener('change', () => {
        const cfg = getJenjangConfig(jenjangSelect.value);
        jurusanWrap.style.display = cfg.showJurusan ? '' : 'none';
        jurusanLabel.textContent = cfg.jurusanLabel;
      });

      namaInput.addEventListener('input', () => {
        const pos = namaInput.selectionStart;
        const upper = namaInput.value.toUpperCase();
        if (namaInput.value !== upper) {
          namaInput.value = upper;
          if (typeof pos === 'number') namaInput.setSelectionRange(pos, pos);
        }
      });

      nisnInput.addEventListener('input', () => {
        const clean = nisnInput.value.replace(/\D/g, '').slice(0, 10);
        if (nisnInput.value !== clean) nisnInput.value = clean;
        nisnInput.setCustomValidity('');
      });

      modalEl.querySelector('#std-crop-photo-btn').addEventListener('click', () => {
        openImageCropperModal({
          spec: APP_CONFIG.CROP_SPECS.studentPhoto,
          onSave: (dataUrl) => {
            photoDataUrl = safeImageAttr(dataUrl);
            previewEl.innerHTML = photoDataUrl
              ? `<img src="${escapeHtml(photoDataUrl)}" alt="Foto" style="width:100%;height:100%;object-fit:cover;" />`
              : `<span style="font-size:11px;color:var(--text-muted);">3:4</span>`;
          }
        });
      });

      modalEl.querySelector('#std-clear-photo-btn').addEventListener('click', () => {
        photoDataUrl = '';
        previewEl.innerHTML = `<span style="font-size:11px;color:var(--text-muted);">3:4</span>`;
      });

      modalEl.querySelector('#std-save-modal-btn').addEventListener('click', async () => {
        const form = modalEl.querySelector('#student-form');
        namaInput.value = normalizeStudentName(namaInput.value);
        nisnInput.value = nisnInput.value.trim();

        if (!isValidNisn(nisnInput.value)) {
          nisnInput.setCustomValidity('NISN wajib terdiri dari tepat 10 digit angka (contoh: 0081234501).');
        } else {
          nisnInput.setCustomValidity('');
        }

        if (!form.reportValidity()) return;
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd.entries());
        payload.nama = normalizeStudentName(payload.nama);
        payload.kelas = normalizeRombelName(payload.kelas);
        if (student?.id) payload.id = student.id;
        payload.foto = photoDataUrl;

        try {
          await studentService.saveStudent(payload);
          close();
          showToast(isEdit ? 'Data siswa berhasil diperbarui.' : 'Siswa baru berhasil ditambahkan.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  });
}

export function bindStudentsEvents(container, state) {
  const { students, settings, user } = state;
  const editable = canEditData(user);

  container.querySelector('#std-search').addEventListener('input', (e) => {
    const pos = e.target.selectionStart;
    filterState.search = e.target.value;
    rerenderBody(container, state);
    const nextInput = (container.closest('.page-content') || container).querySelector('#std-search');
    if (nextInput) {
      nextInput.focus();
      if (typeof pos === 'number') nextInput.setSelectionRange(pos, pos);
    }
  });

  container.querySelector('#std-sort-by').addEventListener('change', (e) => {
    filterState.sortBy = e.target.value;
    rerenderBody(container, state);
  });

  container.querySelectorAll('.std-rombel-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      filterState.kelas = btn.getAttribute('data-rombel');
      rerenderBody(container, state);
    });
  });

  container.querySelector('#std-export-btn').addEventListener('click', () => {
    const sortedForExport = getFilteredStudents(students);
    const bytes = studentsToXlsxBytes(sortedForExport);
    triggerFileDownload(
      `data-peserta-ujian-${String(settings.tahunAjaran || 'sekolah').replace('/', '-')}.xlsx`,
      bytes,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    showToast(`Berhasil mengekspor ${sortedForExport.length} data siswa ke Excel (.xlsx).`, 'success');
  });

  if (!editable) return;

  const addBtn = container.querySelector('#std-add-btn');
  if (addBtn) {
    addBtn.addEventListener('click', () => openStudentFormModal(null, settings));
  }

  const importBtn = container.querySelector('#std-import-btn');
  if (importBtn) {
    importBtn.addEventListener('click', () => {
      let isClosed = false;
      openModal({
        title: 'Impor Data Induk Peserta (Excel .xlsx / CSV)',
        bodyHtml: `
          <div style="display:flex;flex-direction:column;gap:14px;">
            <div style="padding:12px;border-radius:10px;background:var(--theme-soft-bg);border:1px solid var(--theme-ring);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
              <div style="font-size:12.5px;color:var(--theme-soft-text);">
                <strong>Templat Resmi Jenjang ${escapeHtml(getJenjangConfig(settings.jenjang).shortLabel)} (.xlsx)</strong><br/>
                Kolom terstruktur rapi dengan format Teks (@) pada NISN agar angka <code>0</code> di awal tetap terjaga.
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="modal-download-template-btn">
                Unduh Templat (.xlsx)
              </button>
            </div>

            <div class="form-group">
              <label class="form-label">Pilih Berkas Excel (.xlsx) atau CSV</label>
              <input type="file" id="import-csv-file" accept=".xlsx,.csv,.txt" class="form-control" />
              <span class="form-hint">Berkas wajib memuat kolom Nama Lengkap dan NISN (10 digit angka).</span>
            </div>

            <div class="form-group">
              <label class="form-label">Metode Impor</label>
              <select id="import-csv-mode" class="form-control">
                <option value="merge">Gabungkan &amp; Perbarui Biodata (Berdasarkan NISN; nomor ujian dan ruang tetap aman)</option>
                <option value="replace">Ganti Seluruh Data Peserta Lama</option>
              </select>
            </div>

            <div id="import-preview-info" style="font-size:12.5px;color:var(--text-muted);">Belum ada berkas yang dipilih.</div>
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
          <button type="button" class="btn btn-primary" id="import-submit-btn" disabled>Impor Sekarang</button>
        `,
        onClose() {
          isClosed = true;
        },
        onMount(modalEl, close) {
          let parsedRows = [];
          const fileEl = modalEl.querySelector('#import-csv-file');
          const infoEl = modalEl.querySelector('#import-preview-info');
          const submitBtn = modalEl.querySelector('#import-submit-btn');

          modalEl.querySelector('#modal-download-template-btn').addEventListener('click', () => {
            const bytes = buildStudentTemplateXlsxBytes(settings.jenjang);
            triggerFileDownload(
              `template-import-siswa-${settings.jenjang.toLowerCase()}.xlsx`,
              bytes,
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            );
            showToast('Template Excel (.xlsx) berhasil diunduh.', 'success');
          });

          fileEl.addEventListener('click', () => {
            fileEl.value = '';
          });

          fileEl.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            infoEl.textContent = 'Membaca & memvalidasi file...';
            submitBtn.disabled = true;
            try {
              const { students: validRows, errors } = await parseSpreadsheetFile(file, settings.jenjang);
              if (isClosed) return;
              parsedRows = validRows;
              if (validRows.length === 0) {
                infoEl.innerHTML = `<span style="color:var(--danger);">Tidak ada baris valid. ${errors.slice(0, 3).map(escapeHtml).join(' ')}</span>`;
                submitBtn.disabled = true;
              } else {
                const warnHtml = errors.length > 0
                  ? `<div style="margin-top:6px;color:var(--warning);">Dilewati ${errors.length} baris invalid: ${errors.slice(0, 3).map(escapeHtml).join(' | ')}</div>`
                  : '';
                infoEl.innerHTML = `<span style="color:var(--success);font-weight:700;">Siap mengimpor ${validRows.length} siswa valid!</span>${warnHtml}`;
                submitBtn.disabled = false;
              }
            } catch (err) {
              if (isClosed) return;
              infoEl.innerHTML = `<span style="color:var(--danger);">Gagal membaca file: ${escapeHtml(err.message)}</span>`;
            }
          });

          submitBtn.addEventListener('click', async () => {
            const mode = modalEl.querySelector('#import-csv-mode').value;
            submitBtn.disabled = true;
            submitBtn.textContent = 'Mengimpor...';
            try {
              await studentService.importStudents(parsedRows, mode);
              if (!isClosed) close();
              showToast(`Berhasil mengimpor ${parsedRows.length} data siswa.`, 'success');
            } catch (err) {
              if (!isClosed) {
                infoEl.innerHTML = `<span style="color:var(--danger);font-weight:600;">Gagal mengimpor: ${escapeHtml(err.message)}</span>`;
                submitBtn.textContent = 'Import Sekarang';
                submitBtn.disabled = false;
              }
              showToast(err.message, 'error');
            }
          });
        }
      });
    });
  }

  bindTableRowEvents(container, state);
}

function rerenderBody(container, state) {
  const wrapper = container.closest('.page-content') || container;
  wrapper.innerHTML = renderStudentsPage(state);
  bindStudentsEvents(wrapper, state);
}

function bindTableRowEvents(container, state) {
  const { students, settings } = state;
  const filtered = getFilteredStudents(students);

  const selectAll = container.querySelector('#std-select-all');
  if (selectAll) {
    selectAll.addEventListener('change', (e) => {
      if (e.target.checked) filtered.forEach(s => filterState.selectedIds.add(s.id));
      else filtered.forEach(s => filterState.selectedIds.delete(s.id));
      rerenderBody(container, state);
    });
  }

  container.querySelectorAll('.std-row-check').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const id = cb.getAttribute('data-id');
      if (e.target.checked) filterState.selectedIds.add(id);
      else filterState.selectedIds.delete(id);
      rerenderBody(container, state);
    });
  });

  const bulkDel = container.querySelector('#std-bulk-delete-btn');
  if (bulkDel) {
    bulkDel.addEventListener('click', async () => {
      const ids = [...filterState.selectedIds];
      const ok = await confirmDialog({
        title: 'Hapus Siswa Terpilih',
        message: `Yakin ingin menghapus ${ids.length} siswa dari database? Data di kartu, denah, dan daftar hadir juga akan otomatis terhapus.`,
        confirmText: 'Hapus',
        danger: true
      });
      if (!ok) return;
      try {
        await studentService.deleteStudents(ids);
        filterState.selectedIds.clear();
        showToast(`${ids.length} siswa dihapus.`, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  container.querySelectorAll('.std-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const target = students.find(s => s.id === id);
      if (target) openStudentFormModal(target, settings);
    });
  });

  container.querySelectorAll('.std-del-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const target = students.find(s => s.id === id);
      const ok = await confirmDialog({
        title: 'Hapus Siswa',
        message: `Hapus siswa "${target?.nama || id}" dari database?`,
        confirmText: 'Hapus',
        danger: true
      });
      if (!ok) return;
      try {
        await studentService.deleteStudents([id]);
        filterState.selectedIds.delete(id);
        showToast('Siswa berhasil dihapus.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}
