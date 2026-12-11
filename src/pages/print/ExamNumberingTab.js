/**
 * ExamNumberingTab.js
 * Tab 1 pada menu Kartu & Nomor:
 * Pengaturan & Generate Otomatis Nomor Ujian dengan arsip multi-periode (Jenis Ujian + Tahun + Semester).
 */

import { appStore } from '../../store/appStore.js';
import {
  EXAM_CODE_OPTIONS,
  SEMESTER_OPTIONS,
  generateExamNumbers,
  sortActiveStudents,
  studentService
} from '../../services/studentService.js';
import { showToast } from '../../components/Toast.js';
import { confirmDialog } from '../../components/Modal.js';
import { escapeHtml } from '../../utils/dom.js';
import { canEditData } from '../../utils/validators.js';

const viewState = {
  examCode: 'SAS',
  examYear: '2026',
  semester: '1',
  startNumber: 1,
  sortMode: 'per-kelas',
  classOrder: 'desc',
  initializedFromStore: false,
  lastSyncedArchiveKey: '',
  hasDraft: false,
  draftPeriodKey: '',
  wasReset: false,
  orderedIds: [],
  draftNumberMap: new Map()
};

function makePeriodKey(examCode, examYear, semester) {
  return `${String(examCode || 'SAS').trim().toUpperCase()}-${String(examYear || '').trim()}-${String(semester || '1').trim()}`;
}

function getArchiveByPeriod(state, periodKey) {
  const archives = Array.isArray(state.examArchives) ? state.examArchives : [];
  return archives.find(a => a.periodKey === periodKey) || null;
}

function syncInitialState(state) {
  const s = state.settings || {};
  if (!viewState.initializedFromStore) {
    viewState.examCode = String(s.activeExamCode || 'SAS').trim().toUpperCase();
    viewState.examYear = String(s.activeExamYear || new Date().getFullYear()).trim();
    viewState.semester = String(s.activeExamSemester || '1').trim();
    viewState.initializedFromStore = true;
  }

  const periodKey = makePeriodKey(viewState.examCode, viewState.examYear, viewState.semester);
  const archive = getArchiveByPeriod(state, periodKey);

  if (archive && !viewState.hasDraft && !viewState.wasReset && viewState.lastSyncedArchiveKey !== periodKey) {
    viewState.sortMode = archive.sortMode === 'per-abjad' ? 'per-abjad' : 'per-kelas';
    viewState.classOrder = archive.classOrder === 'asc' ? 'asc' : 'desc';
    viewState.startNumber = Math.max(1, Number(archive.startNumber || 1));
    viewState.lastSyncedArchiveKey = periodKey;
  } else if (!archive && viewState.lastSyncedArchiveKey !== periodKey) {
    viewState.lastSyncedArchiveKey = periodKey;
  }
}

function resolveDisplayRows(state) {
  const activeStudents = (state.students || []).filter(s => (s.status || 'Aktif') !== 'Nonaktif');
  const periodKey = makePeriodKey(viewState.examCode, viewState.examYear, viewState.semester);
  const archive = getArchiveByPeriod(state, periodKey);
  const settings = state.settings || {};
  const defaultKey = makePeriodKey(
    settings.activeExamCode || 'SAS',
    settings.activeExamYear || '2026',
    settings.activeExamSemester || '1'
  );
  const isUnarchivedInitialMatch =
    !archive &&
    !settings.activeExamPeriodKey &&
    (state.examArchives || []).length === 0 &&
    periodKey === defaultKey;

  const studentById = new Map(activeStudents.map(s => [s.id, s]));
  const archiveRecMap = new Map((archive?.records || []).map(r => [r.studentId, r]));

  let orderedStudents = [];
  if (viewState.hasDraft && viewState.draftPeriodKey === periodKey && viewState.orderedIds.length > 0) {
    const seen = new Set();
    viewState.orderedIds.forEach(id => {
      const st = studentById.get(id);
      if (st) {
        orderedStudents.push(st);
        seen.add(id);
      }
    });
    const remaining = sortActiveStudents(
      activeStudents.filter(s => !seen.has(s.id)),
      viewState.sortMode,
      viewState.classOrder
    );
    orderedStudents = [...orderedStudents, ...remaining];
  } else {
    orderedStudents = sortActiveStudents(activeStudents, viewState.sortMode, viewState.classOrder);
  }

  const rows = orderedStudents.map(st => {
    let displayedNumber = '';
    if (viewState.wasReset && viewState.draftPeriodKey === periodKey) {
      displayedNumber = '';
    } else if (viewState.hasDraft && viewState.draftPeriodKey === periodKey) {
      displayedNumber = viewState.draftNumberMap.get(st.id) || '';
    } else if (archive) {
      displayedNumber = archiveRecMap.get(st.id)?.noPeserta || '';
    } else if (isUnarchivedInitialMatch) {
      displayedNumber = st.noPeserta || '';
    }
    return {
      student: st,
      noPeserta: displayedNumber
    };
  });

  return {
    rows,
    periodKey,
    archive,
    activeCount: activeStudents.length,
    numberedCount: rows.filter(r => Boolean(r.noPeserta)).length
  };
}

export function renderExamNumberingTab(state) {
  syncInitialState(state);

  const editable = canEditData(state.user);
  const { rows, periodKey, archive, activeCount, numberedCount } = resolveDisplayRows(state);
  const archives = Array.isArray(state.examArchives) ? state.examArchives : [];
  const isDraftActive = viewState.hasDraft && viewState.draftPeriodKey === periodKey;
  const isResetActive = viewState.wasReset && viewState.draftPeriodKey === periodKey;

  return `
    <div class="panel">
      <div class="panel-header">
        <div>
          <div class="panel-title">Pengaturan Penomoran Ujian</div>
          <div class="panel-subtitle">
            Total peserta aktif: <strong>${activeCount} siswa</strong> &bull; Bernomor pada periode ini: <strong>${numberedCount}/${activeCount}</strong>
            ${archive
              ? ` &bull; <span class="badge badge-success">Tersimpan (${escapeHtml(periodKey)})</span>`
              : ` &bull; <span class="badge badge-neutral">Periode Baru (${escapeHtml(periodKey)})</span>`}
          </div>
        </div>
        <div class="toolbar-group">
          ${isDraftActive ? `<span class="badge badge-warning">Pratinjau Hasil — Tekan Simpan</span>` : ''}
          ${isResetActive ? `<span class="badge badge-danger">Telah Diatur Ulang — Siap disusun kembali</span>` : ''}
        </div>
      </div>

      <div class="panel-body">
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(175px, 1fr));gap:12px;margin-bottom:14px;">
          <div class="form-group">
            <label class="form-label" for="num-exam-code">Jenis Ujian</label>
            <select id="num-exam-code" class="form-control" ${!editable ? 'disabled' : ''}>
              ${EXAM_CODE_OPTIONS.map(opt => `
                <option value="${opt.code}" ${viewState.examCode === opt.code ? 'selected' : ''}>${escapeHtml(opt.label)}</option>
              `).join('')}
            </select>
          </div>

          <div class="form-group">
            <label class="form-label" for="num-exam-year">Tahun</label>
            <input type="number" id="num-exam-year" class="form-control" min="2020" max="2045" value="${escapeHtml(viewState.examYear)}" ${!editable ? 'disabled' : ''} />
          </div>

          <div class="form-group">
            <label class="form-label" for="num-semester">Semester</label>
            <select id="num-semester" class="form-control" ${!editable ? 'disabled' : ''}>
              ${SEMESTER_OPTIONS.map(opt => `
                <option value="${opt.value}" ${viewState.semester === opt.value ? 'selected' : ''}>${escapeHtml(opt.label)}</option>
              `).join('')}
            </select>
          </div>

          <div class="form-group">
            <label class="form-label" for="num-start-number">No. Urut Awal</label>
            <input type="number" id="num-start-number" class="form-control" min="1" max="9999" value="${escapeHtml(String(viewState.startNumber))}" ${!editable ? 'disabled' : ''} />
          </div>

          <div class="form-group">
            <label class="form-label" for="num-sort-mode">Cara Penomoran / Urutan</label>
            <select id="num-sort-mode" class="form-control" ${!editable ? 'disabled' : ''}>
              <option value="per-abjad" ${viewState.sortMode === 'per-abjad' ? 'selected' : ''}>Abjad A–Z Semua Siswa</option>
              <option value="per-kelas" ${viewState.sortMode === 'per-kelas' ? 'selected' : ''}>Abjad A–Z Per Kelas</option>
            </select>
          </div>

          ${viewState.sortMode === 'per-kelas' ? `
            <div class="form-group">
              <label class="form-label" for="num-class-order">Urutan Tingkat Kelas</label>
              <select id="num-class-order" class="form-control" ${!editable ? 'disabled' : ''}>
                <option value="asc" ${viewState.classOrder === 'asc' ? 'selected' : ''}>Mulai dari Kelas X ke Atas (X → XI → XII)</option>
                <option value="desc" ${viewState.classOrder === 'desc' ? 'selected' : ''}>Mulai dari Kelas XII ke Bawah (XII → XI → X)</option>
              </select>
            </div>
          ` : ''}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border-color);margin-bottom:16px;">
          <div class="toolbar-group">
            ${editable ? `
              <button type="button" class="btn btn-primary" id="num-generate-btn">Generate</button>
              <button type="button" class="btn btn-success" id="num-save-btn">Simpan</button>
              <button type="button" class="btn btn-danger" id="num-reset-btn">Reset</button>
            ` : ''}
          </div>

          ${archives.length > 0 ? `
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--text-muted);">
              <span>Periode tersimpan:</span>
              ${archives.map(a => `
                <button type="button"
                  class="btn btn-sm ${a.periodKey === periodKey ? 'btn-soft' : 'btn-secondary'} num-archive-pill"
                  data-code="${escapeHtml(a.examCode)}"
                  data-year="${escapeHtml(a.examYear)}"
                  data-semester="${escapeHtml(a.semester)}">
                  ${escapeHtml(a.periodKey)}
                </button>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th style="width:52px;">No</th>
                <th>Nama Siswa</th>
                <th>NISN</th>
                <th>Jenis Kelamin</th>
                <th>Kelas</th>
                <th>Nomor Ujian</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length === 0 ? `
                <tr>
                  <td colspan="6" style="text-align:center;padding:34px;color:var(--text-muted);">
                    Belum ada data siswa aktif di Kelola Siswa.
                  </td>
                </tr>
              ` : rows.map((row, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td><div style="font-weight:700;">${escapeHtml(row.student.nama || '-')}</div></td>
                  <td><code>${escapeHtml(row.student.nisn || '-')}</code></td>
                  <td>${row.student.jk === 'P' ? 'Perempuan' : 'Laki-laki'}</td>
                  <td><span style="font-weight:600;">${escapeHtml(row.student.kelas || '-')}</span></td>
                  <td>
                    ${row.noPeserta
                      ? `<code style="font-weight:800;font-size:13px;color:var(--theme-primary);">${escapeHtml(row.noPeserta)}</code>`
                      : `<span style="color:var(--text-muted);font-style:italic;">Belum ditetapkan</span>`}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

export function bindExamNumberingTabEvents(container, state, rerender) {
  const handlePeriodChange = () => {
    const newCode = String(container.querySelector('#num-exam-code')?.value || 'SAS').trim().toUpperCase();
    const newYear = String(container.querySelector('#num-exam-year')?.value || '').trim();
    const newSem = String(container.querySelector('#num-semester')?.value || '1').trim();
    const newKey = makePeriodKey(newCode, newYear, newSem);

    viewState.examCode = newCode;
    viewState.examYear = newYear;
    viewState.semester = newSem;
    viewState.hasDraft = false;
    viewState.draftPeriodKey = '';
    viewState.draftNumberMap = new Map();
    viewState.orderedIds = [];
    viewState.wasReset = false;

    const archive = getArchiveByPeriod(appStore.getState(), newKey);
    if (archive) {
      viewState.sortMode = archive.sortMode === 'per-abjad' ? 'per-abjad' : 'per-kelas';
      viewState.classOrder = archive.classOrder === 'asc' ? 'asc' : 'desc';
      viewState.startNumber = Math.max(1, Number(archive.startNumber || 1));
    }
    viewState.lastSyncedArchiveKey = newKey;
    rerender();
  };

  ['#num-exam-code', '#num-exam-year', '#num-semester'].forEach(sel => {
    container.querySelector(sel)?.addEventListener('change', handlePeriodChange);
  });

  container.querySelector('#num-start-number')?.addEventListener('change', e => {
    viewState.startNumber = Math.max(1, Number(e.target.value || 1));
  });

  container.querySelector('#num-sort-mode')?.addEventListener('change', e => {
    viewState.sortMode = e.target.value === 'per-abjad' ? 'per-abjad' : 'per-kelas';
    rerender();
  });

  container.querySelector('#num-class-order')?.addEventListener('change', e => {
    viewState.classOrder = e.target.value === 'asc' ? 'asc' : 'desc';
    rerender();
  });

  container.querySelectorAll('.num-archive-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.code || 'SAS';
      const year = btn.dataset.year || '2026';
      const sem = btn.dataset.semester || '1';
      viewState.examCode = code;
      viewState.examYear = year;
      viewState.semester = sem;
      viewState.hasDraft = false;
      viewState.wasReset = false;
      viewState.draftPeriodKey = '';
      viewState.draftNumberMap = new Map();
      viewState.orderedIds = [];

      const key = makePeriodKey(code, year, sem);
      const archive = getArchiveByPeriod(appStore.getState(), key);
      if (archive) {
        viewState.sortMode = archive.sortMode === 'per-abjad' ? 'per-abjad' : 'per-kelas';
        viewState.classOrder = archive.classOrder === 'asc' ? 'asc' : 'desc';
        viewState.startNumber = Math.max(1, Number(archive.startNumber || 1));
      }
      viewState.lastSyncedArchiveKey = key;
      rerender();
    });
  });

  container.querySelector('#num-generate-btn')?.addEventListener('click', () => {
    const code = String(container.querySelector('#num-exam-code')?.value || viewState.examCode).trim().toUpperCase();
    const year = String(container.querySelector('#num-exam-year')?.value || viewState.examYear).trim();
    const sem = String(container.querySelector('#num-semester')?.value || viewState.semester).trim();
    const startNo = Math.max(1, Number(container.querySelector('#num-start-number')?.value || viewState.startNumber || 1));
    const sortMode = String(container.querySelector('#num-sort-mode')?.value || viewState.sortMode);
    const classOrder = String(container.querySelector('#num-class-order')?.value || viewState.classOrder);

    if (!code || !year) {
      showToast('Jenis ujian dan tahun harus diisi.', 'warning');
      return;
    }

    viewState.examCode = code;
    viewState.examYear = year;
    viewState.semester = sem;
    viewState.startNumber = startNo;
    viewState.sortMode = sortMode === 'per-abjad' ? 'per-abjad' : 'per-kelas';
    viewState.classOrder = classOrder === 'asc' ? 'asc' : 'desc';

    const latestState = appStore.getState();
    const result = generateExamNumbers(latestState.students || [], {
      sortMode: viewState.sortMode,
      classOrder: viewState.classOrder,
      examCode: viewState.examCode,
      examYear: viewState.examYear,
      semester: viewState.semester,
      startNumber: viewState.startNumber
    });

    if (result.orderedActive.length === 0) {
      showToast('Tidak ada peserta aktif untuk dibuatkan nomor ujian.', 'warning');
      return;
    }

    const periodKey = makePeriodKey(viewState.examCode, viewState.examYear, viewState.semester);
    viewState.hasDraft = true;
    viewState.wasReset = false;
    viewState.draftPeriodKey = periodKey;
    viewState.orderedIds = result.orderedActive.map(s => s.id);
    viewState.draftNumberMap = new Map(result.entries.map(e => [e.id, e.noPeserta]));

    showToast(`${result.entries.length} nomor ujian periode ${periodKey} berhasil dibuat. Tekan Simpan untuk menyimpan.`, 'success');
    rerender();
  });

  container.querySelector('#num-save-btn')?.addEventListener('click', async () => {
    const btn = container.querySelector('#num-save-btn');
    const code = String(container.querySelector('#num-exam-code')?.value || viewState.examCode).trim().toUpperCase();
    const year = String(container.querySelector('#num-exam-year')?.value || viewState.examYear).trim();
    const sem = String(container.querySelector('#num-semester')?.value || viewState.semester).trim();
    const startNo = Math.max(1, Number(container.querySelector('#num-start-number')?.value || viewState.startNumber || 1));

    if (!code || !year || !sem) {
      showToast('Jenis ujian, tahun, dan semester wajib diisi.', 'warning');
      return;
    }

    const latestState = appStore.getState();
    const { rows, periodKey } = resolveDisplayRows(latestState);
    const hasAnyNumber = rows.some(r => Boolean(r.noPeserta));

    if (!hasAnyNumber) {
      showToast('Nomor ujian masih kosong. Silakan tekan Generate terlebih dahulu sebelum menyimpan.', 'warning');
      return;
    }

    const entries = rows.map(r => ({
      id: r.student.id,
      noPeserta: r.noPeserta
    }));

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
    }

    try {
      const prevArchive = getArchiveByPeriod(latestState, periodKey);
      await studentService.saveExamNumbering({
        examCode: code,
        examYear: year,
        semester: sem,
        sortMode: viewState.sortMode,
        classOrder: viewState.classOrder,
        startNumber: startNo,
        entries
      });

      viewState.hasDraft = false;
      viewState.wasReset = false;
      viewState.draftPeriodKey = '';
      viewState.draftNumberMap = new Map();
      viewState.orderedIds = [];
      viewState.lastSyncedArchiveKey = periodKey;

      showToast(
        prevArchive
          ? `Nomor ujian periode ${periodKey} berhasil diperbarui.`
          : `Arsip nomor ujian baru (${periodKey}) berhasil disimpan ke basis data.`,
        'success'
      );
      rerender();
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan nomor ujian.', 'error');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Simpan';
      }
    }
  });

  container.querySelector('#num-reset-btn')?.addEventListener('click', () => {
    confirmDialog({
      title: 'Atur Ulang Nomor Ujian',
      message: 'Apakah Anda yakin ingin mengatur ulang nomor ujian? Arsip tahun dan semester yang sudah tersimpan di basis data tetap aman dan hanya diperbarui jika Anda menyimpan ulang pada tahun serta semester yang sama.',
      confirmText: 'Ya',
      danger: true
    }).then(confirmed => {
      if (!confirmed) return;
      const periodKey = makePeriodKey(viewState.examCode, viewState.examYear, viewState.semester);
      viewState.hasDraft = false;
      viewState.wasReset = true;
      viewState.draftPeriodKey = periodKey;
      viewState.draftNumberMap = new Map();
      viewState.orderedIds = [];
      showToast('Nomor ujian pada tampilan telah diatur ulang. Silakan pilih urutan atau periode lain lalu tekan Generate.', 'info');
      rerender();
    });
  });
}
