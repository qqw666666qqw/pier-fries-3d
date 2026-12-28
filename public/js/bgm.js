/**
 * Time-of-day automatic BGM & Visitor Local Audio Box:
 * - Auto mode matches 4 studio-recorded CC tracks seamlessly to Beijing time of day (morning / afternoon / sunset / aurora night)
 * - Smooth crossfade when switching tracks or crossing into sunset / night
 * - Supports visitor local audio file upload (.mp3/.m4a/.wav/.flac/.ogg) purely inside local browser memory
 */
export const BGM_TRACKS = [
  {
    id: 'morning',
    title: '阳光码头轻快曲',
    subtitle: '清晨与上午 · 06:30–12:30',
    icon: '☀️',
    url: './audio/bgm/03-just-as-soon.m4a',
  },
  {
    id: 'afternoon',
    title: '温柔海边指弹',
    subtitle: '慵懒午后 · 12:30–16:00',
    icon: '🌊',
    url: './audio/bgm/02-acoustic-meditation.m4a',
  },
  {
    id: 'sunset',
    title: '晚风日落吉他',
    subtitle: '黄金晚霞 · 16:00–19:00',
    icon: '🌅',
    url: './audio/bgm/01-autumn-sunset.m4a',
  },
  {
    id: 'night',
    title: '极光夜空冥想曲',
    subtitle: '星夜极光 · 19:00–06:30',
    icon: '🌌',
    url: './audio/bgm/04-aurora-meditation.m4a',
  },
];

const TRACK_MAP = Object.fromEntries(BGM_TRACKS.map((t) => [t.id, t]));

export function getAutoTrackIdForBeijingTime(totalMinutes, sunriseMin = 390, sunsetMin = 1090) {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  const morningStart = Math.max(330, Math.min(450, sunriseMin - 15));
  const sunsetStart = Math.max(930, sunsetMin - 65);
  const nightStart = Math.min(1230, sunsetMin + 75);

  if (m >= morningStart && m < 12 * 60 + 30) return 'morning';
  if (m >= 12 * 60 + 30 && m < sunsetStart) return 'afternoon';
  if (m >= sunsetStart && m < nightStart) return 'sunset';
  return 'night';
}

export class BgmPlayer {
  constructor(onStateChange = null) {
    this.onStateChange = onStateChange;
    this.mode = 'auto'; // 'auto' | 'morning' | 'afternoon' | 'sunset' | 'night' | 'custom' | 'off'
    this.playing = false;
    this.volume = 0.42; // 0..1

    this.currentKey = null; // track id or 'custom'
    this.currentAudio = null;
    this.fadingOut = [];

    this.customUrl = null;
    this.customName = '';
    this.lastAutoTrackId = 'night';
  }

  getActiveDisplayInfo() {
    if (this.mode === 'off') {
      return { icon: '🌊', title: '仅海浪与海鸥', badge: '纯自然声' };
    }
    if (this.mode === 'custom' && this.customUrl) {
      return { icon: '🎧', title: this.customName || '我的本地音乐', badge: '本地上传' };
    }
    const id = this.mode === 'auto' ? this.lastAutoTrackId : this.mode;
    const track = TRACK_MAP[id] || BGM_TRACKS[0];
    return {
      icon: track.icon,
      title: track.title,
      badge: this.mode === 'auto' ? '随天色自动' : '已固定曲目',
    };
  }

  _notify() {
    if (this.onStateChange) {
      this.onStateChange({
        mode: this.mode,
        playing: this.playing,
        volume: this.volume,
        customName: this.customName,
        activeInfo: this.getActiveDisplayInfo(),
      });
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.currentAudio && this.playing) {
      this.currentAudio.volume = this.volume;
    }
    this._notify();
  }

  setPlaying(shouldPlay) {
    this.playing = Boolean(shouldPlay);
    if (!this.playing) {
      if (this.currentAudio) {
        this.currentAudio.pause();
      }
      this._stopAllFading();
      this._notify();
      return;
    }
    if (this.mode === 'off') {
      this._notify();
      return;
    }
    this._ensureTargetPlaying(true);
    this._notify();
  }

  setMode(newMode) {
    this.mode = newMode;
    if (newMode === 'off') {
      this._fadeOutCurrent();
      this.currentKey = null;
      this._notify();
      return;
    }
    this.playing = true;
    this._ensureTargetPlaying(true);
    this._notify();
  }

  loadLocalFile(file) {
    if (!file) return false;
    if (this.customUrl) {
      URL.revokeObjectURL(this.customUrl);
    }
    this.customUrl = URL.createObjectURL(file);
    this.customName = (file.name || '本地音乐').replace(/\.[^.]+$/, '');
    this.mode = 'custom';
    this.playing = true;
    this.currentKey = null; // force fresh switch to new uploaded file
    this._ensureTargetPlaying(true);
    this._notify();
    return true;
  }

  syncTimeOfDay(totalMinutes, sunriseMin, sunsetMin) {
    const nextAuto = getAutoTrackIdForBeijingTime(totalMinutes, sunriseMin, sunsetMin);
    if (nextAuto !== this.lastAutoTrackId) {
      this.lastAutoTrackId = nextAuto;
      if (this.mode === 'auto') {
        if (this.playing) {
          this._ensureTargetPlaying(false);
        }
        this._notify();
      }
    }
  }

  _resolveTarget() {
    if (this.mode === 'off') return null;
    if (this.mode === 'custom' && this.customUrl) {
      return { key: `custom:${this.customUrl}`, url: this.customUrl };
    }
    const id = this.mode === 'auto' ? this.lastAutoTrackId : this.mode;
    const track = TRACK_MAP[id] || BGM_TRACKS[0];
    return { key: track.id, url: track.url };
  }

  _fadeOutCurrent() {
    if (!this.currentAudio) return;
    this.fadingOut.push({ audio: this.currentAudio, fadeRate: 0.45 });
    this.currentAudio = null;
  }

  _stopAllFading() {
    for (const item of this.fadingOut) {
      item.audio.pause();
      item.audio.src = '';
    }
    this.fadingOut = [];
  }

  _ensureTargetPlaying(fast = false) {
    const target = this._resolveTarget();
    if (!target) {
      this._fadeOutCurrent();
      this.currentKey = null;
      return;
    }

    if (this.currentKey === target.key && this.currentAudio) {
      if (this.playing && this.currentAudio.paused) {
        this.currentAudio.play().catch(() => {});
      }
      return;
    }

    // Smooth crossfade out old track, fade in new track!
    this._fadeOutCurrent();
    const audio = new Audio(target.url);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = fast ? Math.min(0.05, this.volume) : 0.001;
    this.currentAudio = audio;
    this.currentKey = target.key;

    if (this.playing) {
      audio.play().catch((err) => {
        console.warn('BGM autoplay deferred until user gesture:', err);
      });
    }
  }

  update(dt) {
    // Smooth fade-in on active track
    if (this.currentAudio && this.playing) {
      const target = this.volume;
      const cur = this.currentAudio.volume;
      if (Math.abs(target - cur) > 0.003) {
        const step = dt * 0.45;
        this.currentAudio.volume = cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step);
      } else {
        this.currentAudio.volume = target;
      }
    }

    // Smooth fade-out on retiring tracks (2.2s crossfade!)
    for (let i = this.fadingOut.length - 1; i >= 0; i--) {
      const item = this.fadingOut[i];
      const nextVol = item.audio.volume - dt * item.fadeRate;
      if (nextVol <= 0.005) {
        item.audio.pause();
        item.audio.src = '';
        this.fadingOut.splice(i, 1);
      } else {
        item.audio.volume = nextVol;
      }
    }
  }
}
