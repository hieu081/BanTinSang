import { describe, expect, it } from 'vitest';
import worker, {
  escXml,
  extractArticleText,
  formatEdgeVoice,
  validateTargetUrl,
} from '../../cloudflare/worker.js';
import { isValidWorkerUrl } from '../../js/storage.js';
import { safeHttpUrl, stripHTML } from '../../js/utils.js';

describe('Cloudflare Worker security controls', () => {
  it('blocks SSRF targets, IP literals, non-standard ports, credentials, and non-allowlisted RSS hosts', () => {
    expect(() => validateTargetUrl('http://127.0.0.1:8765/api/capabilities')).toThrow();
    expect(() => validateTargetUrl('http://localhost/admin')).toThrow();
    expect(() => validateTargetUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validateTargetUrl('http://[::1]/')).toThrow();
    expect(() => validateTargetUrl('file:///etc/passwd')).toThrow();
    expect(() => validateTargetUrl('https://user:pass@vnexpress.net/rss/so-hoa.rss')).toThrow();
    expect(() => validateTargetUrl('https://vnexpress.net:8443/rss/so-hoa.rss')).toThrow();
    expect(() =>
      validateTargetUrl('https://untrusted.example.com/feed.xml', { requireRssAllowlist: true }),
    ).toThrow();
    expect(
      validateTargetUrl('https://vnexpress.net/rss/so-hoa.rss', { requireRssAllowlist: true }),
    ).toBe('https://vnexpress.net/rss/so-hoa.rss');
  });

  it('prevents SSML injection in voice formatting and XML escaping', () => {
    expect(() => formatEdgeVoice("invalid'><break time='5s'/><voice name='x")).toThrow();
    expect(formatEdgeVoice('vi-VN-HoaiMyNeural')).toContain('HoaiMyNeural');
    expect(escXml(`a'b"c<d>&`)).toBe('a&#39;b&quot;c&lt;d&gt;&amp;');
  });

  it('extracts article text in linear time without quadratic ReDoS', () => {
    const adversarial = '<script>'.repeat(15000) + '<p>Safe content</p>';
    const t0 = performance.now();
    const out = extractArticleText(adversarial, 6500);
    const dt = performance.now() - t0;
    expect(dt).toBeLessThan(80);
    expect(typeof out).toBe('string');
  });

  it('enforces CORS allowlist, X-Sync-Token header, JSON Content-Type, and voice allowlist on fetch()', async () => {
    const kv = new Map();
    const env = {
      ALLOWED_ORIGINS: 'https://hieu081.github.io',
      SYNC_KV: {
        get: async (k) => kv.get(k) ?? null,
        put: async (k, v) => {
          kv.set(k, v);
        },
      },
    };

    // Foreign Origin rejected with 403 and no wildcard CORS
    const foreignRes = await worker.fetch(
      new Request('https://worker.test/api/capabilities', {
        headers: { Origin: 'https://evil.example' },
      }),
      env,
    );
    expect(foreignRes.status).toBe(403);
    expect(foreignRes.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(foreignRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    // Allowed Origin receives exact Origin (not *)
    const okOriginRes = await worker.fetch(
      new Request('https://worker.test/api/capabilities', {
        headers: { Origin: 'https://hieu081.github.io' },
      }),
      env,
    );
    expect(okOriginRes.status).toBe(200);
    expect(okOriginRes.headers.get('Access-Control-Allow-Origin')).toBe('https://hieu081.github.io');

    // Query-string sync token rejected
    const sampleToken = 'a'.repeat(32);
    const qsSyncRes = await worker.fetch(
      new Request(`https://worker.test/api/sync?code=${sampleToken}`),
      env,
    );
    expect(qsSyncRes.status).toBe(400);

    // Simple text/plain POST rejected with 415
    const csrfSyncRes = await worker.fetch(
      new Request('https://worker.test/api/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain',
          'X-Sync-Token': sampleToken,
        },
        body: JSON.stringify({ payload: { v: 2 } }),
      }),
      env,
    );
    expect(csrfSyncRes.status).toBe(415);

    // Valid header-authenticated sync roundtrip
    const postRes = await worker.fetch(
      new Request('https://worker.test/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Sync-Token': sampleToken },
        body: JSON.stringify({ payload: { v: 2, alg: 'AES-256-GCM', iv: 'AA==', ct: 'BB==' } }),
      }),
      env,
    );
    expect(postRes.status).toBe(200);
    const getRes = await worker.fetch(
      new Request('https://worker.test/api/sync', { headers: { 'X-Sync-Token': sampleToken } }),
      env,
    );
    expect(getRes.status).toBe(200);
    expect((await getRes.json()).payload.v).toBe(2);

    // Invalid voice & oversized TTS text rejected with 400
    const badVoiceRes = await worker.fetch(
      new Request("https://worker.test/api/tts?voice=edge:bad'/><break/>&text=hello"),
      env,
    );
    expect(badVoiceRes.status).toBe(400);

    const bigTextRes = await worker.fetch(
      new Request(`https://worker.test/api/tts?voice=google:vi&text=${'a'.repeat(1600)}`),
      env,
    );
    expect(bigTextRes.status).toBe(400);
  });
});

describe('Frontend sanitizer & URL security helpers', () => {
  it('validates workerUrl requiring HTTPS except loopback dev hosts', () => {
    expect(isValidWorkerUrl('')).toBe(true);
    expect(isValidWorkerUrl('https://mecha-hub-api.hieuminh0945.workers.dev')).toBe(true);
    expect(isValidWorkerUrl('http://127.0.0.1:5173')).toBe(true);
    expect(isValidWorkerUrl('http://localhost:8765')).toBe(true);
    expect(isValidWorkerUrl('http://insecure.example.com')).toBe(false);
    expect(isValidWorkerUrl('javascript:alert(1)')).toBe(false);
  });

  it('strips adversarial unclosed <script> input linearly without ReDoS', () => {
    const bad = '<script>'.repeat(8000) + 'hello';
    const t0 = performance.now();
    stripHTML(bad);
    expect(performance.now() - t0).toBeLessThan(60);
    expect(safeHttpUrl('javascript:alert(1)')).toBe('');
  });
});
