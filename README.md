# 4=10

A small puzzle for the browser: take any four digits, use each one once, and make ten.

**[Play it](https://4is10-solver.pages.dev)**

![The digits 1, 1, 5 and 8 on large cards, the allowed operations below them, and the answer 8 ÷ (1 − 1 ÷ 5) = 10 on the right](docs/images/screenshot.png)

Now try [3, 4, 7 and 8](https://4is10-solver.pages.dev/#digits=3478&ops=asmd&parens=on&mode=puzzle) yourself. The link opens with the answer hidden: enter your own solution, or ask for a hint if you are stuck.

## What it does

- Finds an exact solution. If ten is out of reach, it shows the closest result the chosen rules allow, if there is one.
- Lists every really different way to make ten.
- Checks your own solution and says whether the expression, the digits or the result are wrong.
- Lets you choose which operations are allowed.
- Shares a puzzle by its address: **Copy link** keeps digits, operations and the hidden answer.
- Works with touch, mouse and keyboard, and announces results to screen readers.

Everything is calculated in your browser. There is no tracking, no backend and no runtime dependency. Joining digits to a longer number, powers and factorials are not part of the puzzle.

## Run it yourself

The site needs no build and no installation:

```sh
git clone https://github.com/MGRAFF2006/4is10-solver.git
cd 4is10-solver
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8000>.

## Development

With Node.js 22.12 or newer:

```sh
npm ci
npm run check   # syntax and solver tests
npm run dev     # Cloudflare development server on http://127.0.0.1:8787
```

The tests compare the solver with an independent search for all 715 combinations of four digits. [docs/development.md](docs/development.md) explains the solver, the browser tests, hosting and the workflows. Every push to `main` goes live.

Ideas that are not planned yet: a daily puzzle with a result to share, difficulty levels, and a puzzle explorer. Known quirk: the browser's Back button can turn the hidden answer off after you used a link within the page.

## License

[MIT](LICENSE)
