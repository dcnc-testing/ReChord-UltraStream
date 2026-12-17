# ReChord UltraStream (prototype)

A small, self-hosted ReChord add-on backed by public audio items in the Internet Archive. It uses ReChord's HTTP add-on protocol (`/manifest.json`, `/search`, `/stream/{id}`). It does not scrape subscription services, bypass DRM, or download files into ReChord.

## Important limitations
- Internet Archive availability and rights vary by item and country. The prototype only queries items indexed as `mediatype:audio`; it does not independently determine copyright status. Listen only to material you are legally entitled to access.
- A FLAC/WAV file extension is not proof that the recording is lossless: an archive upload may have been transcoded. The add-on therefore reports the container/format conservatively and must not be treated as a verified studio-quality catalogue.
- This is a server, not an Android APK. ReChord expects an HTTPS address reachable by your phone. Deploy it to a Node.js host you control, then add the deployed HTTPS base URL in ReChord's Sources/Add-ons screen.
- `allowDownloads: 0` tells ReChord not to use this source for downloads.

## Run locally
Requires Node.js 20+.

```sh
npm start
```

Set `PUBLIC_BASE_URL` to the public HTTPS base URL before deploying, e.g. `https://your-host.example`. The host must support Node 20 and outbound HTTPS requests. The service listens on `PORT` (default 8787).

## ReChord protocol
- `GET /manifest.json`
- `GET /search?q=...&title=...&artist=...&quality=best`
- `GET /stream/{archiveIdentifier}?quality=best`

The stream endpoint returns the JSON stream object ReChord expects, pointing to the Internet Archive's original file URL. It prefers FLAC, then WAV/AIFF/ALAC, then other supported formats. It reports the container but does not claim to verify the recording's original mastering or provenance. Actual file availability and playback depend on the archive item and ReChord's stream handling.

## Deploy
This project can be deployed as a Node.js web service on a host that supports Node.js 20+. Configure the start command as `npm start` and set `PUBLIC_BASE_URL` to the HTTPS URL assigned by the host. The app does not need a database or API key. Keep the service public so ReChord can reach it.
