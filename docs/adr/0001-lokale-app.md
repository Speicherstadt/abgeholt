# 0001: Abgeholt is a local app

**Decision (December 2026):** Abgeholt runs on the user's computer, not in the cloud and for now not on a server.
It ships as one executable file per system (`bun build --compile`), without a desktop framework, and knows no other apps.

**Why local:** portals bind sessions to browser and IP (Cloudflare rejected a taken-over session for Claude), data
center IPs get more captchas, and passkeys are tied to the device.

**Rejected:**

- Tauri: Rust toolchain plus a sidecar for the Bun server. Electrobun: own young toolchain, one developer.
- Electron: port of the server to Node, large app. Iframe of portals: forbidden, cookies in the wrong browser.
- App-specific integrations: destinations get a file webhook or an e-mail, so any app can receive invoices.
