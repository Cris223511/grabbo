<p align="center">
  <img src="assets/logo/logo.png" alt="Grabbo logo" width="120">
</p>

<h1 align="center">Grabbo</h1>

<p align="center">
  <b>Download YouTube videos and whole playlists in the format and quality you choose.</b> Paste the link,
  see the qualities the video really has and save the file, or the entire playlist as a .zip.
  <i>The work is done by an engine running on your own computer: no queues, no ads and no paid plans.</i>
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

The page is published, but it needs the engine running on your computer to download. The steps are in [Getting started](#getting-started).

<p align="center">
  <img src="assets/screenshots/inicio.png" alt="Grabbo home screen" width="49%">
  <img src="assets/screenshots/lista.png" alt="a playlist halfway through its download" width="49%">
</p>

## How it works

Grabbo has two parts. The **page** is the control panel: that is where you paste the link, choose format and quality and follow the progress. The **engine** is a small program you start on your computer, and it does the real work with [yt-dlp](https://github.com/yt-dlp/yt-dlp) and [FFmpeg](https://ffmpeg.org/): it queries YouTube, downloads the tracks, merges them and hands you the file.

It is split this way for a practical reason. YouTube blocks the addresses of shared servers and cloud services cut off any long task, which is why download sites limit quality or charge for it. An engine on your computer uses your home connection, has no time or size limit and costs nobody anything.

## Getting started

You need **Node.js 20** or newer and **FFmpeg**. On Windows both install with one line:

```
winget install OpenJS.NodeJS.LTS Gyan.FFmpeg
```

Then download the project and start the engine:

```
git clone https://github.com/Cris223511/grabbo.git
cd grabbo
npm install
npm start
```

`npm start` builds the page and starts the engine. Grabbo is then available at **http://localhost:8787**. The first time, the engine downloads yt-dlp by itself, and afterwards it updates it once a day.

If the page is published online (on Vercel, for example), `npm run motor` is enough: the site detects the engine running on your computer and uses it. The first time, the browser may ask permission for the page to connect to local programs.

## Features

- **Real qualities only.** Each video shows the resolutions it truly offers, from 144p to 8K, with frame rate, codec and approximate size. A quality the video does not have cannot be chosen.
- **Eight formats.** Video as MP4, MKV and WebM. Audio as MP3, M4A, WAV, FLAC and Opus.
- **No quality loss.** Video is merged into the chosen container without being re-encoded. M4A and Opus deliver YouTube's original audio track as is.
- **Whole playlists.** Every video is listed with thumbnail and duration, and each row can be ticked, removed or adjusted on its own. Private or removed videos are skipped and counted.
- **Overall and per-video quality.** When a quality is chosen for the whole list, each video uses it if it has it. Otherwise it uses the highest one it has below that. Each row also has its own selector.
- **Any link.** Browser links, share links, Shorts, finished live streams, embeds and playlists. Several links pasted at once also work.
- **Flexible saving.** A single video saves itself when it finishes. With several you can save everything as a .zip that keeps the playlist order, all in a row or one by one.
- **Preview.** Each video opens in a window with its thumbnail, the player and the list of available qualities.
- **Live progress.** Percentage, speed and time left per video and for the whole batch, with cancel at any moment.
- **The list is not lost.** After reloading the page it is still there, along with the files that were already ready.
- **Spanish and English,** with light and dark themes.

<p align="center">
  <img src="assets/screenshots/calidades.png" alt="preview of a video with its available qualities" width="70%">
</p>

## How quality is chosen

YouTube does not store one file per quality. It stores picture tracks and sound tracks separately, in several codecs, and the video is assembled from those. The engine reads that list and builds a ladder for each output format:

- In **MP4** compatibility comes first. H.264 with AAC audio is used while it exists (up to 1080p) and above that AV1 or VP9, which is all YouTube offers at 2K, 4K and 8K.
- In **MKV** efficiency comes first. AV1 or VP9 is taken with the best audio available.
- In **WebM** only VP9 or AV1 tracks with Opus audio qualify. If the video lacks them, the format is shown as unavailable instead of promising something that would need re-encoding.

Among several tracks of the same resolution, the non-HDR version is preferred, since it looks right on any screen, and then the one with the higher frame rate. In dubbed videos the original language is kept.

## Security and privacy

> **Nothing goes through third-party servers.** The page talks only to the engine on your computer, and the engine talks to YouTube. There are no accounts, tracking or analytics.

- The engine listens only on `127.0.0.1`, so it is not visible from the network.
- It only accepts requests from the page itself, the local version and the published site. Any other website is rejected.
- It checks who each request is addressed to, which stops attacks that point a foreign domain at your computer.
- Links are validated on the page and again in the engine. Only YouTube identifiers are accepted.
- Files live in a temporary folder, are deleted after two hours and also when the engine stops.
- The published site ships security headers and a strict content policy.

## Configuration

Everything works with no configuration. These environment variables are optional:

| Variable | What it is for |
| -------- | -------------- |
| `GRABBO_PORT` | Engine port. Defaults to `8787`. |
| `GRABBO_ORIGINS` | Extra addresses from which the page may use the engine, comma separated. Needed if you publish the site on your own domain. |
| `GRABBO_COOKIES_FROM_BROWSER` | Browser to take your YouTube session from (`chrome`, `edge`, `firefox`). Useful for age restricted videos or when YouTube asks to confirm you are not a robot. |
| `GRABBO_FFMPEG` | Folder where FFmpeg lives, if it is not on the PATH. |

## Technologies

| Component | Tool | What it is used for |
| --------- | ---- | ------------------- |
| Interface | [React 18](https://react.dev/) and [TypeScript 5](https://www.typescriptlang.org/) | The page, with strict typing |
| Bundling | [Vite 5](https://vite.dev/) | Development server and production build |
| Styles | [Tailwind CSS](https://tailwindcss.com/) | The design and the light or dark theme |
| Engine | [Node.js](https://nodejs.org/) | Local server, download queue and progress |
| Download | [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Querying YouTube and fetching the tracks |
| Merging and conversion | [FFmpeg](https://ffmpeg.org/) | Merging picture and sound, and converting audio |
| Zip files | [archiver](https://github.com/archiverjs/node-archiver) | Packing a whole playlist without loading it in memory |
| Deployment | [Vercel](https://vercel.com/) | The page only, as a static site |

## Commands

| Command | What it does |
| ------- | ------------ |
| `npm start` | Builds the page and starts the engine at `http://localhost:8787`. |
| `npm run motor` | Starts the engine only. |
| `npm run dev` | Development server for the page, with hot reload. |
| `npm run build` | Checks types and produces the production build in `dist`. |
| `npm test` | Runs the automated tests. |

## Structure

```
engine/   the engine: local server, queries, quality ladder and download queue
shared/   what the page and the engine share: link parsing and api types
src/      the page: components, state, Spanish and English texts
tests/    tests for link parsing and quality selection
```

## Responsible use

Grabbo is a tool. Only download content that is your own, in the public domain, freely licensed or that you have permission to use, and respect the terms of service and the rights of whoever made the video.

## Contributing

Bug reports and ideas are welcome in the [issues](https://github.com/Cris223511/grabbo/issues). To contribute code, open a pull request.

## License

**MIT** © [Cris223511](https://github.com/Cris223511). You may use, modify and share it freely. The full text is in the [LICENSE](LICENSE) file.
