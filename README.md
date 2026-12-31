# xotic.dev

Car photography, side projects and a few games, by XOTIC. Plain HTML, CSS and
JavaScript with no framework and no build step, hosted on Cloudflare Workers.
Every push to `main` deploys. A branch that adds a new Durable Object fails its Cloudflare check; that is expected, and it deploys from `main`.

## Where things are

| What | File |
| --- | --- |
| Pages | `index.html`, `photos.html`, `work.html`, `games.html`, `hayu.html`, `music.html`, `cv.html`, `about.html`, `contact.html`, `privacy.html`, `imprint.html`, `404.html` |
| Shared look (colours, nav, footer, dark mode) | `css/style.css` |
| Per-page styles | `css/<page>.css` (`css/notfound.css` is the 404 page) |
| Film frames, on the home page and Photos | `css/frames.css` |
| Photo viewer | `js/viewer.js` |
| Menu, scroll reveal, contact form | `js/main.js` |
| Light/dark switch | `js/theme.js` |
| Glittering water and camera lens (footer of every page, and Puddle) | `js/water.js` |
| Listening room (browser side) | `js/music.js` |
| Listening room (server: one Durable Object) | `worker/index.js` |
| Links to a single photo, `/photos/<name>` | `worker/index.js` (`photoPage`) |
| Canal Escape leaderboard (server: one Durable Object) | `worker/canal.js` |
| All Flares Up with others (server: one Durable Object) | `worker/flares.js` |
| Sleepless Nights with others (server: one Durable Object) | `worker/nights.js` |
| A Breath Within the Roar with others (server: one Durable Object) | `worker/rides.js` |
| A Breath Within the Roar leaderboard (server: one Durable Object) | `worker/rideboard.js` |
| Soaring the Skies with others (server: one Durable Object) | `worker/skies.js` |
| Games | `games/` (Hayu, Silver lining, Cosmic Hide & Seek, Canal Escape, All Flares Up, Einseifen, bitte!, Sleepless Nights, A Breath Within the Roar, Soaring the Skies, Interchange, Puddle) |
| Photos and share images | `images/` |
| Scripts for adding photos, and the Blender scenes behind the game covers (`tools/covers/`) | `tools/` (not published) |
| Security headers and caching | `_headers` |
| Which pages the browser may fetch early | `speculation-rules.json` |
| Cloudflare settings | `wrangler.jsonc` |

## Common edits

- **New photo:** three steps.
  1. `python3 tools/photo.py original.jpg 14` makes all five files in `images/`
     and removes the metadata (place, date, camera). Add
     `--blur left,top,right,bottom` to hide a licence plate, or the `x,y` of
     every corner if the plate is at an angle.
  2. In `photos.html`, copy a `<figure class="shot">` into the right roll and
     change its `id`, link, picture, `alt` and caption. The `id` is the photo's
     address: `id="sandstone"` opens at `xotic.dev/photos/sandstone`.
  3. `python3 tools/gallery.py` updates the numbers, the counts, the sitemap and
     the list for search engines, and says so if something is missing.
- **Contact form:** without a key, the form opens the visitor's email app. To
  get messages straight to your inbox, put a free [Web3Forms](https://web3forms.com)
  key into `access_key` in `contact.html`. Links can tick the subject:
  `/contact?about=photos`, `website`, `job` or `other`.
- **CV:** Education, Achievements and Languages are written but commented out
  in `cv.html`. Fill them in and remove the comment markers.
- **Colours of the footer water:** `LOOK` near the end of `js/water.js`, one set
  for dark and one for light mode. Puddle works its colours out by itself, from
  the two you pick (`look` in `games/puddle/puddle.js`); the ready-made ones are
  in `games/puddle/index.html`.
- **New Hayu build:** see the comment at the top of `games/hayu/index.html`.
- **New A Breath Within the Roar build:** the game's source lives in its own repo
  (`mehmetxeyd/a-breathe-within-the-roar`). There is no build step: replace everything in
  `games/a-breath-within-the-roar/` with what is there, except its `README.md` and `tools/`.
- **New Soaring the Skies build:** the game's source lives in its own repo
  (`mehmetxeyd/soaring-the-skies`). There is no build step: replace everything in
  `games/soaring-the-skies/` with what is there, except its `README.md` and `tools/`. Keep the
  `index.html` that is here: it has the page title, the share picture and the link back to Games.
  If the original's `index.html` changed, copy its body over and put the link back in.
- **New Interchange build:** the game's source lives in its own repo
  (`mehmetxeyd/interchange`). There is no build step: replace everything in
  `games/interchange/` with what is there, except its `README.md`, `.gitignore` and `tools/`.
- **New Canal Escape build:** the game's source lives in its own repo
  (`mehmetxeyd/canal-escape`). Run `npm run build` there and copy everything in
  its `dist/` folder into `games/canal-escape/`.
- **New All Flares Up build:** the game's source lives in its own repo
  (`mehmetxeyd/all-flares-up`). Copy its `css/`, `js/`, `lib/` and `fonts/` folders
  into `games/all-flares-up/`. Keep the `index.html` that is here: it has the page
  title, the share picture, the address of the relay and the link back to Games.
- **New Einseifen, bitte! build:** the game's source lives in its own repo
  (`mehmetxeyd/einseifen-bitte`). There is no build step: replace everything in
  `games/einseifen-bitte/` with what is there, except its `README.md`.
- **New Sleepless Nights build:** the game's source lives in its own repo
  (`mehmetxeyd/sleepless-nights`). There is no build step: replace everything in
  `games/sleepless-nights/` with what is there, except its `README.md`, `.gitignore`
  and `tools/`. The server for driving with others stays here, in `worker/nights.js`.
- **Canal Escape leaderboard, a rude name:** see the board with
  `curl https://xotic.dev/api/canal/board` (each entry has an `id`), then reset
  that name to "Player 123456" (`"action":"rename"`) or delete the entry
  (`"action":"remove"`). `pass` is the listening room's `PARTY_HOST_KEY`:

  ```bash
  curl -X POST https://xotic.dev/api/canal/admin -H 'Content-Type: application/json' \
    -d '{"pass":"YOUR_HOST_KEY","id":123456,"action":"rename"}'
  ```
- **A Breath Within the Roar leaderboard, a rude name:** the same, with
  `https://xotic.dev/api/rides/board` and `https://xotic.dev/api/rides/board/admin`. Names go
  back to "Rider 123456".
- **Site log:** the dated list on the About page (`about.html`, "Site log"). The
  newest six are open, older ones go under "Earlier".
- **Changed a page a lot?** Update its date in `sitemap.xml`.

## Run it locally

```bash
npx wrangler dev
```

The listening room needs two secrets on Cloudflare (`PARTY_HOST_KEY`, the
host's sign-in, and `YOUTUBE_API_KEY`, for search). Set them with
`npx wrangler secret put <NAME>`; never commit them.
