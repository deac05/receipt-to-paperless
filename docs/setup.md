# Installation and phone setup

[Docker](#docker-compose) · [Portainer](#portainer) · [Phone and HTTPS](#connect-your-phone) · [First run](#first-run) · [Upgrades](#upgrades-and-backups) · [Troubleshooting](#troubleshooting)

You need a running Paperless-ngx server and Docker with Linux containers on a 64-bit Intel/AMD or ARM machine. The scanner includes English OCR and PDF tools. It uses one persistent volume and leaves your existing Paperless installation alone.

| I want to… | Start here |
| --- | --- |
| Run it on this computer | [Docker Compose](#docker-compose) |
| Deploy from my browser | [Portainer](#portainer) |
| Use the live camera on my phone | [LAN HTTPS](#connect-your-phone) |
| Install without a registry login | [Release downloads](#install-from-a-release-archive) |

## Docker Compose

Start Docker. [Download the ZIP](https://github.com/deac05/receipt-to-paperless/archive/refs/tags/v1.1.0.zip), extract it and keep the folder. Open **start.cmd** on Windows or **start.command** on macOS. On Linux run `sh start.command` in that folder. The launcher prints the address and a setup code. It tries the registry, then a verified image archive and finally a local build if needed.

Alternatively, with [Docker Compose](https://docs.docker.com/compose/install/) installed, run this in an empty folder.

```sh
curl -fLO https://github.com/deac05/receipt-to-paperless/releases/download/v1.1.0/compose.yaml
docker compose up -d --wait
docker compose logs scanner
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) on that machine and [finish setup](#first-run). This file listens only on the Docker host. For a headless NAS, use the [HTTPS stack](#connect-your-phone) or forward the port through an existing SSH connection with `ssh -L 3000:127.0.0.1:3000 user@nas-host`.

## Portainer

1. Choose your **Docker Standalone** environment. Go to **Stacks → Add stack → Web editor**. Use the name `receipt-to-paperless`.
2. Paste one of these complete stack files. You can also [upload the YAML file](https://docs.portainer.io/user/docker/stacks/add) from the release.
   - **Live phone camera** — [Copy the HTTPS stack](https://raw.githubusercontent.com/deac05/receipt-to-paperless/v1.1.0/compose.https.yaml). Under **Environment variables**, add `SCANNER_HOST` with your server’s LAN IP or local DNS name, e.g. `192.168.1.25`. Leave off the scheme, path and port.
   - **Quick LAN test** — [Copy the HTTP stack](https://raw.githubusercontent.com/deac05/receipt-to-paperless/v1.1.0/portainer.yaml). No variables needed. Open `http://SERVER:3000` where SERVER is the Docker server’s LAN address. HTTP is unencrypted. Use trusted HTTPS before sending passwords, tokens or receipts over your network.
3. Choose **Deploy the stack**. If the image cannot be pulled, [import the release archive](#install-from-a-release-archive) and retry. Keep image re-pulling off when using an imported image.
4. For HTTPS, [trust the local certificate](#trust-the-local-certificate) and open `https://SERVER:8443`. In **Containers**, select the container ending in **scanner-1** and open **Logs**. Copy the newest one-time code and [finish setup](#first-run).

Both LAN files listen on all IPv4 interfaces by default. Set `SCANNER_BIND` to the Docker host’s LAN IP to choose a specific interface. Limit access to trusted devices and leave router port forwarding off. Neither stack requires a build directory, an external network or a token in the YAML.

## Connect your phone

Use the same private network as your server. The [live camera](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) needs a trusted secure connection. **Take photo** can use the phone’s native camera where supported. **Choose file** imports images or PDFs.

### Start the HTTPS stack

If you already deployed the HTTPS stack in Portainer, skip to [certificate trust](#trust-the-local-certificate). For Compose, in a new folder run the following commands. Replace the example IP with the server address your phone will use. A stable LAN IP or local DNS name works. For an existing installation, add or edit the `SCANNER_HOST` line in your existing private `.env` and keep the same project name.

```sh
curl -fLO https://github.com/deac05/receipt-to-paperless/releases/download/v1.1.0/compose.https.yaml
echo 'SCANNER_HOST=192.168.1.25' >> .env
docker compose -f compose.https.yaml up -d --wait
docker compose -f compose.https.yaml logs scanner
```

The HTTPS stack is a complete alternative to the HTTP file. Use it on its own. It adds Caddy and publishes only the HTTPS port. For subsequent Compose commands include `-f compose.https.yaml` as shown above.

### Trust the local certificate

[Caddy](https://caddyserver.com/docs/automatic-https#local-https) issues a certificate for your chosen address. Installing a root certificate extends trust across the device. Only trust a certificate from a server you control.

1. Export **only** the public root certificate from your own stack. With Compose, run the command below. In Portainer, open the **https** container’s **Console**, connect with `/bin/sh` and run `cat /data/caddy/pki/authorities/local/root.crt`. Save the complete text including the BEGIN and END CERTIFICATE lines in a plain text file called `receipt-root.crt`.
2. Transfer that file securely to your phone. Keep all private keys on the server. On [iPhone or iPad](https://support.apple.com/en-us/102390) install the profile and enable trust for that root in **Settings → General → About → Certificate Trust Settings**. On [Android](https://support.google.com/android/answer/2844832?hl=en), look for **Install a certificate → CA certificate** in security settings. Menus vary by device.
3. Open the exact address, e.g. `https://192.168.1.25:8443`. Resolve any certificate warning before continuing. Finish setup, allow camera access and optionally use **Add to Home Screen**.

```sh
docker compose -f compose.https.yaml cp https:/data/caddy/pki/authorities/local/root.crt ./receipt-root.crt
```

### Already have an HTTPS proxy?

Use the host-only Compose file. Point your trusted reverse proxy on the host to `127.0.0.1:3000`, serve the scanner at the root of its own hostname and forward the original HTTPS scheme. A containerised proxy can join the scanner’s Docker network and use `scanner:3000`. Allow uploads of 20 MiB and enough time for duplicate checks. You can skip the bundled Caddy stack and local CA.

## First run

| 1. Set access | 2. Connect Paperless | Ready to scan |
| --- | --- | --- |
| ![One-time code and new login](images/setup-login.png) | ![Paperless address and API token form](images/setup-paperless.png) | ![Setup complete with camera guidance](images/setup-ready.png) |

1. Use the **newest** one-time code from the launcher or scanner logs. An unused code changes on restart. Keep it private. Existing installations with a login can sign in as usual.
2. Choose a username and a unique password of at least 12 characters. The account is shared by everyone using this scanner. Keep login enabled unless you already control access separately. Without a login, everyone who can reach the app can change the connection, see match details and send files.
3. Sign in to Paperless-ngx and open **My Profile** to copy or create an API token. Give that account permission to view the documents and tags you need and to add documents.
4. Enter your Paperless base URL, including `https://` or `http://` and any path prefix. Omit `/dashboard` and `/api`. Use an address reachable from the scanner container and from the phone for document links. In Docker, `localhost` means the scanner itself. Paste the token and tap **Test and connect**. The test reads one page of documents without uploading a receipt.

Use **Paperless connection** in the app to change the saved server later. The scanner stores a password hash in `/data/access.json` and the connection including its API token in `/data/paperless.json`. Protect the volume and its backups. Sessions end after 24 hours or a restart.

## Install from a release archive

If the registry is unavailable or reports **denied**, choose the archive for the **Docker server**. The ZIP launchers handle this automatically. For manual installs, the image and YAML must be from the same [release](https://github.com/deac05/receipt-to-paperless/releases/tag/v1.1.0).

- [Intel or AMD 64-bit (amd64)](https://github.com/deac05/receipt-to-paperless/releases/download/v1.1.0/receipt-to-paperless-amd64.tar.gz)
- [ARM64, including Apple Silicon and 64-bit Raspberry Pi](https://github.com/deac05/receipt-to-paperless/releases/download/v1.1.0/receipt-to-paperless-arm64.tar.gz)
- [SHA256 checksums](https://github.com/deac05/receipt-to-paperless/releases/download/v1.1.0/SHA256SUMS)

**Portainer** — Open [Images → Import](https://docs.portainer.io/user/docker/images/import), select the downloaded `.tar.gz` without unpacking it, then click **Upload**. Return to [Stacks](#portainer) on that same Docker host. The image already has the tag the stack expects.

**Compose** — Save the archive, SHA256SUMS and the chosen YAML together. On Linux check the downloaded files, load the archive and start Compose. Change `amd64` to `arm64` for ARM. For the HTTPS file, follow the [HTTPS instructions](#start-the-https-stack) after loading the image.

```sh
sha256sum -c --ignore-missing SHA256SUMS
docker load -i receipt-to-paperless-amd64.tar.gz
docker compose up -d --wait
docker compose logs scanner
```

## Upgrades and backups

- Back up the `scanner-data` volume, private `.env` and, for HTTPS, `caddy-data` containing the certificate authority. Keep the same stack name or Compose project name and volume mappings. For non-Compose installations, mount your existing data volume at `/data`.
- **Compose** — Replace your YAML with the same file from the new release, preserving local settings. Run `docker compose up -d --wait` or use the new launcher in the same folder. Image versions are pinned. For archive installs, load the new matching image first.
- **Portainer** — Open the existing stack’s **Editor**, paste the new YAML, keep your variables and select **Update the stack**. The same stack name keeps the saved settings.
- **Stop** with `docker compose down`. Avoid removing volumes. If you see first-run setup unexpectedly, check the project name and volume before entering new details.

### Optional settings and recovery

Set variables in a private `.env` next to the Compose file or in the Portainer stack’s environment. See [the example](../.env.example). Redeploy the stack after making changes.

| Setting | Effect |
| --- | --- |
| `SCANNER_PORT` / `HTTPS_PORT` | Host port for the HTTP or HTTPS stack. Defaults to 3000 or 8443 respectively. |
| `APP_USERNAME` and `APP_PASSWORD` | An environment password overrides a saved login. Compose defaults the username to `receipt`. To recover access, set both, ensure `APP_AUTH_DISABLED=false` and redeploy. Keep the override in place to keep using it. |
| `APP_AUTH_DISABLED=true` | Overrides all scanner login checks. Use only behind separate access controls. |
| `PAPERLESS_URL` and `PAPERLESS_TOKEN` | Used together when no Paperless connection is saved. The in-app connection takes precedence. |

## Run without Compose

With a prebuilt image, a local-only installation can also use the Docker CLI.

```sh
docker run -d --name receipt-scanner --restart unless-stopped -p 127.0.0.1:3000:3000 -v receipt-paperless-data:/data ghcr.io/deac05/receipt-to-paperless:1.1.0
docker logs receipt-scanner
```

To build from the extracted source, run `docker compose -f compose.yaml -f compose.build.yaml up -d --build --wait`. For a Node.js 22 installation, install Tesseract with English language data and Poppler tools first. On Debian or Ubuntu the packages are `tesseract-ocr`, `tesseract-ocr-eng` and `poppler-utils`. Run `node server.js` from the project folder. Defaults are `127.0.0.1:3000` and `./data`. Use `HOST`, `PORT` and `APP_DATA_DIR` to override them. Standalone Node does not automatically load `.env`.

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

- **Image pull denied.** [Import the matching image archive](#install-from-a-release-archive) on your Docker server or run the ZIP launcher.
- **No setup code.** Look in the scanner container logs, using the latest entry after a restart. If login is configured or disabled, no new code is printed. Use the existing credentials or [recover access](#optional-settings-and-recovery).
- **Phone cannot reach the scanner.** The default Compose file is host-only. Use the HTTPS stack, check local DNS or the server IP and allow the chosen port only on your LAN.
- **Too many sign-in attempts.** Wait a minute and use the latest code or saved login.
- **Camera option unavailable.** Check the certificate, browser camera permission and HTTPS address. Try **Take photo** or **Choose file**.
- **Can't connect to Paperless.** Verify the URL and permissions from the container’s network. If Paperless runs on the same host, its loopback address will not work from the scanner container.
- **Docker reports that all default address pools are in use.** Choose a free subnet that does not overlap any of your LAN, VPN or Docker networks. Set it under `networks.default.ipam.config` in a private `compose.override.yaml`, using [Docker's IPAM settings](https://docs.docker.com/reference/compose-file/networks/#ipam). Then start Compose again.
- **Large archive checks time out.** A check requests every visible document’s stored text and may need OCR for documents with missing text. Paperless permissions, network speed and archive size affect how long it takes. An interrupted check requires review.
- **Port in use.** Change `SCANNER_PORT` or `HTTPS_PORT` in `.env` and update the reverse proxy target to match.
