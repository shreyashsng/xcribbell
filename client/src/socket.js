import { Packets } from 'shared';

export class SocketClient {
  constructor() {
    this.ws = null;
    this.onMessage = null;
    this.onClose = null;
  }

  async connect(playerName, roomId) {
    // Generate Room ID if none provided
    const isCreate = !roomId || roomId.trim() === '';
    
    // Determine backend URL dynamically
    let serverUrl = import.meta.env.VITE_SERVER_URL;
    if (!serverUrl) {
      if (window.location.port === '5173') {
        serverUrl = 'http://localhost:5006';
      } else {
        serverUrl = window.location.origin;
      }
    }
    
    try {
      // Hit matchmaker POST /play
      const res = await fetch(`${serverUrl}/play`, {
        method: 'POST',
        body: isCreate ? 'create=1' : `id=${encodeURIComponent(roomId)}`
      });

      if (!res.ok) {
        throw new Error(await res.text() || 'Failed to connect');
      }

      const serverUri = await res.text();
      // Connect WS
      const url = new URL(serverUri);
      url.searchParams.set('name', playerName);

      return new Promise((resolve, reject) => {
        this.ws = new WebSocket(url.toString());
        this.ws.onopen = () => resolve(true);
        this.ws.onerror = (e) => reject(e);
        this.ws.onclose = () => {
          if (this.onClose) this.onClose();
        };
        this.ws.onmessage = (event) => {
          try {
            const packet = JSON.parse(event.data);
            if (this.onMessage) this.onMessage(packet);
          } catch (err) {
            console.error('Failed to parse message', err);
          }
        };
      });

    } catch (err) {
      console.error(err);
      alert(err.message);
      return false;
    }
  }

  send(id, data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ id, data }));
    }
  }
}
