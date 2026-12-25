import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = __dirname;
const port = Number(process.env.PORT || 5177);
const host = process.env.HOST || '0.0.0.0';
const rooms = new Map();
const clientRooms = new WeakMap();

function roomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 6 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function send(ws, type, payload = {}) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type, ...payload }));
}

function leave(ws) {
  const code = clientRooms.get(ws);
  if (!code) return;
  const room = rooms.get(code);
  clientRooms.delete(ws);
  if (!room) return;
  room.clients.delete(ws);
  for (const peer of room.clients) send(peer, 'peer-left');
  if (room.clients.size === 0) rooms.delete(code);
}

function fail(ws, message, code = 'INVALID_REQUEST') {
  send(ws, 'error', { code, message });
}

const server = http.createServer((req, res) => {
  const requestPath = new URL(req.url, `http://${req.headers.host}`).pathname;
  const relative = requestPath === '/' ? 'index.html' : requestPath.replace(/^\/+/, '');
  const filePath = path.resolve(publicDir, relative);
  if (!filePath.startsWith(path.resolve(publicDir) + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(error.code === 'ENOENT' ? 'Not found' : 'Server error');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' })[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });
wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { fail(ws, 'Сообщение должно быть JSON'); return; }
    const { type } = message;
    if (type === 'create-room') {
      if (clientRooms.has(ws)) return fail(ws, 'Вы уже находитесь в комнате');
      const code = roomCode();
      rooms.set(code, { host: ws, clients: new Set([ws]) });
      clientRooms.set(ws, code);
      send(ws, 'room-created', { code, role: 'host' });
      return;
    }
    if (type === 'join-room') {
      if (clientRooms.has(ws)) return fail(ws, 'Вы уже находитесь в комнате');
      const code = String(message.code || message.payload?.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) return fail(ws, 'Комната не найдена', 'ROOM_NOT_FOUND');
      if (room.clients.size >= 2) return fail(ws, 'Комната уже заполнена', 'ROOM_FULL');
      room.clients.add(ws);
      clientRooms.set(ws, code);
      send(ws, 'room-joined', { code, role: 'guest' });
      send(room.host, 'peer-joined');
      return;
    }
    if (type === 'leave-room') { leave(ws); send(ws, 'left-room'); return; }
    if (['offer', 'answer', 'ice-candidate', 'media-state', 'control-request', 'control-response', 'room-event'].includes(type)) {
      const code = clientRooms.get(ws);
      const room = code && rooms.get(code);
      if (!room) return fail(ws, 'Сначала подключитесь к комнате');
      for (const peer of room.clients) if (peer !== ws) send(peer, type, message.payload ? { payload: message.payload } : {});
      return;
    }
    if (type === 'ping') { send(ws, 'pong'); return; }
    fail(ws, 'Неизвестный тип сообщения');
  });
  ws.on('close', () => leave(ws));
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);
server.on('close', () => clearInterval(heartbeat));
server.listen(port, host, () => {
  console.log(`Together server: http://127.0.0.1:${port}`);
  console.log('WebSocket signaling is available on the same address.');
});




export { server };

