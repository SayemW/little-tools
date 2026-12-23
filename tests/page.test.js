// Opens index.html from disk, as a double-click does. Needs Node and Playwright:
//   node --test                    (Chromium)
//   BROWSER=firefox node --test    (or webkit, Safari's engine)
// Firefox's audio clock needs a sound device, or the two tests that wait for the timer's sound time out.
// On a machine without one: pulseaudio --start --exit-idle-time=-1; pactl load-module module-null-sink
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const playwright = require('playwright');

const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
let browser, context, page, errors;

before(async () => { browser = await playwright[process.env.BROWSER || 'chromium'].launch(); });
after(() => browser.close());
beforeEach(async () => {
  context = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: 'en-US' });
  page = await context.newPage();
  errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // Counts the notes that really reach their end on the audio clock.
  await page.addInitScript(() => {
    window.played = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (at) {
      this.addEventListener('ended', () => { if (this.context.currentTime >= at) window.played++; });
      return start.call(this, at);
    };
  });
  await page.goto(url);
});
afterEach(async () => {
  await context.close();
  assert.deepEqual(errors, []);
});

const text = (id) => page.locator(id).textContent();
const setTimer = async (m, s) => { await page.fill('#timer-min', m); await page.fill('#timer-sec', s); };

test('fits a phone with no sideways scrolling', async () => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('timer counts down, ends and plays its sound', async () => {
  await setTimer('0', '2');
  assert.equal(await text('#timer-left'), '0:02');
  await page.click('#timer-go');
  await page.waitForFunction(() => document.querySelector('#timer-note').textContent === "Time's up!");
  await page.waitForFunction(() => window.played >= 3);
  await page.click('#timer-go');
  assert.equal(await text('#timer-left'), '0:02');
});

test('timer pauses silently, resumes and resets', async () => {
  await setTimer('0', '2');
  // Browsers allow sound only after a real click. Start and Pause are then pressed inside the page:
  // on a busy machine, a click sent from here can land after the timer has ended, and press Stop.
  await page.click('h1');
  await page.evaluate(async () => {
    const go = document.querySelector('#timer-go');
    go.click();
    await new Promise((done) => setTimeout(done, 500));
    go.click();
  });
  assert.equal(await text('#timer-note'), 'Paused.');
  const paused = await text('#timer-left');
  await page.waitForTimeout(2500);
  assert.equal(await text('#timer-left'), paused);
  assert.equal(await page.evaluate(() => window.played), 0);
  await page.click('#timer-go');
  await page.waitForFunction(() => window.played >= 1);
  await page.click('#timer-reset');
  assert.equal(await text('#timer-go'), 'Start');
});

test('timer takes more than 59 seconds', async () => {
  await setTimer('0', '90');
  assert.equal(await text('#timer-left'), '1:30');
  await page.click('#timer-go');
  assert.equal(await text('#timer-go'), 'Pause');
});

test('timer asks for a time when set to zero', async () => {
  await setTimer('0', '0');
  await page.click('#timer-go');
  assert.equal(await text('#timer-note'), 'Set a time first.');
});

test('tip splits evenly, and takes a comma', async () => {
  await page.fill('#tip-bill', '80,00');
  assert.deepEqual([await text('#tip-tip'), await text('#tip-total'), await text('#tip-each')], ['12.00', '92.00', '46.00']);
  assert.equal(await text('#tip-note'), '');
});

test('tip says who covers the odd cents', async () => {
  await page.fill('#tip-bill', '100');
  await page.fill('#tip-percent', '0');
  await page.fill('#tip-people', '3');
  assert.equal(await text('#tip-each'), '33.33');
  assert.equal(await text('#tip-note'), '1 of you pays 0.01 more, to make the total.');
});

test('tip shows no numbers for input it cannot read', async () => {
  for (const [id, bad] of [['#tip-bill', '1,234.50'], ['#tip-bill', '1,234'], ['#tip-bill', '1.234'], ['#tip-percent', 'x'], ['#tip-people', '0'], ['#tip-people', '1.5']]) {
    await page.fill('#tip-bill', '10');
    await page.fill('#tip-percent', '15');
    await page.fill('#tip-people', '2');
    await page.fill(id, bad);
    assert.equal(await text('#tip-each'), '–', `${id} ${bad}`);
    assert.notEqual(await text('#tip-note'), '');
  }
});

test('notes are there after a reload, and in another tab', async () => {
  const other = await context.newPage();
  await other.goto(url);
  await page.fill('#notes-text', 'milk\neggs <b>');
  await other.waitForFunction(() => document.querySelector('#notes-text').value === 'milk\neggs <b>');
  await page.reload();
  assert.equal(await page.inputValue('#notes-text'), 'milk\neggs <b>');
});

const convert = async (kind, amount, from, to) => {
  await page.selectOption('#units-kind', kind);
  await page.selectOption('#units-from', { label: from });
  await page.selectOption('#units-to', { label: to });
  await page.fill('#units-amount', amount);
  return text('#units-result');
};

test('units converts each kind', async () => {
  for (const [kind, amount, from, to, result] of [
    ['Length', '5', 'kilometers', 'miles', '3.10686 mi'],
    ['Length', '1', 'feet', 'inches', '12 in'],
    ['Length', '1', 'miles', 'millimeters', '1,609,344 mm'],
    ['Length', '1', 'millimeters', 'miles', '0.000000621371 mi'],
    ['Weight', '1', 'pounds', 'grams', '453.592 g'],
    ['Weight', '1', 'stones', 'pounds', '14 lb'],
    ['Volume', '1', 'gallons', 'cups', '16 cup'],
    ['Volume', '1', 'tablespoons', 'teaspoons', '3 tsp'],
    ['Temperature', '100', 'Celsius', 'Fahrenheit', '212 °F'],
    ['Temperature', '-40', 'Fahrenheit', 'Celsius', '-40 °C'],
    ['Temperature', '31.999', 'Fahrenheit', 'Celsius', '0 °C'],
    ['Temperature', '-459.67', 'Fahrenheit', 'Kelvin', '0 K'],
  ]) assert.equal(await convert(kind, amount, from, to), result, `${amount} ${from}`);
});

test('units shows the amount as it read it, and swaps', async () => {
  assert.equal(await convert('Length', '1,5', 'meters', 'centimeters'), '150 cm');
  assert.equal(await text('#units-given'), '1.5 m =');
  await page.click('#units-swap');
  assert.equal(await text('#units-given'), '1.5 cm =');
  assert.equal(await text('#units-result'), '0.015 m');
});

test('units shows no number for an amount it cannot use', async () => {
  for (const [kind, bad] of [['Length', ''], ['Length', 'x'], ['Length', '1,234.5'], ['Length', '-1'],
    ['Length', '9999999999999'], ['Temperature', '-274']]) {
    await page.selectOption('#units-kind', kind);
    await page.fill('#units-amount', bad);
    assert.equal(await text('#units-result'), '–', `${kind} ${bad}`);
    assert.notEqual(await text('#units-note'), '');
  }
});
