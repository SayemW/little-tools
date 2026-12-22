// Notes pad: saves to this browser's localStorage as you type.
(() => {
  const KEY = 'little-tools.notes';
  const text = document.getElementById('notes-text');
  const note = document.getElementById('notes-note');
  const cantSave = "This browser isn't saving notes, so copy them before you close the page.";

  try {
    text.value = localStorage.getItem(KEY) ?? '';
  } catch {
    note.textContent = cantSave;
  }

  text.addEventListener('input', () => {
    try {
      localStorage.setItem(KEY, text.value);
      note.textContent = 'Saved in this browser.';
    } catch {
      note.textContent = cantSave;
    }
  });

  // Typed in another tab: show it here too, so this tab doesn't save over it with old text.
  window.addEventListener('storage', (event) => {
    if (event.key === KEY || event.key === null) text.value = event.newValue ?? '';
  });
})();
