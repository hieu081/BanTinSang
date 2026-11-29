// tts.js — Bản tin âm thanh chuyên nghiệp: Gemini Native TTS (giọng người thật), Edge Neural, Google dự phòng, Sleep Timer & Màn hình khóa iOS
import { store, getSettings } from './storage.js';
import { $, $$, esc, fetchWithTimeout, toast } from './utils.js';

const RATES = [0.85, 0.95, 1.0, 1.15, 1.3];
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

const GEMINI_TTS_MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-2.5-pro-preview-tts'];

export const GEMINI_VOICES = [
  { id: 'gemini:Aoede', label: '🎧 Aoede · Nữ ấm áp (Studio Gemini)' },
  { id: 'gemini:Kore', label: '🎧 Kore · Nữ rõ chữ (Studio Gemini)' },
  { id: 'gemini:Leda', label: '🎧 Leda · Nữ trẻ trung (Studio Gemini)' },
  { id: 'gemini:Zephyr', label: '🎧 Zephyr · Nữ sáng rõ (Studio Gemini)' },
  { id: 'gemini:Sulafat', label: '🎧 Sulafat · Nữ dịu dàng (Studio Gemini)' },
  { id: 'gemini:Puck', label: '🎧 Puck · Nam tự nhiên (Studio Gemini)' },
  { id: 'gemini:Charon', label: '🎧 Charon · Nam trầm podcast (Studio Gemini)' },
  { id: 'gemini:Fenrir', label: '🎧 Fenrir · Nam mạnh mẽ (Studio Gemini)' },
];

const PREVIEW_SAMPLE =
  'Xin chào Hiếu, đây là giọng đọc thử cho bản tin Cơ điện tử với mạch STM32, MOSFET và xung PWM.';

let workingGeminiTtsModel = store.get('workingGeminiTtsModel', null);
let queue = []; // [{ text, display, sel }]
let idx = 0;
let playing = false;
let paused = false;
let token = 0;
let rate = RATES.includes(store.get('ttsRate')) ? store.get('ttsRate') : 0.95;
let savedVoiceId = store.get('ttsVoice', '');

let cloudVoices = []; // [{ id, label, mode: 'server' | 'gtts-direct' }]
let localVoices = []; // Web Speech SpeechSynthesisVoice[]
let selectedId = '';
let buildQueue = () => [];
let currentSel = null;
let activeSourceLabel = '';
let activeSourceWarn = false;

// Sleep Timer: 'off' | '10' | '20' | 'end'
let sleepMode = 'off';
let sleepEndAt = 0;
let sleepTimeout = null;
let sleepTicker = null;

// Dùng DUY NHẤT 1 thẻ <audio> cố định để iOS Safari cho phép phát xuyên suốt khi khóa màn hình
let sharedAudio = null;
const blobCache = new Map(); // cacheKey -> { url, sourceLabel, warn } | Promise

/* ---------- Chuyển PCM 16-bit mono từ Gemini Native TTS sang WAV hoàn chỉnh ---------- */
function decodeBase64Bytes(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(clean, 'base64'));
}

export function pcmBase64ToWavBytes(base64, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const pcm = decodeBase64Bytes(base64);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const wav = new Uint8Array(44 + pcm.length);
  const dv = new DataView(wav.buffer);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) wav[off + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  dv.setUint32(4, 36 + pcm.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  dv.setUint32(16, 16, true); // PCM chunk size
  dv.setUint16(20, 1, true); // PCM format
  dv.setUint16(22, channels, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, byteRate, true);
  dv.setUint16(32, blockAlign, true);
  dv.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  dv.setUint32(40, pcm.length, true);
  wav.set(pcm, 44);
  return wav;
}

// WAV im lặng siêu nhỏ (44 byte) để mở khóa <audio> ngay trong user gesture trên iOS Safari
const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function getAudio() {
  if (!sharedAudio) {
    sharedAudio = document.createElement('audio');
    sharedAudio.setAttribute('playsinline', '');
    sharedAudio.preload = 'auto';
  }
  return sharedAudio;
}

function unlockSharedAudio() {
  try {
    const audio = getAudio();
    if (!audio.src) {
      audio.src = SILENT_WAV_URI;
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (audio.src === SILENT_WAV_URI) audio.pause();
        }).catch(() => {});
      }
    }
  } catch (_) {
    /* ignore */
  }
}

function setSourceBadge(label, warn = false) {
  activeSourceLabel = label || '';
  activeSourceWarn = Boolean(warn);
  const el = $('#tts-src-badge');
  if (!el) return;
  if (!activeSourceLabel) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.textContent = activeSourceLabel;
  el.className = `tag ${activeSourceWarn ? 'amber' : 'green'}`;
}

/* ---------- Chuẩn hóa nhẹ ký hiệu/đơn vị (GIỮ NGUYÊN từ tiếng Anh chuẩn) ---------- */
const PRONOUNCE_MAP = [
  [/I²C/g, 'I2C'],
  [/\bPM2\.5\b/gi, 'PM 2,5'],
  [/°C/g, ' độ C'],
  [/km\/h/gi, ' ki-lô-mét trên giờ'],
  [/m\/s/gi, ' mét trên giây'],
  [/µF/g, ' micro fara'],
  [/nF\b/g, ' nano fara'],
  [/pF\b/g, ' pico fara'],
  [/mΩ/g, ' mili ôm'],
  [/kΩ/g, ' ki-lô ôm'],
  [/MΩ/g, ' mê-ga ôm'],
  [/Ω/g, ' ôm'],
];

export function normalizeForViSpeech(text) {
  let s = String(text || '');
  s = s.replace(/https?:\/\/\S+/g, '').replace(/[#*_~`<>[\]]/g, ' ');
  for (const [re, rep] of PRONOUNCE_MAP) s = s.replace(re, rep);
  s = s.replace(/\s*[—–|•·]\s*/g, ', ').replace(/\s*\/\s*/g, ', ');
  s = s.replace(/(\d+)\.(\d+)/g, '$1,$2');
  return s.replace(/\s+/g, ' ').trim();
}

function voiceScore(v) {
  const n = `${v.name} ${v.voiceURI}`.toLowerCase();
  let score = 0;
  if (/vi[-_]?vn/i.test(v.lang)) score += 100;
  else if (/^vi/i.test(v.lang)) score += 80;
  else return -1;
  if (/natural|neural/i.test(n)) score += 60;
  if (/enhanced|premium|siri/i.test(n)) score += 50;
  if (/hoaimy|namminh/i.test(n)) score += 45;
  if (/linh/i.test(n)) score += 40;
  if (/google/i.test(n)) score += 35;
  if (/online/i.test(n)) score += 15;
  return score;
}

function cleanVoiceLabel(v) {
  const name = v.name
    .replace(/^Microsoft\s+/i, '')
    .replace(/\s+-\s+Vietnamese.*$/i, '')
    .replace(/\s*\(Vietnam\)/i, '')
    .trim();
  const isNatural = /natural|neural|enhanced|premium/i.test(v.name);
  return `${isNatural ? '★ ' : '📱 '}${name} (${v.lang})`;
}

function ttsApiBase() {
  return (getSettings().workerUrl || '').trim().replace(/\/+$/, '');
}

/* ---------- Gemini Native TTS (Giọng người thật qua REST API trực tiếp) ---------- */
async function synthesizeGeminiAudio(voiceName, cleanText) {
  const key = (getSettings().geminiKey || '').trim();
  if (!key) throw new Error('Chưa nhập Gemini Key');
  const models =
    workingGeminiTtsModel && GEMINI_TTS_MODELS.includes(workingGeminiTtsModel)
      ? [workingGeminiTtsModel, ...GEMINI_TTS_MODELS.filter((m) => m !== workingGeminiTtsModel)]
      : GEMINI_TTS_MODELS;

  let lastErr = '';
  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const r = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `Đọc tự nhiên như phát thanh viên tiếng Việt:\n${cleanText}`,
                  },
                ],
              },
            ],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              },
            },
          }),
        },
        9000,
      );
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        lastErr = j.error?.message || `HTTP ${r.status}`;
        // Dừng ngay nếu sai key / hết quota (tránh chờ lặp vô ích qua model khác)
        if (r.status === 401 || r.status === 403 || r.status === 429) break;
        continue;
      }
      const part = (j.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
      if (!part?.inlineData?.data) {
        lastErr = 'Không có dữ liệu audio';
        continue;
      }
      if (workingGeminiTtsModel !== model) {
        workingGeminiTtsModel = model;
        store.set('workingGeminiTtsModel', model);
      }
      const mime = String(part.inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000');
      let blob;
      if (/audio\/(mpeg|mp3|wav|ogg|webm)/i.test(mime)) {
        blob = new Blob([decodeBase64Bytes(part.inlineData.data)], { type: mime.split(';')[0] });
      } else {
        const rateMatch = mime.match(/rate=(\d+)/i);
        const sr = rateMatch ? Number(rateMatch[1]) : 24000;
        const wav = pcmBase64ToWavBytes(part.inlineData.data, sr);
        blob = new Blob([wav], { type: 'audio/wav' });
      }
      return {
        url: URL.createObjectURL(blob),
        sourceLabel: `Gemini · ${voiceName}`,
        warn: false,
      };
    } catch (e) {
      lastErr = e.message || String(e);
    }
  }
  throw new Error(lastErr || 'Gemini TTS không phản hồi');
}

function cloudAudioUrl(voiceId, cleanText) {
  if (voiceId.startsWith('gtts-direct:')) {
    const short = cleanText.slice(0, 180);
    return `https://translate.google.com/translate_tts?ie=UTF-8&tl=vi&client=tw-ob&q=${encodeURIComponent(short)}`;
  }
  const base = ttsApiBase();
  return `${base}/api/tts?voice=${encodeURIComponent(voiceId)}&rate=${encodeURIComponent(rate)}&text=${encodeURIComponent(cleanText)}`;
}

async function fetchServerAudioBlob(voiceId, cleanText) {
  const url = cloudAudioUrl(voiceId, cleanText);
  const r = await fetchWithTimeout(url, {}, 8500);
  if (!r.ok) throw new Error(`TTS HTTP ${r.status}`);
  const srcHdr = r.headers.get('X-TTS-Source') || '';
  const blob = await r.blob();
  if (!blob || blob.size === 0) throw new Error('Audio rỗng');
  const isFallback = srcHdr.startsWith('google-fallback');
  const label = isFallback
    ? '⚠ Dự phòng nhanh'
    : srcHdr.startsWith('edge:') || voiceId.startsWith('edge:')
      ? 'Giọng người thật'
      : 'Cloud Audio';
  return { url: URL.createObjectURL(blob), sourceLabel: label, warn: isFallback };
}

/** Làm nóng ngầm đoạn mở đầu & câu thử cho giọng Neural miễn phí → bấm Phát/Thử là đọc NGAY (0ms) */
function warmUpVoice(voiceId = selectedId) {
  if (!voiceId || !voiceId.startsWith('edge:') || !navigator.onLine || getSettings().saveData4G) {
    return;
  }
  const previewClean = normalizeForViSpeech(PREVIEW_SAMPLE);
  getOrFetchSegmentAudio(voiceId, previewClean)
    .then(() => {
      const firstSeg = buildQueue?.()?.[0];
      if (firstSeg?.text) {
        getOrFetchSegmentAudio(voiceId, normalizeForViSpeech(firstSeg.text)).catch(() => {});
      }
    })
    .catch(() => {});
}

function getOrFetchSegmentAudio(voiceId, cleanText) {
  const key = `${voiceId}|${rate}|${cleanText}`;
  const hit = blobCache.get(key);
  if (hit) return Promise.resolve(hit);
  const task = (async () => {
    try {
      const res = voiceId.startsWith('gemini:')
        ? await synthesizeGeminiAudio(voiceId.slice(7), cleanText)
        : await fetchServerAudioBlob(voiceId, cleanText);
      if (blobCache.size > 40) {
        const firstKey = blobCache.keys().next().value;
        const old = blobCache.get(firstKey);
        if (old?.url) URL.revokeObjectURL(old.url);
        blobCache.delete(firstKey);
      }
      blobCache.set(key, res);
      return res;
    } catch (e) {
      blobCache.delete(key);
      throw e;
    }
  })();
  blobCache.set(key, task);
  return task;
}

/* ---------- Khám phá giọng Cloud (server.py / Cloudflare Worker) + Gemini + Thiết bị ---------- */
async function detectCapabilities() {
  const base = ttsApiBase();
  try {
    const r = await fetch(`${base}/api/capabilities`, { cache: 'no-store' });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j.cloudVoices) && j.cloudVoices.length) {
        // Loại bỏ giọng Google Translate robotic khỏi danh sách chọn chính (chỉ dùng ẩn khi fallback)
        cloudVoices = j.cloudVoices
          .filter((v) => v && v.id && v.id !== 'google:vi')
          .map((v) => ({ ...v, mode: 'server' }));
        renderVoiceSelect();
        setTimeout(() => warmUpVoice(selectedId), 1200);
        return;
      }
    }
  } catch (_) {
    /* đang chạy static host */
  }
  cloudVoices = [
    { id: 'gtts-direct:vi', label: '★ Google Tiếng Việt (Dự phòng)', mode: 'gtts-direct' },
  ];
  renderVoiceSelect();
}

/* ---------- Media Session API (Điều khiển trên Màn hình khóa iPhone) ---------- */
function updateMediaSession(seg) {
  if (!('mediaSession' in navigator)) return;
  try {
    if (!playing) {
      navigator.mediaSession.playbackState = 'none';
      return;
    }
    navigator.mediaSession.playbackState = paused ? 'paused' : 'playing';
    navigator.mediaSession.metadata = new MediaMetadata({
      title: (seg?.display || seg?.text || 'Bản tin Cơ điện tử').slice(0, 90),
      artist: 'Mechatronics Morning Hub',
      album: `Đoạn ${idx + 1}/${queue.length}`,
      artwork: [
        { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
  } catch (_) {
    /* trình duyệt cũ bỏ qua */
  }
}

function bindMediaSessionHandlers() {
  if (!('mediaSession' in navigator)) return;
  const set = (act, fn) => {
    try {
      navigator.mediaSession.setActionHandler(act, fn);
    } catch (_) {
      /* ignore */
    }
  };
  set('play', () => {
    if (paused || !playing) play();
  });
  set('pause', () => {
    if (playing && !paused) play();
  });
  set('previoustrack', prev);
  set('nexttrack', next);
  set('stop', stop);
}

function populateLocalVoices() {
  if (!synth) return;
  const all = synth.getVoices() || [];
  localVoices = all
    .map((v) => ({ v, score: voiceScore(v) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.v);
  renderVoiceSelect();
}

function renderVoiceSelect() {
  const sel = $('#tts-voice-select');
  if (!sel) return;
  const hasGeminiKey = Boolean((getSettings().geminiKey || '').trim());
  const neuralVoices = cloudVoices.filter((c) => c.id.startsWith('edge:'));
  // Chỉ giữ danh sách giọng người thật (8 giọng Neural nhanh + 8 giọng Studio Gemini);
  // bỏ hẳn giọng Google Translate & giọng robot offline khỏi dropdown khi đã có Cloud (chỉ hiện offline khi mất mạng/không có server)
  const options = [
    ...neuralVoices.map((c) => ({ id: c.id, label: c.label })),
    ...(hasGeminiKey ? GEMINI_VOICES : []),
  ];
  if (!options.length) {
    options.push(
      ...localVoices
        .slice(0, 2)
        .map((v) => ({ id: `local:${v.voiceURI}`, label: cleanVoiceLabel(v) })),
    );
  }
  if (!options.length) {
    options.push({ id: 'local:default', label: '📱 Giọng tiếng Việt dự phòng (Offline)' });
  }
  const exists = options.some((o) => o.id === savedVoiceId);
  selectedId = exists ? savedVoiceId : options[0].id;
  sel.innerHTML = options
    .map(
      (o) =>
        `<option value="${esc(o.id)}"${o.id === selectedId ? ' selected' : ''}>${esc(o.label)}</option>`,
    )
    .join('');
}

/* ---------- Sleep Timer (Hẹn giờ tắt trên Mini-Player) ---------- */
function clearSleepTimer() {
  clearTimeout(sleepTimeout);
  clearInterval(sleepTicker);
  sleepTimeout = null;
  sleepTicker = null;
  sleepEndAt = 0;
}

function renderSleepTimerUI() {
  const btn = $('#mp-timer');
  if (!btn) return;
  if (sleepMode === 'off') {
    btn.textContent = '⏱';
    btn.classList.remove('on');
    btn.setAttribute('aria-label', 'Hẹn giờ tắt: Đang tắt');
  } else if (sleepMode === 'end') {
    btn.textContent = '⏱Cuối';
    btn.classList.add('on');
    btn.setAttribute('aria-label', 'Hẹn giờ tắt: Hết đoạn hiện tại');
  } else {
    const mins = Math.max(1, Math.ceil((sleepEndAt - Date.now()) / 60000));
    btn.textContent = `⏱${mins}p`;
    btn.classList.add('on');
    btn.setAttribute('aria-label', `Hẹn giờ tắt: còn ${mins} phút`);
  }
}

export function cycleSleepTimer() {
  const order = ['off', '10', '20', 'end'];
  sleepMode = order[(order.indexOf(sleepMode) + 1) % order.length];
  clearSleepTimer();
  if (sleepMode === '10' || sleepMode === '20') {
    const mins = Number(sleepMode);
    sleepEndAt = Date.now() + mins * 60000;
    sleepTimeout = setTimeout(() => {
      sleepMode = 'off';
      clearSleepTimer();
      stop();
      toast(`⏱ Đã tự dừng phát sau ${mins} phút`);
    }, mins * 60000);
    sleepTicker = setInterval(renderSleepTimerUI, 30000);
    toast(`⏱ Hẹn giờ tắt sau ${mins} phút`);
  } else if (sleepMode === 'end') {
    toast('⏱ Sẽ tự dừng khi hết đoạn đang đọc');
  } else {
    toast('⏱ Đã tắt hẹn giờ');
  }
  renderSleepTimerUI();
}

/* ---------- Highlight & UI ---------- */
function highlight(sel) {
  $$('.speaking').forEach((el) => el.classList.remove('speaking'));
  currentSel = sel || null;
  if (!sel) return;
  const els = $$(sel);
  els.forEach((el) => el.classList.add('speaking'));
  const visible = els.find((el) => el.offsetParent !== null);
  if (visible) visible.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export function refreshHighlight() {
  if (playing && currentSel) $$(currentSel).forEach((el) => el.classList.add('speaking'));
}

function setUI() {
  const btn = $('#tts-play');
  if (!btn) return;
  const label = btn.querySelector('span');
  const icon = btn.querySelector('svg');
  if (playing && !paused) {
    label.textContent = 'Tạm dừng';
    icon.innerHTML = '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>';
  } else {
    label.textContent = paused ? 'Tiếp tục' : 'Phát bản tin';
    icon.innerHTML = '<path d="M8 5v14l11-7z"/>';
  }
  const rateText = `${rate.toFixed(2).replace(/0$/, '')}x`;
  const rateBtn = $('#tts-rate');
  if (rateBtn) {
    rateBtn.textContent = rateText;
    rateBtn.setAttribute('aria-label', `Tốc độ đọc ${rateText}`);
  }
  const badge = $('#tts-badge');
  const bar = $('#tts-prog-bar');
  const st = $('#tts-status');
  const mp = $('#mini-player');
  const mpBar = $('#mp-bar');
  const mpText = $('#mp-text');
  const mpPlay = $('#mp-play');
  const mpDot = $('#mp-dot');
  if (!playing) {
    if (badge) badge.textContent = 'Sẵn sàng';
    if (bar) bar.style.width = '0%';
    st.textContent = 'Lời chào · Telemetry thời tiết · 5 tin ưu tiên (tiếng Việt)';
    if (mp) mp.hidden = true;
    document.body.classList.remove('has-mini-player');
  } else {
    const pct = `${Math.round(((idx + 1) / Math.max(1, queue.length)) * 100)}%`;
    const cur = queue[idx];
    const txt = cur?.display || cur?.text || '';
    if (badge) badge.textContent = paused ? 'Tạm dừng' : `${idx + 1}/${queue.length}`;
    if (bar) bar.style.width = pct;
    st.textContent = `${paused ? '⏸' : '🎙️'} ${txt}`;
    if (mp) {
      mp.hidden = false;
      document.body.classList.add('has-mini-player');
      if (mpBar) mpBar.style.width = pct;
      if (mpText) mpText.textContent = `${idx + 1}/${queue.length} · ${txt}`;
      if (mpPlay) mpPlay.textContent = paused ? '▶' : '⏸';
      if (mpDot) mpDot.classList.toggle('paused', paused);
    }
  }
  renderSleepTimerUI();
  updateMediaSession(queue[idx]);
}

/* ---------- Phát âm thanh (Gemini Native WAV / Cloud MP3 / Web Speech) ---------- */
function stopActiveAudio() {
  if (sharedAudio) {
    sharedAudio.onended = null;
    sharedAudio.onerror = null;
    sharedAudio.pause();
    sharedAudio.removeAttribute('src');
    sharedAudio.load();
  }
  if (synth) synth.cancel();
}

function advanceOrSleep(my) {
  if (my !== token) return;
  if (sleepMode === 'end') {
    sleepMode = 'off';
    clearSleepTimer();
    stop();
    toast('⏱ Đã tự dừng khi kết thúc đoạn');
    return;
  }
  idx++;
  speakCurrent();
}

function speakLocal(cleanText, my) {
  setSourceBadge('📱 Offline máy', false);
  if (!synth) {
    toast('Thiết bị không hỗ trợ đọc offline');
    stop();
    return;
  }
  const uri = selectedId.replace(/^local:/, '');
  const v = localVoices.find((x) => x.voiceURI === uri) || localVoices[0] || null;
  const u = new SpeechSynthesisUtterance(cleanText);
  u.lang = v?.lang || 'vi-VN';
  if (v) u.voice = v;
  u.rate = rate;
  u.pitch = 1.0;
  u.onend = () => {
    if (my !== token) return;
    setTimeout(() => advanceOrSleep(my), 180);
  };
  u.onerror = (e) => {
    if (my !== token || e.error === 'interrupted' || e.error === 'canceled') return;
    advanceOrSleep(my);
  };
  setTimeout(() => {
    if (my === token) synth.speak(u);
  }, 60);
}

function preloadNextSegment(voiceId) {
  const nxt = queue[idx + 1];
  if (
    !nxt ||
    voiceId.startsWith('local:') ||
    voiceId.startsWith('gtts-direct:') ||
    !navigator.onLine
  ) {
    return;
  }
  const nextClean = normalizeForViSpeech(nxt.text);
  getOrFetchSegmentAudio(voiceId, nextClean).catch(() => {});
}

function playBlobEntry(entry, cleanText, my, voiceId) {
  if (my !== token) return;
  setSourceBadge(entry.sourceLabel, entry.warn);
  const audio = getAudio();
  audio.onended = null;
  audio.onerror = null;
  audio.src = entry.url;
  audio.playbackRate = voiceId.startsWith('edge:') ? 1.0 : rate;
  // Chuyển đoạn & play() NGAY LẬP TỨC trong onended để giữ phát trên màn hình khóa iOS
  audio.onended = () => advanceOrSleep(my);
  audio.onerror = () => {
    if (my !== token) return;
    speakLocal(cleanText, my);
  };
  audio.play().catch(() => {
    if (my === token) speakLocal(cleanText, my);
  });
  // Chỉ preload đoạn tiếp theo SAU KHI đoạn hiện tại đã bắt đầu phát (không tranh băng thông/quota!)
  preloadNextSegment(voiceId);
}

function speakCurrent() {
  const my = ++token;
  if (synth) synth.cancel();
  const seg = queue[idx];
  if (!seg) {
    stop();
    return;
  }
  highlight(seg.sel);
  setUI();

  const cleanText = normalizeForViSpeech(seg.text);
  const voiceId = selectedId;
  const isCloud = !voiceId.startsWith('local:') && navigator.onLine;

  if (!isCloud) {
    if (sharedAudio) {
      sharedAudio.onended = null;
      sharedAudio.pause();
    }
    speakLocal(cleanText, my);
    return;
  }

  // Trường hợp gtts-direct không có CORS fetch blob → gắn thẳng src
  if (voiceId.startsWith('gtts-direct:')) {
    playBlobEntry(
      { url: cloudAudioUrl(voiceId, cleanText), sourceLabel: 'Google TTS', warn: true },
      cleanText,
      my,
      voiceId,
    );
    return;
  }

  const cacheKey = `${voiceId}|${rate}|${cleanText}`;
  const existing = blobCache.get(cacheKey);
  if (existing && !(existing instanceof Promise)) {
    playBlobEntry(existing, cleanText, my, voiceId);
  } else {
    const st = $('#tts-status');
    if (st) {
      st.textContent = voiceId.startsWith('gemini:')
        ? `⏳ Đang tạo giọng Gemini (${voiceId.slice(7)})…`
        : '⏳ Đang tải giọng đọc…';
    }
    getOrFetchSegmentAudio(voiceId, cleanText)
      .then((entry) => playBlobEntry(entry, cleanText, my, voiceId))
      .catch(() => {
        if (my !== token) return;
        // Nếu giọng Studio Gemini lỗi → fallback sang giọng người thật Hoài My Neural trước khi xuống máy
        if (voiceId.startsWith('gemini:') && cloudVoices.length) {
          const fallbackVoice = cloudVoices[0].id;
          fetchServerAudioBlob(fallbackVoice, cleanText)
            .then((entry) =>
              playBlobEntry(
                { ...entry, sourceLabel: '🎙️ Dự phòng Neural', warn: true },
                cleanText,
                my,
                fallbackVoice,
              ),
            )
            .catch(() => speakLocal(cleanText, my));
        } else {
          speakLocal(cleanText, my);
        }
      });
  }
}

function start(items) {
  unlockSharedAudio();
  stopActiveAudio();
  queue = items.filter((x) => x && x.text);
  if (!queue.length) {
    toast('Chưa có nội dung để đọc');
    return;
  }
  idx = 0;
  playing = true;
  paused = false;
  speakCurrent();
}

export function play() {
  if (!playing) {
    start(buildQueue());
    return;
  }
  if (paused) {
    paused = false;
    if (sharedAudio && sharedAudio.paused && sharedAudio.src) {
      sharedAudio.play().catch(() => speakCurrent());
      setUI();
    } else {
      speakCurrent();
    }
  } else {
    paused = true;
    if (sharedAudio && !sharedAudio.paused) {
      sharedAudio.pause();
    } else {
      token++;
      if (synth) synth.cancel();
    }
    setUI();
  }
}

export function playCustom(items) {
  start(items);
}

export function previewVoice() {
  start([{ text: PREVIEW_SAMPLE, display: '🔊 Đang nghe thử giọng đọc…', sel: '#tts-card' }]);
}

export function prev() {
  if (!playing) return;
  idx = Math.max(0, idx - 1);
  paused = false;
  speakCurrent();
}

export function next() {
  if (!playing) return;
  idx++;
  paused = false;
  speakCurrent();
}

export function stop() {
  token++;
  stopActiveAudio();
  clearSleepTimer();
  sleepMode = 'off';
  playing = false;
  paused = false;
  idx = 0;
  highlight(null);
  setSourceBadge('', false);
  setUI();
}

export function cycleRate() {
  rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
  store.set('ttsRate', rate);
  setUI();
  if (playing && !paused) speakCurrent();
}

export function init({ build }) {
  buildQueue = build;
  detectCapabilities();
  bindMediaSessionHandlers();
  window.addEventListener('settings-changed', (e) => {
    if (e.detail.keys.includes('workerUrl')) detectCapabilities();
    if (e.detail.keys.includes('geminiKey')) renderVoiceSelect();
  });
  if (synth) {
    populateLocalVoices();
    if (typeof synth.addEventListener === 'function')
      synth.addEventListener('voiceschanged', populateLocalVoices);
    else synth.onvoiceschanged = populateLocalVoices;
  }
  $('#tts-play').addEventListener('click', play);
  $('#tts-prev')?.addEventListener('click', prev);
  $('#tts-next').addEventListener('click', next);
  $('#tts-stop').addEventListener('click', stop);
  $('#tts-rate').addEventListener('click', cycleRate);
  $('#tts-test')?.addEventListener('click', previewVoice);
  $('#mp-timer')?.addEventListener('click', cycleSleepTimer);
  $('#mp-play')?.addEventListener('click', play);
  $('#mp-next')?.addEventListener('click', next);
  $('#mp-stop')?.addEventListener('click', stop);
  $('#mp-goto')?.addEventListener('click', () => {
    document.querySelector('#tabbar button[data-tab="today"]')?.click();
    $('#tts-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  $('#tts-voice-select')?.addEventListener('change', (e) => {
    savedVoiceId = e.target.value;
    selectedId = savedVoiceId;
    store.set('ttsVoice', savedVoiceId);
    if (playing && !paused) speakCurrent();
    else warmUpVoice(selectedId);
  });
  window.addEventListener('pagehide', stop);
  setUI();
}
