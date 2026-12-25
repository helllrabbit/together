const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const https = require('https');
const path = require('path');
const { pathToFileURL } = require('url');
const os = require('os');
const { autoUpdater } = require('electron-updater');
let serverModule, tunnel, mainWindow;
function startTunnel() { const binary=path.join(__dirname,'cloudflared.exe'); tunnel=spawn(binary,['tunnel','--url','http://127.0.0.1:5177','--no-autoupdate'],{windowsHide:true}); let buffer=''; const onData=chunk=>{buffer+=chunk.toString();const match=buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);if(match&&mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('together-tunnel',{detail:{url:${JSON.stringify(match[0])}}}))`)}; tunnel.stdout?.on('data',onData);tunnel.stderr?.on('data',onData); }
function checkUpdates(){https.get('https://api.github.com/repos/helllrabbit/together/releases/latest',{headers:{'User-Agent':'Together-App','Accept':'application/vnd.github+json'}},res=>{let data='';res.on('data',d=>data+=d);res.on('end',()=>{try{const rel=JSON.parse(data);const latest=String(rel.tag_name||'').replace(/^v/,'');if(latest&&latest!==app.getVersion()&&mainWindow&&!mainWindow.isDestroyed())mainWindow.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('together-update',{detail:{version:${JSON.stringify(latest)},url:${JSON.stringify(rel.html_url)}}}))`)}catch{}})}).on('error',()=>{});}
function getRadminIp(){ const nets=os.networkInterfaces(); for(const [name,items] of Object.entries(nets)){ for(const item of (items||[])){ if(item.family==='IPv4' && !item.internal && (item.address.startsWith('26.') || /radmin/i.test(name))) return item.address; } } return ''; }
function createWindow(){mainWindow=new BrowserWindow({width:1440,height:920,minWidth:1000,minHeight:680,backgroundColor:'#101219',autoHideMenuBar:true,webPreferences:{contextIsolation:true,sandbox:false}});const ip=getRadminIp(); mainWindow.loadURL('http://127.0.0.1:5177/?radmin='+encodeURIComponent(ip));}
autoUpdater.autoDownload = true; autoUpdater.autoInstallOnAppQuit = true; autoUpdater.on('update-downloaded', () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.executeJavaScript("window.dispatchEvent(new Event('together-update-downloaded'))"); });
app.whenReady().then(async()=>{process.env.PORT='5177';process.env.TOGETHER_EMBEDDED='1';serverModule=await import(pathToFileURL(path.join(__dirname,'server.js')).href);createWindow(); setTimeout(() => autoUpdater.checkForUpdatesAndNotify().catch(() => {}), 8000);setTimeout(checkUpdates,5000);});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});app.on('before-quit',()=>{serverModule?.server?.close?.();tunnel?.kill?.()});


