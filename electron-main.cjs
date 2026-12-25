const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const { pathToFileURL } = require('url');
let serverModule, tunnel, mainWindow;
function startTunnel() {
  const binary = path.join(__dirname, 'cloudflared.exe');
  tunnel = spawn(binary, ['tunnel', '--url', 'http://127.0.0.1:5177', '--no-autoupdate'], { windowsHide: true });
  let buffer = '';
  const onData = (chunk) => {
    buffer += chunk.toString();
    const match = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (match && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('together-tunnel', { detail: { url: ${JSON.stringify(match[0])} } }))`);
    }
  };
  tunnel.stdout?.on('data', onData); tunnel.stderr?.on('data', onData);
}
function createWindow() {
  mainWindow = new BrowserWindow({ width: 1440, height: 920, minWidth: 1000, minHeight: 680, backgroundColor: '#101219', autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: false } });
  mainWindow.loadURL('http://127.0.0.1:5177/');
}
app.whenReady().then(async () => {
  process.env.PORT = '5177'; process.env.TOGETHER_EMBEDDED = '1';
  serverModule = await import(pathToFileURL(path.join(__dirname, 'server.js')).href);
  createWindow();
  startTunnel();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { serverModule?.server?.close?.(); tunnel?.kill?.(); });
