import { GameState, Packets } from 'shared';
import { runGameLoop } from './gameLoop.js';

export class Lobby {
  constructor(id, settings = {}) {
    this.id = id;
    this.settings = {
      lang: 0,
      maxPlayers: 10,
      drawTime: 80,
      rounds: 3,
      wordCount: 3,
      maxHints: 2,
      wordMode: 0,
      useCustomWords: 0,
      ...settings,
    };
    this.players = [];
    this.round = 1;
    this.state = {
      id: GameState.WAITING,
      time: 0,
      data: {}
    };
    this.ownerId = null;
    this.gameLoopActive = false;
    this.drawHistory = [];
    this.currentWord = null;
    this.currentWordLengths = [];
    this.revealedHints = [];
  }

  addPlayer(ws) {
    const player = {
      id: ws.playerId,
      name: ws.playerName,
      score: ws.score,
      avatar: [0, 0, 0, -1] // Default avatar
    };
    this.players.push({ ws, ...player });
    ws.lobby = this;

    if (this.players.length === 1) {
      this.ownerId = player.id;
    }

    // Send LOBBY_DATA (Packet 10) to the new player
    ws.send(JSON.stringify({
      id: Packets.S2C_LOBBY_DATA,
      data: {
        id: this.id,
        me: player.id,
        owner: this.ownerId,
        users: this.players.map(p => ({ id: p.id, name: p.name, score: p.score, avatar: p.avatar })),
        round: this.round,
        state: {
          id: this.state.id,
          time: this.state.time,
          data: {
            ...this.state.data,
            // If drawing, send drawCommands to sync canvas
            drawCommands: this.state.id === GameState.DRAWING ? this.drawHistory : [],
            word: this.currentWordLengths,
            hints: this.revealedHints
          }
        }
      }
    }));

    // Broadcast PLAYER_ADD (Packet 1) to others
    this.broadcast({
      id: Packets.S2C_PLAYER_ADD,
      data: player
    }, ws);
  }

  removePlayer(ws) {
    const idx = this.players.findIndex(p => p.ws === ws);
    if (idx !== -1) {
      const removedPlayer = this.players.splice(idx, 1)[0];
      
      // Broadcast PLAYER_REMOVE (Packet 2)
      this.broadcast({
        id: Packets.S2C_PLAYER_REMOVE,
        data: removedPlayer.id
      });

      // Transfer owner if needed
      if (this.ownerId === removedPlayer.id && this.players.length > 0) {
        this.ownerId = this.players[0].id;
        this.broadcast({
          id: Packets.S2C_SET_OWNER,
          data: this.ownerId
        });
      }

      // If lobby empty, delete it
      if (this.players.length === 0) {
        Lobbies.delete(this.id);
      }
    }
  }

  broadcast(message, excludeWs = null) {
    const payload = JSON.stringify(message);
    for (const player of this.players) {
      if (player.ws !== excludeWs && player.ws.readyState === 1) {
        player.ws.send(payload);
      }
    }
  }

  updateState(stateId, time, data = {}) {
    this.state.id = stateId;
    this.state.time = time;
    this.state.data = data;

    this.broadcast({
      id: Packets.S2C_STATE_UPDATE,
      data: { id: stateId, time, data }
    });
  }

  updateTime(time) {
    this.state.time = time;
    this.broadcast({
      id: Packets.S2C_UPDATE_TIME,
      data: time
    });
  }

  startGame() {
    if (!this.gameLoopActive && this.players.length >= 1) {
      this.gameLoopActive = true;
      runGameLoop(this);
    } else if (this.players.length < 1) {
      // Send error packet if not enough players (Packet 31)
      this.broadcast({ id: 31, data: 0 }); // 0 = not enough players
    }
  }
}

export const Lobbies = new Map();

export function getOrCreateLobby(id) {
  if (!Lobbies.has(id)) {
    Lobbies.set(id, new Lobby(id));
  }
  return Lobbies.get(id);
}
