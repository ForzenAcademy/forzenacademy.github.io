# Slay prototype deployment

Public game: https://www.forzenacademy.com/prototypes/slay/

Debug cards: https://www.forzenacademy.com/prototypes/slay/debug/

From the Magitower source folder:

```sh
npm run deploy
```

This builds a production release for `/prototypes/slay/`, verifies its assets and source fingerprint, copies it to the sibling `vectorsaur-live/prototypes/slay` folder, commits the release and deploy script, and pushes `origin main`. GitHub Pages then publishes the commit. The Pages checkout must be clean and on `main`; Git uses your existing GitHub credentials. Unrelated unpublished commits are not pushed.

To build and inspect before publishing:

```sh
npm run build:release
npm run deploy -- --skip-build --dry-run
npm run deploy -- --skip-build --message "Deploy Slay prototype"
```

The release is in `dist/release/` and includes local artwork, fonts, icons, a direct-load debug page, and a checksummed `release.json`. Local development remains `npm run dev` at `/`.

The Pages repository also receives this standalone entry point:

```sh
node scripts/deploy-slay.mjs
```

It locates the sibling `magitower` source folder. Override locations with `--source PATH` and `--repo PATH`, or `SLAY_SOURCE_DIR` and `SLAY_PAGES_REPO`. Use `--message TEXT` for a custom commit message. Deployments copy only the static build; they never publish `node_modules` or development files. Old hashed assets remain available for cached pages during updates.
