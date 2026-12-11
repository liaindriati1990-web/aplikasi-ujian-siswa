/**
 * AccountsTab.js — Tab 3 Pengaturan: Kelola Akun Pengguna (Khusus Super Admin) & Ubah Password Akun Saya (Semua Peran)
 */

import { escapeHtml, formatDateTimeIndo } from '../../utils/dom.js';
import { canManageUsers, VALID_ROLES } from '../../utils/validators.js';
import { authService } from '../../services/authService.js';
import { openModal, confirmDialog } from '../../components/Modal.js';
import { showToast } from '../../components/Toast.js';

export function renderAccountsTab(state) {
  const users = state.users || [];
  const currentUser = state.user;
  const isSuperAdmin = canManageUsers(currentUser);

  return `
    <div style="display:flex;flex-direction:column;gap:18px;">
      ${isSuperAdmin ? `
        <div class="panel">
          <div class="panel-header">
            <div>
              <div class="panel-title">Kelola Akun Pengelola Aplikasi (${users.length})</div>
              <div class="panel-subtitle">
                Atur hak akses panitia ujian: <strong>Super Admin</strong> (penuh), <strong>Admin</strong> (sekolah &amp; ujian), <strong>Operator</strong> (siswa &amp; ujian), <strong>Panitia</strong> (baca &amp; cetak).
              </div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="acc-add-btn">+ Tambah Akun</button>
          </div>

          <div class="panel-body" style="padding:0;">
            <div class="table-wrap" style="border:none;border-radius:0;">
              <table class="table">
                <thead>
                  <tr>
                    <th>Nama Pengguna</th>
                    <th>Nama Lengkap</th>
                    <th>Peran Akses</th>
                    <th>Status</th>
                    <th>Masuk Terakhir</th>
                    <th style="text-align:right;">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${users.map(u => `
                    <tr>
                      <td><code><strong>${escapeHtml(u.username)}</strong></code></td>
                      <td>${escapeHtml(u.name)}</td>
                      <td><span class="badge badge-theme">${escapeHtml(u.role)}</span></td>
                      <td>
                        <span class="badge ${u.active !== false ? 'badge-success' : 'badge-danger'}">
                          ${u.active !== false ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td style="font-size:12px;color:var(--text-muted);">${escapeHtml(formatDateTimeIndo(u.lastLogin))}</td>
                      <td style="text-align:right;white-space:nowrap;">
                        <button type="button" class="btn btn-secondary btn-sm acc-edit-btn" data-id="${escapeHtml(u.id)}">Edit / Reset Sandi</button>
                        ${currentUser && currentUser.id === u.id ? '' : `
                          <button type="button" class="btn btn-ghost btn-sm acc-del-btn" data-id="${escapeHtml(u.id)}" style="color:var(--danger);">Hapus</button>
                        `}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ` : ''}

      <div class="panel">
        <div class="panel-header">
          <div>
            <div class="panel-title">Keamanan &amp; Ubah Kata Sandi</div>
            <div class="panel-subtitle">
              Masuk sebagai <strong>${escapeHtml(currentUser?.name || '')}</strong> (<code>${escapeHtml(currentUser?.username || '')}</code> &bull; Peran: <strong>${escapeHtml(currentUser?.role || '')}</strong>).
            </div>
          </div>
        </div>
        <div class="panel-body">
          <form id="my-password-form" class="form-grid-3" style="align-items:end;">
            <div class="form-group">
              <label class="form-label">Kata Sandi Saat Ini</label>
              <input name="currentPassword" type="password" class="form-control" autocomplete="current-password" required />
            </div>
            <div class="form-group">
              <label class="form-label">Kata Sandi Baru (min. 8 karakter)</label>
              <input name="newPassword" type="password" minlength="8" class="form-control" autocomplete="new-password" required />
            </div>
            <div class="form-group">
              <button type="submit" class="btn btn-primary">Perbarui Kata Sandi</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `;
}

function openAccountModal(item = null) {
  const isEdit = Boolean(item);
  openModal({
    title: isEdit ? `Edit Akun — ${item.username}` : 'Tambah Akun Pengelola Baru',
    bodyHtml: `
      <form id="acc-form" class="form-grid">
        <div class="form-group">
          <label class="form-label">Nama Pengguna * (3–32 karakter)</label>
          <input name="username" class="form-control" pattern="[a-zA-Z0-9._\\-]{3,32}" value="${escapeHtml(item?.username || '')}" placeholder="misal: operator1" required />
        </div>
        <div class="form-group">
          <label class="form-label">Nama Lengkap *</label>
          <input name="name" class="form-control" value="${escapeHtml(item?.name || '')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Peran Akses</label>
          <select name="role" class="form-control">
            ${VALID_ROLES.map(r => `<option value="${r}" ${(item?.role || 'Operator') === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Status Akun</label>
          <select name="active" class="form-control">
            <option value="true" ${item?.active !== false ? 'selected' : ''}>Aktif</option>
            <option value="false" ${item?.active === false ? 'selected' : ''}>Nonaktif (Cabut Sesi)</option>
          </select>
        </div>
        <div class="form-group form-full">
          <label class="form-label">${isEdit ? 'Kata Sandi Baru (min. 8 karakter, kosongkan jika tidak diubah)' : 'Kata Sandi * (minimal 8 karakter)'}</label>
          <input name="password" type="password" class="form-control" minlength="8" autocomplete="new-password" ${isEdit ? '' : 'required'} />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
      <button type="button" class="btn btn-primary" id="acc-save-btn">Simpan Akun</button>
    `,
    onMount(modalEl, close) {
      modalEl.querySelector('#acc-save-btn').addEventListener('click', async () => {
        const form = modalEl.querySelector('#acc-form');
        if (!form.reportValidity()) return;
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd.entries());
        payload.active = payload.active === 'true';
        if (item?.id) payload.id = item.id;
        try {
          await authService.saveUser(payload);
          close();
          showToast(isEdit ? 'Akun berhasil diperbarui.' : 'Akun baru ditambahkan.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  });
}

export function bindAccountsTabEvents(container, state) {
  const isSuperAdmin = canManageUsers(state.user);

  if (isSuperAdmin) {
    const addBtn = container.querySelector('#acc-add-btn');
    if (addBtn) addBtn.addEventListener('click', () => openAccountModal(null));

    container.querySelectorAll('.acc-edit-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = (state.users || []).find(u => u.id === btn.getAttribute('data-id'));
        if (target) openAccountModal(target);
      });
    });

    container.querySelectorAll('.acc-del-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const target = (state.users || []).find(u => u.id === btn.getAttribute('data-id'));
        const ok = await confirmDialog({
          title: 'Hapus Akun',
          message: `Apakah Anda yakin ingin menghapus akun "${target?.username || ''}"? Seluruh sesi masuk akun ini akan langsung dicabut.`,
          confirmText: 'Hapus Akun',
          danger: true
        });
        if (!ok) return;
        try {
          await authService.deleteUser(btn.getAttribute('data-id'));
          showToast('Akun dihapus dan sesi dicabut.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  container.querySelector('#my-password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const fd = new FormData(form);
    try {
      await authService.changeMyPassword(fd.get('currentPassword'), fd.get('newPassword'));
      form.reset();
      showToast('Kata sandi Anda berhasil diperbarui.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
