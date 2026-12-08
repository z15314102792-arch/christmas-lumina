/**
 * Optional On-Demand AI Hand Gesture Controller (MediaPipe Tasks Vision)
 *
 * Anti-Chatter Stability Engine (Dwell-to-Confirm + Single-Shot Edge Lock):
 * - Eliminates false triggers during hand transitions (e.g. fist -> open palm passing through 2/3 fingers).
 * - Requires holding a static gesture steadily for ~450-500ms (with a golden charge ring visual).
 * - Once triggered, that gesture is LOCKED until the user relaxes/changes pose or removes hand & re-enters!
 * - Only Pointing (1 finger) orbits the camera so holding poses never jitters the view.
 *
 * Gesture Map:
 * - 🖐️ Open Palm (hold 0.40s): Explode into starry galaxy
 * - ✊ Fist (hold 0.40s): Gather back into 3D shape
 * - ✌️ Victory (hold 0.50s): Next 3D shape (fires once, re-arm by relaxing or leaving frame)
 * - 🤟 Three Fingers (hold 0.50s): Previous 3D shape (fires once, re-arm by relaxing or leaving frame)
 * - 👌 Pinch / OK (hold 0.45s): Burst aurora fireworks (fires once)
 * - ☝️ Single Index Finger: Smooth 360° camera orbit
 */
const VISION_CDN_LIST = [
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs',
  'https://unpkg.com/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs',
];

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const GESTURE_CONFIG = {
  OPEN_PALM: { holdMs: 380, label: '🖐️ 张掌 · 爆散星河' },
  FIST: { holdMs: 380, label: '✊ 握拳 · 聚拢成形' },
  VICTORY: { holdMs: 500, label: '✌️ 比耶 · 下一形态' },
  THREE: { holdMs: 500, label: '🤟 三指 · 上一形态' },
  PINCH: { holdMs: 440, label: '👌 捏合 · 绽放烟花' },
};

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

    this.blurCanvas = document.createElement('canvas');
    this.blurCanvas.width = 14;
    this.blurCanvas.height = 18;
    this.blurCtx = this.blurCanvas.getContext('2d');

    this.rafId = null;
    this.lastVideoTime = -1;

    // Dwell-to-confirm & Single-Shot Edge-Lock state machine
    this.candidateGesture = 'NONE';
    this.candidateStartMs = 0;
    this.candidateProgress = 0; // 0..1 for visual ring
    this.missedFrames = 0; // brief 1-2 frame jitter tolerance

    this.lockedGesture = 'NONE'; // Currently latched gesture (will NOT re-trigger while held!)
    this.unlockReleaseStartMs = 0; // Requires clean release for 280ms to unlock same gesture
    this.globalCooldownUntil = 0; // Post-action cool-off so lowering hand never mis-fires
    this.triggerFlashUntil = 0;

    // Orbit tracking (separate trackers for 1-finger orbit vs post-confirm locked-pose orbit)
    this.prevPointerX = null;
    this.prevPointerY = null;
    this.prevLockedX = null;
    this.prevLockedY = null;
  }

  togglePrivacy() {
    this.privacyMode = !this.privacyMode;
    return this.privacyMode;
  }

  _resetStateMachine() {
    this.candidateGesture = 'NONE';
    this.candidateStartMs = 0;
    this.candidateProgress = 0;
    this.missedFrames = 0;
    this.lockedGesture = 'NONE';
    this.unlockReleaseStartMs = 0;
    this.prevPointerX = null;
    this.prevPointerY = null;
    this.prevLockedX = null;
    this.prevLockedY = null;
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
      this._resetStateMachine();
      this.cb.onStatus?.('定格手势半秒即触发 · 移出重置');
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
    this._resetStateMachine();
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

    if (!result.landmarks || result.landmarks.length === 0) {
      // Hand left frame -> immediately unlock & reset so re-entering cleanly triggers next gesture!
      if (this.lockedGesture !== 'NONE' || this.candidateGesture !== 'NONE') {
        this._resetStateMachine();
        this.cb.onBadge?.('请伸手定格姿势');
      }
      this._drawPreview(result, nowMs);
      return;
    }

    const lm = result.landmarks[0];
    this._processHand(lm, nowMs);
    this._drawPreview(result, nowMs);
  }

  _computeCoverRect(vw, vh, cw, ch) {
    const videoAspect = vw / Math.max(vh, 1);
    const canvasAspect = cw / Math.max(ch, 1);
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (videoAspect > canvasAspect) {
      sw = vh * canvasAspect;
      sx = (vw - sw) * 0.5;
    } else {
      sh = vw / canvasAspect;
      sy = (vh - sh) * 0.5;
    }
    return { sx, sy, sw, sh, vw, vh };
  }

  _drawPreview(result, nowMs) {
    const cw = this.canvasEl.width;
    const ch = this.canvasEl.height;
    const vw = this.videoEl.videoWidth || 320;
    const vh = this.videoEl.videoHeight || 240;
    const ctx = this.ctx;

    const crop = this._computeCoverRect(vw, vh, cw, ch);
    ctx.clearRect(0, 0, cw, ch);

    if (this.privacyMode) {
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
      ctx.fillStyle = 'rgba(4, 9, 20, 0.72)';
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
    } else {
      ctx.save();
      ctx.scale(-1, 1);
      ctx.globalAlpha = 0.82;
      ctx.drawImage(this.videoEl, crop.sx, crop.sy, crop.sw, crop.sh, -cw, 0, cw, ch);
      ctx.restore();
    }

    if (!result.landmarks || result.landmarks.length === 0) return;

    const lm = result.landmarks[0];
    const mapPt = (p) => {
      const px = (p.x * vw - crop.sx) / crop.sw;
      const py = (p.y * vh - crop.sy) / crop.sh;
      return [(1 - px) * cw, py * ch];
    };
    const pts = lm.map(mapPt);

    // Subtle palm fill
    const palmIndices = [0, 1, 5, 9, 13, 17];
    ctx.save();
    ctx.beginPath();
    palmIndices.forEach((idx, i) => {
      const [x, y] = pts[idx];
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    const isFlashing = nowMs < this.triggerFlashUntil;
    ctx.fillStyle = isFlashing ? 'rgba(110, 231, 183, 0.28)' : 'rgba(255, 214, 102, 0.14)';
    ctx.fill();

    // Cyber-gold (or emerald flash on confirm) skeleton connections
    const connections = [
      [0, 1], [1, 2], [2, 3], [3, 4],
      [0, 5], [5, 6], [6, 7], [7, 8],
      [5, 9], [9, 10], [10, 11], [11, 12],
      [9, 13], [13, 14], [14, 15], [15, 16],
      [13, 17], [17, 18], [18, 19], [19, 20],
      [0, 17], [1, 5], [5, 9], [9, 13], [13, 17],
    ];

    ctx.shadowColor = isFlashing ? 'rgba(52, 211, 153, 0.95)' : 'rgba(255, 216, 108, 0.9)';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = isFlashing ? 'rgba(167, 243, 208, 0.98)' : 'rgba(255, 224, 132, 0.96)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (const [a, b] of connections) {
      ctx.beginPath();
      ctx.moveTo(pts[a][0], pts[a][1]);
      ctx.lineTo(pts[b][0], pts[b][1]);
      ctx.stroke();
    }

    const tips = new Set([4, 8, 12, 16, 20]);
    pts.forEach(([x, y], idx) => {
      ctx.beginPath();
      ctx.arc(x, y, tips.has(idx) ? 3.8 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = tips.has(idx) ? '#ffffff' : '#ffe082';
      ctx.fill();
    });

    // Dwell-to-confirm golden progress arc centered over the palm (visual proof of intentional hold!)
    if (this.candidateProgress > 0.06 && this.candidateGesture !== 'NONE') {
      const [cx, cy] = pts[9];
      const radius = 26;
      ctx.shadowBlur = 10;
      ctx.shadowColor = 'rgba(255, 218, 115, 0.9)';
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(
        cx,
        cy,
        radius,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * this.candidateProgress
      );
      ctx.strokeStyle = '#ffe082';
      ctx.lineWidth = 3.6;
      ctx.stroke();
    }

    // Confirmed flash ring right after execution
    if (isFlashing) {
      const [cx, cy] = pts[9];
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, Math.PI * 2);
      ctx.strokeStyle = '#6ee7b7';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }

    ctx.restore();
  }

  _classifyPose(lm) {
    const dist = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y);
    const scale = Math.max(dist(0, 9), 0.08);

    // Tight, unambiguous thresholds to keep each pose cleanly separated from transition noise
    const indexExt = dist(8, 0) / scale > 1.58 && dist(8, 5) / scale > 0.72;
    const middleExt = dist(12, 0) / scale > 1.58 && dist(12, 9) / scale > 0.72;
    const ringExt = dist(16, 0) / scale > 1.48 && dist(16, 13) / scale > 0.65;
    const pinkyExt = dist(20, 0) / scale > 1.38 && dist(20, 17) / scale > 0.56;

    const indexCurled = dist(8, 0) / scale < 1.25;
    const middleCurled = dist(12, 0) / scale < 1.25;
    const ringCurled = dist(16, 0) / scale < 1.2;
    const pinkyCurled = dist(20, 0) / scale < 1.15;

    const pinchDist = dist(4, 8) / scale;

    if (pinchDist < 0.34 && middleExt && ringExt) {
      return 'PINCH';
    }
    if (indexExt && middleExt && ringExt && pinkyExt) {
      return 'OPEN_PALM';
    }
    if (indexCurled && middleCurled && ringCurled && pinkyCurled) {
      return 'FIST';
    }
    if (indexExt && middleExt && ringCurled && pinkyCurled) {
      return 'VICTORY';
    }
    if (indexExt && middleExt && ringExt && pinkyCurled) {
      return 'THREE';
    }
    if (indexExt && middleCurled && ringCurled && pinkyCurled) {
      return 'POINT';
    }
    return 'NEUTRAL';
  }

  _processHand(lm, nowMs) {
    const pose = this._classifyPose(lm);

    // 1. Dedicated Single-Finger Orbit Mode (☝️): smoothly rotate 3D camera without triggering actions
    if (pose === 'POINT') {
      const px = 1 - lm[8].x;
      const py = lm[8].y;
      if (this.prevPointerX !== null) {
        const dx = px - this.prevPointerX;
        const dy = py - this.prevPointerY;
        if (Math.abs(dx) > 0.003 || Math.abs(dy) > 0.003) {
          this.cb.onHandMove?.(dx, dy);
        }
      }
      this.prevPointerX = px;
      this.prevPointerY = py;
      this.candidateGesture = 'NONE';
      this.candidateProgress = 0;
      if (this.lockedGesture !== 'NONE') {
        this.lockedGesture = 'NONE';
      }
      this.cb.onBadge?.('☝️ 单指 · 移动转视角');
      return;
    }
    this.prevPointerX = null;
    this.prevPointerY = null;

    // 2. Unlock logic: if a gesture is currently latched, keep it locked until user cleanly leaves that pose for 260ms
    //    AND while holding the locked pose, moving the hand smoothly orbits the 3D camera!
    if (this.lockedGesture !== 'NONE') {
      if (pose === this.lockedGesture) {
        this.unlockReleaseStartMs = 0;
        this.candidateGesture = 'NONE';
        this.candidateProgress = 0;

        const hx = 1 - lm[9].x;
        const hy = lm[9].y;
        if (this.prevLockedX !== null) {
          const dx = hx - this.prevLockedX;
          const dy = hy - this.prevLockedY;
          if (Math.abs(dx) > 0.004 || Math.abs(dy) > 0.004) {
            this.cb.onHandMove?.(dx, dy);
          }
        }
        this.prevLockedX = hx;
        this.prevLockedY = hy;
        return; // Holding the same pose orbits smoothly and NEVER re-triggers!
      } else {
        this.prevLockedX = null;
        this.prevLockedY = null;
        if (this.unlockReleaseStartMs === 0) {
          this.unlockReleaseStartMs = nowMs;
        }
        if (nowMs - this.unlockReleaseStartMs < 260) {
          // Wait briefly to ensure release isn't a 1-frame detection flicker
          return;
        }
        // Cleanly unlocked! User changed pose or relaxed hand.
        this.lockedGesture = 'NONE';
        this.unlockReleaseStartMs = 0;
      }
    }

    // 3. Post-action global cooldown (gives user 650ms breathing room after a trigger)
    if (nowMs < this.globalCooldownUntil) {
      this.candidateGesture = 'NONE';
      this.candidateProgress = 0;
      return;
    }

    // 4. Neutral / transitional frame -> cancel any short dwell gracefully
    if (!GESTURE_CONFIG[pose]) {
      this.missedFrames++;
      if (this.missedFrames > 3) {
        this.candidateGesture = 'NONE';
        this.candidateProgress = 0;
        this.cb.onBadge?.('换姿势或定格半秒');
      }
      return;
    }

    // 5. Dwell-to-Confirm accumulation
    if (pose !== this.candidateGesture) {
      this.candidateGesture = pose;
      this.candidateStartMs = nowMs;
      this.candidateProgress = 0;
      this.missedFrames = 0;
      return;
    }

    this.missedFrames = 0;
    const cfg = GESTURE_CONFIG[pose];
    const elapsed = nowMs - this.candidateStartMs;
    this.candidateProgress = Math.min(1, elapsed / cfg.holdMs);

    if (this.candidateProgress < 1) {
      this.cb.onBadge?.(`定格蓄力 ${Math.round(this.candidateProgress * 100)}%`);
      return;
    }

    // 6. CONFIRMED! Execute ONCE, latch lockedGesture (keeping hand position ready for seamless post-lock orbit)
    this.lockedGesture = pose;
    this.unlockReleaseStartMs = 0;
    this.candidateGesture = 'NONE';
    this.candidateProgress = 0;
    this.globalCooldownUntil = nowMs + 650;
    this.triggerFlashUntil = nowMs + 420;
    this.prevLockedX = 1 - lm[9].x;
    this.prevLockedY = lm[9].y;

    this.cb.onBadge?.(cfg.label);

    if (pose === 'OPEN_PALM') {
      this.cb.onOpenPalm?.();
    } else if (pose === 'FIST') {
      this.cb.onFist?.();
    } else if (pose === 'VICTORY') {
      this.cb.onNextShape?.(cfg.label);
    } else if (pose === 'THREE') {
      this.cb.onPrevShape?.(cfg.label);
    } else if (pose === 'PINCH') {
      this.cb.onPinch?.();
    }
  }
}
