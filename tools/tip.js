// Tip splitter: works in whole cents, so the shares always add up to the total.
(() => {
  const $ = (id) => document.getElementById(id);
  const bill = $('tip-bill'), percent = $('tip-percent'), people = $('tip-people');

  // Takes 12.50 and 12,50. Anything else is NaN, not a guess.
  const decimal = (input) => input.value.trim().replace(',', '.');
  const number = (text) => /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
  // People is always a whole number, so commas and decimals like 1,000 or 2.0 are rejected.
  const whole = (input) => {
    const text = input.value.trim();
    return /^\d+$/.test(text) ? Number(text) : NaN;
  };

  // A third decimal in a bill is most likely a thousand, as in 1,234 or 1.234: ask, don't guess.
  const billCents = () => (/[.,]\d{3}/.test(bill.value) ? NaN : Math.round(number(decimal(bill)) * 100));

  // Keep the percentage exact so a tip of 34.5 cents rounds up to 35 cents.
  const roundedTip = (cents, rate) => {
    const [whole, fraction = ''] = rate.split('.');
    const divisor = 100n * 10n ** BigInt(fraction.length);
    const scaledTip = BigInt(cents) * BigInt(whole + fraction);
    return Number((scaledTip + divisor / 2n) / divisor);
  };

  const money = (cents) => (cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });

  const problem = (cents, rate, count) => {
    if (!bill.value.trim()) return 'Type the bill to see the split.';
    if (!(cents <= 1e11)) return 'Type the bill as a number, like 1234.50.';
    if (!(rate <= 1000)) return 'Type a tip percentage from 0 to 1000.';
    if (!(Number.isInteger(count) && count >= 1 && count <= 1000)) return 'For People, type a whole number from 1 to 1000.';
    return '';
  };

  const update = () => {
    const cents = billCents(), rate = decimal(percent), count = whole(people);
    let note = problem(cents, number(rate), count);
    let tip = '–', total = '–', each = '–';
    if (!note) {
      const tipCents = roundedTip(cents, rate);
      const all = cents + tipCents;
      const over = all % count;
      tip = money(tipCents);
      total = money(all);
      each = money(Math.floor(all / count));
      if (over) note = `${over} of you ${over === 1 ? 'pays' : 'each pay'} ${money(1)} more, to make the total.`;
    }
    $('tip-tip').textContent = tip;
    $('tip-total').textContent = total;
    $('tip-each').textContent = each;
    $('tip-note').textContent = note;
  };

  [bill, percent, people].forEach((input) => input.addEventListener('input', update));
  update();
})();
