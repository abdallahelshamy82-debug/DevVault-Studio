const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");

function findCachedRcedit() {
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  const cacheRoot = path.join(localAppData, "electron-builder", "Cache", "winCodeSign");
  if (!fs.existsSync(cacheRoot)) return null;

  for (const entry of fs.readdirSync(cacheRoot)) {
    const candidate = path.join(cacheRoot, entry, "rcedit-x64.exe");
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "win32") {
    return;
  }

  const projectDir = context.packager.projectDir;
  const exePath = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.exe`
  );
  const iconPath = path.join(projectDir, "electron", "assets", "icon.ico");
  const appBuilderBin = path.join(
    projectDir,
    "node_modules",
    "app-builder-bin",
    "win",
    "x64",
    "app-builder.exe"
  );

  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) {
    throw new Error(`[after-pack] Missing binary or icon asset (${exePath}, ${iconPath})`);
  }

  const version = context.packager.appInfo.version || "2.0.0";
  const winVer = `${version.split("-")[0]}.0`;

  const rceditArgs = [
    exePath,
    "--set-icon",
    iconPath,
    "--set-version-string",
    "FileDescription",
    "DevVault Studio — Offline-First API Runner, AES-256 Secrets Vault & Crypto Workbench",
    "--set-version-string",
    "ProductName",
    "DevVault Studio",
    "--set-version-string",
    "CompanyName",
    "Magixa",
    "--set-version-string",
    "LegalCopyright",
    "Copyright © 2026 Magixa (magixa.tech)",
    "--set-version-string",
    "InternalName",
    "DevVault Studio",
    "--set-version-string",
    "OriginalFilename",
    "DevVault Studio.exe",
    "--set-file-version",
    winVer,
    "--set-product-version",
    winVer,
  ];

  const cachedRcedit = findCachedRcedit();
  if (cachedRcedit) {
    execFileSync(cachedRcedit, rceditArgs, { stdio: "inherit" });
  } else {
    const sevenZipDir = path.join(projectDir, "node_modules", "7zip-bin", "win", "x64");
    const nextPath = fs.existsSync(sevenZipDir)
      ? `${sevenZipDir};${process.env.PATH || ""}`
      : process.env.PATH;
    execFileSync(appBuilderBin, ["rcedit", "--args", JSON.stringify(rceditArgs)], {
      stdio: "inherit",
      env: { ...process.env, PATH: nextPath },
    });
  }

  console.log(
    `[after-pack] Embedded custom DevVault icon and Magixa PE metadata into ${path.basename(exePath)}`
  );
};
