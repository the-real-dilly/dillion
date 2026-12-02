import type { BattleSnapshot, LeaderEntry } from '../engine/types';

export type NetStatus = 'disconnected' | 'connecting' | 'connected' | 'queued' | 'hosting' | 'in_match';

export interface RustClientCallbacks {
  onStatus: (status: NetStatus, detail?: string) => void;
  onOnlineCount: (count: number) => void;
  onRoomCode: (code: string | null) => void;
  onMatchStart: (room: string, side: 0 | 1, opponent: string) => void;
  onSnapshot: (snap: BattleSnapshot) => void;
  onCardPlayed: (side: 0 | 1, card: string, x: number, y: number) => void;
  onEmote: (side: 0 | 1, emote: string) => void;
  onAbility?: (side: 0 | 1, card: string) => void;
  onMatchOver: (winner: 0 | 1 | null, crowns: [number, number], reason?: string) => void;
  onLeaderboard: (players: LeaderEntry[]) => void;
  onError: (msg: string) => void;
  onPing: (ms: number) => void;
}

export class RustMultiplayerClient {
  private ws: WebSocket | null = null;
  private cb: RustClientCallbacks;
  private pingTimer: number | null = null;
  private pingSentAt = 0;

  constructor(cb: RustClientCallbacks) {
    this.cb = cb;
  }

  public connect(url: string): void {
    this.disconnect();
    this.cb.onStatus('connecting', url);
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.cb.onStatus('connected', url);
        this.send({ type: 'leaderboard' });
        this.pingSentAt = performance.now();
        this.send({ type: 'ping' });
        if (this.pingTimer) window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.pingSentAt = performance.now();
            this.send({ type: 'ping' });
          }
        }, 5000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          switch (msg.type) {
            case 'welcome':
              if (typeof msg.online === 'number') this.cb.onOnlineCount(msg.online);
              break;
            case 'pong':
              this.cb.onPing(Math.max(1, Math.round(performance.now() - this.pingSentAt)));
              break;
            case 'queued':
              this.cb.onStatus('queued', 'Searching for rival Roman Legate…');
              break;
            case 'queue_cancelled':
              this.cb.onStatus('connected');
              break;
            case 'room_created':
              this.cb.onRoomCode(msg.code || null);
              this.cb.onStatus('hosting', `Room ${msg.code} waiting for opponent…`);
              break;
            case 'match_start':
              this.cb.onRoomCode(msg.room || null);
              this.cb.onStatus('in_match');
              this.cb.onMatchStart(msg.room, msg.side === 1 ? 1 : 0, msg.opponent || 'Rival');
              break;
            case 'state':
              this.cb.onSnapshot(msg as BattleSnapshot);
              break;
            case 'card_played':
              this.cb.onCardPlayed(msg.side === 1 ? 1 : 0, msg.card, msg.x, msg.y);
              break;
            case 'ability_used':
              this.cb.onAbility?.(msg.side === 1 ? 1 : 0, msg.card);
              break;
            case 'emote':
              this.cb.onEmote(msg.side === 1 ? 1 : 0, msg.emote);
              break;
            case 'match_over':
              this.cb.onStatus('connected');
              this.cb.onRoomCode(null);
              this.cb.onMatchOver(
                msg.winner === 0 ? 0 : msg.winner === 1 ? 1 : null,
                [msg.crowns?.[0] ?? 0, msg.crowns?.[1] ?? 0],
                msg.reason,
              );
              this.send({ type: 'leaderboard' });
              break;
            case 'leaderboard':
              if (Array.isArray(msg.data?.players)) {
                this.cb.onLeaderboard(msg.data.players);
              }
              break;
            case 'error':
              this.cb.onError(msg.message || 'Dilly Cloud error');
              break;
            default:
              break;
          }
        } catch {
          /* ignore malformed frame */
        }
      };

      ws.onerror = () => {
        this.cb.onError('Could not connect to Dilly Cloud right now.');
      };

      ws.onclose = () => {
        if (this.pingTimer) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.cb.onStatus('disconnected');
        this.cb.onRoomCode(null);
      };
    } catch {
      this.cb.onStatus('disconnected');
      this.cb.onError('Could not connect to Dilly Cloud.');
    }
  }

  public disconnect(): void {
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
  }

  public isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  public send(payload: Record<string, unknown>): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public queueMatch(name: string, deck: string[]): void {
    this.send({ type: 'queue', name, deck });
  }

  public cancelQueue(): void {
    this.send({ type: 'cancel_queue' });
  }

  public createRoom(name: string, deck: string[]): void {
    this.send({ type: 'create_room', name, deck });
  }

  public joinRoom(code: string, name: string, deck: string[]): void {
    this.send({ type: 'join_room', code: code.trim().toUpperCase(), name, deck });
  }

  public playCard(slot: number, x: number, y: number): void {
    this.send({ type: 'play_card', slot, x, y });
  }

  public activateAbility(): void {
    this.send({ type: 'ability' });
  }

  public sendEmote(emote: string): void {
    this.send({ type: 'emote', emote });
  }

  public forfeit(): void {
    this.send({ type: 'forfeit' });
  }
}
