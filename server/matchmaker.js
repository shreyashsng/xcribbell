import { Lobbies, getOrCreateLobby } from './lobby.js';

export function matchmaker(req, res) {
  let body = '';
  req.on('data', chunk => {
    body += chunk.toString();
  });
  req.on('end', () => {
    try {
      // Basic URL encoded parsing
      const params = new URLSearchParams(body);
      const isCreate = params.get('create') === '1';
      let roomId = params.get('id');

      if (isCreate) {
        // Generate random 4-char uppercase alphanumeric string
        roomId = Math.random().toString(36).substring(2, 6).toUpperCase();
        getOrCreateLobby(roomId); // Pre-create it
      } else if (roomId) {
        roomId = roomId.toUpperCase();
        if (!Lobbies.has(roomId)) {
          // If room doesn't exist
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          return res.end('Room not found');
        }
      } else {
        res.writeHead(400);
        return res.end('Bad Request');
      }

      // Determine host dynamically (crucial for deployment)
      const host = req.headers.host || 'localhost:5006';
      const isSecure = req.headers['x-forwarded-proto'] === 'https';
      const wsProtocol = isSecure ? 'wss' : 'ws';
      const serverUri = `${wsProtocol}://${host}/?id=${roomId}`;

      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(serverUri);
    } catch (e) {
      res.writeHead(400);
      res.end();
    }
  });
}
