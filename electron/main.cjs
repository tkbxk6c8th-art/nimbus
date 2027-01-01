const { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { inspectDroppedFiles, permanentlyDeleteFiles } = require("./file-cleanup.cjs");

const DIST_DIR = path.resolve(__dirname, "../dist");
let mainWindow;

protocol.registerSchemesAsPrivileged([
  { scheme: "nimbus", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
]);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 720,
    minWidth: 720,
    minHeight: 520,
    title: "Nimbus",
    backgroundColor: "#0c0e12",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("nimbus://app/")) event.preventDefault();
  });
  mainWindow.loadURL("nimbus://app/index.html");
}

ipcMain.on("files:delete-dropped", (event, paths) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return;
  void confirmAndDeleteFiles(paths).then(
    (result) => {
      if (!event.sender.isDestroyed()) event.sender.send("files:delete-result", result);
    },
    (error) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send("files:delete-result", {
          error: error instanceof Error ? error.message : "Nimbus could not process these files.",
          results: []
        });
      }
    }
  );
});

async function confirmAndDeleteFiles(paths) {
  const inspection = await inspectDroppedFiles(paths);
  if (inspection.files.length === 0) return { results: inspection.results };

  const names = inspection.files.slice(0, 8).map((file) => file.name.replace(/[\r\n]/g, " "));
  const remaining = inspection.files.length - names.length;
  const confirmation = await dialog.showMessageBox(mainWindow, {
    type: "warning",
    title: "Delete files permanently?",
    message: `Permanently delete ${inspection.files.length} file${inspection.files.length === 1 ? "" : "s"}?`,
    detail: [
      "This cannot be undone.",
      "",
      ...names,
      ...(remaining > 0 ? [`and ${remaining} more`] : [])
    ].join("\n"),
    buttons: ["Cancel", "Delete permanently"],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  });

  if (confirmation.response !== 1) {
    return {
      cancelled: true,
      results: [
        ...inspection.results,
        ...inspection.files.map(({ name }) => ({
          name,
          ok: false,
          error: "Cancelled; no files were deleted."
        }))
      ]
    };
  }

  const deleted = await permanentlyDeleteFiles(inspection.files.map((file) => file.path));
  return { results: [...inspection.results, ...deleted] };
}

ipcMain.handle("app:uninstall", async (event) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    return { ok: false, error: "The request did not come from the Nimbus window." };
  }
  if (process.platform !== "darwin" || !app.isPackaged) {
    return { ok: false, error: "Uninstall is available only in an installed macOS app." };
  }

  const bundlePath = path.resolve(path.dirname(process.execPath), "../..");
  const appDataRoot = path.resolve(app.getPath("appData"));
  const userDataPath = path.resolve(app.getPath("userData"));
  if (
    path.basename(bundlePath) !== "Nimbus.app" ||
    path.dirname(userDataPath) !== appDataRoot ||
    path.basename(userDataPath) !== "Nimbus"
  ) {
    return { ok: false, error: "Nimbus could not safely identify its install and data folders." };
  }

  const confirmation = await dialog.showMessageBox(mainWindow, {
    type: "warning",
    title: "Uninstall Nimbus?",
    message: "Move Nimbus to the Trash and permanently erase its saved app data?",
    detail: "This removes the app bundle, macros, settings, and local chat history. The app data cannot be recovered.",
    buttons: ["Cancel", "Uninstall and erase data"],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  });
  if (confirmation.response !== 1) return { ok: false, cancelled: true };

  try {
    await shell.trashItem(bundlePath);
  } catch (error) {
    return {
      ok: false,
      error: `Nimbus could not be moved to the Trash: ${error instanceof Error ? error.message : "unknown error"}`
    };
  }

  try {
    await fs.rm(userDataPath, { recursive: true, force: true });
  } catch (error) {
    setTimeout(() => app.quit(), 250);
    return {
      ok: false,
      error: `Nimbus was moved to the Trash, but its app data could not be erased: ${error instanceof Error ? error.message : "unknown error"}`
    };
  }

  setTimeout(() => app.quit(), 250);
  return { ok: true };
});

app.whenReady().then(() => {
  protocol.handle("nimbus", (request) => {
    let requestPath;
    try {
      requestPath = decodeURIComponent(new URL(request.url).pathname);
    } catch {
      return new Response("Invalid path", { status: 400 });
    }
    const filePath = path.resolve(DIST_DIR, `.${requestPath}`);
    if (!filePath.startsWith(`${DIST_DIR}${path.sep}`)) {
      return new Response("Not found", { status: 404 });
    }
    return net.fetch(pathToFileURL(filePath).toString());
  });
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
