import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { Room } from './game/Room.js';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' },
});

const rooms = new Map();

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

function getOrCreateRoom(roomId, ownerSocketId) {
  if (!rooms.has(roomId)) {
    const room = new Room(roomId, ownerSocketId);
    room.setIo(io);
    rooms.set(roomId, room);
  }
  return rooms.get(roomId);
}

app.get('/health', (_, res) => res.json({ ok: true }));

io.on('connection', (socket) => {
  console.log('connect', socket.id);
  let currentRoomId = null;

  socket.on('createRoom', ({ name, color }, cb) => {
    const roomId = generateRoomId();
    const room = getOrCreateRoom(roomId, socket.id);
    room.addPlayer(socket.id, name, color);
    socket.join(roomId);
    currentRoomId = roomId;
    cb({ roomId, isOwner: true, lobby: room.lobbySnapshot() });
    console.log(`Room created: ${roomId} by ${name}`);
  });

  socket.on('joinRoom', ({ roomId, name, color }, cb) => {
    const room = rooms.get(roomId);
    if (!room) return cb({ error: 'Room not found' });
    if (room.game && room.game.phase !== 'ended') return cb({ error: 'Game already in progress' });
    if (room.players.size >= 16) return cb({ error: 'Room full' });

    room.addPlayer(socket.id, name, color);
    socket.join(roomId);
    currentRoomId = roomId;
    const isOwner = socket.id === room.ownerSocketId;
    cb({ roomId, isOwner, lobby: room.lobbySnapshot() });
    room.broadcast('lobbyUpdate', room.lobbySnapshot());
    console.log(`${name} joined room ${roomId}`);
  });

  socket.on('updateSettings', (settings) => {
    const room = rooms.get(currentRoomId);
    if (!room || socket.id !== room.ownerSocketId) return;
    room.updateSettings(settings);
  });

  socket.on('startGame', () => {
    const room = rooms.get(currentRoomId);
    if (!room || socket.id !== room.ownerSocketId) return;
    if (room.players.size < 2) return;
    room.startGame();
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

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => console.log(`Server on :${PORT}`));
