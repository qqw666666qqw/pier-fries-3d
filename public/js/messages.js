import * as THREE from 'three';

export const GITHUB_OWNER = 'qqw666666qqw';
export const GITHUB_REPO = 'pier-fries-3d';
export const GITHUB_ISSUE_NUMBER = 1;
export const GITHUB_ISSUE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/issues/${GITHUB_ISSUE_NUMBER}`;
export const GITHUB_COMMENTS_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/issues/${GITHUB_ISSUE_NUMBER}/comments?per_page=100`;

const LOCAL_MSGS_KEY = 'pier_fries_my_messages_v2';
const DRAFT_KEY = 'pier_fries_draft_v2';
const REMOTE_CACHE_KEY = 'pier_fries_remote_cache_v1';
const REMOTE_CACHE_TTL_MS = 90_000;

const FALLBACK_MESSAGES = [
  { id: 'fb1', text: '去码头整点薯条吧，愿今天的海风吹走所有烦恼 🍟🌊', author: '码头守护鸥', githubLogin: '', source: 'default' },
  { id: 'fb2', text: '给陌生人分一根热乎乎的薯条，今天也要开心呀！', author: '海边旅人', githubLogin: '', source: 'default' },
  { id: 'fb3', text: '听见海浪慢慢退去的声音了吗？今晚的极光很温柔', author: '栈桥来信', githubLogin: '', source: 'default' },
];

function cleanText(raw, maxLen = 68) {
  if (!raw || typeof raw !== 'string') return '';
  const stripped = raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return '';
  return stripped.length > maxLen ? `${stripped.slice(0, maxLen - 1)}…` : stripped;
}

function parseCommentToMessage(comment) {
  const rawBody = cleanText(comment?.body || '', 68);
  if (!rawBody) return null;

  const githubLogin = comment?.user?.login || '';
  let author = githubLogin ? `@${githubLogin}` : '海边旅人';
  let text = rawBody;

  const customNick = rawBody.match(/^([^：:@\s]{1,12})[：:]\s*(.{2,})$/);
  if (customNick) {
    author = customNick[1];
    text = customNick[2];
  }

  return {
    id: `gh_${comment.id}`,
    text,
    author,
    githubLogin,
    source: 'github',
    createdAt: comment.created_at || '',
  };
}

export class GuestbookBubbleManager {
  constructor(layerEl, { onStateChange = null, onReplyRequest = null } = {}) {
    this.layerEl = layerEl;
    this.onStateChange = onStateChange;
    this.onReplyRequest = onReplyRequest;

    this.remoteMessages = [];
    this.myMessages = this._loadMyMessages();
    this.priorityQueue = [];
    this.shuffleBag = [];
    this.lastPickedId = null;

    this.activeBubbles = new Map();
    this.maxConcurrentBubbles = 2;
    this._tmpVec = new THREE.Vector3();
  }

  _loadMyMessages() {
    try {
      const raw = localStorage.getItem(LOCAL_MSGS_KEY);
      const arr = JSON.parse(raw || '[]');
      return Array.isArray(arr) ? arr.slice(0, 50) : [];
    } catch {
      return [];
    }
  }

  _saveMyMessages() {
    try {
      localStorage.setItem(LOCAL_MSGS_KEY, JSON.stringify(this.myMessages.slice(0, 50)));
    } catch {
      // ignore storage errors
    }
  }

  saveDraft(author, text) {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ author: author || '', text: text || '' }));
    } catch {
      // ignore
    }
  }

  loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      const parsed = JSON.parse(raw || '{}');
      return { author: parsed.author || '', text: parsed.text || '' };
    } catch {
      return { author: '', text: '' };
    }
  }

  getMyMessages() {
    return this.myMessages;
  }

  _getMysteryPool() {
    const combined = [...this.remoteMessages, ...this.myMessages];
    return combined.length > 0 ? combined : FALLBACK_MESSAGES;
  }

  getMysteryPoolCount() {
    return this.remoteMessages.length + this.myMessages.length;
  }

  _notify() {
    if (this.onStateChange) {
      this.onStateChange({
        myMessages: this.myMessages,
        remoteCount: this.remoteMessages.length,
        totalCount: this.getMysteryPoolCount(),
      });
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
            this._notify();
            return { ok: true, cached: true, count: this.remoteMessages.length };
          }
        }
      } catch {
        // ignore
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
      parsed.reverse();
      this.remoteMessages = parsed;
      try {
        localStorage.setItem(REMOTE_CACHE_KEY, JSON.stringify({ ts: Date.now(), items: parsed }));
      } catch {
        // ignore
      }
      this.shuffleBag = [];
      this._notify();
      return { ok: true, cached: false, count: parsed.length };
    } catch (err) {
      console.warn('Mystery guestbook sync fallback:', err);
      this._notify();
      return { ok: false, error: String(err?.message || err) };
    }
  }

  addMyMessage(textRaw, authorRaw = '', replyToMsg = null) {
    const text = cleanText(textRaw, 64);
    if (!text) return null;
    const author = cleanText(authorRaw, 14) || '我';
    const entry = {
      id: `my_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text,
      author,
      githubLogin: '',
      source: replyToMsg ? 'reply' : 'local',
      replyToAuthor: replyToMsg ? replyToMsg.author : '',
      replyToText: replyToMsg ? replyToMsg.text : '',
      createdAt: new Date().toISOString(),
    };
    this.myMessages.unshift(entry);
    this._saveMyMessages();
    this.priorityQueue.push(entry);
    this._notify();
    return entry;
  }

  deleteMyMessage(id) {
    this.myMessages = this.myMessages.filter((m) => m.id !== id);
    this.priorityQueue = this.priorityQueue.filter((m) => m.id !== id);
    this.shuffleBag = this.shuffleBag.filter((m) => m.id !== id);
    this._saveMyMessages();
    this._notify();
  }

  pickNextMessage() {
    if (this.priorityQueue.length > 0) {
      const next = this.priorityQueue.shift();
      this.lastPickedId = next.id;
      return next;
    }

    const pool = this._getMysteryPool();
    if (!pool.length) return null;

    if (this.shuffleBag.length === 0) {
      this.shuffleBag = [...pool];
      for (let i = this.shuffleBag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.shuffleBag[i], this.shuffleBag[j]] = [this.shuffleBag[j], this.shuffleBag[i]];
      }
      if (this.shuffleBag.length > 1 && this.shuffleBag[0].id === this.lastPickedId) {
        const swap = this.shuffleBag.shift();
        this.shuffleBag.push(swap);
      }
    }

    const picked = this.shuffleBag.shift();
    this.lastPickedId = picked.id;
    return picked;
  }

  maybeShowBubbleOnBird(bird, { probability = 0.48, durationSec = 5.6, forceReplace = false } = {}) {
    if (!bird || !this.layerEl) return false;

    const existing = this.activeBubbles.get(bird);
    if (existing && !forceReplace) return false;
    if (!existing && this.activeBubbles.size >= this.maxConcurrentBubbles) return false;

    if (this.priorityQueue.length === 0 && Math.random() > probability) {
      return false;
    }

    const msg = this.pickNextMessage();
    if (!msg) return false;

    if (existing) {
      existing.msg = msg;
      this._populateBubbleElement(existing.el, msg);
      existing.life = durationSec;
      existing.maxLife = durationSec;
      existing.el.classList.remove('fading');
      existing.el.classList.remove('pop');
      void existing.el.offsetWidth;
      existing.el.classList.add('pop');
      return true;
    }

    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'gull-bubble pop';
    el.title = '点击回复这封海鸥来信';
    this._populateBubbleElement(el, msg);

    const rec = {
      bird,
      msg,
      el,
      life: durationSec,
      maxLife: durationSec,
      screenX: window.innerWidth * 0.5,
      screenY: window.innerHeight * 0.35,
      initialized: false,
    };

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.onReplyRequest && rec.msg) {
        this.onReplyRequest(rec.msg);
      }
    });

    this.layerEl.appendChild(el);
    this.activeBubbles.set(bird, rec);
    return true;
  }

  getActiveBubbleForBird(bird) {
    return this.activeBubbles.get(bird) || null;
  }

  getActiveBubbleEntries() {
    return Array.from(this.activeBubbles.values());
  }

  _populateBubbleElement(el, msg) {
    el.textContent = '';

    if (msg.replyToAuthor) {
      const ctxDiv = document.createElement('div');
      ctxDiv.className = 'gull-bubble-reply-ref';
      ctxDiv.textContent = `↩ 回复 ${msg.replyToAuthor}`;
      el.appendChild(ctxDiv);
    }

    const textDiv = document.createElement('div');
    textDiv.className = 'gull-bubble-text';
    textDiv.textContent = `“${msg.text}”`;

    const metaDiv = document.createElement('div');
    metaDiv.className = 'gull-bubble-meta';

    const authorSpan = document.createElement('span');
    authorSpan.textContent = `— ${msg.author}`;

    const hintSpan = document.createElement('span');
    hintSpan.className = 'gull-bubble-reply-hint';
    hintSpan.textContent = '点海鸥回复 ↩';

    metaDiv.appendChild(authorSpan);
    metaDiv.appendChild(hintSpan);
    el.appendChild(textDiv);
    el.appendChild(metaDiv);
  }

  update(dt, camera) {
    if (this.activeBubbles.size === 0) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const padX = Math.min(144, w * 0.25);
    const padTop = 82;
    const padBottom = 152;

    for (const [bird, rec] of this.activeBubbles.entries()) {
      rec.life -= dt;
      if (rec.life <= 0.5) {
        rec.el.classList.add('fading');
      }
      if (rec.life <= 0) {
        rec.el.remove();
        this.activeBubbles.delete(bird);
        continue;
      }

      const anchor = bird.rig?.headGroup || bird.rig?.root;
      if (!anchor) continue;
      anchor.getWorldPosition(this._tmpVec);
      this._tmpVec.y += 0.22;
      this._tmpVec.project(camera);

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
        const smooth = Math.min(1, dt * 9.5);
        rec.screenX += (targetX - rec.screenX) * smooth;
        rec.screenY += (targetY - rec.screenY) * smooth;
      }

      rec.el.style.transform = `translate3d(${rec.screenX.toFixed(1)}px, ${rec.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}
