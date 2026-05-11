## [0.2.0] - 2026-05-11

### 🚀 Features

- Timekeeper ability bar, dev mode configurable port
- Boomerang class, curves tagged balls back towards itself
- Enlarger class, stun with tagged balls

### 🐛 Bug Fixes

- Limited client lag by interpolating frames and caching color ints
- Player's own hearts now visible
- Constants are now shared between lobby settings and server
- Now reaches target 60 frames per second using timeout instead of interval
- Regen now runs whenever ability isn't actively draining, regardless of MB1 state
- Bulwark can now increase in size near the goal's edges. It does not move him anymore.
- Ball now does not get stuck on walls and corners anymore. (explodes on corners)

### 📚 Documentation

- Updated README

### ⚙️ Miscellaneous Tasks

- Only 1 dev tab opens in dev mode
## [0.1.0] - 2026-05-10

### 🚀 Features

- Initial commit — circular multiplayer Pong
- Good first version perhaps. Collisions are better, sounds are better, dev mode.
- Ball collisions
- Classes: Sticky, Timekeeper and Bulwark. Each has a special ability. Better formatting of buttons and values in the lobby settings.
- Deploy works, netlify and ngrok work. I'd say this is v0.1.0

### 📚 Documentation

- CLAUDE.md and README.md
