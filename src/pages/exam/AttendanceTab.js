/**
 * AttendanceTab.js — Tab 5 Atur Ujian: Daftar Hadir Siswa per Ruang & Cetak Berita Acara
 * - Daftar peserta ditarik 100% dari SSOT Students (siswa aktif sesuai ruang & urutan kursi)
 * - Nama Pengawas Ruang otomatis terisi dari Jadwal Pengawas (tetap dapat disesuaikan manual)
 * - Menghapus tombol Import Excel yang membingungkan
 */

import { escapeHtml, formatDateIndo } from '../../utils/dom.js';
import { canEditData } from '../../utils/validators.js';
import { getAvailableRooms } from '../../config/rooms.config.js';
import { examService } from '../../services/examService.js';
import { renderKopSurat, triggerPrintHtml } from '../../utils/printHelper.js';
import { showToast } from '../../components/Toast.js';

let attendanceFilter = {
  ruang: '',
  jadwalId: '',
  sesi: '1',
  tanggal: ''
};

function resolveAssignedSupervisor(exam, ruang, tanggal, sesi, mataPelajaran) {
  const supSchedules = exam.supervisorSchedules || [];
  const supervisors = exam.supervisors || [];
  const supMap = new Map(supervisors.map(p => [p.id, p]));

  const match = supSchedules.find(j => {
    if (String(j.ruang || '').trim() !== ruang) return false;
    if (tanggal && j.tanggal && j.tanggal !== tanggal) return false;
    if (sesi && String(j.sesi || '1') !== String(sesi)) return false;
    return true;
  }) || supSchedules.find(j =>
    String(j.ruang || '').trim() === ruang &&
    mataPelajaran &&
    String(j.mataPelajaran || '').toLowerCase() === String(mataPelajaran).toLowerCase()
  );

  if (!match || !match.pengawas1Id) return null;
  return supMap.get(match.pengawas1Id) || null;
}

export function renderAttendanceTab(state) {
  const editable = canEditData(state.user);
  const { exam } = state;
  const activeStudents = (state.students || []).filter(s => (s.status || 'Aktif') !== 'Nonaktif');
  const rooms = getAvailableRooms(activeStudents, exam.seating || []);

  if (!attendanceFilter.ruang || !rooms.includes(attendanceFilter.ruang)) {
    const populated = rooms.find(r => activeStudents.some(s => s.ruang === r));
    attendanceFilter.ruang = populated || rooms[0] || 'Ruang 1';
  }

  const schedules = exam.schedules || [];
  if (!attendanceFilter.jadwalId && schedules.length > 0) {
    attendanceFilter.jadwalId = schedules[0].id;
    attendanceFilter.tanggal = schedules[0].tanggal || '';
    attendanceFilter.sesi = schedules[0].sesi || '1';
  }

  const selectedSchedule = schedules.find(j => j.id === attendanceFilter.jadwalId);
  const effectiveTanggal = selectedSchedule?.tanggal || attendanceFilter.tanggal || '';
  const effectiveSesi = selectedSchedule?.sesi || attendanceFilter.sesi || '1';
  const effectiveMapel = selectedSchedule?.mataPelajaran || '';

  const roomStudents = activeStudents
    .filter(s => s.ruang === attendanceFilter.ruang)
    .sort((a, b) => (Number(a.noKursi) || 9999) - (Number(b.noKursi) || 9999));

  const recordKey = `${attendanceFilter.ruang}_${attendanceFilter.jadwalId || 'umum'}_${effectiveSesi}`;
  const savedDoc = (exam.attendance || []).find(a => a.id === recordKey) || null;
  const autoSup = resolveAssignedSupervisor(exam, attendanceFilter.ruang, effectiveTanggal, effectiveSesi, effectiveMapel);
  const supervisorDisplayName = savedDoc?.pengawasNama || autoSup?.nama || '';

  return `
    <div class="panel">
      <div class="panel-header">
        <div>
          <div class="panel-title">Daftar Hadir dan Berita Acara Ruang Ujian</div>
          <div class="panel-subtitle">Daftar peserta diambil dari data ruang ujian, sedangkan nama pengawas diambil dari Jadwal Pengawas.</div>
        </div>
        <div class="toolbar-group">
          <button type="button" class="btn btn-primary btn-sm" id="att-print-btn">Cetak Daftar Hadir</button>
          ${editable ? `<button type="button" class="btn btn-soft btn-sm" id="att-save-btn">Simpan Catatan Ruang</button>` : ''}
        </div>
      </div>

      <div class="panel-body">
        <div class="form-grid-3" style="margin-bottom:18px;">
          <div class="form-group">
            <label class="form-label">Ruang Ujian</label>
            <select id="att-room" class="form-control">
              ${rooms.map(r => {
                const cnt = activeStudents.filter(s => s.ruang === r).length;
                return `<option value="${escapeHtml(r)}" ${attendanceFilter.ruang === r ? 'selected' : ''}>${escapeHtml(r)} (${cnt} peserta)</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Jadwal Mata Pelajaran</label>
            <select id="att-schedule" class="form-control">
              <option value="umum" ${attendanceFilter.jadwalId === 'umum' ? 'selected' : ''}>-- Umum / Tanpa Jadwal Spesifik --</option>
              ${schedules.map(j => `<option value="${escapeHtml(j.id)}" ${attendanceFilter.jadwalId === j.id ? 'selected' : ''}>${escapeHtml(j.hari)} • ${escapeHtml(j.mataPelajaran)} (Sesi ${escapeHtml(j.sesi || '1')})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">
              Nama Pengawas Ruang
              ${autoSup && !savedDoc?.pengawasNama ? `<span class="badge badge-success" style="margin-left:6px;font-size:10px;padding:1px 6px;">Otomatis dari Jadwal</span>` : ''}
            </label>
            <input id="att-supervisor-name" class="form-control" value="${escapeHtml(supervisorDisplayName)}" placeholder="Otomatis dari Jadwal Pengawas / ketik manual" ${editable ? '' : 'readonly'} />
          </div>
        </div>

        <div class="table-wrap" style="margin-bottom:16px;">
          <table class="table">
            <thead>
              <tr>
                <th style="width:45px;">No</th>
                <th>No. Peserta</th>
                <th>Nama Peserta</th>
                <th>Kelas</th>
                <th>No. Kursi</th>
              </tr>
            </thead>
            <tbody>
              ${roomStudents.length === 0 ? `
                <tr><td colspan="5" style="text-align:center;padding:24px;color:var(--text-muted);">Belum ada peserta aktif di ${escapeHtml(attendanceFilter.ruang)}. Atur pembagian ruang di menu <strong>Kartu &amp; Nomor → Pembagian Ruang</strong>.</td></tr>
              ` : roomStudents.map((s, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td><span class="badge badge-theme">${escapeHtml(s.noPeserta || '-')}</span></td>
                  <td><strong>${escapeHtml(s.nama)}</strong></td>
                  <td>${escapeHtml(s.kelas || '-')}</td>
                  <td>Meja #${escapeHtml(s.noKursi || idx + 1)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div class="form-group">
          <label class="form-label">Catatan / Berita Acara Singkat Ruang (Opsional)</label>
          <textarea id="att-notes" rows="2" class="form-control" placeholder="Kosongkan untuk diisi manual di ruang, atau ketik catatan berita acara..." ${editable ? '' : 'readonly'}>${escapeHtml(savedDoc?.beritaAcara || '')}</textarea>
        </div>
      </div>
    </div>
  `;
}

export function bindAttendanceTabEvents(container, state, rerenderTab) {
  const editable = canEditData(state.user);
  const { exam, settings, assets } = state;
  const activeStudents = (state.students || []).filter(s => (s.status || 'Aktif') !== 'Nonaktif');

  container.querySelector('#att-room').addEventListener('change', (e) => {
    attendanceFilter.ruang = e.target.value;
    rerenderTab();
  });

  container.querySelector('#att-schedule').addEventListener('change', (e) => {
    attendanceFilter.jadwalId = e.target.value;
    const found = (exam.schedules || []).find(j => j.id === e.target.value);
    if (found) {
      attendanceFilter.tanggal = found.tanggal || '';
      attendanceFilter.sesi = found.sesi || '1';
    }
    rerenderTab();
  });

  const collectPayload = () => {
    const jadwal = (exam.schedules || []).find(j => j.id === attendanceFilter.jadwalId);
    const sesi = jadwal?.sesi || attendanceFilter.sesi || '1';
    const id = `${attendanceFilter.ruang}_${attendanceFilter.jadwalId || 'umum'}_${sesi}`;
    const existing = (exam.attendance || []).find(a => a.id === id);
    return {
      id,
      tanggal: jadwal?.tanggal || attendanceFilter.tanggal || '',
      sesi,
      ruang: attendanceFilter.ruang,
      jadwalId: attendanceFilter.jadwalId || 'umum',
      mataPelajaran: jadwal?.mataPelajaran || 'Ujian Sekolah',
      records: existing?.records || {},
      beritaAcara: container.querySelector('#att-notes').value.trim(),
      pengawasNama: container.querySelector('#att-supervisor-name').value.trim()
    };
  };

  if (editable) {
    const saveBtn = container.querySelector('#att-save-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        try {
          await examService.saveAttendance(collectPayload());
          showToast('Catatan ruang & nama pengawas berhasil disimpan.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  }

  container.querySelector('#att-print-btn').addEventListener('click', async () => {
    const payload = collectPayload();
    const autoSup = resolveAssignedSupervisor(exam, payload.ruang, payload.tanggal, payload.sesi, payload.mataPelajaran);
    const roomStudents = activeStudents
      .filter(s => s.ruang === attendanceFilter.ruang)
      .sort((a, b) => (Number(a.noKursi) || 9999) - (Number(b.noKursi) || 9999));

    const rows = roomStudents.map((s, idx) => {
      const no = idx + 1;
      const oddCell = no % 2 === 1 ? `${no}. ................` : '';
      const evenCell = no % 2 === 0 ? `${no}. ................` : '';
      return `
        <tr>
          <td style="text-align:center;">${no}</td>
          <td style="text-align:center;">${escapeHtml(s.noPeserta || '-')}</td>
          <td>${escapeHtml(s.nama)}</td>
          <td style="text-align:center;">${escapeHtml(s.kelas || '-')}</td>
          <td style="font-size:8.5pt;">${oddCell}</td>
          <td style="font-size:8.5pt;">${evenCell}</td>
        </tr>
      `;
    }).join('');

    const formattedTanggal = payload.tanggal ? formatDateIndo(payload.tanggal) : (settings.tanggalCetak || '-');

    const html = `
      <div class="print-doc">
        ${renderKopSurat(settings, assets)}
        <div class="print-doc-title">
          <h2>DAFTAR HADIR PESERTA UJIAN</h2>
          <p>${escapeHtml(settings.namaUjian || '')} • Tahun Pelajaran ${escapeHtml(settings.tahunAjaran || '')}</p>
        </div>
        <table style="width:100%;font-size:9.5pt;margin-bottom:8px;">
          <tr>
            <td style="width:18%;">Ruang Ujian</td><td>: <strong>${escapeHtml(payload.ruang)}</strong></td>
            <td style="width:18%;">Tanggal</td><td>: ${escapeHtml(formattedTanggal)}</td>
          </tr>
          <tr>
            <td>Mata Pelajaran</td><td>: <strong>${escapeHtml(payload.mataPelajaran)}</strong></td>
            <td>Sesi</td><td>: Sesi ${escapeHtml(payload.sesi)}</td>
          </tr>
        </table>
        <table class="print-table">
          <thead>
            <tr>
              <th style="width:32px;">No</th>
              <th>No. Peserta</th>
              <th>Nama Peserta</th>
              <th>Kelas</th>
              <th colspan="2">Tanda Tangan Peserta</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="6" style="text-align:center;">Tidak ada peserta.</td></tr>'}</tbody>
        </table>

        <div style="margin-top:12px;font-size:9pt;border:1px solid #334155;padding:8px;">
          <strong>Rekapitulasi Kehadiran:</strong> Jumlah Peserta Terdaftar: <strong>${roomStudents.length}</strong> orang • Hadir: ......... orang • Tidak Hadir: ......... orang.
          ${payload.beritaAcara ? `<div style="margin-top:4px;"><strong>Catatan / Berita Acara:</strong> ${escapeHtml(payload.beritaAcara)}</div>` : ''}
        </div>

        <div class="print-signature-row">
          <div></div>
          <div style="min-width:220px;">
            <div>Pengawas Ruang,</div>
            <div style="height:52px;"></div>
            <div style="font-weight:700;text-decoration:underline;">${escapeHtml(payload.pengawasNama || '______________________')}</div>
            ${autoSup?.nip && (!payload.pengawasNama || payload.pengawasNama === autoSup.nama) ? `<div>NIP. ${escapeHtml(autoSup.nip)}</div>` : ''}
          </div>
        </div>
      </div>
    `;
    await triggerPrintHtml(html);
  });
}
