/**
 * SchedulesTab.js — Tab 3 Atur Ujian: Jadwal Ujian
 * Menyesuaikan daftar mata pelajaran standar dengan jenjang sekolah aktif (SD/MI, SMP/MTs, SLTA SMA/SMK) & RBAC.
 */

import { escapeHtml, resolveSignerTitle } from '../../utils/dom.js';
import { canEditData } from '../../utils/validators.js';
import { getJenjangConfig } from '../../config/jenjang.config.js';
import { getSubjectsForJenjang, createDefaultSchedulesSeed } from '../../config/subjects.config.js';
import { examService } from '../../services/examService.js';
import { openModal, confirmDialog } from '../../components/Modal.js';
import { renderKopSurat, triggerPrintHtml } from '../../utils/printHelper.js';
import { openExamImportModal, buildSchedulesTemplateXlsx, parseSchedulesMatrix } from '../../utils/examImportExport.js';
import { showToast } from '../../components/Toast.js';

export function renderSchedulesTab(state) {
  const editable = canEditData(state.user);
  const schedules = state.exam.schedules || [];
  const jenjangCfg = getJenjangConfig(state.settings.jenjang);
  const presetSubjects = getSubjectsForJenjang(jenjangCfg.id);

  return `
    <div class="panel">
      <div class="panel-header">
        <div>
          <div class="panel-title">Jadwal Pelaksanaan Ujian (${schedules.length} Mata Pelajaran)</div>
          <div class="panel-subtitle">Atur jadwal ujian berdasarkan hari, waktu, sesi, dan tingkat kelas (${escapeHtml(jenjangCfg.shortLabel)}).</div>
        </div>
        <div class="toolbar-group">
          ${editable ? `
            <button type="button" class="btn btn-secondary btn-sm" id="sch-import-btn">Impor Excel / Templat</button>
            <button type="button" class="btn btn-soft btn-sm" id="sch-load-subjects-btn">Muat ${presetSubjects.length} Mapel ${escapeHtml(jenjangCfg.shortLabel)}</button>
          ` : ''}
          <button type="button" class="btn btn-secondary btn-sm" id="sch-print-btn">Cetak Jadwal Ujian</button>
          ${editable ? `<button type="button" class="btn btn-primary btn-sm" id="sch-add-btn">+ Tambah Jadwal</button>` : ''}
        </div>
      </div>
      <div class="panel-body" style="padding:0;">
        <div class="table-wrap" style="border:none;border-radius:0;">
          <table class="table">
            <thead>
              <tr>
                <th>Hari / Tanggal</th>
                <th>Waktu</th>
                <th>Sesi</th>
                <th>Mata Pelajaran / Mata Uji</th>
                <th>Tingkat${jenjangCfg.showJurusan ? ' / Jurusan' : ''}</th>
                <th>Keterangan</th>
                ${editable ? `<th style="text-align:right;">Aksi</th>` : ''}
              </tr>
            </thead>
            <tbody>
              ${schedules.length === 0 ? `
                <tr><td colspan="${editable ? 7 : 6}" style="text-align:center;padding:28px;color:var(--text-muted);">Belum ada jadwal ujian.${editable ? ' Klik <strong>+ Tambah Jadwal</strong> atau <strong>Muat Mapel</strong>.' : ''}</td></tr>
              ` : schedules.map(j => `
                <tr>
                  <td><strong>${escapeHtml(j.hari)}</strong><br/><span style="font-size:12px;color:var(--text-muted);">${escapeHtml(j.tanggal)}</span></td>
                  <td>${escapeHtml(j.jamMulai)} - ${escapeHtml(j.jamSelesai)}</td>
                  <td><span class="badge badge-neutral">Sesi ${escapeHtml(j.sesi || '1')}</span></td>
                  <td><strong>${escapeHtml(j.mataPelajaran)}</strong></td>
                  <td><span class="badge badge-theme">${escapeHtml(j.tingkat || 'Semua')}</span> ${jenjangCfg.showJurusan && j.jurusan && j.jurusan !== 'Semua' ? `<span class="badge badge-neutral">${escapeHtml(j.jurusan)}</span>` : ''}</td>
                  <td style="font-size:12.5px;color:var(--text-secondary);">${escapeHtml(j.keterangan || '-')}</td>
                  ${editable ? `
                    <td style="text-align:right;white-space:nowrap;">
                      <button type="button" class="btn btn-secondary btn-sm sch-edit-btn" data-id="${escapeHtml(j.id)}">Edit</button>
                      <button type="button" class="btn btn-ghost btn-sm sch-del-btn" data-id="${escapeHtml(j.id)}" style="color:var(--danger);">Hapus</button>
                    </td>
                  ` : ''}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

function openScheduleModal(item = null, jenjangId = 'SMA') {
  const jenjangCfg = getJenjangConfig(jenjangId);
  const subjectsList = getSubjectsForJenjang(jenjangCfg.id);

  openModal({
    title: item ? 'Edit Jadwal Ujian' : 'Tambah Jadwal Ujian Baru',
    bodyHtml: `
      <form id="sch-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Hari *</label>
          <select name="hari" class="form-control">
            ${['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map(h => `<option value="${h}" ${item?.hari === h ? 'selected' : ''}>${h}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Tanggal *</label>
          <input name="tanggal" type="date" class="form-control" value="${escapeHtml(item?.tanggal || '')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Jam Mulai *</label>
          <input name="jamMulai" type="time" class="form-control" value="${escapeHtml(item?.jamMulai || '07:30')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Jam Selesai *</label>
          <input name="jamSelesai" type="time" class="form-control" value="${escapeHtml(item?.jamSelesai || '09:30')}" required />
        </div>
        <div class="form-group form-full">
          <label class="form-label">Mata Pelajaran / Mata Uji *</label>
          <input name="mataPelajaran" list="sch-subjects-list" class="form-control" value="${escapeHtml(item?.mataPelajaran || '')}" placeholder="Pilih atau ketik nama mata pelajaran" required />
          <datalist id="sch-subjects-list">
            ${subjectsList.map(sub => `<option value="${escapeHtml(sub)}"></option>`).join('')}
          </datalist>
        </div>
        <div class="form-group">
          <label class="form-label">Sesi</label>
          <input name="sesi" class="form-control" value="${escapeHtml(item?.sesi || '1')}" />
        </div>
        <div class="form-group">
          <label class="form-label">Tingkat Kelas</label>
          <input name="tingkat" list="sch-tingkat-list" class="form-control" value="${escapeHtml(item?.tingkat || 'Semua')}" />
          <datalist id="sch-tingkat-list">
            <option value="Semua"></option>
            ${jenjangCfg.tingkatOptions.map(t => `<option value="${escapeHtml(t)}"></option>`).join('')}
          </datalist>
        </div>
        ${jenjangCfg.showJurusan ? `
          <div class="form-group">
            <label class="form-label">${escapeHtml(jenjangCfg.jurusanLabel)}</label>
            <input name="jurusan" class="form-control" value="${escapeHtml(item?.jurusan || 'Semua')}" />
          </div>
        ` : `<input type="hidden" name="jurusan" value="Semua" />`}
        <div class="form-group ${jenjangCfg.showJurusan ? '' : 'form-full'}">
          <label class="form-label">Keterangan</label>
          <input name="keterangan" class="form-control" value="${escapeHtml(item?.keterangan || '')}" />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="button" class="btn btn-primary" id="sch-save-btn">Simpan Jadwal</button>
    `,
    onMount(modalEl, close) {
      modalEl.querySelector('#sch-save-btn').addEventListener('click', async () => {
        const form = modalEl.querySelector('#sch-form');
        if (!form.reportValidity()) return;
        const payload = Object.fromEntries(new FormData(form).entries());
        if (item?.id) payload.id = item.id;
        try {
          await examService.saveSchedule(payload);
          close();
          showToast('Jadwal ujian disimpan.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  });
}

export function bindSchedulesTabEvents(container, state) {
  const editable = canEditData(state.user);
  const { exam, settings, assets } = state;

  container.querySelector('#sch-print-btn').addEventListener('click', async () => {
    const rows = (exam.schedules || []).map((j, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>${escapeHtml(j.hari)}, ${escapeHtml(j.tanggal)}</td>
        <td style="text-align:center;">${escapeHtml(j.jamMulai)} - ${escapeHtml(j.jamSelesai)} (Sesi ${escapeHtml(j.sesi || '1')})</td>
        <td><strong>${escapeHtml(j.mataPelajaran)}</strong></td>
        <td style="text-align:center;">${escapeHtml(j.tingkat || 'Semua')}</td>
        <td>${escapeHtml(j.keterangan || '')}</td>
      </tr>
    `).join('');

    const html = `
      <div class="print-doc">
        ${renderKopSurat(settings, assets)}
        <div class="print-doc-title">
          <h2>JADWAL PELAKSANAAN UJIAN</h2>
          <p>${escapeHtml(settings.namaUjian || '')} • Tahun Pelajaran ${escapeHtml(settings.tahunAjaran || '')}</p>
        </div>
        <table class="print-table">
          <thead>
            <tr>
              <th style="width:34px;">No</th>
              <th>Hari / Tanggal</th>
              <th>Waktu</th>
              <th>Mata Pelajaran</th>
              <th>Tingkat</th>
              <th>Keterangan</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="6" style="text-align:center;">Belum ada jadwal.</td></tr>'}</tbody>
        </table>
        <div class="print-signature-row">
          <div></div>
          <div style="min-width:220px;">
            <div>${escapeHtml(settings.kota || '')}, ${escapeHtml(settings.tanggalCetak || '')}</div>
            <div>${escapeHtml(resolveSignerTitle(settings))},</div>
            <div style="height:54px;"></div>
            <div style="font-weight:700;text-decoration:underline;">${escapeHtml(settings.kepalaSekolah || '')}</div>
            ${settings.nipKepala ? `<div>NIP. ${escapeHtml(settings.nipKepala)}</div>` : ''}
          </div>
        </div>
      </div>
    `;
    await triggerPrintHtml(html);
  });

  if (!editable) return;

  container.querySelector('#sch-import-btn').addEventListener('click', () => {
    openExamImportModal({
      title: 'Import Jadwal Ujian (Excel / CSV)',
      description: 'Kolom: Hari, Tanggal, Jam Mulai, Jam Selesai, Sesi, Mata Pelajaran, Tingkat, Jurusan, Keterangan.',
      templateFilename: 'template-jadwal-ujian.xlsx',
      buildTemplateBytes: buildSchedulesTemplateXlsx,
      parseMatrix: (matrix) => {
        const res = parseSchedulesMatrix(matrix);
        return { ...res, count: res.items.length };
      },
      onImport: async (res, mode) => {
        await examService.importSchedules(res.items, mode);
        showToast(`Berhasil mengimpor ${res.items.length} jadwal ujian.`, 'success');
      }
    });
  });

  container.querySelector('#sch-add-btn').addEventListener('click', () => openScheduleModal(null, settings.jenjang));

  container.querySelector('#sch-load-subjects-btn').addEventListener('click', async () => {
    const existingNames = new Set((exam.schedules || []).map(s => String(s.mataPelajaran || '').trim().toLowerCase()));
    const presetList = createDefaultSchedulesSeed(new Date().toISOString(), settings.jenjang);
    const missing = presetList.filter(p => !existingNames.has(p.mataPelajaran.toLowerCase()));
    if (missing.length === 0) {
      showToast('Seluruh mata pelajaran standar jenjang ini sudah ada di jadwal.', 'info');
      return;
    }
    try {
      await examService.importSchedules(missing.map(m => ({ ...m, id: '' })), 'merge');
      showToast(`Berhasil menambahkan ${missing.length} mata pelajaran ke jadwal ujian.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelectorAll('.sch-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = (exam.schedules || []).find(j => j.id === btn.getAttribute('data-id'));
      if (target) openScheduleModal(target, settings.jenjang);
    });
  });

  container.querySelectorAll('.sch-del-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: 'Hapus Jadwal Ujian',
        message: 'Yakin ingin menghapus jadwal mata pelajaran ini?',
        confirmText: 'Hapus',
        danger: true
      });
      if (!ok) return;
      try {
        await examService.deleteSchedule(btn.getAttribute('data-id'));
        showToast('Jadwal dihapus.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}
