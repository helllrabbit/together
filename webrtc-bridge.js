import { TogetherPeer } from './src/network.js';

function normalizeSignal(value) { const raw = (value || '').trim(); if (!raw) return 'ws://127.0.0.1:5177'; if (raw.startsWith('https://')) return raw.replace(/^https:/, 'wss:'); if (raw.startsWith('http://')) return raw.replace(/^http:/, 'ws:'); if (raw.startsWith('ws://') || raw.startsWith('wss://')) return raw.includes(':5177') || raw.includes('.trycloudflare.com') ? raw : `${raw}:5177`; return `ws://${raw}:5177`; }
const params = new URLSearchParams(location.search);
const querySignal = params.get('signal');
const radminIp = params.get('radmin');
const defaultSignal = normalizeSignal(querySignal || (radminIp ? `ws://${radminIp}:5177` : localStorage.getItem('together-signal-url')));
if (querySignal) localStorage.setItem('together-signal-url', defaultSignal);
const peer = new TogetherPeer({ signalUrl: defaultSignal });
let tunnelReady = Boolean(querySignal || radminIp);
window.addEventListener('together-tunnel', (event) => { const url = event.detail?.url; if (!url) return; peer.signalUrl = normalizeSignal(url); localStorage.setItem('together-signal-url', peer.signalUrl); tunnelReady = true; toast('Подключение готово'); });
let localStream = null;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
function toast(message) {
  const node = $('#toast');
  const label = $('#toastText');
  if (label) label.textContent = message;
  if (node) { node.classList.add('show'); clearTimeout(node._bridgeTimer); node._bridgeTimer = setTimeout(() => node.classList.remove('show'), 2400); }
}
function showRoom() { document.querySelector('.room-nav')?.classList.remove('hidden'); $('[data-view="room"]')?.click(); window.dispatchEvent(new CustomEvent('together-room-ready')); }
function codeLabel(code) { const label = $('#roomCodeLabel'); if (label) label.textContent = `${code.slice(0, 3)}-${code.slice(3)}`; }
function setVideo(stream, remote = false) {
  const video = $('#screenVideo');
  if (!video) return;
  video.srcObject = stream;
  video.muted = !remote;
  video.style.display = 'block';
  $('#stage')?.classList.add('live');
  $('#stagePlaceholder')?.classList.add('hidden');
  video.play().catch(() => {});
}
function stopLocal() {
  localStream?.getTracks().forEach((track) => track.stop());
  localStream = null;
  const video = $('#screenVideo');
  if (video) { video.srcObject = null; video.style.display = 'none'; video.muted = true; }
  $('#stage')?.classList.remove('live');
  $('#stagePlaceholder')?.classList.remove('hidden');
}
async function createRoom() {
  try {
    if (!tunnelReady) { toast('Подождите, подключение запускается…'); return; }
    const roomName = ($('#roomNameInput')?.value || 'Наша комната').trim() || 'Наша комната';
    const title = $('#roomName');
    if (title) title.textContent = roomName;
    $('#createModal')?.classList.remove('open');
    await peer.createRoom();
    toast('Подключение к серверу…');
  } catch (error) { toast(error.message || 'Не удалось создать комнату'); }
}
async function joinRoom() {
  const raw = ($('#joinCodeInput')?.value || '').trim();
  let signal = ''; let codeText = raw;
  if (raw.startsWith('TOGETHER|')) { const parts = raw.split('|'); signal = parts[1] || ''; codeText = parts[2] || ''; }
  const inviteMatch = raw.match(/[?&]signal=([^&]+).*?[?&]code=([A-Za-z0-9-]+)/i);
  if (inviteMatch) { signal = decodeURIComponent(inviteMatch[1]); codeText = inviteMatch[2]; }
  if (signal) peer.signalUrl = normalizeSignal(signal);
  const value = codeText.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (value.length !== 6) { toast('Введите шестизначный код комнаты'); return; }
  try { await peer.joinRoom(value); toast('Подключаемся к комнате…'); }
  catch (error) { toast(error.message || 'Не удалось подключиться'); }
}
async function shareScreen() {
  try {
    localStream = peer.code ? await peer.startScreenShare({ audio: true }) : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
    setVideo(localStream, false);
    toast('Трансляция экрана запущена');
  } catch (error) {
    if (error?.name !== 'NotAllowedError') toast('Трансляция отменена');
  }
}
function capture(id, fn) {
  const node = $(id);
  if (!node) return;
  node.addEventListener('click', (event) => { event.preventDefault(); event.stopImmediatePropagation(); fn(event); }, true);
}

peer.addEventListener('room', ({ detail }) => { codeLabel(detail.code); showRoom(); window.dispatchEvent(new CustomEvent('together-room-ready', { detail })); toast(`Комната готова. Код ${detail.code}`); });
peer.addEventListener('remote-stream', ({ detail }) => { setVideo(detail, true); toast('Трансляция партнёра подключена'); });
peer.addEventListener('peer-joined', () => { window.dispatchEvent(new CustomEvent('together-peer-joined')); toast('Партнёр подключился к комнате'); });
peer.addEventListener('peer-left', () => { window.dispatchEvent(new CustomEvent('together-peer-left')); toast('Партнёр вышел из комнаты'); });
peer.addEventListener('control-request', () => toast('Партнёр запросил управление компьютером'));
peer.addEventListener('room-event', ({ detail }) => { if (detail?.event === 'chat') window.dispatchEvent(new CustomEvent('together-chat', { detail: detail.data })); });
peer.addEventListener('error', ({ detail }) => toast(detail?.message || 'Ошибка комнаты'));

capture('#confirmCreateBtn', createRoom);
capture('#joinBtn', joinRoom);
document.querySelector('#joinCodeInput')?.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); event.stopImmediatePropagation(); joinRoom(); } }, true);
capture('#stageShareBtn', shareScreen);
capture('#shareScreenBtn', shareScreen);
capture('#shareMenuBtn', () => $('#shareMenu')?.classList.toggle('open'));
$$('[data-share="screen"], [data-share="window"]').forEach((node) => { node.addEventListener('click', (event) => { event.preventDefault(); event.stopImmediatePropagation(); $('#shareMenu')?.classList.remove('open'); shareScreen(); }, true); });
function toggleControl() { const button = $('#giveControlBtn'); if (!button) return; const granted = button.classList.toggle('granted'); button.innerHTML = granted ? '✓ &nbsp; Управление передано' : '♧ &nbsp; Передать управление'; peer.requestControl(); toast(granted ? 'Запрос на управление отправлен' : 'Управление возвращено'); }
capture('#giveControlBtn', toggleControl);
function leaveRoom() { peer.leave(); stopLocal(); document.querySelector('.room-nav')?.classList.add('hidden'); window.dispatchEvent(new CustomEvent('together-left')); toast('Вы вышли из комнаты'); }
capture('#leaveBtn', leaveRoom);
capture('#leaveBottomBtn', leaveRoom);
window.addEventListener('beforeunload', () => peer.leave());

document.querySelector('#chatForm')?.addEventListener('submit', () => { const input = document.querySelector('#chatInput'); const text = input?.value.trim(); if (text) peer.sendRoomEvent('chat', { text }); });




const signalInput = document.querySelector('#signalUrlInput'); if (signalInput) signalInput.value = (localStorage.getItem('together-signal-url') || '').replace(/^wss?:\/\//, '').replace(/:5177$/, '') || '127.0.0.1'; document.querySelector('#saveSignalBtn')?.addEventListener('click', () => { const value = signalInput?.value.trim(); if (!value) return; localStorage.setItem('together-signal-url', normalizeSignal(value)); toast('Адрес сохранён. Перезапустите Together'); });

document.querySelector('#copyInviteBtn')?.addEventListener('click', async () => { const code = (document.querySelector('#roomCodeLabel')?.textContent || '').replace(/-/g, '').trim(); if (!code || code.includes('—')) return; const invite = `TOGETHER|${peer.signalUrl}|${code}`; try { await navigator.clipboard.writeText(invite); toast('Приглашение скопировано'); } catch { toast(invite); } });



window.addEventListener('together-update', (event) => { const banner=document.querySelector('#updateBanner'); if (!banner) return; document.querySelector('#updateVersion').textContent='v'+(event.detail?.version||''); banner.classList.remove('hidden'); document.querySelector('#updateBtn')?.addEventListener('click',()=>{const url=event.detail?.url;if(!url)return;try{window.location.assign(url)}catch{window.open(url,'_blank')}}); });


async function checkForUpdateButton(){const button=document.querySelector('#checkUpdateBtn');if(!button)return;button.classList.add('checking');button.textContent='Проверяем…';try{const r=await fetch('https://api.github.com/repos/helllrabbit/together/releases/latest',{headers:{Accept:'application/vnd.github+json'}});const rel=await r.json();const exe=rel.assets?.find(a=>a.name==='Together-Portable.exe' || a.name.toLowerCase().endsWith('.exe'));if(!exe)throw new Error('EXE asset missing');const banner=document.querySelector('#updateBanner');document.querySelector('#updateVersion').textContent='v'+(rel.tag_name||'');banner?.classList.remove('hidden');const openRelease=()=>{const url=exe.browser_download_url||rel.html_url;try{window.location.assign(url)}catch{window.open(url,'_blank')}};document.querySelector('#updateBtn').onclick=openRelease;button.textContent='Скачать обновление';button.classList.remove('checking');button.onclick=openRelease;toast('Новая версия найдена');}catch{button.textContent='Проверить';button.classList.remove('checking');toast('Не удалось проверить обновления')}} document.querySelector('#checkUpdateBtn')?.addEventListener('click',checkForUpdateButton);

