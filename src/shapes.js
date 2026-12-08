import * as THREE from 'three';

export const SHAPE_MODES = [
  {
    id: 'tree',
    name: '星穹圣树',
    subtitle: 'LUMINA TREE',
    accent: '#f5d07a',
    auroraA: '#0d4a42',
    auroraB: '#d9a441',
    starScale: 1.0,
    starY: 4.55,
  },
  {
    id: 'heart',
    name: '星云炽心',
    subtitle: 'CELESTIAL HEART',
    accent: '#ff6b93',
    auroraA: '#5a1638',
    auroraB: '#ff7b9c',
    starScale: 0.45,
    starY: 0.2,
  },
  {
    id: 'globe',
    name: '雪夜晶球',
    subtitle: 'CRYSTAL GLOBE',
    accent: '#7ce8ff',
    auroraA: '#0b3559',
    auroraB: '#7ee8ff',
    starScale: 0.55,
    starY: 2.35,
  },
  {
    id: 'galaxy',
    name: '时空星河',
    subtitle: 'NEBULA GALAXY',
    accent: '#c59bff',
    auroraA: '#231651',
    auroraB: '#7dd3fc',
    starScale: 0.65,
    starY: 0.0,
  },
  {
    id: 'gift',
    name: '奇境礼盒',
    subtitle: 'MIRACLE GIFT',
    accent: '#ff9e6d',
    auroraA: '#4d1424',
    auroraB: '#f7c86a',
    starScale: 0.72,
    starY: 3.15,
  },
];

// Deterministic fast PRNG so every session looks sculpted and crisp
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setColor(arr, idx, hex, variance = 0.06, rand) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(
    (hsl.h + (rand() - 0.5) * variance * 0.6 + 1) % 1,
    THREE.MathUtils.clamp(hsl.s + (rand() - 0.5) * variance, 0, 1),
    THREE.MathUtils.clamp(hsl.l + (rand() - 0.5) * variance * 1.4, 0.08, 0.96)
  );
  arr[idx] = c.r;
  arr[idx + 1] = c.g;
  arr[idx + 2] = c.b;
}

/**
 * Generates positions, colors, sizes for all 5 particle formations + chaos explosion cloud
 */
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
    sizes[i] = 0.55 + Math.pow(rand(), 2.2) * 2.1;

    // Chaos explosion target (wide spherical galaxy shell)
    const u = rand();
    const v = rand();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const cr = 5.5 + Math.pow(rand(), 0.7) * 9.5;
    chaos[i3] = cr * Math.sin(phi) * Math.cos(theta);
    chaos[i3 + 1] = cr * Math.cos(phi) * 0.78 + 0.4;
    chaos[i3 + 2] = cr * Math.sin(phi) * Math.sin(theta);

    // ========================================================
    // 1. LUMINA TREE (Luxury emerald-gold tiered cone + 3 golden ribbons + base ring)
    // ========================================================
    {
      const p = formations.tree;
      const col = colors.tree;
      const role = rand();
      if (role < 0.62) {
        // Tiered luxury pine foliage
        const h = Math.pow(rand(), 0.86); // denser near base
        const y = h * 7.6 - 3.35;
        const tiers = 7.0;
        const tierPhase = (h * tiers) % 1.0;
        const tierFlare = 0.78 + 0.32 * Math.pow(1.0 - tierPhase, 1.4);
        const maxR = (1.0 - h) * 3.15 * tierFlare + 0.06;
        // Concentrate near outer sculpted silhouette with soft inner volume
        const rFactor = 0.42 + 0.58 * Math.pow(rand(), 0.42);
        const r = maxR * rFactor;
        const a = rand() * Math.PI * 2;
        // Subtle branch droop
        const droop = (r / (maxR + 0.01)) * 0.24;
        p[i3] = Math.cos(a) * r;
        p[i3 + 1] = y - droop;
        p[i3 + 2] = Math.sin(a) * r;

        if (rFactor > 0.90 && rand() < 0.25) {
          // Delicate champagne gold frost tips
          setColor(col, i3, rand() < 0.6 ? '#f5cb69' : '#7dd3fc', 0.06, rand);
        } else {
          // Rich deep emerald & dark teal pine for crisp luxury contrast
          const palette = ['#065f46', '#047857', '#0a8754', '#0b4f4a', '#10b981'];
          setColor(col, i3, palette[Math.floor(rand() * palette.length)], 0.07, rand);
        }
      } else if (role < 0.86) {
        // 3 Luminous Champagne-Gold Spiral Ribbons
        const strand = i % 3;
        const h = rand();
        const turns = 5.4;
        const angle = h * Math.PI * 2 * turns + (strand * Math.PI * 2) / 3;
        const radius = (1.0 - h) * 3.32 + 0.14;
        const spread = (rand() - 0.5) * 0.18;
        p[i3] = Math.cos(angle) * (radius + spread);
        p[i3 + 1] = h * 7.5 - 3.25 + (rand() - 0.5) * 0.16;
        p[i3 + 2] = Math.sin(angle) * (radius + spread);
        const goldPalette = ['#fff6cc', '#ffd977', '#f5b841', '#ffdf8e'];
        setColor(col, i3, goldPalette[Math.floor(rand() * goldPalette.length)], 0.05, rand);
        sizes[i] *= 1.15;
      } else if (role < 0.94) {
        // Floating magic dust halo around tree
        const h = rand();
        const angle = rand() * Math.PI * 2;
        const r = (1.0 - h) * 3.8 + 0.8 + rand() * 1.4;
        p[i3] = Math.cos(angle) * r;
        p[i3 + 1] = h * 8.0 - 3.4;
        p[i3 + 2] = Math.sin(angle) * r;
        setColor(col, i3, rand() < 0.55 ? '#ffdf85' : '#9ce8ff', 0.1, rand);
      } else {
        // Glowing snow-ring pedestal under tree
        const ringR = 2.0 + rand() * 2.4;
        const a = rand() * Math.PI * 2;
        p[i3] = Math.cos(a) * ringR;
        p[i3 + 1] = -3.45 + (rand() - 0.5) * 0.12;
        p[i3 + 2] = Math.sin(a) * ringR;
        setColor(col, i3, rand() < 0.6 ? '#ffe49e' : '#80e5ff', 0.08, rand);
      }
    }

    // ========================================================
    // 2. CELESTIAL HEART (3D Parametric Beating Heart + Orbiting Rings)
    // ========================================================
    {
      const p = formations.heart;
      const col = colors.heart;
      const role = rand();
      if (role < 0.82) {
        // 3D volumetric parametric heart
        const t = rand() * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy =
          13 * Math.cos(t) -
          5 * Math.cos(2 * t) -
          2 * Math.cos(3 * t) -
          Math.cos(4 * t);
        // Sculpted 3D pillow thickness that tapers cleanly toward edges
        const shell = Math.pow(rand(), 0.35);
        const zSign = rand() < 0.5 ? 1 : -1;
        const zCurve = Math.sqrt(Math.max(0.0, 1.0 - shell * shell));
        const scale = 0.215;
        const x = hx * shell * scale;
        const y = (hy * shell + 1.5) * scale + 0.25;
        const z = zSign * zCurve * (4.6 + 2.2 * Math.sin(Math.abs(t))) * scale * (0.45 + 0.55 * rand());

        p[i3] = x + (rand() - 0.5) * 0.08;
        p[i3 + 1] = y + (rand() - 0.5) * 0.08;
        p[i3 + 2] = z + (rand() - 0.5) * 0.08;

        const edgeGlow = shell > 0.86;
        const heartPalette = edgeGlow
          ? ['#ffbf69', '#ff7aa2', '#ffe0a3']
          : ['#be123c', '#e11d48', '#f43f5e', '#9f1239', '#fb7185'];
        setColor(col, i3, heartPalette[Math.floor(rand() * heartPalette.length)], 0.06, rand);
      } else {
        // Tilted golden stardust rings orbiting the heart
        const ringIdx = i % 2;
        const a = rand() * Math.PI * 2;
        const r = 3.95 + rand() * 0.95;
        const rx = Math.cos(a) * r;
        const ry = (rand() - 0.5) * 0.14;
        const rz = Math.sin(a) * r;
        const tilt = ringIdx === 0 ? 0.52 : -0.45;
        const cosT = Math.cos(tilt);
        const sinT = Math.sin(tilt);
        p[i3] = rx;
        p[i3 + 1] = ry * cosT - rz * sinT + 0.35;
        p[i3 + 2] = ry * sinT + rz * cosT;
        setColor(col, i3, ringIdx === 0 ? '#ffe49e' : '#ffb3d1', 0.06, rand);
      }
    }

    // ========================================================
    // 3. CRYSTAL SNOW GLOBE (Glass Sphere + Inner Mini Tree + 6-Fold Snowflake Halo)
    // ========================================================
    {
      const p = formations.globe;
      const col = colors.globe;
      const role = rand();
      if (role < 0.38) {
        // Outer crystal glass sphere
        const u = rand();
        const v = rand();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const r = 3.85 + (rand() - 0.5) * 0.06;
        p[i3] = r * Math.sin(phi) * Math.cos(theta);
        p[i3 + 1] = r * Math.cos(phi) + 0.35;
        p[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
        // Latitude shimmer (deep sapphire-ice glass so inner golden tree shines cleanly)
        const rim = Math.abs(Math.cos(phi)) < 0.08 || Math.abs(Math.sin(theta * 6)) > 0.96;
        setColor(col, i3, rim ? '#bae6fd' : '#0ea5e9', 0.06, rand);
      } else if (role < 0.68) {
        // Inner miniature golden-ice Christmas tree
        const h = Math.pow(rand(), 0.85);
        const y = h * 4.1 - 1.9;
        const maxR = (1.0 - h) * 1.85 + 0.05;
        const r = maxR * (0.35 + 0.65 * Math.pow(rand(), 0.45));
        const a = rand() * Math.PI * 2;
        p[i3] = Math.cos(a) * r;
        p[i3 + 1] = y;
        p[i3 + 2] = Math.sin(a) * r;
        setColor(col, i3, rand() < 0.45 ? '#ffe79e' : '#9cf0ff', 0.08, rand);
      } else if (role < 0.85) {
        // 6-fold geometric crystalline snowflake ring at equator
        const arm = Math.floor(rand() * 6);
        const baseAngle = (arm * Math.PI) / 3;
        const dist = 1.4 + rand() * 3.1;
        const isBranch = rand() < 0.45;
        let x, z;
        if (!isBranch) {
          x = Math.cos(baseAngle) * dist;
          z = Math.sin(baseAngle) * dist;
        } else {
          const side = rand() < 0.5 ? 1 : -1;
          const bAngle = baseAngle + side * (Math.PI / 3);
          const bLen = rand() * (0.95 * (1 - (dist - 1.4) / 3.5));
          x = Math.cos(baseAngle) * dist + Math.cos(bAngle) * bLen;
          z = Math.sin(baseAngle) * dist + Math.sin(bAngle) * bLen;
        }
        p[i3] = x;
        p[i3 + 1] = -2.05 + (rand() - 0.5) * 0.14;
        p[i3 + 2] = z;
        setColor(col, i3, rand() < 0.5 ? '#e6fbff' : '#80dfff', 0.04, rand);
      } else {
        // Swirling snow inside the globe
        const r = Math.cbrt(rand()) * 3.45;
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        p[i3] = r * Math.sin(phi) * Math.cos(theta);
        p[i3 + 1] = r * Math.cos(phi) + 0.35;
        p[i3 + 2] = r * Math.sin(phi) * Math.sin(theta);
        setColor(col, i3, '#ffffff', 0.03, rand);
      }
    }

    // ========================================================
    // 4. NEBULA GALAXY (4-Arm Logarithmic Spiral Galaxy)
    // ========================================================
    {
      const p = formations.galaxy;
      const col = colors.galaxy;
      const armCount = 4;
      const arm = i % armCount;
      const dist = Math.pow(rand(), 1.25) * 6.4;
      const spin = dist * 1.05;
      const branchAngle = (arm / armCount) * Math.PI * 2;
      const scatter = (0.18 + dist * 0.11);
      const rx = (rand() - 0.5) * scatter * 2.2;
      const ry = (rand() - 0.5) * (0.95 / (1 + dist * 0.35) + 0.18);
      const rz = (rand() - 0.5) * scatter * 2.2;

      const gx = Math.cos(branchAngle + spin) * dist + rx;
      const gy = ry;
      const gz = Math.sin(branchAngle + spin) * dist + rz;

      // Tilt galaxy gracefully toward camera
      const tilt = 0.42;
      p[i3] = gx;
      p[i3 + 1] = gy * Math.cos(tilt) - gz * Math.sin(tilt) + 0.2;
      p[i3 + 2] = gy * Math.sin(tilt) + gz * Math.cos(tilt);

      const tDist = Math.min(dist / 6.2, 1.0);
      if (tDist < 0.22) {
        setColor(col, i3, '#fff5d1', 0.04, rand);
      } else if (tDist < 0.55) {
        setColor(col, i3, rand() < 0.5 ? '#ffca6b' : '#b48bff', 0.08, rand);
      } else {
        setColor(col, i3, rand() < 0.55 ? '#66c7ff' : '#d58cff', 0.09, rand);
      }
    }

    // ========================================================
    // 5. MIRACLE GIFT (Luxury Glowing Box + Cross Ribbons + Bow + Fountain)
    // ========================================================
    {
      const p = formations.gift;
      const col = colors.gift;
      const role = rand();
      const half = 2.05;
      if (role < 0.52) {
        // Cube faces of luxury crimson-gold gift box
        const face = Math.floor(rand() * 6);
        let u = (rand() * 2 - 1) * half;
        let v = (rand() * 2 - 1) * half;
        // Edge emphasis for crisp geometry
        if (rand() < 0.28) {
          if (rand() < 0.5) u = Math.sign(u || 1) * half;
          else v = Math.sign(v || 1) * half;
        }
        let x = 0,
          y = 0,
          z = 0;
        if (face === 0) { x = half; y = u; z = v; }
        else if (face === 1) { x = -half; y = u; z = v; }
        else if (face === 2) { x = u; y = half; z = v; }
        else if (face === 3) { x = u; y = -half; z = v; }
        else if (face === 4) { x = u; y = v; z = half; }
        else { x = u; y = v; z = -half; }

        // Check if on golden cross ribbon strip
        const onRibbon =
          (Math.abs(x) < 0.42 && Math.abs(z) <= half + 0.05) ||
          (Math.abs(z) < 0.42 && Math.abs(x) <= half + 0.05);

        p[i3] = x;
        p[i3 + 1] = y - 0.65;
        p[i3 + 2] = z;

        if (onRibbon) {
          setColor(col, i3, rand() < 0.5 ? '#fff3b8' : '#ffc94d', 0.05, rand);
        } else {
          setColor(col, i3, rand() < 0.6 ? '#c81d4e' : '#96123b', 0.08, rand);
        }
      } else if (role < 0.78) {
        // Sculpted 3D Double Bow on top of the gift box
        const loop = i % 4;
        const baseA = (loop * Math.PI) / 2 + Math.PI / 4;
        const t = rand() * Math.PI * 2;
        const loopR = 1.15 * Math.sin(t * 0.5);
        const lx = Math.cos(t) * 0.65 + 0.75;
        const ly = Math.sin(t) * 0.58 + 0.45;
        const lz = (rand() - 0.5) * 0.34;
        const rx = lx * Math.cos(baseA) - lz * Math.sin(baseA);
        const rz = lx * Math.sin(baseA) + lz * Math.cos(baseA);
        p[i3] = rx * (0.85 + 0.25 * Math.abs(loopR));
        p[i3 + 1] = ly + half - 0.62;
        p[i3 + 2] = rz * (0.85 + 0.25 * Math.abs(loopR));
        setColor(col, i3, rand() < 0.55 ? '#ffe794' : '#ffbf47', 0.06, rand);
      } else {
        // Joyful stardust fountain bursting upward from the box
        const t = rand();
        const a = rand() * Math.PI * 2;
        const spread = Math.pow(t, 0.7) * 3.1;
        const arcY = 2.0 + t * 3.4 - Math.pow(t, 2.2) * 2.1;
        p[i3] = Math.cos(a) * spread;
        p[i3 + 1] = arcY - 0.2;
        p[i3 + 2] = Math.sin(a) * spread;
        const fPal = ['#fff4ba', '#ffd166', '#ff758f', '#80e5ff'];
        setColor(col, i3, fPal[Math.floor(rand() * fPal.length)], 0.08, rand);
      }
    }
  }

  return { formations, colors, sizes, delays, chaos };
}

/**
 * Generates target positions & scales for InstancedMesh luxury 3D ornaments across all 5 modes
 */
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

    // Chaos drift position
    const a = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const cr = 5.2 + rand() * 7.8;
    chaos[i3] = cr * Math.sin(phi) * Math.cos(a);
    chaos[i3 + 1] = cr * Math.cos(phi) * 0.72 + 0.3;
    chaos[i3 + 2] = cr * Math.sin(phi) * Math.sin(a);

    // 1. Tree: nestled elegantly along outer golden spiral branches
    {
      const h = 0.06 + rand() * 0.86;
      const r = (1.0 - h) * 3.05 + 0.16;
      const ang = h * Math.PI * 14 + rand() * Math.PI * 2;
      targets.tree[i3] = Math.cos(ang) * r;
      targets.tree[i3 + 1] = h * 7.1 - 3.15;
      targets.tree[i3 + 2] = Math.sin(ang) * r;
    }

    // 2. Heart: orbiting diamond guardian rings around the heart
    {
      const ang = (i / count) * Math.PI * 2 * 3 + rand() * 0.4;
      const r = 3.7 + rand() * 1.45;
      const tilt = i % 2 === 0 ? 0.55 : -0.48;
      const rx = Math.cos(ang) * r;
      const rz = Math.sin(ang) * r;
      const ry = (rand() - 0.5) * 0.55;
      targets.heart[i3] = rx;
      targets.heart[i3 + 1] = ry * Math.cos(tilt) - rz * Math.sin(tilt) + 0.3;
      targets.heart[i3 + 2] = ry * Math.sin(tilt) + rz * Math.cos(tilt);
    }

    // 3. Globe: floating crystal satellites around the snow globe equator
    {
      const ang = rand() * Math.PI * 2;
      const r = 4.35 + rand() * 1.1;
      targets.globe[i3] = Math.cos(ang) * r;
      targets.globe[i3 + 1] = (rand() - 0.5) * 2.2 + 0.25;
      targets.globe[i3 + 2] = Math.sin(ang) * r;
    }

    // 4. Galaxy: zero-gravity floating jewels along spiral arms
    {
      const arm = i % 4;
      const dist = 1.6 + rand() * 4.8;
      const ang = (arm / 4) * Math.PI * 2 + dist * 1.05 + (rand() - 0.5) * 0.5;
      const gx = Math.cos(ang) * dist;
      const gz = Math.sin(ang) * dist;
      const gy = (rand() - 0.5) * 1.2;
      const tilt = 0.42;
      targets.galaxy[i3] = gx;
      targets.galaxy[i3 + 1] = gy * Math.cos(tilt) - gz * Math.sin(tilt) + 0.2;
      targets.galaxy[i3 + 2] = gy * Math.sin(tilt) + gz * Math.cos(tilt);
    }

    // 5. Gift: celebratory floating gems & boxes circling the gift fountain
    {
      const ang = rand() * Math.PI * 2;
      const r = 2.9 + rand() * 1.8;
      targets.gift[i3] = Math.cos(ang) * r;
      targets.gift[i3 + 1] = -1.6 + rand() * 4.8;
      targets.gift[i3 + 2] = Math.sin(ang) * r;
    }
  }

  return { targets, chaos, scales, phases };
}
