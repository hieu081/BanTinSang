import { test, expect } from '@playwright/test';

test.describe('Security hardening verification', () => {
  test('Response sends strict CSP and security headers without server version leak', async ({
    request,
  }) => {
    const res = await request.get('/');
    expect(res.status()).toBe(200);
    const headers = res.headers();
    expect(headers['content-security-policy']).toContain("script-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toContain('microphone=()');
    expect(headers['server'] || '').not.toMatch(/Python|SimpleHTTP/i);
  });

  test('Blocks internal files, .git, reports, backend source, and directory listing', async ({
    request,
  }) => {
    const forbiddenPaths = [
      '/.git/HEAD',
      '/.git/config',
      '/reports/',
      '/reports/gitleaks.json',
      '/.agents/mcp_config.json',
      '/server.py',
      '/cloudflare/worker.js',
      '/package.json',
      '/setup-qa.ps1',
      '/nodejs/README.md',
      '/../../../Windows/win.ini',
    ];
    for (const p of forbiddenPaths) {
      const res = await request.get(p);
      expect([403, 404]).toContain(res.status());
    }
  });

  test('Blocks SSRF, query-string sync tokens, CSRF text/plain, and invalid TTS voice/length', async ({
    request,
  }) => {
    const ssrfTargets = [
      '/api/rss?url=http://127.0.0.1:8765/api/capabilities',
      '/api/article?url=http://127.0.0.1:8765/api/capabilities',
      '/api/rss?url=http://169.254.169.254/latest/meta-data',
      '/api/rss?url=file:///etc/passwd',
    ];
    for (const u of ssrfTargets) {
      const res = await request.get(u);
      expect(res.status()).toBe(400);
    }

    const sampleToken = 'a'.repeat(32);
    const qsSync = await request.get(`/api/sync?code=${sampleToken}`);
    expect(qsSync.status()).toBe(400);

    const csrfSync = await request.post('/api/sync', {
      headers: {
        'Content-Type': 'text/plain',
        'X-Sync-Token': sampleToken,
      },
      data: '{"payload":{"ok":true}}',
    });
    expect(csrfSync.status()).toBe(415);

    const foreignOrigin = await request.get('/api/capabilities', {
      headers: { Origin: 'https://evil.example' },
    });
    expect(foreignOrigin.status()).toBe(403);

    const badVoice = await request.get("/api/tts?voice=edge:bad'/><break/>&text=hello");
    expect(badVoice.status()).toBe(400);

    const longText = await request.get(`/api/tts?voice=google:vi&text=${'a'.repeat(1600)}`);
    expect(longText.status()).toBe(400);
  });

  test('Neutralizes DOM XSS sinks, javascript: links, export syncCode leaks, and SW non-asset caching', async ({
    page,
  }) => {
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto('/');

    const result = await page.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 900));

      // Verify SW does NOT cache arbitrary non-asset paths
      await fetch('/package.json').catch(() => {});
      await new Promise((r) => setTimeout(r, 300));
      let pkgCached = false;
      if ('caches' in window) {
        for (const name of await caches.keys()) {
          const c = await caches.open(name);
          const keys = await c.keys();
          if (keys.some((k) => new URL(k.url).pathname === '/package.json')) pkgCached = true;
        }
      }

      // Inject crafted HTML/URLs into localStorage & verify DOM escaping + URL blocking
      localStorage.setItem(
        'mmh:settings',
        JSON.stringify({
          location: { name: 'Audit', lat: '20.94<span id="xss-lat">X</span>', lon: 105.97 },
          syncCode: 'secret-sync-code-123456',
          geminiKey: 'dummy-gemini-key',
          groqKey: 'dummy-groq-key',
          workerUrl: '',
        }),
      );
      localStorage.setItem(
        'mmh:bookmarks',
        JSON.stringify([
          {
            id: 'bm1"><span id="xss-bm">X</span><button data-x="',
            title: 'Test',
            link: 'javascript:void(0)',
            source: 'RSS',
            tag: '#Nhúng',
            savedAt: Date.now(),
          },
        ]),
      );
      localStorage.setItem(
        'mmh:cache:weather',
        JSON.stringify({
          ts: Date.now(),
          data: {
            loc: { name: 'Audit', lat: 20.94, lon: 105.97, source: 'default' },
            t: 25,
            feels: 25,
            rh: 65,
            dew: 18,
            code: 0,
            isDay: 1,
            wind: 5,
            windDeg: 0,
            tmin: 20,
            tmax: 30,
            rainMax: 10,
            rainNow: '5<span id="xss-rain">X</span>',
            uv: 3,
            pm25: 10,
            pm10: 20,
            aqi: 30,
            hourly: [],
          },
        }),
      );

      const [notesMod, settingsMod, telMod, storageMod] = await Promise.all([
        import('./js/notes.js'),
        import('./js/settings.js'),
        import('./js/telemetry.js'),
        import('./js/storage.js'),
      ]);
      notesMod.renderBookmarks();
      settingsMod.render();
      telMod.init();

      const exported = storageMod.exportAll({ includeKey: false });
      const res = {
        pkgCached,
        xssLat: document.getElementById('xss-lat') !== null,
        xssBm: document.getElementById('xss-bm') !== null,
        xssRain: document.getElementById('xss-rain') !== null,
        bmHref: document.querySelector('#pane-bookmarks a.title')?.getAttribute('href'),
        domGkeyAttr: document.querySelector('#set-gkey')?.getAttribute('value'),
        domSyncAttr: document.querySelector('#set-synccode')?.getAttribute('value'),
        exportHasSyncCode: Boolean(exported?.data?.settings?.syncCode),
        exportHasGeminiKey: Boolean(exported?.data?.settings?.geminiKey),
        exportHasGroqKey: Boolean(exported?.data?.settings?.groqKey),
      };
      localStorage.clear();
      return res;
    });

    expect(result.pkgCached).toBe(false);
    expect(result.xssLat).toBe(false);
    expect(result.xssBm).toBe(false);
    expect(result.xssRain).toBe(false);
    expect(result.bmHref).toBe('#');
    expect(result.domGkeyAttr).toBeNull();
    expect(result.domSyncAttr).toBeNull();
    expect(result.exportHasSyncCode).toBe(false);
    expect(result.exportHasGeminiKey).toBe(false);
    expect(result.exportHasGroqKey).toBe(false);
    expect(pageErrors).toEqual([]);
  });
});
