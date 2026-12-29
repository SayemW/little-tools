// Pick one for me: one of the lines, at random, each as likely as the others.
// The list is saved to this browser's localStorage as you type, to use again another day.
(() => {
  const KEY = 'little-tools.pick';
  const $ = (id) => document.getElementById(id);
  const list = $('pick-list'), result = $('pick-result'), note = $('pick-note');
  const cantSave = "This browser couldn't save your choices.";
  let picks = 0;
  // Whether the last save failed: what's in the list is then nowhere else.
  let unsaved = false;

  const tell = (message = '') => {
    note.textContent = [message, unsaved && cantSave].filter(Boolean).join(' ');
  };

  const clear = () => {
    picks = 0;
    result.textContent = '–';
    tell();
  };

  const show = (saved) => {
    if (saved === list.value) return;
    list.value = saved;
    clear();
  };

  const load = () => {
    try {
      show(localStorage.getItem(KEY) ?? '');
    } catch { /* It picks just as well without, but the list is gone after a reload. */ }
  };
  load();

  $('pick-go').addEventListener('click', () => {
    const choices = list.value.split('\n').map((line) => line.trim()).filter(Boolean);
    if (choices.length < 2) {
      clear();
      tell('Type at least two choices, one per line.');
      return;
    }
    result.textContent = choices[Math.floor(Math.random() * choices.length)];
    // The same choice can come up twice in a row: the count shows that the button did something.
    picks++;
    tell(`Pick ${picks.toLocaleString()}, from ${choices.length.toLocaleString()} choices.`);
  });

  list.addEventListener('input', () => {
    // A pick from another list says nothing about this one.
    clear();
    try {
      localStorage.setItem(KEY, list.value);
      unsaved = false;
      tell('Saved in this browser.');
    } catch {
      unsaved = true;
      tell();
    }
  });

  // Typed in another tab: show it here too, so this tab doesn't save over it with an old list.
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== null) return;
    if (unsaved) {
      unsaved = false;
      tell();
    }
    show(event.newValue ?? '');
  });

  // After Back, the browser can show the page as it was left, without running this script again.
  // What another tab saved in the meantime wasn't announced here, so read it now.
  window.addEventListener('pageshow', (event) => { if (event.persisted && !unsaved) load(); });
})();
