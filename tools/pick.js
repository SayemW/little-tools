// Pick one for me: one of the lines, at random, each as likely as the others.
(() => {
  const $ = (id) => document.getElementById(id);
  const list = $('pick-list'), result = $('pick-result'), note = $('pick-note');
  let picks = 0;

  const clear = () => {
    picks = 0;
    result.textContent = '–';
    note.textContent = '';
  };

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

  // A pick from another list says nothing about this one.
  list.addEventListener('input', clear);
})();
