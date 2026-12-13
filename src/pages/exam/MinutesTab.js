/**
 * MinutesTab.js — Tab Atur Ujian: Berita Acara Pelaksanaan Ujian
 * Format resmi Berita Acara dengan pengisian otomatis dari data sekolah, jadwal ujian,
 * jadwal pengawas, dan presensi ruang, serta opsi cetak terisi atau formulir kosong.
 */

import { escapeHtml, formatDateIndo, getDatePartsIndo } from '../../utils/dom.js';
import { getAvailableRooms } from '../../config/rooms.config.js';
import { canEditData } from '../../utils/validators.js';
import { examService } from '../../services/examService.js';
import { renderKopSurat, triggerPrintHtml } from '../../utils/printHelper.js';
import { showToast } from '../../components/Toast.js';

let baSelectedRoom = 'Ruang 1';
let baSelectedScheduleId = '';
let baFillMode = 'filled'; // 'filled' | 'blank'
let baIncludeKop = false;
let baDraftCache = { key: '', hadirCount: '', tidakHadirCount: '', absentNumbers: '', supervisorName: '', catatan: '' };

function buildMinuteContext(state, roomName, scheduleId) {
  const { students, settings, exam } = state;
  const activeStudents = (students || []).filter(s => s.status !== 'Nonaktif');
  const rooms = getAvailableRooms(activeStudents, exam.seating || []);
  const ruang = rooms.includes(roomName) ? roomName : (rooms[0] || 'Ruang 1');

  const schedules = exam.schedules || [];
  const schedule = schedules.find(j => j.id === scheduleId) || schedules[0] || null;
  const sesi = String(schedule?.sesi || '1');
  const recordKey = `${ruang}_${schedule ? schedule.id : 'umum'}_${sesi}`;
  const savedRecord = (exam.attendance || []).find(a => a.id === recordKey) || null;

  const roomStudents = activeStudents.filter(s => s.ruang === ruang);
  const totalPeserta = roomStudents.length;

  // Hitung hadir/tidak hadir awal dari _minutesMeta atau presensi jika tersedia
  const recMap = savedRecord?.records || {};
  const minutesMeta = recMap._minutesMeta && typeof recMap._minutesMeta === 'object' ? recMap._minutesMeta : {};
  const absentStudents = roomStudents.filter(s => ['A', 'I', 'S'].includes(recMap[s.id]));
  const hasSavedAttendance = roomStudents.some(s => Boolean(recMap[s.id]));

  const savedHadir = minutesMeta.hadirCount ?? savedRecord?.hadirCount;
  const defaultHadir = savedHadir !== undefined && savedHadir !== ''
    ? String(savedHadir)
    : (hasSavedAttendance ? String(Math.max(0, totalPeserta - absentStudents.length)) : (totalPeserta > 0 ? String(totalPeserta) : ''));

  const savedTidakHadir = minutesMeta.tidakHadirCount ?? savedRecord?.tidakHadirCount;
  const defaultTidakHadir = savedTidakHadir !== undefined && savedTidakHadir !== ''
    ? String(savedTidakHadir)
    : (hasSavedAttendance ? String(absentStudents.length) : (totalPeserta > 0 ? '0' : ''));

  const savedAbsentNos = minutesMeta.absentNumbers ?? savedRecord?.absentNumbers;
  const defaultAbsentNos = savedAbsentNos !== undefined
    ? String(savedAbsentNos)
    : absentStudents.map(s => s.nomorUjian || s.nama).filter(Boolean).join(', ');

  // Cocokkan pengawas dari Jadwal Pengawas
  const matchedSupSch = (exam.supervisorSchedules || []).find(s =>
    s.ruang === ruang &&
    (!schedule?.tanggal || s.tanggal === schedule.tanggal) &&
    (!schedule?.sesi || String(s.sesi || '1') === sesi)
  );
  const supObj = matchedSupSch
    ? (exam.supervisors || []).find(p => p.id === matchedSupSch.pengawas1Id)
    : null;
  const defaultSupervisor = savedRecord?.pengawasNama || supObj?.nama || '';

  return {
    rooms,
    ruang,
    schedules,
    schedule,
    sesi,
    recordKey,
    savedRecord,
    settings,
    assets: state.assets,
    roomStudents,
    totalPeserta,
    defaultHadir,
    defaultTidakHadir,
    defaultAbsentNos,
    defaultSupervisor,
    defaultCatatan: savedRecord?.beritaAcara || ''
  };
}

function getEffectiveDraft(ctx) {
  if (baDraftCache.key !== ctx.recordKey) {
    baDraftCache = {
      key: ctx.recordKey,
      hadirCount: ctx.defaultHadir,
      tidakHadirCount: ctx.defaultTidakHadir,
      absentNumbers: ctx.defaultAbsentNos,
      supervisorName: ctx.defaultSupervisor,
      catatan: ctx.defaultCatatan
    };
  }
  return baDraftCache;
}

export function renderBeritaAcaraDocHtml(ctx, draft, options = {}) {
  const { settings, assets, schedule, ruang, totalPeserta } = ctx;
  const blank = options.fillMode === 'blank';
  const includeKop = Boolean(options.includeKop);
  const dateParts = schedule?.tanggal ? getDatePartsIndo(schedule.tanggal) : null;

  const namaUjian = settings.namaUjian || 'Ujian Sekolah';
  const tahunAjaran = settings.tahunAjaran || '';
  const namaSekolah = settings.namaSekolah || '';
  const alamatFull = [settings.alamat, settings.kota].filter(Boolean).join(', ');

  const hariText = !blank && (schedule?.hari || dateParts?.dayName)
    ? `<strong>${escapeHtml(dateParts?.dayName || schedule.hari)}</strong>`
    : '.............';
  const tglText = !blank && dateParts
    ? `<strong>${escapeHtml(String(dateParts.day))}</strong>`
    : '..........';
  const blnText = !blank && dateParts
    ? `<strong>${escapeHtml(dateParts.monthName)}</strong>`
    : '.................';
  const thnText = !blank && dateParts
    ? `<strong>${escapeHtml(dateParts.yearWords)}</strong>`
    : '.....................';

  const jamMulai = !blank && schedule?.jamMulai ? escapeHtml(schedule.jamMulai) : '.............';
  const jamSelesai = !blank && schedule?.jamSelesai ? escapeHtml(schedule.jamSelesai) : '.............';

  const ruangDisplay = !blank && ruang ? escapeHtml(ruang) : '........................................................';
  const mapelDisplay = !blank && schedule?.mataPelajaran ? escapeHtml(schedule.mataPelajaran) : '........................................................';
  const totalDisplay = !blank && totalPeserta > 0 ? `${escapeHtml(String(totalPeserta))} siswa` : '....... siswa';
  const hadirDisplay = !blank && draft.hadirCount !== '' ? `${escapeHtml(String(draft.hadirCount))} siswa` : '....... siswa';
  const tidakHadirDisplay = !blank && draft.tidakHadirCount !== '' ? `${escapeHtml(String(draft.tidakHadirCount))} siswa` : '..... siswa';
  const absentNosDisplay = !blank && String(draft.absentNumbers || '').trim()
    ? escapeHtml(draft.absentNumbers.trim())
    : '..............................';

  const noteLines = (!blank && String(draft.catatan || '').trim())
    ? String(draft.catatan).trim().split(/\r?\n/).slice(0, 4)
    : [];

  const pengawasDisplay = !blank && String(draft.supervisorName || '').trim()
    ? escapeHtml(draft.supervisorName.trim())
    : '.............................................';

  return `
    <div class="print-doc print-ba-doc">
      ${includeKop ? renderKopSurat(settings, assets) : ''}
      <div class="print-ba-header">
        <div>BERITA ACARA</div>
        <div>PELAKSANAAN ${escapeHtml(namaUjian.toUpperCase())}</div>
        ${tahunAjaran ? `<div>TAHUN AJARAN ${escapeHtml(tahunAjaran.toUpperCase())}</div>` : ''}
        ${namaSekolah ? `<div>${escapeHtml(namaSekolah.toUpperCase())}</div>` : ''}
      </div>

      <p style="margin:0 0 12px;text-align:justify;">
        Pada hari ini, ${hariText} tanggal ${tglText} bulan ${blnText} tahun ${thnText}
      </p>

      <div style="display:flex;gap:8px;align-items:flex-start;margin-bottom:10px;">
        <div style="width:18px;flex-shrink:0;">a.</div>
        <div style="flex:1;min-width:0;">
          <div style="margin-bottom:8px;">
            Telah diselenggarakan ${escapeHtml(namaUjian)} tahun ajaran ${escapeHtml(tahunAjaran || '......../........')} dari pukul ${jamMulai} s.d. ${jamSelesai} WIB
          </div>
          <table class="print-ba-table">
            <tbody>
              <tr>
                <td style="width:205px;">Di Sekolah</td>
                <td style="width:14px;">:</td>
                <td>${escapeHtml(namaSekolah || '........................................................')}</td>
              </tr>
              <tr>
                <td>Alamat</td>
                <td>:</td>
                <td>${escapeHtml(alamatFull || '........................................................')}</td>
              </tr>
              <tr>
                <td>Ruang</td>
                <td>:</td>
                <td>${ruangDisplay}</td>
              </tr>
              <tr>
                <td>Mata Pelajaran</td>
                <td>:</td>
                <td>${mapelDisplay}</td>
              </tr>
              <tr>
                <td>Jumlah Peserta</td>
                <td>:</td>
                <td>${totalDisplay}</td>
              </tr>
              <tr>
                <td>Jumlah Peserta Hadir</td>
                <td>:</td>
                <td>${hadirDisplay}</td>
              </tr>
              <tr>
                <td>Jumlah Peserta Tidak Hadir</td>
                <td>:</td>
                <td>${tidakHadirDisplay}, yakni dengan nomor ujian ${absentNosDisplay}</td>
              </tr>
            </tbody>
          </table>
          <div style="margin-top:4px;">
            <span class="print-ba-line-dots"></span>
            <span class="print-ba-line-dots"></span>
            <span class="print-ba-line-dots"></span>
          </div>
        </div>
      </div>

      <div style="display:flex;gap:8px;align-items:flex-start;margin:14px 0 12px;">
        <div style="width:18px;flex-shrink:0;">b.</div>
        <div style="flex:1;min-width:0;">
          <div style="margin-bottom:6px;">Catatan selama pelaksanaan ujian berlangsung :</div>
          ${[0, 1, 2, 3].map(idx => `
            <span class="print-ba-line-dots" style="padding:2px 2px 3px;">${noteLines[idx] ? escapeHtml(noteLines[idx]) : '&nbsp;'}</span>
          `).join('')}
        </div>
      </div>

      <p style="margin:14px 0 0;">Demikianlah berita acara ini dibuat dengan sebenarnya.</p>

      <div class="print-ba-sign">
        <div class="print-ba-sign-box">
          <div>Pengawas Ujian</div>
          <div style="height:56px;"></div>
          <div style="font-weight:700;">${pengawasDisplay}</div>
        </div>
      </div>
    </div>
  `;
}

export function renderMinutesTab(state) {
  const editable = canEditData(state.user);
  const ctx = buildMinuteContext(state, baSelectedRoom, baSelectedScheduleId);
  baSelectedRoom = ctx.ruang;
  baSelectedScheduleId = ctx.schedule ? ctx.schedule.id : '';
  const draft = getEffectiveDraft(ctx);
  const roAttr = editable ? '' : 'disabled';

  const previewHtml = renderBeritaAcaraDocHtml(ctx, draft, {
    fillMode: baFillMode,
    includeKop: baIncludeKop
  });

  return `
    <div style="display:flex;flex-direction:column;gap:16px;">
      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Berita Acara Pelaksanaan Ujian</div>
            <div class="panel-subtitle">Sesuaikan rincian ruang, mata pelajaran, jumlah kehadiran, dan catatan ujian sebelum mencetak dokumen berita acara resmi.</div>
          </div>
          <div class="toolbar-group">
            ${editable ? `<button type="button" class="btn btn-primary btn-sm" id="ba-save-btn">Simpan Berita Acara</button>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" id="ba-print-room-btn">Cetak Ruang Ini</button>
            <button type="button" class="btn btn-soft btn-sm" id="ba-print-all-btn">Cetak Semua Ruang</button>
          </div>
        </div>

        <div class="panel-body">
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">Ruang Ujian</label>
              <select class="form-control" id="ba-room-select">
                ${ctx.rooms.map(r => `<option value="${escapeHtml(r)}" ${r === ctx.ruang ? 'selected' : ''}>${escapeHtml(r)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Jadwal / Mata Pelajaran</label>
              <select class="form-control" id="ba-schedule-select">
                ${ctx.schedules.length === 0
                  ? `<option value="">(Belum ada jadwal ujian)</option>`
                  : ctx.schedules.map(j => `
                    <option value="${j.id}" ${ctx.schedule && j.id === ctx.schedule.id ? 'selected' : ''}>
                      ${escapeHtml(j.mataPelajaran)} (${escapeHtml(j.hari || '')} ${escapeHtml(formatDateIndo(j.tanggal))} • Sesi ${escapeHtml(j.sesi || '1')})
                    </option>
                  `).join('')}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Mode Tampilan &amp; Cetak</label>
              <select class="form-control" id="ba-fill-mode">
                <option value="filled" ${baFillMode === 'filled' ? 'selected' : ''}>Terisi Otomatis (Data Sistem &amp; Presensi)</option>
                <option value="blank" ${baFillMode === 'blank' ? 'selected' : ''}>Formulir Kosong (Garis Titik-Titik Tulis Tangan)</option>
              </select>
            </div>
            <div class="form-group" style="justify-content:flex-end;">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;padding:8px 0;">
                <input type="checkbox" id="ba-include-kop" ${baIncludeKop ? 'checked' : ''} />
                <span style="font-size:13px;font-weight:600;">Sertakan Kop Surat Sekolah di bagian atas</span>
              </label>
            </div>

            <div class="form-group">
              <label class="form-label">Jumlah Peserta Hadir</label>
              <input type="number" min="0" class="form-control" id="ba-hadir-input" value="${escapeHtml(draft.hadirCount)}" placeholder="${ctx.totalPeserta}" ${roAttr} />
            </div>
            <div class="form-group">
              <label class="form-label">Jumlah Peserta Tidak Hadir</label>
              <input type="number" min="0" class="form-control" id="ba-tidak-hadir-input" value="${escapeHtml(draft.tidakHadirCount)}" placeholder="0" ${roAttr} />
            </div>

            <div class="form-group">
              <label class="form-label">Nomor Ujian Peserta Tidak Hadir</label>
              <input type="text" class="form-control" id="ba-absent-nos-input" value="${escapeHtml(draft.absentNumbers)}" placeholder="Contoh: SAS-2026-1-004, SAS-2026-1-019" ${roAttr} />
            </div>
            <div class="form-group">
              <label class="form-label">Nama Pengawas Ujian</label>
              <input type="text" class="form-control" id="ba-supervisor-input" value="${escapeHtml(draft.supervisorName)}" placeholder="Otomatis dari Jadwal Pengawas" ${roAttr} />
            </div>

            <div class="form-group form-full">
              <label class="form-label">Catatan Selama Pelaksanaan Ujian Berlangsung</label>
              <textarea class="form-control" id="ba-catatan-input" rows="3" placeholder="Contoh: Ujian berjalan tertib, aman, dan lancar." ${roAttr}>${escapeHtml(draft.catatan)}</textarea>
            </div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Pratinjau Dokumen Berita Acara</div>
            <div class="panel-subtitle">Tampilan presisi sesuai format kertas A4 siap cetak / ekspor PDF.</div>
          </div>
        </div>
        <div class="panel-body" style="background:#f8fafc;display:flex;justify-content:center;">
          <div id="ba-live-preview" style="background:#ffffff;border:1px solid var(--border-color);border-radius:var(--radius-sm);box-shadow:var(--shadow-sm);padding:28px 34px;max-width:780px;width:100%;">
            <style>
              #ba-live-preview .print-ba-doc { font-family: 'Times New Roman', Times, serif; font-size: 14px; line-height: 1.55; color: #0f172a; }
              #ba-live-preview .print-ba-header { text-align: center; font-weight: 700; text-transform: uppercase; line-height: 1.4; margin-bottom: 16px; }
              #ba-live-preview .print-ba-table { width: 100%; border-collapse: collapse; margin: 6px 0 8px; }
              #ba-live-preview .print-ba-table td { padding: 2px 4px; vertical-align: top; }
              #ba-live-preview .print-ba-line-dots { display: block; width: 100%; border-bottom: 1px dotted #334155; min-height: 22px; margin-top: 3px; }
              #ba-live-preview .print-ba-sign { margin-top: 24px; display: flex; justify-content: flex-end; }
              #ba-live-preview .print-ba-sign-box { width: 240px; text-align: left; }
              #ba-live-preview .print-kop { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 10px; border-bottom: 2.5px solid #0f172a; margin-bottom: 14px; }
              #ba-live-preview .print-kop-logo { width: 56px; height: 56px; object-fit: contain; flex-shrink: 0; }
              #ba-live-preview .print-kop-center { flex: 1; text-align: center; }
            </style>
            ${previewHtml}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function bindMinutesTabEvents(container, state, rerender) {
  const ctx = buildMinuteContext(state, baSelectedRoom, baSelectedScheduleId);
  const draft = getEffectiveDraft(ctx);

  const syncPreview = () => {
    const previewEl = container.querySelector('#ba-live-preview');
    if (!previewEl) return;
    const styleTag = previewEl.querySelector('style')?.outerHTML || '';
    previewEl.innerHTML = styleTag + renderBeritaAcaraDocHtml(ctx, draft, {
      fillMode: baFillMode,
      includeKop: baIncludeKop
    });
  };

  container.querySelector('#ba-room-select')?.addEventListener('change', (e) => {
    baSelectedRoom = e.target.value;
    baDraftCache.key = '';
    rerender();
  });

  container.querySelector('#ba-schedule-select')?.addEventListener('change', (e) => {
    baSelectedScheduleId = e.target.value;
    baDraftCache.key = '';
    rerender();
  });

  container.querySelector('#ba-fill-mode')?.addEventListener('change', (e) => {
    baFillMode = e.target.value === 'blank' ? 'blank' : 'filled';
    syncPreview();
  });

  container.querySelector('#ba-include-kop')?.addEventListener('change', (e) => {
    baIncludeKop = e.target.checked;
    syncPreview();
  });

  const bindInput = (selector, field) => {
    container.querySelector(selector)?.addEventListener('input', (e) => {
      draft[field] = e.target.value;
      syncPreview();
    });
  };
  bindInput('#ba-hadir-input', 'hadirCount');
  bindInput('#ba-tidak-hadir-input', 'tidakHadirCount');
  bindInput('#ba-absent-nos-input', 'absentNumbers');
  bindInput('#ba-supervisor-input', 'supervisorName');
  bindInput('#ba-catatan-input', 'catatan');

  container.querySelector('#ba-save-btn')?.addEventListener('click', async () => {
    if (!canEditData(state.user)) return;
    try {
      const existingRecords = ctx.savedRecord?.records || {};
      await examService.saveAttendance({
        id: ctx.recordKey,
        tanggal: ctx.schedule?.tanggal || '',
        sesi: ctx.sesi,
        ruang: ctx.ruang,
        jadwalId: ctx.schedule?.id || '',
        mataPelajaran: ctx.schedule?.mataPelajaran || '',
        records: {
          ...existingRecords,
          _minutesMeta: {
            hadirCount: draft.hadirCount,
            tidakHadirCount: draft.tidakHadirCount,
            absentNumbers: draft.absentNumbers
          }
        },
        beritaAcara: draft.catatan,
        pengawasNama: draft.supervisorName
      });
      showToast(`Berita acara ${ctx.ruang} berhasil disimpan.`, 'success');
      rerender();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#ba-print-room-btn')?.addEventListener('click', () => {
    const html = `<section class="print-sheet">${renderBeritaAcaraDocHtml(ctx, draft, {
      fillMode: baFillMode,
      includeKop: baIncludeKop
    })}</section>`;
    triggerPrintHtml(html);
  });

  container.querySelector('#ba-print-all-btn')?.addEventListener('click', () => {
    const sheets = ctx.rooms.map(r => {
      const roomCtx = buildMinuteContext(state, r, baSelectedScheduleId);
      const roomDraft = {
        hadirCount: roomCtx.defaultHadir,
        tidakHadirCount: roomCtx.defaultTidakHadir,
        absentNumbers: roomCtx.defaultAbsentNos,
        supervisorName: roomCtx.defaultSupervisor,
        catatan: roomCtx.defaultCatatan
      };
      return `<section class="print-sheet">${renderBeritaAcaraDocHtml(roomCtx, roomDraft, {
        fillMode: baFillMode,
        includeKop: baIncludeKop
      })}</section>`;
    }).join('');
    triggerPrintHtml(sheets);
  });
}
