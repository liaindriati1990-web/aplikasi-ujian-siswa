/**
 * Modal.js
 * Dialog modal reusable & dialog konfirmasi dengan callback onClose (termasuk tombol Escape) dan atribut ARIA.
 */

import { escapeHtml, uid } from '../utils/dom.js';

export function openModal({ title, bodyHtml, footerHtml = '', size = 'md', onMount, onClose }) {
  const root = document.getElementById('modal-root');
  if (!root) return () => {};

  const titleId = uid('modal-title');
  const sizeClass = size === 'lg' ? 'modal-lg' : size === 'xl' ? 'modal-xl' : '';
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-dialog ${sizeClass}" role="dialog" aria-modal="true" aria-labelledby="${titleId}">
      <div class="modal-header">
        <h3 id="${titleId}" style="font-size:17px;font-weight:800;">${escapeHtml(title)}</h3>
        <button type="button" class="btn btn-ghost btn-icon" data-modal-close aria-label="Tutup">&times;</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
    document.removeEventListener('keydown', onEsc);
    if (typeof onClose === 'function') {
      onClose();
    }
  };

  const onEsc = (e) => {
    if (e.key === 'Escape') close();
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-modal-close]')) {
      close();
    }
  });
  document.addEventListener('keydown', onEsc);

  root.appendChild(backdrop);
  if (typeof onMount === 'function') {
    onMount(backdrop, close);
  }
  return close;
}

export function confirmDialog({ title = 'Konfirmasi', message, confirmText = 'Ya, Lanjutkan', danger = false }) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (val) => {
      if (!resolved) {
        resolved = true;
        resolve(val);
      }
    };

    openModal({
      title,
      bodyHtml: `<p style="color:var(--text-secondary);line-height:1.6;">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-confirm-cancel>Batal</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm-ok>${escapeHtml(confirmText)}</button>
      `,
      onClose() {
        finish(false);
      },
      onMount(el, close) {
        el.querySelector('[data-confirm-cancel]').addEventListener('click', () => {
          finish(false);
          close();
        });
        el.querySelector('[data-confirm-ok]').addEventListener('click', () => {
          finish(true);
          close();
        });
      }
    });
  });
}
