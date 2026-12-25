import { TogetherPeer } from './network.js';

const peer = new TogetherPeer();
window.togetherPeer = peer;
let activeStream = null;
let pendingShare = false;
const $ = (selector) => document.querySelector(selector);

function notify(message) {
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  toast.style.display = 'block';
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => {
    toast.classList.remove('show');
    toast.style.display = '';
  }, 2400);
}

function openRoomView() {
  document.querySelector('[data-view="room"]')?.click();
}

function setStage(stream, remote = false) {
  const video = $('#screenVideo');
  if (!video) return;
  video.srcObject = stream;
  video.muted = !remote;
  video.style.display = 'block';
  $('#stageEmpty')?.style.setProperty('display', 'none');
  video.play().catch(() => {});
}

function stopPreview() {
  activeStream?.getTracks().forEach((track) => track.stop());
  activeStream = null;
  const video = $('#screenVideo');
  if (video) { video.srcObject = null; video.style.display = 'none'; video.muted = true; }
  $('#stageEmpty')?.style.setProperty('display', 'grid');
}

async function createRoom() {
  try {
    openRoomView();
    await peer.createRoom();
    notify('Комната создаётся…');
  } catch (error) { notify(error.message); }
}

async function joinRoom() {
  const code = ($('#joinCode')?.value || '').trim().toUpperCase();
  if (code.length < 6) { notify('Введите шестизначный код комнаты'); return; }
  try {
    openRoomView();
    await peer.joinRoom(code);
    notify('Подключаемся к комнате…');
  } catch (error) { notify(error.message); }
}

async function shareScreen() {
  try {
    if (!peer.code) { pendingShare = true; await createRoom(); return; }
    activeStream = await peer.startScreenShare({ audio: true });
    setStage(activeStream, false);
    notify('Трансляция запущена');
  } catch (error) {
    if (error?.name !== 'NotAllowedError') notify('Не удалось запустить трансляцию');
  }
}

peer.addEventListener('room', ({ detail }) => {
  $('#roomCode').textContent = detail.code;
  notify(`Код комнаты: ${detail.code}`);
  if (pendingShare) { pendingShare = false; setTimeout(shareScreen, 150); }
});
peer.addEventListener('remote-stream', ({ detail }) => {
  setStage(detail, true);
  notify('Получена трансляция партнёра');
});
peer.addEventListener('peer-left', () => notify('Партнёр вышел из комнаты'));
peer.addEventListener('control-request', () => notify('Партнёр запросил управление компьютером'));
peer.addEventListener('control-response', ({ detail }) => notify(detail?.allowed ? 'Управление разрешено' : 'Управление отклонено'));
peer.addEventListener('error', ({ detail }) => notify(detail?.message || 'Ошибка комнаты'));

// Replace the mock-only actions with real signaling actions.
$('#createBtn')?.addEventListener('click', (event) => { event.stopImmediatePropagation(); createRoom(); }, true);
$('#joinBtn')?.addEventListener('click', (event) => { event.stopImmediatePropagation(); joinRoom(); }, true);
$('#quickShare')?.addEventListener('click', (event) => { event.stopImmediatePropagation(); pendingShare = true; createRoom(); }, true);
$('#quickVideo')?.addEventListener('click', (event) => { event.stopImmediatePropagation(); createRoom(); }, true);
$('#shareBtn')?.addEventListener('click', (event) => { event.stopImmediatePropagation(); shareScreen(); }, true);
$('#shareMenu')?.addEventListener('click', (event) => { event.stopImmediatePropagation(); $('#shareDropdown')?.classList.toggle('show'); }, true);
$('#shareDropdown')?.querySelectorAll('button').forEach((button) => {
  button.addEventListener('click', (event) => {
    event.stopImmediatePropagation();
    $('#shareDropdown')?.classList.remove('show');
    if (button.dataset.share === 'screen' || button.dataset.share === 'window') shareScreen();
    else if (button.dataset.share === 'control') { peer.requestControl(); notify('Запрос на управление отправлен'); }
    else notify('Передача системного звука включается вместе с экраном');
  }, true);
});
$('#controlBtn')?.addEventListener('click', (event) => { event.stopImmediatePropagation(); peer.requestControl(); notify('Запрос на управление отправлен'); }, true);
$('#giveControl')?.addEventListener('click', (event) => { event.stopImmediatePropagation(); peer.requestControl(); notify('Запрос на управление отправлен'); }, true);
$('#leaveBtn')?.addEventListener('click', (event) => { event.stopImmediatePropagation(); peer.leave(); stopPreview(); document.querySelector('[data-view="home"]')?.click(); notify('Вы вышли из комнаты'); }, true);
