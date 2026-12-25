/**
 * Minimal WebRTC client for the Together two-person prototype.
 * The UI can import this file as an ES module.
 */
export class TogetherPeer extends EventTarget {
  constructor({ signalUrl = `ws://${location.host}`, iceServers = [{ urls: 'stun:stun.l.google.com:19302' }] } = {}) {
    super();
    this.signalUrl = signalUrl;
    this.iceServers = iceServers;
    this.socket = null;
    this.pc = null;
    this.localStream = null;
    this.role = null;
    this.code = null;
  }

  async connect() {
    if (this.socket?.readyState === WebSocket.OPEN) return;
    this.socket = new WebSocket(this.signalUrl);
    this.socket.addEventListener('message', (event) => this.#onMessage(JSON.parse(event.data)));
    this.socket.addEventListener('close', () => this.dispatchEvent(new CustomEvent('status', { detail: 'disconnected' })));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('РќРµ СѓРґР°Р»РѕСЃСЊ РїРѕРґРєР»СЋС‡РёС‚СЊСЃСЏ Рє СЃРµСЂРІРµСЂСѓ')), 8000);
      this.socket.addEventListener('open', () => { clearTimeout(timer); this.dispatchEvent(new CustomEvent('status', { detail: 'connected' })); resolve(); }, { once: true });
      this.socket.addEventListener('error', () => { clearTimeout(timer); reject(new Error('РћС€РёР±РєР° РїРѕРґРєР»СЋС‡РµРЅРёСЏ Рє СЃРµСЂРІРµСЂСѓ')); }, { once: true });
    });
  }

  async createRoom() { await this.connect(); this.#send('create-room'); }
  async joinRoom(code) { await this.connect(); this.#send('join-room', { code }); }

  async startScreenShare({ audio = true } = {}) {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio });
    this.setLocalStream(stream);
    stream.getVideoTracks()[0]?.addEventListener('ended', () => this.stopLocalShare());
    this.#send('media-state', { kind: 'screen', active: true, audio });
    return stream;
  }

  async startCamera({ audio = true } = {}) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio });
    this.setLocalStream(stream);
    this.#send('media-state', { kind: 'camera', active: true, audio });
    return stream;
  }

  setLocalStream(stream) {
    this.localStream = stream;
    if (this.pc) {
      for (const track of stream.getTracks()) this.pc.addTrack(track, stream);
      if (this.pc.signalingState === 'stable') this.#negotiate();
    }
    this.dispatchEvent(new CustomEvent('local-stream', { detail: stream }));
  }

  stopLocalShare() {
    this.localStream?.getTracks().forEach(track => track.stop());
    this.localStream = null;
    this.dispatchEvent(new CustomEvent('local-stream', { detail: null }));
    this.#send('media-state', { active: false });
  }

  requestControl() { this.#send('control-request', { requested: true }); }
  respondToControl(allowed) { this.#send('control-response', { allowed: Boolean(allowed) }); }
  sendRoomEvent(event, data = {}) { this.#send('room-event', { event, data }); }

  leave() {
    this.#send('leave-room');
    this.pc?.close();
    this.pc = null;
    this.socket?.close();
    this.socket = null;
    this.code = null;
    this.role = null;
  }

  #send(type, payload) {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ type, payload }));
  }

  #createPeerConnection(initiator = false) {
    if (this.pc) return this.pc;
    this.pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc.onicecandidate = ({ candidate }) => candidate && this.#send('ice-candidate', candidate);
    this.pc.ontrack = ({ streams }) => this.dispatchEvent(new CustomEvent('remote-stream', { detail: streams[0] }));
    this.pc.onconnectionstatechange = () => this.dispatchEvent(new CustomEvent('peer-state', { detail: this.pc.connectionState }));
    if (this.localStream) for (const track of this.localStream.getTracks()) this.pc.addTrack(track, this.localStream);
    if (initiator) this.#negotiate();
    return this.pc;
  }

  async #negotiate() {
    if (!this.pc || this.pc.signalingState !== 'stable') return;
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.#send('offer', this.pc.localDescription);
  }

  async #onMessage(message) {
    const { type, payload } = message;
    if (type === 'room-created' || type === 'room-joined') {
      this.code = message.code; this.role = message.role;
      this.dispatchEvent(new CustomEvent('room', { detail: { code: this.code, role: this.role } }));
      return;
    }
    if (type === 'peer-joined') { this.#createPeerConnection(true); this.dispatchEvent(new CustomEvent('peer-joined')); return; }
    if (type === 'offer') {
      const pc = this.#createPeerConnection(false);
      await pc.setRemoteDescription(payload);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.#send('answer', pc.localDescription);
      return;
    }
    if (type === 'answer') { await this.pc?.setRemoteDescription(payload); return; }
    if (type === 'ice-candidate') { await this.pc?.addIceCandidate(payload).catch(() => {}); return; }
    if (type === 'error') { this.dispatchEvent(new CustomEvent('error', { detail: { code: message.code, message: message.message } })); return; }
    if (type === 'peer-left') { this.pc?.close(); this.pc = null; this.dispatchEvent(new CustomEvent('peer-left')); return; }
    if (type === 'media-state' || type === 'control-request' || type === 'control-response' || type === 'room-event') this.dispatchEvent(new CustomEvent(type, { detail: payload }));
  }
}

