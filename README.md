# Receipt to Paperless

A small, self-hosted web app for photographing receipts on your phone and sending them to [Paperless-ngx](https://docs.paperless-ngx.com/). Paperless processes the document and performs OCR as configured there. Upload acceptance means the receipt has been queued, not that processing has finished.

## Requirements

- Node.js 20 or later (or Docker)
- A reachable Paperless-ngx server and an API token with permission to add documents
- A phone that can reach the app

## Run

Set an app password (and optionally a username). You can enter your Paperless URL and API token in the app after signing in, or provide them as environment variables. See `.env.example`. The app does not automatically load `.env` files.

```sh
export APP_PASSWORD='a-long-random-password'
export APP_USERNAME='receipt'
node server.js
```

Open `http://127.0.0.1:3000` on the host computer. Sign in with the configured `APP_USERNAME` and `APP_PASSWORD`. If `APP_USERNAME` is unset, any username is accepted. Sessions expire after 24 hours or when the server restarts.

For phone access, bind to your network interface with `HOST=0.0.0.0` and put the app behind a trusted HTTPS reverse proxy on your private network. Live camera access requires HTTPS or localhost. Plain HTTP leaves credentials and receipts unencrypted. Keep the app private. It uses a shared password and has no rate limiting or individual accounts.

Set `APP_AUTH_DISABLED=true` to disable sign-in only when another trusted access control protects the app. Anyone who can reach it can then change the connection and upload documents.

Open **Paperless connection** using the settings button. Enter the server URL and an API token from **My Profile** in Paperless. The app checks the connection and saves it to `./data/paperless.json` with restricted permissions. Set `APP_DATA_DIR` to choose a persistent, private directory. A saved connection is shared across this installation and takes precedence over `PAPERLESS_URL` and `PAPERLESS_TOKEN`. Your Paperless URL may include a path prefix.

For Docker, pass the same variables through your deployment's secret management, set `HOST=0.0.0.0`, and publish port 3000 to a trusted HTTPS proxy. Avoid committing credentials to a repository.

```sh
docker build -t receipt-to-paperless .
docker run --rm --env APP_PASSWORD --env APP_USERNAME --env APP_AUTH_DISABLED -e HOST=0.0.0.0 -p 127.0.0.1:3000:3000 -v receipt-paperless-data:/data receipt-to-paperless
```

## Scan on a phone

1. Tap **Scan receipt** and allow camera access. Leave a little background around all four sides, ideally on a plain, contrasting surface. Avoid glare and hard shadows. Tap the shutter when the outline settles. **Take photo** opens the phone's camera where supported. **Choose file** accepts existing photos and PDFs.
2. Check the outline. Automatic mode looks again at the captured photo and zooms in on the receipt when there is room. If it can't find a reliable outline, the full frame stays selected. Drag a corner or side to align the paper edges. A magnifier shows the point under your finger. Drag inside the outline to move it. **Auto** runs detection again, **Full photo** clears the crop, and **Undo** reverses the last adjustment. **Rotate** turns the picture and outline together.
3. Tap **Apply crop** to straighten the receipt, or **Use full photo** to keep the whole frame. Tap the preview to inspect the result and tap the enlarged image to see the original pixel scale. **Adjust crop** starts from the original photo, even after multiple edits.
4. Optionally enter a title and search for existing Paperless tags. Check the preview and tap **Send to Paperless**. The app accepts files up to 19 MiB within a 20 MiB request limit. PDFs pass through unchanged. Paperless handles OCR and classification.

Detection and perspective correction run in the browser. Only the file you approve is sent to the app server. A small working image is used for detection. The crop is rendered from the original using a perspective transform and high-quality JPEG encoding. To limit phone memory use, processed images are capped at about 15 megapixels and 8192 pixels per side. Unrotated, uncropped files keep their original bytes.

The live camera requests high-resolution video and prefers a high-resolution still when the browser provides one. A manually adjusted live outline needs matching framing, so a different still aspect ratio uses the video frame instead. Camera capabilities vary by browser and phone. If the preview is soft, try **Take photo** for your phone's native camera and crop afterwards.

## Development

`node --test` checks receipt detection, manual cropping, perspective correction, authentication and uploads to a local mock Paperless server. No third-party packages are required.

## Licence

Released under the [MIT licence](LICENSE). This project is not affiliated with Paperless-ngx.
