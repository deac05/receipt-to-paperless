# Receipt to Paperless

A small, self-hosted web app for photographing receipts on your phone and sending them to [Paperless-ngx](https://docs.paperless-ngx.com/). Paperless processes the document and performs OCR as configured there. Upload acceptance means the receipt has been queued, not that processing has finished.

## Requirements

- Docker, or Node.js 20.3+ with Tesseract 5, English OCR data and Poppler utilities on the server
- A reachable Paperless-ngx server and an API token with permission to add documents and read the archive you want to check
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

Set `APP_AUTH_DISABLED=true` to disable sign-in only when another trusted access control protects the app. Anyone who can reach it can then change the connection, check for matches, see matching document summaries and upload files.

Open **Paperless connection** using the settings button. Enter the server URL and an API token from **My Profile** in Paperless. The app checks the connection and saves it to `./data/paperless.json` with restricted permissions. Set `APP_DATA_DIR` to choose a persistent, private directory. A saved connection is shared across this installation and takes precedence over `PAPERLESS_URL` and `PAPERLESS_TOKEN`. Your Paperless URL may include a path prefix.

The Dockerfile includes the OCR tools. Rebuild the image when upgrading. On Debian or Ubuntu without Docker, install `tesseract-ocr`, `tesseract-ocr-eng` and `poppler-utils` with your package manager. The checks need `tesseract`, `pdftotext`, `pdfinfo` and `pdftoppm` on the server PATH.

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

## Check for duplicates

Tap **Check for duplicates** on the review screen to compare your photo or PDF without adding anything to Paperless. **Send to Paperless** also runs the check automatically if the result is missing or more than a minute old. Changing the file, crop or connection clears the result.

- The app server reads the reviewed file with local OCR or PDF text extraction. It fetches every page of documents visible to the configured Paperless token and compares their full stored text. English dates and day-first numeric dates, matching transaction references, amounts and totals help distinguish similar receipts. The Paperless document date provides supporting evidence when a printed date is missing.
- The review shows the dates found, archive coverage and up to five closest matches. Tap a match to open it in Paperless. The similarity percentage measures text overlap. It is not a probability. A match or an incomplete check pauses the app. Choose **Review before sending** and **Send anyway** only if you want to proceed.
- Checks support JPEG, PNG, WebP and PDFs up to 15 pages. The PDF reader uses embedded text where available and runs OCR on pages with little text. The app also tries to recover missing text from up to six archived documents per check, caching recovered text in server memory for up to ten minutes for unchanged files. The uploaded candidate is processed in memory. No external OCR service is used.
- OCR can miss or misread print. Documents outside the token's permissions, deleted documents and uploads still in the processing queue may be absent. This is a review aid in the web app. Direct API uploads remain unchanged.

## Development

`node --test` checks receipt detection, manual cropping, perspective correction, duplicate matching, pagination, authentication and uploads to a local mock Paperless server. The automated tests require no external OCR tools or npm packages.

## Licence

Released under the [MIT licence](LICENSE). This project is not affiliated with Paperless-ngx.
