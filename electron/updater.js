const https = require("https");
const fs = require("fs");
const path = require("path");

const GITHUB_LATEST_API =
  "https://api.github.com/repos/abdallahelshamy82-debug/DevVault-Studio/releases/latest";

function normalizeVersion(v) {
  return String(v || "")
    .trim()
    .replace(/^v/i, "")
    .split("-")[0]
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
}

function isNewerVersion(latest, current) {
  const a = normalizeVersion(latest);
  const b = normalizeVersion(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

function fetchJson(url, maxRedirects = 3) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          "User-Agent": "DevVault-Studio-Updater/2.0",
          Accept: "application/vnd.github+json",
        },
        timeout: 8000,
      },
      (res) => {
        if (
          res.headers.location &&
          [301, 302, 307, 308].includes(res.statusCode || 0) &&
          maxRedirects > 0
        ) {
          res.resume();
          fetchJson(res.headers.location, maxRedirects - 1).then(resolve).catch(reject);
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          if ((res.statusCode || 500) >= 400) {
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("Request timeout")));
    req.on("error", reject);
  });
}

function downloadFile(url, destPath, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          "User-Agent": "DevVault-Studio-Updater/2.0",
          Accept: "application/octet-stream",
        },
        timeout: 60000,
      },
      (res) => {
        if (
          res.headers.location &&
          [301, 302, 307, 308].includes(res.statusCode || 0) &&
          maxRedirects > 0
        ) {
          res.resume();
          downloadFile(res.headers.location, destPath, maxRedirects - 1).then(resolve).catch(reject);
          return;
        }
        if ((res.statusCode || 500) >= 400) {
          res.resume();
          reject(new Error(`Download failed with HTTP ${res.statusCode}`));
          return;
        }
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        const out = fs.createWriteStream(destPath);
        res.pipe(out);
        out.on("finish", () => {
          out.close(() => resolve(destPath));
        });
        out.on("error", (err) => {
          try {
            fs.unlinkSync(destPath);
          } catch {
            // Ignore cleanup failure
          }
          reject(err);
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("Download timed out")));
    req.on("error", reject);
  });
}

async function checkForUpdate(currentVersion) {
  try {
    const release = await fetchJson(GITHUB_LATEST_API);
    const latestVersion = String(release.tag_name || "").replace(/^v/i, "");
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const setupAsset =
      assets.find((a) => typeof a.name === "string" && /Setup.*\.exe$/i.test(a.name)) ||
      assets.find((a) => typeof a.name === "string" && /\.exe$/i.test(a.name));

    const updateAvailable = Boolean(latestVersion) && isNewerVersion(latestVersion, currentVersion);
    return {
      currentVersion,
      latestVersion: latestVersion || currentVersion,
      updateAvailable,
      releaseUrl: release.html_url || null,
      downloadUrl: setupAsset ? setupAsset.browser_download_url : null,
      publishedAt: release.published_at || null,
    };
  } catch {
    return {
      currentVersion,
      latestVersion: currentVersion,
      updateAvailable: false,
      releaseUrl: null,
      downloadUrl: null,
      publishedAt: null,
    };
  }
}

function buildTempInstallerPath(tempDir) {
  return path.join(tempDir, "DevVault-Studio-Setup-Update.exe");
}

module.exports = {
  isNewerVersion,
  checkForUpdate,
  downloadFile,
  buildTempInstallerPath,
};
