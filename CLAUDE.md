# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Dev Commands

Two processes run simultaneously:

```bash
# Terminal 1 — server (auto-restarts on file change via node --watch)
cd server && npm run dev

# Terminal 2 — client (Vite HMR)
cd client && npm run dev
```

Open `http://localhost:5173` to play. In dev mode, creating a room with 1 player auto-injects a bot so the game can start.

To open two browser tabs at the dev room URL automatically:
```bash
node scripts/open-dev-tabs.mjs
```

## Architecture

### Coordinate systems

The server and client use different scales. `shared/constants.js` defines `ARENA_RADIUS = 400` (server units). The client renders at `ARENA_RADIUS = 300` (screen px). Conversion: `COORD_SCALE = 300 / 400`. Any constant that must align between physics and rendering — like `PADDLE_INSET` — lives in `shared/constants.js` and is scaled by `COORD_SCALE` on the client side.

### Server

`server/server.js` — Socket.io entry point. Creates/manages rooms, routes socket events to `Room`.

`server/game/Room.js` — Owns room lifecycle: lobby → game → (return to lobby). Runs the 60 Hz tick loop via `setInterval`. Broadcasts `state` snapshots every tick and `events` arrays when goals/hits/countdown occur.

`server/game/GameState.js` — Pure simulation. Each `tick(dt)` runs: countdown → speed escalation → paddle movement → ball spawn → ball respawn → ball physics → winner check. Produces an `events` array consumed by `Room` and a `snapshot()` consumed by clients.

`server/game/Physics.js` — Ball movement and collision. `stepBallWithCollision` uses substepping near the wall (within `SUBSTEP_THRESHOLD` units of `ARENA_RADIUS`). `checkRectCollision` tests all 4 faces of the paddle rectangle against the ball. Goal detection triggers when the ball travels past `ARENA_RADIUS + paddleHalfWidth * ARENA_RADIUS + PADDLE_THICKNESS / 2`.

`server/game/constants.js` — Re-exports `shared/constants.js` and adds server-only values: `TICK_RATE`, `GOAL_HALF_ANGLE`, timing constants, `DEFAULTS`, `LIMITS`. Dev values are sourced from `shared/dev.config.js` when `NODE_ENV !== 'production'`.

### Shared

`shared/constants.js` — Physical constants used by both server physics and client rendering: `ARENA_RADIUS`, `BALL_RADIUS`, `PADDLE_THICKNESS`, `PADDLE_INSET`.

`shared/dev.config.js` — Edit this to tune development iteration speed (countdown duration, respawn delay, default lobby settings). Has no effect in production.

### Client

`client/src/socket.js` — Singleton Socket.io client with `autoConnect: false`. Connected explicitly in `JoinScene`.

`client/vite.config.js` — Defines the `@shared` alias pointing to `../shared`, used throughout client code to import shared constants.

`client/src/main.js` — Phaser game config. Scene order: `JoinScene → LobbyScene → GameScene → EndScene`.

**JoinScene** — Name/color input, create/join room. On load, checks `sessionStorage` for `pong_room_id`/`pong_client_id` and attempts auto-rejoin. Room ID also readable from URL path `/room/<ID>` or `?room=<ID>`.

**LobbyScene** — Settings sliders for the room owner; all players see live updates. Start button requires 1 player in dev, 2 in production.

**GameScene** — Receives `state` (60 Hz) and `events` from server. Renders walls, paddles as solid rectangles, and balls. Sends `input` events for keyboard (left/right) and mouse tilt. Paddle rendering center: `(ARENA_RADIUS - PADDLE_INSET * COORD_SCALE) * cos(paddleHalfWidth)` from arena center — must stay in sync with physics.

**EndScene** — Win/loss display and stats. Owner can return everyone to lobby via `returnToLobby`.

### Paddle geometry

The paddle is a rectangle in both physics and rendering:
- **Center** (Mx, My): `(ARENA_RADIUS - PADDLE_INSET) * cos(paddleHalfWidth)` along the radial direction
- **Half-length** along chord: `(ARENA_RADIUS - PADDLE_INSET) * sin(paddleHalfWidth)`
- **Half-thickness**: `PADDLE_THICKNESS / 2`
- **Tilt**: rotates the rectangle around its center; `paddleTilt` controlled by mouse

### Socket event flow

Client → Server: `createRoom`, `joinRoom`, `rejoinRoom`, `updateSettings`, `startGame`, `input`, `returnToLobby`

Server → Client: `lobbyUpdate`, `settingsUpdate`, `gameStart`, `state` (60 Hz), `events`, `gameOver`, `playerDisconnected`, `playerReconnected`, `ownerChanged`, `youReturnedToLobby`

### Dev-only behaviors

- `NODE_ENV !== 'production'` on server: 1-player rooms can start (bot injected then removed); missing rooms are auto-created on `joinRoom`
- `import.meta.env.DEV` on client: name/color pre-filled from `shared/dev.config.js`; start button enabled for 1 player
- `VITE_SERVER_URL` env var overrides the server connection URL (default: `http://localhost:3001`)
