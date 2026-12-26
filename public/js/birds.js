import * as THREE from 'three';
import { createPainterlyMaterial } from './painterly.js';

const SPECIES = {
  red_billed_gull: {
    name: '小红嘴鸥',
    scale: 0.42,
    wingScale: 1.0,
    flapSpeed: 4.2,
    cruiseSpeed: 4.6,
    canSteal: true,
    beakColor: 0xf25b41,
    legColor: 0xf26349,
  },
  herring_gull: {
    name: '大白海鸥',
    scale: 0.50,
    wingScale: 1.08,
    flapSpeed: 3.5,
    cruiseSpeed: 4.3,
    canSteal: true,
    beakColor: 0xffa638,
    legColor: 0xf5993b,
  },
  tern: {
    name: '小燕鸥',
    scale: 0.34,
    wingScale: 1.06,
    flapSpeed: 5.4,
    cruiseSpeed: 6.0,
    canSteal: false,
    beakColor: 0xff6e48,
    legColor: 0xf26a46,
  },
  egret: {
    name: '小白鹭',
    scale: 0.58,
    wingScale: 1.15,
    flapSpeed: 2.6,
    cruiseSpeed: 3.9,
    canSteal: false,
    beakColor: 0xffb838,
    legColor: 0x45505e,
  },
  albatross: {
    name: '信天翁',
    scale: 0.68,
    wingScale: 1.32,
    flapSpeed: 1.9,
    cruiseSpeed: 5.2,
    canSteal: false,
    beakColor: 0xffc878,
    legColor: 0xcab8a0,
  },
};

let _cachedGullWingTex = null;
function getSoftGullWingTexture() {
  if (_cachedGullWingTex) return _cachedGullWingTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.56, '#fafdff');
  grad.addColorStop(0.75, '#eff5fc');
  grad.addColorStop(0.84, '#677485');
  grad.addColorStop(0.93, '#333c49');
  grad.addColorStop(1.0, '#272f3a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  const trailGrad = ctx.createLinearGradient(0, 178, 0, 256);
  trailGrad.addColorStop(0.0, 'rgba(255,255,255,0)');
  trailGrad.addColorStop(1.0, 'rgba(255,255,255,0.72)');
  ctx.fillStyle = trailGrad;
  ctx.fillRect(0, 178, 440, 78);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.beginPath();
  ctx.ellipse(442, 92, 13, 7, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(466, 114, 9, 5, -0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(170, 194, 220, 0.16)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 14; i++) {
    const x = (i / 15) * 420;
    ctx.beginPath();
    ctx.moveTo(x, 38);
    ctx.quadraticCurveTo(x - 8, 150, x - 20, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _cachedGullWingTex = tex;
  return tex;
}

/**
 * Build a single continuous, seamless wafer-thin curved gull wing geometry for GPU vertex flexing.
 * Stores uv.x = spanwise u [0..1], uv.y = chordwise v [0..1].
 */
function buildStaticSeamlessWingGeo(side) {
  const segU = 32;
  const segV = 8;
  const span = 1.66;

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const addSurface = (isTop) => {
    const baseIdx = positions.length / 3;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const leadZ = 0.14 + Math.sin(u * Math.PI * 0.92) * 0.14 - Math.pow(u, 2.35) * 0.34;
      const tipRound = Math.sqrt(Math.max(0.002, 1 - Math.pow(Math.max(0, (u - 0.88) / 0.12), 2)));
      const chordBase = THREE.MathUtils.lerp(0.39, 0.11, Math.pow(u, 0.95)) + Math.sin(u * Math.PI) * 0.045;
      const chord = chordBase * tipRound;
      const trailZ = leadZ - chord;
      const x = side * (0.065 + u * span);

      for (let iv = 0; iv <= segV; iv++) {
        const v = iv / segV;
        const z = THREE.MathUtils.lerp(leadZ, trailZ, v);
        const camber = Math.sin(v * Math.PI) * 0.022 * (1 - u * 0.65);
        const halfThick = Math.sin(Math.pow(v, 0.62) * Math.PI) * THREE.MathUtils.lerp(0.015, 0.0025, u) * tipRound;
        const y = 0.028 + camber + (isTop ? halfThick : -halfThick * 0.42);

        positions.push(x, y, z);
        normals.push(0, isTop ? 1 : -1, 0);
        uvs.push(u, v);
      }
    }

    for (let iu = 0; iu < segU; iu++) {
      for (let iv = 0; iv < segV; iv++) {
        const a = baseIdx + iu * (segV + 1) + iv;
        const b = baseIdx + (iu + 1) * (segV + 1) + iv;
        const c = baseIdx + (iu + 1) * (segV + 1) + (iv + 1);
        const d = baseIdx + iu * (segV + 1) + (iv + 1);
        const flip = (side < 0) !== !isTop;
        if (flip) {
          indices.push(a, d, b, b, d, c);
        } else {
          indices.push(a, b, d, b, c, d);
        }
      }
    }
  };

  addSurface(true);
  addSurface(false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * GPU-animated silky-smooth gull wing ShaderMaterial:
 * Continuous ribbon-like M-glide & traveling-wave wingbeat with ZERO wrist creases and 60 FPS performance!
 */
function createFluidGullWingMaterial(wingTex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: wingTex },
      uPhase: { value: 0 },
      uFlapAmt: { value: 0.5 }, // 0 = silky M-glide, 1 = full graceful wingbeat
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.75) },
      uSunColor: { value: new THREE.Color(0xfff6e5) },
      uDayFactor: { value: 1.0 },
      uFogColor: { value: new THREE.Color(0x9de0ff) },
      uFogDensity: { value: 0.0011 },
    },
    vertexShader: /* glsl */ `
      uniform float uPhase;
      uniform float uFlapAmt;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      float wingBendY(float u) {
        // Classic graceful M-shaped gull glide curve
        float glideY = sin(u * 3.707) * 0.21 - pow(u, 2.0) * 0.24 + pow(u, 3.6) * 0.08;
        // Fluid traveling-wave wingbeat (wrist leads softly, outer wing trails like silk!)
        float wave = sin(uPhase - u * 1.48);
        float flapArch = sin(u * 3.455) * 0.13 - pow(u, 2.2) * 0.11;
        float flapY = flapArch + wave * pow(u, 1.15) * 0.56;
        return mix(glideY, flapY, uFlapAmt);
      }

      void main() {
        vUv = uv;
        float u = uv.x;
        float v = uv.y;
        vec3 p = position;

        float yOff = wingBendY(u);
        // Analytical slope along span so smooth specular & sky shading follows the curved wing!
        float du = 0.02;
        float dydu = (wingBendY(min(1.0, u + du)) - wingBendY(max(0.0, u - du))) / (2.0 * du * 1.66);
        float sgn = p.x >= 0.0 ? 1.0 : -1.0;

        // Gentle span foreshortening during big beats & soft aerodynamic chord twist
        float wave = sin(uPhase - u * 1.48);
        float shrink = 1.0 - mix(0.04, abs(wave) * 0.12, uFlapAmt) * pow(u, 1.4);
        float twist = mix(sin(u * 3.14159) * 0.03, -cos(uPhase - u * 1.3) * 0.065 * u, uFlapAmt);

        p.x = sgn * (0.065 + (abs(p.x) - 0.065) * shrink);
        p.y += yOff + (v - 0.5) * twist;

        // Rotate local normal cleanly with wing slope
        vec3 n = normalize(vec3(normal.x - sgn * dydu * normal.y, normal.y, normal.z));
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uDayFactor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      void main() {
        vec3 base = texture2D(uMap, vUv).rgb;
        vec3 N = normalize(vNormalW);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Soft translucent backlit sunlight passing through thin white gull wings!
        float ndl = dot(N, L) * 0.5 + 0.5;
        float s1 = smoothstep(0.28, 0.58, ndl);
        float s2 = smoothstep(0.66, 0.88, ndl);

        vec3 shadowTint = mix(vec3(0.42, 0.52, 0.68), vec3(0.76, 0.88, 0.99), uDayFactor);
        vec3 midTint = mix(vec3(0.55, 0.65, 0.82), vec3(0.97, 0.985, 1.0), uDayFactor);
        vec3 litTint = mix(vec3(0.70, 0.80, 0.94), mix(vec3(1.0), uSunColor, 0.25) * 1.06, uDayFactor);

        vec3 col = base * mix(shadowTint, midTint, s1);
        col = mix(col, base * litTint, s2 * 0.78);

        // Warm translucent feather rim glow
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5);
        col += mix(vec3(0.8, 0.9, 1.0), uSunColor, 0.55) * rim * 0.24 * (0.3 + 0.7 * uDayFactor);

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 1.55));
        col = mix(col, uFogColor, clamp(fogF * 0.9, 0.0, 0.92));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function buildSoftStreamlinedBodyGeo() {
  const pts = [
    new THREE.Vector2(0.001, -0.44),
    new THREE.Vector2(0.038, -0.37),
    new THREE.Vector2(0.078, -0.25),
    new THREE.Vector2(0.124, -0.10),
    new THREE.Vector2(0.152, 0.05),
    new THREE.Vector2(0.154, 0.18),
    new THREE.Vector2(0.132, 0.29),
    new THREE.Vector2(0.098, 0.36),
    new THREE.Vector2(0.068, 0.41),
    new THREE.Vector2(0.001, 0.44),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateX(Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const bellySoft = y < 0 ? Math.exp(-Math.pow((z - 0.06) / 0.26, 2)) * 0.028 : 0;
    pos.setXYZ(i, x * 0.98, y * 0.92 - bellySoft, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildSoftRoundedTailGeo() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.04, 0.02);
  shape.quadraticCurveTo(-0.12, -0.11, -0.14, -0.23);
  shape.quadraticCurveTo(-0.12, -0.30, 0.0, -0.31);
  shape.quadraticCurveTo(0.12, -0.30, 0.14, -0.23);
  shape.quadraticCurveTo(0.12, -0.11, 0.04, 0.02);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.009,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.0045);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildSoftBeakGeo() {
  const beakGeo = new THREE.CapsuleGeometry(0.022, 0.09, 6, 12);
  const bPos = beakGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const y = bPos.getY(i);
    const taper = THREE.MathUtils.clamp(1.0 - (y + 0.065) * 3.8, 0.42, 1.15);
    bPos.setX(i, bPos.getX(i) * taper);
    bPos.setZ(i, bPos.getZ(i) * taper);
  }
  beakGeo.computeVertexNormals();
  beakGeo.rotateX(Math.PI / 2 + 0.06);
  return beakGeo;
}

export class BirdFlockSystem {
  constructor(scene, perchPositions = [], onEventCallback = null) {
    this.scene = scene;
    this.onEventCallback = onEventCallback;
    this.painterlyMaterials = [];
    this.wingMaterials = [];
    this.sharedMats = {};

    this._initMaterials();
    this._initGeometries();

    this.flyingBirds = [];
    this.waterGulls = [];
    this.perchedGulls = [];

    this.activeFeeders = new Set();
    this.handPercher = null;
    this.nextEventTimer = 2.6;
    this.pendingSpawns = [];

    this._spawnPerchedGulls(perchPositions);
    this._spawnFlyingFlock();
  }

  _makeMat(key, opts) {
    if (!this.sharedMats[key]) {
      const mat = createPainterlyMaterial(opts);
      this.sharedMats[key] = mat;
      this.painterlyMaterials.push(mat);
    }
    return this.sharedMats[key];
  }

  _initMaterials() {
    this._makeMat('white_body', { color: 0xffffff, shadowTint: 0x9fc2ea, rimColor: 0xfff3db, rimStrength: 0.42 });
    this._makeMat('soft_wing', { color: 0xf7fbff, shadowTint: 0x91b8e6, rimColor: 0xffefd6, rimStrength: 0.38 });
    this._makeMat('soft_tip', { color: 0xdce8f5, shadowTint: 0x7399c7, rimColor: 0xffe4c2, rimStrength: 0.32 });
    for (const [id, sp] of Object.entries(SPECIES)) {
      this._makeMat(`${id}_beak`, { color: sp.beakColor, shadowTint: 0xb85b4a, rimColor: 0xffe8b5, rimStrength: 0.35 });
      this._makeMat(`${id}_leg`, { color: sp.legColor, shadowTint: 0xb85b4a, rimColor: 0xffe0a8, rimStrength: 0.28 });
    }
    this.wingTex = getSoftGullWingTexture();
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0x131720 });
    this.eyeSparkleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.stolenFryMat = new THREE.MeshStandardMaterial({ color: 0xffd24c, roughness: 0.48 });
  }

  _initGeometries() {
    this.bodyGeo = buildSoftStreamlinedBodyGeo();
    this.tailGeo = buildSoftRoundedTailGeo();
    this.beakGeo = buildSoftBeakGeo();
    this.leftWingGeo = buildStaticSeamlessWingGeo(-1);
    this.rightWingGeo = buildStaticSeamlessWingGeo(1);
    this.headGeo = new THREE.SphereGeometry(0.106, 20, 16);
    this.eyeGeo = new THREE.SphereGeometry(0.019, 8, 8);
    this.sparkGeo = new THREE.SphereGeometry(0.006, 6, 6);
    this.legGeo = new THREE.CylinderGeometry(0.009, 0.008, 0.17, 6);
    this.webGeo = new THREE.SphereGeometry(0.028, 8, 6);
    this.webGeo.scale(1.0, 0.25, 1.35);
    this.stolenFryGeo = new THREE.BoxGeometry(0.026, 0.026, 0.26);
  }

  _createRefinedFlyingBirdRig(speciesId) {
    const sp = SPECIES[speciesId];
    const bodyMat = this.sharedMats.white_body;
    const foldedWingMat = this.sharedMats.soft_wing;
    const beakMat = this.sharedMats[`${speciesId}_beak`];
    const legMat = this.sharedMats[`${speciesId}_leg`];

    const wingMat = createFluidGullWingMaterial(this.wingTex);
    this.wingMaterials.push(wingMat);

    const root = new THREE.Group();
    root.scale.setScalar(sp.scale);

    // Silky-smooth snowy-white central streamlined body
    const body = new THREE.Mesh(this.bodyGeo, bodyMat);
    root.add(body);

    // Soft rounded fanned white tail
    const tail = new THREE.Mesh(this.tailGeo, bodyMat);
    tail.position.set(0, 0.006, -0.34);
    root.add(tail);

    // Soft rounded snowy-white head + expressive dark eyes + coral-red rounded beak
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.036, 0.37);
    root.add(headGroup);

    const head = new THREE.Mesh(this.headGeo, bodyMat);
    head.scale.set(0.98, 0.96, 1.14);
    headGroup.add(head);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(this.eyeGeo, this.eyeMat);
      eye.position.set(s * 0.08, 0.02, 0.06);
      headGroup.add(eye);

      const spark = new THREE.Mesh(this.sparkGeo, this.eyeSparkleMat);
      spark.position.set(s * 0.088, 0.026, 0.072);
      headGroup.add(spark);
    }

    const beak = new THREE.Mesh(this.beakGeo, beakMat);
    beak.position.set(0, -0.012, 0.145);
    headGroup.add(beak);

    // Golden fry gripped cleanly in beak!
    const stolenFry = new THREE.Mesh(this.stolenFryGeo, this.stolenFryMat);
    stolenFry.position.set(0, -0.018, 0.24);
    stolenFry.rotation.set(0.1, 0.72, 0.08);
    stolenFry.visible = false;
    headGroup.add(stolenFry);

    // Cute red webbed feet
    const feetPivot = new THREE.Group();
    feetPivot.position.set(0, -0.105, -0.09);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(this.legGeo, legMat);
      leg.position.set(s * 0.042, -0.08, 0);
      feetPivot.add(leg);
      const web = new THREE.Mesh(this.webGeo, legMat);
      web.position.set(s * 0.042, -0.165, 0.018);
      feetPivot.add(web);
    }
    feetPivot.rotation.x = 1.32;
    root.add(feetPivot);

    // Huge, seamless wafer-thin GPU-flexing wings!
    const spreadWings = new THREE.Group();
    spreadWings.scale.set(sp.wingScale, 1, 1);
    const leftWing = new THREE.Mesh(this.leftWingGeo, wingMat);
    const rightWing = new THREE.Mesh(this.rightWingGeo, wingMat);
    spreadWings.add(leftWing, rightWing);
    root.add(spreadWings);

    // Neat soft folded snowy-white wings (shown when gull lands on your hand to eat!)
    const foldedWings = new THREE.Group();
    for (const s of [-1, 1]) {
      const fw = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), foldedWingMat);
      fw.scale.set(0.45, 0.85, 2.35);
      fw.position.set(s * 0.135, 0.015, -0.04);
      foldedWings.add(fw);
    }
    foldedWings.visible = false;
    root.add(foldedWings);

    return { root, headGroup, stolenFry, feetPivot, spreadWings, foldedWings, wingMat };
  }

  _createPerchedPierGullMesh(facingBias = 0) {
    const whiteMat = this.sharedMats.white_body;
    const softWingMat = this.sharedMats.soft_wing;
    const tipMat = this.sharedMats.soft_tip;
    const beakMat = this.sharedMats.red_billed_gull_beak;
    const legMat = this.sharedMats.red_billed_gull_leg;

    const root = new THREE.Group();

    const legGeo = new THREE.CylinderGeometry(0.012, 0.01, 0.18, 8);
    const webGeo = new THREE.SphereGeometry(0.032, 8, 6);
    webGeo.scale(1.0, 0.25, 1.35);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(s * 0.046, 0.09, 0);
      root.add(leg);
      const web = new THREE.Mesh(webGeo, legMat);
      web.position.set(s * 0.046, 0.008, -0.015);
      root.add(web);
    }

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.155, 20, 16), whiteMat);
    body.scale.set(1.02, 1.0, 1.2);
    body.position.set(0, 0.28, 0.01);
    root.add(body);

    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 12), softWingMat);
      w.scale.set(0.52, 0.94, 1.18);
      w.position.set(s * 0.122, 0.3, 0.03);
      root.add(w);
    }

    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), tipMat);
    tailTip.scale.set(1.0, 0.5, 1.35);
    tailTip.position.set(0, 0.22, 0.155);
    root.add(tailTip);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.435, -0.02);
    root.add(headPivot);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.102, 18, 16), whiteMat);
    head.scale.set(1.0, 0.96, 1.08);
    head.position.set(0, 0.055, -0.01);
    headPivot.add(head);

    const beak = new THREE.Mesh(this.beakGeo, beakMat);
    beak.rotation.y = Math.PI;
    beak.position.set(0, 0.044, -0.14);
    headPivot.add(beak);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(this.eyeGeo, this.eyeMat);
      eye.position.set(s * 0.078, 0.072, -0.066);
      headPivot.add(eye);
      const sp = new THREE.Mesh(this.sparkGeo, this.eyeSparkleMat);
      sp.position.set(s * 0.086, 0.08, -0.076);
      headPivot.add(sp);
    }

    headPivot.rotation.y = facingBias;
    return { root, headPivot };
  }

  _spawnPerchedGulls(perchPositions) {
    const defaults =
      perchPositions.length >= 2
        ? perchPositions.slice(0, 2)
        : [new THREE.Vector3(0.92, 1.56, -2.47), new THREE.Vector3(1.62, 1.66, -2.5)];

    defaults.forEach((pos, idx) => {
      const bias = idx === 0 ? 0.45 : -0.3;
      const gull = this._createPerchedPierGullMesh(bias);
      gull.root.position.copy(pos);
      gull.root.scale.setScalar(idx === 0 ? 0.88 : 0.96);
      gull.root.rotation.y = idx === 0 ? 0.25 : -0.18;
      this.scene.add(gull.root);
      this.perchedGulls.push({
        ...gull,
        baseYaw: bias,
        targetYaw: bias,
        targetPitch: 0,
        nextLookTimer: 1.5 + idx * 1.3,
        baseY: pos.y,
        phase: idx * 2.2,
      });
    });
  }

  _spawnFlyingFlock() {
    const plan = [
      { id: 'red_billed_gull', count: 28, altMin: 2.6, altMax: 14.5, radMin: 8, radMax: 38 },
      { id: 'herring_gull', count: 8, altMin: 5.5, altMax: 18.0, radMin: 12, radMax: 48 },
      { id: 'tern', count: 7, altMin: 1.6, altMax: 6.0, radMin: 10, radMax: 42 },
      { id: 'egret', count: 4, altMin: 6.5, altMax: 15.0, radMin: 28, radMax: 72 },
      { id: 'albatross', count: 2, altMin: 15.0, altMax: 26.0, radMin: 40, radMax: 84 },
    ];

    for (const group of plan) {
      const sp = SPECIES[group.id];
      for (let i = 0; i < group.count; i++) {
        const rig = this._createRefinedFlyingBirdRig(group.id);
        this.scene.add(rig.root);

        const centerX = (Math.random() - 0.5) * 40;
        const centerZ = -18 - Math.random() * 48;
        const radiusX = group.radMin + Math.random() * (group.radMax - group.radMin);
        const radiusZ = radiusX * (0.45 + Math.random() * 0.4);
        const baseY = group.altMin + Math.random() * (group.altMax - group.altMin);
        const dir = Math.random() > 0.5 ? 1 : -1;

        const bird = {
          speciesId: group.id,
          species: sp,
          rig,
          state: 'cruise',
          centerX,
          centerZ,
          radiusX,
          radiusZ,
          baseY,
          orbitAngle: Math.random() * Math.PI * 2,
          angularSpeed: dir * (sp.cruiseSpeed / Math.max(radiusX, 12)) * (0.7 + Math.random() * 0.45),
          flapPhase: Math.random() * Math.PI * 2,
          flapBlend: Math.random() > 0.5 ? 0.0 : 0.85,
          glideTimer: Math.random() * 4,
          isGliding: Math.random() > 0.45, // lots of graceful classic M-gliding gulls!
          pos: new THREE.Vector3(),
          prevPos: new THREE.Vector3(),
          swoopT: 0,
          swoopDur: 3.0,
          hoverTimer: 0,
          hoverOffset: new THREE.Vector3(),
          p0: new THREE.Vector3(),
          p1: new THREE.Vector3(),
          p2: new THREE.Vector3(),
          p3: new THREE.Vector3(),
          feedMode: 'snatch',
          bitesLeft: 1,
          peckPhase: 'idle',
          peckTimer: 0,
          announceEat: true,
        };

        this._evalCruisePos(bird, bird.pos);
        bird.prevPos.copy(bird.pos);
        rig.root.position.copy(bird.pos);
        this.flyingBirds.push(bird);
      }
    }
  }

  _evalCruisePos(bird, out) {
    const a = bird.orbitAngle;
    out.set(
      bird.centerX + Math.cos(a) * bird.radiusX,
      bird.baseY + Math.sin(a * 2.0 + bird.flapPhase * 0.2) * 0.95,
      bird.centerZ + Math.sin(a) * bird.radiusZ
    );
    return out;
  }

  _setWingsFolded(bird, folded) {
    bird.rig.spreadWings.visible = !folded;
    bird.rig.foldedWings.visible = folded;
  }

  _pickAvailableGull(camera) {
    const candidates = this.flyingBirds.filter((b) => b.species.canSteal && b.state === 'cruise');
    if (!candidates.length) return null;
    candidates.sort((a, b) => a.pos.distanceTo(camera.position) - b.pos.distanceTo(camera.position));
    const pool = candidates.slice(0, Math.min(10, candidates.length));
    return pool[Math.floor(Math.random() * pool.length)];
  }

  _launchGentleFeeder(bird, handFries, feedMode, sideOverride = null, hoverOffset = null, announce = true) {
    const targetPos =
      feedMode === 'perch_eat'
        ? handFries.getPerchRimWorldPos(new THREE.Vector3())
        : handFries.getTargetFryWorldPos(new THREE.Vector3());

    const side = sideOverride != null ? sideOverride : Math.random() > 0.5 ? 1 : -1;
    const startPos = bird.pos.clone();
    if (startPos.z > -4 || startPos.distanceTo(targetPos) > 22) {
      startPos.set(side * (4.5 + Math.random() * 5.0), 4.0 + Math.random() * 3.0, -10.5 - Math.random() * 5.5);
      bird.pos.copy(startPos);
      bird.prevPos.copy(startPos);
    }

    const ctrl1 = startPos.clone().lerp(targetPos, 0.36);
    ctrl1.y += 1.0 + Math.random() * 1.1;
    ctrl1.x += side * (1.2 + Math.random() * 1.5);

    const ctrl2 = targetPos.clone().add(new THREE.Vector3(side * 0.75, 0.58, -1.95));

    bird.state = 'approach';
    bird.feedMode = feedMode;
    bird.swoopT = 0;
    bird.swoopDur = feedMode === 'perch_eat' ? 3.2 + Math.random() * 0.6 : 2.7 + Math.random() * 0.8;
    bird.p0.copy(startPos);
    bird.p1.copy(ctrl1);
    bird.p2.copy(ctrl2);
    bird.p3.copy(targetPos);
    bird.hoverOffset.copy(hoverOffset || new THREE.Vector3((Math.random() - 0.5) * 0.16, 0.19, -0.06));
    bird.hoverTimer = 0.65 + Math.random() * 0.55;
    bird.bitesLeft = feedMode === 'perch_eat' ? 2 + Math.floor(Math.random() * 3) : 1;
    bird.peckPhase = 'idle';
    bird.peckTimer = 0.8;
    bird.announceEat = announce;
    bird.rig.stolenFry.visible = false;
    this._setWingsFolded(bird, false);
    this.activeFeeders.add(bird);
    if (feedMode === 'perch_eat') {
      this.handPercher = bird;
    }
  }

  triggerRandomFeedingEvent(handFries, camera) {
    if (!handFries.hasAvailableFry()) return false;
    if (this.activeFeeders.size > 0 || this.pendingSpawns.length > 0) return false;

    const roll = Math.random();

    if (roll < 0.3 && !this.handPercher && handFries.friesRemaining >= 2) {
      const gull = this._pickAvailableGull(camera);
      if (!gull) return false;
      this._launchGentleFeeder(gull, handFries, 'perch_eat', 1, new THREE.Vector3(0, 0, 0), true);
      if (this.onEventCallback) {
        this.onEventCallback({ type: 'perch_incoming', speciesName: gull.species.name });
      }
      return true;
    }

    if (roll < 0.64 && handFries.friesRemaining >= 2) {
      const count = Math.min(handFries.friesRemaining, 2 + Math.floor(Math.random() * 3));
      const offsets = [
        new THREE.Vector3(-0.2, 0.2, -0.06),
        new THREE.Vector3(0.2, 0.25, -0.09),
        new THREE.Vector3(0.0, 0.32, -0.15),
        new THREE.Vector3(-0.28, 0.3, -0.2),
      ];
      for (let i = 0; i < count; i++) {
        const delay = i * (0.45 + Math.random() * 0.45);
        this.pendingSpawns.push({
          delay,
          side: i % 2 === 0 ? -1 : 1,
          offset: offsets[i % offsets.length],
          announce: i === 0,
        });
      }
      if (this.onEventCallback) {
        this.onEventCallback({ type: 'flock_incoming', count });
      }
      return true;
    }

    const gull = this._pickAvailableGull(camera);
    if (!gull) return false;
    this._launchGentleFeeder(gull, handFries, 'snatch', null, new THREE.Vector3(0, 0.19, -0.06), true);
    return true;
  }

  _evalCubicBezier(p0, p1, p2, p3, t, out) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    out.set(0, 0, 0);
    out.addScaledVector(p0, uu * u);
    out.addScaledVector(p1, 3 * uu * t);
    out.addScaledVector(p2, 3 * u * tt);
    out.addScaledVector(p3, tt * t);
    return out;
  }

  _beginEscape(bird) {
    if (this.handPercher === bird) this.handPercher = null;
    this._setWingsFolded(bird, false);
    bird.rig.headGroup.rotation.set(0, 0, 0);
    bird.state = 'escape';
    bird.swoopT = 0;
    bird.swoopDur = 3.4 + Math.random() * 0.8;
    bird.p0.copy(bird.pos);

    const exitSide = Math.random() > 0.5 ? 1 : -1;
    bird.p1.set(bird.pos.x + exitSide * 1.4, bird.pos.y + 1.25, bird.pos.z - 2.0);
    bird.p2.set(exitSide * 7.5, 5.2 + Math.random() * 3.0, -13.0);
    this._evalCruisePos(bird, bird.p3);
  }

  update(dt, elapsed, atmo, handFries, camera) {
    for (const mat of this.painterlyMaterials) {
      const u = mat.uniforms;
      u.uSunDir.value.copy(atmo.sunDir);
      u.uSunColor.value.copy(atmo.sunColor);
      u.uDayFactor.value = atmo.dayFactor;
      u.uFogColor.value.copy(atmo.skyHorizon);
      u.uFogDensity.value = atmo.fogDensity;
      u.uRimColor.value.copy(atmo.sunColor).lerp(new THREE.Color(0xfff1d6), 0.45);
    }
    for (const wm of this.wingMaterials) {
      const u = wm.uniforms;
      u.uSunDir.value.copy(atmo.sunDir);
      u.uSunColor.value.copy(atmo.sunColor);
      u.uDayFactor.value = atmo.dayFactor;
      u.uFogColor.value.copy(atmo.skyHorizon);
      u.uFogDensity.value = atmo.fogDensity;
    }

    if (this.pendingSpawns.length > 0) {
      if (!handFries.hasAvailableFry()) {
        this.pendingSpawns.length = 0;
      } else {
        for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
          this.pendingSpawns[i].delay -= dt;
          if (this.pendingSpawns[i].delay <= 0) {
            const item = this.pendingSpawns.splice(i, 1)[0];
            const gull = this._pickAvailableGull(camera);
            if (gull) {
              this._launchGentleFeeder(gull, handFries, 'snatch', item.side, item.offset, item.announce);
            }
          }
        }
      }
    }

    if (handFries.hasAvailableFry()) {
      if (this.activeFeeders.size === 0 && this.pendingSpawns.length === 0) {
        this.nextEventTimer -= dt;
        if (this.nextEventTimer <= 0) {
          this.triggerRandomFeedingEvent(handFries, camera);
          this.nextEventTimer = 3.2 + Math.random() * 3.8;
        }
      }
    } else {
      this.nextEventTimer = Math.min(this.nextEventTimer, 2.2);
    }

    for (const pg of this.perchedGulls) {
      pg.nextLookTimer -= dt;
      if (pg.nextLookTimer <= 0) {
        if (handFries.hasAvailableFry() && Math.random() < 0.65) {
          pg.targetYaw = pg.baseYaw > 0 ? 1.75 : -1.65;
          pg.targetPitch = 0.08;
          pg.nextLookTimer = 1.8 + Math.random() * 2.2;
        } else {
          pg.targetYaw = pg.baseYaw + (Math.random() - 0.5) * 0.8;
          pg.targetPitch = (Math.random() - 0.5) * 0.14;
          pg.nextLookTimer = 2.2 + Math.random() * 3.0;
        }
      }
      pg.headPivot.rotation.y += (pg.targetYaw - pg.headPivot.rotation.y) * Math.min(1, dt * 3.6);
      pg.headPivot.rotation.x += (pg.targetPitch - pg.headPivot.rotation.x) * Math.min(1, dt * 3.6);
      pg.root.position.y = pg.baseY + Math.sin(elapsed * 2.0 + pg.phase) * 0.004;
    }

    const lookTarget = new THREE.Vector3();
    const vel = new THREE.Vector3();
    const tmpTarget = new THREE.Vector3();

    for (const bird of this.flyingBirds) {
      bird.prevPos.copy(bird.pos);
      let targetFlapBlend = 0.85;
      let flapFreq = bird.species.flapSpeed;
      let bankAmount = 0.24;
      let customOrient = false;

      if (bird.state === 'cruise') {
        bird.orbitAngle += bird.angularSpeed * dt * (0.85 + atmo.windStrength * 0.14);
        this._evalCruisePos(bird, bird.pos);
        bird.glideTimer -= dt;
        if (bird.glideTimer <= 0) {
          bird.isGliding = !bird.isGliding;
          bird.glideTimer = bird.isGliding ? 2.6 + Math.random() * 3.2 : 1.8 + Math.random() * 2.2;
        }
        targetFlapBlend = bird.isGliding ? 0.0 : 0.85;
        bird.rig.feetPivot.rotation.x = THREE.MathUtils.lerp(bird.rig.feetPivot.rotation.x, 1.32, Math.min(1, dt * 6));
      } else if (bird.state === 'approach') {
        if (!handFries.hasAvailableFry()) {
          this._beginEscape(bird);
        } else {
          if (bird.feedMode === 'perch_eat') {
            handFries.getPerchRimWorldPos(bird.p3);
            bird.p3.y += 0.125;
          } else {
            handFries.getTargetFryWorldPos(bird.p3);
            bird.p3.add(bird.hoverOffset);
          }

          bird.swoopT += dt / bird.swoopDur;
          const t = Math.min(1, bird.swoopT);
          const eased = 1 - Math.pow(1 - t, 2.15);
          this._evalCubicBezier(bird.p0, bird.p1, bird.p2, bird.p3, eased, bird.pos);

          if (t > 0.58) {
            flapFreq = bird.species.flapSpeed * 1.65;
            targetFlapBlend = 1.0;
            bird.rig.feetPivot.rotation.x = THREE.MathUtils.lerp(bird.rig.feetPivot.rotation.x, 0.15, Math.min(1, dt * 8));
          } else {
            // Graceful M-glide swoop in!
            targetFlapBlend = 0.15;
          }

          if (bird.swoopT >= 1.0) {
            if (bird.feedMode === 'perch_eat') {
              bird.state = 'perched_on_hand';
              bird.peckPhase = 'idle';
              bird.peckTimer = 0.75;
              this._setWingsFolded(bird, true);
              bird.rig.feetPivot.rotation.x = 0.0;
              if (this.onEventCallback) {
                this.onEventCallback({ type: 'perched_landed', speciesName: bird.species.name, bird });
              }
            } else {
              bird.state = 'hover_snatch';
              bird.hoverTimer = 0.65 + Math.random() * 0.45;
              if (this.onEventCallback) {
                this.onEventCallback({ type: 'hover_start', speciesName: bird.species.name, bird });
              }
            }
          }
        }
      } else if (bird.state === 'hover_snatch') {
        if (!handFries.hasAvailableFry()) {
          this._beginEscape(bird);
        } else {
          handFries.getTargetFryWorldPos(tmpTarget);
          bird.hoverTimer -= dt;
          const dip = bird.hoverTimer < 0.25 ? (0.25 - bird.hoverTimer) * 0.42 : 0;
          bird.pos.set(
            tmpTarget.x + bird.hoverOffset.x + Math.sin(elapsed * 5.0 + bird.flapPhase) * 0.025,
            tmpTarget.y + bird.hoverOffset.y - dip + Math.sin(elapsed * 7.0) * 0.02,
            tmpTarget.z + bird.hoverOffset.z
          );
          flapFreq = bird.species.flapSpeed * 1.85;
          targetFlapBlend = 1.0;
          bird.rig.feetPivot.rotation.x = 0.18;

          customOrient = true;
          bird.rig.root.position.copy(bird.pos);
          bird.rig.root.lookAt(tmpTarget);

          if (bird.hoverTimer <= 0) {
            const stolen = handFries.stealOneFry();
            if (stolen) {
              bird.rig.stolenFry.visible = true;
              if (this.onEventCallback) {
                this.onEventCallback({
                  type: 'ate',
                  speciesName: bird.species.name,
                  remaining: stolen.remaining,
                  announce: bird.announceEat,
                  bird,
                });
              }
            }
            this._beginEscape(bird);
          }
        }
      } else if (bird.state === 'perched_on_hand') {
        if (!handFries.extended || handFries.extendProgress < 0.7) {
          this._beginEscape(bird);
        } else {
          handFries.getPerchRimWorldPos(tmpTarget);
          bird.pos.set(tmpTarget.x, tmpTarget.y + 0.125, tmpTarget.z);
          bird.rig.root.position.copy(bird.pos);

          handFries.getTargetFryWorldPos(lookTarget);
          lookTarget.y = bird.pos.y - 0.02;
          bird.rig.root.lookAt(lookTarget);
          customOrient = true;

          bird.peckTimer -= dt;
          if (bird.peckPhase === 'idle') {
            bird.rig.headGroup.rotation.x = Math.sin(elapsed * 2.4) * 0.06;
            bird.rig.headGroup.rotation.z = Math.sin(elapsed * 1.9) * 0.16;
            if (bird.peckTimer <= 0) {
              if (bird.bitesLeft > 0 && handFries.hasAvailableFry()) {
                bird.peckPhase = 'dip';
                bird.peckTimer = 0.42;
              } else {
                this._beginEscape(bird);
              }
            }
          } else if (bird.peckPhase === 'dip') {
            const p = 1 - Math.max(0, bird.peckTimer / 0.42);
            bird.rig.headGroup.rotation.x = Math.sin(p * Math.PI) * 0.62;
            bird.rig.headGroup.rotation.z = 0;
            if (bird.peckTimer <= 0) {
              const stolen = handFries.stealOneFry();
              if (stolen) {
                bird.bitesLeft -= 1;
                bird.rig.stolenFry.visible = true;
                bird.peckPhase = 'munch';
                bird.peckTimer = 1.35;
                if (this.onEventCallback) {
                  this.onEventCallback({
                    type: 'perch_ate',
                    speciesName: bird.species.name,
                    remaining: stolen.remaining,
                    bird,
                  });
                }
              } else {
                this._beginEscape(bird);
              }
            }
          } else if (bird.peckPhase === 'munch') {
            bird.rig.headGroup.rotation.x = -0.18 + Math.sin(elapsed * 16.0) * 0.12;
            bird.rig.headGroup.rotation.z = Math.sin(elapsed * 6.0) * 0.08;
            if (bird.peckTimer < 0.45) {
              bird.rig.stolenFry.visible = false;
            }
            if (bird.peckTimer <= 0) {
              bird.peckPhase = 'idle';
              bird.peckTimer = 0.95 + Math.random() * 0.75;
            }
          }
        }
      } else if (bird.state === 'escape') {
        bird.rig.feetPivot.rotation.x = THREE.MathUtils.lerp(bird.rig.feetPivot.rotation.x, 1.32, Math.min(1, dt * 6));
        bird.swoopT += dt / bird.swoopDur;
        const t = Math.min(1, bird.swoopT);
        this._evalCubicBezier(bird.p0, bird.p1, bird.p2, bird.p3, t, bird.pos);
        flapFreq = bird.species.flapSpeed * 1.25;
        targetFlapBlend = t < 0.6 ? 0.92 : 0.15;
        bankAmount = 0.35;

        if (bird.swoopT >= 1.0) {
          bird.state = 'cruise';
          bird.rig.stolenFry.visible = false;
          this.activeFeeders.delete(bird);
        }
      }

      if (!customOrient) {
        vel.subVectors(bird.pos, bird.prevPos);
        bird.rig.root.position.copy(bird.pos);
        if (vel.lengthSq() > 1e-6) {
          lookTarget.copy(bird.pos).add(vel);
          bird.rig.root.lookAt(lookTarget);
          const bank = THREE.MathUtils.clamp(-vel.x * 1.4, -bankAmount, bankAmount);
          bird.rig.root.rotateZ(bank);
        }
      }

      // Smoothly transition between silky M-glide and fluid traveling-wave wingbeat on the GPU!
      bird.flapPhase += dt * flapFreq;
      bird.flapBlend += (targetFlapBlend - bird.flapBlend) * Math.min(1, dt * 3.8);
      bird.rig.wingMat.uniforms.uPhase.value = bird.flapPhase;
      bird.rig.wingMat.uniforms.uFlapAmt.value = bird.flapBlend;
    }
  }
}
