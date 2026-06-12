import { GameState, Packets } from 'shared';

export function handleDraw(ws, data) {
  const lobby = ws.lobby;
  if (lobby && lobby.state.id === GameState.DRAWING && lobby.state.data.id === ws.playerId) {
    if (Array.isArray(data)) {
      if (Array.isArray(data[0])) {
        lobby.drawHistory.push(...data);
      } else {
        lobby.drawHistory.push(data);
      }
    }
    lobby.broadcast({
      id: Packets.C2S_DRAW,
      data
    }, ws);
  }
}

export function handleClear(ws) {
  const lobby = ws.lobby;
  if (lobby && lobby.state.id === GameState.DRAWING && lobby.state.data.id === ws.playerId) {
    lobby.drawHistory = [];
    lobby.broadcast({
      id: Packets.C2S_CLEAR_CANVAS
    });
  }
}

export function handleUndo(ws, data) {
  const lobby = ws.lobby;
  if (lobby && lobby.state.id === GameState.DRAWING && lobby.state.data.id === ws.playerId) {
    lobby.broadcast({
      id: Packets.C2S_UNDO,
      data
    }, ws);
  }
}
