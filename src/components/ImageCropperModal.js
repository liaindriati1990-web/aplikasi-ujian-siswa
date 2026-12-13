/**
 * ImageCropperModal.js
 * Modal Crop Manual Interaktif dengan Canvas & Pointer Events:
 * - Rasio terkunci 1:1 (Logo Instansi & Logo Sekolah)
 * - Rasio terkunci 8,5 cm x 5,5 cm Lanskap (Background Kartu Depan & Belakang)
 * - Rasio 16:9 (Background Halaman Landing) & 3:4 (Pas Foto)
 * - Mendukung geser area crop, resize 4 sudut manual, zoom, dan rotasi 90°.
 */

import { openModal } from './Modal.js';
import { escapeHtml } from '../utils/dom.js';

export function openImageCropperModal({ spec, initialFile = null, onSave }) {
  const bodyHtml = `
    <div class="cropper-layout">
      <div>
        <div class="toolbar" style="margin-bottom:10px;">
          <label class="btn btn-soft btn-sm" style="cursor:pointer;">
            Pilih Berkas Gambar
            <input type="file" accept="image/*" id="crop-file-input" style="display:none;" />
          </label>
          <div class="toolbar-group">
            <button type="button" class="btn btn-secondary btn-sm" id="crop-rot-left">Putar -90°</button>
            <button type="button" class="btn btn-secondary btn-sm" id="crop-rot-right">Putar +90°</button>
            <button type="button" class="btn btn-secondary btn-sm" id="crop-reset-btn">Atur Ulang</button>
          </div>
        </div>

        <div class="cropper-stage-wrap">
          <canvas id="crop-stage-canvas" class="cropper-canvas" width="560" height="370"></canvas>
          <div style="width:100%;display:flex;align-items:center;gap:12px;color:#e2e8f0;font-size:12px;">
            <span>Perbesaran</span>
            <input type="range" id="crop-zoom-range" min="1" max="3.5" step="0.05" value="1" style="flex:1;" />
            <span id="crop-zoom-label">1.00x</span>
          </div>
          <div style="font-size:11.5px;color:#94a3b8;text-align:center;">
            Geser kotak biru untuk memindahkan bidang potong, atau tarik titik sudut untuk menyesuaikan ukuran (${escapeHtml(spec.ratioLabel)}).
          </div>
        </div>
      </div>

      <div class="cropper-preview-box">
        <div>
          <div style="font-weight:700;font-size:13px;">Ketentuan Pemotongan</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${escapeHtml(spec.subtitle)}</div>
        </div>
        <div class="badge badge-theme" style="align-self:flex-start;">
          Rasio: ${escapeHtml(spec.ratioLabel)}
        </div>
        <div style="font-size:12px;color:var(--text-secondary);">
          Resolusi Keluaran: <strong>${spec.outputWidth} × ${spec.outputHeight} piksel</strong>
        </div>

        <div style="border-top:1px solid var(--border-color);padding-top:10px;">
          <div style="font-size:12px;font-weight:700;margin-bottom:6px;">Pratinjau Hasil</div>
          <div style="background:#fff;border:1px solid var(--border-strong);border-radius:10px;padding:8px;display:flex;align-items:center;justify-content:center;">
            <canvas id="crop-preview-canvas" style="max-width:100%;max-height:170px;border-radius:6px;background:repeating-conic-gradient(#f1f5f9 0% 25%, #ffffff 0% 50%) 50% / 14px 14px;"></canvas>
          </div>
        </div>
      </div>
    </div>
  `;

  const footerHtml = `
    <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
    <button type="button" class="btn btn-primary" id="crop-save-btn" disabled>Simpan Hasil Crop</button>
  `;

  openModal({
    title: spec.title,
    size: 'xl',
    bodyHtml,
    footerHtml,
    onMount(modalEl, close) {
      const stage = modalEl.querySelector('#crop-stage-canvas');
      const ctx = stage.getContext('2d');
      const previewCanvas = modalEl.querySelector('#crop-preview-canvas');
      const previewCtx = previewCanvas.getContext('2d');
      const fileInput = modalEl.querySelector('#crop-file-input');
      const zoomRange = modalEl.querySelector('#crop-zoom-range');
      const zoomLabel = modalEl.querySelector('#crop-zoom-label');
      const saveBtn = modalEl.querySelector('#crop-save-btn');

      previewCanvas.width = Math.min(220, spec.outputWidth);
      previewCanvas.height = Math.round(previewCanvas.width / spec.aspectRatio);

      let sourceImg = null;
      let rotatedCanvas = null;
      let rotation = 0;
      let zoom = 1;
      let panX = 0;
      let panY = 0;

      // Base display rect of image on stage
      let imgRect = { x: 0, y: 0, w: 0, h: 0 };
      // Crop box in stage coordinates
      let cropBox = { x: 80, y: 40, w: 200, h: Math.round(200 / spec.aspectRatio) };
      let dragMode = null; // 'move-crop' | 'tl' | 'tr' | 'bl' | 'br' | 'pan-image'
      let dragStart = { x: 0, y: 0, box: null, panX: 0, panY: 0 };

      function rebuildRotatedCanvas() {
        if (!sourceImg) return;
        const off = document.createElement('canvas');
        const swap = rotation % 180 !== 0;
        off.width = swap ? sourceImg.height : sourceImg.width;
        off.height = swap ? sourceImg.width : sourceImg.height;
        const octx = off.getContext('2d');
        octx.translate(off.width / 2, off.height / 2);
        octx.rotate((rotation * Math.PI) / 180);
        octx.drawImage(sourceImg, -sourceImg.width / 2, -sourceImg.height / 2);
        rotatedCanvas = off;
      }

      function resetViewAndCrop() {
        if (!rotatedCanvas) return;
        zoom = 1;
        panX = 0;
        panY = 0;
        zoomRange.value = '1';
        zoomLabel.textContent = '1.00x';

        const pad = 28;
        const availW = stage.width - pad * 2;
        const availH = stage.height - pad * 2;
        let w = availW;
        let h = w / spec.aspectRatio;
        if (h > availH) {
          h = availH;
          w = h * spec.aspectRatio;
        }
        cropBox = {
          x: (stage.width - w) / 2,
          y: (stage.height - h) / 2,
          w,
          h
        };
        drawAll();
      }

      function computeImgRect() {
        if (!rotatedCanvas) return;
        const scale = Math.min(stage.width / rotatedCanvas.width, stage.height / rotatedCanvas.height) * zoom;
        const w = rotatedCanvas.width * scale;
        const h = rotatedCanvas.height * scale;
        imgRect = {
          x: (stage.width - w) / 2 + panX,
          y: (stage.height - h) / 2 + panY,
          w,
          h,
          scale
        };
      }

      function clampCropBox(box) {
        const minW = 50;
        const minH = minW / spec.aspectRatio;
        let w = Math.max(minW, Math.min(stage.width - 12, box.w));
        let h = w / spec.aspectRatio;
        if (h > stage.height - 12) {
          h = stage.height - 12;
          w = h * spec.aspectRatio;
        }
        if (h < minH) {
          h = minH;
          w = h * spec.aspectRatio;
        }
        const x = Math.max(6, Math.min(stage.width - w - 6, box.x));
        const y = Math.max(6, Math.min(stage.height - h - 6, box.y));
        return { x, y, w, h };
      }

      function renderCropToCanvas(targetCanvas) {
        if (!rotatedCanvas) return;
        const tctx = targetCanvas.getContext('2d');
        tctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);

        if (spec.mimeType === 'image/jpeg') {
          tctx.fillStyle = '#ffffff';
          tctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
        }

        const sx = (cropBox.x - imgRect.x) / imgRect.scale;
        const sy = (cropBox.y - imgRect.y) / imgRect.scale;
        const sw = cropBox.w / imgRect.scale;
        const sh = cropBox.h / imgRect.scale;

        tctx.drawImage(
          rotatedCanvas,
          sx, sy, sw, sh,
          0, 0, targetCanvas.width, targetCanvas.height
        );
      }

      function drawAll() {
        ctx.clearRect(0, 0, stage.width, stage.height);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, stage.width, stage.height);

        if (!rotatedCanvas) {
          ctx.fillStyle = '#94a3b8';
          ctx.font = '600 14px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('Pilih file gambar untuk mulai crop manual', stage.width / 2, stage.height / 2);
          return;
        }

        computeImgRect();
        ctx.drawImage(rotatedCanvas, imgRect.x, imgRect.y, imgRect.w, imgRect.h);

        // Dark overlay outside crop box
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
        ctx.beginPath();
        ctx.rect(0, 0, stage.width, stage.height);
        ctx.rect(cropBox.x, cropBox.y, cropBox.w, cropBox.h);
        ctx.fill('evenodd');
        ctx.restore();

        // Crop box border
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.strokeRect(cropBox.x, cropBox.y, cropBox.w, cropBox.h);

        // Rule of thirds grid
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1;
        for (let i = 1; i <= 2; i++) {
          const vx = cropBox.x + (cropBox.w * i) / 3;
          const hy = cropBox.y + (cropBox.h * i) / 3;
          ctx.beginPath();
          ctx.moveTo(vx, cropBox.y);
          ctx.lineTo(vx, cropBox.y + cropBox.h);
          ctx.moveTo(cropBox.x, hy);
          ctx.lineTo(cropBox.x + cropBox.w, hy);
          ctx.stroke();
        }

        // Safe guide overlay for card front/back or square logo
        if (spec.guideType === 'card-front' || spec.guideType === 'card-back') {
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
          ctx.strokeRect(cropBox.x + 10, cropBox.y + 10, Math.max(10, cropBox.w - 20), Math.max(10, cropBox.h - 20));
          ctx.setLineDash([]);
        } else if (spec.guideType === 'square') {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.beginPath();
          ctx.arc(cropBox.x + cropBox.w / 2, cropBox.y + cropBox.h / 2, Math.min(cropBox.w, cropBox.h) / 2 - 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();

        // 4 corner handles
        const corners = [
          { x: cropBox.x, y: cropBox.y },
          { x: cropBox.x + cropBox.w, y: cropBox.y },
          { x: cropBox.x, y: cropBox.y + cropBox.h },
          { x: cropBox.x + cropBox.w, y: cropBox.y + cropBox.h }
        ];
        corners.forEach(pt => {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });

        renderCropToCanvas(previewCanvas);
      }

      function getCanvasPoint(evt) {
        const rect = stage.getBoundingClientRect();
        return {
          x: ((evt.clientX - rect.left) * stage.width) / rect.width,
          y: ((evt.clientY - rect.top) * stage.height) / rect.height
        };
      }

      function hitCorner(pt) {
        const hitDist = 14;
        const corners = [
          { key: 'tl', x: cropBox.x, y: cropBox.y },
          { key: 'tr', x: cropBox.x + cropBox.w, y: cropBox.y },
          { key: 'bl', x: cropBox.x, y: cropBox.y + cropBox.h },
          { key: 'br', x: cropBox.x + cropBox.w, y: cropBox.y + cropBox.h }
        ];
        for (const c of corners) {
          if (Math.hypot(pt.x - c.x, pt.y - c.y) <= hitDist) return c.key;
        }
        return null;
      }

      stage.addEventListener('pointerdown', (e) => {
        if (!rotatedCanvas) return;
        const pt = getCanvasPoint(e);
        const corner = hitCorner(pt);
        stage.setPointerCapture(e.pointerId);

        if (corner) {
          dragMode = corner;
        } else if (
          pt.x >= cropBox.x && pt.x <= cropBox.x + cropBox.w &&
          pt.y >= cropBox.y && pt.y <= cropBox.y + cropBox.h
        ) {
          dragMode = 'move-crop';
        } else {
          dragMode = 'pan-image';
        }
        dragStart = { x: pt.x, y: pt.y, box: { ...cropBox }, panX, panY };
      });

      stage.addEventListener('pointermove', (e) => {
        if (!dragMode || !rotatedCanvas) return;
        const pt = getCanvasPoint(e);
        const dx = pt.x - dragStart.x;
        const dy = pt.y - dragStart.y;
        const b = dragStart.box;

        if (dragMode === 'move-crop') {
          cropBox = clampCropBox({ ...b, x: b.x + dx, y: b.y + dy });
        } else if (dragMode === 'pan-image') {
          panX = dragStart.panX + dx;
          panY = dragStart.panY + dy;
        } else if (dragMode === 'br') {
          const newW = Math.max(50, b.w + dx);
          cropBox = clampCropBox({ x: b.x, y: b.y, w: newW, h: newW / spec.aspectRatio });
        } else if (dragMode === 'tr') {
          const newW = Math.max(50, b.w + dx);
          const newH = newW / spec.aspectRatio;
          cropBox = clampCropBox({ x: b.x, y: b.y + (b.h - newH), w: newW, h: newH });
        } else if (dragMode === 'bl') {
          const newW = Math.max(50, b.w - dx);
          cropBox = clampCropBox({ x: b.x + (b.w - newW), y: b.y, w: newW, h: newW / spec.aspectRatio });
        } else if (dragMode === 'tl') {
          const newW = Math.max(50, b.w - dx);
          const newH = newW / spec.aspectRatio;
          cropBox = clampCropBox({ x: b.x + (b.w - newW), y: b.y + (b.h - newH), w: newW, h: newH });
        }
        drawAll();
      });

      stage.addEventListener('pointerup', () => { dragMode = null; });
      stage.addEventListener('pointercancel', () => { dragMode = null; });

      stage.addEventListener('wheel', (e) => {
        if (!rotatedCanvas) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.1 : -0.1;
        zoom = Math.max(1, Math.min(3.5, zoom + delta));
        zoomRange.value = zoom.toFixed(2);
        zoomLabel.textContent = `${zoom.toFixed(2)}x`;
        drawAll();
      }, { passive: false });

      zoomRange.addEventListener('input', () => {
        zoom = Number(zoomRange.value);
        zoomLabel.textContent = `${zoom.toFixed(2)}x`;
        drawAll();
      });

      modalEl.querySelector('#crop-rot-left').addEventListener('click', () => {
        if (!sourceImg) return;
        rotation = (rotation + 270) % 360;
        rebuildRotatedCanvas();
        resetViewAndCrop();
      });

      modalEl.querySelector('#crop-rot-right').addEventListener('click', () => {
        if (!sourceImg) return;
        rotation = (rotation + 90) % 360;
        rebuildRotatedCanvas();
        resetViewAndCrop();
      });

      modalEl.querySelector('#crop-reset-btn').addEventListener('click', () => {
        rotation = 0;
        rebuildRotatedCanvas();
        resetViewAndCrop();
      });

      function loadFile(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            sourceImg = img;
            rotation = 0;
            rebuildRotatedCanvas();
            resetViewAndCrop();
            saveBtn.disabled = false;
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      }

      fileInput.addEventListener('change', (e) => {
        loadFile(e.target.files[0]);
      });

      saveBtn.addEventListener('click', () => {
        if (!rotatedCanvas) return;
        const outCanvas = document.createElement('canvas');
        outCanvas.width = spec.outputWidth;
        outCanvas.height = spec.outputHeight;
        renderCropToCanvas(outCanvas);
        const dataUrl = outCanvas.toDataURL(spec.mimeType, spec.quality);
        close();
        if (typeof onSave === 'function') onSave(dataUrl);
      });

      drawAll();
      if (initialFile) loadFile(initialFile);
    }
  });
}
