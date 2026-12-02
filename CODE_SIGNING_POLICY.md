# DevVault Studio — Code Signing Policy

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

## 1. Team Roles & Governance

All project maintainers enforce Multi-Factor Authentication (MFA) on GitHub and SignPath accounts.

| Role | Member / Identity | Responsibilities |
| :--- | :--- | :--- |
| **Committers / Authors** | `abdallahelshamy82-debug` (Abdallah Elshamy / Magixa) | Source code authoring, test verification, and maintenance |
| **Reviewers** | `abdallahelshamy82-debug` (Abdallah Elshamy / Magixa) | Code review, security checks, and CI validation |
| **Approvers** | `abdallahelshamy82-debug` (Abdallah Elshamy / Magixa) | Approving release signing requests on SignPath.io |

## 2. Build & Provenance

- Official Windows release installers (`DevVault-Studio-Setup.exe`, `DevVault-Studio-Portable.exe`) are built strictly from tagged commits in the public repository (`abdallahelshamy82-debug/DevVault-Studio`).
- Automated builds execute on official GitHub-hosted `windows-latest` runners via [`.github/workflows/release-windows.yml`](.github/workflows/release-windows.yml) after passing `npm test`, `npm run typecheck`, and `npm run lint`.

## 3. Privacy Policy & Network Behavior

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

- **Zero Telemetry / Analytics:** DevVault Studio collects zero analytics or background telemetry.
- **Zero-Knowledge Local Vault:** Secrets encrypted in the AES-256-GCM vault never leave the user's device unless the user explicitly substitutes `{{VAR}}` into an HTTP request they execute themselves.
- **Update Check:** In Windows Desktop mode, the updater performs a read-only check against GitHub Releases (`api.github.com`) for `DevVault-Studio` latest version metadata without transmitting user data.

## 4. License

Released cleanly under the OSI-approved **MIT License** ([`LICENSE`](LICENSE)).
