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
  uniform float uPointBoost;
  uniform float uCamScale;

  attribute vec3 aPosTarget;
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute vec3 aChaos;
  attribute float aSize;
  attribute float aDelay;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vSparkle;

  float easeInOutCubic(float t) {
    return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  }

  void main() {
    float localMorph = clamp((uMorph * 1.38) - aDelay * 0.38, 0.0, 1.0);
    float m = easeInOutCubic(localMorph);

    vec3 basePos = mix(position, aPosTarget, m);

    // Spiral swirl arc during morph
    float arc = sin(m * 3.14159265);
    float swirlAngle = arc * (1.8 + aDelay * 2.4);
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);
    basePos.xz = mat2(cs, -sn, sn, cs) * basePos.xz;
    basePos.y += arc * (aDelay - 0.5) * 1.4;

    // Gentle living breath
    float phase = uTime * (0.9 + aDelay * 0.9) + aDelay * 6.2831;
    basePos.x += sin(phase) * 0.04;
    basePos.y += cos(phase * 1.15) * 0.04;
    basePos.z += sin(phase * 0.85) * 0.04;

    // Heartbeat pulse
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

    // Long-press gravitational vortex attraction
    if (uAttract > 0.001) {
      vec3 toCenter = uAttractPoint - pos;
      float dist = length(toCenter) + 0.001;
      float pull = uAttract * smoothstep(9.0, 0.2, dist) * 0.72;
      vec3 swirl = normalize(cross(toCenter, vec3(0.0, 1.0, 0.25)) + 0.0001);
      pos += toCenter * pull + swirl * (uAttract * 0.85 * smoothstep(7.0, 0.5, dist));
    }

    // Shockwave push
    if (uShockwave > 0.001) {
      vec3 away = pos - uAttractPoint;
      float d = length(away) + 0.1;
      float ring = exp(-pow((d - (1.0 - uShockwave) * 9.5) * 1.2, 2.0));
      pos += normalize(away) * ring * uShockwave * 1.45;
    }

    // Fingertip ripple repulsion
    if (uPointerActive > 0.01) {
      vec3 diff = pos - uPointer3D;
      float d = length(diff);
      if (d < 2.2) {
        float push = (1.0 - d / 2.2) * 0.55 * uPointerActive;
        pos += normalize(diff + 0.001) * push;
      }
    }

    vec3 col = mix(aColorA, aColorB, m);
    float energyFlash = arc * 0.32 + uAttract * 0.42 + uShockwave * 0.35;
    vColor = mix(col, vec3(1.0, 0.94, 0.78), clamp(energyFlash * 0.5, 0.0, 0.7));

    vTwinkle = 0.64 + 0.36 * sin(uTime * (2.6 + aDelay * 4.5) + aDelay * 37.0);
    vSparkle = step(0.84, fract(aDelay * 19.73));

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float sizeScale = aSize * uPointBoost * (1.0 + expEase * 0.26 + arc * 0.22 + uAttract * 0.18);
    gl_PointSize = clamp(sizeScale * uPixelRatio * uCamScale * (42.0 / max(-mvPosition.z, 1.4)), 1.8, 24.0);
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  uniform float uBrightBoost;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vSparkle;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    float core = exp(-d * d * 34.0);
    float halo = pow(max(0.0, 1.0 - d * 2.0), 2.4) * 0.56;

    float crossFlare = 0.0;
    if (vSparkle > 0.5) {
      float ax = exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 6.8);
      float ay = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 6.8);
      crossFlare = (ax + ay) * 0.56;
    }

    float intensity = (core * 0.92 + halo * 0.64 + crossFlare * 0.5) * vTwinkle * uBrightBoost;
    vec3 finalCol = vColor * intensity * 1.18 + vec3(1.0, 0.96, 0.88) * core * 0.18;
    gl_FragColor = vec4(finalCol, clamp(intensity, 0.0, 0.95));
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
  uniform float uFlash;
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
    float alpha = ribbon * curtain * verticalFade * edgeFade * (0.16 + uFlash * 0.32);
    gl_FragColor = vec4(col * (0.95 + uFlash * 0.85), alpha);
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
    float ring1 = exp(-pow((r - 0.36) * 42.0, 2.0));
    float ring2 = exp(-pow((r - 0.62) * 38.0, 2.0));
    float ring3 = exp(-pow((r - 0.84) * 32.0, 2.0));

    float rays = pow(abs(cos(angle * 6.0 + uTime * 0.28)), 16.0) * smoothstep(0.86, 0.25, r) * smoothstep(0.14, 0.32, r);
    float ticks = pow(abs(cos(angle * 24.0 - uTime * 0.45)), 12.0) * exp(-pow((r - 0.73) * 24.0, 2.0));
    float ripple = exp(-pow((r - fract(uTime * 0.22)) * 24.0, 2.0)) * (1.0 - r);
    float centerGlow = exp(-r * r * 5.2) * 0.38;

    float intensity = (ring1 * 0.46 + ring2 * 0.38 + ring3 * 0.32 + rays * 0.32 + ticks * 0.38 + ripple * 0.24 + centerGlow * 0.48);
    intensity *= smoothstep(1.0, 0.78, r) * (1.0 - uExplode * 0.68);

    vec3 col = mix(vec3(0.28, 0.72, 0.95), uAccent, 0.76);
    gl_FragColor = vec4(col * intensity * 0.85, clamp(intensity * 0.78, 0.0, 0.68));
  }
`;

// Fresnel Glass Sphere Shader for Crystal Snow Globe mode
const GLOBE_VERT = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const GLOBE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec2 vUv;

  void main() {
    if (uOpacity < 0.005) discard;
    float ndotv = clamp(abs(dot(normalize(vNormalWorld), normalize(vViewDir))), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.6);
    float rimSpark = pow(1.0 - ndotv, 6.5);

    // Subtle diagonal glass specular reflection streak
    float spec = exp(-pow((vUv.y - 0.68 - sin(vUv.x * 6.283 + uTime * 0.25) * 0.06) * 14.0, 2.0)) * fresnel * 0.75;

    vec3 iceBlue = vec3(0.32, 0.82, 1.0);
    vec3 highlight = vec3(0.88, 0.98, 1.0);
    vec3 col = mix(iceBlue, highlight, rimSpark) * (fresnel * 1.15 + spec);
    float alpha = clamp((fresnel * 0.72 + rimSpark * 0.45 + spec) * uOpacity, 0.0, 0.88);
    gl_FragColor = vec4(col, alpha);
  }
`;

// Cinematic distant shooting-star ribbon shader (pinpoint hot head + exponential silky tail fade)
const METEOR_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying vec2 vUv;

  void main() {
    if (uAlpha < 0.005) discard;
    // vUv.y = 1 at head, 0 at tail end; vUv.x = 0.5 at beam spine
    float dx = abs(vUv.x - 0.5) * 2.0;
    float spine = exp(-dx * dx * 16.0);
    float tailFade = pow(clamp(vUv.y, 0.0, 1.0), 2.8);
    float tipDrop = smoothstep(1.0, 0.94, vUv.y);

    // Pinpoint starlike head flare near vUv.y = 0.94
    vec2 headDelta = vec2((vUv.x - 0.5) * 1.4, (vUv.y - 0.94) * 18.0);
    float headCore = exp(-dot(headDelta, headDelta) * 14.0);

    float intensity = (spine * tailFade * tipDrop * 0.92 + headCore * 1.65) * uAlpha;
    vec3 col = mix(uColor, vec3(1.0, 0.99, 0.96), clamp(headCore * 0.85 + pow(vUv.y, 4.0) * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(col * intensity * 1.45, clamp(intensity, 0.0, 1.0));
  }
`;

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
    this.particleCount = this.isMobile ? 16000 : 22000;
    this.ornamentTotal = this.isMobile ? 280 : 420;

    this.modeIndex = 0;
    this.morphProgress = 1.0;
    this.morphDuration = 1.55;
    this.isMorphing = false;

    this.targetExplode = 0.0;
    this.currentExplode = 1.0;
    this.introDone = false;

    this.yaw = 0.0;
    this.targetYaw = 0.0;
    this.pitch = 0.14;
    this.targetPitch = 0.14;
    this.camDist = this._computeIdealCamDist();
    this.targetCamDist = this.camDist;
    this.autoRotateSpeed = 0.24;
    this.gyroOffsetX = 0;
    this.gyroOffsetY = 0;
    this.shakeIntensity = 0;

    this.attractStrength = 0;
    this.targetAttract = 0;
    this.attractPoint = new THREE.Vector3(0, 0.5, 0);
    this.shockwave = 0;

    this.pointer3D = new THREE.Vector3(0, 0, 0);
    this.pointerActive = 0;

    this.blizzardBoost = 0;
    this.auroraFlash = 0;

    // Smooth per-mode visual scalars
    this.currentPointBoost = SHAPE_MODES[0].pointBoost;
    this.currentBrightBoost = SHAPE_MODES[0].brightBoost;
    this.currentOrnScale = SHAPE_MODES[0].ornScale;
    this.currentGlobeAlpha = SHAPE_MODES[0].globeAlpha;
    this.currentCoreAlpha = SHAPE_MODES[0].coreGlowAlpha;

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
    this._upVec = new THREE.Vector3(0, 1, 0);
    this._tempDir = new THREE.Vector3();

    this._initRenderer();
    this._initScene();
    this._initBackgroundAndAurora();
    this._initFloor();
    this._initMainParticles();
    this._initOrnaments();
    this._initCrownStar();
    this._initCrystalGlobeAndCore();
    this._initSnow();
    this._initFireworksAndTrails();
    this._initShootingStars();

    this._onResize = this._handleResize.bind(this);
    window.addEventListener('resize', this._onResize);

    setTimeout(() => {
      if (!this.introDone) {
        this.targetExplode = 0.0;
      }
    }, 350);

    this._animate();
  }

  // Ensures full 3D formations (Globe, Galaxy, Tree, Heart, Gift) fit cleanly inside narrow portrait phones!
  _computeIdealCamDist() {
    const w = Math.max(window.innerWidth, 1);
    const h = Math.max(window.innerHeight, 1);
    const aspect = w / h;
    const vFovRad = THREE.MathUtils.degToRad(46);
    const halfTanV = Math.tan(vFovRad / 2);
    const halfTanH = halfTanV * aspect;
    // Keep horizontal radius >= 4.45 units and vertical radius >= 5.2 units with breathing margin
    const distW = 4.45 / Math.max(halfTanH, 0.14);
    const distH = 5.3 / halfTanV;
    return THREE.MathUtils.clamp(Math.max(distW, distH), 12.2, 24.5);
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    // Allow true retina clarity (up to 3x on high-DPI OLED phones)
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#02040a');
    this.scene.fog = new THREE.FogExp2('#02040a', 0.015);
    this.scene.environment = createProceduralEnvMap(this.renderer);

    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 140);
    this.camera.position.set(0, 1.4, this.camDist);

    // WebGL2 hardware 4x MSAA HalfFloat render target so mobile edges stay razor sharp!
    const rtWidth = Math.floor(window.innerWidth * dpr);
    const rtHeight = Math.floor(window.innerHeight * dpr);
    const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples: this.renderer.capabilities.isWebGL2 ? 4 : 0,
    });

    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    // Tight, jewel-like cinematic Bloom (low radius + high threshold = zero muddy blur!)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.32, // subtle crisp sparkle strength
      0.24, // tight radius (no giant hazy blobs on mobile)
      0.72 // only brightest highlights bloom
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  _initScene() {
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    const ambient = new THREE.AmbientLight('#8fb8ff', 0.58);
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

    const auroraGeo = new THREE.PlaneGeometry(92, 36, 1, 1);
    this.auroraUniforms = {
      uTime: { value: 0 },
      uColorA: { value: this.currentAuroraA.clone() },
      uColorB: { value: this.currentAuroraB.clone() },
      uFlash: { value: 0 },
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
      uPointBoost: { value: this.currentPointBoost },
      uBrightBoost: { value: this.currentBrightBoost },
      uCamScale: { value: this.camDist / 13.2 },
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

    // Replace bulky boxes with luxury Swarovski-cut crystal pendulums, mirror pearls & faceted diamonds
    const prismGeo = new THREE.OctahedronGeometry(0.115, 0);
    prismGeo.scale(0.68, 1.55, 0.68);

    const specs = [
      {
        geo: new THREE.OctahedronGeometry(0.12, 0),
        mat: new THREE.MeshStandardMaterial({
          color: '#ffe38e',
          emissive: '#8f5d0c',
          emissiveIntensity: 0.35,
          metalness: 0.96,
          roughness: 0.08,
        }),
        palette: ['#ffe082', '#fff4cc', '#f6b83b'],
      },
      {
        geo: new THREE.SphereGeometry(0.11, 24, 24),
        mat: new THREE.MeshStandardMaterial({
          color: '#ffffff',
          emissive: '#220612',
          emissiveIntensity: 0.25,
          metalness: 0.94,
          roughness: 0.08,
        }),
        palette: ['#e11d48', '#10b981', '#38bdf8', '#fb7185', '#facc15'],
      },
      {
        geo: prismGeo,
        mat: new THREE.MeshStandardMaterial({
          color: '#ffffff',
          emissive: '#1e1b4b',
          emissiveIntensity: 0.32,
          metalness: 0.95,
          roughness: 0.06,
        }),
        palette: ['#ffe08a', '#7ce8ff', '#ff85b3', '#5eead4'],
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

    this._ornamentTargetArr = initialPos;
  }

  _initCrownStar() {
    this.starGroup = new THREE.Group();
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

  _initCrystalGlobeAndCore() {
    // 1. Translucent Fresnel Glass Sphere (visible cleanly in Crystal Globe mode)
    const globeGeo = new THREE.SphereGeometry(3.92, 48, 36);
    this.globeUniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    };
    const globeMat = new THREE.ShaderMaterial({
      vertexShader: GLOBE_VERT,
      fragmentShader: GLOBE_FRAG,
      uniforms: this.globeUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
    this.crystalGlobeMesh = new THREE.Mesh(globeGeo, globeMat);
    this.crystalGlobeMesh.position.set(0, 0.35, 0);
    this.worldGroup.add(this.crystalGlobeMesh);

    // 2. Radiant Galactic Core Sprite (gives Nebula Galaxy an unmistakable cosmic center)
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0.0, 'rgba(255, 248, 220, 1.0)');
    grad.addColorStop(0.18, 'rgba(255, 212, 128, 0.85)');
    grad.addColorStop(0.45, 'rgba(168, 118, 255, 0.35)');
    grad.addColorStop(0.75, 'rgba(64, 160, 255, 0.1)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    const coreTex = new THREE.CanvasTexture(c);
    this.coreGlowMat = new THREE.SpriteMaterial({
      map: coreTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreGlowSprite = new THREE.Sprite(this.coreGlowMat);
    this.coreGlowSprite.position.set(0, 0.35, 0);
    this.coreGlowSprite.scale.set(5.4, 5.4, 1);
    this.worldGroup.add(this.coreGlowSprite);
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
      size: 0.115,
      map: tex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snowPoints = new THREE.Points(geo, mat);
    this.scene.add(this.snowPoints);
    this._sparkTexture = tex;
  }

  _initFireworksAndTrails() {
    this.fxMax = 3400;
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
      size: 0.3,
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

  /**
   * Cinematic Deep-Sky Distant Shooting Stars (Ultra-thin GLSL gradient trails in starry sky)
   */
  _initShootingStars() {
    this.meteors = [];
    // Slender ribbon plane: width 0.24, length 11.5 (distant perspective makes it razor-fine & silky)
    const ribbonGeo = new THREE.PlaneGeometry(0.26, 11.5, 1, 1);
    ribbonGeo.translate(0, -5.4, 0); // head at y≈0, tail extending backward to -11.15

    const meteorColors = ['#fff2c2', '#9ceeff', '#ffe08a', '#ffd1e3', '#c8f4ff'];

    for (let i = 0; i < 22; i++) {
      const hex = meteorColors[i % meteorColors.length];
      const uniforms = {
        uColor: { value: new THREE.Color(hex) },
        uAlpha: { value: 0 },
      };
      const mat = new THREE.ShaderMaterial({
        vertexShader: AURORA_VERT,
        fragmentShader: METEOR_FRAG,
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ribbonGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);

      this.meteors.push({
        mesh,
        uniforms,
        colorHex: hex,
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
      });
    }
  }

  // Spawn an ultra-refined distant shooting star high across the deep starry sky backdrop
  _spawnMeteor(m, dramatic = false) {
    m.active = true;
    m.life = 0;
    m.maxLife = dramatic ? 0.95 + Math.random() * 0.65 : 0.85 + Math.random() * 0.55;

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, this._upVec).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();

    // Place deep in the starry backdrop (behind the 3D centerpiece) so meteors look truly celestial!
    const depth = this.camDist + (dramatic ? 14 + Math.random() * 18 : 18 + Math.random() * 18);
    const halfVisW = depth * Math.tan(THREE.MathUtils.degToRad(23)) * this.camera.aspect;
    const halfVisH = depth * Math.tan(THREE.MathUtils.degToRad(23));

    const startRight = (Math.random() * 1.5 - 0.15) * halfVisW;
    const startUp = (0.28 + Math.random() * 0.82) * halfVisH;

    m.pos
      .copy(this.camera.position)
      .addScaledVector(forward, depth)
      .addScaledVector(right, startRight)
      .addScaledVector(camUp, startUp);

    // Unified radiant angle (like a real Perseid/Geminid meteor shower!)
    const speed = dramatic ? 26 + Math.random() * 14 : 22 + Math.random() * 10;
    m.vel
      .copy(right)
      .multiplyScalar(-0.82 - (Math.random() - 0.5) * 0.08)
      .addScaledVector(camUp, -0.57 - (Math.random() - 0.5) * 0.08)
      .normalize()
      .multiplyScalar(speed);

    const lenScale = dramatic ? 0.85 + Math.random() * 0.75 : 0.65 + Math.random() * 0.45;
    m.mesh.scale.set(0.85 + Math.random() * 0.35, lenScale, 1);
    m.mesh.position.copy(m.pos);
    m.mesh.visible = true;
  }

  // =========================================================================
  // PUBLIC INTERACTIVE ACTIONS
  // =========================================================================

  setMode(index) {
    const nextIdx = ((index % SHAPE_MODES.length) + SHAPE_MODES.length) % SHAPE_MODES.length;
    if (nextIdx === this.modeIndex && !this.isMorphing) return SHAPE_MODES[this.modeIndex];

    const geo = this.particlePoints.geometry;
    const posA = geo.attributes.position.array;
    const posB = geo.attributes.aPosTarget.array;
    const colA = geo.attributes.aColorA.array;
    const colB = geo.attributes.aColorB.array;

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

    // Smoothly elevate camera to a majestic overhead angle for Nebula Galaxy so all 4 spiral arms shine from 360°!
    this.targetPitch = nextMode.id === 'galaxy' ? 0.72 : 0.16;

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

  zoomBy(delta) {
    this.targetCamDist = THREE.MathUtils.clamp(this.targetCamDist + delta, 8.0, 32.0);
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
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.26 * power);

    const worldPos = this.screenToWorld(clientX, clientY);
    const scenePos = this.worldGroup.localToWorld(worldPos.clone());
    this.spawnFirework(scenePos, Math.floor(170 + power * 140));
    setTimeout(() => {
      const offset1 = scenePos.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 4.2, 1.4 + Math.random() * 1.8, (Math.random() - 0.5) * 2.5)
      );
      this.spawnFirework(offset1, 140);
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

  spawnFirework(origin = null, count = 210) {
    let center;
    if (origin) {
      center = origin.clone();
    } else {
    // Spawn gracefully in upper distant sky above the centerpiece
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, this._upVec).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();
    center = this.camera.position
      .clone()
      .addScaledVector(forward, this.camDist * 1.15)
      .addScaledVector(right, (Math.random() - 0.5) * 7.2)
      .addScaledVector(camUp, 2.2 + Math.random() * 4.2);
    }

    const palettes = [
      ['#fff5b8', '#ffcf4d', '#ff9233'],
      ['#ff9eb8', '#ff3b74', '#ffd6a5'],
      ['#7ceeff', '#d6f8ff', '#a89cff'],
      ['#ffe58f', '#34e89e', '#ffffff'],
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

      const speed = isRing ? 4.2 + Math.random() * 1.4 : 1.9 + Math.pow(Math.random(), 0.58) * 5.4;
      const theta = Math.random() * Math.PI * 2;
      const phi = isRing ? Math.PI / 2 + (Math.random() - 0.5) * 0.22 : Math.acos(2 * Math.random() - 1);

      this.fxVel[i3] = Math.sin(phi) * Math.cos(theta) * speed;
      this.fxVel[i3 + 1] = Math.cos(phi) * speed + 0.7;
      this.fxVel[i3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      col.set(pal[Math.floor(Math.random() * pal.length)]);
      this.fxCol[i3] = col.r * 1.45;
      this.fxCol[i3 + 1] = col.g * 1.45;
      this.fxCol[i3 + 2] = col.b * 1.45;

      this.fxMaxLife[idx] = 1.15 + Math.random() * 1.05;
      this.fxLife[idx] = this.fxMaxLife[idx];
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.18);
  }

  /**
   * Unmissable 3-second Meteor Shower + 5-Burst Aurora Fireworks + Blizzard Boost
   */
  triggerMeteorBlizzard() {
    this.blizzardBoost = 1.05;
    this.auroraFlash = 0.9;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);

    // Refined distant Geminid-style meteor shower (22 silky streaks over 3.2 seconds)
    this.meteors.forEach((m, idx) => {
      const delay = idx < 5 ? idx * 95 : 420 + (idx - 5) * 165;
      setTimeout(() => this._spawnMeteor(m, true), delay);
    });

    // 4 delicate distant high-sky golden fireworks
    const fwDelays = [120, 620, 1250, 1950];
    fwDelays.forEach((d) => {
      setTimeout(() => this.spawnFirework(null, 170), d);
    });
  }

  _handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.targetCamDist = this._computeIdealCamDist();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
    this.particleUniforms.uPixelRatio.value = this.renderer.getPixelRatio();
  }

  _animate() {
    this._raf = requestAnimationFrame(() => this._animate());

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    const mode = SHAPE_MODES[this.modeIndex];

    // 1. Morphing
    if (this.isMorphing) {
      this.morphProgress += dt / this.morphDuration;
      if (this.morphProgress >= 1.0) {
        this.morphProgress = 1.0;
        this.isMorphing = false;
      }
      this.particleUniforms.uMorph.value = this.morphProgress;
    }

    // 2. Smooth per-mode & interactive scalars
    const smooth = 1 - Math.exp(-3.6 * dt);
    this.currentPointBoost = THREE.MathUtils.lerp(this.currentPointBoost, mode.pointBoost, smooth);
    this.currentBrightBoost = THREE.MathUtils.lerp(this.currentBrightBoost, mode.brightBoost, smooth);
    this.currentOrnScale = THREE.MathUtils.lerp(this.currentOrnScale, mode.ornScale, smooth);
    this.currentGlobeAlpha = THREE.MathUtils.lerp(
      this.currentGlobeAlpha,
      mode.globeAlpha * (1.0 - this.currentExplode),
      smooth
    );
    this.currentCoreAlpha = THREE.MathUtils.lerp(
      this.currentCoreAlpha,
      mode.coreGlowAlpha * (1.0 - this.currentExplode * 0.7),
      smooth
    );

    const explodeLerp = this.introDone ? 4.5 : 1.7;
    this.currentExplode = THREE.MathUtils.lerp(
      this.currentExplode,
      this.targetExplode,
      1 - Math.exp(-explodeLerp * dt)
    );
    if (!this.introDone && this.currentExplode < 0.03) {
      this.introDone = true;
    }

    this.attractStrength = THREE.MathUtils.lerp(this.attractStrength, this.targetAttract, 1 - Math.exp(-8 * dt));
    this.shockwave = Math.max(0, this.shockwave - dt * 1.45);
    this.pointerActive = Math.max(0, this.pointerActive - dt * 2.8);
    this.blizzardBoost = Math.max(0, this.blizzardBoost - dt * 0.3);
    this.auroraFlash = Math.max(0, this.auroraFlash - dt * 0.55);

    const heartTarget = mode.id === 'heart' ? 1.0 : 0.0;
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
    this.particleUniforms.uPointBoost.value = this.currentPointBoost;
    this.particleUniforms.uBrightBoost.value = this.currentBrightBoost;
    this.particleUniforms.uCamScale.value = Math.pow(Math.max(1.0, this.camDist / 13.2), 0.52);

    // 3. Crystal Globe & Galaxy Core overlays
    this.globeUniforms.uTime.value = t;
    this.globeUniforms.uOpacity.value = this.currentGlobeAlpha;
    this.crystalGlobeMesh.visible = this.currentGlobeAlpha > 0.01;
    this.crystalGlobeMesh.rotation.y = t * 0.18;

    this.coreGlowMat.opacity = this.currentCoreAlpha * (0.88 + Math.sin(t * 2.4) * 0.12);
    this.coreGlowSprite.visible = this.currentCoreAlpha > 0.01;
    const coreS = 5.0 + Math.sin(t * 1.8) * 0.45;
    this.coreGlowSprite.scale.set(coreS, coreS, 1);

    // 4. Colors
    const colLerp = 1 - Math.exp(-2.8 * dt);
    this.currentAccent.lerp(this.targetAccent, colLerp);
    this.currentAuroraA.lerp(this.targetAuroraA, colLerp);
    this.currentAuroraB.lerp(this.targetAuroraB, colLerp);

    this.auroraUniforms.uTime.value = t;
    this.auroraUniforms.uColorA.value.copy(this.currentAuroraA);
    this.auroraUniforms.uColorB.value.copy(this.currentAuroraB);
    this.auroraUniforms.uFlash.value = this.auroraFlash;
    this.floorUniforms.uTime.value = t;
    this.floorUniforms.uAccent.value.copy(this.currentAccent);
    this.floorUniforms.uExplode.value = this.currentExplode;
    this.coreLight.color.copy(this.currentAccent);

    // 5. Camera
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

    this.auroraMesh.position.set(-Math.sin(effYaw) * 26, 7.2, -Math.cos(effYaw) * 26);
    this.auroraMesh.lookAt(0, 4.0, 0);

    // 6. Crown Star
    const targetStarY = THREE.MathUtils.lerp(mode.starY, mode.starY + 3.2, this.currentExplode);
    this.starGroup.position.y = THREE.MathUtils.lerp(this.starGroup.position.y, targetStarY, 1 - Math.exp(-4 * dt));
    const sScale = mode.starScale * (1.0 + Math.sin(t * 3.0) * 0.07) * (1.0 - this.currentExplode * 0.35);
    const nextStarS = THREE.MathUtils.lerp(this.starGroup.scale.x, Math.max(0.001, sScale), 1 - Math.exp(-5 * dt));
    this.starGroup.scale.setScalar(nextStarS);
    this.starGroup.visible = nextStarS > 0.02;
    this.starGroup.rotation.y = t * 0.9;
    this.starRing.rotation.x = t * 1.1;
    this.starRing.rotation.z = t * 0.65;

    // 7. InstancedMesh Ornaments (scaled down gracefully in Heart/Globe/Galaxy/Gift so hero particles shine!)
    const ornTarget = this._ornamentTargetArr;
    const ornChaos = this.ornamentData.chaos;
    const ornScales = this.ornamentData.scales;
    const ornPhases = this.ornamentData.phases;
    const ornLerp = 1 - Math.exp(-3.4 * dt);
    const explodeScaleBoost = THREE.MathUtils.lerp(this.currentOrnScale, 0.92, this.currentExplode);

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
        const sc = ornScales[gIdx] * explodeScaleBoost;
        this._dummy.scale.setScalar(sc);
        this._dummy.updateMatrix();
        grp.mesh.setMatrixAt(i, this._dummy.matrix);
      }
      grp.mesh.instanceMatrix.needsUpdate = true;
    }

    // 8. Snow
    const snowArr = this.snowPoints.geometry.attributes.position.array;
    const windSpeed = 1.0 + this.blizzardBoost * 5.2;
    for (let i = 0; i < this.snowCount; i++) {
      const i3 = i * 3;
      snowArr[i3] += (this.snowVel[i3] * windSpeed + Math.sin(t * 0.8 + i) * 0.28) * dt;
      snowArr[i3 + 1] += this.snowVel[i3 + 1] * (1.0 + this.blizzardBoost * 2.6) * dt;
      snowArr[i3 + 2] += (this.snowVel[i3 + 2] * windSpeed + Math.cos(t * 0.7 + i) * 0.28) * dt;

      if (snowArr[i3 + 1] < -5.8) {
        snowArr[i3 + 1] = 11.5;
        snowArr[i3] = (Math.random() - 0.5) * 26;
        snowArr[i3 + 2] = (Math.random() - 0.5) * 26;
      }
    }
    this.snowPoints.geometry.attributes.position.needsUpdate = true;

    // 9. Fireworks & Meteor Sparks pool
    let fxDirty = false;
    for (let i = 0; i < this.fxMax; i++) {
      if (this.fxLife[i] > 0) {
        fxDirty = true;
        this.fxLife[i] -= dt;
        const i3 = i * 3;
        if (this.fxLife[i] <= 0) {
          this.fxPos[i3 + 1] = 9999;
        } else {
          this.fxVel[i3] *= Math.exp(-1.45 * dt);
          this.fxVel[i3 + 1] = this.fxVel[i3 + 1] * Math.exp(-1.3 * dt) - 1.55 * dt;
          this.fxVel[i3 + 2] *= Math.exp(-1.45 * dt);
          this.fxPos[i3] += this.fxVel[i3] * dt;
          this.fxPos[i3 + 1] += this.fxVel[i3 + 1] * dt;
          this.fxPos[i3 + 2] += this.fxVel[i3 + 2] * dt;
          const fade = Math.max(0, this.fxLife[i] / this.fxMaxLife[i]);
          this.fxCol[i3] *= 0.99 + fade * 0.01;
          this.fxCol[i3 + 1] *= 0.99 + fade * 0.01;
          this.fxCol[i3 + 2] *= 0.99 + fade * 0.01;
        }
      }
    }
    if (fxDirty) {
      this.fxPoints.geometry.attributes.position.needsUpdate = true;
      this.fxPoints.geometry.attributes.color.needsUpdate = true;
    }

    // 10. Cinematic Distant Shooting Stars (billboarded ribbon aligned cleanly along velocity!)
    if (Math.random() < dt * 0.45) {
      const idle = this.meteors.find((m) => !m.active);
      if (idle) this._spawnMeteor(idle, false);
    }
    const camToMeteor = new THREE.Vector3();
    const meteorSide = new THREE.Vector3();
    const meteorNormal = new THREE.Vector3();
    const basisMat = new THREE.Matrix4();

    for (const m of this.meteors) {
      if (!m.active) continue;
      m.life += dt;
      if (m.life >= m.maxLife) {
        m.active = false;
        m.mesh.visible = false;
        continue;
      }
      m.pos.addScaledVector(m.vel, dt);
      m.mesh.position.copy(m.pos);

      // Billboard ribbon width to face camera while keeping Y axis locked to meteor velocity!
      this._tempDir.copy(m.vel).normalize();
      camToMeteor.subVectors(this.camera.position, m.pos).normalize();
      meteorSide.crossVectors(this._tempDir, camToMeteor).normalize();
      meteorNormal.crossVectors(meteorSide, this._tempDir).normalize();
      basisMat.makeBasis(meteorSide, this._tempDir, meteorNormal);
      m.mesh.quaternion.setFromRotationMatrix(basisMat);

      const p = m.life / m.maxLife;
      const env = Math.sin(p * Math.PI);
      m.uniforms.uAlpha.value = Math.pow(env, 0.7);
    }

    this.bgStars.rotation.y = t * 0.012;

    this.composer.render();
  }
}
