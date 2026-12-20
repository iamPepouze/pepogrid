---
status: accepted
---

# The Server is PepoGrid's home; GitHub Pages serves a moved notice

PepoGrid lives at https://pepogrid.adrienmg.eu, served by the Server from the container image that `image.yml` publishes. This replaces [ADR 0006](0006-github-pages-project-site.md), which made GitHub Pages the home.

## Decisions

- **No deploy to Pages on a push or PR.** `check` doesn't upload a Pages artifact. The one workflow that deploys to Pages, [notice.yml](../../.github/workflows/notice.yml), runs only when started by hand (`workflow_dispatch`), and stays in the repo so the notice can be redeployed.
- **A static notice.** What Pages serves is [notice/index.html](../../notice/index.html): a page that says PepoGrid has moved, in English, French and German, with a link to the new address. It is separate from the Vite app and has no service worker. The deploy holds only that directory, so the old service worker's update check gets a 404 (a failed update keeps the installed worker; Service Worker spec, Update algorithm) and installed copies keep what they have.
- **Not a redirect.** A redirect from the old address would be refused by a service worker's update check (same step of the spec), so an install would never learn the new address.
- **The move screen and Paste transfer code are gone.** For a while Pages was frozen on a move build, with a move screen and *Copy transfer code*, and the Server's Settings had *Paste transfer code*. Once every player had moved (#135), the move screen, *Paste transfer code*, the transfer code module and the build setting that switched the Pages build on were removed from `main`.
- **The base path defaults to `/`.** `PEPOGRID_BASE` stays a build setting, but no build needs `/pepogrid/` any more: `npm run dev`, `npm run build` and the Dockerfile all serve at the root.

## Consequences

The old address and the Server are separate origins, each with its own `localStorage` and install. Nothing carries a history between them any more. An install that had opened the move build before the notice replaced it keeps running that build from its cache; one that hadn't keeps the old game, with no notice.

Redeploying the notice, or switching Pages off, is done by the owner, in the Actions tab and in the repo settings.
