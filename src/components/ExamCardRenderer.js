/**
 * ExamCardRenderer.js
 * Renderer presisi Kartu Ujian Depan & Belakang (8,5 cm x 5,5 cm Lanskap).
 * - Seluruh data peserta dibaca dari SSOT Students
 * - Tanggal lahir diformat Indonesia (misal: Jakarta, 14 Mei 2009)
 * - Seluruh atribut gambar disanitasi dengan safeImageAttr + escapeHtml
 */

import { escapeHtml, getInitials, formatDateIndo, resolveSignerTitle } from '../utils/dom.js';
import { getJenjangConfig } from '../config/jenjang.config.js';
import { safeImageAttr } from '../utils/validators.js';
import { renderQrSvg } from '../utils/qrcode.js';

export function renderCardFront(student, settings, assets) {
  const jenjangCfg = getJenjangConfig(student.jenjang || settings.jenjang);
  const showPhoto = String(settings.showPhotoOnCard) !== 'false';
  const showQr = String(settings.showQrOnCard) !== 'false';

  const cardBgSrc = safeImageAttr(assets?.cardBgFront);
  const instansiSrc = safeImageAttr(assets?.logoInstansi);
  const sekolahSrc = safeImageAttr(assets?.logoSekolah);
  const photoSrc = safeImageAttr(student?.foto);

  const bgLayer = cardBgSrc
    ? `<img src="${escapeHtml(cardBgSrc)}" class="exam-card-bg" alt="" />`
    : `<div class="exam-card-default-bg"></div>`;

  const logoLeft = instansiSrc
    ? `<img src="${escapeHtml(instansiSrc)}" class="exam-card-logo" alt="Logo Instansi" />`
    : `<div class="exam-card-logo" style="display:flex;align-items:center;justify-content:center;font-weight:800;font-size:7pt;color:#64748b;border:0.25mm dashed #cbd5e1;">INST</div>`;

  const logoRight = sekolahSrc
    ? `<img src="${escapeHtml(sekolahSrc)}" class="exam-card-logo" alt="Logo Sekolah" />`
    : `<div class="exam-card-logo" style="display:flex;align-items:center;justify-content:center;font-weight:800;font-size:7pt;color:#64748b;border:0.25mm dashed #cbd5e1;">SKL</div>`;

  const formattedBirthDate = student.tanggalLahir ? formatDateIndo(student.tanggalLahir) : '';
  const ttlText = [student.tempatLahir, formattedBirthDate].filter(Boolean).join(', ') || '-';
  const idNumber = student.nisn || student.nis || '-';
  const qrPayload = `${student.noPeserta || student.id}|${student.nisn || '-'}|${student.nama}|${student.kelas}|${student.ruang || '-'}`;

  return `
    <div class="exam-card exam-card-front">
      ${bgLayer}
      <div class="exam-card-inner" style="${cardBgSrc ? 'background:rgba(255,255,255,0.76);' : ''}">
        <div class="exam-card-header">
          ${logoLeft}
          <div class="exam-card-header-text">
            <div class="exam-card-instansi">${escapeHtml(settings.namaInstansi || 'DINAS PENDIDIKAN')}</div>
            <div class="exam-card-sekolah">${escapeHtml(settings.namaSekolah || 'NAMA SEKOLAH')}</div>
            <div class="exam-card-alamat">${escapeHtml(settings.alamat || '')}${settings.kota ? `, ${escapeHtml(settings.kota)}` : ''}</div>
          </div>
          ${logoRight}
        </div>

        <div class="exam-card-banner">
          <div class="exam-card-banner-title">${escapeHtml(settings.judulKartu || 'KARTU PESERTA UJIAN')}</div>
          <div class="exam-card-banner-sub">${escapeHtml(settings.namaUjian || 'UJIAN SEKOLAH')}${settings.tahunAjaran ? ` (${escapeHtml(settings.tahunAjaran)})` : ''}</div>
        </div>

        <div class="exam-card-body">
          <div class="exam-card-meta">
            <table class="exam-card-table">
              <tr>
                <td class="lbl">No. Peserta</td><td class="sep">:</td>
                <td class="val" style="color:var(--theme-primary);font-size:6.3pt;">${escapeHtml(student.noPeserta || '-')}</td>
              </tr>
              <tr>
                <td class="lbl">Nama</td><td class="sep">:</td>
                <td class="val">${escapeHtml(student.nama || '-')}</td>
              </tr>
              <tr>
                <td class="lbl">${escapeHtml(jenjangCfg.idNumberLabel)}</td><td class="sep">:</td>
                <td class="val">${escapeHtml(idNumber)}${student.nis ? ` / ${escapeHtml(student.nis)}` : ''}</td>
              </tr>
              <tr>
                <td class="lbl">TTL</td><td class="sep">:</td>
                <td class="val">${escapeHtml(ttlText)}</td>
              </tr>
              <tr>
                <td class="lbl">Kelas / Ruang</td><td class="sep">:</td>
                <td class="val">${escapeHtml(student.kelas || '-')} • ${escapeHtml(student.ruang || '-')} (Kursi ${escapeHtml(student.noKursi || '-')})</td>
              </tr>
            </table>
          </div>

          ${showPhoto ? `
            <div class="exam-card-side">
              <div class="exam-card-photo">
                ${photoSrc
                  ? `<img src="${escapeHtml(photoSrc)}" alt="Foto ${escapeHtml(student.nama)}" />`
                  : `<span style="font-weight:700;color:#475569;">${escapeHtml(getInitials(student.nama))}</span>`}
              </div>
            </div>
          ` : ''}
        </div>

        <div class="exam-card-footer">
          <div class="exam-card-footer-left">
            ${showQr ? `<div class="exam-card-qr">${renderQrSvg(qrPayload)}</div>` : ''}
            <div style="color:#475569;">Wajib dibawa saat ujian</div>
          </div>
          <div class="exam-card-sign">
            <div>${escapeHtml(settings.kota || 'Kota')}, ${escapeHtml(settings.tanggalCetak || '')}</div>
            <div>${escapeHtml(resolveSignerTitle(settings))},</div>
            <div class="exam-card-sign-space"></div>
            <div style="font-weight:700;text-decoration:underline;">${escapeHtml(settings.kepalaSekolah || '')}</div>
            ${settings.nipKepala ? `<div style="font-size:4.8pt;">NIP. ${escapeHtml(settings.nipKepala)}</div>` : ''}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderCardBack(student, settings, assets, exam) {
  const cardBgBackSrc = safeImageAttr(assets?.cardBgBack);
  const bgLayer = cardBgBackSrc
    ? `<img src="${escapeHtml(cardBgBackSrc)}" class="exam-card-bg" alt="" />`
    : `<div class="exam-card-default-bg"></div>`;

  const mode = settings.cardBackMode || 'rules';
  const maxRules = mode === 'both' ? 4 : 6;
  const activeRules = (exam.rules || []).filter(r => r.aktif !== false).slice(0, maxRules);
  const schedules = (exam.schedules || []).slice(0, 6);

  let contentHtml = '';
  if (mode === 'schedule') {
    contentHtml = `
      <div class="exam-card-back-title">JADWAL UJIAN PESERTA • ${escapeHtml(settings.tahunAjaran || '')}</div>
      <table class="exam-card-schedule-mini">
        <thead>
          <tr><th>Hari/Tgl</th><th>Jam</th><th>Mata Pelajaran</th></tr>
        </thead>
        <tbody>
          ${schedules.length > 0 ? schedules.map(j => `
            <tr>
              <td>${escapeHtml(j.hari || j.tanggal)}</td>
              <td>${escapeHtml(j.jamMulai)}-${escapeHtml(j.jamSelesai)}</td>
              <td>${escapeHtml(j.mataPelajaran)}</td>
            </tr>
          `).join('') : '<tr><td colspan="3" style="text-align:center;">Jadwal belum diatur panitia.</td></tr>'}
        </tbody>
      </table>
    `;
  } else {
    contentHtml = `
      <div class="exam-card-back-title">TATA TERTIB PESERTA UJIAN</div>
      <ol class="exam-card-rules-list">
        ${activeRules.length > 0
          ? activeRules.map(r => `<li>${escapeHtml(r.isi)}</li>`).join('')
          : '<li>Peserta wajib menaati seluruh peraturan panitia ujian sekolah.</li>'}
      </ol>
      ${mode === 'both' && schedules.length > 0 ? `
        <div style="font-size:5.1pt;font-weight:700;margin-top:0.8mm;border-top:0.2mm solid #cbd5e1;padding-top:0.5mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          Jadwal: ${schedules.slice(0, 3).map(j => `${escapeHtml(j.hari)}: ${escapeHtml(j.mataPelajaran)}`).join(' • ')}
        </div>
      ` : ''}
    `;
  }

  return `
    <div class="exam-card exam-card-back">
      ${bgLayer}
      <div class="exam-card-inner" style="${cardBgBackSrc ? 'background:rgba(255,255,255,0.82);' : ''}">
        ${contentHtml}
        <div class="exam-card-footer" style="margin-top:auto;">
          <div>
            <strong>${escapeHtml(student.noPeserta || '-')}</strong> • ${escapeHtml(student.nama || '')}
          </div>
          <div style="text-align:right;font-weight:700;color:var(--theme-primary);">
            ${escapeHtml(settings.namaSekolah || '')}
          </div>
        </div>
      </div>
    </div>
  `;
}
