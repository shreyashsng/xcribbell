# xcribbell Knowledge Base
### Deep Technical Analysis of skribbl.io — Architecture, Protocol, Gameplay & Clone Blueprint

---

## TABLE OF CONTENTS

1. [Game Overview & Core Loop](#1-game-overview--core-loop)
2. [Multiplayer Architecture](#2-multiplayer-architecture)
3. [Network Protocol — Login Flow](#3-network-protocol--login-flow)
4. [Network Protocol — WebSocket Packets](#4-network-protocol--websocket-packets)
5. [Word Hint System — The Underscore Display](#5-word-hint-system--the-underscore-display)
6. [Drawing System](#6-drawing-system)
7. [Game State Machine](#7-game-state-machine)
8. [Scoring System](#8-scoring-system)
9. [Room & Lobby System](#9-room--lobby-system)
10. [Chat & Guess System](#10-chat--guess-system)
11. [Moderation System](#11-moderation-system)
12. [Avatar & Customization System](#12-avatar--customization-system)
13. [Word List & Word Modes](#13-word-list--word-modes)
14. [Infrastructure Stack](#14-infrastructure-stack)
15. [xcribbell Clone Blueprint](#15-xcribbell-clone-blueprint)

---

## 1. Game Overview & Core Loop

skribbl.io is a browser-based, real-time multiplayer Pictionary-style drawing and guessing game. Here is the exact game loop:

### Round Structure
- A game consists of **2–10 rounds** (configurable, default 3).
- In each round, **every player gets exactly one turn as the drawer**.
- The drawer picks from **3 randomly offered words**.
- Once a word is chosen, an **80-second timer** (configurable: 15–240 seconds) begins.
- Guessers type into the chat box. Correct guesses are hidden from other players.
- Points are awarded to both **guessers** (faster = more points) and the **drawer** (more correct guesses = more drawer points).
- After time runs out (or everyone guesses), a scoreboard is shown with the word revealed.
- Then the next player in queue becomes the drawer.

### Player Roles Per Turn
| Role | What They See | What They Can Do |
|---|---|---|
| Drawer | The full chosen word | Draw on the canvas, clear, undo |
| Guessers | Underscored hint (e.g., `_ _ _ _ _  _ _ _`) | Type guesses in chat |
| Correct Guesser | Their guess was right, and the correct word | Watch the drawing continue, cannot re-guess |

---

## 2. Multiplayer Architecture

### Backend Stack (Reverse Engineered)
- **HTTP Server:** Express.js — serves the static frontend and handles the `/play` endpoint
- **WebSocket Layer:** Socket.io — handles all real-time in-game communication
- **Transport:** WebSocket (with HTTP long-polling fallback for unsupported browsers)
- **Message Format:** JSON packets over Socket.io, identified by integer packet IDs

### Server Discovery Flow
```
Client → POST https://skribbl.io/play
         Body: lang=0 (for public) OR id=XXXXXXXX (for private room)
         ↓
Server → Returns server URI, e.g.: https://server3.skribbl.io:5006
         ↓
Client → Opens WSS connection to: wss://server3.skribbl.io:5006/?EIO=4&transport=websocket
```

This means skribbl.io uses **multiple game server instances** (server1, server2, server3… etc.), with the main site acting as a **matchmaker/dispatcher**. Each game server runs its own Socket.io instance.

### Session Handshake
Once the WebSocket opens, the Socket.io server sends a handshake JSON containing:
- `sid` — Session ID (for polling fallback)
- `upgrades` — Available transports
- `pingInterval` — Frequency of keep-alive pings
- `pingTimeout` — How long to wait before considering disconnected
- `maxPayload` — Maximum message size

The client immediately responds with the raw string `40` (Socket.io connection acknowledgment), then sends the **Login packet**.

### Seamless Multiplayer — How It Really Works
The seamless real-time experience is achieved through:

1. **Persistent WebSocket connections** — no polling delays. All events (draw strokes, guesses, score updates, state changes) are pushed instantly.
2. **State sync on join** — When a player joins mid-game, the server sends the full `Lobby Data` packet (Packet ID 10) which includes the complete current `GameState`, all draw commands that have been sent so far (`drawCommands[]`), and all current player scores. The canvas is **replayed** by re-executing every draw command. This is how a late-joining player sees the correct canvas immediately.
3. **Server-authoritative model** — All events (drawing, guessing, hints) originate from or are validated by the server. The server relays drawing data to all other clients.
4. **Room isolation** — Each lobby is a contained game session on a server. Players only receive packets relevant to their lobby.

---

## 3. Network Protocol — Login Flow

### Step 1: POST `/play`
```http
POST https://skribbl.io/play
Content-Type: application/x-www-form-urlencoded

lang=0                    ← joining public or creating private
OR
id=VqHcNen0               ← joining an existing private room
```
Response: plain text URL like `https://server3.skribbl.io:5006`

### Step 2: WebSocket Upgrade
```
GET wss://server3.skribbl.io:5006/?EIO=4&transport=websocket
Headers:
  Upgrade: websocket
  Sec-WebSocket-Version: 13
```

### Step 3: Login Packet (Client → Server)
After the Socket.io handshake, the client sends:
```json
["login", {
  "join": "",           // blank = public lobby, OR lobby code string
  "create": 0,          // 1 = create private lobby
  "name": "PlayerName",
  "lang": "0",          // Language ID (0 = English)
  "avatar": [4, 16, 11, -1]  // [skinColor, eyes, mouth, special]
}]
```

### Step 4: Server Response
Server sends **Packet ID 10 (Lobby Data)** with all lobby information, or a `joinerr` packet if rejected.

### Join Error Codes
| Code | Reason |
|---|---|
| 1 | Room not found |
| 2 | Room is full |
| 3 | Player on kick cooldown |
| 4 | Player is banned from room |
| 5 | Joining rooms too quickly |
| 100 | Already connected to this room |
| 200 | Too many connections from same IP |
| 300 | Kicked too many times globally |

---

## 4. Network Protocol — WebSocket Packets

All in-game messages use this wrapper format:
```json
["data", { "id": <PACKET_ID>, "data": <PAYLOAD> }]
```

### Complete Packet Reference

| ID | Name | Direction | Purpose |
|---|---|---|---|
| 1 | Player Add | S→C | New player joined the lobby |
| 2 | Player Remove | S→C | Player left/was kicked/banned |
| 3 | Host Kick | C→S | Host force-kicks a player |
| 4 | Host Ban | C→S | Host bans a player (IP-based) |
| 5 | Player Votekick | C↔S | Vote to kick a player |
| 6 | Player Report | C→S | Report a player |
| 7 | Player Mute | C→S | Mute a player (client-side only, telemetry) |
| 8 | Vote | C↔S | Like/dislike current drawing |
| 9 | Update Avatar | S→C | Update a player's avatar (rare) |
| 10 | Lobby Data | S→C | Full lobby state on join |
| 11 | Update Game State | S→C | Game state transition |
| 12 | Update Room Settings | C↔S | Change lobby settings |
| 13 | Reveal Hint | S→C | Reveal a letter in the word |
| 14 | Update Time | S→C | Sync/update the timer |
| 15 | Player Guessed | S→C | A player guessed correctly |
| 16 | Close Word | S→C | A guessed word is close but wrong |
| 17 | Set Owner | S→C | Transfer host after host leaves |
| 18 | Select Word | C→S | Drawer picks their word |
| 19 | Draw | C↔S | Drawing stroke data |
| 20 | Clear Canvas | C↔S | Drawer clears the canvas |
| 21 | Undo | C↔S | Drawer undoes last stroke |
| 22 | Start Game | C→S | Host starts the game |
| 23 | End Game | C→S | Host ends current game |
| 30 | Text/Guess | C↔S | Chat message or guess |
| 31 | Game Start Error | S→C | Cannot start (not enough players, etc.) |
| 32 | Spam Detected | S→C | Player is sending messages too fast |
| 90 | Update Name | S→C | Change a player's display name |

### Key Packet Details

#### Packet 10 — Lobby Data (on join)
```json
{
  "settings": [lang, maxPlayers, drawTime, rounds, wordCount, maxHints, wordMode, useCustomWords],
  "id": "VqHcNen0",
  "type": 0,            // 0=public, 1=private
  "me": 3,              // your user ID in this session
  "owner": 0,           // host's user ID (-1 for public)
  "users": [...],       // array of UserObjects
  "round": 1,
  "state": { "id": 4, "time": 60, "data": { ... } }
}
```

#### Packet 11 — Game State Update
Sent on every state transition:
```json
// Drawer picking word (state 3)
{ "id": 3, "time": 15, "data": { "id": 1, "words": ["cat","dog","house"] } }

// Drawing in progress (state 4)
{ "id": 4, "time": 80, "data": { "id": 1, "word": [3], "hints": [], "drawCommands": [] } }
// NOTE: "word" here is an ARRAY OF WORD LENGTHS for guessers, not the actual word!
// e.g., [3] = one 3-letter word. [5, 3] = two words, 5 letters and 3 letters.

// Round end / scoreboard (state 5)
{ "id": 5, "time": 5, "data": { "reason": 0, "word": "cat", "scores": [100, 200, ...] } }
```

#### Packet 19 — Draw Data
```json
["data", { "id": 19, "data": [[0, 4, 12, 161, 561, 161, 561]] }]
```
The inner array format depends on the tool used:
- **Pencil (tool=0):** `[tool, color, brushSize, startX, startY, endX, endY]`
- **Fill bucket (tool=1):** `[tool, color, x, y]`

X and Y coordinates are **canvas-relative percentages** (likely 0–800 or 0–600 range based on internal canvas size).

---

## 5. Word Hint System — The Underscore Display

This is one of the most important mechanics to replicate precisely.

### How it works

When a drawing round begins, the server sends **Packet ID 11** with state `id: 4`. The `data.word` field for **guessers** is an **array of integers** — each integer is the **character count of each word**.

**Examples:**
- Word is `"cat"` → `data.word = [3]`
- Word is `"hot dog"` → `data.word = [3, 3]`
- Word is `"ice cream"` → `data.word = [3, 5]`
- Word is `"paper plane"` → `data.word = [5, 5]`

### Underscore Rendering Rules

The client renders this as underscores separated by spaces:

**Single word — `[5]` (e.g., "house"):**
```
_ _ _ _ _
```
Each character = one underscore, separated by a space between characters.

**Two-word phrase — `[3, 3]` (e.g., "hot dog"):**
```
_ _ _   _ _ _
```
Characters within a word separated by single space, **words separated by a wider gap** (typically rendered with 2–3 extra spaces or a dedicated gap element).

**General Rule:**
- Between **characters of the same word:** 1 space
- Between **separate words:** visually distinct gap (wider space or explicit separator)
- Number of underscores = number of characters in the word (spaces in the phrase are NOT shown as underscores; they appear as the word-gap)

### Hint Reveal System — Packet 13

As time passes, the server gradually reveals letters. This is controlled by the **Max Hints** setting (0–5 hints per round).

```json
["data", { "id": 13, "data": [[2, "u"]] }]
```

The hint payload is an array of `[position, letter]` pairs:
- `position` = zero-indexed character position in the full word string (ignoring spaces)
- OR it may be a flat index across all characters including the space gap

When received, the client replaces the underscore at that position with the revealed letter.

**Example progression for "house" (`[5]`):**
```
Initial:  _ _ _ _ _
Hint 1:   _ _ u _ _   ← position 2 revealed as 'u'
Hint 2:   _ _ u s _   ← position 3 revealed as 's'
```

### Word Modes

| Mode | ID | Behavior |
|---|---|---|
| Normal | 0 | Drawer picks one word from three options |
| Hidden | 1 | Drawer picks word but word is shown as underscores to the drawer too (they must remember it) |
| Combination | 2 | Drawer picks two words — one from each of two separate lists — combined into a compound prompt |

In **Combination mode**, the word selection UI shows two columns. The client sends `[index1, index2]` in Packet 18 instead of a single index.

---

## 6. Drawing System

### Canvas
- The drawing canvas is an HTML `<canvas>` element.
- The drawer draws in their browser; strokes are sent as Packet 19 to the server, which relays them to all guessers in real time.

### Draw Data Encoding
Every stroke is an array:
```
[tool, color, brushSize, startX, startY, endX, endY]   ← Pencil
[tool, color, x, y]                                     ← Fill bucket
```

### Tools
| Tool ID | Name |
|---|---|
| 0 | Pencil |
| 1 | Fill Bucket |

### Brush Sizes
| ID | Size Label |
|---|---|
| 4 | Extra Small |
| 10 | Small |
| 20 | Medium |
| 32 | Large |
| 40 | Extra Large |

### Color Palette (26 colors)
| ID | Color | ID | Color |
|---|---|---|---|
| 0 | White | 13 | Green-Blue |
| 1 | Black | 14 | Cyan |
| 2 | Light Gray | 15 | Dark Cyan |
| 3 | Dark Gray | 16 | Blue |
| 4 | Red | 17 | Dark Blue |
| 5 | Dark Red | 18 | Magenta |
| 6 | Light Orange | 19 | Dark Magenta |
| 7 | Dark Orange | 20 | Pink |
| 8 | Yellow | 21 | Dark Pink |
| 9 | Dark Yellow | 22 | Bright Peach |
| 10 | Lime | 23 | Peach |
| 11 | Dark Green | 24 | Light Brown |
| 12 | Light Green | 25 | Brown |

### Canvas Synchronization for Late Joiners
When a player joins a game mid-round (state 4), the `Lobby Data` packet includes:
```json
"drawCommands": [ [...], [...], [...] ]
```
This is an **ordered list of every draw command** that the drawer has sent since the round started. The client replays all of them in order to reconstruct the current canvas state. This is the key mechanism that keeps late joiners in sync.

### Undo (Packet 21)
```json
["data", { "id": 21, "data": 3 }]
```
The `data` value is the **index of the last draw command array** sent in Packet 19 to remove. If undoing makes the canvas empty, Packet 20 (Clear Canvas) is sent instead. This means the server keeps a history of draw command indices for undo purposes.

---

## 7. Game State Machine

The game progresses through these states (StateId):

```
0 ─ Waiting for Players
1 ─ Game Starting (countdown)
2 ─ Round X announcement
3 ─ Drawer is picking a word (15 second timer)
4 ─ Drawing in progress (configurable timer)
5 ─ Scoreboard for last drawing
6 ─ Final game results
7 ─ Private lobby setup screen
```

### State Transitions
```
[Host starts game] → State 1 (countdown)
                   → State 2 (round announcement)
                   → State 3 (word selection for drawer 1)
                   → State 4 (drawing phase)
                   → [Everyone guesses OR timer expires] → State 5 (scoreboard)
                   → [Next drawer's turn] → State 3 (word selection for drawer 2)
                   → State 4 → State 5 → ...
                   → [All players drew in this round] → State 2 (next round)
                   → ... [After all rounds] → State 6 (final results)
                   → State 7 (back to lobby) OR game ends
```

### Draw Result Reasons (Packet 15 / State 5)
| ID | Reason |
|---|---|
| 0 | Everyone guessed correctly |
| 1 | Time ran out |
| 2 | Drawer disconnected |

---

## 8. Scoring System

### Guesser Points
Points are awarded based on **how quickly** a player guesses relative to the total round time:

**Formula (estimated):**
```
points = floor(MAX_POINTS * (timeRemaining / totalTime))
```
Where `MAX_POINTS` is approximately 300–500. The faster you guess, the more points you earn.

### Drawer Points
The drawer earns points based on **how many players guessed correctly**:
```
drawerPoints = correctGuesses * pointsPerCorrectGuess
```
If nobody guesses, the drawer earns zero points. If everyone guesses, the drawer earns maximum points.

### Time Adjustment (Packet 14)
When someone correctly guesses the word, the server sends Packet 14 to reduce the remaining time. This prevents other players from having the full remaining time to also guess (since the word difficulty is now partially revealed through the fact that someone got it).

### Score Updates
After each drawing phase, Packet 11 (State 5) includes a `scores` array with the new cumulative score for every player in lobby order.

---

## 9. Room & Lobby System

### Public Rooms
- Players join a random room that has space.
- The server assigns players to rooms automatically.
- No host; voting/moderation is limited.
- `owner` field in Lobby Data is `-1`.

### Private Rooms
- Created by sending `create: 1` in the login packet.
- The creator becomes the host (`owner`).
- A unique lobby code (8 alphanumeric characters, e.g., `VqHcNen0`) is generated.
- Others join via `skribbl.io/?VqHcNen0` or by entering the code.
- Host can kick, ban, change settings, and start/end games.

### Lobby Settings (Packet 12)
| Setting ID | Name | Range | Default |
|---|---|---|---|
| 0 | Language | 0–27 | 0 (English) |
| 1 | Max Players | 2–20 | varies |
| 2 | Draw Time | 15–240 seconds | 80 |
| 3 | Max Rounds | 2–10 | 3 |
| 4 | Word Count | 1–5 | 3 |
| 5 | Max Hints | 0–5 | 2 |
| 6 | Word Mode | 0=Normal, 1=Hidden, 2=Combination | 0 |
| 7 | Use Custom Words | 0 or 1 | 0 |

### Host Transfer (Packet 17)
When the host disconnects, the server automatically assigns a new host from the remaining players and sends Packet 17 with the new owner's user ID.

### Custom Word Lists (Packet 22)
When the host starts the game with `useCustomWords = 1`, the start game packet includes a string of custom words. These replace or supplement the built-in word list.

---

## 10. Chat & Guess System

### How Guessing Works
- All players type in a shared chat box (Packet 30).
- The server **intercepts every message** and checks if it matches the current word.
- If correct: server sends Packet 15 (Player Guessed) to everyone, and Packet 14 to reduce time.
- If close but wrong: server sends Packet 16 (Close Word) only to the guesser.
- Incorrect guesses: server broadcasts the message to everyone as a normal chat message (Packet 30 S→C).

### Close Word (Packet 16)
```json
["data", { "id": 16, "data": "housr" }]
```
The client typically shows a "You're close!" toast notification when this packet is received.

### Correct Guess Privacy
When a player guesses correctly:
- **The correct guesser** receives Packet 15 with both their `id` AND the `word` field (so they know they got it right and see the word).
- **Everyone else** receives Packet 15 with only the `id` (so they know that person guessed but the word is NOT revealed to them yet).
- The correct guesser's subsequent chat messages are **hidden** from other guessers (they can communicate via a separate channel visible only to other correct guessers and the drawer).

### Spam Protection
If a client sends too many chat messages in a short time, the server sends Packet 32 (Spam Detected) and ignores their messages temporarily.

---

## 11. Moderation System

### Host Controls
| Action | Packet | Scope |
|---|---|---|
| Kick | Packet 3 | Removes player; they can rejoin after cooldown |
| Ban | Packet 4 | Removes player by IP; they cannot rejoin the same lobby |

### Votekick (Packet 5)
Any player can initiate a votekick. The server broadcasts the current vote count and required votes to all players:
```json
["data", { "id": 5, "data": [voterId, targetId, currentVotes, requiredVotes] }]
```
When required votes are reached, the player is kicked.

### Report System (Packet 6)
Players can report others. Report reasons use bitfield encoding:
| Bit | Reason |
|---|---|
| 1 << 0 | Inappropriate Messages/Drawings |
| 1 << 1 | Spam |
| 1 << 2 | Botting/Cheating |

Multiple reasons combined: e.g., spam + cheating = `(1<<1) | (1<<2) = 6`

---

## 12. Avatar & Customization System

Each player's avatar is an array of 4 integers:
```
[skinColor, eyes, mouth, special]
```

### Skin Colors (26 options, IDs 0–25)
From red, orange, yellow through various patterns including striped variants.

### Specials (Cosmetic accessories)
Specials are cosmetic items displayed above the avatar. Default is `-1` (none). Others include party hats, halo, bunny ears, top hat, Santa hat, etc. Some are developer-only gifts.

### User Flags
The `flags` field in UserObject uses bitfield encoding:
- `1 << 4` = Admin

---

## 13. Word List & Word Modes

### Built-in Word List
skribbl.io ships with thousands of English words across many categories: animals, famous people, places, objects, actions, food, technology, pop culture, games, and abstract concepts. Some examples:
- Simple nouns: `cat`, `house`, `tree`
- Multi-word phrases: `hot dog`, `ice cream`, `paper plane`, `rubber band`
- Famous people: `Barack Obama`, `Elon Musk`, `Bob Ross`
- Pop culture: `SpongeBob`, `Harry Potter`, `Minecraft`, `Among Us`
- Abstract: `capitalism`, `imagination`, `introvert`

The language setting (0–27 languages) switches to a locale-specific word list.

### Custom Words
In private lobbies, hosts can provide their own word list. When `useCustomWords = 1`, the host's custom words either supplement or replace the default list.

---

## 14. Infrastructure Stack

### Frontend
- Pure HTML/CSS/JavaScript (no heavy frontend framework)
- HTML5 Canvas API for drawing
- Socket.io client library for WebSocket communication
- Runs in any modern browser — no installation required

### Backend
- **Runtime:** Node.js
- **HTTP Framework:** Express.js
- **Real-time:** Socket.io
- **Transport:** WebSocket (with polling fallback)
- **Multi-server:** Multiple game server instances, each running on a unique subdomain + port (e.g., `server3.skribbl.io:5006`)
- **Matchmaking:** Main site `/play` endpoint acts as dispatcher, routing players to appropriate server instances

### Server Architecture (Inferred)
```
[Browser] ──HTTPS──► [Main Server: skribbl.io]
                            │
                     POST /play (lang or lobbyId)
                            │
                      Returns server URI
                            │
[Browser] ──WSS────► [Game Server N: serverN.skribbl.io:PORT]
                            │
                      Socket.io connection
                            │
                      Game logic, lobby management,
                      packet routing, word selection,
                      score calculation
```

### Key Technical Characteristics
- **Stateful sessions:** Each game server maintains full in-memory state for all lobbies it hosts.
- **No persistent database required for gameplay** (scores, words, draw commands are all in-memory per session).
- **Horizontal scaling:** Add more game server instances; the main site routes new players to servers with available capacity.
- **Canvas state is event-sourced:** The `drawCommands` array is the source of truth — the canvas is a projection of this log.

---

## 15. xcribbell Clone Blueprint

### Core Components to Build

#### A. Server (Node.js + Socket.io)
```
/server
  index.js               ← Express + Socket.io setup
  matchmaker.js          ← POST /play, assigns rooms, returns WS URL
  gameServer.js          ← Core game logic
  lobby.js               ← Lobby state, player management
  gameLoop.js            ← Round timer, state machine
  wordManager.js         ← Word list, hint reveal logic
  scoringEngine.js       ← Points calculation
  packetHandlers/
    draw.js
    guess.js
    moderation.js
    settings.js
```

#### B. Client (HTML + Vanilla JS or React)
```
/client
  index.html
  game.js                ← Socket.io client, event handlers
  canvas.js              ← Drawing tools, stroke encoding/replay
  hintDisplay.js         ← Underscore rendering, hint reveals
  chat.js                ← Chat UI, guess submission
  lobby.js               ← Lobby setup, player list
  avatar.js              ← Avatar builder
  scoreboard.js          ← Score display
```

### Underscore Hint Display — Implementation Guide

This is critical to get right for xcribbell. Here is the exact rendering logic:

**Data received from server (for guessers):**
```json
{ "word": [5, 3], "hints": [] }
```
This means: 2 words, first has 5 characters, second has 3 characters.

**Rendering algorithm:**
```javascript
function renderWordHint(wordLengths, revealedHints) {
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
    // position is zero-indexed across all characters (ignoring spaces)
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
    return `<span class="char-slot">${slot.letter}</span>`;
  }).join('<span class="char-gap"> </span>');
}
```

**CSS for proper spacing:**
```css
.char-slot {
  display: inline-block;
  min-width: 18px;
  text-align: center;
  border-bottom: 2px solid #333;
  margin: 0 2px;
  font-size: 1.4rem;
  font-weight: bold;
}
.word-gap {
  display: inline-block;
  width: 20px; /* Extra gap between words */
}
.char-gap {
  display: inline-block;
  width: 4px;
}
```

**What it renders for `[3, 5]` (e.g., "hot house"):**
```
_ _ _   _ _ _ _ _
      ↑
  word gap (wider)
```

### Packet System for xcribbell
Use the same numeric packet ID scheme. Wrap everything as:
```javascript
socket.emit('data', { id: PACKET_ID, data: PAYLOAD });
socket.on('data', ({ id, data }) => handlers[id]?.(data));
```

### Canvas Draw Command Storage
```javascript
// Server-side per round
const drawHistory = [];

socket.on('data', ({ id, data }) => {
  if (id === 19) { // Draw
    drawHistory.push(...data); // store each stroke
    socket.to(lobbyId).emit('data', { id: 19, data });
  }
  if (id === 21) { // Undo
    const index = data;
    drawHistory.splice(index, 1); // remove that stroke
    socket.to(lobbyId).emit('data', { id: 21, data });
  }
  if (id === 20) { // Clear
    drawHistory.length = 0;
    socket.to(lobbyId).emit('data', { id: 20 });
  }
});

// When new player joins mid-round:
socket.emit('data', {
  id: 10,
  data: {
    ...lobbyData,
    state: {
      id: 4,
      data: {
        drawCommands: drawHistory, // Full replay history
        word: currentWordLengths,
        hints: revealedHints,
      }
    }
  }
});
```

### Hint Reveal Timer Logic
```javascript
function scheduleHints(word, maxHints, totalTime) {
  const hiddenPositions = [...word.replace(/ /g, '')].map((_, i) => i);
  shuffleArray(hiddenPositions);
  const hintPositions = hiddenPositions.slice(0, maxHints);

  hintPositions.forEach((pos, i) => {
    const delay = ((i + 1) / (maxHints + 1)) * totalTime * 1000;
    setTimeout(() => {
      const letter = word.replace(/ /g, '')[pos];
      io.to(lobbyId).emit('data', { id: 13, data: [[pos, letter]] });
    }, delay);
  });
}
```

### Scoring Formula (Recommended for xcribbell)
```javascript
function calculateGuesserPoints(timeRemaining, totalTime, guessOrder) {
  const timeBonus = Math.floor(500 * (timeRemaining / totalTime));
  const orderPenalty = guessOrder * 10; // slight penalty for guessing later
  return Math.max(50, timeBonus - orderPenalty);
}

function calculateDrawerPoints(correctGuesses, totalGuessers) {
  return correctGuesses * Math.floor(300 / totalGuessers);
}
```

### State Machine Implementation
```javascript
const GameState = {
  WAITING: 0,
  STARTING: 1,
  ROUND_ANNOUNCE: 2,
  WORD_SELECT: 3,
  DRAWING: 4,
  SCOREBOARD: 5,
  FINAL_RESULTS: 6,
  LOBBY: 7,
};

async function runGameLoop(lobby) {
  for (let round = 1; round <= lobby.settings.rounds; round++) {
    broadcast(lobby, 11, { id: GameState.ROUND_ANNOUNCE, time: 3, data: round });
    await wait(3000);

    for (const drawer of lobby.players) {
      broadcast(lobby, 11, {
        id: GameState.WORD_SELECT,
        time: 15,
        data: { id: drawer.id, words: pickRandomWords(3) }
      });

      const chosenWord = await waitForWordSelection(drawer, 15000);
      drawHistory = [];
      revealedHints = [];

      broadcast(lobby, 11, {
        id: GameState.DRAWING,
        time: lobby.settings.drawTime,
        data: {
          id: drawer.id,
          word: wordToLengths(chosenWord),  // e.g., [3, 5]
          hints: [],
          drawCommands: []
        }
      });

      scheduleHints(chosenWord, lobby.settings.maxHints, lobby.settings.drawTime);
      await runDrawingPhase(lobby, drawer, chosenWord);

      broadcast(lobby, 11, {
        id: GameState.SCOREBOARD,
        time: 5,
        data: { reason: drawEndReason, word: chosenWord, scores: getScores(lobby) }
      });
      await wait(5000);
    }
  }

  broadcast(lobby, 11, { id: GameState.FINAL_RESULTS, time: 10, data: [] });
}

function wordToLengths(word) {
  return word.split(' ').map(w => w.length);
}
```

### xcribbell-Specific Enhancements to Consider
- **Emoji reactions** — players can react to drawings with emoji during play
- **Custom canvas size** — larger canvas than skribbl.io's default
- **Drawing replay** — after each round, replay the drawing as an animation
- **Team mode** — teams of 2–3 players share drawing turns
- **Timed custom words** — rotating themed word packs
- **Spectator mode** — join as watcher without participating
- **Round history** — view past rounds' drawings after the game
- **Avatar frames/badges** — unlock cosmetics for streaks, wins
- **Room password** — optional password for private lobbies
- **Kick voting threshold** — configurable (e.g., majority vs. unanimous)

---

*This knowledge base is based on reverse-engineered analysis of skribbl.io's publicly observable behavior and protocol. The xcribbell implementation should be independently developed and may not replicate skribbl.io's exact implementation details.*
