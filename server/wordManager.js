const DEFAULT_WORDS = [
  "cat", "dog", "house", "tree", "car", "apple", "banana", "computer", "keyboard", "mouse",
  "sun", "moon", "star", "cloud", "rain", "snow", "mountain", "river", "ocean", "beach",
  "hot dog", "ice cream", "paper plane", "rubber band", "coffee", "tea", "pizza", "burger",
  "book", "pencil", "pen", "eraser", "notebook", "desk", "chair", "table", "bed", "sofa",
  "television", "radio", "phone", "watch", "clock", "picture", "mirror", "window", "door"
];

export function getRandomWords(count = 3) {
  const shuffled = [...DEFAULT_WORDS].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, count);
}

export function wordToLengths(word) {
  return word.split(' ').map(w => w.length);
}

// Fisher-Yates shuffle
function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}

export function generateHintSchedule(word, maxHints, totalTimeSec) {
  const letters = word.replace(/ /g, '');
  const hiddenPositions = [...letters].map((_, i) => i);
  shuffleArray(hiddenPositions);
  
  // Calculate how many hints we can actually give (maxHints or word length - 1)
  const actualHints = Math.min(maxHints, Math.max(0, letters.length - 1));
  const hintPositions = hiddenPositions.slice(0, actualHints);
  
  const schedule = [];
  hintPositions.forEach((pos, i) => {
    // Distribute hints evenly across the time
    const delaySec = ((i + 1) / (actualHints + 1)) * totalTimeSec;
    schedule.push({
      delayMs: delaySec * 1000,
      position: pos,
      letter: letters[pos]
    });
  });
  
  return schedule;
}
