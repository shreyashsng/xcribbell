export const GameState = {
  WAITING: 0,
  STARTING: 1,
  ROUND_ANNOUNCE: 2,
  WORD_SELECT: 3,
  DRAWING: 4,
  SCOREBOARD: 5,
  FINAL_RESULTS: 6,
  LOBBY: 7,
};

export const Packets = {
  S2C_PLAYER_ADD: 1,
  S2C_PLAYER_REMOVE: 2,
  C2S_HOST_KICK: 3,
  C2S_HOST_BAN: 4,
  C2S_VOTEKICK: 5,
  C2S_REPORT: 6,
  C2S_MUTE: 7,
  C2S_VOTE_DRAWING: 8,
  S2C_LOBBY_DATA: 10,
  S2C_STATE_UPDATE: 11,
  C2S_UPDATE_SETTINGS: 12,
  S2C_REVEAL_HINT: 13,
  S2C_UPDATE_TIME: 14,
  S2C_PLAYER_GUESSED: 15,
  S2C_CLOSE_WORD: 16,
  S2C_SET_OWNER: 17,
  C2S_SELECT_WORD: 18,
  C2S_DRAW: 19,
  C2S_CLEAR_CANVAS: 20,
  C2S_UNDO: 21,
  C2S_START_GAME: 22,
  C2S_END_GAME: 23,
  C2S_CHAT: 30,
};

export const Tools = {
  PENCIL: 0,
  FILL_BUCKET: 1,
};

export const Colors = [
  '#ffffff', // 0: White
  '#000000', // 1: Black
  '#c1c1c1', // 2: Light Gray
  '#4c4c4c', // 3: Dark Gray
  '#ef130b', // 4: Red
  '#740b07', // 5: Dark Red
  '#ff7100', // 6: Light Orange
  '#c23800', // 7: Dark Orange
  '#ffe400', // 8: Yellow
  '#e8a200', // 9: Dark Yellow
  '#00cc00', // 10: Lime
  '#005510', // 11: Dark Green
  '#00b2ff', // 12: Light Blue
  '#231fd3', // 13: Blue
  '#a300ba', // 14: Magenta
  '#d37caa', // 15: Pink
  '#a0522d', // 16: Brown
];
