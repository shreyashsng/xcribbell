export function calculateGuesserPoints(timeRemaining, totalTime, guessOrder) {
  const timeBonus = Math.floor(500 * (timeRemaining / totalTime));
  const orderPenalty = guessOrder * 10;
  return Math.max(50, timeBonus - orderPenalty);
}

export function calculateDrawerPoints(correctGuesses, totalGuessers) {
  if (totalGuessers === 0) return 0;
  return correctGuesses * Math.floor(300 / totalGuessers);
}
