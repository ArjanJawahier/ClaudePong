import { GameState } from './GameState.js';
import { TICK_RATE, DISCONNECT_GRACE_MS, DEFAULTS } from './constants.js';
import fs from 'fs';
import path from 'path';

export class Room {
  constructor(id, ownerSocketId) {
    this.id = id;
    this.ownerSocketId = ownerSocketId;
    this.players = new Map();
    this.settings = { ...DEFAULTS };
    this.game = null;
    this.tickInterval = null;
    this.disconnectTimers = new Map();
    this.io = null;
  }

  setIo(io) { this.io = io; }

  addPlayer(socketId, name, color) {
    this.players.set(socketId, { id: socketId, name, color, connected: true });
  }

  removePlayer(socketId) {
    this.players.delete(socketId);
  }

  handleDisconnect(socketId) {
    const player = this.players.get(socketId);
    if (!player) return;
    player.connected = false;

    if (this.game && this.game.phase === 'playing') {
      const timer = setTimeout(() => {
        this._eliminateDisconnected(socketId);
      }, DISCONNECT_GRACE_MS);
      this.disconnectTimers.set(socketId, timer);
      this.broadcast('playerDisconnected', { playerId: socketId, graceMs: DISCONNECT_GRACE_MS });
    } else if (!this.game) {
      this.removePlayer(socketId);
      if (socketId === this.ownerSocketId && this.players.size > 0) {
        this.ownerSocketId = [...this.players.keys()][0];
        this.broadcast('ownerChanged', { newOwner: this.ownerSocketId });
      }
      this.broadcast('lobbyUpdate', this.lobbySnapshot());
    }
  }

  handleReconnect(socketId) {
    const player = this.players.get(socketId);
    if (!player) return;
    player.connected = true;
    const timer = this.disconnectTimers.get(socketId);
    if (timer) { clearTimeout(timer); this.disconnectTimers.delete(socketId); }
    this.broadcast('playerReconnected', { playerId: socketId });
  }

  _eliminateDisconnected(socketId) {
    if (this.game) {
      const gp = this.game.players.find(p => p.id === socketId);
      if (gp && !gp.eliminated) {
        gp.eliminated = true;
        gp.lives = 0;
        this.broadcast('eliminated', { playerId: socketId, reason: 'disconnect' });
      }
    }
  }

  startGame() {
    const playerList = [...this.players.values()];
    this.game = new GameState(this.settings, playerList);
    this.broadcast('gameStart', { settings: this.settings, players: playerList });

    let last = Date.now();
    this.tickInterval = setInterval(() => {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;

      this.game.tick(dt);

      if (this.game.events.length > 0) {
        this.broadcast('events', this.game.events);
        const over = this.game.events.find(e => e.type === 'gameOver');
        if (over) {
          this._handleGameOver(over);
        }
      }

      this.broadcast('state', this.game.snapshot());
    }, 1000 / TICK_RATE);
  }

  _handleGameOver(event) {
    clearInterval(this.tickInterval);
    this.tickInterval = null;
    this._saveStats(event.stats);
    this.broadcast('gameOver', event);
  }

  _saveStats(stats) {
    try {
      const dir = './stats';
      if (!fs.existsSync(dir)) fs.mkdirSync(dir);
      const filename = `game_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      fs.writeFileSync(path.join(dir, filename), JSON.stringify(stats, null, 2));
      console.log(`Stats saved: ${filename}`);
    } catch (e) {
      console.error('Failed to save stats:', e);
    }
  }

  returnToLobby(socketId) {
    const player = this.players.get(socketId);
    if (!player) return;
    player.returnedToLobby = true;
    const allBack = [...this.players.values()].every(p => p.returnedToLobby);
    if (allBack) {
      this.game = null;
      for (const p of this.players.values()) p.returnedToLobby = false;
    }
    // Send lobby snapshot directly to the returning player so they can navigate immediately
    this.io.to(socketId).emit('youReturnedToLobby', this.lobbySnapshot());
    // Update everyone's lobby view
    this.broadcast('lobbyUpdate', this.lobbySnapshot());
  }

  applyInput(socketId, input) {
    if (this.game) this.game.applyInput(socketId, input);
  }

  updateSettings(settings) {
    this.settings = { ...this.settings, ...settings };
    this.broadcast('settingsUpdate', this.settings);
  }

  broadcast(event, data) {
    if (this.io) this.io.to(this.id).emit(event, data);
  }

  lobbySnapshot() {
    return {
      roomId: this.id,
      owner: this.ownerSocketId,
      settings: this.settings,
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color })),
    };
  }

  isEmpty() {
    return this.players.size === 0;
  }
}
