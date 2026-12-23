# Putting Hunt and Shoot online

The game is a folder of plain files. There is nothing to build. Pick one of three ways; the game notices by itself how
players can be connected (see `src/net/README.md`). Share the address with the code at the end: `https://.../#wkrf`.

Voice needs an `https://` address (every host below gives you one) or `http://localhost`.

## A. From your own computer, right now

```sh
npm install --prefix server      # once
node server/server.js            # http://localhost:8080
```

To let friends in, open a second terminal. No account is needed, and the address works until you stop it:

```sh
cloudflared tunnel --url http://localhost:8080
```

`cloudflared` is a single program from Cloudflare (`brew install cloudflared`, `winget install Cloudflare.cloudflared`).

## B. A static host, no server at all

Upload the whole folder to Netlify (drag it onto app.netlify.com/drop), Cloudflare Pages, GitHub Pages or itch.io (as a zip,
"played in the browser"). Players are then connected directly, browser to browser. They find each other through free public
meeting points (Nostr relays); the game itself never passes through those.

* Good for up to about 8 players; everybody sends to everybody, about 0.5 Mbit/s up each with 11.
* Players see each other's IP address, as with any direct connection.
* Strict company or school networks may block it. If one pair cannot connect, a third player passes their data on. If
  somebody cannot connect to anybody, add a TURN server: `connect({ ice: [{ urls: 'turn:...', username, credential }] })`.
  Whatever you write there can be read by everybody who opens the page.

## C. A Node host (most reliable)

Put the folder into a Git repository, then on **Render** (New > Web Service) or **Railway** (New project > from GitHub):

| setting | value |
|---|---|
| Root directory | leave empty (the server also serves the game, which is one folder up) |
| Build command | `npm install --prefix server` |
| Start command | `node server/server.js` |
| Health check | `/healthz` |
| Instances | exactly **1** (rooms live in memory) |

`PORT` is set by the host. Render's free plan sleeps after 15 minutes without players and needs about a minute to wake up; a
running match keeps it awake.

**Fly.io, or any machine with Docker:** save this as `Dockerfile` next to `index.html`, then `fly launch` and
`fly scale count 1`, or `docker build -t fair-game . && docker run -p 8080:8080 fair-game`.

```dockerfile
FROM node:22-alpine
WORKDIR /game
COPY . .
RUN npm install --prefix server --omit=dev
CMD ["node", "server/server.js"]
```

**Page and server in different places:** a static page can use this server too: `connect({ server: 'wss://your-server/ws' })`.

## Settings (environment variables)

| name | default | |
|---|---|---|
| `PORT` | `8080` | |
| `ORIGINS` | everybody | web addresses that may connect, separated by commas: `https://a.com,https://b.itch.io` |
| `GAME_DIR` | the folder above `server/` | the files to serve |

## What it does

Up to 16 players in a room, 500 rooms. It keeps each player's last state (4 KB at most) in memory and passes changes on; an
absent player's place is kept for 20 seconds. It has no accounts and no database, and writes nothing about players to the log.
Files under `server/`, `tools/`, `node_modules/` and hidden files are never served. When it is restarted, players reconnect by
themselves and the match goes on.
