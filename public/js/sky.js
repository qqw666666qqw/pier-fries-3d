import * as THREE from 'three';

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uMoonDir;
  uniform float uDayFactor;
  uniform float uTwilight;
  uniform float uCloudCover;
  uniform float uCloudDarkness;
  uniform float uStarOpacity;
  uniform float uTime;
  uniform float uLightning;

  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = rot * p * 2.05 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  // Sculpted Makoto-Shinkai / Ghibli billowing cauliflower cumulus cloud towers
  float cloudPuffLobe(vec2 p, vec2 c, float r, float t) {
    vec2 d = p - c;
    d.x *= 0.82;
    float ang = atan(d.y, d.x);
    float n1 = fbm(vec2(ang * 2.4 + c.x * 5.0, c.y * 9.0 + t * 0.02));
    float n2 = fbm(p * 11.0 - vec2(t * 0.015, 0.0));
    float rad = r * (0.78 + n1 * 0.34 + (n2 - 0.5) * 0.22);
    return 1.0 - smoothstep(rad * 0.82, rad * 1.04, length(d));
  }

  // Returns vec2(mask, interiorLitHeight) for crisp sculpted anime cumulus clouds
  vec2 evaluateAnimeCumulus(vec2 p, float t, float cover) {
    float drift = t * 0.003;
    vec2 q = vec2(p.x - drift, p.y);
    float s = mix(0.84, 1.16, cover);

    // Towering right-horizon cumulus castle behind the Ferris wheel + secondary left-horizon billow
    float m = 0.0;
    float hLit = 0.0;

    // Right grand tower
    m = max(m, cloudPuffLobe(q, vec2(0.42, 0.22), 0.14 * s, t));
    m = max(m, cloudPuffLobe(q, vec2(0.56, 0.17), 0.13 * s, t));
    m = max(m, cloudPuffLobe(q, vec2(0.28, 0.15), 0.12 * s, t));
    m = max(m, cloudPuffLobe(q, vec2(0.48, 0.29), 0.105 * s, t));
    m = max(m, cloudPuffLobe(q, vec2(0.70, 0.11), 0.12 * s, t));
    m = max(m, cloudPuffLobe(q, vec2(0.14, 0.11), 0.115 * s, t));

    // Center-left secondary cumulus bank
    m = max(m, cloudPuffLobe(q, vec2(-0.18, 0.15), 0.12 * s, t));
    m = max(m, cloudPuffLobe(q, vec2(-0.34, 0.19), 0.13 * s, t));
    m = max(m, cloudPuffLobe(q, vec2(-0.48, 0.13), 0.115 * s, t));
    m = max(m, cloudPuffLobe(q, vec2(-0.66, 0.10), 0.11 * s, t));
    m = max(m, cloudPuffLobe(q, vec2(-0.02, 0.09), 0.105 * s, t));

    // High puffy wisps floating cleanly in the upper blue sky
    m = max(m, cloudPuffLobe(q, vec2(-0.55, 0.36), 0.068 * s, t) * 0.85);
    m = max(m, cloudPuffLobe(q, vec2(-0.44, 0.37), 0.056 * s, t) * 0.85);
    m = max(m, cloudPuffLobe(q, vec2(0.86, 0.30), 0.072 * s, t) * 0.85);

    // Billowing painterly internal volume shading
    float vol = fbm(vec2(q.x * 6.8, q.y * 10.5)) * 0.62 + fbm(vec2(q.x * 15.0 + 4.1, q.y * 22.0)) * 0.38;
    hLit = clamp(smoothstep(0.03, 0.28, q.y) * 0.65 + vol * 0.58, 0.0, 1.0);

    // Flat coastal cloud base floating cleanly above the clear sea horizon
    float baseClip = smoothstep(0.015, 0.052, q.y);
    return vec2(m * baseClip, hLit);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = clamp(dir.y, -0.1, 1.0);

    // Base atmospheric gradient
    float gradPow = pow(max(y, 0.0), 0.55);
    vec3 col = mix(uHorizonColor, uZenithColor, gradPow);

    // Warm horizon glow band around sun azimuth
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float horizonBand = exp(-abs(y) * 7.5);
    col += uSunColor * pow(sunDot, 5.0) * (0.28 + 0.55 * uTwilight) * (1.0 - uCloudDarkness * 0.6);
    col += uSunColor * horizonBand * pow(sunDot, 2.5) * 0.25 * uTwilight;

    // Sun disk & corona (attenuated by heavy clouds)
    float sunVis = smoothstep(-0.04, 0.04, uSunDir.y) * (1.0 - uCloudDarkness * 0.85);
    float sunDisc = smoothstep(0.9986, 0.9995, sunDot);
    float sunHalo = pow(sunDot, 42.0) * 0.55;
    col += uSunColor * (sunDisc * 2.2 + sunHalo) * sunVis;

    // Moon disk & soft silver halo at night
    float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
    float moonVis = smoothstep(-0.02, 0.08, uMoonDir.y) * (1.0 - uDayFactor * 0.9) * (1.0 - uCloudDarkness * 0.7);
    float moonDisc = smoothstep(0.9991, 0.9996, moonDot);
    float moonHalo = pow(moonDot, 48.0) * 0.35;
    col += vec3(0.86, 0.92, 1.0) * (moonDisc * 1.45 + moonHalo) * moonVis;

    // Procedural starfield at night
    if (uStarOpacity > 0.01 && y > 0.02) {
      vec2 starUv = dir.xz / (y + 0.35) * 95.0;
      vec2 cell = floor(starUv);
      vec2 f = fract(starUv) - 0.5;
      float rnd = hash21(cell);
      if (rnd > 0.985) {
        float dist = length(f);
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + rnd * 120.0);
        float star = smoothstep(0.18, 0.0, dist) * twinkle * smoothstep(0.02, 0.25, y);
        col += vec3(0.85, 0.91, 1.0) * star * uStarOpacity * 1.25;
      }
    }

    // Shimmering Aurora Borealis curtains dancing across the night sky!
    float auroraVis = (1.0 - smoothstep(-0.08, 0.12, uSunDir.y)) * (1.0 - uCloudDarkness * 0.55);
    if (auroraVis > 0.01 && y > 0.03) {
      float az = atan(dir.x, -dir.z);
      vec3 auroraAccum = vec3(0.0);

      // 3 layered undulating silk aurora ribbons
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        float drift = uTime * (0.09 + fi * 0.035);
        // Organic swaying wave path across the upper sky
        float wavePath =
          0.22 + fi * 0.11 +
          sin(az * (1.8 + fi * 0.55) + drift + fi * 1.9) * 0.085 +
          cos(az * (3.4 - fi * 0.4) - drift * 1.35) * 0.045 +
          (noise(vec2(az * 2.2 + drift * 0.4, fi * 3.1)) - 0.5) * 0.08;

        float dy = y - wavePath;
        // Sharp luminous lower curtain edge, soft towering upward rays
        float curtain = exp(-max(-dy, 0.0) * 32.0) * exp(-max(dy, 0.0) * (7.2 - fi * 0.9));

        // Vertical shimmering magnetic ray striations
        float rayNoise1 = noise(vec2(az * (14.0 + fi * 4.5) + drift * 1.2, y * 2.2 - uTime * 0.15));
        float rayNoise2 = noise(vec2(az * (28.0 + fi * 6.0) - drift * 1.6, y * 3.5 + fi));
        float rays = smoothstep(0.24, 0.92, rayNoise1 * 0.65 + rayNoise2 * 0.35);

        // Height-based aurora spectrum: vibrant emerald-mint base -> glowing teal -> lavender-magenta crown
        float hNorm = clamp((dy + 0.02) / 0.24, 0.0, 1.0);
        vec3 emerald = vec3(0.14, 0.96, 0.68);
        vec3 cyanTeal = vec3(0.12, 0.80, 0.96);
        vec3 violet = vec3(0.62, 0.28, 0.96);
        vec3 roseTop = vec3(0.88, 0.30, 0.72);

        vec3 ribbonCol = mix(emerald, cyanTeal, smoothstep(0.05, 0.42, hNorm));
        ribbonCol = mix(ribbonCol, violet, smoothstep(0.38, 0.76, hNorm));
        ribbonCol = mix(ribbonCol, roseTop, smoothstep(0.72, 1.0, hNorm) * 0.65);

        float arcFade = smoothstep(1.95, 0.35, abs(az));
        float intensity = curtain * (0.45 + 0.85 * rays) * arcFade * (0.85 - fi * 0.18);
        auroraAccum += ribbonCol * intensity;
      }

      // Subtle diffuse emerald-indigo night sky glow under the aurora
      float skyGlow = exp(-pow((y - 0.26) / 0.24, 2.0)) * 0.14;
      col += (auroraAccum * 0.72 + vec3(0.08, 0.42, 0.38) * skyGlow) * auroraVis;
    }

    // Crisp, luminous anime coastal cirrus streaks high in the clear azure sky
    if (y > 0.08) {
      vec2 streakUv = vec2(dir.x / (y + 0.35) * 1.15 + uTime * 0.004, dir.z / (y + 0.35) * 3.1);
      float wisp = fbm(streakUv);
      float wispMask = smoothstep(0.66, 0.85, wisp) * smoothstep(0.08, 0.32, y) * (0.22 + uCloudCover * 0.38);
      vec3 wispCol = mix(vec3(0.22, 0.32, 0.52), mix(vec3(1.0, 1.0, 1.0), uSunColor, 0.25 + uTwilight * 0.6), max(uDayFactor, uTwilight * 0.85));
      col = mix(col, wispCol, wispMask * 0.45);
    }

    // Luminous crisp anime billowing cumulus towers (snow-white sunlit puffs + clear cerulean-periwinkle shadows!)
    if (y > 0.0 && y < 0.56) {
      float az = atan(dir.x, -dir.z);
      if (abs(az) < 1.6) {
        vec2 azEl = vec2(az, y);
        vec2 cData = evaluateAnimeCumulus(azEl, uTime, uCloudCover);
        float cMask = cData.x;
        if (cMask > 0.001) {
          // Sample directional sun occlusion softly for genuine 3D billowing cloud relief
          vec2 sunStep = normalize(vec2(uSunDir.x * 0.6 + 0.25, max(uSunDir.y, 0.35))) * 0.032;
          float cSun = evaluateAnimeCumulus(azEl + sunStep, uTime, uCloudCover).x;
          float lit = clamp(cData.y * 0.72 + (1.0 - cSun) * 0.38, 0.0, 1.0);

          float dayAmt = max(uDayFactor, uTwilight * 0.85);
          // Crisp luminous cerulean-periwinkle shadow base (NEVER muddy gray!)
          vec3 cShadow = mix(vec3(0.11, 0.19, 0.35), vec3(0.48, 0.68, 0.90), dayAmt);
          cShadow = mix(cShadow, vec3(0.45, 0.44, 0.66), uTwilight * 0.68);

          // Powdery bright sky-blue mid-billow
          vec3 cMid = mix(vec3(0.19, 0.28, 0.46), vec3(0.76, 0.88, 0.98), dayAmt);
          cMid = mix(cMid, vec3(0.86, 0.72, 0.78), uTwilight * 0.65);

          // Pure luminous snowy-white / sunlit warm cream crown
          vec3 cBright = mix(vec3(0.32, 0.42, 0.60), vec3(1.0, 0.995, 0.98), dayAmt);
          cBright = mix(cBright, vec3(1.0, 0.84, 0.64), uTwilight * 0.75);

          // Only darken when real weather is actually overcast / rainy / stormy
          float dMul = 1.0 - uCloudDarkness * 0.48;
          cShadow *= dMul;
          cMid *= (1.0 - uCloudDarkness * 0.40);
          cBright *= (1.0 - uCloudDarkness * 0.32);

          vec3 cloudCol = mix(cShadow, cMid, smoothstep(0.28, 0.56, lit));
          cloudCol = mix(cloudCol, cBright, smoothstep(0.56, 0.82, lit));

          // Soft clear atmospheric blend at very base of clouds
          float baseHaze = smoothstep(0.015, 0.085, y);
          cloudCol = mix(uHorizonColor, cloudCol, baseHaze * 0.88 + 0.12);

          float sideFade = smoothstep(1.58, 1.15, abs(az));
          col = mix(col, cloudCol, cMask * sideFade * 0.96);
        }
      }
    }

    // Subtle distant lightning flash in storms
    col += vec3(0.65, 0.75, 0.95) * uLightning * 0.55;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class SkyWeatherSystem {
  constructor(scene) {
    this.scene = scene;
    this.lightningFlash = 0;
    this.nextLightningTimer = 4;

    // Sky dome
    const skyGeo = new THREE.SphereGeometry(520, 48, 32);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenithColor: { value: new THREE.Color(0x5c8fc2) },
        uHorizonColor: { value: new THREE.Color(0xdce8f0) },
        uSunDir: { value: new THREE.Vector3(0.2, 0.5, -0.8) },
        uSunColor: { value: new THREE.Color(0xfff4de) },
        uMoonDir: { value: new THREE.Vector3(-0.2, 0.3, -0.9) },
        uDayFactor: { value: 1.0 },
        uTwilight: { value: 0.0 },
        uCloudCover: { value: 0.55 },
        uCloudDarkness: { value: 0.16 },
        uStarOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
        uLightning: { value: 0.0 },
      },
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    // 3D Rain streaks (LineSegments)
    this.rainCount = 1100;
    this.rainPositions = new Float32Array(this.rainCount * 6);
    this.rainSpeeds = new Float32Array(this.rainCount);
    for (let i = 0; i < this.rainCount; i++) {
      this._resetRainDrop(i, true);
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xcfe0f2,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // 3D Snowflakes (Points)
    this.snowCount = 900;
    this.snowPositions = new Float32Array(this.snowCount * 3);
    this.snowMeta = new Float32Array(this.snowCount * 2);
    for (let i = 0; i < this.snowCount; i++) {
      this._resetSnowFlake(i, true);
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.16,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeo, this.snowMat);
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);
  }

  _resetRainDrop(i, randomY = false) {
    const x = (Math.random() - 0.5) * 44;
    const z = -2 - Math.random() * 44;
    const y = randomY ? Math.random() * 24 : 20 + Math.random() * 8;
    const len = 0.7 + Math.random() * 0.55;
    this.rainSpeeds[i] = 24 + Math.random() * 10;
    const idx = i * 6;
    this.rainPositions[idx] = x;
    this.rainPositions[idx + 1] = y;
    this.rainPositions[idx + 2] = z;
    this.rainPositions[idx + 3] = x - 0.14;
    this.rainPositions[idx + 4] = y - len;
    this.rainPositions[idx + 5] = z;
  }

  _resetSnowFlake(i, randomY = false) {
    const idx = i * 3;
    this.snowPositions[idx] = (Math.random() - 0.5) * 46;
    this.snowPositions[idx + 1] = randomY ? Math.random() * 22 : 18 + Math.random() * 6;
    this.snowPositions[idx + 2] = -1.5 - Math.random() * 42;
    this.snowMeta[i * 2] = 1.4 + Math.random() * 1.6;
    this.snowMeta[i * 2 + 1] = Math.random() * Math.PI * 2;
  }

  update(dt, elapsed, atmo) {
    const u = this.skyMat.uniforms;
    u.uZenithColor.value.copy(atmo.skyZenith);
    u.uHorizonColor.value.copy(atmo.skyHorizon);
    u.uSunDir.value.copy(atmo.sunDir);
    u.uSunColor.value.copy(atmo.sunColor);
    u.uMoonDir.value.copy(atmo.moonDir);
    u.uDayFactor.value = atmo.dayFactor;
    u.uTwilight.value = atmo.twilightFactor;
    u.uCloudCover.value = atmo.cloudCover;
    u.uCloudDarkness.value = atmo.cloudDarkness;
    u.uStarOpacity.value = atmo.starOpacity;
    u.uTime.value = elapsed;

    // Lightning during storm
    if (atmo.lightning) {
      this.nextLightningTimer -= dt;
      if (this.nextLightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.nextLightningTimer = 3.5 + Math.random() * 6.5;
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
    } else {
      this.lightningFlash = 0;
    }
    u.uLightning.value = this.lightningFlash;

    // Rain update
    if (atmo.rainIntensity > 0.02) {
      this.rainLines.visible = true;
      this.rainMat.opacity = 0.25 + atmo.rainIntensity * 0.38;
      const windDrift = -4.5 * atmo.windStrength * dt;
      const pos = this.rainLines.geometry.attributes.position.array;
      const activeCount = Math.floor(this.rainCount * (0.45 + 0.55 * atmo.rainIntensity));
      for (let i = 0; i < activeCount; i++) {
        const idx = i * 6;
        const dy = this.rainSpeeds[i] * dt;
        pos[idx] += windDrift;
        pos[idx + 1] -= dy;
        pos[idx + 3] += windDrift;
        pos[idx + 4] -= dy;
        if (pos[idx + 1] < -0.5) {
          this._resetRainDrop(i, false);
        }
      }
      this.rainLines.geometry.setDrawRange(0, activeCount * 2);
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    // Snow update
    if (atmo.snowIntensity > 0.02) {
      this.snowPoints.visible = true;
      this.snowMat.opacity = 0.55 + atmo.snowIntensity * 0.35;
      const pos = this.snowPoints.geometry.attributes.position.array;
      for (let i = 0; i < this.snowCount; i++) {
        const idx = i * 3;
        const spd = this.snowMeta[i * 2];
        const phase = this.snowMeta[i * 2 + 1];
        pos[idx] += Math.sin(elapsed * 0.9 + phase) * 0.8 * dt - 0.5 * atmo.windStrength * dt;
        pos[idx + 1] -= spd * dt;
        if (pos[idx + 1] < -0.2) {
          this._resetSnowFlake(i, false);
        }
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    } else {
      this.snowPoints.visible = false;
    }
  }
}
