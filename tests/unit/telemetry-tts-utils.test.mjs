import { describe, expect, it } from 'vitest';
import {
  decryptSyncPayload,
  encryptSyncPayload,
  hashSyncCode,
  mergeSyncPayloads,
} from '../../js/storage.js';
import { aqiInfo, dewPoint, humidityLevel, windDir } from '../../js/telemetry.js';
import { normalizeForViSpeech, pcmBase64ToWavBytes } from '../../js/tts.js';
import { clip, esc, hash, num, safeHttpUrl, stripHTML, timeAgo } from '../../js/utils.js';

describe('utils.js pure helpers', () => {
  it('escapes HTML special characters safely', () => {
    expect(esc(`<script>"a'&b"</script>`)).toBe(
      '&lt;script&gt;&quot;a&#39;&amp;b&quot;&lt;/script&gt;',
    );
    expect(esc(null)).toBe('');
  });

  it('strips HTML tags, scripts, and decodes entities fast without DOMParser', () => {
    expect(
      stripHTML('<p>STM32 &amp; <b>MOSFET</b><script>alert(1)</script> &ndash; 10&nbsp;V</p>'),
    ).toBe('STM32 & MOSFET – 10 V');
    expect(stripHTML('&#x2014; &#65;')).toBe('— A');
    expect(stripHTML('')).toBe('');
  });

  it('produces stable hashes, clipped strings, and parsed Vietnamese decimals', () => {
    expect(hash('https://example.com/a')).toBe(hash('https://example.com/a'));
    expect(hash('a')).not.toBe(hash('b'));
    expect(clip('abcdef', 4)).toBe('abc…');
    expect(clip('abc', 10)).toBe('abc');
    expect(num('12,5')).toBeCloseTo(12.5);
    expect(num(' 3.14 ')).toBeCloseTo(3.14);
    expect(Number.isNaN(num(''))).toBe(true);
  });

  it('formats relative Vietnamese timestamps', () => {
    expect(timeAgo(Date.now() - 10 * 1000)).toBe('vừa xong');
    expect(timeAgo(Date.now() - 5 * 60 * 1000)).toBe('5 phút trước');
    expect(timeAgo(Date.now() - 3 * 3600 * 1000)).toBe('3 giờ trước');
    expect(timeAgo('invalid')).toBe('');
  });
});

describe('telemetry.js environmental helpers', () => {
  it('maps wind direction degrees to Vietnamese compass labels', () => {
    expect(windDir(0)).toBe('Bắc');
    expect(windDir(90)).toBe('Đông');
    expect(windDir(180)).toBe('Nam');
    expect(windDir(270)).toBe('Tây');
    expect(windDir(-45)).toBe('Tây Bắc');
  });

  it('computes Magnus dew point and classifies humidity/AQI levels', () => {
    expect(dewPoint(25, 60)).toBeCloseTo(16.7, 0);
    expect(humidityLevel(50).level).toBe('ok');
    expect(humidityLevel(68).level).toBe('warn');
    expect(humidityLevel(82).level).toBe('danger');
    expect(aqiInfo(35).cls).toBe('green');
    expect(aqiInfo(120).cls).toBe('amber');
    expect(aqiInfo(180).cls).toBe('red');
  });
});

describe('tts.js Vietnamese + English speech & Gemini WAV encoder', () => {
  it('keeps English technical terms natural while converting non-spoken units', () => {
    const out = normalizeForViSpeech(
      'Mạch STM32 điều khiển MOSFET bằng PWM 20.8°C, trở 10kΩ, tụ 0.3µF, I²C trên GitHub & Arduino https://example.com',
    );
    expect(out).toContain('STM32');
    expect(out).toContain('MOSFET');
    expect(out).toContain('PWM');
    expect(out).toContain('GitHub');
    expect(out).toContain('Arduino');
    expect(out).toContain('I2C');
    expect(out).toContain('20,8 độ C');
    expect(out).toContain('10 ki-lô ôm');
    expect(out).toContain('0,3 micro fara');
    expect(out).not.toContain('https://');
  });

  it('wraps Gemini raw 24kHz PCM base64 into a valid 44-byte RIFF/WAVE buffer', () => {
    const samplePcm = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08]);
    const b64 = Buffer.from(samplePcm).toString('base64');
    const wav = pcmBase64ToWavBytes(b64, 24000, 1, 16);
    expect(wav.length).toBe(44 + samplePcm.length);
    const dv = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
    expect(String.fromCharCode(...wav.slice(36, 40))).toBe('data');
    expect(dv.getUint16(20, true)).toBe(1); // PCM
    expect(dv.getUint16(22, true)).toBe(1); // Mono
    expect(dv.getUint32(24, true)).toBe(24000); // 24 kHz
    expect(dv.getUint32(40, true)).toBe(samplePcm.length);
  });
});

describe('storage.js 2-way Cloud Sync E2EE merge & PBKDF2 hashing', () => {
  it('derives deterministic 64-hex PBKDF2 sync auth token and rejects weak codes < 12 chars', async () => {
    const h1 = await hashSyncCode('hieu-mecha-2026-secure');
    const h2 = await hashSyncCode('hieu-mecha-2026-secure');
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).not.toContain('hieu');
    await expect(hashSyncCode('short-1234')).rejects.toThrow();
  });

  it('encrypts and decrypts Cloud Sync payloads end-to-end with AES-256-GCM', async () => {
    const pass = 'strong-passphrase-2026';
    const sample = { app: 'mechatronics-morning-hub', data: { labLog: [{ id: 'a1', text: 'Test E2EE' }] } };
    const env = await encryptSyncPayload(sample, pass);
    expect(env.v).toBe(2);
    expect(env.alg).toBe('AES-256-GCM');
    expect(JSON.stringify(env)).not.toContain('Test E2EE');
    const dec = await decryptSyncPayload(env, pass);
    expect(dec.data.labLog[0].text).toBe('Test E2EE');
    await expect(decryptSyncPayload(env, 'wrong-passphrase-9999')).rejects.toThrow();
  });

  it('merges local and remote labLog/repairs/panWiki without overwriting local keys or workerUrl', () => {
    const local = {
      labLog: [{ id: 'l1', text: 'Mua STM32', ts: 200 }],
      repairs: [{ id: 'r1', device: 'Bếp Sunhouse', ts: 100 }],
      read: ['a', 'b'],
      readStats: { day: '2026-11-30', count: 3, streak: 4 },
      settings: {
        geminiKey: 'local-gem',
        groqKey: 'local-groq',
        workerUrl: 'https://safe.workers.dev',
        syncCode: 'secret-passphrase-1234',
        theme: 'dark',
      },
    };
    const remote = {
      labLog: [{ id: 'l2', text: 'Mua H20R1203', ts: 300 }],
      repairs: [{ id: 'r1', device: 'Bếp Sunhouse (đã trả)', ts: 250 }],
      read: ['b', 'c'],
      readStats: { day: '2026-11-30', count: 5, streak: 2 },
      settings: {
        geminiKey: '',
        groqKey: '',
        workerUrl: 'https://evil.example',
        theme: 'light',
      },
    };
    const merged = mergeSyncPayloads(local, remote);
    expect(merged.labLog.map((x) => x.id)).toEqual(['l2', 'l1']);
    expect(merged.repairs[0].device).toBe('Bếp Sunhouse (đã trả)');
    expect(merged.read).toEqual(expect.arrayContaining(['a', 'b', 'c']));
    expect(merged.readStats).toEqual({ day: '2026-11-30', count: 5, streak: 4 });
    expect(merged.settings.geminiKey).toBe('local-gem');
    expect(merged.settings.groqKey).toBe('local-groq');
    expect(merged.settings.workerUrl).toBe('https://safe.workers.dev');
    expect(merged.settings.syncCode).toBe('');
  });
});

describe('safeHttpUrl scheme guard', () => {
  it('permits only http/https URLs and blocks javascript/data/file URIs', () => {
    expect(safeHttpUrl('https://vnexpress.net/rss/so-hoa.rss')).toBe(
      'https://vnexpress.net/rss/so-hoa.rss',
    );
    expect(safeHttpUrl('javascript:alert(1)')).toBe('');
    expect(safeHttpUrl('JAVASCRIPT:void(0)')).toBe('');
    expect(safeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(safeHttpUrl('file:///etc/passwd')).toBe('');
  });
});
