const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const http = require("http");

let mainWindow;
let setupWindow;
let backendProcess;

const PORT = Number(process.env.EMAR_PORT || 5000);
const configPath = () => path.join(app.getPath("userData"), "emar.json");

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath(), "utf8"));
  } catch {
    return null;
  }
}

function writeConfig(config) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2), "utf8");
}

function ensureDesktopShortcut() {
  if (process.platform !== "win32" || !app.isPackaged) {
    return;
  }

  const shortcutPath = path.join(app.getPath("desktop"), "MediBridge eMAR.lnk");
  if (fs.existsSync(shortcutPath)) {
    return;
  }

  const created = shell.writeShortcutLink(shortcutPath, "create", {
    target: process.execPath,
    description: "MediBridge eMAR",
    icon: process.execPath,
    iconIndex: 0,
    appUserModelId: "com.medibridge.emar"
  });

  if (!created) {
    dialog.showErrorBox(
      "Desktop shortcut could not be created",
      `Windows could not create the MediBridge eMAR shortcut at:\n${shortcutPath}`
    );
  }
}

function getPaths() {
  if (app.isPackaged) {
    return {
      backend: path.join(process.resourcesPath, "backend"),
      frontend: path.join(process.resourcesPath, "frontend")
    };
  }
  return {
    backend: path.join(app.getAppPath(), "backend"),
    frontend: path.join(app.getAppPath(), "frontend")
  };
}

function waitForBackend(timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const probe = () => {
      http.get(`http://127.0.0.1:${PORT}/healthz`, (response) => {
        if (response.statusCode === 200) {
          resolve();
        } else if (Date.now() - started >= timeoutMs) {
          reject(new Error("The eMAR backend did not become ready."));
        } else {
          setTimeout(probe, 250);
        }
      }).on("error", () => {
        if (Date.now() - started >= timeoutMs) {
          reject(new Error("The eMAR backend could not be reached."));
        } else {
          setTimeout(probe, 250);
        }
      });
    };
    probe();
  });
}

async function createAppWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: "MediBridge eMAR",
    icon: path.join(app.getAppPath(), "assets", "medibridge.png"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadURL(`http://127.0.0.1:${PORT}/login.html`);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

async function createSetupWindow() {
  setupWindow = new BrowserWindow({
    width: 560,
    height: 440,
    resizable: false,
    title: "MediBridge eMAR Setup",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  setupWindow.loadFile(path.join(__dirname, "setup.html"));
  setupWindow.on("closed", () => {
    setupWindow = null;
  });
}

function startBackend(config) {
  const paths = getPaths();
  const env = {
    ...process.env,
    NODE_ENV: "development",
    PORT: String(PORT),
    MONGODB_URI: config.mongodbUri,
    JWT_SECRET: config.jwtSecret,
    JWT_ISSUER: "emar-desktop",
    JWT_AUDIENCE: "emar-desktop-clients",
    APP_BASE_URL: `http://127.0.0.1:${PORT}`,
    STORAGE_DRIVER: "local",
    SEED_ON_BOOT: "false",
    REQUIRE_DB_TRANSACTIONS: "false"
  };

  const nodeOptions = {
    cwd: paths.backend,
    env,
    stdio: ["ignore", "pipe", "pipe"]
  };

  env.ELECTRON_RUN_AS_NODE = "1";
  backendProcess = spawn(process.execPath, [path.join(paths.backend, "index.js")], nodeOptions);

  backendProcess.stdout.on("data", (data) => console.log(`[eMAR] ${data}`.trim()));
  backendProcess.stderr.on("data", (data) => console.error(`[eMAR] ${data}`.trim()));
  backendProcess.on("exit", (code) => {
    if (mainWindow && code !== 0) {
      dialog.showErrorBox("MediBridge eMAR stopped", `The backend exited with code ${code}.`);
    }
  });
}

ipcMain.handle("setup-save", async (_event, mongodbUri) => {
  const uri = String(mongodbUri || "").trim();
  if (!uri) {
    return { ok: false, error: "MongoDB connection URI is required." };
  }

  const existing = readConfig();
  const config = {
    mongodbUri: uri,
    jwtSecret: existing?.jwtSecret || crypto.randomBytes(48).toString("hex")
  };
  writeConfig(config);
  setupWindow?.close();

  startBackend(config);
  try {
    await waitForBackend();
    await createAppWindow();
    return { ok: true };
  } catch (error) {
    dialog.showErrorBox("MediBridge eMAR setup failed", error.message);
    await createSetupWindow();
    return { ok: false, error: error.message };
  }
});

app.whenReady().then(async () => {
  ensureDesktopShortcut();

  const config = readConfig();
  if (!config?.mongodbUri) {
    await createSetupWindow();
    return;
  }

  startBackend(config);
  try {
    await waitForBackend();
    await createAppWindow();
  } catch (error) {
    dialog.showErrorBox("MediBridge eMAR could not start", error.message);
  }

  app.on("activate", () => {
    if (!mainWindow) createAppWindow();
  });
});

app.on("before-quit", () => {
  if (backendProcess && !backendProcess.killed) {
    backendProcess.kill();
  }
});
