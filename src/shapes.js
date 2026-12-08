import * as THREE from 'three';

export const SHAPE_MODES = [
  {
    id: 'tree',
    name: '星穹圣树',
    subtitle: 'LUMINA TREE',
    accent: '#f5d07a',
    auroraA: '#0b443c',
    auroraB: '#d9a441',
    starScale: 1.0,
    starY: 4.55,
    pointBoost: 1.08,
    brightBoost: 1.12,
    ornScale: 1.0,
    globeAlpha: 0.0,
    coreGlowAlpha: 0.0,
  },
  {
    id: 'heart',
    name: '星云炽心',
    subtitle: 'CELESTIAL HEART',
    accent: '#ff5e8e',
    auroraA: '#541132',
    auroraB: '#ff7096',
    starScale: 0.36,
    starY: 0.3,
    pointBoost: 1.24,
    brightBoost: 1.22,
    ornScale: 0.4,
    globeAlpha: 0.0,
    coreGlowAlpha: 0.25,
  },
  {
    id: 'globe',
    name: '雪夜晶球',
    subtitle: 'CRYSTAL GLOBE',
    accent: '#68e1ff',
    auroraA: '#082c4e',
    auroraB: '#6be0ff',
    starScale: 0.56,
    starY: 2.38,
    pointBoost: 1.22,
    brightBoost: 1.18,
    ornScale: 0.34,
    globeAlpha: 1.0,
    coreGlowAlpha: 0.0,
  },
  {
    id: 'galaxy',
    name: '时空星河',
    subtitle: 'NEBULA GALAXY',
    accent: '#c094ff',
    auroraA: '#1d124a',
    auroraB: '#60c8ff',
    starScale: 0.0,
    starY: 0.2,
    pointBoost: 1.28,
    brightBoost: 1.28,
    ornScale: 0.36,
    globeAlpha: 0.0,
    coreGlowAlpha: 1.0,
  },
  {
    id: 'gift',
    name: '奇境礼盒',
    subtitle: 'MIRACLE GIFT',
    accent: '#ffad66',
    auroraA: '#4a1020',
    auroraB: '#f7c35c',
    starScale: 0.62,
    starY: 3.1,
    pointBoost: 1.24,
    brightBoost: 1.16,
    ornScale: 0.42,
    globeAlpha: 0.0,
    coreGlowAlpha: 0.18,
  },
];

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setColor(arr, idx, hex, variance = 0.05, rand) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(
    (hsl.h + (rand() - 0.5) * variance * 0.5 + 1) % 1,
    THREE.MathUtils.clamp(hsl.s + (rand() - 0.5) * variance, 0, 1),
    THREE.MathUtils.clamp(hsl.l + (rand() - 0.5) * variance * 1.2, 0.12, 0.96)
  );
  arr[idx] = c.r;
  arr[idx + 1] = c.g;
  arr[idx + 2] = c.b;
}

export function buildParticleFormations(count) {
  const rand = mulberry32(20261225);
  const formations = {};
  const colors = {};
  const sizes = new Float32Array(count);
  const delays = new Float32Array(count);
  const chaos = new Float32Array(count * 3);

  for (const m of SHAPE_MODES) {
    formations[m.id] = new Float32Array(count * 3);
    colors[m.id] = new Float32Array(count * 3);
  }

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    delays[i] = rand();
    sizes[i] = 0.62 + Math.pow(rand(), 2.0) * 1.95;

    // Chaos explosion target
    const u = rand();
    const v = rand();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const cr = 5.5 + Math.pow(rand(), 0.7) * 9.2;
    chaos[i3] = cr * Math.sin(phi) * Math.cos(theta);
    chaos[i3 + 1] = cr * Math.cos(phi) * 0.78 + 0.4;
    chaos[i3 + 2] = cr * Math.sin(phi) * Math.sin(theta);

    // ========================================================
    // 1. LUMINA TREE (Luxury emerald-gold tiered cone + 3 golden ribbons)
    // ========================================================
    {
      const p = formations.tree;
      const col = colors.tree;
      const role = rand();
      if (role < 0.62) {
        const h = Math.pow(rand(), 0.86);
        const y = h * 7.6 - 3.35;
        const tiers = 7.0;
        const tierPhase = (h * tiers) % 1.0;
        const tierFlare = 0.78 + 0.32 * Math.pow(1.0 - tierPhase, 1.4);
        const maxR = (1.0 - h) * 3.15 * tierFlare + 0.06;
        const rFactor = 0.45 + 0.55 * Math.pow(rand(), 0.4);
        const r = maxR * rFactor;
        const a = rand() * Math.PI * 2;
        const droop = (r / (maxR + 0.01)) * 0.24;
        p[i3] = Math.cos(a) * r;
        p[i3 + 1] = y - droop;
        p[i3 + 2] = Math.sin(a) * r;

        if (rFactor > 0.88 && rand() < 0.28) {
          setColor(col, i3, rand() < 0.65 ? '#ffd670' : '#7dd3fc', 0.06, rand);
        } else {
          const palette = ['#065f46', '#059669', '#10b981', '#0d7a5f', '#14b885'];
          setColor(col, i3, palette[Math.floor(rand() * palette.length)], 0.07, rand);
        }
      } else if (role < 0.88) {
        const strand = i % 3;
        const h = rand();
        const turns = 5.4;
        const angle = h * Math.PI * 2 * turns + (strand * Math.PI * 2) / 3;
        const radius = (1.0 - h) * 3.32 + 0.14;
        const spread = (rand() - 0.5) * 0.16;
        p[i3] = Math.cos(angle) * (radius + spread);
        p[i3 + 1] = h * 7.5 - 3.25 + (rand() - 0.5) * 0.14;
        p[i3 + 2] = Math.sin(angle) * (radius + spread);
        const goldPalette = ['#fff2b2', '#ffd766', '#f5b841', '#ffe38a'];
        setColor(col, i3, goldPalette[Math.floor(rand() * goldPalette.length)], 0.05, rand);
      } else if (role < 0.94) {
        const h = rand();
        const angle = rand() * Math.PI * 2;
        const r = (1.0 - h) * 3.8 + 0.8 + rand() * 1.4;
        p[i3] = Math.cos(angle) * r;
        p[i3 + 1] = h * 8.0 - 3.4;
        p[i3 + 2] = Math.sin(angle) * r;
        setColor(col, i3, rand() < 0.55 ? '#ffdf85' : '#8de4ff', 0.08, rand);
      } else {
        const ringR = 2.0 + rand() * 2.4;
        const a = rand() * Math.PI * 2;
        p[i3] = Math.cos(a) * ringR;
        p[i3 + 1] = -3.45 + (rand() - 0.5) * 0.1;
        p[i3 + 2] = Math.sin(a) * ringR;
        setColor(col, i3, rand() < 0.6 ? '#ffe49e' : '#80e5ff', 0.06, rand);
      }
    }

    // ========================================================
    // 2. CELESTIAL HEART (Sculpted High-Definition 3D Heart + Double Rim + Orbiting Rings)
    // ========================================================
    {
      const p = formations.heart;
      const col = colors.heart;
      const role = rand();
      if (role < 0.28) {
        // Ultra-crisp glowing outer contour rim of the heart so silhouette pops instantly!
        const t = rand() * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy =
          13 * Math.cos(t) -
          5 * Math.cos(2 * t) -
          2 * Math.cos(3 * t) -
          Math.cos(4 * t);
        const scale = 0.235;
        p[i3] = hx * scale + (rand() - 0.5) * 0.12;
        p[i3 + 1] = (hy + 1.5) * scale + 0.35 + (rand() - 0.5) * 0.12;
        p[i3 + 2] = (rand() - 0.5) * 0.55;
        setColor(col, i3, rand() < 0.5 ? '#ff94b8' : '#ffd89c', 0.05, rand);
      } else if (role < 0.84) {
        // Lush 3D pillow heart surface
        const t = rand() * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy =
          13 * Math.cos(t) -
          5 * Math.cos(2 * t) -
          2 * Math.cos(3 * t) -
          Math.cos(4 * t);
        const shell = 0.35 + 0.65 * Math.pow(rand(), 0.42);
        const zSign = rand() < 0.5 ? 1 : -1;
        const zCurve = Math.sqrt(Math.max(0.0, 1.0 - shell * shell));
        const scale = 0.232;
        p[i3] = hx * shell * scale + (rand() - 0.5) * 0.08;
        p[i3 + 1] = (hy * shell + 1.5) * scale + 0.35 + (rand() - 0.5) * 0.08;
        p[i3 + 2] = zSign * zCurve * (5.2 + 2.0 * Math.sin(Math.abs(t))) * scale * (0.65 + 0.35 * rand());

        const heartPalette =
          shell > 0.85
            ? ['#ffb3c6', '#ffd29d', '#ff7aa2']
            : ['#e11d48', '#ff2e63', '#fb376d', '#ff5c8a', '#ff7597'];
        setColor(col, i3, heartPalette[Math.floor(rand() * heartPalette.length)], 0.05, rand);
      } else {
        // Bright tilted rose-gold stardust rings orbiting the heart
        const ringIdx = i % 2;
        const a = rand() * Math.PI * 2;
        const r = 4.2 + rand() * 0.55;
        const rx = Math.cos(a) * r;
        const ry = (rand() - 0.5) * 0.1;
        const rz = Math.sin(a) * r;
        const tilt = ringIdx === 0 ? 0.52 : -0.46;
        p[i3] = rx;
        p[i3 + 1] = ry * Math.cos(tilt) - rz * Math.sin(tilt) + 0.35;
        p[i3 + 2] = ry * Math.sin(tilt) + rz * Math.cos(tilt);
        setColor(col, i3, ringIdx === 0 ? '#ffe08a' : '#ff8fb8', 0.05, rand);
      }
    }

    // ========================================================
    // 3. CRYSTAL SNOW GLOBE (Crisp Crystal Sphere + Glowing Inner Tree + 6-Fold Snowflake Base)
    // ========================================================
    {
      const p = formations.globe;
      const col = colors.globe;
      const role = rand();
      if (role < 0.36) {
        // Sculpted outer crystal sphere with longitude/latitude frost ribs
        const onRib = rand() < 0.32;
        let theta, phi;
        if (onRib) {
          if (rand() < 0.55) {
            // 12 crisp meridians
            theta = (Math.floor(rand() * 12) * Math.PI) / 6 + (rand() - 0.5) * 0.05;
            phi = Math.acos(2 * rand() - 1);
          } else {
            // Equator & tropic frost bands
            theta = rand() * Math.PI * 2;
            const band = Math.floor(rand() * 3) - 1;
            phi = Math.PI / 2 + band * 0.55 + (rand() - 0.5) * 0.05;
          }
        } else {
          theta = rand() * Math.PI * 2;
          phi = Math.acos(2 * rand() - 1);
        }
        const r = 3.85 + (rand() - 0.5) * 0.04;
        p[i3] = r * Math.sin(phi) * Math.cos(theta);
        p[i3 + 1] = r * Math.cos(phi) + 0.35;
        p[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
        setColor(col, i3, onRib ? '#d8f6ff' : '#38bdf8', 0.05, rand);
      } else if (role < 0.72) {
        // Vivid miniature emerald & gold tree inside the globe
        const h = Math.pow(rand(), 0.85);
        const y = h * 4.25 - 1.95;
        const maxR = (1.0 - h) * 1.95 + 0.06;
        const isRibbon = rand() < 0.32;
        if (isRibbon) {
          const ang = h * Math.PI * 9 + (i % 2) * Math.PI;
          p[i3] = Math.cos(ang) * (maxR + 0.08);
          p[i3 + 1] = y;
          p[i3 + 2] = Math.sin(ang) * (maxR + 0.08);
          setColor(col, i3, '#ffe48a', 0.04, rand);
        } else {
          const r = maxR * (0.4 + 0.6 * Math.pow(rand(), 0.42));
          const a = rand() * Math.PI * 2;
          p[i3] = Math.cos(a) * r;
          p[i3 + 1] = y;
          p[i3 + 2] = Math.sin(a) * r;
          setColor(col, i3, rand() < 0.45 ? '#7ee8ff' : '#2dd4bf', 0.06, rand);
        }
      } else if (role < 0.90) {
        // Razor-sharp 6-fold geometric crystalline snowflake pedestal
        const arm = Math.floor(rand() * 6);
        const baseAngle = (arm * Math.PI) / 3;
        const dist = 0.6 + rand() * 3.7;
        const isBranch = rand() < 0.46;
        let x, z;
        if (!isBranch) {
          x = Math.cos(baseAngle) * dist;
          z = Math.sin(baseAngle) * dist;
        } else {
          const side = rand() < 0.5 ? 1 : -1;
          const bAngle = baseAngle + side * (Math.PI / 3);
          const bLen = rand() * (1.05 * (1 - dist / 4.8));
          x = Math.cos(baseAngle) * dist + Math.cos(bAngle) * bLen;
          z = Math.sin(baseAngle) * dist + Math.sin(bAngle) * bLen;
        }
        p[i3] = x;
        p[i3 + 1] = -2.05 + (rand() - 0.5) * 0.08;
        p[i3 + 2] = z;
        setColor(col, i3, rand() < 0.55 ? '#e0faff' : '#5cd6ff', 0.04, rand);
      } else {
        // Floating snow inside the sphere
        const r = Math.cbrt(rand()) * 3.45;
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        p[i3] = r * Math.sin(phi) * Math.cos(theta);
        p[i3 + 1] = r * Math.cos(phi) + 0.35;
        p[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
        setColor(col, i3, '#e0f7ff', 0.03, rand);
      }
    }

    // ========================================================
    // 4. NEBULA GALAXY (Dramatic 60° Tilted 4-Arm Grand Spiral Galaxy + Blazing Core)
    // ========================================================
    {
      const p = formations.galaxy;
      const col = colors.galaxy;
      const role = rand();
      let gx, gy, gz;

      if (role < 0.16) {
        // Dense blazing golden galactic core bulge
        const r = Math.pow(rand(), 1.6) * 1.45;
        const a = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        gx = r * Math.sin(phi) * Math.cos(a);
        gy = r * Math.cos(phi) * 0.48;
        gz = r * Math.sin(phi) * Math.sin(a);
        setColor(col, i3, rand() < 0.6 ? '#fff3c4' : '#ffcf6e', 0.04, rand);
      } else if (role < 0.88) {
        // 4 razor-defined grand spiral arms (tight scatter so dark cosmic lanes stand out!)
        const armCount = 4;
        const arm = i % armCount;
        const dist = 0.75 + Math.pow(rand(), 0.92) * 5.65;
        const spin = dist * 1.18;
        const branchAngle = (arm / armCount) * Math.PI * 2;
        // Tight arm spine + soft nebula fringe
        const armWidth = (0.08 + dist * 0.065) * (rand() < 0.68 ? 0.45 : 1.45);
        const angleNoise = (rand() - 0.5) * armWidth;
        const ang = branchAngle + spin + angleNoise;
        gx = Math.cos(ang) * dist;
        gz = Math.sin(ang) * dist;
        gy = (rand() - 0.5) * (0.45 / (1 + dist * 0.35) + 0.08);

        const tDist = Math.min((dist - 0.75) / 5.6, 1.0);
        if (tDist < 0.25) {
          setColor(col, i3, rand() < 0.55 ? '#ffe394' : '#ff9fd0', 0.05, rand);
        } else if (tDist < 0.62) {
          setColor(col, i3, rand() < 0.5 ? '#c084fc' : '#60a5fa', 0.06, rand);
        } else {
          setColor(col, i3, rand() < 0.55 ? '#38bdf8' : '#a78bfa', 0.07, rand);
        }
      } else {
        // Outer luminous cosmic halo ring & star clusters
        const a = rand() * Math.PI * 2;
        const r = 5.4 + rand() * 1.4;
        gx = Math.cos(a) * r;
        gz = Math.sin(a) * r;
        gy = (rand() - 0.5) * 0.45;
        setColor(col, i3, rand() < 0.5 ? '#7dd3fc' : '#e879f9', 0.06, rand);
      }

      // Keep galaxy gently tilted so from EVERY 360° orbit angle + elevated camera pitch it reads as a grand open spiral!
      const tilt = 0.24;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      p[i3] = gx;
      p[i3 + 1] = gy * cosT - gz * sinT + 0.35;
      p[i3 + 2] = gy * sinT + gz * cosT;
    }

    // ========================================================
    // 5. MIRACLE GIFT (Tilted Floating Open-Lid Luxury Box + Swirling Starlight Emergence)
    // ========================================================
    {
      const p = formations.gift;
      const col = colors.gift;
      const role = rand();
      const half = 1.82;
      const baseH = 1.45;
      let gx = 0,
        gy = 0,
        gz = 0;

      if (role < 0.24) {
        // Sculpted golden wireframe edges of the open gift box base (clean silhouette, never muddy)
        const edge = Math.floor(rand() * 12);
        const s = (rand() * 2 - 1);
        let x, y, z;
        if (edge < 4) {
          // 4 vertical pillars
          x = (edge % 2 === 0 ? 1 : -1) * half;
          z = (edge < 2 ? 1 : -1) * half;
          y = s * baseH - 1.15;
        } else if (edge < 8) {
          // Top & bottom X-bars
          const k = edge - 4;
          x = s * half;
          y = (k % 2 === 0 ? baseH : -baseH) - 1.15;
          z = (k < 2 ? 1 : -1) * half;
        } else {
          // Top & bottom Z-bars
          const k = edge - 8;
          z = s * half;
          y = (k % 2 === 0 ? baseH : -baseH) - 1.15;
          x = (k < 2 ? 1 : -1) * half;
        }
        gx = x + (rand() - 0.5) * 0.04;
        gy = y + (rand() - 0.5) * 0.04;
        gz = z + (rand() - 0.5) * 0.04;
        setColor(col, i3, '#ffe494', 0.04, rand);
      } else if (role < 0.46) {
        // Vertical luxury golden silk ribbon bands on all 4 side walls + subtle crimson shimmer
        const wall = Math.floor(rand() * 4);
        const isRibbon = rand() < 0.62;
        const u = isRibbon ? (rand() * 2 - 1) * 0.34 : (rand() * 2 - 1) * half;
        const v = (rand() * 2 - 1) * baseH;
        if (wall === 0) { gx = half; gy = v - 1.15; gz = u; }
        else if (wall === 1) { gx = -half; gy = v - 1.15; gz = u; }
        else if (wall === 2) { gx = u; gy = v - 1.15; gz = half; }
        else { gx = u; gy = v - 1.15; gz = -half; }

        if (isRibbon) {
          setColor(col, i3, rand() < 0.5 ? '#fff2b2' : '#ffca47', 0.04, rand);
        } else {
          setColor(col, i3, rand() < 0.6 ? '#be123c' : '#9f1239', 0.06, rand);
        }
      } else if (role < 0.64) {
        // Floating tilted detached lid hovering gracefully above-left of the box + sculpted bow!
        const lidHalf = 1.94;
        const isBow = rand() < 0.48;
        let lx, ly, lz;
        if (!isBow) {
          // Crisp rim & cross-ribbon of the floating lid
          const onEdge = rand() < 0.6;
          if (onEdge) {
            const side = Math.floor(rand() * 4);
            const t = (rand() * 2 - 1) * lidHalf;
            lx = side < 2 ? t : (side === 2 ? lidHalf : -lidHalf);
            lz = side >= 2 ? t : (side === 0 ? lidHalf : -lidHalf);
            ly = (rand() - 0.5) * 0.24;
          } else {
            const axis = rand() < 0.5;
            lx = axis ? (rand() * 2 - 1) * lidHalf : (rand() * 2 - 1) * 0.32;
            lz = axis ? (rand() * 2 - 1) * 0.32 : (rand() * 2 - 1) * lidHalf;
            ly = 0.14;
          }
          setColor(col, i3, rand() < 0.55 ? '#ffdf85' : '#e11d48', 0.05, rand);
        } else {
          // Graceful double-loop bow perched atop the floating lid
          const loop = i % 4;
          const baseA = (loop * Math.PI) / 2 + Math.PI / 4;
          const t = rand() * Math.PI * 2;
          const bx = Math.cos(t) * 0.64 + 0.72;
          const by = Math.sin(t) * 0.52 + 0.58;
          const bz = (rand() - 0.5) * 0.24;
          lx = bx * Math.cos(baseA) - bz * Math.sin(baseA);
          ly = by;
          lz = bx * Math.sin(baseA) + bz * Math.cos(baseA);
          setColor(col, i3, rand() < 0.5 ? '#fff3b0' : '#ffc947', 0.04, rand);
        }
        // Tilt the floating lid playfully as if magically popping open!
        const lidTilt = 0.38;
        gx = lx * Math.cos(lidTilt) - ly * Math.sin(lidTilt) - 0.65;
        gy = lx * Math.sin(lidTilt) + ly * Math.cos(lidTilt) + 1.45;
        gz = lz;
      } else {
        // Magical twin-helix stardust galaxy & floating stars erupting upward out of the open box!
        const h = Math.pow(rand(), 0.75);
        const strand = i % 2;
        const spiralAngle = h * Math.PI * 5.2 + strand * Math.PI + (rand() - 0.5) * 0.45;
        const radius = 0.35 + Math.pow(h, 0.85) * 2.35 + (rand() - 0.5) * 0.28;
        gx = Math.cos(spiralAngle) * radius;
        gy = -0.25 + h * 4.75;
        gz = Math.sin(spiralAngle) * radius;
        const magicPal = ['#fff5bd', '#ffd166', '#ff85b3', '#7ce8ff', '#c4b5fd'];
        setColor(col, i3, magicPal[Math.floor(rand() * magicPal.length)], 0.06, rand);
      }

      // Gentle 3/4 isometric showcase tilt so cube depth looks architectural and premium
      const yaw = 0.46;
      const pitch = 0.16;
      const rx = gx * Math.cos(yaw) - gz * Math.sin(yaw);
      const rz = gx * Math.sin(yaw) + gz * Math.cos(yaw);
      p[i3] = rx;
      p[i3 + 1] = gy * Math.cos(pitch) - rz * Math.sin(pitch) + 0.15;
      p[i3 + 2] = gy * Math.sin(pitch) + rz * Math.cos(pitch);
    }
  }

  return { formations, colors, sizes, delays, chaos };
}

export function buildOrnamentTargets(count) {
  const rand = mulberry32(998877);
  const targets = {};
  const chaos = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const phases = new Float32Array(count);

  for (const m of SHAPE_MODES) {
    targets[m.id] = new Float32Array(count * 3);
  }

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    scales[i] = 0.65 + rand() * 0.85;
    phases[i] = rand() * Math.PI * 2;

    const a = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const cr = 5.2 + rand() * 7.8;
    chaos[i3] = cr * Math.sin(phi) * Math.cos(a);
    chaos[i3 + 1] = cr * Math.cos(phi) * 0.72 + 0.3;
    chaos[i3 + 2] = cr * Math.sin(phi) * Math.sin(a);

    // 1. Tree: lush ornaments nestled around pine spiral
    {
      const h = 0.06 + rand() * 0.86;
      const r = (1.0 - h) * 3.05 + 0.16;
      const ang = h * Math.PI * 14 + rand() * Math.PI * 2;
      targets.tree[i3] = Math.cos(ang) * r;
      targets.tree[i3 + 1] = h * 7.1 - 3.15;
      targets.tree[i3 + 2] = Math.sin(ang) * r;
    }

    // 2. Heart: delicate miniature jewels far outside on the orbiting rings (never blocking the heart!)
    {
      const ang = (i / count) * Math.PI * 2 * 3 + rand() * 0.3;
      const r = 4.45 + rand() * 1.1;
      const tilt = i % 2 === 0 ? 0.52 : -0.46;
      const rx = Math.cos(ang) * r;
      const rz = Math.sin(ang) * r;
      const ry = (rand() - 0.5) * 0.35;
      targets.heart[i3] = rx;
      targets.heart[i3 + 1] = ry * Math.cos(tilt) - rz * Math.sin(tilt) + 0.35;
      targets.heart[i3 + 2] = ry * Math.sin(tilt) + rz * Math.cos(tilt);
    }

    // 3. Globe: tiny icy crystal satellites orbiting cleanly OUTSIDE the 3.85 glass sphere
    {
      const ang = rand() * Math.PI * 2;
      const r = 4.55 + rand() * 1.2;
      targets.globe[i3] = Math.cos(ang) * r;
      targets.globe[i3 + 1] = (rand() - 0.5) * 1.6 + 0.25;
      targets.globe[i3 + 2] = Math.sin(ang) * r;
    }

    // 4. Galaxy: tiny starlight jewels aligned with the 62° tilted 4 spiral arms
    {
      const arm = i % 4;
      const dist = 1.6 + rand() * 4.8;
      const ang = (arm / 4) * Math.PI * 2 + dist * 1.18 + (rand() - 0.5) * 0.32;
      const gx = Math.cos(ang) * dist;
      const gz = Math.sin(ang) * dist;
      const gy = (rand() - 0.5) * 0.5;
      const tilt = 0.24;
      targets.galaxy[i3] = gx;
      targets.galaxy[i3 + 1] = gy * Math.cos(tilt) - gz * Math.sin(tilt) + 0.35;
      targets.galaxy[i3 + 2] = gy * Math.sin(tilt) + gz * Math.cos(tilt);
    }

    // 5. Gift: floating mini jewels orbiting outside the gift box
    {
      const ang = rand() * Math.PI * 2;
      const r = 3.55 + rand() * 1.5;
      targets.gift[i3] = Math.cos(ang) * r;
      targets.gift[i3 + 1] = -1.6 + rand() * 4.8;
      targets.gift[i3 + 2] = Math.sin(ang) * r;
    }
  }

  return { targets, chaos, scales, phases };
}
