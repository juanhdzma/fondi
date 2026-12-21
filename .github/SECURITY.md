# Security policy

Fondi is a self-hosted app for a trusted network. Reads are public by design and writes need `ADMIN_PASSWORD`; see [Security](../README.md#security) and [Exposure](../docs/DEPLOYMENT.md#exposure) before publishing it.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Please do not open a public issue with the details.

Include the version (`version=` in the startup log), what you did and what happened. The latest release of the image on GHCR is the only supported one.
