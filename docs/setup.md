# Installation and phone setup

[Quick start](../README.md#quick-start) · [Connect your phone](#connect-your-phone) · [Checks](#check-for-duplicates) · [Troubleshooting](#troubleshooting)

## Docker Compose

The [Compose file](../compose.yaml) builds the scanner, including Tesseract and Poppler. It keeps the connection in a named volume, runs as a non-root user and publishes a loopback port. Your existing Paperless-ngx installation stays separate.

From the folder containing `compose.yaml`, use `sh start.command` on macOS or Linux or run `start.cmd` on Windows. If you have no `.env` file or existing password, the launcher creates a random password. Save the displayed credentials. Keep the folder and its hidden `.env` file private.

To configure the login yourself, create a private `.env` with your own unique `APP_PASSWORD`. You may also set `APP_USERNAME` (default `receipt`) and `SCANNER_PORT` (default `3000`). Start and check the service with these commands.

```sh
docker compose up -d --build --wait
docker compose ps
docker compose port scanner 3000
```

Open the reported address in a web browser on the host. At the default port this is [http://127.0.0.1:3000](http://127.0.0.1:3000). On a headless NAS you can set up the proxy first or forward the port over an existing SSH connection with `ssh -L 3000:127.0.0.1:3000 user@nas-host`.

## Connect your phone

Keep the scanner private. The phone and server need to be on the same trusted network.

1. Choose a hostname your phone can resolve to the server’s LAN address. Use your router’s local DNS or your existing private DNS server.
2. Point a reverse proxy on the Docker host at `127.0.0.1:3000`. Give the proxy an HTTPS certificate your phone trusts. Keep the scanner at the root of its own hostname.
3. Limit the proxy to your private network. Leave router port forwarding off. Open the HTTPS address on your phone and allow camera access. Optionally use **Add to Home Screen**.

For example, an existing [Caddy](https://caddyserver.com/docs/automatic-https#local-https) installation running directly on the Docker host can use this site block.

```caddyfile
receipts.home.arpa {
    tls internal
    reverse_proxy 127.0.0.1:3000
}
```

For this example your phone needs a local DNS entry for `receipts.home.arpa` and must trust the public root certificate of your own Caddy installation. Keep the CA private key on the server. A trusted certificate you already manage is also suitable. A proxy running in another container needs a shared Docker network and a target such as `scanner:3000` instead of its own loopback address.

## Paperless connection

Use **Paperless connection** in the scanner to save the base URL of your Paperless installation and an API token from **My Profile**. The URL can contain a path prefix. Use a server address reachable from the scanner container and from your phone for match links. Inside Docker, `localhost` points to the scanner container itself.

Give the token permission to add documents and read the documents and tags the scanner should use. A saved connection takes precedence over the optional `PAPERLESS_URL` and `PAPERLESS_TOKEN` environment variables. It is stored in `/data/paperless.json` in the container. Treat both the volume and its backups as private.

Everyone using an installation shares the same connection. The app has one shared login, no individual accounts and no login rate limiting. Sessions expire after 24 hours or a restart. The bundled Compose configuration requires a password. Outside this configuration, `APP_AUTH_DISABLED=true` disables the login page. Only use that setting behind separate trusted access controls. Anyone who can reach an unprotected scanner can see match summaries, change the connection and send files.

## Upgrades and backups

Keep your `.env` and the same Compose project directory name so Docker selects the same named volume. Back up the volume and credentials privately before upgrading. For an existing non-Compose deployment, identify your current data volume and mount it at `/data` before switching. A new empty volume starts with no saved connection.

- To upgrade, replace the source files with a new release while preserving `.env`, then run `docker compose up -d --build --wait`.
- To stop the scanner while keeping the volume, use `docker compose down`. Avoid `--volumes` if you need the connection.
- To see logs, run `docker compose logs --tail 50 scanner`. Review them for sensitive details before sharing.

## Run without Compose

The Dockerfile includes the OCR tools. Rebuild the image when upgrading. On Debian or Ubuntu without Docker, install `tesseract-ocr`, `tesseract-ocr-eng` and `poppler-utils` with your package manager. The checks need `tesseract`, `pdftotext`, `pdfinfo` and `pdftoppm` on the server PATH.

For Docker, pass the same variables through your deployment's secret management, set `HOST=0.0.0.0`, and publish port 3000 to a trusted HTTPS proxy. Avoid committing credentials to a repository.

```sh
docker build -t receipt-to-paperless .
docker run --rm --env APP_PASSWORD --env APP_USERNAME --env APP_AUTH_DISABLED -e HOST=0.0.0.0 -p 127.0.0.1:3000:3000 -v receipt-paperless-data:/data receipt-to-paperless
```

Alternatively, install the OCR tools and use Node.js 22. Supply `APP_PASSWORD` through your environment and start `node server.js`. Set `APP_USERNAME` if you want to enforce a particular username. The server binds to `127.0.0.1:3000` by default and saves the connection under `./data`. Use `HOST`, `PORT` and `APP_DATA_DIR` to override those values. Standalone Node does not automatically load `.env`. See [the environment example](../.env.example).

## Scan on a phone

1. Tap **Scan receipt** and allow camera access. Leave a little background around all four sides, ideally on a plain, contrasting surface. Avoid glare and hard shadows. Tap the shutter when the outline settles. **Take photo** opens the phone's camera where supported. **Choose file** accepts existing photos and PDFs.
2. Check the outline. Automatic mode looks again at the captured photo and zooms in on the receipt when there is room. If it can't find a reliable outline, the full frame stays selected. Drag a corner or side to align the paper edges. A magnifier shows the point under your finger. Drag inside the outline to move it. **Auto** runs detection again, **Full photo** clears the crop, and **Undo** reverses the last adjustment. **Rotate** turns the picture and outline together.
3. Tap **Apply crop** to straighten the receipt, or **Use full photo** to keep the whole frame. Tap the preview to inspect the result and tap the enlarged image to see the original pixel scale. **Adjust crop** starts from the original photo, even after multiple edits.
4. Optionally enter a title and search for existing Paperless tags. Check the preview and tap **Send to Paperless**. The app accepts files up to 19 MiB within a 20 MiB request limit. PDFs pass through unchanged. Paperless handles OCR and classification.

Detection and perspective correction run in the browser. Checking or sending transfers the reviewed file to the scanner server. A small working image is used for detection. The crop is rendered from the original using a perspective transform and high-quality JPEG encoding. To limit phone memory use, processed images are capped at about 15 megapixels and 8192 pixels per side. Unrotated, uncropped files keep their original bytes.

The live camera requests high-resolution video and prefers a high-resolution still when the browser provides one. A manually adjusted live outline needs matching framing, so a different still aspect ratio uses the video frame instead. Camera capabilities vary by browser and phone. If the preview is soft, try **Take photo** for your phone's native camera and crop afterwards.

## Check for duplicates

Tap **Check for duplicates** on the review screen to compare your photo or PDF without adding anything to Paperless. **Send to Paperless** also runs the check automatically if the result is missing or more than a minute old. Changing the file, crop or connection clears the result.

- The app server reads the reviewed file with local OCR or PDF text extraction. It fetches every page of documents visible to the configured Paperless token and compares their full stored text. The app recognises English month names and treats ambiguous dates as day first. Matching transaction references, prices and totals help distinguish similar receipts. The Paperless document date provides supporting evidence when a printed date is missing.
- The review shows the dates found, archive coverage and up to five closest matches. Tap a match to open it in Paperless. The similarity percentage measures text overlap. It is not a probability. A match or an incomplete check pauses the app. Choose **Review before sending** and **Send anyway** only if you want to proceed.
- Checks support JPEG, PNG, WebP and PDFs up to 15 pages. The PDF reader uses embedded text where available and runs OCR on pages with little text. The app also tries to recover missing text from up to six archived documents per check, caching recovered text in server memory for up to ten minutes for unchanged files. The uploaded candidate is processed in memory. No external OCR service is used.
- OCR can miss or misread print. Documents outside the token's permissions, deleted documents and uploads still in the processing queue may be absent. This is a review aid in the web app. Direct API uploads remain unchanged.

## Troubleshooting

- **Camera option unavailable.** Check the certificate, browser camera permission and HTTPS address. Try **Take photo** or **Choose file**.
- **Can't connect to Paperless.** Verify the URL and permissions from the container’s network. If Paperless runs on the same host, its loopback address will not work from the scanner container.
- **Docker reports that all default address pools are in use.** Choose a free subnet that does not overlap any of your LAN, VPN or Docker networks. Set it under `networks.default.ipam.config` in a private `compose.override.yaml`, using [Docker's IPAM settings](https://docs.docker.com/reference/compose-file/networks/#ipam). Then start Compose again.
- **Large archive checks time out.** A check requests every visible document’s stored text and may need OCR for documents with missing text. Paperless permissions, network speed and archive size affect how long it takes. An interrupted check requires review.
- **Port in use.** Change `SCANNER_PORT` in `.env` and update the reverse proxy target to match.
