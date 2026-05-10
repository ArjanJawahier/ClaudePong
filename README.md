# ClaudePong

Circular multiplayer Pong for 2–16 players. Everyone sits around the edge of a circle with their own goal to defend. Last player with lives remaining wins.

## Controls

| Action | Input |
|--------|-------|
| Move paddle left | `←` or `A` |
| Move paddle right | `→` or `D` |
| Aim paddle (tilt) | Mouse — point toward where you want to deflect the ball |

## How to play

1. One player creates a room and shares the link (or room code) with everyone else.
2. The host adjusts settings, then hits **START GAME**.
3. Defend your goal arc at the bottom of the screen. Balls that pass through your gap cost you a life.
4. Last player standing wins.

Your goal is always rendered at the bottom of your screen, regardless of how many players are in the game.

## Settings

| Setting | Effect |
|---------|--------|
| Lives | How many goals you can concede before elimination |
| Balls | Number of balls in play simultaneously |
| Ball Speed | Starting speed |
| Speed Rate | How much speed increases per interval |
| Speed Cap | Maximum speed multiplier |
| Paddle Width | Arc width of each player's paddle |
| Paddle Speed | How fast the paddle slides along the arc |
| Max Tilt ° | Maximum angle the paddle can tilt |

## Running locally

Requires Node.js. Install dependencies once:

```bash
cd server && npm install
cd ../client && npm install
```

Then run both processes:

```bash
# Terminal 1
cd server && npm run dev

# Terminal 2
cd client && npm run dev
```

Open `http://localhost:5173`. A second browser tab (or window) works as a second player.

To auto-open two tabs at once:

```bash
node scripts/open-dev-tabs.mjs
```

## Deployment

Build the client:

```bash
cd client && npm run build
```

The `client/dist` folder is a static site. Point the client's `VITE_SERVER_URL` env variable at your server's address before building. The server runs with:

```bash
cd server && NODE_ENV=production node server.js
```

Server listens on port 3001 by default (`PORT` env var overrides this).
