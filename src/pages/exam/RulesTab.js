/**
 * RulesTab.js — Tab 1 Atur Ujian: Tata Tertib Ujian
 * Menggunakan draft lokal yang bersih (tanpa memutasi state global sebelum disimpan) & mendukung RBAC.
 */

import { escapeHtml, uid, resolveSignerTitle } from '../../utils/dom.js';
import { canEditData } from '../../utils/validators.js';
import { examService } from '../../services/examService.js';
import { renderKopSurat, triggerPrintHtml } from '../../utils/printHelper.js';
import { openExamImportModal, buildRulesTemplateXlsx, parseRulesMatrix } from '../../utils/examImportExport.js';
import { showToast } from '../../components/Toast.js';

const DEFAULT_RULES_TEMPLATE = [
  'Peserta ujian wajib hadir di ruang ujian paling lambat 15 menit sebelum ujian dimulai.',
  'Peserta wajib membawa dan menunjukkan Kartu Tanda Peserta Ujian yang sah selama ujian berlangsung.',
  'Peserta menempati tempat duduk sesuai dengan nomor peserta dan denah yang telah ditentukan panitia.',
  'Dilarang membawa alat komunikasi (HP/smartwatch), catatan, atau perangkat elektronik yang tidak diizinkan.',
  'Peserta dilarang bekerja sama, menyontek, atau mengganggu ketertiban selama pelaksanaan ujian.',
  'Peserta yang telah selesai mengerjakan sebelum waktu berakhir harap tetap tenang hingga diizinkan keluar oleh pengawas.'
];

let rulesDraft = null;
let lastRulesRef = null;

export function renderRulesTab(state) {
  if (lastRulesRef !== state.exam.rules) {
    rulesDraft = null;
    lastRulesRef = state.exam.rules;
  }
  const editable = canEditData(state.user);
  const rules = rulesDraft !== null ? rulesDraft : (state.exam.rules || []);

  return `
    <div class="panel">
      <div class="panel-header">
        <div>
          <div class="panel-title">Tata Tertib Peserta Ujian</div>
          <div class="panel-subtitle">Poin tata tertib aktif ditampilkan pada sisi belakang kartu ujian dan dapat dicetak untuk ruang ujian.</div>
        </div>
        <div class="toolbar-group">
          ${editable ? `
            <button type="button" class="btn btn-secondary btn-sm" id="rules-import-btn">Impor Excel / Templat</button>
            <button type="button" class="btn btn-secondary btn-sm" id="rules-template-btn">Muat Standar</button>
            <button type="button" class="btn btn-soft btn-sm" id="rules-add-btn">+ Tambah Poin</button>
          ` : ''}
          <button type="button" class="btn btn-secondary btn-sm" id="rules-print-btn">Cetak Tata Tertib</button>
          ${editable ? `<button type="button" class="btn btn-primary btn-sm" id="rules-save-btn">Simpan Tata Tertib</button>` : ''}
        </div>
      </div>

      <div class="panel-body">
        ${rulesDraft !== null && editable ? `
          <div style="margin-bottom:12px;padding:8px 12px;border-radius:8px;background:var(--warning-bg);color:#b45309;font-size:12.5px;font-weight:600;display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <span>Terdapat perubahan tata tertib yang belum disimpan ke basis data.</span>
            <button type="button" class="btn btn-ghost btn-sm" id="rules-reset-draft-btn">Batalkan Perubahan</button>
          </div>
        ` : ''}
        <div id="rules-list-wrap" style="display:flex;flex-direction:column;gap:10px;">
          ${rules.length === 0 ? `<p style="color:var(--text-muted);">Belum ada tata tertib. ${editable ? 'Klik <strong>+ Tambah Poin</strong> atau <strong>Muat Standar</strong>.' : ''}</p>` : rules.map((r, idx) => `
            <div class="rule-row" data-idx="${idx}" style="display:flex;align-items:flex-start;gap:10px;padding:10px;border:1px solid var(--border-color);border-radius:10px;background:var(--bg-subtle);">
              <span class="badge badge-theme" style="margin-top:6px;">#${idx + 1}</span>
              <textarea class="form-control rule-input" rows="2" style="flex:1;" ${editable ? '' : 'readonly'}>${escapeHtml(r.isi)}</textarea>
              <label style="display:flex;align-items:center;gap:5px;margin-top:6px;font-size:12px;white-space:nowrap;">
                <input type="checkbox" class="rule-active" ${r.aktif !== false ? 'checked' : ''} ${editable ? '' : 'disabled'} /> Aktif
              </label>
              ${editable ? `
                <div style="display:flex;flex-direction:column;gap:4px;">
                  <button type="button" class="btn btn-secondary btn-sm rule-up-btn" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                  <button type="button" class="btn btn-secondary btn-sm rule-down-btn" data-idx="${idx}" ${idx === rules.length - 1 ? 'disabled' : ''}>↓</button>
                </div>
                <button type="button" class="btn btn-ghost btn-sm rule-del-btn" data-idx="${idx}" style="color:var(--danger);">Hapus</button>
              ` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function collectDraftRules(container, currentRules) {
  const rows = [...container.querySelectorAll('.rule-row')];
  return rows.map((row, idx) => ({
    id: currentRules[idx]?.id || uid('rule'),
    urutan: idx + 1,
    isi: row.querySelector('.rule-input').value.trim(),
    aktif: row.querySelector('.rule-active').checked
  }));
}

export function bindRulesTabEvents(container, state, rerenderTab) {
  const editable = canEditData(state.user);
  let workingRules = [...(rulesDraft !== null ? rulesDraft : (state.exam.rules || []))];

  const syncFromDom = () => {
    if (container.querySelectorAll('.rule-row').length > 0) {
      workingRules = collectDraftRules(container, workingRules);
    }
  };

  container.querySelector('#rules-print-btn').addEventListener('click', async () => {
    syncFromDom();
    const { settings, assets } = state;
    const active = workingRules.filter(r => r.aktif !== false && r.isi);
    const html = `
      <div class="print-doc">
        ${renderKopSurat(settings, assets)}
        <div class="print-doc-title">
          <h2>TATA TERTIB PESERTA UJIAN</h2>
          <p>${escapeHtml(settings.namaUjian || '')} • Tahun Pelajaran ${escapeHtml(settings.tahunAjaran || '')}</p>
        </div>
        <ol style="line-height:1.8;font-size:11pt;padding-left:22px;">
          ${active.map(r => `<li style="margin-bottom:8px;">${escapeHtml(r.isi)}</li>`).join('')}
        </ol>
        <div class="print-signature-row">
          <div></div>
          <div style="text-align:left;min-width:220px;">
            <div>${escapeHtml(settings.kota || '')}, ${escapeHtml(settings.tanggalCetak || '')}</div>
            <div>${escapeHtml(resolveSignerTitle(settings))},</div>
            <div style="height:56px;"></div>
            <div style="font-weight:700;text-decoration:underline;">${escapeHtml(settings.kepalaSekolah || '')}</div>
            ${settings.nipKepala ? `<div>NIP. ${escapeHtml(settings.nipKepala)}</div>` : ''}
          </div>
        </div>
      </div>
    `;
    await triggerPrintHtml(html);
  });

  if (!editable) return;

  const resetBtn = container.querySelector('#rules-reset-draft-btn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      rulesDraft = null;
      rerenderTab();
    });
  }

  container.querySelector('#rules-import-btn').addEventListener('click', () => {
    openExamImportModal({
      title: 'Impor Tata Tertib Ujian (Excel / CSV)',
      description: 'Kolom: Urutan, Isi Tata Tertib, dan Status (Aktif/Nonaktif).',
      templateFilename: 'template-tata-tertib-ujian.xlsx',
      buildTemplateBytes: buildRulesTemplateXlsx,
      parseMatrix: (matrix) => {
        const res = parseRulesMatrix(matrix);
        return { ...res, count: res.items.length };
      },
      onImport: async (res, mode) => {
        syncFromDom();
        const combined = mode === 'replace' ? res.items : [...workingRules, ...res.items];
        rulesDraft = null;
        await examService.saveRules(combined);
        showToast(`Berhasil mengimpor ${res.items.length} poin tata tertib.`, 'success');
      }
    });
  });

  container.querySelector('#rules-add-btn').addEventListener('click', () => {
    syncFromDom();
    workingRules.push({ id: uid('rule'), urutan: workingRules.length + 1, isi: '', aktif: true });
    rulesDraft = workingRules;
    rerenderTab();
  });

  container.querySelector('#rules-template-btn').addEventListener('click', () => {
    rulesDraft = DEFAULT_RULES_TEMPLATE.map((isi, idx) => ({
      id: uid('rule'),
      urutan: idx + 1,
      isi,
      aktif: true
    }));
    rerenderTab();
    showToast('Template tata tertib standar dimuat. Klik Simpan Tata Tertib untuk menyimpan.', 'info');
  });

  container.querySelectorAll('.rule-up-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      syncFromDom();
      const idx = Number(btn.getAttribute('data-idx'));
      if (idx > 0) {
        [workingRules[idx - 1], workingRules[idx]] = [workingRules[idx], workingRules[idx - 1]];
        rulesDraft = workingRules;
        rerenderTab();
      }
    });
  });

  container.querySelectorAll('.rule-down-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      syncFromDom();
      const idx = Number(btn.getAttribute('data-idx'));
      if (idx < workingRules.length - 1) {
        [workingRules[idx + 1], workingRules[idx]] = [workingRules[idx], workingRules[idx + 1]];
        rulesDraft = workingRules;
        rerenderTab();
      }
    });
  });

  container.querySelectorAll('.rule-del-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      syncFromDom();
      const idx = Number(btn.getAttribute('data-idx'));
      workingRules.splice(idx, 1);
      rulesDraft = workingRules;
      rerenderTab();
    });
  });

  container.querySelector('#rules-save-btn').addEventListener('click', async () => {
    syncFromDom();
    try {
      rulesDraft = null;
      await examService.saveRules(workingRules);
      showToast('Tata tertib ujian berhasil disimpan.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
