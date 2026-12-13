/**
 * LandingPage.js
 * Halaman Landing khusus jenjang SD/MI, SMP/MTs, dan SLTA (SMA/MA & SMK/MAK).
 * - Menyembunyikan kredensial default saat terhubung ke server Apps Script (mode === 'gas')
 * - Mengamankan seluruh aset gambar dari injeksi atribut/CSS
 * - Tombol setup koneksi di halaman depan hanya tampil bila URL server belum dikonfigurasi
 */

import { escapeHtml } from '../utils/dom.js';
import { APP_CONFIG } from '../config/app.config.js';
import { getJenjangConfig } from '../config/jenjang.config.js';
import { authService } from '../services/authService.js';
import { testGasConnection } from '../services/apiClient.js';
import { appStore } from '../store/appStore.js';
import { openModal } from '../components/Modal.js';
import { showToast } from '../components/Toast.js';
import { isValidGasWebAppUrl, safeImageAttr } from '../utils/validators.js';

export function renderLandingPage(state) {
  const { settings, assets, mode, gasUrl } = state;
  const jenjangCfg = getJenjangConfig(settings.jenjang);

  const safeLandingBg = safeImageAttr(assets?.landingBg);
  const safeInstansi = safeImageAttr(assets?.logoInstansi);
  const safeSekolah = safeImageAttr(assets?.logoSekolah);

  const bgStyle = safeLandingBg
    ? `background-image: url('${escapeHtml(safeLandingBg)}');`
    : '';

  return `
    <div class="landing-shell">
      ${safeLandingBg ? `<div class="landing-bg-image" style="${bgStyle}"></div>` : ''}
      <div class="landing-bg-overlay"></div>

      <div class="landing-content">
        <header class="landing-nav">
          <div class="landing-brand">
            <div class="landing-logos">
              ${safeInstansi ? `<div class="logo-chip"><img src="${escapeHtml(safeInstansi)}" alt="Logo Instansi" /></div>` : ''}
              <div class="logo-chip">
                ${safeSekolah
                  ? `<img src="${escapeHtml(safeSekolah)}" alt="Logo Sekolah" />`
                  : `<span style="font-weight:800;color:var(--theme-primary);">SU</span>`}
              </div>
            </div>
            <div>
              <div style="font-weight:800;font-size:15px;">${escapeHtml(settings.namaSekolah || APP_CONFIG.APP_NAME)}</div>
              <div style="font-size:12px;opacity:0.86;">${escapeHtml(settings.namaInstansi || '')} • ${escapeHtml(jenjangCfg.shortLabel)}</div>
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="badge" style="background:rgba(255,255,255,0.2);color:#fff;border:1px solid rgba(255,255,255,0.25);">
              ${mode === 'gas' ? 'Peladen Aktif' : 'Mode Simulasi Lokal'}
            </span>
            ${!gasUrl ? `
              <button type="button" class="btn btn-sm" id="landing-gas-btn" style="background:rgba(255,255,255,0.16);color:#fff;border:1px solid rgba(255,255,255,0.28);">
                Hubungkan Peladen
              </button>
            ` : ''}
          </div>
        </header>

        <main class="landing-main">
          <section>
            <div class="landing-hero-badge">
              <span><strong>${escapeHtml(APP_CONFIG.APP_NAME)}</strong> • Jenjang SD/MI, SMP/MTs, dan SLTA (SMA/MA/SMK)</span>
            </div>
            <h1 class="landing-hero-title">${escapeHtml(settings.landingHeadline || 'Sistem Administrasi Kartu dan Ujian Sekolah')}</h1>
            <p class="landing-hero-desc">
              ${escapeHtml(settings.landingSubtitle || 'Aplikasi administrasi ujian terpadu untuk jenjang SD/MI, SMP/MTs, dan SLTA guna mengelola data peserta, mencetak kartu ujian ukuran 8,5 × 5,5 cm, menyusun denah tempat duduk, jadwal pengawas, dan daftar hadir.')}
            </p>

            <div class="landing-features">
              <div class="landing-feature-card">
                <strong>Cetak Kartu 8,5 × 5,5 cm</strong>
                <span>Tata letak depan dan belakang dilengkapi kode QR serta pas foto peserta.</span>
              </div>
              <div class="landing-feature-card">
                <strong>Basis Data Peserta Terpusat</strong>
                <span>Pengelolaan data peserta pada satu sumber untuk kartu ujian, denah ruang, dan daftar hadir.</span>
              </div>
              <div class="landing-feature-card">
                <strong>Penataan Ruang Anti-Berdekatan</strong>
                <span>Pengacakan tempat duduk agar peserta dengan tingkat kelas yang sama tidak duduk bersebelahan.</span>
              </div>
              <div class="landing-feature-card">
                <strong>Jenjang SD/MI, SMP/MTs, dan SLTA</strong>
                <span>Pengaturan tingkat kelas, validasi NISN 10 digit, serta daftar mata pelajaran sesuai jenjang pendidikan.</span>
              </div>
            </div>
          </section>

          <section>
            <div class="login-card">
              <div class="login-card-header">
                <span class="badge badge-theme" style="margin-bottom:8px;">
                  ${escapeHtml(settings.namaUjian || 'UJIAN SEKOLAH')} • ${escapeHtml(settings.tahunAjaran || '')}
                </span>
                <h2>Masuk ke Panel Panitia</h2>
                <p>Gunakan akun resmi panitia atau operator sekolah untuk mengelola administrasi ujian.</p>
              </div>

              <form id="login-form" style="display:flex;flex-direction:column;gap:14px;">
                <div class="form-group">
                  <label class="form-label" for="login-username">Nama Pengguna</label>
                  <input id="login-username" name="username" type="text" class="form-control" placeholder="Masukkan nama pengguna" autocomplete="username" required />
                </div>

                <div class="form-group">
                  <label class="form-label" for="login-password">Kata Sandi</label>
                  <input id="login-password" name="password" type="password" class="form-control" placeholder="Masukkan kata sandi" autocomplete="current-password" required />
                </div>

                <div id="login-error" style="display:none;padding:10px 12px;border-radius:8px;background:var(--danger-bg);color:#b91c1c;font-size:12.5px;font-weight:600;"></div>

                <button type="submit" id="login-submit-btn" class="btn btn-primary btn-lg" style="width:100%;">
                  Masuk ke Dasbor
                </button>
              </form>

              ${mode === 'demo' ? `
                <div class="demo-hint-box">
                  <div style="font-weight:700;margin-bottom:4px;">Mode Simulasi Lokal</div>
                  <div>
                    Gunakan akun simulasi untuk mencoba seluruh fitur sebelum menghubungkan Google Spreadsheet sekolah.
                    <br/>
                    <button type="button" id="fill-demo-admin" class="btn btn-soft btn-sm" style="margin-top:8px;">Gunakan Akun Simulasi</button>
                  </div>
                </div>
              ` : `
                <div style="margin-top:14px;font-size:12px;color:var(--text-muted);text-align:center;">
                  Hubungi Administrator Utama sekolah apabila Anda lupa kata sandi akun panitia.
                </div>
              `}
            </div>
          </section>
        </main>
      </div>
    </div>
  `;
}

export function bindLandingEvents(container, onLoginSuccess) {
  const form = container.querySelector('#login-form');
  const errorBox = container.querySelector('#login-error');
  const submitBtn = container.querySelector('#login-submit-btn');
  const fillBtn = container.querySelector('#fill-demo-admin');
  const gasBtn = container.querySelector('#landing-gas-btn');

  if (fillBtn) {
    fillBtn.addEventListener('click', () => {
      container.querySelector('#login-username').value = 'admin';
      container.querySelector('#login-password').value = 'admin123';
    });
  }

  if (gasBtn) {
    gasBtn.addEventListener('click', () => {
      const currentUrl = appStore.getState().gasUrl;
      openModal({
        title: 'Hubungkan Server Google Apps Script',
        bodyHtml: `
          <div style="display:flex;flex-direction:column;gap:12px;">
            <p style="font-size:13px;color:var(--text-secondary);">
              Tempelkan URL Web App Google Apps Script (<code>.../exec</code>) untuk menggunakan Google Spreadsheet sekolah sebagai database.
            </p>
            <div class="form-group">
              <label class="form-label">URL Web App Apps Script</label>
              <input id="modal-gas-url" type="url" class="form-control" value="${escapeHtml(currentUrl)}" placeholder="https://script.google.com/macros/s/.../exec" />
            </div>
            <div id="modal-gas-status" style="font-size:12.5px;"></div>
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" id="modal-gas-test">Uji Koneksi</button>
          <button type="button" class="btn btn-primary" id="modal-gas-save">Simpan Konfigurasi</button>
        `,
        onMount(el, close) {
          const input = el.querySelector('#modal-gas-url');
          const status = el.querySelector('#modal-gas-status');

          el.querySelector('#modal-gas-test').addEventListener('click', async () => {
            const url = input.value.trim();
            if (!isValidGasWebAppUrl(url) || !url) {
              status.innerHTML = `<span style="color:var(--danger);">Format URL Web App Apps Script tidak valid (harus berakhiran /exec).</span>`;
              return;
            }
            status.textContent = 'Menguji koneksi ke Apps Script...';
            try {
              const ping = await testGasConnection(url);
              status.innerHTML = `<span style="color:var(--success);font-weight:600;">Terhubung! (${escapeHtml(ping.app || 'Apps Script OK')})</span>`;
            } catch (err) {
              status.innerHTML = `<span style="color:var(--danger);">${escapeHtml(err.message)}</span>`;
            }
          });

          el.querySelector('#modal-gas-save').addEventListener('click', async () => {
            const url = input.value.trim();
            if (!isValidGasWebAppUrl(url)) {
              status.innerHTML = `<span style="color:var(--danger);">URL Web App harus diawali https://script.google.com/macros/s/... dan berakhiran /exec.</span>`;
              return;
            }
            appStore.setGasUrl(url);
            close();
            showToast(url ? 'URL Apps Script disimpan. Memuat data sekolah...' : 'Beralih ke Mode Demo Lokal.', 'success');
            try {
              await authService.loadPublicBootstrap();
            } catch (err) {
              showToast(`Gagal memuat data sekolah: ${err.message}`, 'warning');
            }
          });
        }
      });
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = container.querySelector('#login-username').value.trim();
    const password = container.querySelector('#login-password').value;

    errorBox.style.display = 'none';
    submitBtn.disabled = true;
    submitBtn.textContent = 'Memproses Masuk...';

    try {
      await authService.login(username, password);
      showToast('Berhasil masuk ke sistem.', 'success');
      if (typeof onLoginSuccess === 'function') await onLoginSuccess();
    } catch (err) {
      errorBox.textContent = err.message || 'Gagal masuk ke sistem.';
      errorBox.style.display = 'block';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Masuk ke Dasbor';
    }
  });
}
