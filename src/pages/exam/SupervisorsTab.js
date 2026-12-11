/**
 * SupervisorsTab.js — Tab 3 Atur Ujian: Data Pengawas & Jadwal Mengawas
 * - Deteksi bentrok guru ganda maupun ruang ganda secara otomatis
 * - Terintegrasi otomatis menyuplai Nama Pengawas ke tab Daftar Hadir
 */

import { escapeHtml } from '../../utils/dom.js';
import { getSubjectsForJenjang } from '../../config/subjects.config.js';
import { getAvailableRooms } from '../../config/rooms.config.js';
import { examService } from '../../services/examService.js';
import { findSupervisorConflicts, canEditData } from '../../utils/validators.js';
import { openModal, confirmDialog } from '../../components/Modal.js';
import { renderKopSurat, triggerPrintHtml } from '../../utils/printHelper.js';
import {
  openExamImportModal,
  buildSupervisorsTemplateXlsx,
  parseSupervisorsMatrix,
  buildSupervisorSchedulesTemplateXlsx,
  parseSupervisorSchedulesMatrix
} from '../../utils/examImportExport.js';
import { showToast } from '../../components/Toast.js';

export function renderSupervisorsTab(state) {
  const editable = canEditData(state.user);
  const supervisors = state.exam.supervisors || [];
  const supSchedules = state.exam.supervisorSchedules || [];
  const supMap = new Map(supervisors.map(p => [p.id, p]));
  const conflicts = findSupervisorConflicts(supSchedules);

  return `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Jadwal Pengawas Ruang Ujian</div>
            <div class="panel-subtitle">Pemeriksaan bentrok jadwal guru maupun ruang dilakukan secara langsung dan terhubung dengan Daftar Hadir.</div>
          </div>
          <div class="toolbar-group">
            ${editable ? `<button type="button" class="btn btn-secondary btn-sm" id="jpw-import-btn">Impor Excel / Templat</button>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" id="jpw-print-btn">Cetak Jadwal Pengawas</button>
            ${editable ? `<button type="button" class="btn btn-primary btn-sm" id="jpw-add-btn">+ Tambah Penugasan</button>` : ''}
          </div>
        </div>
        <div class="panel-body" style="padding:0;">
          <div class="table-wrap" style="border:none;border-radius:0;">
            <table class="table">
              <thead>
                <tr>
                  <th>Tanggal &amp; Waktu</th>
                  <th>Ruang</th>
                  <th>Mata Pelajaran</th>
                  <th>Nama Guru Pengawas</th>
                  <th>Status</th>
                  ${editable ? `<th style="text-align:right;">Aksi</th>` : ''}
                </tr>
              </thead>
              <tbody>
                ${supSchedules.length === 0 ? `
                  <tr><td colspan="${editable ? 6 : 5}" style="text-align:center;padding:24px;color:var(--text-muted);">Belum ada jadwal pengawas.</td></tr>
                ` : supSchedules.map(j => {
                  const guru = supMap.get(j.pengawas1Id);
                  const rowConflicts = conflicts[j.id] || [];
                  return `
                    <tr>
                      <td><strong>${escapeHtml(j.tanggal)}</strong><br/><span style="font-size:12px;color:var(--text-muted);">${escapeHtml(j.jamMulai)} - ${escapeHtml(j.jamSelesai)} (Sesi ${escapeHtml(j.sesi || '1')})</span></td>
                      <td><span class="badge badge-theme">${escapeHtml(j.ruang)}</span></td>
                      <td>${escapeHtml(j.mataPelajaran || '-')}</td>
                      <td>${guru ? `<strong>${escapeHtml(guru.kode ? `[${guru.kode}] ` : '')}${escapeHtml(guru.nama)}</strong>` : '-'}</td>
                      <td>
                        ${rowConflicts.length > 0
                          ? `<span class="badge badge-danger" title="${escapeHtml(rowConflicts.join(' '))}">Bentrok Jadwal</span><div style="font-size:11px;color:var(--danger);margin-top:2px;">${escapeHtml(rowConflicts[0])}</div>`
                          : `<span class="badge badge-success">Sesuai</span>`}
                      </td>
                      ${editable ? `
                        <td style="text-align:right;white-space:nowrap;">
                          <button type="button" class="btn btn-secondary btn-sm jpw-edit-btn" data-id="${escapeHtml(j.id)}">Edit</button>
                          <button type="button" class="btn btn-ghost btn-sm jpw-del-btn" data-id="${escapeHtml(j.id)}" style="color:var(--danger);">Hapus</button>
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

      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Data Guru Pengawas (${supervisors.length})</div>
            <div class="panel-subtitle">Daftar guru atau petugas pengawas yang ditugaskan di ruang ujian.</div>
          </div>
          ${editable ? `
            <div class="toolbar-group">
              <button type="button" class="btn btn-secondary btn-sm" id="pgw-import-btn">Impor Excel / Templat</button>
              <button type="button" class="btn btn-soft btn-sm" id="pgw-add-btn">+ Tambah Guru Pengawas</button>
            </div>
          ` : ''}
        </div>
        <div class="panel-body" style="padding:0;">
          <div class="table-wrap" style="border:none;border-radius:0;">
            <table class="table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama Guru Pengawas</th>
                  <th>NIP / NIY</th>
                  <th>Jabatan</th>
                  <th>No. HP</th>
                  ${editable ? `<th style="text-align:right;">Aksi</th>` : ''}
                </tr>
              </thead>
              <tbody>
                ${supervisors.length === 0 ? `
                  <tr><td colspan="${editable ? 6 : 5}" style="text-align:center;padding:22px;color:var(--text-muted);">Belum ada data guru pengawas.</td></tr>
                ` : supervisors.map(p => `
                  <tr>
                    <td><span class="badge badge-neutral">${escapeHtml(p.kode || '-')}</span></td>
                    <td><strong>${escapeHtml(p.nama)}</strong></td>
                    <td>${escapeHtml(p.nip || '-')}</td>
                    <td>${escapeHtml(p.jabatan || '-')}</td>
                    <td>${escapeHtml(p.noHp || '-')}</td>
                    ${editable ? `
                      <td style="text-align:right;white-space:nowrap;">
                        <button type="button" class="btn btn-secondary btn-sm pgw-edit-btn" data-id="${escapeHtml(p.id)}">Edit</button>
                        <button type="button" class="btn btn-ghost btn-sm pgw-del-btn" data-id="${escapeHtml(p.id)}" style="color:var(--danger);">Hapus</button>
                      </td>
                    ` : ''}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;
}

function openSupervisorModal(item = null) {
  openModal({
    title: item ? 'Edit Data Guru Pengawas' : 'Tambah Guru Pengawas Baru',
    bodyHtml: `
      <form id="pgw-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Kode Pengawas</label>
          <input name="kode" class="form-control" value="${escapeHtml(item?.kode || '')}" placeholder="Misal: P-01" />
        </div>
        <div class="form-group">
          <label class="form-label">Nama Guru Pengawas &amp; Gelar *</label>
          <input name="nama" class="form-control" value="${escapeHtml(item?.nama || '')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">NIP / NIY</label>
          <input name="nip" class="form-control" value="${escapeHtml(item?.nip || '')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Jabatan / Mapel</label>
          <input name="jabatan" class="form-control" value="${escapeHtml(item?.jabatan || 'Guru / Pengawas')}" />
        </div>
        <div class="form-group form-full">
          <label class="form-label">Nomor HP / WhatsApp</label>
          <input name="noHp" class="form-control" value="${escapeHtml(item?.noHp || '')}" />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="button" class="btn btn-primary" id="pgw-save-btn">Simpan</button>
    `,
    onMount(modalEl, close) {
      modalEl.querySelector('#pgw-save-btn').addEventListener('click', async () => {
        const form = modalEl.querySelector('#pgw-form');
        if (!form.reportValidity()) return;
        const payload = Object.fromEntries(new FormData(form).entries());
        if (item?.id) payload.id = item.id;
        try {
          await examService.saveSupervisor(payload);
          close();
          showToast('Data guru pengawas disimpan.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  });
}

function openSupervisorScheduleModal(item = null, state) {
  const supervisors = state.exam.supervisors || [];
  const activeStudents = (state.students || []).filter(s => (s.status || 'Aktif') !== 'Nonaktif');
  const roomOptions = getAvailableRooms(activeStudents, state.exam?.seating || [], item?.ruang ? [item.ruang] : []);
  const subjectsList = getSubjectsForJenjang(state.settings.jenjang);

  const renderSupOptions = (selectedId) => `
    <option value="">-- Pilih Guru Pengawas --</option>
    ${supervisors.map(p => `<option value="${escapeHtml(p.id)}" ${selectedId === p.id ? 'selected' : ''}>${escapeHtml(p.kode ? `[${p.kode}] ` : '')}${escapeHtml(p.nama)}</option>`).join('')}
  `;

  openModal({
    title: item ? 'Edit Jadwal Pengawas' : 'Tambah Penugasan Guru Pengawas',
    bodyHtml: `
      <form id="jpw-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Tanggal *</label>
          <input name="tanggal" type="date" class="form-control" value="${escapeHtml(item?.tanggal || '')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Ruang Ujian *</label>
          <select name="ruang" class="form-control" required>
            ${roomOptions.map(r => `<option value="${escapeHtml(r)}" ${(item?.ruang || roomOptions[0]) === r ? 'selected' : ''}>${escapeHtml(r)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Jam Mulai</label>
          <input name="jamMulai" type="time" class="form-control" value="${escapeHtml(item?.jamMulai || '07:30')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Jam Selesai</label>
          <input name="jamSelesai" type="time" class="form-control" value="${escapeHtml(item?.jamSelesai || '09:30')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Sesi</label>
          <input name="sesi" class="form-control" value="${escapeHtml(item?.sesi || '1')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Mata Pelajaran</label>
          <input name="mataPelajaran" list="jpw-subjects-list" class="form-control" value="${escapeHtml(item?.mataPelajaran || '')}" placeholder="Pilih atau ketik mata pelajaran" />
          <datalist id="jpw-subjects-list">
            ${subjectsList.map(sub => `<option value="${escapeHtml(sub)}"></option>`).join('')}
          </datalist>
        </div>
        <div class="form-group form-full">
          <label class="form-label">Nama Guru Pengawas *</label>
          <select name="pengawas1Id" class="form-control" required>${renderSupOptions(item?.pengawas1Id || '')}</select>
        </div>
        <div class="form-group form-full">
          <label class="form-label">Catatan</label>
          <input name="catatan" class="form-control" value="${escapeHtml(item?.catatan || '')}" />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="button" class="btn btn-primary" id="jpw-save-btn">Simpan Penugasan</button>
    `,
    onMount(modalEl, close) {
      modalEl.querySelector('#jpw-save-btn').addEventListener('click', async () => {
        const form = modalEl.querySelector('#jpw-form');
        if (!form.reportValidity()) return;
        const payload = Object.fromEntries(new FormData(form).entries());
        payload.pengawas2Id = '';
        if (item?.id) payload.id = item.id;
        try {
          await examService.saveSupervisorSchedule(payload);
          close();
          showToast('Jadwal guru pengawas disimpan.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  });
}

export function bindSupervisorsTabEvents(container, state) {
  const editable = canEditData(state.user);
  const { exam, settings, assets } = state;
  const supMap = new Map((exam.supervisors || []).map(p => [p.id, p]));

  container.querySelector('#jpw-print-btn').addEventListener('click', async () => {
    const rows = (exam.supervisorSchedules || []).map((j, idx) => {
      const guru = supMap.get(j.pengawas1Id);
      return `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td>${escapeHtml(j.tanggal)}<br/>${escapeHtml(j.jamMulai)}-${escapeHtml(j.jamSelesai)} (Sesi ${escapeHtml(j.sesi || '1')})</td>
          <td style="text-align:center;"><strong>${escapeHtml(j.ruang)}</strong></td>
          <td>${escapeHtml(j.mataPelajaran || '-')}</td>
          <td>${guru ? escapeHtml(`${guru.kode ? `[${guru.kode}] ` : ''}${guru.nama}`) : '-'}</td>
        </tr>
      `;
    }).join('');

    const html = `
      <div class="print-doc">
        ${renderKopSurat(settings, assets)}
        <div class="print-doc-title">
          <h2>JADWAL PENGAWAS RUANG UJIAN</h2>
          <p>${escapeHtml(settings.namaUjian || '')} • Tahun Pelajaran ${escapeHtml(settings.tahunAjaran || '')}</p>
        </div>
        <table class="print-table">
          <thead>
            <tr>
              <th style="width:32px;">No</th>
              <th>Tanggal &amp; Waktu</th>
              <th>Ruang</th>
              <th>Mata Pelajaran</th>
              <th>Nama Guru Pengawas</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="5" style="text-align:center;">Belum ada jadwal pengawas.</td></tr>'}</tbody>
        </table>
      </div>
    `;
    await triggerPrintHtml(html);
  });

  if (!editable) return;

  container.querySelector('#pgw-add-btn').addEventListener('click', () => openSupervisorModal(null));
  container.querySelector('#jpw-add-btn').addEventListener('click', () => openSupervisorScheduleModal(null, state));

  container.querySelector('#pgw-import-btn').addEventListener('click', () => {
    openExamImportModal({
      title: 'Impor Data Guru Pengawas (Excel / CSV)',
      description: 'Kolom: Kode, Nama Guru Pengawas, NIP/NIY, Jabatan, Nomor HP.',
      templateFilename: 'template-master-guru-pengawas.xlsx',
      buildTemplateBytes: buildSupervisorsTemplateXlsx,
      parseMatrix: (matrix) => {
        const res = parseSupervisorsMatrix(matrix);
        return { ...res, count: res.items.length };
      },
      onImport: async (res, mode) => {
        await examService.importSupervisors(res.items, mode);
        showToast(`Berhasil mengimpor ${res.items.length} data guru pengawas.`, 'success');
      }
    });
  });

  container.querySelector('#jpw-import-btn').addEventListener('click', () => {
    openExamImportModal({
      title: 'Impor Jadwal Guru Pengawas (Excel / CSV)',
      description: 'Kolom: Tanggal, Jam Mulai, Jam Selesai, Sesi, Ruang, Mata Pelajaran, Nama Guru Pengawas, Kode Pengawas, Catatan.',
      templateFilename: 'template-jadwal-pengawas.xlsx',
      buildTemplateBytes: buildSupervisorSchedulesTemplateXlsx,
      parseMatrix: (matrix) => {
        const res = parseSupervisorSchedulesMatrix(matrix, exam.supervisors || []);
        return { ...res, count: res.schedules.length };
      },
      onImport: async (res, mode) => {
        await examService.importSupervisorSchedules(res.schedules, res.newSupervisors, mode);
        showToast(`Berhasil mengimpor ${res.schedules.length} jadwal pengawas.`, 'success');
      }
    });
  });

  container.querySelectorAll('.pgw-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = (exam.supervisors || []).find(p => p.id === btn.getAttribute('data-id'));
      if (target) openSupervisorModal(target);
    });
  });

  container.querySelectorAll('.pgw-del-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Hapus Guru Pengawas',
        message: 'Hapus data guru pengawas ini?',
        confirmText: 'Hapus',
        danger: true
      });
      if (!ok) return;
      try {
        await examService.deleteSupervisor(btn.getAttribute('data-id'));
        showToast('Data guru pengawas dihapus.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('.jpw-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = (exam.supervisorSchedules || []).find(j => j.id === btn.getAttribute('data-id'));
      if (target) openSupervisorScheduleModal(target, state);
    });
  });

  container.querySelectorAll('.jpw-del-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Hapus Jadwal Pengawas',
        message: 'Hapus penugasan guru pengawas ini?',
        confirmText: 'Hapus',
        danger: true
      });
      if (!ok) return;
      try {
        await examService.deleteSupervisorSchedule(btn.getAttribute('data-id'));
        showToast('Penugasan pengawas dihapus.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}
