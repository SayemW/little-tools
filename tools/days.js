// Days between two dates: counted in UTC, where every day has 24 hours, so clock changes don't matter.
(() => {
  const $ = (id) => document.getElementById(id);
  const from = $('days-from'), to = $('days-to');

  // A date field's own number is midnight UTC, so this is whole days since 1 January 1970.
  // While a year is being typed, 2026 passes through 0002: that isn't a date to count from yet.
  const dayNumber = (input) => {
    const year = Number(input.value.split('-')[0]);
    return year >= 1000 && year <= 9999 ? input.valueAsNumber / 864e5 : NaN;
  };

  // Mondays to Fridays before a day. Day 4, 5 January 1970, was a Monday.
  const weekdaysBefore = (day) => {
    const weeks = Math.floor((day - 4) / 7);
    return weeks * 5 + Math.min(5, day - 4 - weeks * 7);
  };

  const count = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

  const update = () => {
    const a = dayNumber(from), b = dayNumber(to);
    const first = Math.min(a, b), last = Math.max(a, b);
    const days = last - first;
    let result = '–', weeks = '–', weekdays = '–', note = 'Pick both dates to count the days.';
    if (!Number.isNaN(days)) {
      result = count(days, 'day');
      const whole = Math.floor(days / 7), rest = days % 7;
      weeks = [whole && count(whole, 'week'), rest && count(rest, 'day')].filter(Boolean).join(' and ') || result;
      weekdays = count(weekdaysBefore(last) - weekdaysBefore(first), 'day');
      note = b < a ? 'To is before From. Counts the earlier date, but not the later.' : 'Counts the first date, but not the last.';
    }
    $('days-result').textContent = result;
    $('days-weeks').textContent = weeks;
    $('days-weekdays').textContent = weekdays;
    $('days-note').textContent = note;
  };

  // Today where you are, which can be another day than in UTC.
  let today;
  const startToday = () => {
    const now = new Date();
    const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    // Set only on a new day, as setting it again would disturb a date that's being typed.
    if (day === today) return;
    from.valueAsNumber = today = day;
    update();
  };

  // A tab can stay open for days, so From moves on to the new today, unless you've changed it.
  // It looks every minute too, for a window that stays in view past midnight.
  let changed = false;
  const moveOn = () => { if (!changed && !document.hidden) startToday(); };
  ['input', 'change'].forEach((type) => from.addEventListener(type, () => { changed = true; }));
  document.addEventListener('visibilitychange', moveOn);
  // A page brought back from the browser's back cache gets no visibility change, and its timer may be late.
  window.addEventListener('pageshow', moveOn);
  setInterval(moveOn, 60000);

  // Some browsers send only one of these when a date is picked.
  [from, to].forEach((input) => ['input', 'change'].forEach((type) => input.addEventListener(type, update)));
  startToday();
})();
