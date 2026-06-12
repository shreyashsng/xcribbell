import { WebSocketServer } from 'ws';
import http from 'http';
import url from 'url';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { matchmaker } from './matchmaker.js';
import { handleDraw, handleClear, handleUndo } from './packetHandlers/draw.js';
import { handleGuess, handleChat } from './packetHandlers/guess.js';
import { getOrCreateLobby } from './lobby.js';
import { Packets } from 'shared';

const PORT = process.env.PORT || 5006;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, '../client/dist');

// Serve static build files helper (production)
function serveStaticFile(reqPath, res) {
  let filePath = path.join(DIST_DIR, reqPath === '/' ? 'index.html' : reqPath);

  // Safe path traversal check
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      // Fallback to index.html for SPA router support
      filePath = path.join(DIST_DIR, 'index.html');
    }

    fs.stat(filePath, (error, finalStats) => {
      if (error || !finalStats.isFile()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const mimeTypes = {
        '.html': 'text/html',
        '.css': 'text/css',
        '.js': 'text/javascript',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.svg': 'image/svg+xml',
        '.ico': 'image/x-icon',
        '.json': 'application/json'
      };
      const contentType = mimeTypes[ext] || 'application/octet-stream';

      fs.readFile(filePath, (readError, content) => {
        if (readError) {
          res.writeHead(500);
          res.end('Error loading resource');
        } else {
          res.writeHead(200, { 'Content-Type': contentType });
          res.end(content, 'utf-8');
        }
      });
    });
  });
}

// CORS support for Matchmaker & Static File Serving
const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = url.parse(req.url);
  const reqPath = parsedUrl.pathname;

  if (req.method === 'POST' && reqPath === '/play') {
    matchmaker(req, res);
  } else if (req.method === 'GET') {
    serveStaticFile(reqPath, res);
  } else {
    res.writeHead(405);
    res.end('Method Not Allowed');
  }
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws, req) => {
  // Parse query
  const parsedUrl = url.parse(req.url, true);
  const roomId = (parsedUrl.query.id || '').toUpperCase();
  const playerName = parsedUrl.query.name || 'Anonymous';

  if (!roomId || roomId.length !== 4) {
    ws.close(1008, 'Invalid Room ID');
    return;
  }

  const lobby = getOrCreateLobby(roomId);
  
  // Assign simple unique ID for this session
  ws.playerId = Math.floor(Math.random() * 1000000);
  ws.playerName = playerName;
  ws.score = 0;
  
  lobby.addPlayer(ws);

  ws.on('message', (message, isBinary) => {
    try {
      const str = message.toString('utf-8');
      const payload = JSON.parse(str);
      const { id, data } = payload;
      
      switch (id) {
        case Packets.C2S_DRAW:
          handleDraw(ws, data);
          break;
        case Packets.C2S_CLEAR_CANVAS:
          handleClear(ws);
          break;
        case Packets.C2S_UNDO:
          handleUndo(ws, data);
          break;
        case Packets.C2S_CHAT:
          handleGuess(ws, data);
          break;
        case Packets.C2S_START_GAME:
          // Host requested start
          lobby.startGame();
          break;
        case Packets.C2S_SELECT_WORD:
          if (lobby.handleWordSelection) {
            lobby.handleWordSelection(ws, data);
          }
          break;
        default:
          console.warn('Unknown packet ID:', id);
      }
    } catch (err) {
      console.error('Error handling message:', err);
    }
  });

  ws.on('close', () => {
    if (ws.lobby) {
      ws.lobby.removePlayer(ws);
    }
  });
});

server.listen(PORT, () => {
  console.log(`xcribbell backend listening to port ${PORT}`);
});
