<p align="center">
  <img src="assets/logo/logo.png" alt="Grabbo logo" width="120">
</p>

<h1 align="center">Grabbo</h1>

<p align="center">
  <b>Download YouTube videos and playlists in the format and quality you choose.</b>
  You paste the link, pick one of the qualities the video offers and save the file.
  <i>It is free, requires no software to install and shows no ads.</i>
</p>

<p align="center">
  <a href="README.md">Español</a> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/Cris223511/grabbo/actions/workflows/ci.yml"><img src="https://github.com/Cris223511/grabbo/actions/workflows/ci.yml/badge.svg" alt="continuous integration status"></a>
  <a href="https://github.com/Cris223511/grabbo/releases/latest"><img src="https://img.shields.io/github/v/release/Cris223511/grabbo?label=version&color=ce1c2e" alt="latest version"></a>
  <img src="https://img.shields.io/badge/React-18-ce1c2e" alt="react 18">
  <img src="https://img.shields.io/badge/TypeScript-5-ce1c2e" alt="typescript 5">
  <img src="https://img.shields.io/badge/Node.js-20+-ce1c2e" alt="node 20 or later">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license"></a>
</p>

---

## Live demo

**[grabbo-gold.vercel.app](https://grabbo-gold.vercel.app)**

<p align="center">
  <img src="assets/screenshots/inicio.png" alt="Grabbo home screen" width="49%">
  <img src="assets/screenshots/lista.png" alt="a playlist during its download" width="49%">
</p>

## Features

- **Real qualities.** Each video lists only the resolutions it offers, from 144p up to 4K or higher, with frame rate, codec and approximate size.
- **Eight formats.** Video as MP4, MKV and WebM. Audio as MP3, M4A, WAV, FLAC and Opus.
- **No quality loss.** Video is merged into the chosen container without being re-encoded. M4A and Opus deliver YouTube's original audio track.
- **Playlists.** Every video is listed with its thumbnail and duration. Each row can be ticked, removed or adjusted on its own. Private or removed videos are skipped and their number is reported.
- **Overall and per-video quality.** The quality chosen for the list applies to every video that has it. A video that does not reach it uses the highest one it has below that. Each row also has its own selector.
- **List order.** Rows can be dragged to another position or moved with the arrow keys. The .zip file numbers the videos in that order.
- **Supported links.** Videos, Shorts, finished live streams, embedded videos and playlists. Several links can also be pasted at once.
- **YouTube Mix.** A video opened from a Mix offers to bring the rest of that playlist. Since YouTube keeps extending it endlessly, the first 50 videos are taken.
- **Saving.** A single video is saved automatically when it finishes. With several videos you can save everything as a .zip or each file separately.
- **Preview.** Each video opens in a window with its thumbnail, the player and the available qualities.
- **Download progress.** Percentage, speed and time left for each video and for the whole batch. A download can be cancelled at any time.
- **Persistent list.** After a reload the page keeps the added videos and the quality chosen for each one. Files already downloaded remain in the tab and must be saved before reloading.
- **Language and theme.** Spanish and English, with light and dark themes.

<p align="center">
  <img src="assets/screenshots/calidades.png" alt="preview of a video with its available qualities" width="70%">
</p>

## How it works

Grabbo is a web page with two server functions published on Vercel. The first one asks YouTube for the qualities of a video or the contents of a playlist. The second one fetches the tracks with [yt-dlp](https://github.com/yt-dlp/yt-dlp), merges or converts them with [FFmpeg](https://ffmpeg.org/) and sends the file to the browser.

Vercel functions keep no data between one request and the next. For that reason each download is resolved in a single response, which carries the progress notices first and the bytes of the file afterwards. The page separates both parts, shows the progress and assembles the file so it can be saved.

Files that fit on the function's disk are generated in full before being sent. For larger files the audio is downloaded first, and the video goes from YouTube to FFmpeg and from FFmpeg to the browser without being stored on disk. As a result, file size does not depend on the space available on the server.

YouTube rejects requests coming from data centres such as Vercel's. For that reason the functions reach the internet through [WARP](https://one.one.one.one/), Cloudflare's free network, using a tunnel set up by [wireproxy](https://github.com/whyvl/wireproxy). Each instance registers its own WARP identity when it starts and checks the tunnel before every request. If the tunnel does not respond, another one is opened through a different entry point. The server therefore needs no Google account session.

YouTube also decides which videos can be watched based on the country the request comes from, and that country is the one of the region where the function runs. The main functions run in São Paulo, and `api/us/` holds a copy of both that runs in Washington. When YouTube answers that a video is not available in Brazil, the page repeats the request on the copy and downloads the video from there.

Each region retries on its own, with a new WARP identity, the requests that fail for reasons tied to the exit IP, such as a YouTube rejection, a network drop or a session that only receives encrypted formats. If the region uses up its three attempts, the page moves on to the other one. Failures that belong to the video itself, such as a private or removed video, are reported right away.

## How quality is chosen

YouTube does not store one file per quality. It stores picture tracks and sound tracks separately, in several codecs. The server reads that list and determines which qualities exist for each output format.

- In **MP4** compatibility comes first. H.264 with AAC audio is used up to 1080p, and AV1 or VP9 at higher resolutions, since those are the only codecs YouTube offers at 2K, 4K and 8K.
- In **MKV** efficiency comes first. AV1 or VP9 is used with the best audio track available.
- In **WebM** only VP9 or AV1 tracks with Opus audio are accepted. If the video lacks them, the format is shown as unavailable.

When several tracks share the same resolution, the non-HDR version and the one with the higher frame rate are preferred. In dubbed videos the original language is kept.

## Limits

The time and space limits come from Vercel's free plan.

- **Five minutes per download.** The function is interrupted at 300 seconds. In that time it has to fetch the video from YouTube and finish sending it. On a slow connection a very heavy file may not complete. In that case the page reports it and suggests choosing a lower quality.
- **Large files.** Videos that do not fit on the function's disk are delivered as fragmented MP4, which plays in current browsers and players. As MKV and WebM those files have no seek index, and some players do not show their duration.
- **WAV and FLAC from long videos.** Conversion needs the whole file on disk. If it does not fit, the format is not offered for that video.
- **Browser memory.** Downloaded files remain in the tab until they are saved. A long playlist in high quality takes up browser memory and disk.
- **Country blocks.** A video its uploader blocked in both Brazil and the United States cannot be downloaded, even if it is available in the visitor's country.

## Publishing your own copy

Forking the repository and importing it into [Vercel](https://vercel.com/) is enough. No project setting needs to change and no environment variable is required. During the build wireproxy is downloaded at a pinned version and its checksum is verified, and the tunnel to WARP opens by itself when the function receives its first request.

Should WARP stop being available, the tunnel can be switched off with `GRABBO_WARP=0`. The server then connects directly and uses the YouTube session cookies stored in `YT_COOKIES`. Those cookies are best exported from an account created only for this purpose, because Google tends to close the session when it detects it from a server.

## Local development

**Node.js 20** or later is required. FFmpeg is installed as a project dependency and yt-dlp is downloaded automatically on first use.

```
git clone https://github.com/Cris223511/grabbo.git
cd grabbo
npm install
npm run dev
```

The `npm run dev` command starts the page with hot reload and a local server that answers the same routes that are functions on Vercel. From a home connection YouTube does not reject requests, so locally the tunnel stays off and no further setup is needed.

| Command | What it does |
| ------- | ------------ |
| `npm run dev` | Starts the page with hot reload and the local server. |
| `npm start` | Builds the page and serves it next to the local server at `http://localhost:8787`. |
| `npm run build` | Checks types and produces the production build in `dist`. |
| `npm run vendor` | Downloads wireproxy into `server/vendor`. Vercel runs it before building. |
| `npm test` | Runs the automated tests. |

## Configuration

No variable is required.

| Variable | What it is for |
| -------- | -------------- |
| `GRABBO_WARP` | `0` switches the WARP tunnel off and `1` switches it on outside Vercel. By default it is used only on Vercel. The tunnel works only on 64-bit Linux. |
| `YT_COOKIES` | Cookies of a YouTube session in Netscape format, base64-encoded. Used only when the tunnel is off. |
| `GRABBO_ORIGINS` | Additional addresses from which requests are accepted, separated by commas. |
| `GRABBO_PORT` | Port of the local development server. The default value is `8787`. |
| `GRABBO_FFMPEG` | Path to an FFmpeg other than the bundled one. |

## Security and privacy

- There are no user accounts, tracking or analytics.
- Videos pass through the server only during the download and are not stored.
- The functions only serve requests from their own page and reject those coming from other sites.
- Links are validated on the page and again on the server. Only YouTube identifiers are accepted.
- The server uses no Google account. The WARP identity is generated in each instance and contains nobody's data.
- wireproxy is downloaded at a pinned version and its checksum is verified before use.
- The site sends security headers and applies a strict content policy.

## Technologies

| Component | Tool | Use |
| --------- | ---- | --- |
| Interface | [React 18](https://react.dev/) and [TypeScript 5](https://www.typescriptlang.org/) | The page, with strict typing |
| Bundling | [Vite 5](https://vite.dev/) | Development server and production build |
| Styles | [Tailwind CSS](https://tailwindcss.com/) | Layout and light and dark themes |
| Server | [Vercel Functions](https://vercel.com/docs/functions) on [Node.js](https://nodejs.org/) | Querying and downloading, with no state between requests |
| Download | [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Querying YouTube and fetching the tracks |
| Internet access | [Cloudflare WARP](https://one.one.one.one/) through [wireproxy](https://github.com/whyvl/wireproxy) | Tunnel that YouTube accepts from Vercel's servers |
| Merging and conversion | [FFmpeg](https://ffmpeg.org/), through [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) | Merging picture and sound, and converting audio |
| Zip files | [client-zip](https://github.com/Touffy/client-zip) | Packing the playlist in the browser |
| Deployment | [Vercel](https://vercel.com/) | The page and its functions |

## Structure

| Folder | Contents |
| ------ | -------- |
| `api/` | The two Vercel functions, which delegate to `server/`, and in `api/us/` their copy in Washington. |
| `server/` | Queries, quality selection, download, WARP tunnel and local development server. |
| `scripts/` | Development environment startup and the wireproxy download for the build. |
| `shared/` | Code common to the page and the server, with link parsing and the API types. |
| `src/` | The page, with its components, its state and the texts in Spanish and English. |
| `tests/` | Tests for link parsing, quality selection, the wireproxy package, error classification, retries and the switch from one region to the other. |

## Responsible use

Grabbo must be used only with content that is your own, in the public domain, under a free licence or for which you have permission. Whoever uses it is responsible for respecting YouTube's terms of service and the rights of the authors.

## Contributing

Bugs and proposals are received in the [issues](https://github.com/Cris223511/grabbo/issues). To contribute code you can open a pull request.

## License

**MIT** © [Cris223511](https://github.com/Cris223511). The full text is in the [LICENSE](LICENSE) file.
