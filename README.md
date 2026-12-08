# secp256k1 algorithm

An interactive visualizer for elliptic-curve scalar multiplication. Enter an example scalar and follow how each bit changes the running point until it becomes the public key.

Inspired by [sha256algorithm](https://sha256algorithm.com/).

## GitHub Pages

In **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/docs`, and save. The `docs/` directory contains the generated site.

After changing the app, run `npm ci` and `npm run build:pages` with Node.js 24 or newer. Commit the regenerated `docs/` files with the source changes and push to `main` to publish them.
