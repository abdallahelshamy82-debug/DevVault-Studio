# DevVault Studio v2.0.0 (Web & Windows Desktop)

**Offline-First API Runner, Zero-Knowledge AES-256 Secrets Vault & Crypto Workbench**

- **Live Web App (Custom Domain & Vercel):** [https://devvault.magixa.tech](https://devvault.magixa.tech)
- **Direct Windows Installer (`.exe`):** [`DevVault-Studio-Setup.exe`](https://devvault.magixa.tech/download/windows) | [GitHub Releases](https://github.com/abdallahelshamy82-debug/DevVault-Studio/releases/latest)
- **Installer Integrity Checksums:** [`SHA256SUMS.txt`](https://github.com/abdallahelshamy82-debug/DevVault-Studio/releases/latest/download/SHA256SUMS.txt)

DevVault Studio is a hybrid **Next.js 15 (App Router)** + **Electron 35** developer security workbench built around real Node.js HTTP execution and client-side Web Crypto APIs (**Zero Mock Data**).

> **Bilingual UI (English + Arabic):** Instant EN/AR language switching keeping desktop chrome, sidebar navigation, window controls, and code blocks cleanly in LTR while rendering Arabic prose in natural RTL.

---

## Core Modules (`v2.0.0`)

1. **CORS-Free REST API Runner (`/api/request-proxy`)**
   - Live `GET/POST/PUT/PATCH/DELETE` execution with `Params`, `Headers`, `Auth` (`Bearer`, `Basic`, `API Key`), `JSON Body`, `{{VAULT_VAR}}` template injection, and syntax-highlighted `JsonViewer`.
   - **1-Click cURL Importer**, **Postman Collection v2.1 Import/Export**, **Visual Response Assertions** (`status_eq`, `latency_lt`, `json_path_eq`, `json_path_exists`, `header_contains`, `body_contains`), and **Baseline Response Diff**.
   - **Hardened Cloud SSRF Guard:** Blocks loopback/RFC1918/metadata/IPv4-mapped IPv6 targets, pins outbound sockets to pre-validated IPs to block DNS rebinding, manually validates every redirect hop, strips cross-origin auth/cookie headers, enforces a 5 MB response cap + 15s timeout + sliding-window rate limit, and enforces **Zero-Logging**; `localhost`/LAN API testing remains available in local Windows Desktop mode.
2. **Zero-Knowledge AES-256-GCM Secrets Vault**
   - `PBKDF2-SHA256` (`210,000` iterations) + random `128-bit` Salt & `96-bit` IV via browser Web Crypto API. Passphrases never touch disk or network storage; only encrypted `{ salt, iv, ciphertext }` envelopes persist in `localStorage`. Includes `.env` & `.devvault.enc` import/export.
3. **Instant 6-Language Codegen**
   - Live generation for `Next.js Fetch`, `TypeScript Axios`, `React Native`, `cURL`, `Python (requests)`, and `Rust (reqwest)` with optional secret masking.
4. **Expanded Crypto & Encoding Lab**
   - **JWT Inspector & Signer:** Live countdown, `HS256/384/512` sign & verify, plus **Asymmetric PEM Public Key Verification (`RS256/384/512`, `ES256/384/512`)** and 1-click RS256 keypair demo.
   - **SHA & HMAC Digests:** `SHA-256`, `SHA-512`, `HMAC-SHA256`, `HMAC-SHA512` with constant-time comparator.
   - **Encoders & CSPRNG Keygen:** UTF-8-safe `Base64 / Base64URL`, `URL Encode/Decode`, `UUID v4`, and unbiased `CSPRNG` secret / API-key generator.

---

## Verification & Build Commands

```bash
npm install
npm test            # Unit & security tests (SSRF, Vault, cURL, Postman, Assertions, Diff, JWT/Crypto)
npm run typecheck   # TypeScript strict check
npm run lint        # ESLint
npm run build       # Production Next.js build
npm run electron:dist  # Builds standalone DevVault-Studio-Setup.exe & DevVault-Studio-Portable.exe
```

## Download, Integrity & Code Signing

- Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/) (see [`CODE_SIGNING_POLICY.md`](CODE_SIGNING_POLICY.md) & [`SECURITY.md`](SECURITY.md)).
- Verify downloaded installers in PowerShell with `Get-FileHash .\DevVault-Studio-Setup.exe -Algorithm SHA256` against [`SHA256SUMS.txt`](https://github.com/abdallahelshamy82-debug/DevVault-Studio/releases/latest/download/SHA256SUMS.txt).
