import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { Room } from './game/Room.js';
import { CLASSES } from '../shared/classes.js';
import { DEV_SERVER_PORT } from '../shared/dev.config.js';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' },
});

const rooms = new Map();

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 10; attempt++) {
    let id = '';
    for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms.has(id)) return id;
  }
  throw new Error('Could not generate unique room ID');
}

app.get('/health', (_, res) => res.json({ ok: true }));

io.on('connection', (socket) => {
  console.log('connect', socket.id);
  let currentRoomId = null;

  socket.on('createRoom', ({ name, paddleClass, clientId }, cb) => {
    let roomId;
    try { roomId = generateRoomId(); } catch { return cb({ error: 'Server busy, try again' }); }
    const color = (CLASSES[paddleClass] || CLASSES.blue).color;
    const room = new Room(roomId, socket.id);
    room.setIo(io);
    rooms.set(roomId, room);
    room.addPlayer(socket.id, clientId, name, color, paddleClass || 'blue');
    socket.join(roomId);
    currentRoomId = roomId;
    cb({ roomId, isOwner: true, lobby: room.lobbySnapshot() });
    console.log(`Room created: ${roomId} by ${name}`);
  });

  socket.on('joinRoom', ({ roomId, name, paddleClass, clientId }, cb) => {
    let room = rooms.get(roomId);
    if (!room) {
      if (process.env.NODE_ENV === 'production') return cb({ error: 'Room not found' });
      room = new Room(roomId, socket.id);
      room.setIo(io);
      rooms.set(roomId, room);
    }
    if (room.game && room.game.phase !== 'ended') return cb({ error: 'Game already in progress' });
    if (room.players.size >= 16) return cb({ error: 'Room full' });

    const color = (CLASSES[paddleClass] || CLASSES.blue).color;
    room.addPlayer(socket.id, clientId, name, color, paddleClass || 'blue');
    socket.join(roomId);
    currentRoomId = roomId;
    const isOwner = socket.id === room.ownerSocketId;
    cb({ roomId, isOwner, lobby: room.lobbySnapshot() });
    room.broadcast('lobbyUpdate', room.lobbySnapshot());
    console.log(`${name} joined room ${roomId}`);
  });

  socket.on('rejoinRoom', ({ roomId, clientId }, cb) => {
    const room = rooms.get(roomId);
    if (!room) return cb({ error: 'Room not found' });
    const found = room.findPlayerByClientId(clientId);
    if (!found) return cb({ error: 'Player not found' });

    const { socketId: oldSocketId, player } = found;
    room.handleReconnect(oldSocketId, socket.id);
    socket.join(roomId);
    currentRoomId = roomId;
    const isOwner = socket.id === room.ownerSocketId;

    const response = {
      roomId,
      isOwner,
      name: player.name,
      color: player.color,
      lobby: room.lobbySnapshot(),
    };
    if (room.game && room.game.phase !== 'ended') {
      response.gameInProgress = true;
      response.settings = room.settings;
      response.players = room.game.players.map(p => ({ id: p.id, name: p.name, color: p.color }));
    }
    cb(response);
    console.log(`${player.name} rejoined room ${roomId}`);
  });

  socket.on('updateSettings', (settings) => {
    const room = rooms.get(currentRoomId);
    if (!room || socket.id !== room.ownerSocketId) return;
    room.updateSettings(settings);
  });

  socket.on('changeClass', ({ paddleClass }) => {
    const room = rooms.get(currentRoomId);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;
    const cls = CLASSES[paddleClass] || CLASSES.blue;
    player.paddleClass = cls.id;
    player.color = cls.color;
    room.broadcast('lobbyUpdate', room.lobbySnapshot());
  });

  socket.on('startGame', () => {
    const room = rooms.get(currentRoomId);
    if (!room || socket.id !== room.ownerSocketId) return;
    const minPlayers = process.env.NODE_ENV === 'production' ? 2 : 1;
    if (room.players.size < minPlayers) return;
    const addedBot = process.env.NODE_ENV !== 'production' && room.players.size === 1;
    if (addedBot) room.addPlayer('bot-dummy', 'bot-dummy', 'BOT', '#888888');
    room.startGame();
    if (addedBot) room.removePlayer('bot-dummy');
  });

  socket.on('input', (input) => {
    const room = rooms.get(currentRoomId);
    if (room) room.applyInput(socket.id, input);
  });

  socket.on('returnToLobby', () => {
    const room = rooms.get(currentRoomId);
    if (room) room.returnToLobby(socket.id);
  });

  socket.on('disconnect', () => {
    console.log('disconnect', socket.id);
    const room = rooms.get(currentRoomId);
    if (!room) return;
    room.handleDisconnect(socket.id);
    if (room.isEmpty()) {
      rooms.delete(currentRoomId);
      console.log(`Room ${currentRoomId} deleted`);
    }
  });
});

const PORT = process.env.PORT || (process.env.NODE_ENV !== 'production' ? DEV_SERVER_PORT : 3001);
httpServer.listen(PORT, () => console.log(`Server on :${PORT}`));
