# Receipt to Paperless

**A free, self-hosted mobile receipt scanner for [Paperless-ngx](https://docs.paperless-ngx.com/)** with automatic cropping, perspective correction, OCR and duplicate detection. Runs locally with Docker.

Photographed a receipt twice? Check the new scan against your archive before you upload it, even if you took the second photo at a different angle.

[Download launchers (ZIP)](https://github.com/deac05/receipt-to-paperless/archive/refs/tags/v1.1.0.zip) · [Docker](#quick-start) · [Portainer](#portainer) · [Watch the demo](docs/images/scan.gif) · [Phone setup](docs/setup.md#connect-your-phone) · [Release notes](https://github.com/deac05/receipt-to-paperless/releases/tag/v1.1.0)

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

You need [Docker with Compose](https://docs.docker.com/compose/install/) and a running [Paperless-ngx](https://docs.paperless-ngx.com/setup/) instance. Prebuilt Linux images support Intel/AMD 64-bit and ARM64, including Apple Silicon and 64-bit Raspberry Pi.

**On your computer** — [Download the ZIP](https://github.com/deac05/receipt-to-paperless/archive/refs/tags/v1.1.0.zip), extract it and start Docker. Double-click **start.cmd** on Windows or **start.command** on macOS. On Linux or a NAS run `sh start.command` in the extracted folder. The launchers can download and verify the release image if a registry pull fails.

**Already using Compose?** From an empty folder, run these commands.

```sh
curl -fLO https://github.com/deac05/receipt-to-paperless/releases/download/v1.1.0/compose.yaml
docker compose up -d
docker compose logs scanner
```

Open [the scanner on the Docker host](http://127.0.0.1:3000) and [finish setup](#finish-setup). For a headless server use [Portainer](#portainer) or the [phone stack](docs/setup.md#connect-your-phone). If a registry pull says **denied**, [load the prebuilt release](docs/setup.md#install-from-a-release-archive).

## Portainer

1. In a **Docker Standalone** environment open **Stacks → Add stack → Web editor**. Name the stack `receipt-to-paperless`.
2. Paste **one** of the files below. No repository checkout, Dockerfile or Paperless token is needed here.
3. Select **Deploy the stack**. Open **Containers → scanner → Logs** to get the one-time code. If the image pull is denied, [import the image archive](docs/setup.md#install-from-a-release-archive) first, then deploy again.

| Choose your setup | Copy the complete YAML | Open on your network |
| --- | --- | --- |
| Live camera on your phone | [HTTPS stack](https://raw.githubusercontent.com/deac05/receipt-to-paperless/v1.1.0/compose.https.yaml) · set `SCANNER_HOST` to your server’s LAN IP or local hostname | `https://SERVER:8443` after [trusting your own certificate](docs/setup.md#connect-your-phone) |
| Quick test on a trusted LAN | [LAN stack](https://raw.githubusercontent.com/deac05/receipt-to-paperless/v1.1.0/portainer.yaml) · no variables required | `http://SERVER:3000` · unencrypted, file import and native camera only |

Replace `SERVER` with your Docker server’s address. Keep ports private. Use trusted HTTPS when entering credentials over the network. [More Portainer options and upgrades](docs/setup.md#portainer).

## Finish setup

1. Open the scanner. Enter the newest **one-time setup code** printed by the launcher or in the scanner logs. Keep it private.
2. Choose a scanner username and password. Leave **Require a scanner login** on unless you have separate access controls.
3. Enter your Paperless-ngx URL and API token from **My Profile**, then tap **Test and connect**. The account needs to read the documents and tags you use and have permission to add documents.

[Setup guide](docs/setup.md) · [Phone and HTTPS](docs/setup.md#connect-your-phone) · [Troubleshooting](docs/setup.md#troubleshooting)

## What the duplicate check can tell you

**Check for duplicates** sends the reviewed file to the scanner server for local text recognition. It reads the documents your Paperless token can see without filing your new receipt. **Send to Paperless** runs a check too, unless you just checked that same file. A warning pauses the upload so you can inspect the match or choose **Send anyway**.

The percentage is a measure of text overlap. Poor scans, missing permissions and documents still in the processing queue can all hide a match. The [guide](docs/setup.md#check-for-duplicates) explains the checks, size limits and how the app handles your data.

## Contributing

Run `node --test` with Node.js 22 to test the detector, crop geometry, matching and upload flow using a mock Paperless server. No npm packages or live credentials are required.

[Report a problem](https://github.com/deac05/receipt-to-paperless/issues/new) with your phone, browser and steps to reproduce it. Use fictional or redacted examples. Keep API tokens, real receipts, server addresses and login details private.

Sharing this project? The [preview image](docs/images/social-preview.png) and [short demo](docs/images/scan.gif) use a fictional receipt and simulated results.

[MIT licensed](LICENSE). Independent project, unaffiliated with Paperless-ngx.
