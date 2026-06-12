import { SocketClient } from './socket.js';
import { CanvasManager } from './canvas.js';
import { renderWordHint } from './hintDisplay.js';
import { GameState, Packets, Colors } from 'shared';

// Dynamic Viewport Height for mobile keyboard overlays
function adjustViewport() {
  const height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  document.documentElement.style.setProperty('--vh', `${height}px`);
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', adjustViewport);
  window.visualViewport.addEventListener('scroll', adjustViewport);
}
window.addEventListener('resize', adjustViewport);
window.addEventListener('orientationchange', adjustViewport);
adjustViewport();

// DOM Elements
const joinScreen = document.getElementById('join-screen');
const gameScreen = document.getElementById('game-screen');
const joinForm = document.getElementById('join-form');
const playerNameInput = document.getElementById('player-name');
const roomIdInput = document.getElementById('room-id');

const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatMessages = document.getElementById('chat-messages');

const playerList = document.getElementById('player-list');
const playerCountEl = document.getElementById('player-count');
const hintContainer = document.getElementById('hint-container');
const timeLeftEl = document.getElementById('time-left');
const roundNumberPill = document.getElementById('round-number-pill');

const lobbyView = document.getElementById('lobby-view');
const canvasArea = document.getElementById('canvas-area');
const lobbyRoomCode = document.getElementById('lobby-room-code');
const btnCopyCode = document.getElementById('btn-copy-code');
const btnStartGame = document.getElementById('btn-start-game');
const lobbyWaitMessage = document.getElementById('lobby-wait-message');

const overlay = document.getElementById('word-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySub = document.getElementById('overlay-sub');
const wordOptions = document.getElementById('word-options');

const colorPicker = document.getElementById('color-picker');
const clearBtn = document.getElementById('tool-clear');
const canvasTools = document.getElementById('canvas-tools');

let client = new SocketClient();
let canvasManager = null;
let myId = null;
let ownerId = null;
let currentLobbyId = null;
let players = {};
let currentDrawerId = null;
let currentWordLengths = [];
let currentHints = [];

// Populate Colors
Colors.forEach((color, i) => {
  const btn = document.createElement('div');
  btn.className = 'color-btn' + (i === 1 ? ' active' : '');
  btn.style.backgroundColor = color;
  btn.dataset.index = i;
  btn.addEventListener('click', () => {
    document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    if (canvasManager) canvasManager.currentColor = color;
  });
  colorPicker.appendChild(btn);
});

// Parse query params on load to pre-fill room-id
const urlParams = new URLSearchParams(window.location.search);
const urlRoomId = urlParams.get('id');
if (urlRoomId && roomIdInput) {
  roomIdInput.value = urlRoomId.toUpperCase();
}

// Join Form
joinForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = playerNameInput.value.trim();
  const roomId = roomIdInput.value.trim();

  const success = await client.connect(name, roomId);
  if (success) {
    joinScreen.classList.remove('active');
    gameScreen.classList.add('active');
    
    // Init canvas
    canvasManager = new CanvasManager(document.getElementById('game-canvas'), (strokeData) => {
      client.send(Packets.C2S_DRAW, strokeData);
    });
    
    client.onMessage = handlePacket;
  }
});

// Chat Form
chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (text) {
    client.send(Packets.C2S_CHAT, text);
    chatInput.value = '';
  }
});

// Clear Button
clearBtn.addEventListener('click', () => {
  if (canvasManager) {
    canvasManager.clear();
    client.send(Packets.C2S_CLEAR_CANVAS);
  }
});

// Copy Invite Link Button
if (btnCopyCode) {
  btnCopyCode.addEventListener('click', async () => {
    const inviteLink = window.location.origin + '/?id=' + currentLobbyId;
    try {
      await navigator.clipboard.writeText(inviteLink);
      const oldText = btnCopyCode.innerText;
      btnCopyCode.innerText = 'Copied!';
      setTimeout(() => { btnCopyCode.innerText = oldText; }, 2000);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  });
}

// Start Game Button
if (btnStartGame) {
  btnStartGame.addEventListener('click', () => {
    client.send(Packets.C2S_START_GAME);
  });
}

// Emojis mapping for premium look
const avatars = ['🐶', '🐱', '🐼', '🦊', '🐰', '🐯', '🦁', '🐸', '🐵', '🐹'];
const getAvatar = (id) => avatars[id % avatars.length];

function appendMessage(html, type = 'system') {
  const div = document.createElement('div');
  div.className = `message ${type}`;
  div.innerHTML = html;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function updatePlayerList() {
  playerList.innerHTML = '';
  const pArray = Object.values(players).sort((a, b) => b.score - a.score);
  
  if (playerCountEl) {
    playerCountEl.innerText = pArray.length;
  }

  pArray.forEach(p => {
    const isMe = p.id === myId;
    const isDrawing = p.id === currentDrawerId;
    const isHost = p.id === ownerId;

    const el = document.createElement('div');
    el.className = `player-item ${isDrawing ? 'drawer' : ''}`;
    
    el.innerHTML = `
      <div class="player-item-left">
        <span class="player-avatar">${getAvatar(p.id)}</span>
        <div class="player-meta">
          <div class="player-name-wrapper">
            <span class="player-name">${p.name}</span>
            ${isMe ? '<span class="player-you-badge">YOU</span>' : ''}
            ${isHost ? '<span class="player-you-badge" style="background:#f1f5f9;color:#475569">HOST</span>' : ''}
          </div>
          <span class="player-status">${isDrawing ? 'Drawing' : 'Guessing'}</span>
        </div>
      </div>
      <span class="player-score">${p.score}</span>
    `;
    playerList.appendChild(el);
  });

  updateLobbyUI();
}

function updateLobbyUI() {
  if (lobbyRoomCode) lobbyRoomCode.innerText = currentLobbyId || '----';

  if (myId === ownerId) {
    if (btnStartGame) btnStartGame.classList.remove('hidden');
    if (lobbyWaitMessage) lobbyWaitMessage.classList.add('hidden');
  } else {
    if (btnStartGame) btnStartGame.classList.add('hidden');
    if (lobbyWaitMessage) lobbyWaitMessage.classList.remove('hidden');
  }
}

function handlePacket(packet) {
  const { id, data } = packet;
  
  switch (id) {
    case Packets.S2C_LOBBY_DATA:
      myId = data.me;
      ownerId = data.owner;
      currentLobbyId = data.id;
      players = {};
      data.users.forEach(u => players[u.id] = u);
      updatePlayerList();
      
      // Update URL with Room ID without reloading
      window.history.pushState({}, '', `/?id=${currentLobbyId}`);
      appendMessage(`Joined room ${currentLobbyId}`);
      break;

    case Packets.S2C_PLAYER_ADD:
      players[data.id] = data;
      updatePlayerList();
      appendMessage(`${data.name} joined the room.`, 'system');
      break;

    case Packets.S2C_PLAYER_REMOVE:
      if (players[data]) {
        appendMessage(`${players[data].name} left the room.`, 'system');
        delete players[data];
        updatePlayerList();
      }
      break;

    case Packets.S2C_SET_OWNER:
      ownerId = data;
      updatePlayerList();
      break;

    case Packets.C2S_CHAT:
      const p = players[data.id];
      if (p) {
        appendMessage(`<span class="name">${p.name}:</span> ${data.text}`, 'chat');
      }
      break;

    case Packets.S2C_PLAYER_GUESSED:
      if (typeof data === 'object') {
        appendMessage(`You guessed the word!`, 'correct');
      } else {
        const gp = players[data];
        appendMessage(`${gp ? gp.name : 'Someone'} guessed the word!`, 'correct');
      }
      break;

    case Packets.S2C_CLOSE_WORD:
      appendMessage(`'${data}' is close!`, 'close');
      break;

    case Packets.S2C_REVEAL_HINT:
      if (Array.isArray(currentWordLengths)) {
        data.forEach(h => currentHints.push(h));
        hintContainer.innerHTML = renderWordHint(currentWordLengths, currentHints);
      }
      break;

    case Packets.S2C_STATE_UPDATE:
      handleStateUpdate(data);
      break;

    case Packets.S2C_UPDATE_TIME:
      if (timeLeftEl) timeLeftEl.innerText = data + 's';
      break;

    case Packets.C2S_DRAW:
      if (canvasManager) {
        if (Array.isArray(data) && Array.isArray(data[0])) {
           data.forEach(stroke => canvasManager.drawStroke(stroke));
        } else {
           canvasManager.drawStroke(data);
        }
      }
      break;

    case Packets.C2S_CLEAR_CANVAS:
      if (canvasManager) canvasManager.clear();
      break;
  }
}

function handleStateUpdate(state) {
  const { id, time, data } = state;
  if (timeLeftEl) timeLeftEl.innerText = time + 's';

  // State visibility adjustments
  if (id === GameState.WAITING || id === GameState.LOBBY) {
    if (lobbyView) lobbyView.classList.remove('hidden');
    if (canvasArea) canvasArea.classList.add('hidden');
    if (hintContainer) hintContainer.classList.add('hidden');
  } else {
    if (lobbyView) lobbyView.classList.add('hidden');
    if (canvasArea) canvasArea.classList.remove('hidden');
    if (hintContainer) hintContainer.classList.remove('hidden');
  }

  // Default: disable canvas drawing and hide tools
  if (canvasManager) canvasManager.setEnabled(false);
  if (canvasTools) canvasTools.classList.add('hidden');

  switch (id) {
    case GameState.WAITING:
      if (hintContainer) hintContainer.innerHTML = 'Waiting for players...';
      overlay.classList.add('hidden');
      break;

    case GameState.ROUND_ANNOUNCE:
      if (roundNumberPill) roundNumberPill.innerText = `${data}/3`;
      overlayTitle.innerText = `Round ${data}`;
      wordOptions.innerHTML = '';
      overlaySub.innerText = 'Get ready!';
      overlay.classList.remove('hidden');
      if (canvasManager) canvasManager.clear();
      break;

    case GameState.WORD_SELECT:
      currentDrawerId = data.id;
      updatePlayerList();
      if (canvasManager) canvasManager.clear();
      
      if (currentDrawerId === myId) {
        overlayTitle.innerText = 'Choose a Word';
        overlaySub.innerText = '';
        wordOptions.innerHTML = '';
        data.words.forEach((w, i) => {
          const btn = document.createElement('div');
          btn.className = 'word-card';
          btn.innerText = w;
          btn.onclick = () => {
            client.send(Packets.C2S_SELECT_WORD, i);
            overlay.classList.add('hidden');
          };
          wordOptions.appendChild(btn);
        });
      } else {
        overlayTitle.innerText = `${players[currentDrawerId]?.name || 'Drawer'} is choosing a word...`;
        wordOptions.innerHTML = '';
        overlaySub.innerText = '';
      }
      overlay.classList.remove('hidden');
      break;

    case GameState.DRAWING:
      currentDrawerId = data.id;
      overlay.classList.add('hidden');
      
      const isDrawer = (currentDrawerId === myId);
      if (canvasManager) canvasManager.setEnabled(isDrawer);
      if (canvasTools) {
        if (isDrawer) canvasTools.classList.remove('hidden');
        else canvasTools.classList.add('hidden');
      }

      if (data.word) {
        if (Array.isArray(data.word)) {
          // Guesser - receives array of lengths
          currentWordLengths = data.word;
          currentHints = data.hints || [];
          hintContainer.innerHTML = renderWordHint(currentWordLengths, currentHints);
        } else {
          // Drawer - receives actual string
          currentWordLengths = null;
          hintContainer.innerHTML = data.word;
        }
      }
      break;

    case GameState.SCOREBOARD:
      overlayTitle.innerText = `The word was: ${data.word}`;
      wordOptions.innerHTML = '';
      overlaySub.innerText = '';
      overlay.classList.remove('hidden');
      
      // Update scores locally
      if (data.scores) {
        Object.values(players).forEach((p, i) => {
          if (data.scores[i] !== undefined) p.score = data.scores[i];
        });
        updatePlayerList();
      }
      break;

    case GameState.FINAL_RESULTS:
      overlayTitle.innerText = `Game Over!`;
      wordOptions.innerHTML = '';
      overlaySub.innerText = 'Returning to lobby...';
      overlay.classList.remove('hidden');
      break;
  }
}
