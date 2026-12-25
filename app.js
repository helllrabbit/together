(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const state = { room: false, mic: null, cam: null };
  const views = { home: $('#homeView'), room: $('#roomView'), settings: $('#settingsView') };
  const titles = { home: 'Главная', room: 'Моя комната', settings: 'Настройки' };
  const roomNav = $('.room-nav');
  const participantList = $('#participantList');
  const participantCount = $('#participantCount');
  const chatMessages = $('#chatMessages');
  const chatEmpty = $('#chatEmpty');
  const unread = $('#unreadCount');
  const ownerHtml = '<div class="participant"><div class="avatar avatar-you">Я<span class="online-dot"></span></div><div><strong>Ты</strong><small>Владелец комнаты</small></div><span class="crown">♛</span></div>';
  const partnerHtml = '<div class="participant" id="remoteParticipant"><div class="avatar avatar-partner">•<span class="online-dot"></span></div><div><strong>Партнёр</strong><small>В сети</small></div></div>';

  function toast(text) { const node = $('#toast'); if (!node) return; $('#toastText').textContent = text; node.classList.add('show'); clearTimeout(node._timer); node._timer = setTimeout(() => node.classList.remove('show'), 2400); }
  function show(viewName) { Object.entries(views).forEach(([name, node]) => node?.classList.toggle('active-view', name === viewName)); $$('.nav-item').forEach(btn => btn.classList.toggle('active', btn.dataset.view === viewName)); $('#pageTitle').textContent = titles[viewName] || 'Together'; }
  function setPresence(connected) { if (participantList) participantList.innerHTML = ownerHtml + (connected ? partnerHtml : ''); if (participantCount) participantCount.textContent = connected ? '(2)' : '(1)'; }
  function setRoomReady() { state.room = true; roomNav?.classList.remove('hidden'); show('room'); setPresence(false); }
  function clearRoom() { state.room = false; roomNav?.classList.add('hidden'); setPresence(false); show('home'); $('#roomCodeLabel').textContent = '— — —'; $('#recentMeta').textContent = 'Ещё не запускалась'; $('#roomName').textContent = 'Наша комната'; chatMessages?.replaceChildren(chatEmpty || document.createElement('p')); if (chatEmpty) { chatEmpty.textContent = 'Сообщений пока нет'; chatEmpty.classList.remove('hidden'); } unread?.classList.add('hidden'); }
  function addMessage(text, mine) { if (!text || !chatMessages) return; chatEmpty?.remove(); const item = document.createElement('div'); item.className = `message ${mine ? 'mine' : 'theirs'}`; if (!mine) { const who = document.createElement('span'); who.textContent = 'Партнёр'; item.append(who); } const body = document.createElement('p'); body.textContent = text; const time = document.createElement('small'); time.textContent = 'сейчас'; item.append(body, time); chatMessages.append(item); if (!mine) { unread.textContent = '1'; unread.classList.remove('hidden'); } }

  roomNav?.classList.add('hidden');
  setPresence(false);
  $$('.nav-item').forEach(btn => btn.addEventListener('click', () => { if (btn.dataset.view === 'room' && !state.room) return; show(btn.dataset.view); }));
  $$('.text-button[data-view="settings"]').forEach(btn => btn.addEventListener('click', () => show('settings')));
  $('#createRoomBtn')?.addEventListener('click', () => $('#createModal')?.classList.add('open'));
  $$('[data-close-modal]').forEach(btn => btn.addEventListener('click', () => $('#createModal')?.classList.remove('open')));
  $('#createModal')?.addEventListener('click', e => { if (e.target.id === 'createModal') e.currentTarget.classList.remove('open'); });
  $('#roomSettingsBtn')?.addEventListener('click', () => show('settings'));
  $('#recentRoomBtn')?.addEventListener('click', () => state.room ? show('room') : $('#createModal')?.classList.add('open'));
  $('#copyCodeBtn')?.addEventListener('click', async () => { const code = $('#roomCodeLabel')?.textContent?.replace(/-/g, '').trim(); if (!state.room || !code || code.includes('—')) return toast('Сначала создайте комнату'); try { await navigator.clipboard.writeText(code); toast('Код комнаты скопирован'); } catch { toast(`Код комнаты: ${code}`); } });

  async function toggleDevice(kind) {
    const key = kind === 'mic' ? 'mic' : 'cam'; const btn = kind === 'mic' ? $('#micBtn') : $('#cameraBtn'); const constraints = kind === 'mic' ? { audio: true } : { video: true };
    if (!state[key]) {
      try { state[key] = await navigator.mediaDevices.getUserMedia(constraints); btn?.classList.remove('is-muted'); btn?.classList.add('is-on'); if (btn) btn.innerHTML = kind === 'mic' ? '♩ &nbsp; Микрофон включён <span class="caret">⌄</span>' : '▣ &nbsp; Камера включена <span class="caret">⌄</span>'; toast(kind === 'mic' ? 'Микрофон включён' : 'Камера включена'); }
      catch { toast(`Нет доступа к ${kind === 'mic' ? 'микрофону' : 'камере'}`); }
    } else {
      state[key].getTracks().forEach(track => track.stop()); state[key] = null; btn?.classList.remove('is-on'); if (kind === 'mic') btn?.classList.add('is-muted'); if (btn) btn.innerHTML = kind === 'mic' ? '♩ &nbsp; Микрофон выключен <span class="caret">⌄</span>' : '▣ &nbsp; Камера выключена <span class="caret">⌄</span>'; toast(kind === 'mic' ? 'Микрофон выключен' : 'Камера выключена');
    }
  }
  $('#micBtn')?.classList.add('is-muted'); if ($('#micBtn')) $('#micBtn').innerHTML = '♩ &nbsp; Микрофон выключен <span class="caret">⌄</span>';
  $('#micBtn')?.addEventListener('click', () => toggleDevice('mic'));
  $('#cameraBtn')?.addEventListener('click', () => toggleDevice('cam'));
  $('#stageMuteBtn')?.addEventListener('click', e => { const video = $('#screenVideo'); if (!video) return; video.muted = !video.muted; e.currentTarget.textContent = video.muted ? '🔇' : '🔊'; });
  $('#chatForm')?.addEventListener('submit', e => { e.preventDefault(); const input = $('#chatInput'); const text = input?.value.trim(); if (!text) return; addMessage(text, true); input.value = ''; });

  window.addEventListener('together-room-ready', () => setRoomReady());
  window.addEventListener('together-peer-joined', () => setPresence(true));
  window.addEventListener('together-peer-left', () => setPresence(false));
  window.addEventListener('together-chat', e => addMessage(e.detail?.text, false));
  window.addEventListener('together-left', () => { state.mic?.getTracks().forEach(t => t.stop()); state.cam?.getTracks().forEach(t => t.stop()); state.mic = state.cam = null; clearRoom(); });
})();
