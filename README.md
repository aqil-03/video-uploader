# KilatFrame — private self-hosted video uploader

A React + TypeScript + Vite frontend backed by an Express API that accepts real video
uploads and processes them with FFmpeg. Built for a single owner; every feature is
unlocked by default.

## What's included

- **Uploads:** drag/drop or file picker, real multipart upload with progress, 10 GB
  limit. MP4, MOV, MKV, AVI, WEBM, M4V, TS, MTS, FLV, WMV, MPEG, MPG and 3GP are
  supported; the server detects the real container and codecs with ffprobe.
- **Metadata:** resolution, duration, fps, codec, audio, HDR metadata and bitrate are
  read by **ffprobe**.
- **Processing:** server-side FFmpeg:
  - `copy` mode remuxes H.264/HEVC/AV1/MPEG-4 sources with AAC/MP3/AC3/E-AC3/ALAC
    audio (`-c copy`, `+faststart`), including the `aac_adtstoasc` fix for TS/MTS.
  - Unsupported codecs (VP8/VP9/Opus, FLV1, WMV2, MPEG-2, H.263, PCM, etc.) are
    automatically transcoded to H.264/AAC.
  - If a remux fails or FFmpeg produces an empty/truncated file, the job automatically
    retries with a full H.264/AAC transcode.
  - Copy-mode fallbacks keep the source resolution/fps, so 4K stays 3840×2160.
  - `encode` mode transcodes to H.264/AAC with 720p, 1080p or **4K** output,
    30/60/120 fps and standard/high/maximum quality.
  - HDR is preserved when stream-copying compatible HEVC/AV1 files.
- **Progress/cancel:** live progress parsed from FFmpeg, cancel kills the process and
  removes the partial file.
- **Results:** streaming preview plus download of the processed MP4.
- **TikTok:** connect one or more TikTok accounts with OAuth, choose an account and
  publish the processed video with a title, hashtags and privacy setting through the
  official **TikTok Content Posting API** (`/v2/post/publish/video/init/`). Tokens are
  encrypted at rest and never sent to the browser.
- **Diagnostics:** every job writes a log under `server/data/logs/` with the command,
  probe data, attempts, FFmpeg stderr and validation results. Users only see
  human-readable errors; raw FFmpeg output stays in the log.
- **No tiers:** no PRO plan, no free quota, no payment, no login, no review moderation.
  Reviews are published immediately and stored locally.
- Records, originals and outputs persist under `server/data/`.

## Run

```bash
npm install
npm run dev
```

- Web app: http://127.0.0.1:5173 (Vite proxies `/api` to the API)
- API: http://127.0.0.1:8787

Production:

```bash
npm run build
npm start        # serves dist/ and the API on http://127.0.0.1:8787
```

When using `npm start`, set `APP_ORIGIN=http://127.0.0.1:8787` (or your public URL)
so OAuth returns to the production app instead of the Vite dev server.

FFmpeg and ffprobe ship as npm packages (`ffmpeg-static`, `ffprobe-static`), so no
system FFmpeg install is required.

### Environment variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | API port |
| `HOST` | `127.0.0.1` | Bind address (set `0.0.0.0` in a container) |
| `MAX_UPLOAD_BYTES` | `10737418240` (10 GB) | Per-file upload limit |
| `KILATFRAME_DATA_DIR` | `server/data` | Storage/log directory (used by tests) |
| `TIKTOK_CLIENT_KEY` | — | TikTok app client key |
| `TIKTOK_CLIENT_SECRET` | — | TikTok app client secret |
| `TIKTOK_REDIRECT_URI` | `http://127.0.0.1:8787/api/tiktok/callback` | Must match the TikTok developer portal exactly |
| `APP_ORIGIN` | `http://127.0.0.1:5173` | Where OAuth returns the browser |
| `TIKTOK_TOKEN_ENCRYPTION_KEY` | generated file | 32-byte base64/hex key for AES-256-GCM |
| `TIKTOK_STATUS_TIMEOUT_MS` | `900000` | Max wait for TikTok processing |

Copy `.env.example` to `.env`; the server loads it automatically.

## TikTok setup

1. Create an app in the [TikTok developer portal](https://developers.tiktok.com/).
2. Enable **Login Kit** and **Content Posting API**; add scopes
   `user.info.basic` and `video.publish`.
3. Register the exact Redirect URI, e.g.
   `http://127.0.0.1:8787/api/tiktok/callback` (TikTok may require HTTPS/tunnel for
   non-localhost setups).
4. Put the client key/secret, redirect URI and `APP_ORIGIN` in `.env`, then restart.
5. Open the app → **Connect TikTok Account** → approve → the account appears in the
   dropdown. Repeat for more accounts.
6. Process a video, press **Upload to TikTok**, choose the account, enter title,
   hashtags and privacy, then publish.

> TikTok only allows **unaudited** apps to publish with `SELF_ONLY` (Only me). Public
> privacy levels require TikTok's Content Posting API audit. The UI defaults to
> private and explains this. Direct posting uses `video.publish`, not the inbox flow.

### TikTok security

- Access/refresh tokens are encrypted with **AES-256-GCM**; only ciphertext is stored
  in `server/data/tiktok/accounts.json` (mode `0600`).
- Set `TIKTOK_TOKEN_ENCRYPTION_KEY` yourself for production; otherwise the server
  creates `server/data/tiktok/key.bin`. Back up the key — losing it requires
  reconnecting every account.
- The frontend never receives tokens. OAuth state is single-use, expires after 10
  minutes and is validated on callback.
- Removing an account deletes its encrypted tokens and attempts TikTok revocation.
- Logs contain publish IDs, statuses and error codes, never access/refresh tokens.

## API

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check and limits |
| `POST` | `/api/videos` | Upload a video (`multipart` field `video`) |
| `GET` | `/api/videos/:id` | Stored record + metadata |
| `GET` | `/api/videos/:id/original` | Stream the original (range supported) |
| `POST` | `/api/videos/:id/process` | Start a job (`mode`, `resolution`, `fps`, `quality`, `color`) |
| `GET` | `/api/videos/:id/status` | Job status/progress/output |
| `DELETE` | `/api/videos/:id/process` | Cancel the running job |
| `GET` | `/api/videos/:id/result` | Stream the processed video |
| `GET` | `/api/videos/:id/download` | Download the processed video |
| `DELETE` | `/api/videos/:id` | Delete the record, original and output |
| `GET` | `/api/tiktok/status` | TikTok config/scopes/privacy levels |
| `GET` | `/api/tiktok/connect` | Start TikTok OAuth |
| `GET` | `/api/tiktok/callback` | OAuth callback (registered redirect URI) |
| `GET` | `/api/tiktok/accounts` | Connected accounts (no tokens) |
| `DELETE` | `/api/tiktok/accounts/:id` | Remove an account and its tokens |
| `POST` | `/api/tiktok/videos/:videoId/upload` | Publish processed video to TikTok |
| `GET` | `/api/tiktok/uploads/:jobId` | TikTok publish progress/status |

`resolution` accepts `720`, `1080`, `2160` or `4k`. Example:

```bash
curl -F "video=@clip.dat;type=application/octet-stream" http://127.0.0.1:8787/api/videos
curl -X POST -H "Content-Type: application/json" \
  -d '{"mode":"encode","resolution":"4k","fps":"60","quality":"tinggi","color":"sdr"}' \
  http://127.0.0.1:8787/api/videos/<id>/process
curl http://127.0.0.1:8787/api/videos/<id>/status
```

## Validation rules

- Upload limit: 10 GB per file (configurable).
- Supported extensions: `.mp4`, `.mov`, `.mkv`, `.avi`, `.webm`, `.m4v`, `.ts`,
  `.mts`, `.flv`, `.wmv`, `.mpeg`, `.mpg`, `.3gp` (content detection is by ffprobe,
  not extension).
- The file must contain a real video stream (duration ≥ 0.1 s). Text files and
  single-frame images are rejected with `415` and a human-readable message.
- Output settings are normalised server-side (`4k` → `2160`, invalid values fall back
  to safe defaults).
- IDs must be UUIDs; uploaded filenames are sanitised.

## Tests

```bash
npm test
```

The suite starts isolated API instances and generates real fixtures with FFmpeg for
every supported container/codec combination:

- MP4/MOV/M4V/HEVC (copy path), AVI (MPEG-4/MP3)
- MKV + WEBM (VP9/Opus -> H.264/AAC transcode)
- TS (MPEG-2, and H.264/AAC remux), MTS (H.264/AC3)
- FLV (FLV1), WMV (WMV2/WMA), MPEG/MPG (MPEG-2/MP2), 3GP (H.263/AAC)
- 4K H.264 + PCM -> 3840x2160 H.264/AAC fallback
- Explicit 4K encode
- Forced remux failure -> automatic transcode retry
- Forced total failure -> friendly API error + detailed log
- Non-video rejection and 10 GB/supported-format health metadata

TikTok coverage:

- AES-256-GCM token encryption round-trip and encrypted account store
- OAuth URL/state generation
- Caption/hashtag limits and chunk planning
- Error mapping
- Full OAuth + two-account + publish flow against a local mock of the official
  TikTok endpoints (OAuth token, user info, video init, chunk upload, status)

Live TikTok calls require your real TikTok app credentials; the automated tests use
the mock so they run without network access.

## Pipeline notes

The previous "Nothing was written into output file / Conversion failed" error was
caused by `scale=-2:H:force_original_aspect_ratio=decrease` producing an odd width
(for example a 2160×3840 portrait clip scaled to h=2160 became 1215×2160), which
libx264 rejects. The pipeline now uses `scale=-2:H`, which keeps the width even.

Additional hardening:

- Primary video stream is mapped with `-map 0:V:0` (not `0:v:0`) so attached cover
  art cannot produce an empty output.
- AAC copied from MPEG-TS/MTS gets `aac_adtstoasc`; HEVC copy gets the `hvc1` tag.
- Data/subtitle streams are dropped before MP4 muxing.
- The output is probed after every attempt; empty or truncated output triggers the
  transcode fallback instead of being reported as success.
- Record writes retry on Windows file locks (`EPERM`/`EBUSY`/`EACCES`).

## Storage and staging

```
server/data/
  uploads/   original uploads (server-generated names)
  outputs/   processed MP4s
  records/   one JSON record per video
  logs/      per-job processing logs and upload validation logs
  tiktok/    encrypted account store + token encryption key
```

- Jobs left running by a crash are marked failed on startup.
- This is intended for private/self-hosted use and has no authentication or user
  accounts. Bind to localhost or put it behind your own access control if exposed.

## Frontend structure

```
src/
  App.tsx              page composition, upload + job orchestration
  api.ts               XHR upload with progress, job/status calls
  tiktok.ts            TikTok API client/types for the UI
  components/          BrandBar, HeroCopy, HeroCompare, Scene, UploadPanel,
                       ProcessPanel, PrivateCard, TikTokCard, TikTokUploadModal,
                       Guide, Reviews, Modals, Icons
  data.ts              seeded reviews
  types.ts             shared client types
  hooks.ts             localStorage, toast, formatters
  i18n.ts              BM/EN strings
  sample.ts            in-browser sample clip generator (then uploaded for real)
  styles.css           design tokens, layout, responsive rules
server/
  index.mjs            Express API, ffprobe metadata, FFmpeg jobs, static hosting
  tiktok/
    client.mjs         official TikTok OAuth + Content Posting API client
    crypto.mjs         AES-256-GCM token encryption/key handling
    routes.mjs         OAuth, account and publish routes/jobs
    store.mjs          encrypted account persistence
  test/                pipeline, TikTok unit and mock OAuth/publish tests
.env.example           TikTok/client configuration template
```
