const { app, BrowserWindow, ipcMain, shell, dialog, session, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");
const net = require("net");
const { spawn, spawnSync } = require("child_process");
const { checkForUpdate, downloadFile, buildTempInstallerPath } = require("./updater");

let mainWindow = null;
let serverProcess = null;
let serverStderrTail = "";
let allowedOrigin = null;
let activeServerUrl = null;

function assertTrustedSender(event) {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    throw new Error("Untrusted IPC sender");
  }
  if (!allowedOrigin || !event.senderFrame || !event.senderFrame.url) {
    throw new Error("Untrusted IPC sender frame");
  }
  let frameOrigin;
  try {
    frameOrigin = new URL(event.senderFrame.url).origin;
  } catch {
    throw new Error("Invalid IPC sender frame URL");
  }
  if (frameOrigin !== allowedOrigin) {
    throw new Error("Untrusted IPC sender origin");
  }
}

function findFreePort(startPort = 3410) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", () => {
      findFreePort(startPort + 1).then(resolve).catch(reject);
    });
    server.listen(startPort, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : startPort;
      server.close(() => resolve(port));
    });
  });
}

function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const parsed = new URL(url);
      const socket = net.createConnection(
        { host: parsed.hostname, port: Number(parsed.port) || 80 },
        () => {
          socket.end();
          resolve();
        }
      );
      socket.on("error", () => {
        socket.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error("Timed out waiting for embedded DevVault Studio server."));
        } else {
          setTimeout(check, 250);
        }
      });
    };
    check();
  });
}

async function startStandaloneServer() {
  const port = await findFreePort(3410);
  const standaloneDir = app.isPackaged
    ? path.join(process.resourcesPath, "standalone")
    : path.join(app.getAppPath(), ".next", "standalone");
  const serverEntry = path.join(standaloneDir, "server.js");

  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      `Standalone Next.js server not found at ${serverEntry}. Run "npm run build" first.`
    );
  }

  serverStderrTail = "";
  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: standaloneDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      DEVVAULT_DESKTOP_MODE: "1",
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
    },
    stdio: ["ignore", "ignore", "pipe"],
    windowsHide: true,
  });

  if (serverProcess.stderr) {
    serverProcess.stderr.setEncoding("utf8");
    serverProcess.stderr.on("data", (chunk) => {
      serverStderrTail = (serverStderrTail + chunk).slice(-4096);
    });
  }

  const url = `http://127.0.0.1:${port}`;
  try {
    await waitForServer(url);
  } catch (err) {
    const tail = serverStderrTail.trim();
    throw new Error(
      tail
        ? `${err instanceof Error ? err.message : String(err)} Server stderr: ${tail}`
        : err instanceof Error
          ? err.message
          : String(err)
    );
  }
  activeServerUrl = url;
  return url;
}

function terminateServerProcess() {
  activeServerUrl = null;
  if (!serverProcess) return;
  const pid = serverProcess.pid;
  try {
    if (!serverProcess.killed) {
      serverProcess.kill();
    }
  } catch {
    // Ignore termination errors
  }
  if (process.platform === "win32" && pid) {
    try {
      spawnSync(
        path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"),
        ["/PID", String(pid), "/T", "/F"],
        { windowsHide: true, timeout: 4000 }
      );
    } catch {
      // Ignore taskkill cleanup errors
    }
  }
  serverProcess = null;
}

function isPermittedNavigation(targetUrl) {
  if (!allowedOrigin) return false;
  try {
    return new URL(targetUrl).origin === allowedOrigin;
  } catch {
    return false;
  }
}

async function createWindow() {
  const startUrl = process.env.ELECTRON_START_URL;
  let targetUrl = startUrl;

  if (!targetUrl) {
    if (app.isPackaged) {
      targetUrl = await startStandaloneServer();
    } else {
      targetUrl = "http://127.0.0.1:3001";
    }
  }

  allowedOrigin = new URL(targetUrl).origin;
  const iconPath = path.join(__dirname, "assets", "icon.ico");
  const windowIcon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;

  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1080,
    minHeight: 700,
    frame: false,
    titleBarStyle: "hidden",
    backgroundColor: "#09090E",
    show: false,
    icon: windowIcon,
    title: "DevVault Studio — Offline-First API Runner, AES-256 Secrets Vault & Crypto Workbench",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.on("maximize", () => {
    mainWindow?.webContents.send("window:maximized-change", true);
  });

  mainWindow.on("unmaximize", () => {
    mainWindow?.webContents.send("window:maximized-change", false);
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.webContents.on("will-navigate", (event, navUrl) => {
    if (!isPermittedNavigation(navUrl)) {
      event.preventDefault();
      if (navUrl.startsWith("https://") || navUrl.startsWith("http://")) {
        shell.openExternal(navUrl);
      }
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  await mainWindow.loadURL(targetUrl);
}

ipcMain.handle("window:minimize", (event) => {
  assertTrustedSender(event);
  mainWindow?.minimize();
});

ipcMain.handle("window:toggle-maximize", (event) => {
  assertTrustedSender(event);
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

ipcMain.handle("window:close", (event) => {
  assertTrustedSender(event);
  mainWindow?.close();
});

ipcMain.handle("window:is-maximized", (event) => {
  assertTrustedSender(event);
  return mainWindow ? mainWindow.isMaximized() : false;
});

ipcMain.handle("app:get-info", (event) => {
  assertTrustedSender(event);
  return {
    isElectron: true,
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    chromeVersion: process.versions.chrome,
    nodeVersion: process.versions.node,
    appVersion: app.getVersion(),
    serverUrl: activeServerUrl,
  };
});

ipcMain.handle("app:save-file", async (event, { content, defaultName, extensionLabel, extension }) => {
  assertTrustedSender(event);
  if (!mainWindow) return { saved: false };
  const safeExt = String(extension || "enc").replace(/[^a-zA-Z0-9._-]/g, "");
  const safeName = path.basename(String(defaultName || `vault.${safeExt}`));
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: "Save DevVault File",
    defaultPath: path.join(app.getPath("documents"), safeName),
    filters: [{ name: String(extensionLabel || "File"), extensions: [safeExt] }],
  });
  if (canceled || !filePath) return { saved: false, canceled: true };
  fs.writeFileSync(filePath, String(content ?? ""), "utf8");
  return { saved: true, filePath };
});

ipcMain.handle("app:check-update", async (event) => {
  assertTrustedSender(event);
  return checkForUpdate(app.getVersion());
});

ipcMain.handle("app:install-update", async (event, downloadUrl) => {
  assertTrustedSender(event);
  if (typeof downloadUrl !== "string" || !downloadUrl.startsWith("https://github.com/")) {
    return { started: false, error: "Invalid update download origin." };
  }
  try {
    const destPath = buildTempInstallerPath(app.getPath("temp"));
    await downloadFile(downloadUrl, destPath);
    const launchErr = await shell.openPath(destPath);
    if (launchErr) {
      return { started: false, error: launchErr };
    }
    setTimeout(() => {
      app.quit();
    }, 600);
    return { started: true, installerPath: destPath };
  } catch (err) {
    return {
      started: false,
      error: err instanceof Error ? err.message : "Failed to download installer.",
    };
  }
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await createWindow();
    } catch (err) {
      console.error("Failed to start DevVault Studio:", err);
      app.quit();
    }
  });

  app.on("window-all-closed", () => {
    terminateServerProcess();
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("before-quit", () => {
    terminateServerProcess();
  });
}
