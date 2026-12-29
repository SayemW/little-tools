// Pick one for me: one of the lines, at random, each as likely as the others.
// The list is saved to this browser's localStorage as you type, to use again another day.
(() => {
  const KEY = 'little-tools.pick';
  const $ = (id) => document.getElementById(id);
  const list = $('pick-list'), result = $('pick-result'), note = $('pick-note');
  let picks = 0;

  const clear = () => {
    picks = 0;
    result.textContent = '–';
    note.textContent = '';
  };

  try {
    list.value = localStorage.getItem(KEY) ?? '';
  } catch { /* It picks just as well without, but the list is gone after a reload. */ }

  $('pick-go').addEventListener('click', () => {
    const choices = list.value.split('\n').map((line) => line.trim()).filter(Boolean);
    if (choices.length < 2) {
      clear();
      note.textContent = 'Type at least two choices, one per line.';
      return;
    }
    result.textContent = choices[Math.floor(Math.random() * choices.length)];
    // The same choice can come up twice in a row: the count shows that the button did something.
    picks++;
    note.textContent = `Pick ${picks.toLocaleString()}, from ${choices.length.toLocaleString()} choices.`;
  });

  list.addEventListener('input', () => {
    // A pick from another list says nothing about this one.
    clear();
    try {
      localStorage.setItem(KEY, list.value);
      note.textContent = 'Saved in this browser.';
    } catch { /* As above. */ }
  });

  // Typed in another tab: show it here too, so this tab doesn't save over it with an old list.
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    list.value = event.newValue ?? '';
    clear();
  });
})();
