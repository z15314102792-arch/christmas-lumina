import './styles.css';
import { ChristmasLuminaEngine } from './engine.js';
import { SHAPE_MODES } from './shapes.js';
import { Soundscape } from './audio.js';
import { HandGestureController } from './gestures.js';

const stage = document.getElementById('stage');
const modeTitle = document.getElementById('modeTitle');
const modeSub = document.getElementById('modeSub');
const modeDock = document.getElementById('modeDock');
const toastEl = document.getElementById('toast');
const chargeRing = document.getElementById('chargeRing');

const btnSound = document.getElementById('btnSound');
const btnGuide = document.getElementById('btnGuide');
const btnGuideClose = document.getElementById('btnGuideClose');
const guideModal = document.getElementById('guideModal');

const btnExplode = document.getElementById('btnExplode');
const btnFirework = document.getElementById('btnFirework');
const btnShow = document.getElementById('btnShow');
const btnHand = document.getElementById('btnHand');

const gestureHud = document.getElementById('gestureHud');
const gestureVideo = document.getElementById('gestureVideo');
const gestureCanvas = document.getElementById('gestureCanvas');
const gestureBadge = document.getElementById('gestureBadge');
const btnPrivacy = document.getElementById('btnPrivacy');

const engine = new ChristmasLuminaEngine(stage);
const sound = new Soundscape();

let toastTimer = null;
function showToast(msg, duration = 2600) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
  }, duration);
}

// Show opening hint once after opening assembly begins
setTimeout(() => {
  showToast('滑动转视角 · 长按蓄力放烟花 · 双击变身', 3600);
}, 1400);

function updateModeUI(mode, idx) {
  document.documentElement.style.setProperty('--accent', mode.accent);
  modeTitle.style.opacity = '0';
  modeTitle.style.transform = 'translateY(6px)';
  setTimeout(() => {
    modeTitle.textContent = mode.name;
    modeSub.textContent = mode.subtitle;
    modeTitle.style.opacity = '1';
    modeTitle.style.transform = 'translateY(0)';
  }, 150);

  modeDock.querySelectorAll('.mode-btn').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
}

function switchMode(idx, silent = false) {
  const nextIdx = ((idx % SHAPE_MODES.length) + SHAPE_MODES.length) % SHAPE_MODES.length;
  const mode = engine.setMode(nextIdx);
  updateModeUI(mode, nextIdx);
  btnExplode.classList.remove('active');
  if (!silent) {
    sound.playMorph();
    showToast(`✦ ${mode.name} · ${mode.subtitle}`, 1800);
  }
}

// ============================================================================
// Dock & Rail Buttons
// ============================================================================
modeDock.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-btn');
  if (!btn) return;
  stopDirectorShow(true);
  switchMode(Number(btn.dataset.mode));
});

btnSound.addEventListener('click', () => {
  const on = sound.toggle();
  btnSound.textContent = on ? '🔊' : '🔇';
  btnSound.classList.toggle('active', on);
  showToast(on ? '🎵 圣诞水晶八音盒已开启' : '🔇 已静音', 1600);
});

btnGuide.addEventListener('click', () => guideModal.classList.add('open'));
btnGuideClose.addEventListener('click', () => guideModal.classList.remove('open'));
guideModal.addEventListener('click', (e) => {
  if (e.target === guideModal) guideModal.classList.remove('open');
});

btnExplode.addEventListener('click', () => {
  stopDirectorShow(true);
  const exploded = engine.toggleExplode();
  btnExplode.classList.toggle('active', exploded);
  sound.playSwish(exploded);
  showToast(exploded ? '🌌 空间解构 · 漫天星河' : '✨ 引力聚拢 · 形态重组', 1800);
});

btnFirework.addEventListener('click', () => {
  engine.triggerMeteorBlizzard();
  sound.playFirework();
  showToast('🌠 圣诞流星雨 & 极光烟花！', 2000);
});

// ============================================================================
// Automatic Cinematic Director Show Mode
// ============================================================================
let directorActive = false;
let directorTimer = null;
let directorStep = 0;

function runDirectorStep() {
  if (!directorActive) return;
  const action = directorStep % 7;
  if (action === 0) {
    switchMode(0);
  } else if (action === 1) {
    engine.setExplode(1.0);
    btnExplode.classList.add('active');
    sound.playSwish(true);
    showToast('🎬 巡演 · 星尘解构', 2000);
  } else if (action === 2) {
    switchMode(1);
    engine.spawnFirework();
    sound.playFirework();
  } else if (action === 3) {
    switchMode(2);
    engine.triggerMeteorBlizzard();
  } else if (action === 4) {
    switchMode(3);
  } else if (action === 5) {
    switchMode(4);
    engine.spawnFirework();
    sound.playFirework();
  } else {
    engine.triggerMeteorBlizzard();
    sound.playFirework();
  }
  directorStep++;
  directorTimer = setTimeout(runDirectorStep, 4600);
}

function stopDirectorShow(silent = false) {
  if (!directorActive) return;
  directorActive = false;
  if (directorTimer) clearTimeout(directorTimer);
  btnShow.classList.remove('active');
  if (!silent) showToast('已退出巡演，自由操控中', 1400);
}

btnShow.addEventListener('click', () => {
  if (directorActive) {
    stopDirectorShow();
  } else {
    directorActive = true;
    directorStep = (engine.modeIndex + 1) % 7;
    btnShow.classList.add('active');
    showToast('🎬 导演巡演已开启 · 自动演绎 5 大形态', 2200);
    runDirectorStep();
  }
});

// ============================================================================
// Optional AI Hand Gesture Controller
// ============================================================================
const handCtrl = new HandGestureController({
  onStatus(msg) {
    gestureBadge.textContent = msg.slice(0, 14);
    showToast(msg, 2400);
  },
  onBadge(text) {
    gestureBadge.textContent = text;
  },
  onError(msg) {
    gestureHud.classList.remove('visible');
    btnHand.classList.remove('active');
    showToast(msg, 3000);
  },
  onStop() {
    gestureHud.classList.remove('visible');
    btnHand.classList.remove('active');
  },
  onHandMove(dx, dy) {
    engine.rotateBy(-dx * 4.2, dy * 2.2);
  },
  onOpenPalm() {
    if (engine.targetExplode < 0.85) {
      engine.setExplode(1.0);
      btnExplode.classList.add('active');
      sound.playSwish(true);
    }
    gestureBadge.textContent = '🖐️ 张掌 · 爆散星河';
  },
  onFist() {
    if (engine.targetExplode > 0.15) {
      engine.setExplode(0.0);
      btnExplode.classList.remove('active');
      sound.playSwish(false);
    }
    gestureBadge.textContent = '✊ 握拳 · 聚拢成形';
  },
  onNextShape(label) {
    switchMode(engine.modeIndex + 1);
    gestureBadge.textContent = label || '✌️ 下一形态';
  },
  onPrevShape(label) {
    switchMode(engine.modeIndex - 1);
    gestureBadge.textContent = label || '🤟 上一形态';
  },
  onPinch() {
    engine.spawnFirework();
    sound.playFirework();
    gestureBadge.textContent = '👌 捏合 · 绽放烟花';
  },
});

btnHand.addEventListener('click', async () => {
  stopDirectorShow(true);
  if (handCtrl.active) {
    handCtrl.stop();
    showToast('已关闭隔空手势', 1500);
    return;
  }
  btnHand.classList.add('active');
  gestureHud.classList.add('visible');
  await handCtrl.toggle(gestureVideo, gestureCanvas);
});

btnPrivacy.addEventListener('click', () => {
  const on = handCtrl.togglePrivacy();
  btnPrivacy.classList.toggle('active', on);
  btnPrivacy.textContent = on ? '🔒 纯骨架打码：开' : '🔓 原画预览：开';
  showToast(on ? '🔒 背景已全模糊打码，仅显示手部骨架' : '🔓 已切换为清晰摄像头原画', 2000);
});

// ============================================================================
// Multi-Touch, Long-Press Charge Vortex, Double-Tap Morph, Pinch Explode
// ============================================================================
const activePointers = new Map();
let isDragging = false;
let dragMoved = 0;
let lastX = 0;
let lastY = 0;
let lastTapTime = 0;
let pinchStartDist = 0;
let pinchStartExplode = 0;

// Hold-to-charge state
let holdTimer = null;
let isCharging = false;
let chargeStart = 0;
let chargeClientX = 0;
let chargeClientY = 0;
let chargeAnimRaf = null;
let lastChargePing = 0;

function cancelCharge(releaseBurst = false) {
  if (holdTimer) {
    clearTimeout(holdTimer);
    holdTimer = null;
  }
  if (chargeAnimRaf) {
    cancelAnimationFrame(chargeAnimRaf);
    chargeAnimRaf = null;
  }
  chargeRing.style.opacity = '0';

  if (isCharging) {
    const elapsed = (performance.now() - chargeStart) / 1000;
    const power = Math.min(1.25, 0.55 + elapsed * 0.75);
    isCharging = false;
    if (releaseBurst) {
      engine.releaseChargeBurst(chargeClientX, chargeClientY, power);
      sound.playFirework();
      if (navigator.vibrate) navigator.vibrate([20, 30, 40]);
      showToast('🎆 蓄力释放 · 极光烟花爆发！', 1800);
    } else {
      engine.targetAttract = 0;
    }
  }
}

function startChargeLoop() {
  if (!isCharging) return;
  const elapsed = (performance.now() - chargeStart) / 1000;
  const progress = Math.min(1.0, elapsed / 1.35);
  engine.setChargePoint(chargeClientX, chargeClientY, 0.25 + progress * 0.75);

  // Shrink and intensify golden ring under fingertip
  const scale = 1.25 - progress * 0.62;
  chargeRing.style.left = `${chargeClientX}px`;
  chargeRing.style.top = `${chargeClientY}px`;
  chargeRing.style.opacity = '1';
  chargeRing.style.transform = `scale(${scale.toFixed(3)})`;

  const now = performance.now();
  if (now - lastChargePing > 220) {
    lastChargePing = now;
    sound.playChargeTick(progress);
  }

  chargeAnimRaf = requestAnimationFrame(startChargeLoop);
}

stage.addEventListener('pointerdown', (e) => {
  requestMotionOnce();
  stopDirectorShow(true);

  stage.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 1) {
    isDragging = true;
    dragMoved = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    chargeClientX = e.clientX;
    chargeClientY = e.clientY;

    // Begin hold-to-charge if finger stays relatively still for 280ms
    holdTimer = setTimeout(() => {
      if (activePointers.size === 1 && dragMoved < 16) {
        isCharging = true;
        chargeStart = performance.now();
        if (navigator.vibrate) navigator.vibrate(14);
        startChargeLoop();
      }
    }, 280);
  } else if (activePointers.size === 2) {
    cancelCharge(false);
    isDragging = false;
    const pts = Array.from(activePointers.values());
    pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    pinchStartExplode = engine.targetExplode;
  }
});

stage.addEventListener('pointermove', (e) => {
  if (!activePointers.has(e.pointerId)) {
    // Desktop hover subtle magic trail
    if (e.pointerType === 'mouse' && Math.random() < 0.35) {
      engine.emitMagicTrail(e.clientX, e.clientY);
    }
    return;
  }

  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (activePointers.size === 1) {
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    dragMoved += Math.hypot(dx, dy);
    lastX = e.clientX;
    lastY = e.clientY;

    if (isCharging) {
      chargeClientX = e.clientX;
      chargeClientY = e.clientY;
      return;
    }

    if (dragMoved > 14 && holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }

    if (isDragging) {
      engine.rotateBy(-dx * 0.0075, dy * 0.0055);
      engine.emitMagicTrail(e.clientX, e.clientY);
    }
  } else if (activePointers.size === 2) {
    const pts = Array.from(activePointers.values());
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const deltaRatio = (dist - pinchStartDist) / Math.min(window.innerWidth, window.innerHeight);
    // Spread two fingers apart -> tear particles into starry galaxy; pinch together -> gather!
    const nextExplode = Math.max(0, Math.min(1, pinchStartExplode + deltaRatio * 2.4));
    engine.setExplode(nextExplode);
    btnExplode.classList.toggle('active', nextExplode > 0.45);
  }
});

function handlePointerEnd(e) {
  if (stage.hasPointerCapture?.(e.pointerId)) {
    stage.releasePointerCapture(e.pointerId);
  }
  activePointers.delete(e.pointerId);

  if (isCharging) {
    cancelCharge(true);
    isDragging = false;
    return;
  }

  if (holdTimer) {
    clearTimeout(holdTimer);
    holdTimer = null;
  }

  // Detect tap vs double-tap
  if (isDragging && dragMoved < 14 && activePointers.size === 0) {
    const now = performance.now();
    if (now - lastTapTime < 310) {
      lastTapTime = 0;
      switchMode(engine.modeIndex + 1);
      if (navigator.vibrate) navigator.vibrate(15);
    } else {
      lastTapTime = now;
      // Single tap emits a charming localized sparkle burst
      const worldPt = engine.screenToWorld(e.clientX, e.clientY);
      const scenePt = engine.worldGroup.localToWorld(worldPt.clone());
      engine.spawnFirework(scenePt, 85);
      sound.playFirework();
    }
  }

  if (activePointers.size === 0) {
    isDragging = false;
  }
}

stage.addEventListener('pointerup', handlePointerEnd);
stage.addEventListener('pointercancel', handlePointerEnd);

// Desktop mouse wheel smooth zoom
stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    engine.zoomBy(e.deltaY * 0.008);
  },
  { passive: false }
);

// ============================================================================
// Mobile Gyroscope 3D Parallax & Shake-to-Blizzard
// ============================================================================
let motionHooked = false;
let lastShakeTime = 0;

function attachMotionListeners() {
  if (motionHooked) return;
  motionHooked = true;

  window.addEventListener('deviceorientation', (e) => {
    if (e.gamma === null || e.beta === null) return;
    const nx = Math.max(-1, Math.min(1, e.gamma / 38));
    const ny = Math.max(-1, Math.min(1, (e.beta - 45) / 38));
    engine.setGyroTilt(nx, ny);
  });

  window.addEventListener('devicemotion', (e) => {
    const acc = e.accelerationIncludingGravity;
    if (!acc) return;
    const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
    const now = performance.now();
    if (mag > 23.5 && now - lastShakeTime > 1600) {
      lastShakeTime = now;
      engine.triggerMeteorBlizzard();
      sound.playFirework();
      if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
      showToast('❄️ 摇一摇触发 · 暴风雪与流星雨！', 2200);
    }
  });
}

function requestMotionOnce() {
  if (motionHooked) return;
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    DeviceMotionEvent.requestPermission()
      .then((res) => {
        if (res === 'granted') attachMotionListeners();
      })
      .catch(() => {});
  } else {
    attachMotionListeners();
  }
}
