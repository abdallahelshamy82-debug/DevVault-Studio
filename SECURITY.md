# Security Policy

## Supported Versions

Only the latest release branch (`2.x`) receives active security fixes and binary updates:

| Version | Supported |
| :--- | :--- |
| `2.0.x` | Yes |
| `< 2.0` | No |

## Security Architecture Highlights

- **Zero-Knowledge Vault (`src/lib/vaultCrypto.ts`)**: Passphrases never leave client memory. Encryption keys are derived locally with `PBKDF2-SHA256` (`210,000` iterations) and random `128-bit` salt + `96-bit` IV for `AES-256-GCM`. Only `{ salt, iv, ciphertext }` envelopes touch `localStorage`.
- **Hardened Request Proxy (`src/lib/server/ssrf-guard.ts`, `/api/request-proxy`)**: In cloud deployments, loopback, RFC 1918, cloud metadata (`169.254.0.0/16`), IPv6 ULA/link-local, IPv4-mapped IPv6 (`::ffff:...`), and sensitive ports are strictly blocked, outbound sockets are pinned to validated IPs to prevent DNS rebinding, cross-origin redirect auth/cookie headers are stripped, and request headers/bodies are never logged.

## Reporting a Vulnerability

Please report security vulnerabilities responsibly to **`support@magixa.tech`** with reproduction details before public disclosure.
