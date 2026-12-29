# Little tools

One web page with a few small, handy tools, each on its own card. It opens by double-clicking
`index.html`: no install, no server and no accounts.

The tools:

- a timer that plays a sound when it ends, and carries on after a reload
- a tip splitter: the bill, the tip and how many people
- a notes pad that remembers what you typed, and copies it or saves it as a file
- a unit converter: length, weight, temperature and volume
- the days between two dates, also in weeks and in weekdays
- pick one for me: one of the choices you type, at random, with the list kept for next time

It should look friendly and work on a phone.

## Adding a tool

1. Add a `<section class="card">` to `index.html`, with ids that start with the tool's name.
2. Put its code in `tools/NAME.js`, wrapped in `(() => { ... })();`, and add its `<script>` tag.
   Plain scripts, not modules: browsers block modules on a page opened from disk.
3. Add tests to `tests/page.test.js`. With Node and Playwright installed, `node --test` runs
   them. The page itself needs neither. GitHub runs them in Chromium, Firefox and WebKit on every
   pull request.
