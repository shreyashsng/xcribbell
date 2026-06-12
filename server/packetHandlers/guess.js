import { calculateGuesserPoints, calculateDrawerPoints, Packets } from 'shared';

export function handleChat(ws, data) {
  if (ws.lobby) {
    ws.lobby.broadcast({
      id: Packets.C2S_CHAT,
      data: { id: ws.playerId, text: data }
    });
  }
}

export function handleGuess(ws, data) {
  const lobby = ws.lobby;
  if (!lobby || lobby.state.id !== 4) { // Not DRAWING state
    return handleChat(ws, data);
  }

  if (lobby.correctGuessers.has(ws.playerId)) {
    // Already guessed, send to other correct guessers only (simplified here)
    return handleChat(ws, data);
  }

  const guess = data.toLowerCase().trim();
  const target = (lobby.currentWord || '').toLowerCase().trim();

  if (guess === target) {
    // Correct Guess!
    lobby.correctGuessers.add(ws.playerId);
    
    // Calculate points
    // Basic remaining time calc
    const timeRemaining = lobby.state.time; // This should be exact time, simplified for now
    const totalTime = lobby.settings.drawTime;
    const guessOrder = lobby.correctGuessers.size - 1;

    const points = calculateGuesserPoints(timeRemaining, totalTime, guessOrder);
    ws.score += points;

    // Award drawer
    const drawer = lobby.players.find(p => p.id === lobby.state.data.id);
    if (drawer) {
      drawer.score += calculateDrawerPoints(1, lobby.players.length - 1);
    }

    // Broadcast generic guess notification
    lobby.broadcast({
      id: Packets.S2C_PLAYER_GUESSED,
      data: ws.playerId
    }, ws);

    // Send targeted success packet to the guesser with the word
    ws.send(JSON.stringify({
      id: Packets.S2C_PLAYER_GUESSED,
      data: { id: ws.playerId, word: lobby.currentWord }
    }));

    // Check if everyone guessed
    if (lobby.correctGuessers.size === lobby.players.length) {
      if (lobby.endTurn) lobby.endTurn();
    }

  } else if (isCloseMatch(guess, target)) {
    // Close match
    ws.send(JSON.stringify({
      id: Packets.S2C_CLOSE_WORD,
      data: data
    }));
  } else {
    // Wrong guess, treat as chat
    handleChat(ws, data);
  }
}

// Simple Levenshtein or basic check for close match
function isCloseMatch(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let diffs = 0;
  // very basic
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) diffs++;
  }
  return diffs <= 1;
}
