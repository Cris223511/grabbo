<p align="center">
  <img src="assets/logo/logo.png" alt="Grabbo logo" width="120">
</p>

<h1 align="center">Grabbo</h1>

<p align="center">
  <b>Download YouTube videos and whole playlists in the format and quality you choose.</b> Paste the link,
  see the qualities the video really has and save the file, or the entire playlist as a .zip.
  <i>Everything happens on the page: nothing to install, no ads and no paid plans.</i>
</p>

<p align="center">
  <a href="README.md">Español</a> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/Cris223511/grabbo/actions/workflows/ci.yml"><img src="https://github.com/Cris223511/grabbo/actions/workflows/ci.yml/badge.svg" alt="continuous integration status"></a>
  <a href="https://github.com/Cris223511/grabbo/releases/latest"><img src="https://img.shields.io/github/v/release/Cris223511/grabbo?label=release&color=ce1c2e" alt="latest release"></a>
  <img src="https://img.shields.io/badge/React-18-ce1c2e" alt="react 18">
  <img src="https://img.shields.io/badge/TypeScript-5-ce1c2e" alt="typescript 5">
  <img src="https://img.shields.io/badge/Node.js-20+-ce1c2e" alt="node 20 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license"></a>
</p>

---

## Live demo

**[grabbo-gold.vercel.app](https://grabbo-gold.vercel.app)**

<p align="center">
  <img src="assets/screenshots/inicio.png" alt="Grabbo home screen" width="49%">
  <img src="assets/screenshots/lista.png" alt="a playlist halfway through its download" width="49%">
</p>

## How it works

Grabbo is a single page backed by two server functions, published on Vercel. The first one asks YouTube which qualities a video has or which videos a playlist holds. The second one downloads: it fetches the tracks with [yt-dlp](https://github.com/yt-dlp/yt-dlp), merges or converts them with [FFmpeg](https://ffmpeg.org/) and sends the file to the browser.

Vercel functions keep nothing between one request and the next, so each download travels in **a single response**. Progress notices arrive first and then, over the same channel, the bytes of the file. The page splits them apart, shows the progress and assembles the file to save it.

Files that fit on the function's disk are built in full before being sent. Heavier ones take another route: the sound is fetched first and the picture goes straight from YouTube to FFmpeg and from FFmpeg to the browser, without touching the disk. That way size no longer depends on the server.

## Publishing your own copy

YouTube rejects cloud servers unless the request carries a signed-in session. That is why the server needs the cookies of a Google account. Use a secondary account, not your personal one.

1. Fork the repository and import it into [Vercel](https://vercel.com/). No project setting needs to change.
2. In an incognito window, sign in to YouTube with the secondary account, open `https://www.youtube.com/robots.txt` and export the cookies in Netscape format with an extension such as *Get cookies.txt LOCALLY*. Close the window without signing out.
3. Convert the file to base64 and store it in Vercel as the `YT_COOKIES` environment variable, marked as sensitive:

   ```
   base64 -w0 cookies.txt
   ```

4. Redeploy. The cookies file must never be pushed to the repository.

Cookies expire from time to time. When YouTube starts rejecting requests, repeat steps 2 to 4.

## Local development

You need **Node.js 20** or later. FFmpeg ships as a dependency and yt-dlp downloads itself the first time.

```
git clone https://github.com/Cris223511/grabbo.git
cd grabbo
npm install
npm run dev
```

`npm run dev` starts the page with hot reload and a local server that answers the same routes that are functions on Vercel. From a home connection YouTube does not ask for cookies, so there is nothing else to set up.

## Features

- **Real qualities only.** Each video shows the resolutions it truly offers, from 144p to 4K and beyond, with frame rate, codec and approximate size. A quality the video does not have cannot be chosen.
- **Eight formats.** Video as MP4, MKV and WebM. Audio as MP3, M4A, WAV, FLAC and Opus.
- **No quality loss.** Video is merged into the chosen container without being re-encoded. M4A and Opus deliver YouTube's original audio track as is.
- **Whole playlists.** Every video is listed with thumbnail and duration, and each row can be ticked, removed or adjusted on its own. Private or removed videos are skipped and counted.
- **Overall and per-video quality.** When a quality is chosen for the whole list, each video uses it if it has it. Otherwise it uses the highest one it has below that. Each row also has its own selector.
- **Your own order.** Each row can be dragged to another position, or moved with the arrow keys, and the zip numbers the files in that order.
- **Any link.** Browser links, share links, Shorts, finished live streams, embeds and playlists. Several links pasted at once also work.
- **Flexible saving.** A single video saves itself when it finishes. With several you can save everything as a .zip that keeps the playlist order, all in a row or one by one.
- **Preview.** Each video opens in a window with its thumbnail, the player and the list of available qualities.
- **Live progress.** Percentage, speed and time left per video and for the whole batch, with cancel at any moment.
- **The list is not lost.** After reloading the page it is still there with what you chose for each video. Files already downloaded live in the tab and must be saved before reloading.
- **Spanish and English,** with light and dark themes.

<p align="center">
  <img src="assets/screenshots/calidades.png" alt="preview of a video with its available qualities" width="70%">
</p>

## How quality is chosen

YouTube does not store one file per quality. It stores picture tracks and sound tracks separately, in several codecs, and the video is assembled from those. The server reads that list and builds a ladder for each output format:

- In **MP4** compatibility comes first. H.264 with AAC audio is used while it exists (up to 1080p) and above that AV1 or VP9, which is all YouTube offers at 2K, 4K and 8K.
- In **MKV** efficiency comes first. AV1 or VP9 is taken with the best audio available.
- In **WebM** only VP9 or AV1 tracks with Opus audio qualify. If the video lacks them, the format is shown as unavailable instead of promising something that would need re-encoding.

Among several tracks of the same resolution, the non-HDR version is preferred, since it looks right on any screen, and then the one with the higher frame rate. In dubbed videos the original language is kept.

## Limits

They come from Vercel's free plan, and they are worth knowing:

- **Five minutes per download.** The function is cut off at 300 seconds. In that time it has to fetch the video from YouTube and finish sending it to you, so on a slow connection a very heavy file may not arrive whole. The page says so and suggests a lower quality.
- **Very heavy files.** Videos that do not fit on the function's disk are sent as fragmented MP4, which plays in any current browser and player. As MKV and WebM those files come without a seek index, and some players do not show their duration.
- **WAV and FLAC from long videos.** Converting needs the whole file on disk. If it does not fit, the format is not offered for that video.
- **Files live in the tab** until you save them. A long playlist in high quality takes up browser memory and disk.

## Security and privacy

- There are no accounts, tracking or analytics. Videos pass through the server only while the download lasts and are not kept.
- The functions only serve their own page. A request coming from another site is rejected.
- Links are validated on the page and again on the server. Only YouTube identifiers are accepted.
- The YouTube cookies live as a sensitive variable on Vercel and never reach the browser or the repository.
- The site ships security headers and a strict content policy.

## Configuration

| Variable | What it is for |
| -------- | -------------- |
| `YT_COOKIES` | Cookies of a YouTube session in Netscape format, base64-encoded. Required on Vercel and optional locally. |
| `GRABBO_ORIGINS` | Extra addresses requests are accepted from, separated by commas. |
| `GRABBO_PORT` | Port of the local development server. Defaults to `8787`. |
| `GRABBO_FFMPEG` | Path to your own FFmpeg, if you do not want the bundled one. |

## Technologies

| Component | Tool | What it is used for |
| --------- | ---- | ------------------- |
| Interface | [React 18](https://react.dev/) and [TypeScript 5](https://www.typescriptlang.org/) | The page, with strict typing |
| Bundling | [Vite 5](https://vite.dev/) | Development server and production build |
| Styles | [Tailwind CSS](https://tailwindcss.com/) | The design and the light or dark theme |
| Server | [Vercel Functions](https://vercel.com/docs/functions) on [Node.js](https://nodejs.org/) | Querying and downloading, with no state between requests |
| Download | [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Querying YouTube and fetching the tracks |
| Merging and conversion | [FFmpeg](https://ffmpeg.org/), via [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) | Merging picture and sound, and converting audio |
| Zip files | [client-zip](https://github.com/Touffy/client-zip) | Packing a whole playlist in the browser |
| Deployment | [Vercel](https://vercel.com/) | The page and its functions |

## Commands

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | Page with hot reload and local server, both at once. |
| `npm start` | Builds the page and serves it next to the local server at `http://localhost:8787`. |
| `npm run build` | Checks types and produces the production build in `dist`. |
| `npm test` | Runs the automated tests. |

## Structure

```
api/      the two vercel functions, which only point to server/
server/   queries, quality ladder, download and local development server
shared/   what the page and the server share: link parsing and api types
src/      the page: components, state, texts in spanish and english
tests/    tests for link parsing and quality selection
```

## Responsible use

Grabbo is a tool. Only download content that is your own, in the public domain, freely licensed or that you have permission to use, and respect the terms of service and the rights of whoever made the video.

## Contributing

Bug reports and ideas are welcome in the [issues](https://github.com/Cris223511/grabbo/issues). To contribute code, open a pull request.

## License

**MIT** © [Cris223511](https://github.com/Cris223511). You may use, modify and share it freely. The full text is in the [LICENSE](LICENSE) file.
