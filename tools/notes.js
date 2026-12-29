// Notes pad: saves to this browser's localStorage as you type, and can copy the notes or save them as a file.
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

  // Runs only when there's something to take: spaces and blank lines alone don't count.
  const withNotes = (take) => () => {
    if (text.value.trim()) take();
    else note.textContent = 'Type a note first.';
  };

  document.getElementById('notes-copy').addEventListener('click', withNotes(async () => {
    try {
      // On a plain http:// address there's no clipboard at all, which lands in the catch too.
      await navigator.clipboard.writeText(text.value);
      note.textContent = 'Copied.';
    } catch {
      text.focus();
      text.select();
      note.textContent = "This browser didn't allow copying. The notes are selected, so you can copy them yourself.";
    }
  }));

  document.getElementById('notes-save').addEventListener('click', withNotes(() => {
    // Today where you are, which can be another day than in UTC.
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text.value], { type: 'text/plain;charset=utf-8' }));
    link.download = `notes-${date}.txt`;
    link.click();
    // The download may not have started yet, so the file stays available for a minute.
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    note.textContent = `Saving as ${link.download}.`;
  }));

  // Typed in another tab: show it here too, so this tab doesn't save over it with old text.
  window.addEventListener('storage', (event) => {
    if (event.key === KEY || event.key === null) text.value = event.newValue ?? '';
  });
})();
