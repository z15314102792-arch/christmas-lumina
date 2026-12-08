import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SHAPE_MODES, buildParticleFormations, buildOrnamentTargets } from './shapes.js';

const PARTICLE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uMorph;
  uniform float uExplode;
  uniform float uPixelRatio;
  uniform float uHeartBeat;
  uniform float uAttract;
  uniform vec3 uAttractPoint;
  uniform float uShockwave;
  uniform vec3 uPointer3D;
  uniform float uPointerActive;

  attribute vec3 aPosTarget;
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute vec3 aChaos;
  attribute float aSize;
  attribute float aDelay;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vSparkle;

  // Smooth cubic ease in-out
  float easeInOutCubic(float t) {
    return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  }

  void main() {
    // Staggered per-particle morph progress
    float localMorph = clamp((uMorph * 1.38) - aDelay * 0.38, 0.0, 1.0);
    float m = easeInOutCubic(localMorph);

    vec3 basePos = mix(position, aPosTarget, m);

    // Elegant spiral swirl arc during transition
    float arc = sin(m * 3.14159265);
    float swirlAngle = arc * (1.8 + aDelay * 2.4);
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);
    basePos.xz = mat2(cs, -sn, sn, cs) * basePos.xz;
    basePos.y += arc * (aDelay - 0.5) * 1.4;

    // Gentle living breath & shimmer drift
    float phase = uTime * (0.9 + aDelay * 0.9) + aDelay * 6.2831;
    basePos.x += sin(phase) * 0.045;
    basePos.y += cos(phase * 1.15) * 0.045;
    basePos.z += sin(phase * 0.85) * 0.045;

    // Heartbeat pulse when in Celestial Heart mode
    if (uHeartBeat > 0.001) {
      float beatPhase = fract(uTime * 1.05);
      float lub = exp(-pow((beatPhase - 0.12) * 14.0, 2.0));
      float dub = exp(-pow((beatPhase - 0.28) * 16.0, 2.0)) * 0.65;
      float pulse = (lub + dub) * 0.11 * uHeartBeat;
      basePos *= (1.0 + pulse);
    }

    // Chaos explosion / pinch-apart galaxy state
    float expEase = easeInOutCubic(clamp(uExplode, 0.0, 1.0));
    vec3 chaosOrbit = aChaos;
    float orbitAng = uTime * 0.14 * (0.5 + aDelay);
    float co = cos(orbitAng);
    float so = sin(orbitAng);
    chaosOrbit.xz = mat2(co, -so, so, co) * chaosOrbit.xz;
    vec3 pos = mix(basePos, chaosOrbit, expEase);

    // Long-press gravitational vortex attraction toward fingertip
    if (uAttract > 0.001) {
      vec3 toCenter = uAttractPoint - pos;
      float dist = length(toCenter) + 0.001;
      float pull = uAttract * smoothstep(9.0, 0.2, dist) * 0.72;
      vec3 swirl = normalize(cross(toCenter, vec3(0.0, 1.0, 0.25)) + 0.0001);
      pos += toCenter * pull + swirl * (uAttract * 0.85 * smoothstep(7.0, 0.5, dist));
    }

    // Shockwave push right after charge release
    if (uShockwave > 0.001) {
      vec3 away = pos - uAttractPoint;
      float d = length(away) + 0.1;
      float ring = exp(-pow((d - (1.0 - uShockwave) * 9.5) * 1.2, 2.0));
      pos += normalize(away) * ring * uShockwave * 1.45;
    }

    // Subtle fingertip ripple repulsion when swiping
    if (uPointerActive > 0.01) {
      vec3 diff = pos - uPointer3D;
      float d = length(diff);
      if (d < 2.2) {
        float push = (1.0 - d / 2.2) * 0.55 * uPointerActive;
        pos += normalize(diff + 0.001) * push;
      }
    }

    vec3 col = mix(aColorA, aColorB, m);
    // Warm golden highlight flash mid-morph or under vortex charge
    float energyFlash = arc * 0.35 + uAttract * 0.45 + uShockwave * 0.35;
    vColor = mix(col, vec3(1.0, 0.94, 0.76), clamp(energyFlash * 0.55, 0.0, 0.75));

    vTwinkle = 0.58 + 0.42 * sin(uTime * (2.6 + aDelay * 4.5) + aDelay * 37.0);
    vSparkle = step(0.86, fract(aDelay * 19.73));

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float sizeScale = aSize * (1.0 + expEase * 0.30 + arc * 0.24 + uAttract * 0.20);
    gl_PointSize = clamp(sizeScale * uPixelRatio * (41.0 / max(-mvPosition.z, 1.4)), 1.8, 24.0);
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;
  varying float vSparkle;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    // Sweet-spot diamond pinpoint + rich saturated colored halo (vivid shapes, zero blowout)
    float core = exp(-d * d * 38.0);
    float halo = pow(max(0.0, 1.0 - d * 2.0), 2.6) * 0.52;

    // Delicate 4-point diamond star flare on selected bright particles
    float crossFlare = 0.0;
    if (vSparkle > 0.5) {
      float ax = exp(-abs(uv.y) * 30.0) * exp(-abs(uv.x) * 7.2);
      float ay = exp(-abs(uv.x) * 30.0) * exp(-abs(uv.y) * 7.2);
      crossFlare = (ax + ay) * 0.52;
    }

    float intensity = (core * 0.86 + halo * 0.58 + crossFlare * 0.48) * vTwinkle;
    vec3 finalCol = vColor * intensity * 1.32 + vec3(1.0, 0.96, 0.88) * core * 0.20;
    gl_FragColor = vec4(finalCol, clamp(intensity, 0.0, 0.92));
  }
`;

const AURORA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURORA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec2 uv = vUv;
    float wave1 = sin(uv.x * 5.0 + uTime * 0.25) * 0.14 + sin(uv.x * 11.0 - uTime * 0.18) * 0.06;
    float n = noise(vec2(uv.x * 4.5 + uTime * 0.08, uv.y * 2.2 - uTime * 0.05));
    float ribbon = exp(-pow((uv.y - 0.56 - wave1 - (n - 0.5) * 0.18) * 5.5, 2.0));
    float curtain = smoothstep(0.15, 0.92, noise(vec2(uv.x * 9.0 - uTime * 0.12, uv.y * 1.4)));
    float verticalFade = smoothstep(0.05, 0.44, uv.y) * smoothstep(0.95, 0.58, uv.y);
    float edgeFade = smoothstep(0.04, 0.34, uv.x) * smoothstep(0.96, 0.66, uv.x);

    vec3 col = mix(uColorA, uColorB, clamp(uv.y * 1.1 + n * 0.35, 0.0, 1.0));
    float alpha = ribbon * curtain * verticalFade * edgeFade * 0.24;
    gl_FragColor = vec4(col * 1.05, alpha);
  }
`;

const FLOOR_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAccent;
  uniform float uExplode;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float angle = atan(p.y, p.x);

    // Concentric luminous crystal rings
    float ring1 = exp(-pow((r - 0.36) * 42.0, 2.0));
    float ring2 = exp(-pow((r - 0.62) * 38.0, 2.0));
    float ring3 = exp(-pow((r - 0.84) * 32.0, 2.0));

    // Rotating sacred star geometry rays
    float rays = pow(abs(cos(angle * 6.0 + uTime * 0.28)), 16.0) * smoothstep(0.86, 0.25, r) * smoothstep(0.14, 0.32, r);
    float ticks = pow(abs(cos(angle * 24.0 - uTime * 0.45)), 12.0) * exp(-pow((r - 0.73) * 24.0, 2.0));

    // Gentle expanding ripple pulse
    float ripple = exp(-pow((r - fract(uTime * 0.22)) * 24.0, 2.0)) * (1.0 - r);

    // Soft center glow reflection
    float centerGlow = exp(-r * r * 5.2) * 0.38;

    float intensity = (ring1 * 0.46 + ring2 * 0.38 + ring3 * 0.32 + rays * 0.32 + ticks * 0.38 + ripple * 0.24 + centerGlow * 0.48);
    intensity *= smoothstep(1.0, 0.78, r) * (1.0 - uExplode * 0.68);

    vec3 col = mix(vec3(0.28, 0.72, 0.95), uAccent, 0.76);
    gl_FragColor = vec4(col * intensity * 0.85, clamp(intensity * 0.78, 0.0, 0.68));
  }
`;

/**
 * Generates a procedural luxury studio environment map (zero external HDR assets)
 */
function createProceduralEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#090e1a');

  const panels = [
    { pos: [10, 8, 6], color: '#ffe5a3', scale: [8, 8, 1] },
    { pos: [-10, 6, -4], color: '#7de2ff', scale: [9, 6, 1] },
    { pos: [0, 12, -8], color: '#ff9ec2', scale: [10, 5, 1] },
    { pos: [4, -6, 10], color: '#f5b841', scale: [6, 6, 1] },
  ];
  const geo = new THREE.PlaneGeometry(1, 1);
  for (const p of panels) {
    const mat = new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...p.pos);
    mesh.scale.set(...p.scale);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  }
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

export class ChristmasLuminaEngine {
  constructor(container) {
    this.container = container;
    this.isMobile = window.innerWidth < 820 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    this.particleCount = this.isMobile ? 15000 : 22000;
    this.ornamentTotal = this.isMobile ? 300 : 450;

    this.modeIndex = 0;
    this.morphProgress = 1.0;
    this.morphDuration = 1.65;
    this.isMorphing = false;

    // Interactive continuous states
    this.targetExplode = 0.0;
    this.currentExplode = 1.0; // Start exploded and cinematically assemble into tree!
    this.introTimer = 0.0;
    this.introDone = false;

    // Camera orbital spherical angles (smooth damping)
    this.yaw = 0.0;
    this.targetYaw = 0.0;
    this.pitch = 0.14;
    this.targetPitch = 0.14;
    this.camDist = this.isMobile ? 15.6 : 12.2;
    this.targetCamDist = this.camDist;
    this.autoRotateSpeed = 0.24;
    this.gyroOffsetX = 0;
    this.gyroOffsetY = 0;
    this.shakeIntensity = 0;

    // Attraction / Hold charge state
    this.attractStrength = 0;
    this.targetAttract = 0;
    this.attractPoint = new THREE.Vector3(0, 0.5, 0);
    this.shockwave = 0;

    // Pointer hover/drag trail
    this.pointer3D = new THREE.Vector3(0, 0, 0);
    this.pointerActive = 0;

    // Blizzard boost timer
    this.blizzardBoost = 0;

    // Smooth accent & aurora colors
    this.currentAccent = new THREE.Color(SHAPE_MODES[0].accent);
    this.targetAccent = new THREE.Color(SHAPE_MODES[0].accent);
    this.currentAuroraA = new THREE.Color(SHAPE_MODES[0].auroraA);
    this.targetAuroraA = new THREE.Color(SHAPE_MODES[0].auroraA);
    this.currentAuroraB = new THREE.Color(SHAPE_MODES[0].auroraB);
    this.targetAuroraB = new THREE.Color(SHAPE_MODES[0].auroraB);

    this.clock = new THREE.Clock();
    this._dummy = new THREE.Object3D();
    this._raycaster = new THREE.Raycaster();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    this._initRenderer();
    this._initScene();
    this._initBackgroundAndAurora();
    this._initFloor();
    this._initMainParticles();
    this._initOrnaments();
    this._initCrownStar();
    this._initSnow();
    this._initFireworksAndTrails();
    this._initShootingStars();

    this._onResize = this._handleResize.bind(this);
    window.addEventListener('resize', this._onResize);

    // Kick off cinematic opening assembly after 0.35s
    setTimeout(() => {
      if (!this.introDone) {
        this.targetExplode = 0.0;
      }
    }, 350);

    this._animate();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
      alpha: false,
    });
    const dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 2 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#030610');
    this.scene.fog = new THREE.FogExp2('#030610', 0.02);
    this.scene.environment = createProceduralEnvMap(this.renderer);

    this.camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / window.innerHeight,
      0.1,
      120
    );
    this.camera.position.set(0, 1.4, this.camDist);

    // Post-processing cinematic Unreal Bloom (crisp luxury glow without blowout)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      this.isMobile ? 0.42 : 0.46, // strength
      0.42, // radius
      0.56 // threshold
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  _initScene() {
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    const ambient = new THREE.AmbientLight('#8fb8ff', 0.55);
    this.scene.add(ambient);

    this.keyLight = new THREE.PointLight('#ffe29c', 26, 26, 1.5);
    this.keyLight.position.set(4, 6, 6);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.PointLight('#6ce0ff', 22, 26, 1.5);
    this.rimLight.position.set(-6, 3, -5);
    this.scene.add(this.rimLight);

    this.coreLight = new THREE.PointLight('#ffcf6e', 14, 15, 1.4);
    this.coreLight.position.set(0, 0.8, 0);
    this.worldGroup.add(this.coreLight);
  }

  _initBackgroundAndAurora() {
    // Deep cosmic background stars
    const bgCount = 1100;
    const bgGeo = new THREE.BufferGeometry();
    const bgPos = new Float32Array(bgCount * 3);
    const bgCol = new Float32Array(bgCount * 3);
    for (let i = 0; i < bgCount; i++) {
      const r = 34 + Math.random() * 44;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      bgPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      bgPos[i * 3 + 1] = r * Math.cos(phi);
      bgPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = Math.random();
      const c = new THREE.Color(tint < 0.5 ? '#d6eaff' : tint < 0.8 ? '#fff0c9' : '#c9b6ff');
      bgCol[i * 3] = c.r;
      bgCol[i * 3 + 1] = c.g;
      bgCol[i * 3 + 2] = c.b;
    }
    bgGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
    bgGeo.setAttribute('color', new THREE.BufferAttribute(bgCol, 3));
    const bgMat = new THREE.PointsMaterial({
      size: 0.24,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.bgStars = new THREE.Points(bgGeo, bgMat);
    this.scene.add(this.bgStars);

    // Dynamic Aurora Borealis Sky Curtain (oversized with wide soft falloff so edges never show)
    const auroraGeo = new THREE.PlaneGeometry(92, 36, 1, 1);
    this.auroraUniforms = {
      uTime: { value: 0 },
      uColorA: { value: this.currentAuroraA.clone() },
      uColorB: { value: this.currentAuroraB.clone() },
    };
    const auroraMat = new THREE.ShaderMaterial({
      vertexShader: AURORA_VERT,
      fragmentShader: AURORA_FRAG,
      uniforms: this.auroraUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
    this.auroraMesh.position.set(0, 7.5, -24);
    this.scene.add(this.auroraMesh);
  }

  _initFloor() {
    const geo = new THREE.PlaneGeometry(11.2, 11.2);
    this.floorUniforms = {
      uTime: { value: 0 },
      uAccent: { value: this.currentAccent.clone() },
      uExplode: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: AURORA_VERT,
      fragmentShader: FLOOR_FRAG,
      uniforms: this.floorUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.floorMesh = new THREE.Mesh(geo, mat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.y = -3.62;
    this.worldGroup.add(this.floorMesh);
  }

  _initMainParticles() {
    const data = buildParticleFormations(this.particleCount);
    this.particleData = data;

    const geo = new THREE.BufferGeometry();
    const initialId = SHAPE_MODES[0].id;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data.formations[initialId]), 3));
    geo.setAttribute('aPosTarget', new THREE.BufferAttribute(new Float32Array(data.formations[initialId]), 3));
    geo.setAttribute('aColorA', new THREE.BufferAttribute(new Float32Array(data.colors[initialId]), 3));
    geo.setAttribute('aColorB', new THREE.BufferAttribute(new Float32Array(data.colors[initialId]), 3));
    geo.setAttribute('aChaos', new THREE.BufferAttribute(data.chaos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(data.sizes, 1));
    geo.setAttribute('aDelay', new THREE.BufferAttribute(data.delays, 1));

    this.particleUniforms = {
      uTime: { value: 0 },
      uMorph: { value: 1.0 },
      uExplode: { value: this.currentExplode },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uHeartBeat: { value: 0.0 },
      uAttract: { value: 0.0 },
      uAttractPoint: { value: this.attractPoint },
      uShockwave: { value: 0.0 },
      uPointer3D: { value: this.pointer3D },
      uPointerActive: { value: 0.0 },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      uniforms: this.particleUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.particlePoints = new THREE.Points(geo, mat);
    this.worldGroup.add(this.particlePoints);
  }

  _initOrnaments() {
    this.ornamentData = buildOrnamentTargets(this.ornamentTotal);
    const perGroup = Math.floor(this.ornamentTotal / 3);
    this.ornamentGroups = [];

    const specs = [
      {
        geo: new THREE.OctahedronGeometry(0.145, 0),
        mat: new THREE.MeshStandardMaterial({
          color: '#ffd978',
          emissive: '#946210',
          emissiveIntensity: 0.45,
          metalness: 0.94,
          roughness: 0.14,
        }),
        palette: ['#ffdf80', '#fff2c2', '#f7b940'],
      },
      {
        geo: new THREE.SphereGeometry(0.135, 16, 16),
        mat: new THREE.MeshStandardMaterial({
          color: '#ffffff',
          emissive: '#3a0e1d',
          emissiveIntensity: 0.32,
          metalness: 0.9,
          roughness: 0.12,
        }),
        palette: ['#d91e48', '#15a87a', '#4cc9ff', '#ff8fb1', '#ffcf66'],
      },
      {
        geo: new THREE.BoxGeometry(0.18, 0.18, 0.18),
        mat: new THREE.MeshStandardMaterial({
          color: '#ffffff',
          emissive: '#4d2b0a',
          emissiveIntensity: 0.35,
          metalness: 0.82,
          roughness: 0.22,
        }),
        palette: ['#c9184a', '#ffd166', '#2ec4b6', '#f4a261'],
      },
    ];

    const initialPos = this.ornamentData.targets[SHAPE_MODES[0].id];
    this.ornamentCurrentPos = new Float32Array(this.ornamentData.chaos);

    specs.forEach((spec, gIdx) => {
      const start = gIdx * perGroup;
      const count = gIdx === 2 ? this.ornamentTotal - start : perGroup;
      const mesh = new THREE.InstancedMesh(spec.geo, spec.mat, count);
      const col = new THREE.Color();
      for (let i = 0; i < count; i++) {
        col.set(spec.palette[i % spec.palette.length]);
        mesh.setColorAt(i, col);
      }
      mesh.instanceColor.needsUpdate = true;
      this.worldGroup.add(mesh);
      this.ornamentGroups.push({ mesh, start, count });
    });

    // Keep reference to initial positions
    this._ornamentTargetArr = initialPos;
  }

  _initCrownStar() {
    this.starGroup = new THREE.Group();

    // Sculpted 3D double-tetrahedron crystal Bethlehem Star
    const starMat = new THREE.MeshStandardMaterial({
      color: '#ffe9a8',
      emissive: '#f5b83d',
      emissiveIntensity: 0.95,
      metalness: 0.92,
      roughness: 0.12,
    });
    const oct1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), starMat);
    oct1.scale.set(0.68, 1.38, 0.68);
    const oct2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), starMat);
    oct2.scale.set(1.38, 0.68, 0.68);
    const oct3 = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), starMat);
    oct3.scale.set(0.68, 0.68, 1.38);

    // Subtle halo ring around the star
    const ringGeo = new THREE.TorusGeometry(0.62, 0.018, 10, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffe8a3',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    });
    this.starRing = new THREE.Mesh(ringGeo, ringMat);

    this.starGroup.add(oct1, oct2, oct3, this.starRing);
    this.starGroup.position.set(0, SHAPE_MODES[0].starY, 0);
    this.worldGroup.add(this.starGroup);
  }

  _initSnow() {
    const count = this.isMobile ? 750 : 1200;
    this.snowCount = count;
    const pos = new Float32Array(count * 3);
    this.snowVel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = Math.random() * 18 - 6;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 26;
      this.snowVel[i * 3] = (Math.random() - 0.5) * 0.45;
      this.snowVel[i * 3 + 1] = -(0.55 + Math.random() * 1.1);
      this.snowVel[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

    // Soft circular snow sprite generated on offscreen canvas
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(220,242,255,0.65)');
    grad.addColorStop(1, 'rgba(200,235,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);

    const mat = new THREE.PointsMaterial({
      size: 0.22,
      map: tex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snowPoints = new THREE.Points(geo, mat);
    this.scene.add(this.snowPoints);
    this._sparkTexture = tex;
  }

  _initFireworksAndTrails() {
    // Dynamic pool for 3D Fireworks + Magic Wand fingertip trails
    this.fxMax = 2400;
    this.fxPos = new Float32Array(this.fxMax * 3);
    this.fxVel = new Float32Array(this.fxMax * 3);
    this.fxCol = new Float32Array(this.fxMax * 3);
    this.fxLife = new Float32Array(this.fxMax);
    this.fxMaxLife = new Float32Array(this.fxMax);
    this.fxCursor = 0;

    for (let i = 0; i < this.fxMax; i++) {
      this.fxPos[i * 3 + 1] = 9999;
      this.fxLife[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.fxPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.fxCol, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.28,
      map: this._sparkTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fxPoints = new THREE.Points(geo, mat);
    this.scene.add(this.fxPoints);
  }

  _initShootingStars() {
    this.meteors = [];
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(6);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    for (let i = 0; i < 6; i++) {
      const g = geo.clone();
      const m = new THREE.LineBasicMaterial({
        color: i % 2 === 0 ? '#fff2bd' : '#9eeeff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(g, m);
      this.scene.add(line);
      this.meteors.push({
        line,
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
      });
    }
  }

  // =========================================================================
  // PUBLIC INTERACTIVE ACTIONS (for Touch, Gestures, Gyro, Director Mode)
  // =========================================================================

  setMode(index) {
    const nextIdx = ((index % SHAPE_MODES.length) + SHAPE_MODES.length) % SHAPE_MODES.length;
    if (nextIdx === this.modeIndex && !this.isMorphing) return SHAPE_MODES[this.modeIndex];

    const geo = this.particlePoints.geometry;
    const posA = geo.attributes.position.array;
    const posB = geo.attributes.aPosTarget.array;
    const colA = geo.attributes.aColorA.array;
    const colB = geo.attributes.aColorB.array;

    // Bake current interpolated state into A so mid-transition switches stay buttery smooth
    const m = this.morphProgress;
    for (let i = 0; i < posA.length; i++) {
      posA[i] = posA[i] + (posB[i] - posA[i]) * m;
      colA[i] = colA[i] + (colB[i] - colA[i]) * m;
    }

    const nextMode = SHAPE_MODES[nextIdx];
    posB.set(this.particleData.formations[nextMode.id]);
    colB.set(this.particleData.colors[nextMode.id]);

    geo.attributes.position.needsUpdate = true;
    geo.attributes.aPosTarget.needsUpdate = true;
    geo.attributes.aColorA.needsUpdate = true;
    geo.attributes.aColorB.needsUpdate = true;

    this.modeIndex = nextIdx;
    this.morphProgress = 0.0;
    this.isMorphing = true;
    this._ornamentTargetArr = this.ornamentData.targets[nextMode.id];

    this.targetAccent.set(nextMode.accent);
    this.targetAuroraA.set(nextMode.auroraA);
    this.targetAuroraB.set(nextMode.auroraB);

    // Gently re-gather if currently exploded so the new shape reveals dramatically
    if (this.targetExplode > 0.55) {
      this.targetExplode = 0.0;
    }

    return nextMode;
  }

  nextMode() {
    return this.setMode(this.modeIndex + 1);
  }

  setExplode(value) {
    this.introDone = true;
    this.targetExplode = THREE.MathUtils.clamp(value, 0, 1);
  }

  toggleExplode() {
    this.introDone = true;
    this.targetExplode = this.targetExplode > 0.45 ? 0.0 : 1.0;
    return this.targetExplode > 0.45;
  }

  rotateBy(deltaYaw, deltaPitch) {
    this.targetYaw += deltaYaw;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + deltaPitch, -0.45, 0.85);
  }

  setTargetCameraAngles(yaw, pitch) {
    this.targetYaw = yaw;
    this.targetPitch = THREE.MathUtils.clamp(pitch, -0.45, 0.85);
  }

  zoomBy(delta) {
    this.targetCamDist = THREE.MathUtils.clamp(this.targetCamDist + delta, 6.2, 20.5);
  }

  setGyroTilt(nx, ny) {
    this.gyroOffsetX = THREE.MathUtils.clamp(nx, -1, 1);
    this.gyroOffsetY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  screenToWorld(clientX, clientY) {
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    this._raycaster.setFromCamera(ndc, this.camera);
    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    this._plane.setFromNormalAndCoplanarPoint(camDir.negate(), new THREE.Vector3(0, 0.4, 0));
    const hit = new THREE.Vector3();
    this._raycaster.ray.intersectPlane(this._plane, hit);
    // Transform into worldGroup local space for particles
    return this.worldGroup.worldToLocal(hit.clone());
  }

  setChargePoint(clientX, clientY, strength) {
    const worldPt = this.screenToWorld(clientX, clientY);
    this.attractPoint.copy(worldPt);
    this.targetAttract = THREE.MathUtils.clamp(strength, 0, 1);
  }

  releaseChargeBurst(clientX, clientY, power = 1.0) {
    this.targetAttract = 0;
    this.shockwave = 0.85 * Math.min(power, 1.2);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.28 * power);

    const worldPos = this.screenToWorld(clientX, clientY);
    // Convert back to scene space for fireworks
    const scenePos = this.worldGroup.localToWorld(worldPos.clone());
    this.spawnFirework(scenePos, Math.floor(140 + power * 140));
    // Companion secondary bursts for luxury spectacle
    setTimeout(() => {
      const offset1 = scenePos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4.2, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 2.5));
      this.spawnFirework(offset1, 120);
    }, 180);
  }

  emitMagicTrail(clientX, clientY) {
    const localPt = this.screenToWorld(clientX, clientY);
    this.pointer3D.copy(localPt);
    this.pointerActive = 1.0;

    const scenePt = this.worldGroup.localToWorld(localPt.clone());
    const palette = ['#fff5cc', '#ffd166', SHAPE_MODES[this.modeIndex].accent, '#9ceeff'];
    const c = new THREE.Color();

    for (let k = 0; k < 5; k++) {
      const idx = this.fxCursor;
      this.fxCursor = (this.fxCursor + 1) % this.fxMax;
      const i3 = idx * 3;
      this.fxPos[i3] = scenePt.x + (Math.random() - 0.5) * 0.22;
      this.fxPos[i3 + 1] = scenePt.y + (Math.random() - 0.5) * 0.22;
      this.fxPos[i3 + 2] = scenePt.z + (Math.random() - 0.5) * 0.22;
      this.fxVel[i3] = (Math.random() - 0.5) * 0.9;
      this.fxVel[i3 + 1] = 0.35 + Math.random() * 0.85;
      this.fxVel[i3 + 2] = (Math.random() - 0.5) * 0.9;
      c.set(palette[Math.floor(Math.random() * palette.length)]);
      this.fxCol[i3] = c.r;
      this.fxCol[i3 + 1] = c.g;
      this.fxCol[i3 + 2] = c.b;
      this.fxMaxLife[idx] = 0.55 + Math.random() * 0.5;
      this.fxLife[idx] = this.fxMaxLife[idx];
    }
  }

  spawnFirework(origin = null, count = 180) {
    const center = origin
      ? origin.clone()
      : new THREE.Vector3(
          (Math.random() - 0.5) * 6.5,
          1.2 + Math.random() * 4.2,
          (Math.random() - 0.5) * 4.0
        );

    const palettes = [
      ['#fff5c0', '#ffcf5c', '#ff9f43'],
      ['#ff9eb5', '#ff4d7d', '#ffd6a5'],
      ['#80ecff', '#d6f8ff', '#a89cff'],
      ['#ffe58f', '#52e5a8', '#ffffff'],
    ];
    const pal = palettes[Math.floor(Math.random() * palettes.length)];
    const col = new THREE.Color();
    const isRing = Math.random() < 0.32;

    for (let i = 0; i < count; i++) {
      const idx = this.fxCursor;
      this.fxCursor = (this.fxCursor + 1) % this.fxMax;
      const i3 = idx * 3;

      this.fxPos[i3] = center.x;
      this.fxPos[i3 + 1] = center.y;
      this.fxPos[i3 + 2] = center.z;

      const speed = isRing ? 3.8 + Math.random() * 1.4 : 1.6 + Math.pow(Math.random(), 0.6) * 4.8;
      const theta = Math.random() * Math.PI * 2;
      const phi = isRing ? Math.PI / 2 + (Math.random() - 0.5) * 0.25 : Math.acos(2 * Math.random() - 1);

      this.fxVel[i3] = Math.sin(phi) * Math.cos(theta) * speed;
      this.fxVel[i3 + 1] = Math.cos(phi) * speed + 0.65;
      this.fxVel[i3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      col.set(pal[Math.floor(Math.random() * pal.length)]);
      this.fxCol[i3] = col.r * 1.3;
      this.fxCol[i3 + 1] = col.g * 1.3;
      this.fxCol[i3 + 2] = col.b * 1.3;

      this.fxMaxLife[idx] = 1.0 + Math.random() * 0.95;
      this.fxLife[idx] = this.fxMaxLife[idx];
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.16);
  }

  triggerMeteorBlizzard() {
    this.blizzardBoost = 1.0;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
    // Launch a dramatic shower of shooting stars & celebratory fireworks
    this.meteors.forEach((m, idx) => {
      setTimeout(() => this._spawnMeteor(m), idx * 140);
    });
    this.spawnFirework(new THREE.Vector3(-2.6, 3.8, -1.5), 160);
    setTimeout(() => this.spawnFirework(new THREE.Vector3(2.8, 4.2, -1.0), 160), 260);
  }

  _spawnMeteor(m) {
    m.active = true;
    m.life = 0;
    m.maxLife = 0.75 + Math.random() * 0.55;
    m.pos.set(-14 + Math.random() * 18, 9 + Math.random() * 7, -14 - Math.random() * 12);
    m.vel.set(14 + Math.random() * 10, -(6 + Math.random() * 5), 2 + Math.random() * 3);
  }

  _handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
    this.particleUniforms.uPixelRatio.value = this.renderer.getPixelRatio();
  }

  _animate() {
    this._raf = requestAnimationFrame(() => this._animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    // 1. Update morphing
    if (this.isMorphing) {
      this.morphProgress += dt / this.morphDuration;
      if (this.morphProgress >= 1.0) {
        this.morphProgress = 1.0;
        this.isMorphing = false;
      }
      this.particleUniforms.uMorph.value = this.morphProgress;
    }

    // 2. Smoothly blend explode, attract, shockwave, heartbeat, pointer ripple
    const explodeLerp = this.introDone ? 4.5 : 1.7;
    this.currentExplode = THREE.MathUtils.lerp(this.currentExplode, this.targetExplode, 1 - Math.exp(-explodeLerp * dt));
    if (!this.introDone && this.currentExplode < 0.03) {
      this.introDone = true;
    }

    this.attractStrength = THREE.MathUtils.lerp(this.attractStrength, this.targetAttract, 1 - Math.exp(-8 * dt));
    this.shockwave = Math.max(0, this.shockwave - dt * 1.45);
    this.pointerActive = Math.max(0, this.pointerActive - dt * 2.8);
    this.blizzardBoost = Math.max(0, this.blizzardBoost - dt * 0.25);

    const heartTarget = SHAPE_MODES[this.modeIndex].id === 'heart' ? 1.0 : 0.0;
    this.particleUniforms.uHeartBeat.value = THREE.MathUtils.lerp(
      this.particleUniforms.uHeartBeat.value,
      heartTarget,
      1 - Math.exp(-4 * dt)
    );

    this.particleUniforms.uTime.value = t;
    this.particleUniforms.uExplode.value = this.currentExplode;
    this.particleUniforms.uAttract.value = this.attractStrength;
    this.particleUniforms.uShockwave.value = this.shockwave;
    this.particleUniforms.uPointerActive.value = this.pointerActive;

    // 3. Smooth color palette transitions for aurora, floor & core light
    const colLerp = 1 - Math.exp(-2.8 * dt);
    this.currentAccent.lerp(this.targetAccent, colLerp);
    this.currentAuroraA.lerp(this.targetAuroraA, colLerp);
    this.currentAuroraB.lerp(this.targetAuroraB, colLerp);

    this.auroraUniforms.uTime.value = t;
    this.auroraUniforms.uColorA.value.copy(this.currentAuroraA);
    this.auroraUniforms.uColorB.value.copy(this.currentAuroraB);
    this.floorUniforms.uTime.value = t;
    this.floorUniforms.uAccent.value.copy(this.currentAccent);
    this.floorUniforms.uExplode.value = this.currentExplode;
    this.coreLight.color.copy(this.currentAccent);

    // 4. Camera smooth orbital damping + gyro parallax + firework micro-shake
    this.targetYaw += this.autoRotateSpeed * dt;
    this.yaw = THREE.MathUtils.lerp(this.yaw, this.targetYaw, 1 - Math.exp(-6.5 * dt));
    this.pitch = THREE.MathUtils.lerp(this.pitch, this.targetPitch, 1 - Math.exp(-6.5 * dt));
    this.camDist = THREE.MathUtils.lerp(this.camDist, this.targetCamDist, 1 - Math.exp(-6.0 * dt));

    const effYaw = this.yaw + this.gyroOffsetX * 0.35;
    const effPitch = THREE.MathUtils.clamp(this.pitch + this.gyroOffsetY * 0.22, -0.5, 0.9);

    let sx = 0, sy = 0;
    if (this.shakeIntensity > 0.002) {
      sx = (Math.random() - 0.5) * this.shakeIntensity;
      sy = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-7.5 * dt);
    }

    this.camera.position.set(
      Math.sin(effYaw) * Math.cos(effPitch) * this.camDist + sx,
      Math.sin(effPitch) * this.camDist + 0.55 + sy,
      Math.cos(effYaw) * Math.cos(effPitch) * this.camDist
    );
    this.camera.lookAt(0, 0.35, 0);

    // Keep aurora gracefully facing camera backdrop
    this.auroraMesh.position.set(
      -Math.sin(effYaw) * 26,
      7.2,
      -Math.cos(effYaw) * 26
    );
    this.auroraMesh.lookAt(0, 4.0, 0);

    // 5. Crown Star animation
    const mode = SHAPE_MODES[this.modeIndex];
    const targetStarY = THREE.MathUtils.lerp(mode.starY, mode.starY + 3.2, this.currentExplode);
    this.starGroup.position.y = THREE.MathUtils.lerp(this.starGroup.position.y, targetStarY, 1 - Math.exp(-4 * dt));
    const sScale = mode.starScale * (1.0 + Math.sin(t * 3.0) * 0.07) * (1.0 - this.currentExplode * 0.3);
    this.starGroup.scale.setScalar(THREE.MathUtils.lerp(this.starGroup.scale.x, sScale, 1 - Math.exp(-5 * dt)));
    this.starGroup.rotation.y = t * 0.9;
    this.starRing.rotation.x = t * 1.1;
    this.starRing.rotation.z = t * 0.65;

    // 6. Update InstancedMesh 3D luxury ornaments
    const ornTarget = this._ornamentTargetArr;
    const ornChaos = this.ornamentData.chaos;
    const ornScales = this.ornamentData.scales;
    const ornPhases = this.ornamentData.phases;
    const ornLerp = 1 - Math.exp(-3.4 * dt);

    for (const grp of this.ornamentGroups) {
      for (let i = 0; i < grp.count; i++) {
        const gIdx = grp.start + i;
        const i3 = gIdx * 3;
        const tx = THREE.MathUtils.lerp(ornTarget[i3], ornChaos[i3], this.currentExplode);
        const ty = THREE.MathUtils.lerp(ornTarget[i3 + 1], ornChaos[i3 + 1], this.currentExplode);
        const tz = THREE.MathUtils.lerp(ornTarget[i3 + 2], ornChaos[i3 + 2], this.currentExplode);

        this.ornamentCurrentPos[i3] += (tx - this.ornamentCurrentPos[i3]) * ornLerp;
        this.ornamentCurrentPos[i3 + 1] += (ty - this.ornamentCurrentPos[i3 + 1]) * ornLerp;
        this.ornamentCurrentPos[i3 + 2] += (tz - this.ornamentCurrentPos[i3 + 2]) * ornLerp;

        const ph = ornPhases[gIdx];
        this._dummy.position.set(
          this.ornamentCurrentPos[i3],
          this.ornamentCurrentPos[i3 + 1] + Math.sin(t * 1.6 + ph) * 0.08,
          this.ornamentCurrentPos[i3 + 2]
        );
        this._dummy.rotation.set(t * 0.7 + ph, t * 0.95 + ph, t * 0.4);
        const sc = ornScales[gIdx] * (1.0 + this.currentExplode * 0.25);
        this._dummy.scale.setScalar(sc);
        this._dummy.updateMatrix();
        grp.mesh.setMatrixAt(i, this._dummy.matrix);
      }
      grp.mesh.instanceMatrix.needsUpdate = true;
    }

    // 7. Snow particles (accelerated & golden-swirled during Blizzard Shake)
    const snowArr = this.snowPoints.geometry.attributes.position.array;
    const windSpeed = 1.0 + this.blizzardBoost * 4.5;
    for (let i = 0; i < this.snowCount; i++) {
      const i3 = i * 3;
      snowArr[i3] += (this.snowVel[i3] * windSpeed + Math.sin(t * 0.8 + i) * 0.28) * dt;
      snowArr[i3 + 1] += this.snowVel[i3 + 1] * (1.0 + this.blizzardBoost * 2.4) * dt;
      snowArr[i3 + 2] += (this.snowVel[i3 + 2] * windSpeed + Math.cos(t * 0.7 + i) * 0.28) * dt;

      if (snowArr[i3 + 1] < -5.8) {
        snowArr[i3 + 1] = 11.5;
        snowArr[i3] = (Math.random() - 0.5) * 26;
        snowArr[i3 + 2] = (Math.random() - 0.5) * 26;
      }
    }
    this.snowPoints.geometry.attributes.position.needsUpdate = true;

    // 8. Fireworks & Magic Trail pool update
    let fxDirty = false;
    for (let i = 0; i < this.fxMax; i++) {
      if (this.fxLife[i] > 0) {
        fxDirty = true;
        this.fxLife[i] -= dt;
        const i3 = i * 3;
        if (this.fxLife[i] <= 0) {
          this.fxPos[i3 + 1] = 9999;
        } else {
          this.fxVel[i3] *= Math.exp(-1.55 * dt);
          this.fxVel[i3 + 1] = this.fxVel[i3 + 1] * Math.exp(-1.35 * dt) - 1.65 * dt;
          this.fxVel[i3 + 2] *= Math.exp(-1.55 * dt);
          this.fxPos[i3] += this.fxVel[i3] * dt;
          this.fxPos[i3 + 1] += this.fxVel[i3 + 1] * dt;
          this.fxPos[i3 + 2] += this.fxVel[i3 + 2] * dt;
          const fade = Math.max(0, this.fxLife[i] / this.fxMaxLife[i]);
          this.fxCol[i3] *= 0.988 + fade * 0.012;
          this.fxCol[i3 + 1] *= 0.988 + fade * 0.012;
          this.fxCol[i3 + 2] *= 0.988 + fade * 0.012;
        }
      }
    }
    if (fxDirty) {
      this.fxPoints.geometry.attributes.position.needsUpdate = true;
      this.fxPoints.geometry.attributes.color.needsUpdate = true;
    }

    // 9. Shooting stars (occasional ambient + meteor shower on shake)
    if (Math.random() < dt * 0.28) {
      const idle = this.meteors.find((m) => !m.active);
      if (idle) this._spawnMeteor(idle);
    }
    for (const m of this.meteors) {
      if (!m.active) continue;
      m.life += dt;
      if (m.life >= m.maxLife) {
        m.active = false;
        m.line.material.opacity = 0;
        continue;
      }
      m.pos.addScaledVector(m.vel, dt);
      const arr = m.line.geometry.attributes.position.array;
      arr[0] = m.pos.x;
      arr[1] = m.pos.y;
      arr[2] = m.pos.z;
      arr[3] = m.pos.x - m.vel.x * 0.14;
      arr[4] = m.pos.y - m.vel.y * 0.14;
      arr[5] = m.pos.z - m.vel.z * 0.14;
      m.line.geometry.attributes.position.needsUpdate = true;
      const env = Math.sin((m.life / m.maxLife) * Math.PI);
      m.line.material.opacity = env * 0.92;
    }

    this.bgStars.rotation.y = t * 0.012;

    this.composer.render();
  }
}
