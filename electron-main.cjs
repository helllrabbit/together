const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const { pathToFileURL } = require('url');
let serverModule, tunnel;
function startTunnel() {
  return new Promise((resolve) => {
    const binary = path.join(__dirname, 'cloudflared.exe');
    tunnel = spawn(binary, ['tunnel', '--url', 'http://127.0.0.1:5177', '--no-autoupdate'], { windowsHide: true });
    let buffer = '';
    const onData = (chunk) => { buffer += chunk.toString(); const match = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i); if (match) { cleanup(); resolve(match[0]); } };
    const cleanup = () => { tunnel.stdout?.removeListener('data', onData); tunnel.stderr?.removeListener('data', onData); };
    tunnel.stdout?.on('data', onData); tunnel.stderr?.on('data', onData);
    setTimeout(() => { cleanup(); resolve(''); }, 15000);
  });
}
function createWindow(signalUrl) {
  const win = new BrowserWindow({ width: 1440, height: 920, minWidth: 1000, minHeight: 680, backgroundColor: '#101219', autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: false } });
  const query = signalUrl ? `?signal=${encodeURIComponent(signalUrl)}` : '';
  win.loadURL(`http://127.0.0.1:5177/${query}`);
}
app.whenReady().then(async () => {
  process.env.PORT = '5177'; process.env.TOGETHER_EMBEDDED = '1';
  serverModule = await import(pathToFileURL(path.join(__dirname, 'server.js')).href);
  const signalUrl = await startTunnel();
  createWindow(signalUrl);
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { serverModule?.server?.close?.(); tunnel?.kill?.(); });
