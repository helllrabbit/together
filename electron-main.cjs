const { app, BrowserWindow } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
let serverModule;
function createWindow(){
  const win = new BrowserWindow({width:1440,height:920,minWidth:1000,minHeight:680,backgroundColor:'#101219',autoHideMenuBar:true,webPreferences:{contextIsolation:true,sandbox:false}});
  win.loadURL('http://127.0.0.1:5177');
}
app.whenReady().then(async()=>{
  process.env.PORT='5177';
  process.env.TOGETHER_EMBEDDED='1';
  serverModule = await import(pathToFileURL(path.join(__dirname,'server.js')).href);
  setTimeout(createWindow,700);
});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
app.on('before-quit',()=>{serverModule?.server?.close?.()});
