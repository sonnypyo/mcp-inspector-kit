# Contributing

Start with the [open issues](https://github.com/sonnypyo/mcp-inspector-kit/issues). A small synthetic response demonstrating a real mismatch is useful. Never post credentials, logs from private sessions, server addresses, personal paths or proprietary payloads.

1. Use Node.js 22 or 24. Run `npm ci --ignore-scripts` and `npm test`.
2. Add a failing test under `test/` before changing the shared evaluator in `docs/contract.js` or the runner in `lib/stdio.js`.
3. Run `npm run demo` and `npm run test:browser` with Google Chrome installed. The browser check serves fixtures in memory. Set `SCREENSHOTS` to an existing directory for captures.
4. For interactive work, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory docs` and visit http://127.0.0.1:8080/.
5. Explain the old behavior, new behavior, validation and remaining limitations. Keep the English and Korean instructions aligned.

We welcome small examples of read-only tools and improvements to assertion clarity. Use public fixtures you may redistribute. No live credentials or paid models are required. Contributions are licensed under MIT.
