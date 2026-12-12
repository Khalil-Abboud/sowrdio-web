# Sowrdio Web

A fast-paced, top-down sword arena built with Phaser and TypeScript. Collect orbs, dodge attacks and defeat rivals to grow through 30 levels. Play solo against bots or join a multiplayer room powered by Colyseus.

## Run locally

Install Node.js 24, then run these commands from the project folder.

```sh
npm ci
npm start
```

Open [the game](http://127.0.0.1:5173/). On Windows, double-click **Play.cmd** after installation.

## Controls

- **Desktop** — Move toward the cursor, click to swing and press **Q** to dash.
- **Touch** — Drag to move and tap **Attack** or **Dash**.

You have ten seconds to revive once per run. Use the speaker button to adjust music and effects separately.

## Build and test

Run `npm test` for gameplay tests. With the local server running and Chrome installed, run `npm run test:browser` for browser tests.

Run `npm run build` to create a solo build in `dist`. For online play, host the Node server with `npm run server` and set `VITE_ARENA_URL` to its secure WebSocket URL before building. Local multiplayer uses port 2567 and stores scores in SQLite.

## Audio credits

Music and sound effects adapted from Pixabay under the [Pixabay Content License](https://pixabay.com/service/license-summary/).

- Music — [Retro Arcade Game Music](https://pixabay.com/music/upbeat-retro-arcade-game-music-297305/) by MFCC
- Dash — Simple Whoosh by DRAGON-STUDIO (382724)
- Swing — [Sword Slashing 2](https://pixabay.com/sound-effects/film-special-effects-sword-slashing-2-382396/) by Yodguard
- Hit — [Slime Splat 3](https://pixabay.com/sound-effects/film-special-effects-slime-splat-3-219252/) by floraphonic
