/**
 * Optional On-Demand AI Hand Gesture Controller (MediaPipe Tasks Vision)
 * Loaded lazily ONLY when the user taps the "隔空手势" button, keeping initial load blazing fast.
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
    this.handLandmarker = null;
    this.stream = null;
    this.videoEl = null;
    this.canvasEl = null;
    this.ctx = null;
    this.rafId = null;
    this.lastVideoTime = -1;
    this.lastGesture = '';
    this.lastActionTime = 0;
    this.prevHandX = null;
    this.prevHandY = null;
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
    this.loading = true;
    this.cb.onStatus?.('正在唤醒隔空手势引擎...');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('当前浏览器不支持摄像头访问，请使用 HTTPS 手机浏览器打开');
      }

      // 1. Request front camera first so user sees immediate feedback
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

      // 2. Lazy-load MediaPipe HandLandmarker
      if (!this.handLandmarker) {
        this.cb.onStatus?.('加载 AI 手势模型中...');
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
          throw new Error('手势模型 CDN 加载失败（可继续畅玩触屏手法）');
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
      this.cb.onStatus?.('隔空手势就绪 · 张掌爆星河 / 握拳聚树');
      this._loop();
      return true;
    } catch (err) {
      this.loading = false;
      this.stop();
      this.cb.onError?.(err?.message || '无法开启隔空手势，已保持触屏模式');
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
    this.ctx.clearRect(0, 0, w, h);

    // Mirrored faint camera feed
    this.ctx.save();
    this.ctx.scale(-1, 1);
    this.ctx.globalAlpha = 0.35;
    this.ctx.drawImage(this.videoEl, -w, 0, w, h);
    this.ctx.restore();

    if (!result.landmarks || result.landmarks.length === 0) return;

    const lm = result.landmarks[0];
    const connections = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [5, 9], [9, 10], [10, 11], [11, 12],
      [9, 13], [13, 14], [14, 15], [15, 16],
      [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
    ];

    this.ctx.strokeStyle = 'rgba(255, 218, 128, 0.85)';
    this.ctx.lineWidth = 1.6;
    for (const [a, b] of connections) {
      this.ctx.beginPath();
      this.ctx.moveTo((1 - lm[a].x) * w, lm[a].y * h);
      this.ctx.lineTo((1 - lm[b].x) * w, lm[b].y * h);
      this.ctx.stroke();
    }

    this.ctx.fillStyle = '#fff5cc';
    for (const p of lm) {
      this.ctx.beginPath();
      this.ctx.arc((1 - p.x) * w, p.y * h, 2.2, 0, Math.PI * 2);
      this.ctx.fill();
    }
  }

  _interpretHand(lm, nowMs) {
    const dist = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);

    // Wrist = 0, Middle MCP = 9 (hand scale reference)
    const scale = Math.max(dist(0, 9), 0.08);
    const indexExt = dist(8, 0) / scale > 1.55;
    const middleExt = dist(12, 0) / scale > 1.55;
    const ringExt = dist(16, 0) / scale > 1.45;
    const pinkyExt = dist(20, 0) / scale > 1.35;
    const pinchDist = dist(4, 8) / scale;

    // Palm center mirrored X/Y for smooth aerial camera orbit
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

    // Continuous openness mapping for buttery explosion feel
    if (gesture === 'OPEN_PALM') {
      this.cb.onOpenPalm?.();
    } else if (gesture === 'FIST') {
      this.cb.onFist?.();
    }

    // Discrete cooldown actions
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
