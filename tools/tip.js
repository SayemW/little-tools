// Tip splitter: works in whole cents, so the shares always add up to the total.
(() => {
  const $ = (id) => document.getElementById(id);
  const bill = $('tip-bill'), percent = $('tip-percent'), people = $('tip-people');

  // Takes 12.50 and 12,50. Anything else is NaN, not a guess.
  const number = (input) => {
    const text = input.value.trim().replace(',', '.');
    return /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
  };

  // A third decimal in a bill is most likely a thousand, as in 1,234 or 1.234: ask, don't guess.
  const billCents = () => (/[.,]\d{3}/.test(bill.value) ? NaN : Math.round(number(bill) * 100));

  const money = (cents) => (cents / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });

  const problem = (cents, rate, count) => {
    if (!bill.value.trim()) return 'Type the bill to see the split.';
    if (!(cents <= 1e11)) return 'Type the bill as a number, like 1234.50.';
    if (!(rate <= 1000)) return 'Type the tip as a number, like 15.';
    if (!(Number.isInteger(count) && count >= 1 && count <= 1000)) return 'People is a whole number, 1 or more.';
    return '';
  };

  const update = () => {
    const cents = billCents(), rate = number(percent), count = number(people);
    let note = problem(cents, rate, count);
    let tip = '–', total = '–', each = '–';
    if (!note) {
      const tipCents = Math.round(cents * rate / 100);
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
