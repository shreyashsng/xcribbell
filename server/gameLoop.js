import { GameState, Packets } from 'shared';
import { getRandomWords, wordToLengths, generateHintSchedule } from './wordManager.js';

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function runGameLoop(lobby) {
  lobby.round = 1;

  for (; lobby.round <= lobby.settings.rounds; lobby.round++) {
    // 1. Round Announce
    lobby.updateState(GameState.ROUND_ANNOUNCE, 3, lobby.round);
    let announceTimeLeft = 3;
    const announceInterval = setInterval(() => {
      announceTimeLeft--;
      lobby.updateTime(announceTimeLeft);
    }, 1000);
    await wait(3000);
    clearInterval(announceInterval);

    // Give every player a turn in random order
    const turnQueue = shuffle(lobby.players);
    
    for (const drawer of turnQueue) {
      if (lobby.players.length < 1) break; // End if not enough players

      // 2. Word Selection
      const words = getRandomWords(3);
      
      // Notify drawer
      drawer.ws.send(JSON.stringify({
        id: Packets.S2C_STATE_UPDATE,
        data: { id: GameState.WORD_SELECT, time: 15, data: { id: drawer.id, words } }
      }));
      // Notify others
      lobby.broadcast({
        id: Packets.S2C_STATE_UPDATE,
        data: { id: GameState.WORD_SELECT, time: 15, data: { id: drawer.id } }
      }, drawer.ws);

      lobby.currentWord = null;
      let selectionPromiseResolve;
      const selectionPromise = new Promise(resolve => { selectionPromiseResolve = resolve; });
      
      lobby.handleWordSelection = (ws, wordIndex) => {
        if (ws === drawer.ws && words[wordIndex]) {
          lobby.currentWord = words[wordIndex];
          selectionPromiseResolve();
        }
      };

      // Ticking timer for word selection
      let wordSelectTimeLeft = 15;
      const wordSelectInterval = setInterval(() => {
        wordSelectTimeLeft--;
        lobby.updateTime(wordSelectTimeLeft);
        if (wordSelectTimeLeft <= 0) {
          if (!lobby.currentWord) {
            lobby.currentWord = words[Math.floor(Math.random() * words.length)];
          }
          selectionPromiseResolve();
        }
      }, 1000);

      await selectionPromise;
      clearInterval(wordSelectInterval);
      lobby.handleWordSelection = null; // cleanup

      // Setup drawing state
      lobby.drawHistory = [];
      lobby.revealedHints = [];
      lobby.currentWordLengths = wordToLengths(lobby.currentWord);
      lobby.correctGuessers = new Set([drawer.id]); // Drawer inherently knows the word

      // 3. Drawing Phase
      lobby.updateState(GameState.DRAWING, lobby.settings.drawTime, {
        id: drawer.id,
        word: lobby.currentWordLengths,
        hints: []
      });

      // Give drawer the actual word
      drawer.ws.send(JSON.stringify({
        id: Packets.S2C_STATE_UPDATE,
        data: { id: GameState.DRAWING, time: lobby.settings.drawTime, data: { id: drawer.id, word: lobby.currentWord, hints: [] } }
      }));

      // Setup Hint Scheduler
      const hintSchedule = generateHintSchedule(lobby.currentWord, lobby.settings.maxHints, lobby.settings.drawTime);
      const hintTimers = hintSchedule.map(hint => {
        return setTimeout(() => {
          lobby.revealedHints.push([hint.position, hint.letter]);
          lobby.broadcast({
            id: Packets.S2C_REVEAL_HINT,
            data: [[hint.position, hint.letter]]
          });
        }, hint.delayMs);
      });

      // Wait for drawing phase to end (Timer expires or all guessed)
      let turnTimerResolve;
      lobby.turnPromise = new Promise(res => { turnTimerResolve = res; });
      
      lobby.endTurn = () => {
        turnTimerResolve(0); // 0 = everyone guessed
      };

      let timeLeft = lobby.settings.drawTime;
      const interval = setInterval(() => {
        timeLeft--;
        lobby.updateTime(timeLeft);
        if (timeLeft <= 0) turnTimerResolve(1); // 1 = time ran out
      }, 1000);

      const reason = await lobby.turnPromise;
      clearInterval(interval);
      hintTimers.forEach(clearTimeout);

      // 4. Scoreboard
      // Gather scores
      const scores = lobby.players.map(p => p.score);
      lobby.updateState(GameState.SCOREBOARD, 5, {
        reason,
        word: lobby.currentWord,
        scores
      });

      let scoreboardTimeLeft = 5;
      const scoreboardInterval = setInterval(() => {
        scoreboardTimeLeft--;
        lobby.updateTime(scoreboardTimeLeft);
      }, 1000);
      await wait(5000);
      clearInterval(scoreboardInterval);
    }
  }

  // Game over
  lobby.updateState(GameState.FINAL_RESULTS, 10, lobby.players.map(p => ({ id: p.id, score: p.score })));
  let finalTimeLeft = 10;
  const finalInterval = setInterval(() => {
    finalTimeLeft--;
    lobby.updateTime(finalTimeLeft);
  }, 1000);
  await wait(10000);
  clearInterval(finalInterval);
  
  lobby.gameLoopActive = false;
  lobby.updateState(GameState.LOBBY, 0, {});
}
