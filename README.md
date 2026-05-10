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

This setup hosts the client on Netlify (free) and runs the server on your own machine, exposed to the internet via ngrok.

### One-time setup

1. **Install [ngrok](https://ngrok.com)** and authenticate:
   ```bash
   ngrok config add-authtoken <your-token>
   ```

2. **Install [Netlify CLI](https://docs.netlify.com/cli/get-started/)** and log in:
   ```bash
   npm install -g netlify-cli
   netlify login
   ```

3. **Create a Netlify site** at [netlify.com](https://netlify.com), then link the client folder to it:
   ```bash
   cd client && netlify link
   ```

### Each session

**Terminal 1 — start the game server:**
```bash
scripts\start-server.bat
```

**Terminal 2 — expose it via ngrok:**
```bash
ngrok http 3001
```

**Terminal 3 — build and deploy the client:**
```bash
npm run deploy
```

The deploy script reads the current ngrok URL automatically, bakes it into the client build, and pushes to Netlify. Share the Netlify URL with your friends.

> Re-run `npm run deploy` any time ngrok restarts (the URL changes on each restart with a free account).

### Manual build

If you want to build the client manually against a known server URL:

```bash
# Windows PowerShell
$env:VITE_SERVER_URL="https://your-server-url"; cd client; npm run build
```

The `client/dist` folder is a static site ready to deploy anywhere. The server listens on port `3001` by default (`PORT` env var overrides this).
