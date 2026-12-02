export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string | null;
  downloadUrl: string | null;
  publishedAt: string | null;
}

export interface DevVaultElectronAPI {
  isElectron: boolean;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
  getAppInfo: () => Promise<{
    isElectron: boolean;
    platform: string;
    arch: string;
    electronVersion: string;
    chromeVersion: string;
    nodeVersion: string;
    appVersion: string;
    serverUrl?: string | null;
  }>;
  saveFile: (payload: {
    content: string;
    defaultName: string;
    extensionLabel: string;
    extension: string;
  }) => Promise<{ saved: boolean; canceled?: boolean; filePath?: string }>;
  checkForUpdate?: () => Promise<AppUpdateInfo>;
  installUpdate?: (
    downloadUrl: string
  ) => Promise<{ started: boolean; installerPath?: string; error?: string }>;
  onMaximizedChange: (callback: (isMaximized: boolean) => void) => () => void;
}

declare global {
  interface Window {
    devvaultElectron?: DevVaultElectronAPI;
  }
}

export {};
