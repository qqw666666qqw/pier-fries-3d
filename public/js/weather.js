import * as THREE from 'three';

export const WEATHER_PROFILES = {
  clear: {
    id: 'clear',
    label: '晴朗',
    icon: '☀️',
    cloudCover: 0.3,
    cloudDarkness: 0.0,
    fogDensity: 0.001,
    rainIntensity: 0,
    snowIntensity: 0,
    lightning: false,
    windBoost: 0.85,
    waveAmp: 0.78,
    sunAttenuation: 1.0,
  },
  partly_cloudy: {
    id: 'partly_cloudy',
    label: '多云',
    icon: '⛅',
    cloudCover: 0.52,
    cloudDarkness: 0.05,
    fogDensity: 0.0013,
    rainIntensity: 0,
    snowIntensity: 0,
    lightning: false,
    windBoost: 1.0,
    waveAmp: 0.9,
    sunAttenuation: 0.95,
  },
  overcast: {
    id: 'overcast',
    label: '阴天',
    icon: '☁️',
    cloudCover: 0.88,
    cloudDarkness: 0.24,
    fogDensity: 0.0023,
    rainIntensity: 0,
    snowIntensity: 0,
    lightning: false,
    windBoost: 1.15,
    waveAmp: 1.05,
    sunAttenuation: 0.65,
  },
  fog: {
    id: 'fog',
    label: '海雾',
    icon: '🌫️',
    cloudCover: 0.76,
    cloudDarkness: 0.25,
    fogDensity: 0.0085,
    rainIntensity: 0,
    snowIntensity: 0,
    lightning: false,
    windBoost: 0.7,
    waveAmp: 0.65,
    sunAttenuation: 0.45,
  },
  rain: {
    id: 'rain',
    label: '细雨',
    icon: '🌧️',
    cloudCover: 0.92,
    cloudDarkness: 0.52,
    fogDensity: 0.0058,
    rainIntensity: 0.65,
    snowIntensity: 0,
    lightning: false,
    windBoost: 1.45,
    waveAmp: 1.35,
    sunAttenuation: 0.35,
  },
  storm: {
    id: 'storm',
    label: '雷阵雨',
    icon: '⛈️',
    cloudCover: 1.0,
    cloudDarkness: 0.72,
    fogDensity: 0.0068,
    rainIntensity: 1.0,
    snowIntensity: 0,
    lightning: true,
    windBoost: 2.0,
    waveAmp: 1.85,
    sunAttenuation: 0.22,
  },
  snow: {
    id: 'snow',
    label: '飘雪',
    icon: '❄️',
    cloudCover: 0.85,
    cloudDarkness: 0.24,
    fogDensity: 0.006,
    rainIntensity: 0,
    snowIntensity: 0.85,
    lightning: false,
    windBoost: 1.1,
    waveAmp: 0.95,
    sunAttenuation: 0.52,
  },
};

export function mapWmoToWeatherId(code) {
  if (code === 0) return 'clear';
  if (code === 1 || code === 2) return 'partly_cloudy';
  if (code === 3) return 'overcast';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95 && code <= 99) return 'storm';
  return 'partly_cloudy';
}

export function getBeijingTimeParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  const hour = parts.hour === 24 ? 0 : parts.hour;
  const minute = parts.minute;
  const second = parts.second;
  const totalMinutes = hour * 60 + minute + second / 60;
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour,
    minute,
    second,
    totalMinutes,
    clockText: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`,
  };
}

export function formatMinutes(totalMinutes) {
  const clamped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parseIsoMinutes(isoStr, fallback) {
  if (!isoStr || typeof isoStr !== 'string') return fallback;
  const match = isoStr.match(/T(\d{2}):(\d{2})/);
  if (!match) return fallback;
  return Number(match[1]) * 60 + Number(match[2]);
}

export async function fetchBeijingLiveWeather() {
  const directUrl =
    'https://api.open-meteo.com/v1/forecast' +
    '?latitude=39.9042&longitude=116.4074' +
    '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,wind_speed_10m' +
    '&daily=sunrise,sunset' +
    '&timezone=Asia%2FShanghai&forecast_days=1';

  const res = await fetch(directUrl);
  if (!res.ok) {
    throw new Error(`Open-Meteo HTTP ${res.status}`);
  }
  const data = await res.json();
  if (!data?.current) {
    throw new Error('Weather API payload missing current');
  }
  const cur = data.current;
  const daily = data.daily || {};
  const weatherId = mapWmoToWeatherId(cur.weather_code);
  const sunriseMin = parseIsoMinutes(daily.sunrise?.[0], 6 * 60 + 10);
  const sunsetMin = parseIsoMinutes(daily.sunset?.[0], 18 * 60 + 15);

  return {
    weatherId,
    wmoCode: cur.weather_code,
    temperature: cur.temperature_2m,
    humidity: cur.relative_humidity_2m,
    windSpeed: cur.wind_speed_10m,
    cloudCoverPct: cur.cloud_cover,
    precipitation: cur.precipitation,
    sunriseMin,
    sunsetMin,
  };
}

const PALETTE_KEYS = [
  // Crystal-clear vibrant anime coastal palette (luminous azure sky + sparkling turquoise sea + golden sunset)
  [0.0, 0x07122b, 0x162b52, 0xb8d4ff, 0x061933, 0x10355e, 0x284066],
  [4.8, 0x122652, 0x3a4d7a, 0xffb899, 0x0c2445, 0x1f4970, 0x445980],
  [5.8, 0x2759a3, 0xff9d6c, 0xffb45c, 0x124070, 0x337b9e, 0xa68980],
  [6.8, 0x2878d1, 0xffd7a3, 0xffe09c, 0x0f5691, 0x2899bf, 0xd4c7ba],
  [9.0, 0x1b73d8, 0x9de0ff, 0xfff8e6, 0x0a5899, 0x1ea3c9, 0xd8ecfa],
  [12.5, 0x156bd4, 0x94dcff, 0xfffcf2, 0x095394, 0x1ca8cf, 0xe0f2ff],
  [15.8, 0x1e74d1, 0xbbe6ff, 0xffebc2, 0x0c5896, 0x239ec4, 0xdcebf5],
  [17.3, 0x2f60ad, 0xffb178, 0xff9f52, 0x144578, 0x3a7f9e, 0xc79e89],
  [18.3, 0x223670, 0xf27963, 0xff7747, 0x0e2a54, 0x384d73, 0x826378],
  [19.3, 0x10204a, 0x2d487a, 0xb8d0ff, 0x081e3d, 0x173a61, 0x344a70],
  [21.0, 0x07122b, 0x162b52, 0xb8d4ff, 0x061933, 0x10355e, 0x284066],
  [24.0, 0x07122b, 0x162b52, 0xb8d4ff, 0x061933, 0x10355e, 0x284066],
];

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _gray = new THREE.Color();

function lerpKeyColor(hour, colIdx, out) {
  for (let i = 0; i < PALETTE_KEYS.length - 1; i++) {
    const k0 = PALETTE_KEYS[i];
    const k1 = PALETTE_KEYS[i + 1];
    if (hour >= k0[0] && hour <= k1[0]) {
      const t = (hour - k0[0]) / Math.max(0.0001, k1[0] - k0[0]);
      const s = t * t * (3 - 2 * t);
      _cA.setHex(k0[colIdx]);
      _cB.setHex(k1[colIdx]);
      out.copy(_cA).lerp(_cB, s);
      return out;
    }
  }
  return out.setHex(PALETTE_KEYS[0][colIdx]);
}

/**
 * Compute full continuous atmosphere state from time-of-day (minutes) + weather profile.
 */
export function computeAtmosphereState(totalMinutes, weatherId, sunriseMin = 370, sunsetMin = 1090, liveWindSpeed = 12) {
  const profile = WEATHER_PROFILES[weatherId] || WEATHER_PROFILES.partly_cloudy;
  const normalizedMin = ((totalMinutes % 1440) + 1440) % 1440;

  // Remap real sunrise/sunset into canonical 6:00..18:00 palette hour so seasonal Beijing sunrise/sunset matches accurately
  let paletteHour;
  if (normalizedMin >= sunriseMin && normalizedMin <= sunsetMin) {
    const dayFrac = (normalizedMin - sunriseMin) / Math.max(60, sunsetMin - sunriseMin);
    paletteHour = 6.0 + dayFrac * 12.0;
  } else if (normalizedMin < sunriseMin) {
    const nightFrac = normalizedMin / Math.max(60, sunriseMin);
    paletteHour = nightFrac * 6.0;
  } else {
    const postFrac = (normalizedMin - sunsetMin) / Math.max(60, 1440 - sunsetMin);
    paletteHour = 18.0 + postFrac * 6.0;
  }

  // Sun vector: rises on the right-front horizon (east), arcs across the sky, sets on left-front horizon (west)
  const sunPhase = ((paletteHour - 6.0) / 12.0) * Math.PI; // 0 at sunrise, PI/2 at noon, PI at sunset
  const sunElevation = Math.sin(sunPhase) * 0.92; // radians-ish elevation [-0.92..0.92]
  const sunAzimuth = (0.5 - (paletteHour - 6.0) / 12.0) * 1.45; // sweeps right -> center -> left in front of camera

  const cosEl = Math.cos(sunElevation);
  const sunDir = new THREE.Vector3(
    Math.sin(sunAzimuth) * cosEl,
    Math.sin(sunElevation),
    -Math.cos(sunAzimuth) * cosEl
  ).normalize();

  // Moon opposite to sun, elevated nicely at night
  const moonDir = new THREE.Vector3(-sunDir.x * 0.65 + 0.25, Math.max(-0.3, -sunDir.y * 0.85 + 0.12), -0.82).normalize();

  const dayFactor = THREE.MathUtils.smoothstep(sunDir.y, -0.14, 0.18);
  const twilightFactor = Math.exp(-Math.pow(sunDir.y / 0.16, 2));
  const nightFactor = 1.0 - THREE.MathUtils.smoothstep(sunDir.y, -0.22, 0.04);

  const skyZenith = lerpKeyColor(paletteHour, 1, new THREE.Color());
  const skyHorizon = lerpKeyColor(paletteHour, 2, new THREE.Color());
  const sunColor = lerpKeyColor(paletteHour, 3, new THREE.Color());
  const waterDeep = lerpKeyColor(paletteHour, 4, new THREE.Color());
  const waterShallow = lerpKeyColor(paletteHour, 5, new THREE.Color());
  const ambientColor = lerpKeyColor(paletteHour, 6, new THREE.Color());

  // Weather desaturation / cloud darkening
  const dark = profile.cloudDarkness;
  if (dark > 0) {
    const overcastSky = new THREE.Color().setRGB(
      THREE.MathUtils.lerp(0.11, 0.76, dayFactor),
      THREE.MathUtils.lerp(0.14, 0.8, dayFactor),
      THREE.MathUtils.lerp(0.2, 0.84, dayFactor)
    );
    skyZenith.lerp(overcastSky.clone().multiplyScalar(1 - dark * 0.45), dark * 0.88);
    skyHorizon.lerp(overcastSky.clone().multiplyScalar(1 - dark * 0.3), dark * 0.72);
    _gray.setRGB(0.22 * dayFactor + 0.05, 0.26 * dayFactor + 0.07, 0.28 * dayFactor + 0.09);
    waterDeep.lerp(_gray, dark * 0.55);
    waterShallow.lerp(_gray.clone().multiplyScalar(1.55), dark * 0.45);
  }

  // Fog matches horizon
  const fogColor = skyHorizon.clone().lerp(skyZenith, 0.18);

  // Light intensities
  const sunLightIntensity = THREE.MathUtils.clamp(dayFactor * 2.1 * profile.sunAttenuation + twilightFactor * 0.45 * profile.sunAttenuation, 0.0, 2.5);
  const moonLightIntensity = nightFactor * 0.62 * (1 - profile.cloudCover * 0.55);
  const hemiIntensity = THREE.MathUtils.lerp(0.32, 1.12, dayFactor) * (1 - dark * 0.25);

  const windStrength = Math.max(0.4, (liveWindSpeed / 14) * profile.windBoost);

  return {
    profile,
    paletteHour,
    sunDir,
    moonDir,
    dayFactor,
    twilightFactor,
    nightFactor,
    skyZenith,
    skyHorizon,
    sunColor,
    waterDeep,
    waterShallow,
    ambientColor,
    fogColor,
    fogDensity: profile.fogDensity,
    sunLightIntensity,
    moonLightIntensity,
    hemiIntensity,
    cloudCover: profile.cloudCover,
    cloudDarkness: profile.cloudDarkness,
    rainIntensity: profile.rainIntensity,
    snowIntensity: profile.snowIntensity,
    lightning: profile.lightning,
    windStrength,
    waveAmp: profile.waveAmp,
    starOpacity: nightFactor * (1.0 - profile.cloudCover * 0.85),
  };
}
