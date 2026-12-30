// Opens index.html from disk, as a double-click does. Needs Node and Playwright:
//   node --test                    (Chromium)
//   BROWSER=firefox node --test    (or webkit, Safari's engine)
// Firefox's audio clock needs a sound device, or the two tests that wait for the timer's sound time out.
// On a machine without one: pulseaudio --start --exit-idle-time=-1; pactl load-module module-null-sink
const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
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

test('timer counts down in the tab title, and says there that it is up until Stop', async () => {
  await setTimer('0', '1');
  assert.equal(await page.title(), 'Little tools');
  // Pressed and read inside the page, after a real click: see the next test.
  await page.click('h1');
  assert.equal(await page.evaluate(() => {
    document.querySelector('#timer-go').click();
    return document.title;
  }), '0:01 · Little tools');
  await page.waitForFunction(() => document.title === "Time's up! · Little tools");
  await page.click('#timer-go');
  assert.equal(await page.title(), 'Little tools');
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

test('Pause after the deadline finishes the timer before the next tick', async () => {
  const now = new Date('2027-01-05T12:00:00Z');
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now.getTime() + 1000);
  await setTimer('0', '2');
  await page.click('h1');
  await page.evaluate(() => document.querySelector('#timer-go').click());
  await page.clock.setSystemTime(now.getTime() + 3001);
  assert.equal(await text('#timer-go'), 'Pause');

  await page.evaluate(() => document.querySelector('#timer-go').click());
  assert.deepEqual(
    [await text('#timer-left'), await text('#timer-go'), await text('#timer-note'), await page.title()],
    ['0:00', 'Stop', "Time's up!", "Time's up! · Little tools"],
  );
});

test('timer takes more than 59 seconds', async () => {
  await setTimer('0', '90');
  assert.equal(await text('#timer-left'), '1:30');
  await page.click('#timer-go');
  assert.equal(await text('#timer-go'), 'Pause');
});

test('timer shows a dash for a preview it cannot start', async () => {
  const canStart = () => page.evaluate(() => document.querySelector('#timer-go').form.checkValidity());
  for (const [m, s] of [['1000', '0'], ['0', '1000'], ['1.5', '0'], ['0', '1.5'], ['-1', '0'], ['0', '-1']]) {
    await setTimer(m, s);
    assert.equal(await text('#timer-left'), '–', `${m} minutes ${s} seconds`);
    assert.equal(await canStart(), false, `${m} minutes ${s} seconds`);
  }
  await setTimer('', '');
  assert.equal(await text('#timer-left'), '0:00');
  assert.equal(await canStart(), true);
  await setTimer('2', '3');
  assert.equal(await text('#timer-left'), '2:03');
  assert.equal(await canStart(), true);
});

test('timer asks for a time when set to zero', async () => {
  await setTimer('0', '0');
  await page.click('#timer-go');
  assert.equal(await text('#timer-note'), 'Set a time first.');
});

// A stand-in for the browser's screen lock, which headless Chromium refuses. `locks` has those held.
// With `late`, each request waits in `answers` until the test calls it.
const fakeLock = (late = false) => page.evaluate((late) => {
  window.locks = new Set();
  window.answers = [];
  const request = () => new Promise((resolve) => {
    const answer = () => {
      const lock = { release: async () => { locks.delete(lock); window.playedAtRelease = window.played; } };
      locks.add(lock);
      resolve(lock);
    };
    if (late) answers.push(answer); else answer();
  });
  Object.defineProperty(navigator, 'wakeLock', { value: { request } });
}, late);
const held = (n) => page.waitForFunction((count) => locks.size === count, n);

test('timer keeps the screen on only while it runs', async () => {
  await fakeLock();
  await setTimer('5', '0');
  await held(0);
  await page.click('#timer-go');
  await held(1);
  assert.equal(await text('#timer-note'), 'Keeping the screen on.');
  await page.click('#timer-go'); // Pause
  await held(0);
  await page.click('#timer-go'); // Resume
  await held(1);
  // The browser drops the lock while the page is hidden. This is the page coming back.
  await page.evaluate(() => { locks.clear(); document.dispatchEvent(new Event('visibilitychange')); });
  await held(1);
  await page.click('#timer-reset');
  await held(0);
  await setTimer('0', '1');
  await page.click('#timer-go');
  await held(1);
  await page.waitForFunction(() => document.querySelector('#timer-note').textContent === "Time's up!");
  await held(0);
  assert.equal(await page.evaluate(() => window.playedAtRelease), 12, 'held until the whole sound has played');
  assert.equal(await text('#timer-note'), "Time's up!");
});

test('timer lets the screen sleep at once when its sound is stopped', async () => {
  await fakeLock();
  await setTimer('0', '1');
  await page.click('#timer-go');
  // Stop is pressed inside the page, as soon as the timer ends: a click from here could come after the sound.
  const [ringing, stopped] = await page.evaluate(() => new Promise((done) => {
    const go = document.querySelector('#timer-go');
    new MutationObserver((_, watch) => {
      if (go.textContent !== 'Stop') return;
      watch.disconnect();
      const before = locks.size;
      go.click();
      setTimeout(() => done([before, locks.size]), 50);
    }).observe(go, { childList: true });
  }));
  assert.deepEqual([ringing, stopped], [1, 0]);
});

test('timer lets go of a screen lock that comes too late', async () => {
  await fakeLock(true);
  await page.click('#timer-go');
  await page.click('#timer-go'); // Pause
  await page.click('#timer-go'); // Resume: a second request, with the first still unanswered
  await page.evaluate(() => answers.forEach((answer) => answer()));
  await held(1);
  await page.click('#timer-reset');
  await held(0);
  await page.click('#timer-go');
  await page.click('#timer-reset');
  await page.evaluate(() => answers.at(-1)());
  await held(0);
  assert.equal(await text('#timer-note'), '');
});

test('timer runs when the browser refuses to keep the screen on', async () => {
  await page.evaluate(() => {
    const request = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
    Object.defineProperty(navigator, 'wakeLock', { value: { request } });
  });
  await setTimer('0', '1');
  await page.click('#timer-go');
  await page.waitForFunction(() => document.querySelector('#timer-note').textContent === "Time's up!");
});

// A stand-in for a browser that blocks sound until the page is tapped, from the next load on.
// Its clock stands still until then. `booked` has how many seconds ahead each note was booked.
const blockSound = () => page.addInitScript(() => {
  window.booked = [];
  let tapped = false;
  const waiting = [];
  document.addEventListener('pointerdown', () => { tapped = true; }, true);
  window.AudioContext = class {
    state = 'suspended';
    currentTime = 0;
    resume() {
      return new Promise((resolve) => {
        waiting.push(resolve);
        if (!tapped) return;
        this.state = 'running';
        waiting.splice(0).forEach((done) => done());
      });
    }
    createGain() {
      const nothing = () => {};
      return { gain: { setValueAtTime: nothing, linearRampToValueAtTime: nothing, exponentialRampToValueAtTime: nothing }, connect: (to) => to };
    }
    createOscillator() {
      return { frequency: {}, connect: (to) => to, disconnect() {}, stop() {}, start: (at) => booked.push(at - this.currentTime) };
    }
  };
});
const timerSays = (words) => page.waitForFunction((w) => document.querySelector('#timer-note').textContent === w, words);
const TAP = 'Tap the page so the timer can ring.';

test('timer carries on after a reload, and rings', async () => {
  await setTimer('0', '4');
  await page.click('#timer-go');
  await page.reload();
  assert.equal(await text('#timer-go'), 'Pause');
  await page.click('h1'); // in case this browser waits for a tap
  await timerSays("Time's up!");
  await page.waitForFunction(() => window.played >= 3);
  await page.click('#timer-go');
  assert.equal(await text('#timer-left'), '0:04');
  await page.reload();
  assert.equal(await text('#timer-note'), '');
  assert.equal(await text('#timer-left'), '5:00');
});

test('timer stays paused after a reload, and Reset goes back to the time typed', async () => {
  await setTimer('12', '0');
  await page.click('#timer-go');
  await page.click('#timer-go'); // Pause
  const paused = await text('#timer-left');
  await page.reload();
  assert.deepEqual([await text('#timer-left'), await text('#timer-go'), await text('#timer-note')], [paused, 'Resume', 'Paused.']);
  assert.ok(await page.isDisabled('#timer-min'));
  await page.click('#timer-reset');
  assert.equal(await text('#timer-left'), '12:00');
  assert.ok(await page.isEnabled('#timer-min'));
  await page.reload();
  assert.equal(await text('#timer-go'), 'Start');
});

test('timer asks for a tap after a reload when sound is blocked, then books it for the time left', async () => {
  await blockSound();
  // A screen lock that's refused until the tap too. It's there before the page loads: Firefox gives the real one at once.
  await page.addInitScript(() => {
    let tapped = false;
    document.addEventListener('pointerdown', () => { tapped = true; }, true);
    window.locks = new Set();
    const request = async () => {
      if (!tapped) throw new DOMException('no', 'NotAllowedError');
      const lock = { release: async () => { locks.delete(lock); } };
      locks.add(lock);
      return lock;
    };
    Object.defineProperty(navigator, 'wakeLock', { value: { request } });
  });
  await page.click('#timer-go');
  await page.reload();
  assert.equal(await text('#timer-note'), TAP);
  assert.deepEqual(await page.evaluate(() => booked), []);
  await page.waitForTimeout(1200);
  await page.click('h1');
  await timerSays('Keeping the screen on.');
  await held(1);
  const booked = await page.evaluate(() => window.booked);
  assert.equal(booked.length, 12);
  assert.ok(booked[0] > 200 && booked[0] < 298.9, `booked ${booked[0]} s ahead`);
});

test('timer that ends before any tap says so, and a later tap sets off no sound', async () => {
  await blockSound();
  await setTimer('0', '3');
  await page.click('#timer-go');
  await page.reload();
  assert.equal(await text('#timer-note'), TAP);
  await timerSays("Time's up!");
  await page.click('h1');
  await page.waitForTimeout(300);
  assert.deepEqual(await page.evaluate(() => booked), []);
  assert.equal(await text('#timer-note'), "Time's up!");
});

const saveTimer = (value) => page.evaluate((v) => sessionStorage.setItem('little-tools.timer', v), value);

test('timer says once when it ended while the page was gone', async () => {
  const now = new Date(2027, 0, 5, 14, 30).getTime();
  await page.clock.setFixedTime(now);
  for (const [ago, words] of [[25 * 60e3, /ended at 2:05\sPM/], [2 * 864e5, /ended on January 3.* 2:30\sPM/]]) {
    await saveTimer(JSON.stringify({ state: 'running', endsAt: now - ago, remaining: 0, min: '12', sec: '0' }));
    await page.reload();
    assert.match(await text('#timer-note'), words);
    assert.deepEqual([await text('#timer-left'), await text('#timer-go')], ['12:00', 'Start']);
    await page.reload();
    assert.equal(await text('#timer-note'), '');
  }
});

test('timer ignores a saved value it cannot read, and runs when nothing can be saved', async () => {
  for (const bad of ['{', 'null', '7', '{"state":"running"}', '{"state":"paused","remaining":-1}', '{"state":"running","endsAt":1e300}']) {
    await saveTimer(bad);
    await page.reload();
    assert.deepEqual([await text('#timer-left'), await text('#timer-go'), await text('#timer-note')], ['5:00', 'Start', ''], bad);
  }
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('no', 'SecurityError'); } });
  });
  await page.reload();
  await page.click('#timer-go');
  assert.equal(await text('#timer-go'), 'Pause');
});

test('tip splits evenly, and takes a comma', async () => {
  await page.fill('#tip-bill', '80,00');
  assert.deepEqual([await text('#tip-tip'), await text('#tip-total'), await text('#tip-each')], ['12.00', '92.00', '46.00']);
  assert.equal(await text('#tip-note'), '');
});

test('tip rounds an exact half cent up', async () => {
  await page.fill('#tip-bill', '3.75');
  await page.fill('#tip-percent', '9.199');
  assert.equal(await text('#tip-tip'), '0.34');

  await page.fill('#tip-percent', '9,2');
  assert.deepEqual([await text('#tip-tip'), await text('#tip-total'), await text('#tip-each')], ['0.35', '4.10', '2.05']);
});

test('tip says who covers the odd cents', async () => {
  await page.fill('#tip-bill', '100');
  await page.fill('#tip-percent', '0');
  await page.fill('#tip-people', '3');
  assert.equal(await text('#tip-each'), '33.33');
  assert.equal(await text('#tip-note'), '1 of you pays 0.01 more, to make the total.');
});

test('tip explains the limits and accepts both maximums', async () => {
  await page.fill('#tip-bill', '100');
  await page.fill('#tip-people', '1001');
  assert.match(await text('#tip-note'), /1 to 1000/);
  assert.equal(await text('#tip-each'), '–');

  await page.fill('#tip-people', '1000');
  await page.fill('#tip-percent', '1000.01');
  assert.match(await text('#tip-note'), /0 to 1000/);
  assert.equal(await text('#tip-each'), '–');

  await page.fill('#tip-percent', '1000');
  assert.equal(await text('#tip-note'), '');
  assert.equal(await text('#tip-each'), '1.10');
});

test('tip shows no numbers for input it cannot read', async () => {
  for (const [id, bad] of [['#tip-bill', '1,234.50'], ['#tip-bill', '1,234'], ['#tip-bill', '1.234'], ['#tip-percent', 'x'], ['#tip-people', '0'], ['#tip-people', '1.5'], ['#tip-people', '1,000'], ['#tip-people', '1.000'], ['#tip-people', '2.0'], ['#tip-people', '2.']]) {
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

test('another tab cannot replace unsaved notes or choices until saving works again', async () => {
  const update = () => page.evaluate(() => {
    for (const key of ['little-tools.notes', 'little-tools.pick']) {
      dispatchEvent(new StorageEvent('storage', { key, newValue: 'other tab' }));
    }
  });
  await page.evaluate(() => {
    window.originalSave = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  });
  const fields = ['#notes-text', '#pick-list'];
  for (const field of fields) await page.fill(field, 'only here');
  await update();
  for (const field of fields) assert.equal(await page.inputValue(field), 'only here');

  await page.evaluate(() => { Storage.prototype.setItem = window.originalSave; });
  for (const field of fields) await page.fill(field, 'saved');
  await update();
  for (const field of fields) assert.equal(await page.inputValue(field), 'other tab');
});

test('notes and choices changed in another tab are there after Back, not the old ones', async () => {
  await page.fill('#notes-text', 'old');
  await page.fill('#pick-list', 'old\nlist');
  await page.goto(new URL('style.css', url).href);
  const other = await context.newPage();
  await other.goto(url);
  await other.evaluate(() => {
    for (const [field, value] of [['#notes-text', 'new'], ['#pick-list', 'new\nlist']]) {
      document.querySelector(field).value = value;
      document.querySelector(field).dispatchEvent(new Event('input'));
    }
  });
  await page.goBack();
  assert.equal(await page.inputValue('#notes-text'), 'new');
  assert.equal(await page.inputValue('#pick-list'), 'new\nlist');
});

test('notes and choices are read again when the browser brings the page back as it was left', async () => {
  // A stand-in for that: nothing tells the page about the change, and then the browser's own event comes.
  const comeBack = () => page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await page.fill('#notes-text', 'old');
  await page.fill('#pick-list', 'old\nlist');
  await page.evaluate(() => {
    localStorage.setItem('little-tools.notes', 'new');
    localStorage.setItem('little-tools.pick', 'new\nlist');
  });
  await comeBack();
  assert.equal(await page.inputValue('#notes-text'), 'new');
  assert.equal(await page.inputValue('#pick-list'), 'new\nlist');
  // Text that couldn't be saved is nowhere else, so it stays.
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.fill('#notes-text', 'only here');
  await page.fill('#pick-list', 'only\nhere');
  await comeBack();
  assert.equal(await page.inputValue('#notes-text'), 'only here');
  assert.equal(await page.inputValue('#pick-list'), 'only\nhere');
});

// A stand-in for the clipboard, which each browser guards its own way. `copied` has what was put there.
const fakeClipboard = (kind) => page.evaluate((kind) => {
  window.copied = [];
  const writeText = async (words) => {
    if (kind === 'refuses') throw new DOMException('no', 'NotAllowedError');
    copied.push(words);
  };
  Object.defineProperty(navigator, 'clipboard', { value: kind === 'missing' ? undefined : { writeText } });
}, kind);
const noteSays = (pattern) => page.waitForFunction(
  (source) => new RegExp(source).test(document.querySelector('#notes-note').textContent), pattern.source);

test('notes are copied whole', async () => {
  await fakeClipboard('works');
  await page.fill('#notes-text', '  milk\ncafé 🥐\n');
  await page.click('#notes-copy');
  await noteSays(/^Copied\.$/);
  assert.deepEqual(await page.evaluate(() => copied), ['  milk\ncafé 🥐\n']);
});

test('notes are selected to copy by hand when the browser has no clipboard, or refuses it', async () => {
  for (const kind of ['refuses', 'missing']) {
    await page.reload();
    await fakeClipboard(kind);
    await page.fill('#notes-text', 'milk\neggs');
    await page.click('#notes-copy');
    await noteSays(/didn't allow copying/);
    assert.equal(await page.evaluate(() => {
      const box = document.activeElement;
      return box.value.slice(box.selectionStart, box.selectionEnd);
    }), 'milk\neggs', kind);
  }
});

test('notes are saved as a file with the local date, exactly as typed', async () => {
  // 11:30 UTC on 4 January is already the 5th in Auckland.
  const far = await browser.newContext({ timezoneId: 'Pacific/Auckland', locale: 'en-US' });
  try {
    const there = await far.newPage();
    await there.clock.setFixedTime(new Date('2027-01-04T11:30:00Z'));
    await there.goto(url);
    await there.fill('#notes-text', '  milk\ncafé 🥐\n');
    const [download] = await Promise.all([there.waitForEvent('download'), there.click('#notes-save')]);
    assert.equal(download.suggestedFilename(), 'notes-2027-01-05.txt');
    assert.equal(await readFile(await download.path(), 'utf8'), '  milk\ncafé 🥐\n');
    assert.equal(await there.locator('#notes-note').textContent(), 'Saving as notes-2027-01-05.txt.');
  } finally {
    await far.close();
  }
});

test('notes ask for some text when there is nothing to copy or save', async () => {
  await fakeClipboard('works');
  let downloads = 0;
  page.on('download', () => downloads++);
  for (const empty of ['', ' \n\n ']) for (const button of ['#notes-copy', '#notes-save']) {
    await page.fill('#notes-text', 'milk');
    await page.fill('#notes-text', empty);
    await page.click(button);
    assert.equal(await text('#notes-note'), 'Type a note first.', button);
  }
  await page.waitForTimeout(300);
  assert.equal(downloads, 0);
  assert.deepEqual(await page.evaluate(() => copied), []);
});

test('notes warn again after a copy when the browser is not saving them', async () => {
  await fakeClipboard('works');
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await page.fill('#notes-text', 'milk');
  await noteSays(/isn't saving/);
  await page.click('#notes-copy');
  await noteSays(/^Copied\.$/);
  await page.fill('#notes-text', 'milk, eggs');
  await noteSays(/isn't saving/);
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

test('units keeps six significant digits for tiny nonzero lengths', async () => {
  assert.equal(await convert('Length', '0.000000000000001', 'millimeters', 'miles'), '6.21371E-22 mi');
  assert.equal(await text('#units-given'), '0.000000000000001 mm =');
  assert.equal(await convert('Length', '0.0000000000000001234567', 'meters', 'centimeters'), '0.0000000000000123457 cm');
  assert.equal(await text('#units-given'), '1.23457E-16 m =');
  assert.equal(await convert('Length', '0', 'millimeters', 'miles'), '0 mi');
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

const daysBetween = async (from, to) => {
  await page.fill('#days-from', from);
  await page.fill('#days-to', to);
  return [await text('#days-result'), await text('#days-weeks'), await text('#days-weekdays')];
};

test('days counts days, weeks and weekdays', async () => {
  for (const [from, to, ...counts] of [
    ['2026-12-24', '2026-12-24', '0 days', '0 days', '0 days'],
    ['2026-12-24', '2026-12-25', '1 day', '1 day', '1 day'],
    ['2026-12-25', '2026-12-28', '3 days', '3 days', '1 day'], // Friday to Monday
    ['2026-12-26', '2026-12-28', '2 days', '2 days', '0 days'], // a weekend
    ['2028-02-01', '2028-03-01', '29 days', '4 weeks and 1 day', '21 days'], // a leap year
    ['1969-12-29', '1970-01-12', '14 days', '2 weeks', '10 days'],
    ['2000-01-01', '2026-01-01', '9,497 days', '1,356 weeks and 5 days', '6,783 days'],
  ]) assert.deepEqual(await daysBetween(from, to), counts, `${from} to ${to}`);
});

test('days counts back when To is before From', async () => {
  assert.equal((await daysBetween('2026-12-28', '2026-12-25'))[0], '3 days');
  assert.match(await text('#days-note'), /before From/);
});

test('days shows no numbers until both dates are there', async () => {
  assert.equal(await text('#days-result'), '–');
  for (const to of ['', '0002-12-25']) {
    await daysBetween('2026-12-24', '2026-12-25');
    assert.deepEqual(await daysBetween('2026-12-24', to), ['–', '–', '–'], to);
    assert.match(await text('#days-note'), /Pick both dates/);
  }
});

test('days starts from today where you are, and a clock change adds no day', async () => {
  // 11:30 UTC on 24 December is already the 25th in Auckland, where clocks change on 4 April 2027.
  const far = await browser.newContext({ timezoneId: 'Pacific/Auckland', locale: 'en-US' });
  try {
    const there = await far.newPage();
    await there.clock.setFixedTime(new Date('2026-12-24T11:30:00Z'));
    await there.goto(url);
    assert.equal(await there.inputValue('#days-from'), '2026-12-25');
    await there.fill('#days-from', '2027-04-03');
    await there.fill('#days-to', '2027-04-05');
    assert.equal(await there.locator('#days-result').textContent(), '2 days');
  } finally {
    await far.close();
  }
});

test('days moves From on to the new day in a tab left open, unless it was changed', async () => {
  // A stand-in for leaving the tab and coming back to it.
  const comeBackAt = async (time) => {
    await page.clock.setFixedTime(new Date(time));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    return [await page.inputValue('#days-from'), await text('#days-result')];
  };
  await page.clock.setFixedTime(new Date('2026-12-24T12:00:00'));
  await page.reload();
  await page.fill('#days-to', '2026-12-31');
  assert.deepEqual(await comeBackAt('2026-12-24T18:00:00'), ['2026-12-24', '7 days']);
  assert.deepEqual(await comeBackAt('2026-12-25T08:00:00'), ['2026-12-25', '6 days']);
  await page.fill('#days-from', '2026-12-01');
  assert.deepEqual(await comeBackAt('2026-12-26T08:00:00'), ['2026-12-01', '30 days']);
});

test('days moves From on past midnight in a window that stays in view, unless it was changed', async () => {
  await page.clock.install({ time: new Date('2026-12-24T23:58:30') });
  await page.reload();
  await page.fill('#days-to', '2026-12-31');
  await page.clock.runFor(60000);
  assert.deepEqual([await page.inputValue('#days-from'), await text('#days-result')], ['2026-12-24', '7 days']);
  await page.clock.runFor(120000);
  assert.deepEqual([await page.inputValue('#days-from'), await text('#days-result')], ['2026-12-25', '6 days']);
  await page.fill('#days-from', '2026-12-01');
  await page.clock.runFor(24 * 60 * 60000);
  assert.deepEqual([await page.inputValue('#days-from'), await text('#days-result')], ['2026-12-01', '30 days']);
});

test('days moves From on at once when the browser brings the page back after midnight', async () => {
  // A stand-in for a page restored from the browser's back cache, with no timer having run.
  const comeBack = () => page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await page.clock.setFixedTime(new Date('2026-12-24T23:58:00'));
  await page.reload();
  await page.fill('#days-to', '2026-12-31');
  await page.clock.setFixedTime(new Date('2026-12-25T08:00:00'));
  await comeBack();
  assert.deepEqual([await page.inputValue('#days-from'), await text('#days-result')], ['2026-12-25', '6 days']);
  await page.fill('#days-from', '2026-12-01');
  await page.clock.setFixedTime(new Date('2026-12-26T08:00:00'));
  await comeBack();
  assert.deepEqual([await page.inputValue('#days-from'), await text('#days-result')], ['2026-12-01', '30 days']);
});

test('pick chooses each line alike, skips empty lines and counts the picks', async () => {
  await page.fill('#pick-list', 'Ana\n\n  Ben \n   \nCleo\n');
  const seen = await page.evaluate(() => {
    // Evenly spread numbers in place of random ones, so each choice should come up equally often.
    let i = 0;
    Math.random = () => (i++ % 300) / 300;
    const counts = {};
    for (let n = 0; n < 300; n++) {
      document.querySelector('#pick-go').click();
      const name = document.querySelector('#pick-result').textContent;
      counts[name] = (counts[name] || 0) + 1;
    }
    return counts;
  });
  assert.deepEqual(seen, { Ana: 100, Ben: 100, Cleo: 100 });
  assert.equal(await text('#pick-note'), 'Pick 300, from 3 choices.');
});

test('pick asks for two choices, and forgets the pick when the list changes', async () => {
  for (const few of ['', ' \n ', 'Ana\n\n']) {
    await page.fill('#pick-list', few);
    await page.click('#pick-go');
    assert.deepEqual([await text('#pick-result'), await text('#pick-note')], ['–', 'Type at least two choices, one per line.']);
  }
  await page.fill('#pick-list', 'Ana\nBen');
  await page.click('#pick-go');
  assert.match(await text('#pick-result'), /^(Ana|Ben)$/);
  assert.equal(await text('#pick-note'), 'Pick 1, from 2 choices.');
  await page.fill('#pick-list', 'Ana\nBen\nCleo');
  assert.deepEqual([await text('#pick-result'), await text('#pick-note')], ['–', 'Saved in this browser.']);
});

test('pick remembers the choices after a reload, and in another tab', async () => {
  await page.fill('#pick-list', 'Ana\nBen');
  const other = await context.newPage();
  await other.goto(url);
  assert.equal(await other.inputValue('#pick-list'), 'Ana\nBen');
  await other.click('#pick-go');
  await page.fill('#pick-list', 'Ana\nBen\nCleo <b>');
  await other.waitForFunction(() => document.querySelector('#pick-list').value === 'Ana\nBen\nCleo <b>');
  assert.equal(await other.locator('#pick-result').textContent(), '–', 'the pick came from the old list');
  // Another tool's save in the other tab leaves the list alone. It's saved without typing: with two tabs open,
  // Firefox can send typed text to the field that had the focus before.
  await other.evaluate(() => localStorage.setItem('little-tools.notes', 'milk'));
  await page.waitForFunction(() => document.querySelector('#notes-text').value === 'milk');
  assert.equal(await page.inputValue('#pick-list'), 'Ana\nBen\nCleo <b>');
  await page.reload();
  assert.equal(await page.inputValue('#pick-list'), 'Ana\nBen\nCleo <b>');
  assert.deepEqual([await text('#pick-result'), await text('#pick-note')], ['–', '']);
});

test('pick warns when choices cannot be saved and still picks', async () => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } });
  });
  await page.reload();
  await page.fill('#pick-list', 'Ana\nBen');
  assert.equal(await text('#pick-note'), "This browser couldn't save your choices.");
  await page.click('#pick-go');
  assert.match(await text('#pick-result'), /^(Ana|Ben)$/);
  assert.equal(await text('#pick-note'), "Pick 1, from 2 choices. This browser couldn't save your choices.");
});

test('pick shows markup as text, and a long choice fits a phone', async () => {
  const long = `<b>${'x'.repeat(200)}</b>`;
  await page.fill('#pick-list', `${long}\n${long}`);
  await page.click('#pick-go');
  assert.equal(await text('#pick-result'), long);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
