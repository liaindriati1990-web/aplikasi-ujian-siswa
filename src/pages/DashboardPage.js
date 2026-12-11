/**
 * DashboardPage.js
 * Halaman ringkasan statistik real-time (100% dari SSOT Students), alur 5 tahap kesiapan ujian, dan distribusi ruang.
 */

import { escapeHtml } from '../utils/dom.js';
import { getJenjangConfig } from '../config/jenjang.config.js';
import { appStore } from '../store/appStore.js';

export function renderDashboardPage(state) {
  const { students, exam, settings, assets, mode } = state;
  const jenjangCfg = getJenjangConfig(settings.jenjang);

  const activeParticipants = students.filter(s => (s.status || 'Aktif') !== 'Nonaktif');
  const numberedParticipants = activeParticipants.filter(s => s.noPeserta && s.ruang);
  const uniqueRooms = [...new Set(activeParticipants.map(s => s.ruang).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
  );
  const uniqueClasses = [...new Set(activeParticipants.map(s => s.kelas).filter(Boolean))];

  const readinessItems = [
    {
      label: '1. Identitas Sekolah & Logo Kartu',
      done: Boolean(settings.namaSekolah) && (Boolean(assets.logoSekolah) || Boolean(assets.logoInstansi)),
      nav: 'pengaturan',
      settingsTab: 'sekolah'
    },
    {
      label: '2. Master Data Siswa (Kelola Siswa)',
      done: activeParticipants.length > 0,
      nav: 'kelola-siswa'
    },
    {
      label: '3. Nomor Peserta & Pembagian Ruang',
      done: activeParticipants.length > 0 && numberedParticipants.length === activeParticipants.length,
      nav: 'cetak-kartu',
      printTab: 'penomoran'
    },
    {
      label: '4. Tata Tertib & Jadwal Mata Pelajaran',
      done: (exam.rules?.length > 0) && (exam.schedules?.length > 0),
      nav: 'atur-ujian',
      examTab: 'jadwal-ujian'
    },
    {
      label: '5. Penugasan Guru Pengawas Ruang',
      done: (exam.supervisorSchedules?.length > 0),
      nav: 'atur-ujian',
      examTab: 'jadwal-pengawas'
    }
  ];

  const roomSummary = uniqueRooms.map(ruang => {
    const count = activeParticipants.filter(s => s.ruang === ruang).length;
    return { ruang, count };
  });

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Dasbor Panitia Ujian</h1>
        <p class="page-desc">
          ${escapeHtml(settings.namaSekolah)} &bull; Jenjang <strong>${escapeHtml(jenjangCfg.label)}</strong> &bull; ${escapeHtml(settings.namaUjian)} (${escapeHtml(settings.tahunAjaran)})
        </p>
      </div>
      <div class="toolbar-group">
        <button type="button" class="btn btn-secondary" data-quick-nav="kelola-siswa">Kelola Siswa</button>
        <button type="button" class="btn btn-primary" data-quick-nav="cetak-kartu" data-print-tab="cetak-kartu">Cetak Kartu Ujian</button>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div>
          <div class="stat-label">Peserta Ujian Aktif</div>
          <div class="stat-value">${activeParticipants.length}</div>
          <div style="font-size:12px;color:var(--text-muted);">${uniqueClasses.length} rombel • ${students.length - activeParticipants.length} nonaktif</div>
        </div>
        <div class="stat-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
        </div>
      </div>

      <div class="stat-card">
        <div>
          <div class="stat-label">Siap Cetak Kartu</div>
          <div class="stat-value">${numberedParticipants.length}<span style="font-size:15px;color:var(--text-muted);font-weight:600;">/${activeParticipants.length}</span></div>
          <div style="font-size:12px;color:var(--text-muted);">${uniqueRooms.length} ruang ujian terisi</div>
        </div>
        <div class="stat-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
        </div>
      </div>

      <div class="stat-card">
        <div>
          <div class="stat-label">Jadwal Ujian</div>
          <div class="stat-value">${exam.schedules?.length || 0}</div>
          <div style="font-size:12px;color:var(--text-muted);">${exam.rules?.filter(r => r.aktif !== false).length || 0} poin tata tertib aktif</div>
        </div>
        <div class="stat-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        </div>
      </div>

      <div class="stat-card">
        <div>
          <div class="stat-label">Tim Pengawas</div>
          <div class="stat-value">${exam.supervisors?.length || 0}</div>
          <div style="font-size:12px;color:var(--text-muted);">${exam.supervisorSchedules?.length || 0} jadwal mengawas</div>
        </div>
        <div class="stat-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
        </div>
      </div>
    </div>

    <div class="dashboard-grid">
      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Daftar Mata Pelajaran Terjadwal</div>
            <div class="panel-subtitle">Ringkasan mata pelajaran yang telah dijadwalkan pada menu Atur Ujian.</div>
          </div>
          <button type="button" class="btn btn-soft btn-sm" data-quick-nav="atur-ujian" data-exam-tab="jadwal-ujian">Kelola Jadwal</button>
        </div>
        <div class="panel-body">
          ${(exam.schedules && exam.schedules.length > 0) ? `
            <div class="table-wrap">
              <table class="table">
                <thead>
                  <tr><th>Hari / Tanggal</th><th>Waktu</th><th>Mata Pelajaran</th><th>Tingkat</th></tr>
                </thead>
                <tbody>
                  ${exam.schedules.slice(0, 6).map(j => `
                    <tr>
                      <td><strong>${escapeHtml(j.hari)}</strong><br/><span style="font-size:11.5px;color:var(--text-muted);">${escapeHtml(j.tanggal)}</span></td>
                      <td>${escapeHtml(j.jamMulai)} - ${escapeHtml(j.jamSelesai)}<br/><span class="badge badge-neutral">Sesi ${escapeHtml(j.sesi || '1')}</span></td>
                      <td><strong>${escapeHtml(j.mataPelajaran)}</strong></td>
                      <td><span class="badge badge-theme">${escapeHtml(j.tingkat || 'Semua')}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : `<p style="color:var(--text-muted);">Belum ada jadwal ujian. Tambahkan di menu Atur Ujian.</p>`}
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:18px;">
        <div class="panel">
          <div class="panel-header">
            <div>
              <div class="panel-title">Daftar Periksa Kesiapan Ujian</div>
              <div class="panel-subtitle">Tahapan persiapan administrasi panitia hingga siap cetak (${mode === 'gas' ? 'Basis Data Spreadsheet' : 'Mode Simulasi Lokal'}).</div>
            </div>
          </div>
          <div class="panel-body" style="display:flex;flex-direction:column;gap:10px;">
            ${readinessItems.map(item => `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-color);">
                <span style="font-size:13px;font-weight:600;">${escapeHtml(item.label)}</span>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="badge ${item.done ? 'badge-success' : 'badge-warning'}">${item.done ? 'Selesai' : 'Belum Lengkap'}</span>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    data-quick-nav="${item.nav}"
                    ${item.examTab ? `data-exam-tab="${item.examTab}"` : ''}
                    ${item.settingsTab ? `data-settings-tab="${item.settingsTab}"` : ''}
                    ${item.printTab ? `data-print-tab="${item.printTab}"` : ''}
                  >Buka</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div>
              <div class="panel-title">Sebaran Peserta Aktif per Ruang</div>
            </div>
          </div>
          <div class="panel-body">
            ${roomSummary.length > 0 ? `
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${roomSummary.map(r => `
                  <div style="padding:8px 12px;border-radius:10px;background:var(--theme-soft-bg);color:var(--theme-soft-text);font-size:12.5px;font-weight:700;">
                    ${escapeHtml(r.ruang)}: ${r.count} siswa
                  </div>
                `).join('')}
              </div>
            ` : `<p style="color:var(--text-muted);font-size:13px;">Belum ada ruang yang terisi. Atur di menu <strong>Kartu &amp; Nomor → Pembagian Ruang</strong>.</p>`}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function bindDashboardEvents(container) {
  container.querySelectorAll('[data-quick-nav]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-quick-nav');
      const examTab = btn.getAttribute('data-exam-tab');
      const settingsTab = btn.getAttribute('data-settings-tab');
      const printTab = btn.getAttribute('data-print-tab');
      if (examTab) appStore.setState({ examTab });
      if (settingsTab) appStore.setState({ settingsTab });
      if (printTab) appStore.setState({ printTab });
      appStore.setRoute(target);
    });
  });
}
