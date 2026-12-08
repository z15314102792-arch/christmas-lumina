/**
 * Optional On-Demand AI Hand Gesture Controller (MediaPipe Tasks Vision)
 * Features toggleable Privacy Mosaic Mode (ON by default):
 * Heavily pixelates/masks person & background while keeping hand gestures crystal clear.
 */
const VISION_CDN_LIST = [
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs',
  'https://unpkg.com/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs',
];

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export class HandGestureController {
  constructor(callbacks) {
    this.cb = callbacks;
    this.active = false;
    this.loading = false;
    this.privacyMode = true; // Privacy mosaic ON by default!
    this.handLandmarker = null;
    this.stream = null;
    this.videoEl = null;
    this.canvasEl = null;
    this.ctx = null;
    this.mosaicCanvas = document.createElement('canvas');
    this.mosaicCanvas.width = 16;
    this.mosaicCanvas.height = 12;
    this.mosaicCtx = this.mosaicCanvas.getContext('2d');
    this.rafId = null;
    this.lastVideoTime = -1;
    this.lastGesture = '';
    this.lastActionTime = 0;
    this.prevHandX = null;
    this.prevHandY = null;
  }

  togglePrivacy() {
    this.privacyMode = !this.privacyMode;
    return this.privacyMode;
  }

  async toggle(videoEl, canvasEl) {
    if (this.active) {
      this.stop();
      return false;
    }
    if (this.loading) return false;

    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');

    // Check HTTPS / Secure Context before calling getUserMedia so mobile offline users get a clear guide!
    const proto = window.location.protocol;
    if (!window.isSecureContext || proto === 'file:' || proto === 'content:') {
      this.cb.onError?.(
        '离线文件会被手机禁用摄像头，请打开 HTTPS 在线链接体验隔空控'
      );
      return false;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.cb.onError?.('当前内置浏览器不支持摄像头，请点右上角用系统浏览器打开');
      return false;
    }

    this.loading = true;
    this.cb.onStatus?.('正在请求前置摄像头权限...');

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 320 },
          height: { ideal: 240 },
        },
        audio: false,
      });
      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      if (!this.handLandmarker) {
        this.cb.onStatus?.('加载 AI 手势识别模型中...');
        let visionMod = null;
        for (const url of VISION_CDN_LIST) {
          try {
            visionMod = await import(/* @vite-ignore */ url);
            if (visionMod) break;
          } catch (_) {
            // Try fallback CDN
          }
        }
        if (!visionMod) {
          throw new Error('手势模型下载超时，请稍后重试（触屏手法不受影响）');
        }
        const { FilesetResolver, HandLandmarker } = visionMod;
        const fileset = await FilesetResolver.forVisionTasks(WASM_CDN);
        this.handLandmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
        });
      }

      this.active = true;
      this.loading = false;
      this.prevHandX = null;
      this.prevHandY = null;
      this.cb.onStatus?.('隔空控已就绪 · 隐私打码已开启');
      this._loop();
      return true;
    } catch (err) {
      this.loading = false;
      this.stop();
      let friendly = err?.message || '无法开启摄像头';
      if (err?.name === 'NotAllowedError' || /denied|permission/i.test(friendly)) {
        friendly = '摄像头权限被拒绝：请在手机浏览器地址栏/设置中允许相机权限后重试';
      } else if (err?.name === 'NotFoundError') {
        friendly = '未检测到可用摄像头设备';
      }
      this.cb.onError?.(friendly);
      return false;
    }
  }

  stop() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.cb.onStop?.();
  }

  _loop() {
    if (!this.active) return;
    this.rafId = requestAnimationFrame(() => this._loop());

    if (!this.videoEl || this.videoEl.readyState < 2 || !this.handLandmarker) return;

    const nowMs = performance.now();
    if (this.videoEl.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.videoEl.currentTime;

    const result = this.handLandmarker.detectForVideo(this.videoEl, nowMs);
    this._drawPreview(result);

    if (!result.landmarks || result.landmarks.length === 0) {
      this.prevHandX = null;
      this.prevHandY = null;
      return;
    }

    const lm = result.landmarks[0];
    this._interpretHand(lm, nowMs);
  }

  _drawPreview(result) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    const hasHand = result.landmarks && result.landmarks.length > 0;
    const lm = hasHand ? result.landmarks[0] : null;

    if (this.privacyMode) {
      // 1. Heavily pixelate entire person & room (16x12 mosaic blocks) + dark veil -> 100% hides face!
      this.mosaicCtx.save();
      this.mosaicCtx.scale(-1, 1);
      this.mosaicCtx.drawImage(this.videoEl, -16, 0, 16, 12);
      this.mosaicCtx.restore();

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.55;
      ctx.drawImage(this.mosaicCanvas, 0, 0, w, h);
      ctx.fillStyle = 'rgba(4, 8, 18, 0.58)';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();

      // 2. If a hand is detected, reveal ONLY the hand region cleanly inside a soft glowing mask!
      if (lm) {
        let minX = 1, maxX = 0, minY = 1, maxY = 0;
        for (const p of lm) {
          const mx = 1 - p.x;
          if (mx < minX) minX = mx;
          if (mx > maxX) maxX = mx;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const pad = 0.06;
        const rx = Math.max(0, (minX - pad) * w);
        const ry = Math.max(0, (minY - pad) * h);
        const rw = Math.min(w - rx, (maxX - minX + pad * 2) * w);
        const rh = Math.min(h - ry, (maxY - minY + pad * 2) * h);

        const drawBox = () => {
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(rx, ry, rw, rh, 10);
          } else {
            ctx.rect(rx, ry, rw, rh);
          }
        };

        ctx.save();
        drawBox();
        ctx.clip();
        ctx.scale(-1, 1);
        ctx.globalAlpha = 0.85;
        ctx.drawImage(this.videoEl, -w, 0, w, h);
        ctx.restore();

        // Delicate gold halo frame around the unmasked hand
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 224, 130, 0.55)';
        ctx.lineWidth = 1.2;
        drawBox();
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // Unmasked clear mirrored camera preview
      ctx.save();
      ctx.scale(-1, 1);
      ctx.globalAlpha = 0.72;
      ctx.drawImage(this.videoEl, -w, 0, w, h);
      ctx.restore();
    }

    if (!lm) return;

    const connections = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [5, 9], [9, 10], [10, 11], [11, 12],
      [9, 13], [13, 14], [14, 15], [15, 16],
      [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
    ];

    ctx.strokeStyle = 'rgba(255, 222, 122, 0.95)';
    ctx.lineWidth = 1.8;
    for (const [a, b] of connections) {
      ctx.beginPath();
      ctx.moveTo((1 - lm[a].x) * w, lm[a].y * h);
      ctx.lineTo((1 - lm[b].x) * w, lm[b].y * h);
      ctx.stroke();
    }

    ctx.fillStyle = '#fff8dc';
    for (const p of lm) {
      ctx.beginPath();
      ctx.arc((1 - p.x) * w, p.y * h, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _interpretHand(lm, nowMs) {
    const dist = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);

    const scale = Math.max(dist(0, 9), 0.08);
    const indexExt = dist(8, 0) / scale > 1.55;
    const middleExt = dist(12, 0) / scale > 1.55;
    const ringExt = dist(16, 0) / scale > 1.45;
    const pinkyExt = dist(20, 0) / scale > 1.35;
    const pinchDist = dist(4, 8) / scale;

    const palmX = 1 - lm[9].x;
    const palmY = lm[9].y;
    if (this.prevHandX !== null) {
      const dx = palmX - this.prevHandX;
      const dy = palmY - this.prevHandY;
      if (Math.abs(dx) > 0.004 || Math.abs(dy) > 0.004) {
        this.cb.onHandMove?.(dx, dy);
      }
    }
    this.prevHandX = palmX;
    this.prevHandY = palmY;

    const extCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;

    let gesture = 'MOVE';
    if (pinchDist < 0.36 && middleExt && ringExt) {
      gesture = 'PINCH';
    } else if (extCount >= 4) {
      gesture = 'OPEN_PALM';
    } else if (extCount === 0) {
      gesture = 'FIST';
    } else if (indexExt && middleExt && !ringExt && !pinkyExt) {
      gesture = 'VICTORY';
    }

    if (gesture === 'OPEN_PALM') {
      this.cb.onOpenPalm?.();
    } else if (gesture === 'FIST') {
      this.cb.onFist?.();
    }

    if (gesture !== this.lastGesture || nowMs - this.lastActionTime > 1250) {
      if (gesture === 'VICTORY' && nowMs - this.lastActionTime > 1100) {
        this.lastActionTime = nowMs;
        this.cb.onVictory?.();
      } else if (gesture === 'PINCH' && nowMs - this.lastActionTime > 850) {
        this.lastActionTime = nowMs;
        this.cb.onPinch?.();
      }
      this.lastGesture = gesture;
    }
  }
}
