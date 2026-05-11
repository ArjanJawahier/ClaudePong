import { GameState } from './GameState.js';
import { TICK_RATE, DISCONNECT_GRACE_MS, DEFAULTS, LIMITS } from './constants.js';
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
    this._broadcastTick = 0;
  }

  setIo(io) { this.io = io; }

  addPlayer(socketId, clientId, name, color, paddleClass = 'blue') {
    this.players.set(socketId, { id: socketId, clientId, name, color, paddleClass, connected: true });
  }

  removePlayer(socketId) {
    this.players.delete(socketId);
  }

  findPlayerByClientId(clientId) {
    for (const [socketId, player] of this.players) {
      if (player.clientId === clientId) return { socketId, player };
    }
    return null;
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

  handleReconnect(oldSocketId, newSocketId) {
    const player = this.players.get(oldSocketId);
    if (!player) return false;

    this.players.delete(oldSocketId);
    player.id = newSocketId;
    player.connected = true;
    this.players.set(newSocketId, player);

    const timer = this.disconnectTimers.get(oldSocketId);
    if (timer) { clearTimeout(timer); this.disconnectTimers.delete(oldSocketId); }

    if (this.ownerSocketId === oldSocketId) this.ownerSocketId = newSocketId;

    if (this.game) {
      const gp = this.game.players.find(p => p.id === oldSocketId);
      if (gp) gp.id = newSocketId;
    }

    this.broadcast('playerReconnected', { playerId: newSocketId });
    return true;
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

    const INTERVAL = 1000 / TICK_RATE;
    let last = Date.now();
    let nextTick = Date.now() + INTERVAL;
    let statsWindow = Date.now();
    let statsTicks = 0, statsTotalMs = 0, statsMaxMs = 0;
    this._tickRunning = true;

    const tick = () => {
      if (!this._tickRunning) return;

      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;

      const tickStart = Date.now();
      this.game.tick(dt);
      const tickMs = Date.now() - tickStart;

      statsTicks++;
      statsTotalMs += tickMs;
      if (tickMs > statsMaxMs) statsMaxMs = tickMs;

      if (now - statsWindow >= 5000) {
        const elapsed = now - statsWindow;
        const tps = (statsTicks / elapsed * 1000).toFixed(1);
        const avg = (statsTotalMs / statsTicks).toFixed(2);
        const budget = INTERVAL.toFixed(2);
        console.log(`[${this.id}] ${tps} tps | tick avg ${avg}ms max ${statsMaxMs}ms (budget ${budget}ms) | ${this.players.size} players`);
        statsTicks = 0; statsTotalMs = 0; statsMaxMs = 0; statsWindow = now;
      }

      if (this.game.events.length > 0) {
        const gameOver = this.game.events.find(e => e.type === 'gameOver');
        const eventsToSend = this.game.events.filter(e => e.type !== 'gameOver');
        if (eventsToSend.length > 0) this.broadcast('events', eventsToSend);
        if (gameOver) {
          this._handleGameOver(gameOver);
          return;
        }
      }

      this._broadcastTick++;
      if (this._broadcastTick >= 3) {
        this._broadcastTick = 0;
        this.broadcast('state', this.game.snapshot());
      }

      nextTick += INTERVAL;
      this.tickInterval = setTimeout(tick, Math.max(0, nextTick - Date.now()));
    };

    this.tickInterval = setTimeout(tick, INTERVAL);
  }

  _handleGameOver(event) {
    this._tickRunning = false;
    clearTimeout(this.tickInterval);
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
    this.io.to(socketId).emit('youReturnedToLobby', this.lobbySnapshot());
    this.broadcast('lobbyUpdate', this.lobbySnapshot());
  }

  applyInput(socketId, input) {
    if (this.game) this.game.applyInput(socketId, input);
  }

  updateSettings(settings) {
    for (const [key, value] of Object.entries(settings)) {
      const limits = LIMITS[key];
      if (!limits) continue;
      const [min, max] = limits;
      this.settings[key] = Math.max(min, Math.min(max, Number(value) || min));
    }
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
      players: [...this.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, paddleClass: p.paddleClass })),
    };
  }

  isEmpty() {
    return this.players.size === 0;
  }
}
