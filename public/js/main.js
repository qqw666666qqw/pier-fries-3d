import * as THREE from 'three';
import {
  WEATHER_PROFILES,
  getBeijingTimeParts,
  formatMinutes,
  fetchBeijingLiveWeather,
  computeAtmosphereState,
} from './weather.js';
import { SkyWeatherSystem } from './sky.js';
import { OceanEnvironment } from './ocean.js';
import { HandFriesRig } from './handFries.js';
import { BirdFlockSystem } from './birds.js';
import { CoastalAudio } from './audio.js';
import { BgmPlayer } from './bgm.js';
import { GuestbookBubbleManager, GITHUB_ISSUE_URL } from './messages.js';

// DOM elements
const container = document.getElementById('scene-container');
const bubbleLayer = document.getElementById('bubble-layer');
const hudTime = document.getElementById('hud-time');
const hudWeatherIcon = document.getElementById('hud-weather-icon');
const hudWeatherText = document.getElementById('hud-weather-text');
const hudTemp = document.getElementById('hud-temp');
const hudSunMeta = document.getElementById('hud-sun-meta');
const friesCountLabel = document.getElementById('fries-count-label');
const eatenCountLabel = document.getElementById('eaten-count-label');
const btnAudio = document.getElementById('btn-audio');
const audioIcon = document.getElementById('audio-icon');
const btnMusic = document.getElementById('btn-music');
const musicPopover = document.getElementById('music-popover');
const musicNowIcon = document.getElementById('music-now-icon');
const musicNowTitle = document.getElementById('music-now-title');
const musicNowBadge = document.getElementById('music-now-badge');
const btnMusicPlay = document.getElementById('btn-music-play');
const musicFileInput = document.getElementById('music-file-input');
const btnMusicUpload = document.getElementById('btn-music-upload');
const musicCustomNote = document.getElementById('music-custom-note');
const sliderBgmVol = document.getElementById('slider-bgm-vol');
const labelBgmVol = document.getElementById('label-bgm-vol');
const sliderAmbVol = document.getElementById('slider-amb-vol');
const labelAmbVol = document.getElementById('label-amb-vol');
const btnToggleFries = document.getElementById('btn-toggle-fries');
const btnToggleFriesText = document.getElementById('btn-toggle-fries-text');
const btnModeBox = document.getElementById('btn-mode-box');
const btnModeSingle = document.getElementById('btn-mode-single');
const btnEatSelf = document.getElementById('btn-eat-self');
const btnRefill = document.getElementById('btn-refill');
const btnGuestbook = document.getElementById('btn-guestbook');
const guestbookModal = document.getElementById('guestbook-modal');
const btnGbClose = document.getElementById('btn-gb-close');
const gbForm = document.getElementById('gb-form');
const gbAuthor = document.getElementById('gb-author');
const gbText = document.getElementById('gb-text');
const gbCharCount = document.getElementById('gb-char-count');
const btnGbGithub = document.getElementById('btn-gb-github');
const gbSyncStatus = document.getElementById('gb-sync-status');
const gbList = document.getElementById('gb-list');
const replyModal = document.getElementById('reply-modal');
const btnReplyClose = document.getElementById('btn-reply-close');
const replyTargetMeta = document.getElementById('reply-target-meta');
const replyQuoteText = document.getElementById('reply-quote-text');
const replyQuoteAuthor = document.getElementById('reply-quote-author');
const replyForm = document.getElementById('reply-form');
const replyAuthor = document.getElementById('reply-author');
const replyText = document.getElementById('reply-text');
const replyCharCount = document.getElementById('reply-char-count');
const btnReplyGithub = document.getElementById('btn-reply-github');
const toastEl = document.getElementById('toast');
const hudInteractiveEls = document.querySelectorAll('.hud-left, .hud-right, .action-bar');

// Auto-hide HUD when idle (reappear smoothly on mouse/touch/key activity)
const HUD_IDLE_MS = 3500;
let hudIdleTimer = null;
let isHoveringHud = false;

function scheduleHudHide(delayMs = HUD_IDLE_MS) {
  if (hudIdleTimer) clearTimeout(hudIdleTimer);
  hudIdleTimer = setTimeout(() => {
    const modalOpen =
      (guestbookModal && !guestbookModal.classList.contains('hidden')) ||
      (replyModal && !replyModal.classList.contains('hidden')) ||
      (musicPopover && !musicPopover.classList.contains('hidden'));
    if (!isHoveringHud && !modalOpen) {
      document.body.classList.add('hud-idle');
    }
  }, delayMs);
}

function wakeHud(delayMs = HUD_IDLE_MS) {
  document.body.classList.remove('hud-idle');
  scheduleHudHide(delayMs);
}

for (const el of hudInteractiveEls) {
  el.addEventListener('pointerenter', () => {
    isHoveringHud = true;
    document.body.classList.remove('hud-idle');
    if (hudIdleTimer) clearTimeout(hudIdleTimer);
  });
  el.addEventListener('pointerleave', () => {
    isHoveringHud = false;
    scheduleHudHide(HUD_IDLE_MS);
  });
}

window.addEventListener('pointermove', () => wakeHud(), { passive: true });
window.addEventListener('pointerdown', () => wakeHud(), { passive: true });
window.addEventListener('touchstart', () => wakeHud(), { passive: true });
window.addEventListener('keydown', () => wakeHud());
scheduleHudHide(4200);

// App state (100% real-world Beijing time & weather automatic sync)
const state = {
  liveWeather: {
    weatherId: 'partly_cloudy',
    temperature: null,
    windSpeed: 12,
    humidity: null,
    sunriseMin: 370,
    sunsetMin: 1090,
    loaded: false,
  },
  // Smoothly blended weather telemetry so real weather changes transition organically
  smoothCloudCover: 0.35,
  smoothCloudDarkness: 0.02,
  smoothFogDensity: 0.0011,
  smoothRain: 0,
  smoothSnow: 0,
  smoothWaveAmp: 0.9,
  smoothWind: 1.0,
  eatenCount: 0,
};

let toastTimer = null;
function showToast(msg, duration = 2600) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, duration);
}

// Three.js Renderer, Scene & First-Person Camera
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9de0ff, 0.0011);

// First-person coastal pier camera standing on the sunlit wooden dock looking out over the turquoise sea & Ferris wheel
const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.08, 700);
camera.position.set(0, 2.26, 0.15);
scene.add(camera);

// Scene Lighting (dynamically updated every frame from Beijing time & weather)
const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.9);
scene.add(sunLight);

const moonLight = new THREE.DirectionalLight(0x8faee0, 0.0);
scene.add(moonLight);

const hemiLight = new THREE.HemisphereLight(0xbcd4ea, 0x4b5968, 0.95);
scene.add(hemiLight);

// Subtle foreground fill light on camera so the red McDonald's carton & hand always stay legible at dusk/night
const handFillLight = new THREE.PointLight(0xffe9cc, 0.35, 3.5);
handFillLight.position.set(0.25, 0.35, -0.2);
camera.add(handFillLight);

// Build 3D Subsystems
const skySystem = new SkyWeatherSystem(scene);
const oceanEnv = new OceanEnvironment(scene);
const handFries = new HandFriesRig(camera, scene);
const audio = new CoastalAudio();

function updateAudioMasterIcon() {
  const anyPlaying = audio.enabled || (bgm.playing && bgm.mode !== 'off');
  audioIcon.textContent = anyPlaying ? '🔊' : '🔇';
}

const bgm = new BgmPlayer(({ mode, playing, customName, activeInfo }) => {
  if (musicNowIcon) musicNowIcon.textContent = activeInfo.icon;
  if (musicNowTitle) musicNowTitle.textContent = activeInfo.title;
  if (musicNowBadge) {
    const status = mode === 'off' ? (audio.enabled ? '海浪播放中' : '已静音') : playing ? '播放中' : '已暂停';
    musicNowBadge.textContent = `${activeInfo.badge} · ${status}`;
  }
  if (btnMusicPlay) {
    const isOn = playing && mode !== 'off';
    btnMusicPlay.textContent = isOn ? '⏸ 暂停' : '▶ 播放';
    btnMusicPlay.classList.toggle('active', isOn);
  }
  document.querySelectorAll('[data-bgm]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bgm === mode);
  });
  if (musicCustomNote) {
    if (customName) {
      musicCustomNote.textContent = `当前本地曲目：${customName}`;
      musicCustomNote.classList.remove('hidden');
    } else {
      musicCustomNote.classList.add('hidden');
    }
  }
  updateAudioMasterIcon();
});

// Restore saved independent volume preferences
try {
  const savedBgmRaw = localStorage.getItem('pier_bgm_vol');
  const savedAmbRaw = localStorage.getItem('pier_amb_vol');
  if (savedBgmRaw !== null) {
    const savedBgm = Number(savedBgmRaw);
    if (Number.isFinite(savedBgm) && savedBgm >= 0 && savedBgm <= 100) {
      sliderBgmVol.value = String(savedBgm);
      labelBgmVol.textContent = `${savedBgm}%`;
      bgm.setVolume(savedBgm / 100);
    }
  }
  if (savedAmbRaw !== null) {
    const savedAmb = Number(savedAmbRaw);
    if (Number.isFinite(savedAmb) && savedAmb >= 0 && savedAmb <= 100) {
      sliderAmbVol.value = String(savedAmb);
      labelAmbVol.textContent = `${savedAmb}%`;
      audio.setUserVolume(savedAmb / 100);
    }
  }
} catch {
  // ignore storage errors
}

function renderMySavedList(myMsgs) {
  if (!gbList) return;
  gbList.textContent = '';
  if (!myMsgs.length) {
    const empty = document.createElement('div');
    empty.className = 'gb-empty';
    empty.textContent = '你还没有写过留言哦～ 写一句保存下来，只有你自己能看到这份记录';
    gbList.appendChild(empty);
    return;
  }
  for (const m of myMsgs) {
    const card = document.createElement('div');
    card.className = 'gb-item';

    const textEl = document.createElement('div');
    textEl.className = 'gb-item-text';
    textEl.textContent = m.replyToAuthor ? `↩ 回复 ${m.replyToAuthor}：${m.text}` : m.text;

    const metaEl = document.createElement('div');
    metaEl.className = 'gb-item-meta';

    const authorEl = document.createElement('span');
    authorEl.textContent = `${m.author} · ${m.source === 'reply' ? '我的回信' : '我的留言'}`;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'gb-item-del';
    delBtn.textContent = '删除';
    delBtn.addEventListener('click', () => {
      guestbook.deleteMyMessage(m.id);
    });

    metaEl.appendChild(authorEl);
    metaEl.appendChild(delBtn);
    card.appendChild(textEl);
    card.appendChild(metaEl);
    gbList.appendChild(card);
  }
}

let activeReplyTarget = null;
function openReplyModal(msg) {
  if (!msg || !replyModal) return;
  activeReplyTarget = msg;
  replyTargetMeta.textContent = `给 ${msg.author} 捎一封海鸥回信`;
  replyQuoteText.textContent = `“${msg.text}”`;
  replyQuoteAuthor.textContent = `— ${msg.author}`;
  if (gbAuthor.value && !replyAuthor.value) {
    replyAuthor.value = gbAuthor.value;
  }
  replyModal.classList.remove('hidden');
  document.body.classList.remove('hud-idle');
  if (hudIdleTimer) clearTimeout(hudIdleTimer);
  setTimeout(() => replyText.focus(), 50);
}

function closeReplyModal() {
  if (!replyModal) return;
  replyModal.classList.add('hidden');
  activeReplyTarget = null;
  scheduleHudHide(HUD_IDLE_MS);
}

const guestbook = new GuestbookBubbleManager(bubbleLayer, {
  onStateChange: ({ myMessages, totalCount }) => {
    renderMySavedList(myMessages);
    if (gbSyncStatus) {
      gbSyncStatus.textContent = totalCount > 0 ? `海上正漂流着 ${totalCount} 封神秘来信` : '海面上静悄悄的…';
    }
  },
  onReplyRequest: (msg) => openReplyModal(msg),
});

const birdFlock = new BirdFlockSystem(scene, oceanEnv.getFencePerchPositions(), (evt) => {
  if (evt.type === 'hover_start' && evt.bird) {
    guestbook.maybeShowBubbleOnBird(evt.bird, { probability: 0.48, durationSec: 5.8, forceReplace: false });
    return;
  }
  if (evt.type === 'flock_incoming') {
    audio.playGullCall(0.7);
    showToast(`${evt.count} 只圆滚滚的海鸥结伴飞过来炫薯条啦！`, 3000);
    return;
  }
  if (evt.type === 'perch_incoming') {
    audio.playGullCall(0.65);
    return;
  }
  if (evt.type === 'perched_landed') {
    audio.playGullCall(0.8);
    showToast(`一只胆大的${evt.speciesName}稳稳停在你手上，准备安心干饭啦～`, 3400);
    if (evt.bird) guestbook.maybeShowBubbleOnBird(evt.bird, { probability: 0.65, durationSec: 6.2, forceReplace: true });
    return;
  }
  if (evt.type === 'ate' || evt.type === 'perch_ate') {
    state.eatenCount += 1;
    updateFriesHud(evt.remaining);
    audio.playSnatchPop();
    if (evt.type === 'perch_ate' && evt.bird) {
      guestbook.maybeShowBubbleOnBird(evt.bird, { probability: 0.55, durationSec: 5.8, forceReplace: true });
    }
    if (evt.remaining === 0) {
      showToast(`${evt.speciesName}吃掉了最后一根薯条！点击「补满薯条」继续投喂 🍟`, 3800);
    } else if (evt.type === 'perch_ate') {
      showToast(`手上的${evt.speciesName}又炫了 1 根薯条～ 还剩 ${evt.remaining} 根`, 2200);
    } else if (evt.announce !== false) {
      showToast(`${evt.speciesName}轻轻叼走了 1 根薯条！还剩 ${evt.remaining} 根`, 2400);
    }
  }
});

function updateFriesHud(remaining = handFries.friesRemaining) {
  friesCountLabel.textContent = `${remaining}/${handFries.maxFries}`;
  eatenCountLabel.textContent = String(state.eatenCount);
  btnRefill.classList.toggle('pulse', remaining === 0);
}

function updateFriesButtonUI() {
  btnToggleFries.classList.toggle('active', handFries.extended);
  btnToggleFriesText.textContent = handFries.extended ? '收起薯条' : '伸出薯条';
  btnModeBox.classList.toggle('active', handFries.mode === 'box');
  btnModeSingle.classList.toggle('active', handFries.mode === 'single');
}

// Camera First-Person Look Controls (smooth mouse hover parallax + click-drag orbit)
const look = {
  yaw: 0.04,
  pitch: -0.02,
  targetYaw: 0.04,
  targetPitch: -0.02,
  dragging: false,
  downX: 0,
  downY: 0,
  lastX: 0,
  lastY: 0,
  hoverYaw: 0,
  hoverPitch: 0,
};
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

renderer.domElement.addEventListener('pointerdown', (e) => {
  look.dragging = true;
  look.downX = e.clientX;
  look.downY = e.clientY;
  look.lastX = e.clientX;
  look.lastY = e.clientY;
});

window.addEventListener('pointermove', (e) => {
  if (look.dragging) {
    const dx = e.clientX - look.lastX;
    const dy = e.clientY - look.lastY;
    look.lastX = e.clientX;
    look.lastY = e.clientY;
    look.targetYaw = THREE.MathUtils.clamp(look.targetYaw - dx * 0.0028, -0.78, 0.78);
    look.targetPitch = THREE.MathUtils.clamp(look.targetPitch - dy * 0.0022, -0.26, 0.42);
  } else {
    // Subtle alive head parallax following cursor
    const nx = (e.clientX / window.innerWidth - 0.5) * 2;
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    look.hoverYaw = -nx * 0.085;
    look.hoverPitch = -ny * 0.055;
  }
});

window.addEventListener('pointerup', (e) => {
  const wasClick = look.dragging && Math.hypot(e.clientX - look.downX, e.clientY - look.downY) < 7;
  look.dragging = false;

  if (wasClick && e.target === renderer.domElement) {
    const entries = guestbook.getActiveBubbleEntries();
    if (entries.length > 0) {
      pointerNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      for (const rec of entries) {
        if (!rec.bird?.rig?.root) continue;
        const hits = raycaster.intersectObject(rec.bird.rig.root, true);
        if (hits.length > 0) {
          openReplyModal(rec.msg);
          break;
        }
      }
    }
  }
});

// HUD Interactions
btnToggleFries.addEventListener('click', () => {
  handFries.setExtended(!handFries.extended);
  updateFriesButtonUI();
  if (handFries.extended) {
    showToast('举起麦当劳薯条！海鸥们正在靠近…');
  }
});

btnModeBox.addEventListener('click', () => {
  handFries.setMode('box');
  updateFriesButtonUI();
});

btnModeSingle.addEventListener('click', () => {
  handFries.setMode('single');
  updateFriesButtonUI();
});

function handleSelfEat() {
  const res = handFries.eatOneMyself();
  if (!res) {
    showToast('薯条空啦！先点「补满薯条」再来一盒 🍟');
    return;
  }
  updateFriesButtonUI();
  updateFriesHud(res.remaining);
  audio.playSelfCrunch();
  if (res.remaining === 0) {
    showToast('咔嚓！最后一根薯条被你自己吃掉啦 😋 点「补满薯条」继续', 3200);
  } else {
    showToast(`咔嚓！自己偷吃了一根热乎薯条 😋 还剩 ${res.remaining} 根`, 2000);
  }
}

btnEatSelf.addEventListener('click', handleSelfEat);

btnRefill.addEventListener('click', () => {
  handFries.refill();
  if (!handFries.extended) {
    handFries.setExtended(true);
    updateFriesButtonUI();
  }
  updateFriesHud();
  showToast('已重新装满一盒热乎乎的麦当劳薯条 🍟');
});

btnAudio.addEventListener('click', () => {
  const currentlyOn = audio.enabled || (bgm.playing && bgm.mode !== 'off');
  const nextOn = !currentlyOn;
  audio.setEnabled(nextOn);
  bgm.setPlaying(nextOn);
  updateAudioMasterIcon();
  if (nextOn) {
    const info = bgm.getActiveDisplayInfo();
    showToast(bgm.mode === 'off' ? '已开启缓缓的海浪声与远方海鸥鸣叫' : `已开启海浪声与「${info.title}」 🎵`);
  }
});

// Floating Music Box interactions
function closeMusicPopover() {
  if (!musicPopover) return;
  musicPopover.classList.add('hidden');
  scheduleHudHide(HUD_IDLE_MS);
}

btnMusic.addEventListener('click', (e) => {
  e.stopPropagation();
  const isNowHidden = musicPopover.classList.toggle('hidden');
  if (!isNowHidden) {
    document.body.classList.remove('hud-idle');
    if (hudIdleTimer) clearTimeout(hudIdleTimer);
  } else {
    scheduleHudHide(HUD_IDLE_MS);
  }
});

document.addEventListener('pointerdown', (e) => {
  if (!musicPopover.classList.contains('hidden')) {
    if (!musicPopover.contains(e.target) && !btnMusic.contains(e.target)) {
      closeMusicPopover();
    }
  }
});

btnMusicPlay.addEventListener('click', () => {
  if (bgm.mode === 'off') {
    bgm.setMode('auto');
    if (!audio.enabled) audio.setEnabled(true);
    return;
  }
  const nextPlay = !bgm.playing;
  bgm.setPlaying(nextPlay);
  if (nextPlay && !audio.enabled) {
    audio.setEnabled(true);
  }
});

document.querySelectorAll('[data-bgm]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const m = btn.dataset.bgm;
    bgm.setMode(m);
    if (!audio.enabled) audio.setEnabled(true);
    const info = bgm.getActiveDisplayInfo();
    showToast(
      m === 'auto'
        ? `已切换为随天色自动配乐：${info.title} 🎵`
        : m === 'off'
          ? '已切为纯海浪与海鸥环境音 🌊'
          : `正在播放「${info.title}」 🎵`
    );
  });
});

btnMusicUpload.addEventListener('click', () => {
  musicFileInput.click();
});

musicFileInput.addEventListener('change', () => {
  const file = musicFileInput.files?.[0];
  if (!file) return;
  bgm.loadLocalFile(file);
  if (!audio.enabled) audio.setEnabled(true);
  showToast(`已载入本地音乐「${bgm.customName}」，正在码头循环播放 🎧`, 3400);
  musicFileInput.value = '';
});

sliderBgmVol.addEventListener('input', () => {
  const pct = Number(sliderBgmVol.value);
  labelBgmVol.textContent = `${pct}%`;
  bgm.setVolume(pct / 100);
  try {
    localStorage.setItem('pier_bgm_vol', String(pct));
  } catch {}
});

sliderAmbVol.addEventListener('input', () => {
  const pct = Number(sliderAmbVol.value);
  labelAmbVol.textContent = `${pct}%`;
  audio.setUserVolume(pct / 100);
  if (pct > 0 && !audio.enabled) audio.setEnabled(true);
  try {
    localStorage.setItem('pier_amb_vol', String(pct));
  } catch {}
});

const savedDraft = guestbook.loadDraft();
if (savedDraft.author) gbAuthor.value = savedDraft.author;
if (savedDraft.text) {
  gbText.value = savedDraft.text;
  gbCharCount.textContent = `${gbText.value.length}/60`;
}

function openGuestbookModal() {
  guestbookModal.classList.remove('hidden');
  renderMySavedList(guestbook.getMyMessages());
  document.body.classList.remove('hud-idle');
  if (hudIdleTimer) clearTimeout(hudIdleTimer);
}

function closeGuestbookModal() {
  guestbookModal.classList.add('hidden');
  scheduleHudHide(HUD_IDLE_MS);
}

btnGuestbook.addEventListener('click', openGuestbookModal);
btnGbClose.addEventListener('click', closeGuestbookModal);
guestbookModal.addEventListener('click', (e) => {
  if (e.target === guestbookModal) closeGuestbookModal();
});

gbAuthor.addEventListener('input', () => guestbook.saveDraft(gbAuthor.value, gbText.value));
gbText.addEventListener('input', () => {
  gbCharCount.textContent = `${gbText.value.length}/60`;
  guestbook.saveDraft(gbAuthor.value, gbText.value);
});

gbForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const added = guestbook.addMyMessage(gbText.value, gbAuthor.value);
  if (!added) {
    showToast('先写一句想让海鸥带走的话吧～');
    gbText.focus();
    return;
  }
  gbText.value = '';
  gbCharCount.textContent = '0/60';
  guestbook.saveDraft(gbAuthor.value, '');
  closeGuestbookModal();
  if (!handFries.extended) {
    handFries.setExtended(true);
    updateFriesButtonUI();
  }
  if (handFries.friesRemaining <= 0) {
    handFries.refill();
    updateFriesHud();
  }
  showToast('已保存并交给海鸥！下一只飞来的海鸥会帮你带走这封信 🕊️💌', 3400);
});

btnGbGithub.addEventListener('click', async () => {
  const rawMsg = gbText.value.trim();
  const rawNick = gbAuthor.value.trim();
  if (rawMsg) {
    const formatted = rawNick ? `${rawNick}：${rawMsg}` : rawMsg;
    guestbook.addMyMessage(rawMsg, rawNick);
    gbText.value = '';
    gbCharCount.textContent = '0/60';
    guestbook.saveDraft(gbAuthor.value, '');
    try {
      await navigator.clipboard.writeText(formatted);
      showToast('已保存并复制！在打开的页面粘贴发布，全网访客就能随机偶遇它 🌐', 4200);
    } catch {
      showToast('正在打开全网海鸥信箱，粘贴发布后世界各地访客都能偶遇它 🌐', 3800);
    }
  } else {
    showToast('正在打开全网海鸥信箱 🌐', 2600);
  }
  window.open(`${GITHUB_ISSUE_URL}#new_comment_field`, '_blank', 'noopener,noreferrer');
});

btnReplyClose.addEventListener('click', closeReplyModal);
replyModal.addEventListener('click', (e) => {
  if (e.target === replyModal) closeReplyModal();
});
replyText.addEventListener('input', () => {
  replyCharCount.textContent = `${replyText.value.length}/60`;
});

replyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!activeReplyTarget) return;
  const added = guestbook.addMyMessage(replyText.value, replyAuthor.value, activeReplyTarget);
  if (!added) {
    showToast('先写一句回信给 TA 吧～');
    replyText.focus();
    return;
  }
  const targetName = activeReplyTarget.author;
  replyText.value = '';
  replyCharCount.textContent = '0/60';
  closeReplyModal();
  showToast(`已保存！小海鸥衔着给 ${targetName} 的回信飞向大海啦 🕊️💌`, 3600);
});

btnReplyGithub.addEventListener('click', async () => {
  if (!activeReplyTarget) return;
  const txt = replyText.value.trim();
  const nick = replyAuthor.value.trim();
  const mention = activeReplyTarget.githubLogin ? `@${activeReplyTarget.githubLogin}` : activeReplyTarget.author;
  const shortRef = activeReplyTarget.text.slice(0, 18) + (activeReplyTarget.text.length > 18 ? '…' : '');
  const formatted = txt
    ? `${nick ? `${nick}：` : ''}${mention} 回复「${shortRef}」— ${txt}`
    : `${mention} `;
  if (txt) {
    guestbook.addMyMessage(txt, nick, activeReplyTarget);
    replyText.value = '';
    replyCharCount.textContent = '0/60';
  }
  try {
    await navigator.clipboard.writeText(formatted);
    showToast(`已复制给 ${mention} 的回信！粘贴发送后对方将收到提醒 🌐`, 4200);
  } catch {
    showToast('正在打开回信页面，粘贴发送即可通知对方 🌐', 3800);
  }
  closeReplyModal();
  window.open(`${GITHUB_ISSUE_URL}#new_comment_field`, '_blank', 'noopener,noreferrer');
});

async function refreshGuestbook(force = false) {
  await guestbook.syncRemoteMessages(force);
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (musicPopover && !musicPopover.classList.contains('hidden')) {
      closeMusicPopover();
      return;
    }
    if (!replyModal.classList.contains('hidden')) {
      closeReplyModal();
      return;
    }
    if (!guestbookModal.classList.contains('hidden')) {
      closeGuestbookModal();
      return;
    }
  }
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.code === 'Space') {
    e.preventDefault();
    handFries.setExtended(!handFries.extended);
    updateFriesButtonUI();
  } else if (e.key === 'r' || e.key === 'R') {
    handFries.refill();
    updateFriesHud();
  } else if (e.key === 'e' || e.key === 'E') {
    handleSelfEat();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Fetch real Beijing weather on startup and auto-refresh every 3 minutes
async function syncBeijingWeather() {
  try {
    const w = await fetchBeijingLiveWeather();
    state.liveWeather = { ...w, loaded: true };
    if (hudSunMeta) {
      hudSunMeta.textContent = `日出 ${formatMinutes(w.sunriseMin)} · 日落 ${formatMinutes(w.sunsetMin)}`;
    }
  } catch (err) {
    console.warn('Weather sync fallback:', err);
    if (hudSunMeta) {
      hudSunMeta.textContent = '实时时间同步中';
    }
  }
}

syncBeijingWeather();
setInterval(syncBeijingWeather, 180_000);
refreshGuestbook(false);
setInterval(() => refreshGuestbook(true), 180_000);
updateFriesHud();
updateFriesButtonUI();

// Main Render Loop
const startTimeMs = performance.now();
let lastFrameMs = startTimeMs;
let lastHudUpdate = -1;

function animate() {
  requestAnimationFrame(animate);
  const nowMs = performance.now();
  const dt = Math.min((nowMs - lastFrameMs) / 1000, 0.05);
  lastFrameMs = nowMs;
  const elapsed = (nowMs - startTimeMs) / 1000;

  // Pure real-world Beijing time & live weather sync
  const bj = getBeijingTimeParts();
  const activeMinutes = bj.totalMinutes;
  const activeWeatherId = state.liveWeather.weatherId;

  const atmo = computeAtmosphereState(
    activeMinutes,
    activeWeatherId,
    state.liveWeather.sunriseMin,
    state.liveWeather.sunsetMin,
    state.liveWeather.windSpeed || 12
  );

  // Smoothly interpolate dynamic weather metrics so live weather shifts feel seamless
  const lerpRate = Math.min(1, dt * 1.2);
  state.smoothCloudCover += (atmo.cloudCover - state.smoothCloudCover) * lerpRate;
  state.smoothCloudDarkness += (atmo.cloudDarkness - state.smoothCloudDarkness) * lerpRate;
  state.smoothFogDensity += (atmo.fogDensity - state.smoothFogDensity) * lerpRate;
  state.smoothRain += (atmo.rainIntensity - state.smoothRain) * lerpRate;
  state.smoothSnow += (atmo.snowIntensity - state.smoothSnow) * lerpRate;
  state.smoothWaveAmp += (atmo.waveAmp - state.smoothWaveAmp) * lerpRate;
  state.smoothWind += (atmo.windStrength - state.smoothWind) * lerpRate;

  atmo.cloudCover = state.smoothCloudCover;
  atmo.cloudDarkness = state.smoothCloudDarkness;
  atmo.fogDensity = state.smoothFogDensity;
  atmo.rainIntensity = state.smoothRain;
  atmo.snowIntensity = state.smoothSnow;
  atmo.waveAmp = state.smoothWaveAmp;
  atmo.windStrength = state.smoothWind;

  // Update HUD text at ~4 Hz to avoid layout thrash
  if (elapsed - lastHudUpdate > 0.25) {
    lastHudUpdate = elapsed;
    const prof = WEATHER_PROFILES[activeWeatherId] || WEATHER_PROFILES.partly_cloudy;
    hudTime.textContent = `北京 ${bj.clockText}`;
    hudWeatherIcon.textContent = prof.icon;
    hudWeatherText.textContent = prof.label;
    hudTemp.textContent =
      state.liveWeather.temperature != null
        ? `${Math.round(state.liveWeather.temperature)}°C`
        : '';
  }

  // Smooth first-person camera look + subtle breathing sway
  const prevYaw = look.yaw;
  const prevPitch = look.pitch;
  const desiredYaw = look.targetYaw + look.hoverYaw;
  const desiredPitch = look.targetPitch + look.hoverPitch + Math.sin(elapsed * 0.7) * 0.004;
  look.yaw += (desiredYaw - look.yaw) * Math.min(1, dt * 6.5);
  look.pitch += (desiredPitch - look.pitch) * Math.min(1, dt * 6.5);

  camera.rotation.order = 'YXZ';
  camera.rotation.y = look.yaw;
  camera.rotation.x = look.pitch;

  const lookDeltaX = (look.yaw - prevYaw) / Math.max(dt, 0.016);
  const lookDeltaY = (look.pitch - prevPitch) / Math.max(dt, 0.016);

  // Update Lighting & Fog
  scene.fog.color.copy(atmo.fogColor);
  scene.fog.density = atmo.fogDensity;

  sunLight.position.copy(atmo.sunDir).multiplyScalar(120);
  sunLight.color.copy(atmo.sunColor);
  sunLight.intensity = atmo.sunLightIntensity + skySystem.lightningFlash * 2.2;

  moonLight.position.copy(atmo.moonDir).multiplyScalar(100);
  moonLight.intensity = atmo.moonLightIntensity;

  hemiLight.color.copy(atmo.skyHorizon);
  hemiLight.groundColor.copy(atmo.waterDeep);
  hemiLight.intensity = atmo.hemiIntensity;

  handFillLight.intensity = THREE.MathUtils.lerp(0.65, 0.2, atmo.dayFactor);

  // Update all 3D Subsystems
  skySystem.update(dt, elapsed, atmo);
  oceanEnv.update(elapsed, atmo, skySystem.lightningFlash);
  handFries.update(dt, elapsed, lookDeltaX, lookDeltaY);
  birdFlock.update(dt, elapsed, atmo, handFries, camera);
  audio.update(dt, atmo);
  bgm.syncTimeOfDay(activeMinutes, state.liveWeather.sunriseMin, state.liveWeather.sunsetMin);
  bgm.update(dt);

  renderer.render(scene, camera);
  guestbook.update(dt, camera);
}

animate();
