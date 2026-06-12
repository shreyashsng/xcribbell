export function renderWordHint(wordLengths, revealedHints = []) {
  // Build array of character slots
  const slots = [];
  wordLengths.forEach((len, wordIndex) => {
    if (wordIndex > 0) slots.push('SPACE'); // word separator
    for (let i = 0; i < len; i++) {
      slots.push({ revealed: false, letter: '_', wordIndex, charIndex: i });
    }
  });

  // Apply any revealed hints
  revealedHints.forEach(([position, letter]) => {
    let charCount = 0;
    for (const slot of slots) {
      if (slot === 'SPACE') continue;
      if (charCount === position) {
        slot.revealed = true;
        slot.letter = letter;
        break;
      }
      charCount++;
    }
  });

  // Render to DOM
  return slots.map(slot => {
    if (slot === 'SPACE') return '<span class="word-gap">  </span>';
    return `<span class="char-slot ${slot.revealed ? 'revealed' : ''}">${slot.letter}</span>`;
  }).join('<span class="char-gap"> </span>');
}
