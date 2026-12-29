// Unit converter: each kind of unit goes through one base unit, so any pair works.
(() => {
  const $ = (id) => document.getElementById(id);
  const kind = $('units-kind'), amount = $('units-amount'), from = $('units-from'), to = $('units-to');

  // [name, short name, how many base units it is]. The first two are what you see first.
  // Temperatures don't start at the same zero, so they have a way in and out of °C instead.
  const KINDS = {
    Length: [
      ['kilometers', 'km', 1000], ['miles', 'mi', 1609.344],
      ['meters', 'm', 1], ['centimeters', 'cm', 0.01], ['millimeters', 'mm', 0.001],
      ['feet', 'ft', 0.3048], ['inches', 'in', 0.0254], ['yards', 'yd', 0.9144],
    ],
    Weight: [
      ['kilograms', 'kg', 1000], ['pounds', 'lb', 453.59237],
      ['grams', 'g', 1], ['ounces', 'oz', 28.349523125], ['stones', 'st', 6350.29318],
    ],
    Temperature: [
      ['Celsius', '°C', { in: (c) => c, out: (c) => c }],
      ['Fahrenheit', '°F', { in: (f) => (f - 32) * 5 / 9, out: (c) => c * 9 / 5 + 32 }],
      ['Kelvin', 'K', { in: (k) => k - 273.15, out: (c) => c + 273.15 }],
    ],
    Volume: [
      ['cups', 'cup', 236.5882365], ['milliliters', 'ml', 1],
      ['liters', 'l', 1000], ['teaspoons', 'tsp', 4.92892159375], ['tablespoons', 'tbsp', 14.78676478125],
      ['fluid ounces', 'fl oz', 29.5735295625], ['pints', 'pt', 473.176473], ['gallons', 'gal', 3785.411784],
    ],
  };

  const isTemperature = () => kind.value === 'Temperature';

  // Takes 12.5 and 12,5, and a minus sign. Anything else is NaN, not a guess.
  const number = () => {
    const text = amount.value.trim().replace(',', '.').replace('−', '-');
    return /^-?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
  };

  // Six digits that count, and always the whole part: 0.000621371, 3.10686, 1,609,344.
  // Two decimals are plenty for a temperature.
  const show = (value) => {
    // Below this, even 20 decimal places cannot show six significant digits.
    if (!isTemperature() && value > 0 && value < 1e-15) {
      return value.toLocaleString(undefined, { notation: 'scientific', maximumSignificantDigits: 6 });
    }
    const size = value ? Math.floor(Math.log10(Math.abs(value))) : 0;
    const decimals = isTemperature() ? 2 : Math.min(20, Math.max(2, 5 - size));
    // "|| 0" turns a rounded -0 into 0.
    return (Number(value.toFixed(decimals)) || 0).toLocaleString(undefined, { maximumFractionDigits: decimals });
  };

  const problem = (value, base) => {
    if (!amount.value.trim()) return 'Type an amount to convert.';
    if (Number.isNaN(value)) return 'Type the amount as a number, like 12.5.';
    if (Math.abs(value) > 1e12) return "That's too big for this converter.";
    if (isTemperature()) return base < -273.1500001 ? 'Nothing gets that cold.' : '';
    return value < 0 ? 'Type an amount of 0 or more.' : '';
  };

  const update = () => {
    const units = KINDS[kind.value];
    const [, fromShort, fromSize] = units[from.value], [, toShort, toSize] = units[to.value];
    const value = number();
    const base = isTemperature() ? fromSize.in(value) : value * fromSize;
    const note = problem(value, base);
    $('units-given').textContent = note ? 'Result' : `${show(value)} ${fromShort} =`;
    $('units-result').textContent = note ? '–' : `${show(isTemperature() ? toSize.out(base) : base / toSize)} ${toShort}`;
    $('units-note').textContent = note || (kind.value === 'Volume' ? 'Cups, spoons, pints and gallons are US sizes.' : '');
  };

  const pickKind = () => {
    [from, to].forEach((list, first) => {
      list.replaceChildren(...KINDS[kind.value].map(([name], i) => new Option(name, i)));
      list.value = first;
    });
    // An iPhone's number pad has no minus sign, which temperatures need.
    amount.inputMode = isTemperature() ? 'text' : 'decimal';
    update();
  };

  kind.replaceChildren(...Object.keys(KINDS).map((name) => new Option(name)));
  kind.addEventListener('change', pickKind);
  [from, to].forEach((list) => list.addEventListener('change', update));
  amount.addEventListener('input', update);
  $('units-swap').addEventListener('click', () => {
    [from.value, to.value] = [to.value, from.value];
    update();
  });
  pickKind();
})();
