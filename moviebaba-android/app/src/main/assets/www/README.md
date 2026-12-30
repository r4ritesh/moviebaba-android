# MovieBaba — Editable Website Source

## Quick Guide: Edit Movie URLs & Photos
1. Open **`js/data.js`** in your code editor (VS Code, Cursor, Sublime, TextEdit).
2. Find `export const CATALOG = [ ... ]`.
3. For any movie or series, update:
   - `heroImage` — Wide 16:9 banner (`'assets/my_banner.jpg'` or an `https://...` URL)
   - `posterImage` — Tall 2:3 poster (`'assets/my_poster.jpg'` or an `https://...` URL)
   - `streamUrl` — Direct playable `.mp4` link
   - `downloadUrl` — Direct downloadable `.mp4` link
4. Put your own images inside the **`assets/`** folder.
5. After editing, bump `CACHE_NAME` in **`sw.js`** (e.g., `'moviebaba-v2'` -> `'moviebaba-v3'`) so live browsers load the latest version.

## Preview Locally
Run inside this folder:
```bash
python3 -m http.server 8088
```
Then open `http://127.0.0.1:8088/`.

## Project Structure
- `index.html` — Site layout, navbar, modals, video player shell
- `css/styles.css` — Dark cinema styling & responsive layout
- `js/data.js` — All movies, series, video URLs, download URLs, photos & profiles
- `js/app.js` — Homepage carousels, search, filters, downloads manager
- `js/player.js` — Custom full-screen video player & subtitles
- `js/state.js` — Saved watchlist, continue watching & offline queue (`localStorage`)
- `assets/` — Movie banners (16:9) & posters (2:3)
- `icons/` & `manifest.json` — App icons & PWA install metadata
- `sw.js` — Offline caching service worker

## Deploy Live (GoDaddy / Netlify)
- **GoDaddy cPanel Hosting:** Upload all extracted files (or `moviebaba.zip`) into `public_html` and extract.
- **Netlify Drop (Free):** Drag this folder or `moviebaba.zip` onto https://app.netlify.com/drop, then point `moviebaba.co.in` DNS records (`A @ -> 75.2.60.5`, `CNAME www -> <your-site>.netlify.app`).
