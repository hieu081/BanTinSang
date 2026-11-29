# Local QA setup
Run `./setup-env.ps1` in each new PowerShell terminal. Start the app in a separate terminal at http://127.0.0.1:8765. For a static-only preview, use `python -m http.server 8765 --bind 127.0.0.1` (only if Python is installed). This preview does not exercise server.py or Cloudflare APIs. For full application testing inspect server.py and use its actual startup command with test data. Change the port in playwright.config.mjs, MCP allowed origins and tests/lighthouse.ps1 together if necessary.

- `npm.cmd run qa:lint` checks a limited set of JavaScript rules.
- `npm.cmd run qa:format` checks formatting without rewriting files.
- `npm.cmd run qa:e2e` runs desktop/mobile smoke and accessibility tests.
- `npm.cmd run qa:report` opens the HTML report.
- `npm.cmd run qa:unit` requires real unit tests; none were invented.
- `npm.cmd run qa:lighthouse` creates a local HTML report.

Restart Antigravity and verify workspace MCP servers. Context7 uses an external documentation service; do not send secrets or private source. Playwright uses a separate browser; local installation and origin options are not an OS sandbox. Do not test production or real accounts. Verify Git tracking separately; .gitignore does not untrack files. Existing config files were preserved, so review any SKIP messages. No application source was modified. No test success is claimed until run locally.