# xotic.dev

Car photography, side projects and a few games, by XOTIC. Plain HTML, CSS and
JavaScript with no framework and no build step, hosted on Cloudflare Workers.
Every push to `main` deploys.

## Where things are

| What | File |
| --- | --- |
| Pages | `index.html`, `work.html`, `games.html`, `hayu.html`, `music.html`, `cv.html`, `about.html`, `contact.html`, `privacy.html`, `imprint.html`, `404.html` |
| Shared look (colours, nav, footer, dark mode) | `css/style.css` |
| Per-page styles | `css/<page>.css` |
| Menu, scroll reveal, contact form | `js/main.js` |
| Light/dark switch | `js/theme.js` |
| Water and lens in the footer | `js/water.js` |
| Listening room (browser side) | `js/music.js` |
| Listening room (server: one Durable Object) | `worker/index.js` |
| Canal Escape leaderboard (server: one Durable Object) | `worker/canal.js` |
| Games | `games/` (Hayu, Silver lining, Cosmic Hide & Seek, Canal Escape) |
| Photos and share images | `images/` |
| Security headers and caching | `_headers` |
| Cloudflare settings | `wrangler.jsonc` |

## Common edits

- **New photo:** add `images/photoN.jpg` (full size) and `images/photoN-sm.jpg`
  (900 px wide), then copy a `<figure class="shot">` block in `index.html` and
  update the filter counts above the gallery.
- **Contact form:** without a key, the form opens the visitor's email app. To
  get messages straight to your inbox, put a free [Web3Forms](https://web3forms.com)
  key into `access_key` in `contact.html`.
- **CV:** Education, Achievements and Languages are written but commented out
  in `cv.html`. Fill them in and remove the comment markers.
- **New Hayu build:** see the comment at the top of `games/hayu/index.html`.
- **New Canal Escape build:** the game's source lives in its own repo
  (`mehmetxeyd/canal-escape`). Run `npm run build` there and copy everything in
  its `dist/` folder into `games/canal-escape/`.
- **Canal Escape leaderboard, a rude name:** see the board with
  `curl https://xotic.dev/api/canal/board` (each entry has an `id`), then reset
  that name to "Player 123456" (`"action":"rename"`) or delete the entry
  (`"action":"remove"`). `pass` is the listening room's `PARTY_HOST_KEY`:

  ```bash
  curl -X POST https://xotic.dev/api/canal/admin -H 'Content-Type: application/json' \
    -d '{"pass":"YOUR_HOST_KEY","id":123456,"action":"rename"}'
  ```
- **Site log:** the dated list on the About page (`about.html`, "Site log").

## Run it locally

```bash
npx wrangler dev
```

The listening room needs two secrets on Cloudflare (`PARTY_HOST_KEY`, the
host's sign-in, and `YOUTUBE_API_KEY`, for search). Set them with
`npx wrangler secret put <NAME>`; never commit them.
