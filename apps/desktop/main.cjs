"use strict";

const { app, BrowserWindow, Menu, shell } = require("electron");

const APP_BASE_URL = (
  process.env.SAMANVAY_APP_URL || "http://localhost:3000"
).replace(/\/+$/, "");
const CHECKIN_URL = `${APP_BASE_URL}/desktop-checkin`;

let appOrigin = "http://localhost:3000";
try {
  appOrigin = new URL(APP_BASE_URL).origin;
} catch {
  // Keep default localhost origin if SAMANVAY_APP_URL is malformed
}

/** @type {BrowserWindow | null} */
let mainWindow = null;

// Enforce single running instance of the Check-In companion
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
}

function isInternalAppUrl(targetUrl) {
  try {
    return new URL(targetUrl).origin === appOrigin;
  } catch {
    return false;
  }
}

function openExternalSafely(targetUrl) {
  if (/^https?:\/\//i.test(targetUrl)) {
    void shell.openExternal(targetUrl);
  }
}

function buildOfflineHtml(failedUrl, errorDescription) {
  const safeUrl = String(failedUrl || CHECKIN_URL).replace(/[<>&"]/g, "");
  const safeErr = String(errorDescription || "Connection failed").replace(
    /[<>&"]/g,
    ""
  );
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Samanvay Check-In — Offline</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0F1035;
      color: #F4F7FA;
      padding: 24px;
      box-sizing: border-box;
    }
    .card {
      width: 100%;
      max-width: 360px;
      background: #181240;
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 16px;
      padding: 24px;
      text-align: center;
    }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 13px; color: #cbd5e1; margin: 0 0 16px; line-height: 1.5; }
    code {
      display: block;
      font-size: 11px;
      background: rgba(0,0,0,0.28);
      padding: 8px 10px;
      border-radius: 8px;
      margin-bottom: 16px;
      word-break: break-all;
      color: #93c5fd;
    }
    button {
      background: #1CA39E;
      color: #ffffff;
      border: none;
      border-radius: 10px;
      padding: 10px 18px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover { opacity: 0.92; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Unable to reach Samanvay</h1>
    <p>${safeErr}</p>
    <code>${safeUrl}</code>
    <button onclick="window.location.href='${safeUrl}'">Retry Connection</button>
  </div>
</body>
</html>`;
}

function buildApplicationMenu() {
  const isMac = process.platform === "darwin";

  /** @type {Electron.MenuItemConstructorOptions[]} */
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
        ]
      : []),
    {
      label: "Samanvay",
      submenu: [
        {
          label: "Daily Check-In",
          click: () => {
            if (mainWindow) {
              void mainWindow.loadURL(CHECKIN_URL);
            }
          },
        },
        {
          label: "Open Full Portal in Browser",
          click: () => openExternalSafely(APP_BASE_URL),
        },
        { type: "separator" },
        { role: "reload" },
        { role: "forceReload" },
        ...(!isMac ? [{ type: "separator" }, { role: "quit" }] : []),
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/**
 * Tray-ready hook: attach a `Tray` instance here when bundling platform tray
 * icons (e.g., `assets/trayTemplate.png` on macOS or `assets/tray.ico` on Windows).
 */
function setupTrayIfAvailable() {
  // Intentionally lightweight until platform-specific tray icon assets are added.
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 440,
    height: 700,
    minWidth: 380,
    minHeight: 580,
    resizable: true,
    maximizable: false,
    title: "Samanvay — Daily Check-In",
    backgroundColor: "#0F1035",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  // Open popups / external links in the user's default system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isInternalAppUrl(url)) {
      event.preventDefault();
      openExternalSafely(url);
    }
  });

  mainWindow.webContents.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      const html = buildOfflineHtml(validatedURL, errorDescription);
      void mainWindow?.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
      );
    }
  );

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(CHECKIN_URL);
}

app.whenReady().then(() => {
  buildApplicationMenu();
  createMainWindow();
  setupTrayIfAvailable();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else {
      mainWindow?.show();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
