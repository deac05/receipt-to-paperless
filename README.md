# Receipt to Paperless

**A free, self-hosted mobile receipt scanner for [Paperless-ngx](https://docs.paperless-ngx.com/)** with automatic cropping, perspective correction, OCR and duplicate detection. Runs locally with Docker.

Photographed a receipt twice? Check the new scan against your archive before you upload it, even if you took the second photo at a different angle.

[Download v1.0.0 (ZIP)](https://github.com/deac05/receipt-to-paperless/archive/refs/tags/v1.0.0.zip) · [Quick start](#quick-start) · [Watch the demo](docs/images/scan.gif) · [Phone setup](docs/setup.md#connect-your-phone) · [Release notes](https://github.com/deac05/receipt-to-paperless/releases/tag/v1.0.0)

| Scan | Straighten | Check for duplicates |
| :---: | :---: | :---: |
| [![Phone screen with camera and file options](docs/images/home.jpg)](docs/images/home.jpg) | [![Live receipt edges with four corner handles and an Apply crop button](docs/images/crop.jpg)](docs/images/crop.jpg) | [![A likely duplicate with a matching date, reference and total](docs/images/duplicate.jpg)](docs/images/duplicate.jpg) |

*Screens captured from the app with a sample receipt and simulated Paperless results.*

## How it works

- **Scan or import.** The live camera outlines all four sides. You can also use your phone’s camera app, pick an existing photo or choose a PDF.
- **Fix the angle.** Automatic cropping checks the captured still again. Drag any corner or edge with the magnifier, rotate, undo, or keep the full photo. Tap the preview to inspect the small print.
- **Catch repeat uploads.** Even a second photo of the same receipt can match. Local OCR compares the text, printed dates, transaction references, line items and totals with your Paperless archive.
- **File it once.** Open a suggested match in Paperless or send the receipt with a title and existing tags. Paperless queues it for processing.

<details>
<summary><strong>Watch a nine-second scan, crop and duplicate check</strong></summary>

<p align="center">
  <img src="docs/images/scan.gif" width="312" alt="A phone detects an angled example receipt, straightens it and finds a likely duplicate in a simulated Paperless archive">
</p>

</details>

## Quick start

You need a running [Paperless-ngx](https://docs.paperless-ngx.com/setup/) instance and [Docker with Compose](https://docs.docker.com/compose/install/). The scanner connects to your existing archive.

1. [Download and extract v1.0.0](https://github.com/deac05/receipt-to-paperless/archive/refs/tags/v1.0.0.zip) into its own folder.
2. Start Docker and launch the scanner from the extracted folder.

   | Platform | Launcher |
   | --- | --- |
   | Windows | Double-click **start.cmd** with Docker Desktop running Linux containers. |
   | macOS | Double-click **start.command** or run `sh start.command` in Terminal. |
   | Linux or NAS | Run `sh start.command` in a terminal. |

3. Open [the scanner on the Docker host](http://127.0.0.1:3000). The launcher prints a generated login on first run and saves it in `.env`. Keep that file private.
4. Open **Paperless connection**. Enter your server URL and an API token from **My Profile** in Paperless. The token needs access to read the documents and tags you want to compare and permission to add documents.

**Using a phone?** The default port is only available on the Docker host. Follow [Connect your phone](docs/setup.md#connect-your-phone) to put a trusted HTTPS address on your private network. Live camera access requires HTTPS or localhost.

Prefer to manage the login yourself? Set `APP_PASSWORD` in a private `.env` file and run `docker compose up -d --build --wait`. See [installation, upgrades and troubleshooting](docs/setup.md).

## What the duplicate check can tell you

**Check for duplicates** sends the reviewed file to the scanner server for local text recognition. It reads the documents your Paperless token can see without filing your new receipt. **Send to Paperless** runs a check too, unless you just checked that same file. A warning pauses the upload so you can inspect the match or choose **Send anyway**.

The percentage is a measure of text overlap. Poor scans, missing permissions and documents still in the processing queue can all hide a match. The [guide](docs/setup.md#check-for-duplicates) explains the checks, size limits and how the app handles your data.

## Contributing

Run `node --test` with Node.js 22 to test the detector, crop geometry, matching and upload flow using a mock Paperless server. No npm packages or live credentials are required.

[Report a problem](https://github.com/deac05/receipt-to-paperless/issues/new) with your phone, browser and steps to reproduce it. Use fictional or redacted examples. Keep API tokens, real receipts, server addresses and login details private.

Sharing this project? The [preview image](docs/images/social-preview.png) and [short demo](docs/images/scan.gif) use a fictional receipt and simulated results.

[MIT licensed](LICENSE). Independent project, unaffiliated with Paperless-ngx.
