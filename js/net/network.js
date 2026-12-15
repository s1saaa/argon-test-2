// МУЛТИПЛЕЪР
// Сега: PeerJS (WebRTC, директна връзка очила ↔ телефон).
// VR очилата са „домакин“ с 4-буквен код. Телефоните се свързват към него.
//
// heyVR Arena: когато се интегрира SDK-то на heyVR, направи клас със същите методи
// (start / send / broadcast / onMessage / onClientsChanged) и го ползвай вместо HostNetwork.
// PeerJS остава като резервен вариант (fallback), както е по изискване.
import { Peer } from 'peerjs';

const PREFIX = 'argon-viking-v1-';
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
const makeCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

export class HostNetwork {
  constructor() {
    this.clients = new Map();
    this.onMessage = () => {};
    this.onClientsChanged = () => {};
  }

  start() {
    return new Promise((resolve, reject) => {
      const attempt = (n) => {
        const code = makeCode();
        const peer = new Peer(PREFIX + code);
        peer.on('open', () => {
          this.peer = peer;
          this.code = code;
          resolve(code);
        });
        peer.on('error', (err) => {
          if (err.type === 'unavailable-id' && n < 5) { peer.destroy(); attempt(n + 1); }
          else if (!this.peer) reject(err);
          else console.warn('[мрежа]', err);
        });
        peer.on('connection', (conn) => this._accept(conn));
      };
      attempt(0);
    });
  }

  _accept(conn) {
    const client = { conn, role: null, name: '' }; // ролята се задава от играта (една на човек)
    conn.on('open', () => this.clients.set(conn.peer, client));
    conn.on('data', (d) => this.onMessage(client, d));
    conn.on('close', () => {
      this.clients.delete(conn.peer);
      this.onClientsChanged();
    });
  }

  send(client, msg) { if (client.conn.open) client.conn.send(msg); }
  broadcast(msg) { for (const c of this.clients.values()) this.send(c, msg); }
}

export class PhoneNetwork {
  connect(code) {
    return new Promise((resolve, reject) => {
      const peer = new Peer();
      const timer = setTimeout(() => reject(new Error('timeout')), 12000);
      this.peer = peer;
      peer.on('error', (e) => { clearTimeout(timer); reject(e); });
      peer.on('open', () => {
        const conn = peer.connect(PREFIX + code.toUpperCase(), { reliable: true });
        conn.on('open', () => { clearTimeout(timer); this.conn = conn; resolve(); });
        conn.on('data', (d) => this.onMessage?.(d));
        conn.on('close', () => this.onClose?.());
      });
    });
  }
  send(msg) { if (this.conn?.open) this.conn.send(msg); }
}
