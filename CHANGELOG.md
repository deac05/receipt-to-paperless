# Release notes

## v1.1.0

Install Receipt to Paperless on Linux AMD64 or ARM64 with Docker Compose or Portainer. [Start here](README.md#quick-start).

- Use the prebuilt image `ghcr.io/deac05/receipt-to-paperless:1.1.0`. The two Docker image archives below also work with Portainer’s **Images → Import** or `docker load`. Choose **amd64** for Intel/AMD and **arm64** for 64-bit ARM. Check downloads with SHA256SUMS.
- Use `compose.yaml` for localhost, `portainer.yaml` on a private LAN or `compose.https.yaml` for HTTPS on a phone. The HTTPS option needs a server address and trust in your own local CA.
- The setup wizard uses a one-time code from the scanner logs. Set a login, then test and save your Paperless-ngx URL and API token. Login is on by default.
- The scanner now rejects proxy sign-in pages when testing a Paperless connection.

**Upgrading** — Keep the same Compose project name, data volume and private environment settings. Existing credentials and connections take precedence. Back up the data first. A new setup code appears only if no login is configured.

## v1.0.0

First packaged release of Receipt to Paperless for self-hosted Paperless-ngx libraries.

- Scan in a phone browser, use the native camera or import an image or PDF.
- Detect receipt edges, correct perspective and refine the crop with a magnifier, corner and edge handles, rotation and undo.
- Check for duplicates using local OCR and full-text comparisons across the visible Paperless archive. Review matching dates, totals and transaction references before sending.
- Choose existing tags and an optional title, then upload the reviewed file for processing.
- Set up the scanner with Docker Compose, a generated first-run password and a persistent Paperless connection.

### Installation notes

Download the source ZIP, extract it and run the launcher for your platform. See the [quick start](README.md#quick-start) for details. The scanner listens on the Docker host by default. Configure a private HTTPS proxy for the phone camera.

Existing installations should keep their current data volume and login settings. Rebuild the Docker image to include OCR support. Back up the saved connection before changing deployment methods.

### Limitations

The OCR model is English, and ambiguous numeric dates are interpreted day first. Checks can miss a duplicate. Only documents visible to the configured token are compared. A queued upload is still awaiting processing in Paperless.
