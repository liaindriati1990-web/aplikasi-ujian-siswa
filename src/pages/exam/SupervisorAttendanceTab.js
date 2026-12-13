/**
 * SupervisorAttendanceTab.js — Tab Atur Ujian: Daftar Hadir Pengawas
 * Mengambil data langsung dari Jadwal Pengawas untuk menampilkan guru yang mengawas
 * pada hari terpilih di Sesi 1, Sesi 2, dan Sesi 3 lengkap dengan format tanda tangan resmi.
 */

import { escapeHtml, getDatePartsIndo, resolveSignerTitle } from '../../utils/dom.js';
import { renderKopSurat, triggerPrintHtml } from '../../utils/printHelper.js';

let saSelectedDate = '';
let saSelectedSession = 'all'; // 'all' | '1' | '2' | '3'

function getSupervisorDates(exam) {
  const set = new Set();
  (exam.supervisorSchedules || []).forEach(s => {
    if (s && s.tanggal) set.add(String(s.tanggal).trim());
  });
  return [...set].sort((a, b) => a.localeCompare(b));
}

function buildRowsForSession(exam, tanggal, sesi) {
  const supMap = new Map((exam.supervisors || []).map(p => [p.id, p]));
  const matches = (exam.supervisorSchedules || [])
    .filter(s => String(s.tanggal || '').trim() === tanggal && String(s.sesi || '1') === String(sesi))
    .slice()
    .sort((a, b) => String(a.ruang || '').localeCompare(String(b.ruang || ''), 'id', { numeric: true, sensitivity: 'base' }));

  const rows = matches.map((s, idx) => {
    const sup = supMap.get(s.pengawas1Id);
    return {
      no: idx + 1,
      pengawasNama: sup?.nama || '-',
      nip: sup?.nip || '',
      ruang: s.ruang || '-',
      mataPelajaran: s.mataPelajaran || '-',
      jamMulai: s.jamMulai || '',
      jamSelesai: s.jamSelesai || ''
    };
  });

  let jamLabel = '';
  const withTime = rows.find(r => r.jamMulai && r.jamSelesai);
  if (withTime) {
    jamLabel = `${withTime.jamMulai}–${withTime.jamSelesai} WIB`;
  }

  return { sesi: String(sesi), rows, jamLabel };
}

function formatLongDateIndo(tanggal) {
  const parts = getDatePartsIndo(tanggal);
  if (!parts) return escapeHtml(tanggal || '-');
  return `${escapeHtml(parts.dayName)}, ${escapeHtml(parts.dayPadded)} ${escapeHtml(parts.monthName)} ${escapeHtml(String(parts.year))}`;
}

export function renderSupervisorAttendanceSheetHtml(state, tanggal, sessionFilter = 'all') {
  const { settings, assets, exam } = state;
  const sessionsToShow = sessionFilter === 'all' ? ['1', '2', '3'] : [String(sessionFilter)];
  const activeGroups = sessionsToShow
    .map(sesi => buildRowsForSession(exam, tanggal, sesi))
    .filter(g => g.rows.length > 0);

  if (activeGroups.length === 0) {
    return '';
  }

  const signerTitle = resolveSignerTitle(settings);
  const dateDisplay = formatLongDateIndo(tanggal);

  const sessionTables = activeGroups.map(group => `
    <div style="margin-bottom:18px;page-break-inside:avoid;">
      <table style="border-collapse:collapse;margin-bottom:8px;font-size:10.5pt;">
        <tbody>
          <tr>
            <td style="width:120px;padding:1px 0;">Hari/Tanggal</td>
            <td style="width:14px;">:</td>
            <td><strong>${dateDisplay}</strong></td>
          </tr>
          <tr>
            <td style="padding:1px 0;">Jam / Sesi</td>
            <td>:</td>
            <td>${group.jamLabel ? escapeHtml(group.jamLabel) : '-'} &nbsp;(<strong>Sesi ${escapeHtml(group.sesi)}</strong>)</td>
          </tr>
        </tbody>
      </table>

      <table class="print-sup-att-table">
        <thead>
          <tr>
            <th style="width:44px;">NO</th>
            <th>NAMA PENGAWAS</th>
            <th style="width:130px;">RUANG UJIAN</th>
            <th style="width:170px;">TANDA TANGAN</th>
          </tr>
        </thead>
        <tbody>
          ${group.rows.map((r, idx) => {
            const num = idx + 1;
            const isOdd = num % 2 === 1;
            return `
              <tr>
                <td style="text-align:center;">${num}.</td>
                <td>
                  <strong>${escapeHtml(r.pengawasNama)}</strong>
                  ${r.mataPelajaran && r.mataPelajaran !== '-' ? `<div style="font-size:8.5pt;color:#475569;">Mapel: ${escapeHtml(r.mataPelajaran)}</div>` : ''}
                </td>
                <td style="text-align:center;">${escapeHtml(r.ruang)}</td>
                <td class="${isOdd ? 'print-sup-att-sig-left' : 'print-sup-att-sig-center'}" style="height:34px;">
                  ${num}.
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `).join('');

  return `
    <section class="print-sheet">
      <div class="print-doc">
        ${renderKopSurat(settings, assets)}
        <div class="print-doc-title" style="margin-bottom:14px;">
          <h2 style="font-size:12.5pt;">DAFTAR HADIR PENGAWAS</h2>
          <p style="font-weight:700;font-size:11pt;margin:2px 0;">${escapeHtml((settings.namaUjian || 'UJIAN SEKOLAH').toUpperCase())}</p>
          ${settings.tahunAjaran ? `<p style="font-weight:700;font-size:10.5pt;margin:0;">TAHUN PELAJARAN ${escapeHtml(settings.tahunAjaran.toUpperCase())}</p>` : ''}
        </div>

        ${sessionTables}

        <div class="print-signature-row" style="justify-content:flex-end;margin-top:20px;">
          <div class="print-signature-box" style="width:240px;">
            <div>${escapeHtml(settings.kota || 'Sekolah')}, ${dateDisplay}</div>
            <div>${escapeHtml(signerTitle)},</div>
            <div style="height:54px;"></div>
            <div style="font-weight:700;text-decoration:underline;">${escapeHtml(settings.kepalaSekolah || '____________________')}</div>
            ${settings.nipKepala ? `<div style="font-size:9pt;">NIP. ${escapeHtml(settings.nipKepala)}</div>` : ''}
          </div>
        </div>
      </div>
    </section>
  `;
}

export function renderSupervisorAttendanceTab(state) {
  const dates = getSupervisorDates(state.exam);
  if (!saSelectedDate || !dates.includes(saSelectedDate)) {
    saSelectedDate = dates[0] || '';
  }

  const sesi1 = saSelectedDate ? buildRowsForSession(state.exam, saSelectedDate, '1') : { sesi: '1', rows: [], jamLabel: '' };
  const sesi2 = saSelectedDate ? buildRowsForSession(state.exam, saSelectedDate, '2') : { sesi: '2', rows: [], jamLabel: '' };
  const sesi3 = saSelectedDate ? buildRowsForSession(state.exam, saSelectedDate, '3') : { sesi: '3', rows: [], jamLabel: '' };

  const allGroups = [sesi1, sesi2, sesi3];
  const visibleGroups = saSelectedSession === 'all'
    ? allGroups
    : allGroups.filter(g => g.sesi === saSelectedSession);

  return `
    <div style="display:flex;flex-direction:column;gap:16px;">
      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Daftar Hadir Pengawas Ujian</div>
            <div class="panel-subtitle">Menampilkan daftar guru pengawas per hari untuk Sesi 1, Sesi 2, dan Sesi 3 secara otomatis sesuai input pada tab Jadwal Pengawas.</div>
          </div>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-sm" id="sa-print-day-btn" ${dates.length === 0 ? 'disabled' : ''}>Cetak Hari Terpilih</button>
            <button type="button" class="btn btn-soft btn-sm" id="sa-print-all-btn" ${dates.length === 0 ? 'disabled' : ''}>Cetak Semua Hari</button>
          </div>
        </div>

        <div class="panel-body">
          ${dates.length === 0 ? `
            <div style="text-align:center;padding:30px;color:var(--text-muted);">
              Belum ada data penugasan pada tab <strong>Jadwal Pengawas</strong>. Silakan susun jadwal pengawas terlebih dahulu agar daftar hadir dapat ditampilkan per sesi.
            </div>
          ` : `
            <div class="form-grid" style="margin-bottom:16px;">
              <div class="form-group">
                <label class="form-label">Pilih Hari / Tanggal Pelaksanaan</label>
                <select class="form-control" id="sa-date-select">
                  ${dates.map(tgl => `<option value="${escapeHtml(tgl)}" ${tgl === saSelectedDate ? 'selected' : ''}>${formatLongDateIndo(tgl)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Filter Sesi Tampil</label>
                <select class="form-control" id="sa-session-select">
                  <option value="all" ${saSelectedSession === 'all' ? 'selected' : ''}>Semua Sesi (Sesi 1, Sesi 2, Sesi 3)</option>
                  <option value="1" ${saSelectedSession === '1' ? 'selected' : ''}>Sesi 1 (${sesi1.rows.length} Pengawas)</option>
                  <option value="2" ${saSelectedSession === '2' ? 'selected' : ''}>Sesi 2 (${sesi2.rows.length} Pengawas)</option>
                  <option value="3" ${saSelectedSession === '3' ? 'selected' : ''}>Sesi 3 (${sesi3.rows.length} Pengawas)</option>
                </select>
              </div>
            </div>

            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
              <span class="badge ${sesi1.rows.length ? 'badge-primary' : 'badge-neutral'}">Sesi 1: ${sesi1.rows.length} Pengawas${sesi1.jamLabel ? ` (${escapeHtml(sesi1.jamLabel)})` : ''}</span>
              <span class="badge ${sesi2.rows.length ? 'badge-primary' : 'badge-neutral'}">Sesi 2: ${sesi2.rows.length} Pengawas${sesi2.jamLabel ? ` (${escapeHtml(sesi2.jamLabel)})` : ''}</span>
              <span class="badge ${sesi3.rows.length ? 'badge-primary' : 'badge-neutral'}">Sesi 3: ${sesi3.rows.length} Pengawas${sesi3.jamLabel ? ` (${escapeHtml(sesi3.jamLabel)})` : ''}</span>
            </div>

            <div style="display:flex;flex-direction:column;gap:16px;">
              ${visibleGroups.map(group => `
                <div style="border:1px solid var(--border-color);border-radius:var(--radius-sm);overflow:hidden;">
                  <div style="background:var(--bg-muted);padding:10px 14px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border-color);">
                    <div>
                      <strong style="font-size:14px;">Sesi ${escapeHtml(group.sesi)}</strong>
                      <span style="font-size:12px;color:var(--text-muted);margin-left:8px;">${group.jamLabel ? `Pukul ${escapeHtml(group.jamLabel)}` : 'Jam belum diatur'}</span>
                    </div>
                    <span class="badge badge-neutral">${group.rows.length} Pengawas</span>
                  </div>
                  <div class="table-wrap" style="border:none;border-radius:0;">
                    <table class="table">
                      <thead>
                        <tr>
                          <th style="width:54px;text-align:center;">NO</th>
                          <th>NAMA PENGAWAS</th>
                          <th style="width:140px;text-align:center;">RUANG UJIAN</th>
                          <th>MATA PELAJARAN</th>
                          <th style="width:170px;text-align:center;">TANDA TANGAN</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${group.rows.length === 0 ? `
                          <tr><td colspan="5" style="text-align:center;padding:18px;color:var(--text-muted);">Tidak ada guru yang dijadwalkan mengawas pada Sesi ${escapeHtml(group.sesi)} tanggal ini.</td></tr>
                        ` : group.rows.map((r, idx) => {
                          const num = idx + 1;
                          const isOdd = num % 2 === 1;
                          return `
                            <tr>
                              <td style="text-align:center;">${num}.</td>
                              <td><strong>${escapeHtml(r.pengawasNama)}</strong>${r.nip ? `<div style="font-size:12px;color:var(--text-muted);">NIP. ${escapeHtml(r.nip)}</div>` : ''}</td>
                              <td style="text-align:center;"><span class="badge badge-primary">${escapeHtml(r.ruang)}</span></td>
                              <td>${escapeHtml(r.mataPelajaran)}</td>
                              <td style="text-align:${isOdd ? 'left' : 'center'};padding-left:${isOdd ? '16px' : '8px'};color:var(--text-muted);">${num}. ............</td>
                            </tr>
                          `;
                        }).join('')}
                      </tbody>
                    </table>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}

export function bindSupervisorAttendanceTabEvents(container, state, rerender) {
  container.querySelector('#sa-date-select')?.addEventListener('change', (e) => {
    saSelectedDate = e.target.value;
    rerender();
  });

  container.querySelector('#sa-session-select')?.addEventListener('change', (e) => {
    saSelectedSession = e.target.value;
    rerender();
  });

  container.querySelector('#sa-print-day-btn')?.addEventListener('click', () => {
    if (!saSelectedDate) return;
    const html = renderSupervisorAttendanceSheetHtml(state, saSelectedDate, saSelectedSession);
    if (!html) {
      showToast('Tidak ada data jadwal pengawas pada sesi dan tanggal terpilih.', 'warning');
      return;
    }
    triggerPrintHtml(html);
  });

  container.querySelector('#sa-print-all-btn')?.addEventListener('click', () => {
    const dates = getSupervisorDates(state.exam);
    const html = dates.map(d => renderSupervisorAttendanceSheetHtml(state, d, saSelectedSession)).filter(Boolean).join('');
    if (!html) {
      showToast('Belum ada jadwal pengawas yang dapat dicetak.', 'warning');
      return;
    }
    triggerPrintHtml(html);
  });
}
