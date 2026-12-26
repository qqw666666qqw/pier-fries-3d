import * as THREE from 'three';

export const GITHUB_OWNER = 'qqw666666qqw';
export const GITHUB_REPO = 'pier-fries-3d';
export const GITHUB_ISSUE_NUMBER = 1;
export const GITHUB_ISSUE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/issues/${GITHUB_ISSUE_NUMBER}`;
export const GITHUB_COMMENTS_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/issues/${GITHUB_ISSUE_NUMBER}/comments?per_page=100`;

const LOCAL_MSGS_KEY = 'pier_fries_local_messages_v1';
const REMOTE_CACHE_KEY = 'pier_fries_remote_cache_v1';
const REMOTE_CACHE_TTL_MS = 90_000;

const FALLBACK_MESSAGES = [
  { id: 'fb1', text: '去码头整点薯条吧，愿今天的海风吹走所有烦恼 🍟🌊', author: '码头守护鸥', source: 'default' },
  { id: 'fb2', text: '给陌生人分一根热乎乎的薯条，今天也要开心呀！', author: '海边旅人', source: 'default' },
  { id: 'fb3', text: '摩天轮慢慢转，海鸥在等你举起薯条呢 🕊️✨', author: '栈桥来信', source: 'default' },
  { id: 'fb4', text: '听见海浪哗哗退去的声音了吗？慢下来歇一会儿吧', author: '匿名游客', source: 'default' },
];

function cleanText(raw, maxLen = 68) {
  if (!raw || typeof raw !== 'string') return '';
  const stripped = raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // strip markdown images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // keep markdown link text
    .replace(/[`*_>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return '';
  return stripped.length > maxLen ? `${stripped.slice(0, maxLen - 1)}…` : stripped;
}

function parseCommentToMessage(comment) {
  const rawBody = cleanText(comment?.body || '', 68);
  if (!rawBody) return null;

  let author = comment?.user?.login ? `@${comment.user.login}` : '海边旅人';
  let text = rawBody;

  // Optional "昵称：留言内容" convenience syntax
  const customNick = rawBody.match(/^([^：:\s]{1,12})[：:]\s*(.{2,})$/);
  if (customNick) {
    author = customNick[1];
    text = customNick[2];
  }

  return {
    id: `gh_${comment.id}`,
    text,
    author,
    source: 'github',
    createdAt: comment.created_at || '',
  };
}

export class GuestbookBubbleManager {
  constructor(layerEl, onCountChange = null) {
    this.layerEl = layerEl;
    this.onCountChange = onCountChange;

    this.remoteMessages = [];
    this.localMessages = this._loadLocalMessages();
    this.priorityQueue = [];
    this.shuffleBag = [];
    this.lastPickedId = null;

    // Active 3D-tracked floating speech bubbles: Map<bird, bubbleRecord>
    this.activeBubbles = new Map();
    this.maxConcurrentBubbles = 2;
    this._tmpVec = new THREE.Vector3();
  }

  _loadLocalMessages() {
    try {
      const raw = localStorage.getItem(LOCAL_MSGS_KEY);
      const arr = JSON.parse(raw || '[]');
      return Array.isArray(arr) ? arr.slice(0, 40) : [];
    } catch {
      return [];
    }
  }

  _saveLocalMessages() {
    try {
      localStorage.setItem(LOCAL_MSGS_KEY, JSON.stringify(this.localMessages.slice(0, 40)));
    } catch {
      // ignore storage quota error
    }
  }

  getAllMessages() {
    const combined = [...this.localMessages, ...this.remoteMessages];
    if (combined.length > 0) return combined;
    return FALLBACK_MESSAGES;
  }

  getDisplayCount() {
    return this.localMessages.length + this.remoteMessages.length;
  }

  _notifyCount() {
    if (this.onCountChange) {
      this.onCountChange(this.getDisplayCount(), this.getAllMessages());
    }
  }

  async syncRemoteMessages(force = false) {
    if (!force) {
      try {
        const cachedRaw = localStorage.getItem(REMOTE_CACHE_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached?.ts && Date.now() - cached.ts < REMOTE_CACHE_TTL_MS && Array.isArray(cached.items)) {
            this.remoteMessages = cached.items;
            this._notifyCount();
            return { ok: true, cached: true, count: this.remoteMessages.length };
          }
        }
      } catch {
        // ignore cache parse errors
      }
    }

    try {
      const res = await fetch(GITHUB_COMMENTS_API, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
      const list = await res.json();
      const parsed = [];
      for (const item of list) {
        const msg = parseCommentToMessage(item);
        if (msg) parsed.push(msg);
      }
      // Newest first for the wall display
      parsed.reverse();
      this.remoteMessages = parsed;
      try {
        localStorage.setItem(REMOTE_CACHE_KEY, JSON.stringify({ ts: Date.now(), items: parsed }));
      } catch {
        // ignore
      }
      this.shuffleBag = [];
      this._notifyCount();
      return { ok: true, cached: false, count: parsed.length };
    } catch (err) {
      console.warn('Guestbook GitHub sync fallback:', err);
      this._notifyCount();
      return { ok: false, error: String(err?.message || err) };
    }
  }

  addLocalMessage(textRaw, authorRaw = '') {
    const text = cleanText(textRaw, 64);
    if (!text) return null;
    const author = cleanText(authorRaw, 14) || '码头旅人';
    const entry = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text,
      author,
      source: 'local',
      createdAt: new Date().toISOString(),
    };
    this.localMessages.unshift(entry);
    this._saveLocalMessages();
    // Queue immediately so the very next gull visiting your fries delivers it!
    this.priorityQueue.push(entry);
    this._notifyCount();
    return entry;
  }

  pickNextMessage() {
    if (this.priorityQueue.length > 0) {
      const next = this.priorityQueue.shift();
      this.lastPickedId = next.id;
      return next;
    }

    const pool = this.getAllMessages();
    if (!pool.length) return null;

    if (this.shuffleBag.length === 0) {
      this.shuffleBag = [...pool];
      for (let i = this.shuffleBag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.shuffleBag[i], this.shuffleBag[j]] = [this.shuffleBag[j], this.shuffleBag[i]];
      }
      // Avoid repeating the exact same message across bag boundary
      if (this.shuffleBag.length > 1 && this.shuffleBag[0].id === this.lastPickedId) {
        const swap = this.shuffleBag.shift();
        this.shuffleBag.push(swap);
      }
    }

    const picked = this.shuffleBag.shift();
    this.lastPickedId = picked.id;
    return picked;
  }

  /**
   * Attach or refresh a smooth 3D-tracked speech bubble floating above a seagull eating fries!
   */
  showBubbleOnBird(bird, durationSec = 4.6, forceReplace = false) {
    if (!bird || !this.layerEl) return;

    const existing = this.activeBubbles.get(bird);
    if (existing && !forceReplace) return;

    if (!existing && this.activeBubbles.size >= this.maxConcurrentBubbles) {
      return; // Keep screen clean & easy to read when a big flock arrives
    }

    const msg = this.pickNextMessage();
    if (!msg) return;

    if (existing) {
      this._populateBubbleElement(existing.el, msg);
      existing.life = durationSec;
      existing.maxLife = durationSec;
      existing.el.classList.remove('fading');
      existing.el.classList.remove('pop');
      void existing.el.offsetWidth;
      existing.el.classList.add('pop');
      return;
    }

    const el = document.createElement('div');
    el.className = 'gull-bubble pop';
    this._populateBubbleElement(el, msg);
    this.layerEl.appendChild(el);

    this.activeBubbles.set(bird, {
      bird,
      el,
      life: durationSec,
      maxLife: durationSec,
      screenX: window.innerWidth * 0.5,
      screenY: window.innerHeight * 0.35,
      initialized: false,
    });
  }

  _populateBubbleElement(el, msg) {
    el.textContent = '';
    const textDiv = document.createElement('div');
    textDiv.className = 'gull-bubble-text';
    textDiv.textContent = `“${msg.text}”`;

    const metaDiv = document.createElement('div');
    metaDiv.className = 'gull-bubble-meta';

    const authorSpan = document.createElement('span');
    authorSpan.textContent = `— ${msg.author}`;

    const tagSpan = document.createElement('span');
    tagSpan.className = `gull-bubble-tag ${msg.source}`;
    tagSpan.textContent = msg.source === 'github' ? '全网留言' : msg.source === 'local' ? '我的留言' : '海边寄语';

    metaDiv.appendChild(authorSpan);
    metaDiv.appendChild(tagSpan);
    el.appendChild(textDiv);
    el.appendChild(metaDiv);
  }

  update(dt, camera) {
    if (this.activeBubbles.size === 0) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const padX = Math.min(138, w * 0.24);
    const padTop = 82;
    const padBottom = 148;

    for (const [bird, rec] of this.activeBubbles.entries()) {
      rec.life -= dt;
      if (rec.life <= 0.45) {
        rec.el.classList.add('fading');
      }
      if (rec.life <= 0) {
        rec.el.remove();
        this.activeBubbles.delete(bird);
        continue;
      }

      // Project gull's 3D head position smoothly into screen coordinates
      const anchor = bird.rig?.headGroup || bird.rig?.root;
      if (!anchor) continue;
      anchor.getWorldPosition(this._tmpVec);
      this._tmpVec.y += 0.22;
      this._tmpVec.project(camera);

      // If gull flew behind camera, softly hold last clamped top position until fade-out
      let targetX = (this._tmpVec.x * 0.5 + 0.5) * w;
      let targetY = (-this._tmpVec.y * 0.5 + 0.5) * h - 18;
      if (this._tmpVec.z > 1.0) {
        targetY = padTop;
      }

      targetX = THREE.MathUtils.clamp(targetX, padX, w - padX);
      targetY = THREE.MathUtils.clamp(targetY, padTop, h - padBottom);

      if (!rec.initialized) {
        rec.screenX = targetX;
        rec.screenY = targetY;
        rec.initialized = true;
      } else {
        const smooth = Math.min(1, dt * 10);
        rec.screenX += (targetX - rec.screenX) * smooth;
        rec.screenY += (targetY - rec.screenY) * smooth;
      }

      rec.el.style.transform = `translate3d(${rec.screenX.toFixed(1)}px, ${rec.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}
