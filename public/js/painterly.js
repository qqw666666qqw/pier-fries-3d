import * as THREE from 'three';

let _cachedGradientMap = null;

/**
 * Soft 4-step gouache/painterly toon ramp (avoids harsh anime banding while giving illustrated brush feel)
 */
export function getPainterlyGradientMap() {
  if (_cachedGradientMap) return _cachedGradientMap;
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  // Smooth stepped tonal values: cool shadow -> soft mid -> sunlit -> warm highlight
  const stops = [
    [0.0, '#5a6475'],
    [0.34, '#6d788a'],
    [0.38, '#a4aab3'],
    [0.68, '#b5bbc2'],
    [0.72, '#e4e5e7'],
    [0.9, '#f3f2ee'],
    [1.0, '#ffffff'],
  ];
  const g = ctx.createLinearGradient(0, 0, 16, 0);
  for (const [p, c] of stops) g.addColorStop(p, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  _cachedGradientMap = tex;
  return tex;
}

/**
 * Create a stylized painterly material with warm golden-hour rim light & cool atmospheric shadows
 * (inspired by illustrated coastal animation / concept art).
 */
export function createPainterlyMaterial({
  color = 0xffffff,
  shadowTint = 0x45536b,
  rimColor = 0xffc68a,
  rimStrength = 0.55,
  side = THREE.FrontSide,
} = {}) {
  const mat = new THREE.ShaderMaterial({
    side,
    uniforms: {
      uBaseColor: { value: new THREE.Color(color) },
      uShadowTint: { value: new THREE.Color(shadowTint) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.75) },
      uSunColor: { value: new THREE.Color(0xffe1b5) },
      uRimColor: { value: new THREE.Color(rimColor) },
      uRimStrength: { value: rimStrength },
      uDayFactor: { value: 1.0 },
      uFogColor: { value: new THREE.Color(0xdce4e6) },
      uFogDensity: { value: 0.0031 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uShadowTint;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform float uDayFactor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float ndl = dot(N, L) * 0.5 + 0.5;
        // Soft painterly 3-tone gouache shading
        float step1 = smoothstep(0.32, 0.44, ndl);
        float step2 = smoothstep(0.68, 0.80, ndl);

        // Keep snowy-white feathers crisp & bright with soft pastel sky-blue shading!
        vec3 shadowCol = uBaseColor * mix(uShadowTint * 0.48, mix(uShadowTint, vec3(1.0), 0.35), uDayFactor);
        vec3 midCol = uBaseColor * mix(vec3(0.38, 0.46, 0.60), vec3(0.97, 0.98, 1.0), uDayFactor);
        vec3 litCol = uBaseColor * mix(vec3(0.62, 0.70, 0.86), mix(vec3(1.0), uSunColor, 0.35) * 1.06, uDayFactor);

        vec3 col = mix(shadowCol, midCol, step1);
        col = mix(col, litCol, step2 * 0.82);

        // Warm directional rim light along silhouette edge (classic illustrated coastal highlight!)
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.7);
        float rimMask = fresnel * smoothstep(-0.25, 0.65, dot(N, L) + 0.25);
        col += uRimColor * rimMask * uRimStrength * (0.35 + 0.85 * uDayFactor);

        // Distance atmospheric fog
        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 1.55));
        col = mix(col, uFogColor, clamp(fogF * 0.92, 0.0, 0.94));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return mat;
}
