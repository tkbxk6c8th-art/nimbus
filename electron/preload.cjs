const { contextBridge, ipcRenderer, webUtils } = require("electron");

window.addEventListener("drop", (event) => {
  if (!event.isTrusted || !(event.target instanceof Element) || !event.target.closest("[data-file-dropzone]")) return;
  event.preventDefault();
  const paths = Array.from(event.dataTransfer?.files ?? [], (file) => webUtils.getPathForFile(file));
  ipcRenderer.send("files:delete-dropped", paths);
}, true);

window.addEventListener("change", (event) => {
  const input = event.target;
  if (!event.isTrusted || !(input instanceof HTMLInputElement) || input.id !== "files-to-delete") return;
  const paths = Array.from(input.files ?? [], (file) => webUtils.getPathForFile(file));
  ipcRenderer.send("files:delete-dropped", paths);
}, true);

contextBridge.exposeInMainWorld("nimbusDesktop", {
  onDeleteResult(callback) {
    const listener = (_event, result) => callback(result);
    ipcRenderer.on("files:delete-result", listener);
    return () => ipcRenderer.removeListener("files:delete-result", listener);
  },
  uninstall() {
    return ipcRenderer.invoke("app:uninstall");
  }
});
