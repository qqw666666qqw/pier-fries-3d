import * as THREE from 'three';

const OCEAN_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uWaveAmp;

  varying vec3 vWorldPos;
  varying float vWaveHeight;

  float waveFunc(vec2 p, float t) {
    float h = 0.0;
    h += sin(p.x * 0.17 + t * 1.15 + p.y * 0.09) * 0.18;
    h += sin(p.x * -0.11 + p.y * 0.22 + t * 1.45) * 0.12;
    h += cos(p.x * 0.34 - p.y * 0.28 + t * 1.95) * 0.055;
    h += sin((p.x + p.y) * 0.55 - t * 2.4) * 0.028;
    return h * uWaveAmp;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float distFade = clamp(1.0 - length(wp.xz) / 420.0, 0.08, 1.0);
    float h = waveFunc(wp.xz, uTime) * distFade;
    wp.y += h;
    vWorldPos = wp.xyz;
    vWaveHeight = h;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uWaveAmp;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uZenithColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uMoonDir;
  uniform float uDayFactor;
  uniform float uSunAtten;
  uniform float uFogDensity;
  uniform float uLightning;

  varying vec3 vWorldPos;
  varying float vWaveHeight;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float rippleHeight(vec2 p, float t) {
    float h = 0.0;
    h += sin(p.x * 0.17 + t * 1.15 + p.y * 0.09) * 0.18;
    h += sin(p.x * -0.11 + p.y * 0.22 + t * 1.45) * 0.12;
    h += cos(p.x * 0.34 - p.y * 0.28 + t * 1.95) * 0.055;
    vec2 q1 = p * 0.65 + vec2(t * 0.45, -t * 0.32);
    vec2 q2 = p * 1.45 + vec2(-t * 0.65, t * 0.52);
    vec2 q3 = p * 3.1 + vec2(t * 0.9, t * 0.85);
    h += (vnoise(q1) - 0.5) * 0.11;
    h += (vnoise(q2) - 0.5) * 0.052;
    h += (vnoise(q3) - 0.5) * 0.022;
    return h * uWaveAmp;
  }

  void main() {
    vec3 viewVec = cameraPosition - vWorldPos;
    float dist = length(viewVec);
    vec3 V = viewVec / max(dist, 0.001);

    float eps = mix(0.12, 1.2, clamp(dist / 240.0, 0.0, 1.0));
    float hL = rippleHeight(vWorldPos.xz - vec2(eps, 0.0), uTime);
    float hR = rippleHeight(vWorldPos.xz + vec2(eps, 0.0), uTime);
    float hD = rippleHeight(vWorldPos.xz - vec2(0.0, eps), uTime);
    float hU = rippleHeight(vWorldPos.xz + vec2(0.0, eps), uTime);
    vec3 N = normalize(vec3(hL - hR, 2.0 * eps * 1.35, hD - hU));

    float cosTheta = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - cosTheta, 4.2);

    vec3 R = reflect(-V, N);
    vec3 skyReflect = mix(uHorizonColor, uZenithColor, pow(clamp(R.y, 0.0, 1.0), 0.65));
    skyReflect += vec3(0.45, 0.55, 0.7) * uLightning * 0.45;

    // Shimmering night Aurora Borealis reflections dancing across the dark ocean waves!
    float auroraSeaVis = (1.0 - smoothstep(0.0, 0.35, uDayFactor));
    if (auroraSeaVis > 0.01) {
      float rAz = atan(R.x, -R.z);
      float aWave = sin(rAz * 2.3 + uTime * 0.16 + N.x * 3.5) * 0.5 + 0.5;
      float aWave2 = sin(rAz * 4.1 - uTime * 0.22 + N.z * 4.0) * 0.5 + 0.5;
      vec3 aCol = mix(vec3(0.10, 0.88, 0.64), vec3(0.56, 0.28, 0.92), aWave2);
      float aMask = smoothstep(0.02, 0.36, R.y) * smoothstep(0.78, 0.18, R.y) * smoothstep(1.85, 0.25, abs(rAz));
      skyReflect += aCol * aMask * (0.30 + 0.42 * aWave) * auroraSeaVis;
    }

    float crest = smoothstep(-0.15, 0.25, vWaveHeight);
    vec3 waterBody = mix(uDeepColor, uShallowColor, crest * 0.7 + 0.15);

    // Keep vivid coastal sapphire-turquoise water clarity while catching crisp Fresnel sky reflections
    vec3 color = mix(waterBody, skyReflect, clamp(fresnel * 0.62 + 0.06, 0.0, 0.82));

    vec3 sunL = normalize(uSunDir);
    if (sunL.y > -0.06) {
      vec3 H = normalize(sunL + V);
      float specTight = pow(max(dot(N, H), 0.0), 220.0);
      float specSparkle = pow(max(dot(N, H), 0.0), 75.0) * smoothstep(0.62, 0.95, vnoise(vWorldPos.xz * 2.2 + uTime * 1.1));
      float specBroad = pow(max(dot(N, H), 0.0), 24.0);
      float sunFade = smoothstep(-0.06, 0.06, sunL.y) * uSunAtten;
      color += uSunColor * (specTight * 2.5 + specSparkle * 1.35 + specBroad * 0.22) * sunFade;
    }

    vec3 moonL = normalize(uMoonDir);
    if (moonL.y > 0.0 && uDayFactor < 0.5) {
      vec3 Hm = normalize(moonL + V);
      float mTight = pow(max(dot(N, Hm), 0.0), 180.0);
      float mBroad = pow(max(dot(N, Hm), 0.0), 22.0);
      float moonFade = smoothstep(0.0, 0.12, moonL.y) * (1.0 - uDayFactor * 1.8);
      color += vec3(0.75, 0.86, 1.0) * (mTight * 1.15 + mBroad * 0.16) * max(moonFade, 0.0);
    }

    float foamNoise = vnoise(vWorldPos.xz * 1.9 + uTime * 0.4);
    float foam = smoothstep(0.22, 0.34, vWaveHeight + (foamNoise - 0.5) * 0.14) * clamp(uWaveAmp - 0.55, 0.0, 1.0) * 0.28;
    // Painterly horizontal brushstroke wave-foam streaks across the sea (stylized gouache look)
    float streakNoise = vnoise(vec2(vWorldPos.x * 0.18 + uTime * 0.08, vWorldPos.z * 0.95 - uTime * 0.32));
    float streak2 = vnoise(vec2(vWorldPos.x * 0.38 - uTime * 0.12, vWorldPos.z * 1.7 + uTime * 0.24));
    float brushFoam = smoothstep(0.68, 0.84, streakNoise * 0.72 + streak2 * 0.28) * 0.36;
    float totalFoam = clamp(foam + brushFoam * (1.0 - smoothstep(18.0, 150.0, dist)), 0.0, 0.55);
    vec3 foamCol = mix(vec3(0.36, 0.48, 0.65), vec3(0.98, 0.99, 1.0), uDayFactor);
    foamCol = mix(foamCol, uSunColor, 0.15 * (1.0 - uDayFactor * 0.5));
    color = mix(color, foamCol, totalFoam);

    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 1.55));
    color = mix(color, uHorizonColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, 1.0);
  }
`;

export function sampleOceanHeight(x, z, time, waveAmp) {
  const dist = Math.hypot(x, z);
  const distFade = THREE.MathUtils.clamp(1.0 - dist / 420.0, 0.08, 1.0);
  let h = 0;
  h += Math.sin(x * 0.17 + time * 1.15 + z * 0.09) * 0.18;
  h += Math.sin(x * -0.11 + z * 0.22 + time * 1.45) * 0.12;
  h += Math.cos(x * 0.34 - z * 0.28 + time * 1.95) * 0.055;
  h += Math.sin((x + z) * 0.55 - time * 2.4) * 0.028;
  return h * waveAmp * distFade;
}

export class OceanEnvironment {
  constructor(scene) {
    this.scene = scene;

    const seaGeo = new THREE.PlaneGeometry(820, 820, 180, 180);
    seaGeo.rotateX(-Math.PI / 2);
    this.oceanMat = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERTEX,
      fragmentShader: OCEAN_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uWaveAmp: { value: 0.9 },
        uDeepColor: { value: new THREE.Color(0x31525c) },
        uShallowColor: { value: new THREE.Color(0x6a8687) },
        uHorizonColor: { value: new THREE.Color(0xdce8f0) },
        uZenithColor: { value: new THREE.Color(0x5c8fc2) },
        uSunDir: { value: new THREE.Vector3(0.2, 0.5, -0.8) },
        uSunColor: { value: new THREE.Color(0xfff5e4) },
        uMoonDir: { value: new THREE.Vector3(-0.2, 0.3, -0.9) },
        uDayFactor: { value: 1.0 },
        uSunAtten: { value: 0.85 },
        uFogDensity: { value: 0.0031 },
        uLightning: { value: 0.0 },
      },
    });
    this.oceanMesh = new THREE.Mesh(seaGeo, this.oceanMat);
    this.oceanMesh.position.set(0, 0, -180);
    this.scene.add(this.oceanMesh);

    this._buildDistantMountains();
    this._buildAmusementPier();
    this._buildDistantTowers();
    this._buildSailboats();
    this._buildShoreLights();
    this._buildWoodenPierDock();
  }

  _buildDistantMountains() {
    const createRidge = (radius, maxHeight, segments, seed, opacity, yOffset) => {
      const geo = new THREE.CylinderGeometry(radius, radius, 1, segments, 1, true, Math.PI * 0.58, Math.PI * 0.84);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const angle = Math.atan2(x, -z);
        if (y > 0) {
          const ridge =
            Math.sin(angle * 4.2 + seed) * 0.38 +
            Math.sin(angle * 9.5 - seed * 1.4) * 0.24 +
            Math.sin(angle * 19.0 + seed * 2.1) * 0.1 +
            0.55;
          const rightBoost = THREE.MathUtils.smoothstep(angle, -0.3, 0.9) * 0.8 + 0.35;
          pos.setY(i, Math.max(0.6, ridge * maxHeight * rightBoost));
        } else {
          pos.setY(i, -2.5);
        }
      }
      geo.computeVertexNormals();
      const mat = new THREE.MeshBasicMaterial({
        color: 0x6b7f8e,
        side: THREE.BackSide,
        transparent: true,
        opacity,
        fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, yOffset, 0);
      this.scene.add(mesh);
      return mat;
    };

    this.farMountainMat = createRidge(395, 24, 96, 1.3, 0.45, -0.2);
    this.midMountainMat = createRidge(330, 14, 96, 4.7, 0.62, -0.3);
  }

  _buildAmusementPier() {
    // Iconic right-horizon coastal pier + slowly rotating Ferris Wheel in atmospheric silhouette
    this.pierGroup = new THREE.Group();
    this.pierGroup.position.set(42, 0, -118);
    this.scene.add(this.pierGroup);

    this.pierSilhouetteMat = new THREE.MeshStandardMaterial({
      color: 0x4b6380,
      roughness: 0.82,
      metalness: 0.08,
    });
    this.pierRimMat = new THREE.MeshStandardMaterial({
      color: 0xd9e8f5,
      roughness: 0.6,
      metalness: 0.12,
    });
    this.pierLightMat = new THREE.MeshBasicMaterial({
      color: 0xffcf7a,
      transparent: true,
      opacity: 0.15,
    });

    // Long pier deck extending right-to-left out into the bay
    const deck = new THREE.Mesh(new THREE.BoxGeometry(74, 1.35, 7.5), this.pierSilhouetteMat);
    deck.position.set(10, 5.2, 0);
    this.pierGroup.add(deck);

    // Rows of weathered vertical pier pilings dipping into the waves
    const pilingGeo = new THREE.CylinderGeometry(0.28, 0.34, 7.2, 6);
    for (let x = -25; x <= 44; x += 3.6) {
      const p1 = new THREE.Mesh(pilingGeo, this.pierSilhouetteMat);
      p1.position.set(x, 1.8, 2.4);
      this.pierGroup.add(p1);

      const p2 = new THREE.Mesh(pilingGeo, this.pierSilhouetteMat);
      p2.position.set(x, 1.8, -2.4);
      this.pierGroup.add(p2);
    }

    // Pier pavilion sheds, coaster silhouette & left pier mast
    const pavilion = new THREE.Mesh(new THREE.BoxGeometry(12, 3.6, 5.2), this.pierSilhouetteMat);
    pavilion.position.set(8, 7.5, -0.5);
    this.pierGroup.add(pavilion);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(8.2, 2.4, 4), this.pierSilhouetteMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(8, 10.4, -0.5);
    this.pierGroup.add(roof);

    const leftTower = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 9.5, 8), this.pierSilhouetteMat);
    leftTower.position.set(-15, 10.0, 0);
    this.pierGroup.add(leftTower);

    const leftCross = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 0.45), this.pierSilhouetteMat);
    leftCross.position.set(-15, 13.8, 0);
    this.pierGroup.add(leftCross);

    // Rotating Ferris Wheel!
    const wheelRadius = 11.8;
    const hubY = 19.6;
    const wheelX = 3.5;

    // A-frame support legs
    const legGeo = new THREE.CylinderGeometry(0.32, 0.48, 15.8, 8);
    const legL = new THREE.Mesh(legGeo, this.pierSilhouetteMat);
    legL.position.set(wheelX - 4.2, 12.2, 0.6);
    legL.rotation.z = -0.28;
    this.pierGroup.add(legL);

    const legR = new THREE.Mesh(legGeo, this.pierSilhouetteMat);
    legR.position.set(wheelX + 4.2, 12.2, 0.6);
    legR.rotation.z = 0.28;
    this.pierGroup.add(legR);

    this.ferrisWheel = new THREE.Group();
    this.ferrisWheel.position.set(wheelX, hubY, 0);
    this.pierGroup.add(this.ferrisWheel);

    // Outer double rim & inner structural ring
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(wheelRadius, 0.28, 8, 48), this.pierRimMat);
    this.ferrisWheel.add(outerRim);
    const midRim = new THREE.Mesh(new THREE.TorusGeometry(wheelRadius * 0.84, 0.16, 6, 40), this.pierRimMat);
    this.ferrisWheel.add(midRim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.4, 16), this.pierSilhouetteMat);
    hub.rotation.x = Math.PI / 2;
    this.ferrisWheel.add(hub);

    // Spokes + upright hanging gondolas + glowing evening lights
    const spokeCount = 16;
    this.gondolas = [];
    const spokeGeo = new THREE.CylinderGeometry(0.08, 0.08, wheelRadius * 2, 5);
    const gondolaGeo = new THREE.BoxGeometry(1.15, 1.35, 1.0);
    const bulbGeo = new THREE.SphereGeometry(0.24, 6, 6);
    const gondolaColors = [0xf26457, 0xffc845, 0x3ea8e8, 0x4cc9a6, 0xf78fb3, 0xf8f9fb];
    const gondolaMats = gondolaColors.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55 }));

    for (let i = 0; i < spokeCount; i++) {
      const angle = (i / spokeCount) * Math.PI * 2;
      if (i < spokeCount / 2) {
        const spoke = new THREE.Mesh(spokeGeo, this.pierRimMat);
        spoke.rotation.z = angle;
        this.ferrisWheel.add(spoke);
      }
      const gx = Math.cos(angle) * wheelRadius;
      const gy = Math.sin(angle) * wheelRadius;

      const gondolaPivot = new THREE.Group();
      gondolaPivot.position.set(gx, gy, 0);
      const cabin = new THREE.Mesh(gondolaGeo, gondolaMats[i % gondolaMats.length]);
      cabin.position.y = -0.68;
      gondolaPivot.add(cabin);

      const bulb = new THREE.Mesh(bulbGeo, this.pierLightMat);
      bulb.position.set(0, -0.45, 0.56);
      gondolaPivot.add(bulb);

      this.ferrisWheel.add(gondolaPivot);
      this.gondolas.push(gondolaPivot);
    }

    // Pier deck warm string lights
    for (let x = -22; x <= 38; x += 6) {
      const lamp = new THREE.Mesh(bulbGeo, this.pierLightMat);
      lamp.position.set(x, 6.4, 3.3);
      this.pierGroup.add(lamp);
    }
  }

  _buildDistantTowers() {
    // Left-horizon twin red-and-white coastal stacks + slender lighthouse tower in the mist
    this.towersGroup = new THREE.Group();
    this.scene.add(this.towersGroup);

    const towerCanvas = document.createElement('canvas');
    towerCanvas.width = 32;
    towerCanvas.height = 128;
    const ctx = towerCanvas.getContext('2d');
    for (let y = 0; y < 8; y++) {
      ctx.fillStyle = y % 2 === 0 ? '#a85a5a' : '#cfd7e0';
      ctx.fillRect(0, y * 16, 32, 16);
    }
    const stripeTex = new THREE.CanvasTexture(towerCanvas);
    stripeTex.colorSpace = THREE.SRGBColorSpace;

    const stackMat = new THREE.MeshBasicMaterial({
      map: stripeTex,
      transparent: true,
      opacity: 0.62,
      fog: true,
    });
    const mastMat = new THREE.MeshBasicMaterial({
      color: 0x5c6f85,
      transparent: true,
      opacity: 0.58,
      fog: true,
    });

    const stack1 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 22, 8), stackMat);
    stack1.position.set(-28, 10.5, -205);
    this.towersGroup.add(stack1);

    const stack2 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 25, 8), stackMat);
    stack2.position.set(-20.5, 12.0, -208);
    this.towersGroup.add(stack2);

    const radioTower = new THREE.Mesh(new THREE.ConeGeometry(1.6, 17, 4), mastMat);
    radioTower.position.set(-86, 8.2, -198);
    this.towersGroup.add(radioTower);

    this.towerRedLightMat = new THREE.MeshBasicMaterial({ color: 0xff5a4f });
    const tip1 = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 6), this.towerRedLightMat);
    tip1.position.set(-20.5, 24.8, -208);
    this.towersGroup.add(tip1);
  }

  _buildShoreLights() {
    const count = 54;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const angle = (Math.random() - 0.5) * 1.9;
      const dist = 310 + Math.random() * 25;
      positions[i * 3] = Math.sin(angle) * dist;
      positions[i * 3 + 1] = 1.2 + Math.random() * 2.8;
      positions[i * 3 + 2] = -Math.cos(angle) * dist;
      c.setHSL(0.08 + Math.random() * 0.06, 0.75, 0.72);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.shoreLightsMat = new THREE.PointsMaterial({
      size: 2.2,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    this.shoreLights = new THREE.Points(geo, this.shoreLightsMat);
    this.scene.add(this.shoreLights);
  }

  _buildSailboats() {
    this.sailboats = [];
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.45 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0x1e6bb8, roughness: 0.5 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xfffdf8, roughness: 0.7, side: THREE.DoubleSide });
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x8f6b4a, roughness: 0.8 });

    const configs = [
      { x: -24, z: -64, scale: 1.0, speed: 0.55, dir: 1 },
      { x: 14, z: -86, scale: 0.8, speed: 0.38, dir: -1 },
    ];

    for (const cfg of configs) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.65, 1.15), hullMat);
      hull.position.y = 0.22;
      boat.add(hull);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.16, 1.18), stripeMat);
      stripe.position.y = 0.35;
      boat.add(stripe);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 4.6, 6), mastMat);
      mast.position.set(0.1, 2.5, 0);
      boat.add(mast);

      const mainShape = new THREE.Shape();
      mainShape.moveTo(0, 0);
      mainShape.lineTo(0, 4.0);
      mainShape.quadraticCurveTo(-1.1, 1.8, -1.9, 0.1);
      mainShape.closePath();
      const mainSail = new THREE.Mesh(new THREE.ShapeGeometry(mainShape), sailMat);
      mainSail.position.set(0.05, 0.68, 0.02);
      boat.add(mainSail);

      const jibShape = new THREE.Shape();
      jibShape.moveTo(0, 0);
      jibShape.lineTo(0, 3.3);
      jibShape.quadraticCurveTo(0.85, 1.4, 1.4, 0.15);
      jibShape.closePath();
      const jibSail = new THREE.Mesh(new THREE.ShapeGeometry(jibShape), sailMat);
      jibSail.position.set(0.16, 0.72, -0.02);
      boat.add(jibSail);

      boat.scale.setScalar(cfg.scale);
      if (cfg.dir < 0) boat.rotation.y = Math.PI;
      boat.position.set(cfg.x, 0, cfg.z);
      this.scene.add(boat);
      this.sailboats.push({ mesh: boat, ...cfg, phase: Math.random() * 6.28 });
    }
  }

  _createTimberPlankTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#9c7856';
    ctx.fillRect(0, 0, 512, 512);

    const plankCount = 8;
    const plankH = 512 / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const y = i * plankH;
      const shade = (i % 3 - 1) * 10;
      ctx.fillStyle = `rgb(${164 + shade}, ${126 + shade}, ${92 + shade})`;
      ctx.fillRect(0, y + 2, 512, plankH - 4);

      // Subtle wood grain fibers
      ctx.strokeStyle = 'rgba(78, 52, 32, 0.18)';
      ctx.lineWidth = 1.5;
      for (let g = 0; g < 10; g++) {
        const gy = y + 6 + g * 5.6;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(170, gy + Math.sin(i + g) * 4, 340, gy - Math.cos(i + g) * 4, 512, gy);
        ctx.stroke();
      }

      // Plank seam shadow + brass nail dots
      ctx.fillStyle = '#4e3724';
      ctx.fillRect(0, y, 512, 3);
      ctx.fillStyle = '#5c4b3d';
      for (const nx of [44, 256, 468]) {
        ctx.beginPath();
        ctx.arc(nx, y + 14, 3, 0, Math.PI * 2);
        ctx.arc(nx, y + plankH - 14, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 2);
    return tex;
  }

  _buildWoodenPierDock() {
    // Clean, sunlit coastal wooden pier/dock — completely unobstructed open sea view with mooring pilings!
    const dock = new THREE.Group();
    this.scene.add(dock);

    const plankTex = this._createTimberPlankTexture();
    const deckMat = new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.82 });
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x7d5d3f, roughness: 0.88 });
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x6b4f38, roughness: 0.9 });
    const pilingCapMat = new THREE.MeshStandardMaterial({ color: 0xb08f6d, roughness: 0.85 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xd9be8a, roughness: 0.95 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b4854, roughness: 0.55, metalness: 0.55 });

    // Main sunlit timber pier platform underfoot extending right to the water's edge
    const deckY = 0.96;
    const deckFrontZ = -2.35;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.24, 4.8), deckMat);
    deck.position.set(0, deckY, deckFrontZ + 2.4);
    dock.add(deck);

    // Heavy timber coping edge beam along the waterfront edge of the pier
    const edgeBeam = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.2, 0.26), beamMat);
    edgeBeam.position.set(0, deckY + 0.08, deckFrontZ + 0.13);
    dock.add(edgeBeam);

    // Underneath wooden pilings plunging into the turquoise sea
    const subPilingGeo = new THREE.CylinderGeometry(0.16, 0.19, 3.2, 12);
    for (let x = -5.6; x <= 5.6; x += 2.2) {
      const sub = new THREE.Mesh(subPilingGeo, pilingMat);
      sub.position.set(x, -0.45, deckFrontZ + 0.25);
      dock.add(sub);
    }

    // Iconic dockside wooden mooring pilings (bollards) wrapped in nautical hemp rope
    // Positioned cleanly to the right & far-left so the center open-ocean view stays 100% open!
    this.fencePerchPosts = [];
    const mooringConfigs = [
      { x: 0.92, z: deckFrontZ - 0.12, topY: 1.52, r: 0.15, perch: true },
      { x: 1.62, z: deckFrontZ - 0.15, topY: 1.62, r: 0.16, perch: true },
      { x: 2.95, z: deckFrontZ - 0.06, topY: 1.58, r: 0.16, perch: false },
      { x: -2.35, z: deckFrontZ - 0.08, topY: 1.56, r: 0.16, perch: false },
      { x: -3.65, z: deckFrontZ - 0.05, topY: 1.62, r: 0.16, perch: false },
    ];

    for (const mc of mooringConfigs) {
      const totalH = mc.topY + 1.4;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(mc.r * 0.96, mc.r * 1.08, totalH, 16), pilingMat);
      post.position.set(mc.x, mc.topY - totalH / 2, mc.z);
      dock.add(post);

      // Weathered lighter timber top cap
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(mc.r * 0.94, mc.r * 0.96, 0.04, 16), pilingCapMat);
      cap.position.set(mc.x, mc.topY + 0.015, mc.z);
      dock.add(cap);

      // Coiled nautical hemp rope loops wrapped around the piling neck
      for (let k = 0; k < 3; k++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(mc.r + 0.018, 0.022, 8, 20), ropeMat);
        coil.rotation.x = Math.PI / 2 + (k - 1) * 0.05;
        coil.position.set(mc.x, mc.topY - 0.18 - k * 0.042, mc.z);
        dock.add(coil);
      }

      if (mc.perch) {
        this.fencePerchPosts.push(new THREE.Vector3(mc.x, mc.topY + 0.035, mc.z));
      }
    }

    // Draped maritime rope sagging naturally between the outer right & outer left bollards (center remains completely open!)
    const addDrapedRope = (a, b, sag = 0.22) => {
      const mid = a.clone().lerp(b, 0.5);
      mid.y -= sag;
      const curve = new THREE.CatmullRomCurve3([a, mid, b]);
      const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.022, 8, false), ropeMat);
      dock.add(rope);
    };
    addDrapedRope(new THREE.Vector3(1.62, 1.38, deckFrontZ - 0.15), new THREE.Vector3(2.95, 1.36, deckFrontZ - 0.06), 0.24);
    addDrapedRope(new THREE.Vector3(-2.35, 1.36, deckFrontZ - 0.08), new THREE.Vector3(-3.65, 1.4, deckFrontZ - 0.05), 0.24);

    // Cast-iron boat cleat mounted neatly on the pier edge beam to the right
    const cleatBase = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.09), ironMat);
    cleatBase.position.set(0.85, deckY + 0.2, deckFrontZ + 0.13);
    dock.add(cleatBase);
    const cleatHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8), ironMat);
    cleatHorn.rotation.z = Math.PI / 2;
    cleatHorn.position.set(0.85, deckY + 0.25, deckFrontZ + 0.13);
    dock.add(cleatHorn);
  }

  getFencePerchPositions() {
    return this.fencePerchPosts || [];
  }

  update(elapsed, atmo, lightningFlash = 0) {
    const u = this.oceanMat.uniforms;
    u.uTime.value = elapsed;
    u.uWaveAmp.value = atmo.waveAmp;
    u.uDeepColor.value.copy(atmo.waterDeep);
    u.uShallowColor.value.copy(atmo.waterShallow);
    u.uHorizonColor.value.copy(atmo.skyHorizon);
    u.uZenithColor.value.copy(atmo.skyZenith);
    u.uSunDir.value.copy(atmo.sunDir);
    u.uSunColor.value.copy(atmo.sunColor);
    u.uMoonDir.value.copy(atmo.moonDir);
    u.uDayFactor.value = atmo.dayFactor;
    u.uSunAtten.value = atmo.profile.sunAttenuation;
    u.uFogDensity.value = atmo.fogDensity;
    u.uLightning.value = lightningFlash;

    const farCol = atmo.skyHorizon.clone().lerp(atmo.waterDeep, 0.32);
    const midCol = atmo.skyHorizon.clone().lerp(atmo.waterDeep, 0.48);
    this.farMountainMat.color.copy(farCol);
    this.midMountainMat.color.copy(midCol);

    // Slowly rotate the Ferris Wheel while keeping all gondolas level
    if (this.ferrisWheel) {
      const rot = elapsed * 0.11;
      this.ferrisWheel.rotation.z = rot;
      for (const g of this.gondolas) {
        g.rotation.z = -rot;
      }
      // Crisp clear coastal pier structure tint (vibrant in daylight, atmospheric silhouette at dusk)
      const silCol = atmo.waterDeep.clone().lerp(new THREE.Color(0x526b87), 0.45 * atmo.dayFactor + 0.15);
      this.pierSilhouetteMat.color.copy(silCol);
      this.pierRimMat.color.setHex(0xeaf4fc).lerp(atmo.sunColor, 0.25 * atmo.twilightFactor).multiplyScalar(0.35 + 0.65 * atmo.dayFactor);
      // Ferris wheel & pier lights glow warmly at sunset and night!
      const lightGlow = THREE.MathUtils.clamp(atmo.nightFactor * 0.95 + atmo.twilightFactor * 0.65, 0.08, 1.0);
      this.pierLightMat.opacity = lightGlow;
    }

    if (this.towerRedLightMat) {
      const blink = Math.sin(elapsed * 2.8) > 0.1 ? 1.0 : 0.25;
      this.towerRedLightMat.color.setRGB(1.0 * blink, 0.34 * blink, 0.28 * blink);
    }

    // Glide coastal sailboats gently across the sparkling bay
    if (this.sailboats) {
      for (const sb of this.sailboats) {
        sb.x += sb.dir * sb.speed * 0.016;
        if (sb.x > 65) sb.x = -65;
        if (sb.x < -65) sb.x = 65;
        const h = sampleOceanHeight(sb.x, sb.z, elapsed, atmo.waveAmp);
        sb.mesh.position.set(sb.x, h + 0.05, sb.z);
        sb.mesh.rotation.z = Math.sin(elapsed * 1.15 + sb.phase) * 0.06 * atmo.waveAmp;
        sb.mesh.rotation.x = Math.cos(elapsed * 0.9 + sb.phase) * 0.04 * atmo.waveAmp;
      }
    }

    this.shoreLightsMat.opacity = atmo.nightFactor * 0.85 * (1 - atmo.cloudDarkness * 0.4);
  }
}
