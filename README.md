# 4=10

Four digits. One perfect ten. A small arithmetic puzzle solver with a responsive black and white interface.

**[Open the live site](https://4is10-solver.graff-mathis.workers.dev)** · [Source](https://github.com/MGRAFF2006/4is10-solver)

Choose four digits from 0 to 9, allow the operations you want, and make ten. Drag a digit up or down, use its buttons or keyboard arrows, or type directly. The address keeps the current puzzle, for example `#digits=1158&ops=asmd&parens=on` (operations: **a**dd, **s**ubtract, **m**ultiply, **d**ivide), so **Copy link** or the address bar shares it. Tick **Hide the answer until I ask** to solve it yourself: enter your own solution and check it, ask for a hint (the first operation to work out) or reveal the answer. The check says whether the expression, the digits or the result are wrong. `*`, `x` and `×` all multiply, `/`, `:` and `÷` divide, and the keys below the field do the same without a keyboard. **Shuffle** then looks for digits that can make ten. Shared links keep this setting (`&mode=puzzle`). Once the answer is shown, **Show all solutions** lists every distinct way to make ten. The fragment never reaches the server. All calculations happen in your browser; there are no runtime dependencies, external fonts, analytics, or backend calls.

## Run

The site needs no build or installation to serve locally:

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open <http://127.0.0.1:8000>. For the Cloudflare development server and project tooling, use Node.js 22 or later:

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:8787>. Wrangler rebuilds when the site files change.

## Check

```sh
npm run check          # Syntax checks and solver regression tests
npm run deploy:check   # Build public assets and validate deployment
npx playwright install chromium
npm run test:browser   # Desktop and mobile browser checks
```

On Arch Linux, use an existing Chromium installation instead of downloading a browser:

```sh
CHROMIUM_PATH=/usr/bin/chromium npm run test:browser
```

The solver tests compare the result against an independent subset search for all 715 unordered four-digit combinations. Browser tests cover typing, operation toggles, mouse and touch dragging, keyboard controls, screen-reader announcements, shared links, puzzle mode, the solutions list, invalid input, layout overflow, security headers, and private file exclusion.

## Solver

The solver prefers a simple expression without parentheses. If necessary, it searches every distinct digit permutation and all five binary parenthesis groupings, using only the enabled operations, and shows the answer with the fewest parentheses, printing only brackets that change the result and avoiding negative intermediate values when an equally simple answer exists. Each digit is used exactly once. Integer fractions make the arithmetic exact; division by zero is skipped. If no expression equals ten, the closest finite result is displayed. The full solutions list counts answers that only reorder or regroup the terms of a sum or the factors of a product as one, and treats subtracting a part worth 0 or dividing by a part worth 1 like adding or multiplying by it. Concatenation, powers, factorials, and unary operations are outside the puzzle rules.

- `index.html`, `src/css/index.css`: interface and responsive styling.
- `src/js/index.js`: accessible inputs, dragging, and result display.
- `src/js/opening.js`: remembers the latest shared puzzle in the address while the page loads, before in-page links can replace it.
- `src/js/solver.mjs`: pure solver shared by the browser and Node tests.
- `src/js/answer.mjs`: checks a visitor’s own solution and says what is wrong.
- `scripts/build.mjs`: copies only public assets to `dist/`.
- `wrangler.jsonc`, `_headers`: Cloudflare hosting and security headers.

## Deploy

The site is hosted on Cloudflare Workers Static Assets. No server-side application is needed.

```sh
npx wrangler login
npm run check
npm run deploy
```

Wrangler builds `dist/` before publishing. Only the HTML, CSS, JavaScript, favicon, and header rules are shipped; Git files, tests, dependencies, and local secrets are excluded. The live URL is <https://4is10-solver.graff-mathis.workers.dev>.

To check an existing deployment:

```sh
SITE_URL=https://4is10-solver.graff-mathis.workers.dev npm run test:browser
```

Cloudflare Pages is also connected to this repository. Every push to `main` publishes to <https://4is10-solver.pages.dev>, and every other branch gets a preview, linked from its pull request. The Workers address above changes only with `npm run deploy` or the manual workflow below, so it can be older.

## GitHub workflows

- **Check the puzzle**: runs on pushes to `main` and pull requests; checks syntax, solver correctness, the deployment build, and desktop/mobile browser behavior. Failed browser checks upload a report and traces.
- **Deploy to Cloudflare**: manually run from the Actions tab on `main`. It runs the checks first, then publishes to the `production` environment. Add repository or environment secrets named `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Use Cloudflare’s **Edit Cloudflare Workers** API token template scoped to the hosting account. Store its value in GitHub Secrets, never in a file or commit. Browser OAuth login is for local deployments and is not a CI credential.
- **Dependabot**: monthly updates for the pinned development tools and GitHub Actions. Actions are pinned to commit hashes.

Cloudflare hosting uses the default Workers subdomain; no custom-domain DNS changes are required. GitHub workflows become available after these files are committed and pushed.

## Roadmap

- **Done:** shared links, puzzle mode with hints, every distinct solution, entering and checking your own solution.
- **Ideas, not planned yet:** a daily puzzle with a shareable result; difficulty levels and a puzzle explorer.
- **Known:** the browser’s Back button can turn puzzle mode off after an in-page link was used.

## License

[MIT](LICENSE).
