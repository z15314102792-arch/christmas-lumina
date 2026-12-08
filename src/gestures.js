/**
 * Optional On-Demand AI Hand Gesture Controller (MediaPipe Tasks Vision)
 * - Aspect-ratio-correct Cover projection (zero squashing/distortion on portrait phones!)
 * - Pure Skeleton Privacy Mode (ON by default): entire background is blurred/veiled;
 *   ONLY the detected luminous 21-point hand skeleton & joint silhouette are shown.
 * - Full Gesture Suite:
 *   - Open Palm (5 fingers): Explode into starry galaxy
 *   - Fist (0 fingers): Gather into 3D shape
 *   - Victory (2 fingers) OR Quick Swipe Left: Next 3D shape
 *   - Three Fingers (3 fingers) OR Quick Swipe Right: Previous 3D shape
 *   - Pinch / OK: Burst Aurora Fireworks
 *   - Gentle Palm Move: 360° camera orbit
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
    this.privacyMode = true; // Pure-skeleton full-background blur ON by default!
    this.handLandmarker = null;
    this.stream = null;
    this.videoEl = null;
    this.canvasEl = null;
    this.ctx = null;

    // Tiny offscreen blur canvas for uniform privacy-safe background haze (zero face/room details)
    this.blurCanvas = document.createElement('canvas');
    this.blurCanvas.width = 14;
    this.blurCanvas.height = 18;
    this.blurCtx = this.blurCanvas.getContext('2d');

    this.rafId = null;
    this.lastVideoTime = -1;
    this.lastGesture = '';
    this.lastActionTime = 0;
    this.lastSwipeTime = 0;
    this.prevHandX = null;
    this.prevHandY = null;
    this.recentX = []; // Sliding history for crisp left/right swipe detection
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

    const proto = window.location.protocol;
    if (!window.isSecureContext || proto === 'file:' || proto === 'content:') {
      this.cb.onError?.('离线文件会被手机禁用摄像头，请打开 HTTPS 在线链接体验隔空控');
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
          width: { ideal: 360 },
          height: { ideal: 480 },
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
      this.recentX = [];
      this.cb.onStatus?.('隔空控就绪 · 左右挥手/比耶切形态');
      this._loop();
      return true;
    } catch (err) {
      this.loading = false;
      this.stop();
      let friendly = err?.message || '无法开启摄像头';
      if (err?.name === 'NotAllowedError' || /denied|permission/i.test(friendly)) {
        friendly = '摄像头权限被拒绝：请在手机浏览器设置中允许相机权限后重试';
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
      this.recentX = [];
      return;
    }

    const lm = result.landmarks[0];
    this._interpretHand(lm, nowMs);
  }

  /**
   * Computes exact object-fit:cover crop rectangle so portrait/landscape camera streams
   * NEVER stretch or distort, and maps hand landmarks identically!
   */
  _computeCoverRect(vw, vh, cw, ch) {
    const videoAspect = vw / Math.max(vh, 1);
    const canvasAspect = cw / Math.max(ch, 1);
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (videoAspect > canvasAspect) {
      // Video is wider than canvas -> crop left/right cleanly
      sw = vh * canvasAspect;
      sx = (vw - sw) * 0.5;
    } else {
      // Video is taller than canvas -> crop top/bottom cleanly
      sh = vw / canvasAspect;
      sy = (vh - sh) * 0.5;
    }
    return { sx, sy, sw, sh, vw, vh };
  }

  _drawPreview(result) {
    const cw = this.canvasEl.width;
    const ch = this.canvasEl.height;
    const vw = this.videoEl.videoWidth || 320;
    const vh = this.videoEl.videoHeight || 240;
    const ctx = this.ctx;

    const crop = this._computeCoverRect(vw, vh, cw, ch);
    ctx.clearRect(0, 0, cw, ch);

    if (this.privacyMode) {
      // Pure Privacy Blur: entire background uniformly dissolved into abstract dark frosted haze (NO face/room/finger-gap leakage!)
      this.blurCtx.save();
      this.blurCtx.scale(-1, 1);
      this.blurCtx.drawImage(
        this.videoEl,
        crop.sx, crop.sy, crop.sw, crop.sh,
        -this.blurCanvas.width, 0, this.blurCanvas.width, this.blurCanvas.height
      );
      this.blurCtx.restore();

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.filter = 'blur(8px)';
      ctx.globalAlpha = 0.45;
      ctx.drawImage(this.blurCanvas, -12, -12, cw + 24, ch + 24);
      ctx.filter = 'none';
      // Deep obsidian veil so ONLY the luminous cyber-skeleton shines cleanly
      ctx.fillStyle = 'rgba(4, 9, 20, 0.72)';
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
    } else {
      // Unmasked crisp aspect-correct mirrored camera feed
      ctx.save();
      ctx.scale(-1, 1);
      ctx.globalAlpha = 0.82;
      ctx.drawImage(this.videoEl, crop.sx, crop.sy, crop.sw, crop.sh, -cw, 0, cw, ch);
      ctx.restore();
    }

    if (!result.landmarks || result.landmarks.length === 0) return;

    const lm = result.landmarks[0];

    // Map normalized landmark (x, y) through identical mirrored cover crop -> zero distortion!
    const mapPt = (p) => {
      const px = ((p.x * vw - crop.sx) / crop.sw);
      const py = ((p.y * vh - crop.sy) / crop.sh);
      return [(1 - px) * cw, py * ch];
    };

    const pts = lm.map(mapPt);

    // Draw subtle glowing translucent palm fill so hand posture reads effortlessly in pure-skeleton mode
    const palmIndices = [0, 1, 5, 9, 13, 17];
    ctx.save();
    ctx.beginPath();
    palmIndices.forEach((idx, i) => {
      const [x, y] = pts[idx];
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 214, 102, 0.14)';
    ctx.fill();

    // Luminous cyber-gold hand bone connections with soft glow
    const connections = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [5, 9], [9, 10], [10, 11], [11, 12],
      [9, 13], [13, 14], [14, 15], [15, 16],
      [13, 17], [17, 18], [18, 19], [19, 20],
      [0, 17], [1, 5], [5, 9], [9, 13], [13, 17],
    ];

    ctx.shadowColor = 'rgba(255, 216, 108, 0.9)';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = 'rgba(255, 224, 132, 0.96)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (const [a, b] of connections) {
      ctx.beginPath();
      ctx.moveTo(pts[a][0], pts[a][1]);
      ctx.lineTo(pts[b][0], pts[b][1]);
      ctx.stroke();
    }

    // Highlighted joint nodes + brighter fingertip diamonds
    const tips = new Set([4, 8, 12, 16, 20]);
    pts.forEach(([x, y], idx) => {
      ctx.beginPath();
      ctx.arc(x, y, tips.has(idx) ? 3.8 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = tips.has(idx) ? '#ffffff' : '#ffe082';
      ctx.fill();
    });
    ctx.restore();
  }

  _interpretHand(lm, nowMs) {
    const dist = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);

    const scale = Math.max(dist(0, 9), 0.08);
    const indexExt = dist(8, 0) / scale > 1.52;
    const middleExt = dist(12, 0) / scale > 1.52;
    const ringExt = dist(16, 0) / scale > 1.44;
    const pinkyExt = dist(20, 0) / scale > 1.34;
    const pinchDist = dist(4, 8) / scale;

    const palmX = 1 - lm[9].x;
    const palmY = lm[9].y;

    // Track 260ms horizontal movement window for natural Air-Swipe Next / Prev switching!
    this.recentX.push({ x: palmX, t: nowMs });
    while (this.recentX.length > 0 && nowMs - this.recentX[0].t > 260) {
      this.recentX.shift();
    }

    let swiped = false;
    if (this.recentX.length >= 4 && nowMs - this.lastSwipeTime > 1050) {
      const first = this.recentX[0];
      const deltaX = palmX - first.x;
      if (deltaX < -0.26) {
        // Quick wave left -> Next shape
        this.lastSwipeTime = nowMs;
        this.recentX = [];
        swiped = true;
        this.cb.onNextShape?.('👋 左挥 · 下一形态');
      } else if (deltaX > 0.26) {
        // Quick wave right -> Previous shape
        this.lastSwipeTime = nowMs;
        this.recentX = [];
        swiped = true;
        this.cb.onPrevShape?.('👋 右挥 · 上一形态');
      }
    }

    // Gentle hand motion rotates the 3D scene smoothly
    if (!swiped && this.prevHandX !== null) {
      const dx = palmX - this.prevHandX;
      const dy = palmY - this.prevHandY;
      if (Math.abs(dx) > 0.004 || Math.abs(dy) > 0.004) {
        this.cb.onHandMove?.(dx, dy);
      }
    }
    this.prevHandX = palmX;
    this.prevHandY = palmY;

    if (swiped) return;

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
    } else if (indexExt && middleExt && ringExt && !pinkyExt) {
      gesture = 'THREE';
    }

    if (gesture === 'OPEN_PALM') {
      this.cb.onOpenPalm?.();
    } else if (gesture === 'FIST') {
      this.cb.onFist?.();
    }

    if (gesture !== this.lastGesture || nowMs - this.lastActionTime > 1300) {
      if (gesture === 'VICTORY' && nowMs - this.lastActionTime > 1050) {
        this.lastActionTime = nowMs;
        this.cb.onNextShape?.('✌️ 比耶 · 下一形态');
      } else if (gesture === 'THREE' && nowMs - this.lastActionTime > 1050) {
        this.lastActionTime = nowMs;
        this.cb.onPrevShape?.('🤟 三指 · 上一形态');
      } else if (gesture === 'PINCH' && nowMs - this.lastActionTime > 850) {
        this.lastActionTime = nowMs;
        this.cb.onPinch?.();
      }
      this.lastGesture = gesture;
    }
  }
}
