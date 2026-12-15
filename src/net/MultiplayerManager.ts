import Peer, { DataConnection } from 'peerjs';
import { CupState } from '../data/recipes';

export type TwoPlayerMode = 'coop' | 'versus';

export type ConnectionState =
  | 'idle'
  | 'hosting'
  | 'joining'
  | 'connected_local'
  | 'connected_webrtc'
  | 'disconnected';

export interface SyncEvent {
  type:
    | 'HELLO'
    | 'START_MATCH'
    | 'ACTION_SYNC'
    | 'CUP_HANDOFF'
    | 'SCORE_UPDATE'
    | 'MATCH_END';
  senderId: string;
  seq: number;
  cupId?: string;
  station?: number;
  ingredient?: string;
  score?: number;
  quota?: number;
  streak?: number;
  perfect?: boolean;
  mode?: TwoPlayerMode;
  role?: 'host' | 'guest';
  baristaId?: string;
  seed?: number;
  recipeId?: string;
  orderId?: string;
  cupState?: CupState;
  winner?: 'host' | 'guest' | 'tie';
}

const ROOM_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_LETTERS[Math.floor(Math.random() * ROOM_LETTERS.length)];
  }
  return code;
}

export function sanitizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
}

export function buildInviteUrl(code: string, mode: TwoPlayerMode): string {
  const url = new URL(window.location.href);
  url.searchParams.set('room', code);
  url.searchParams.set('mode', mode);
  return url.toString();
}

export class MultiplayerManager {
  public readonly peerIdLocal =
    'kw-' + Math.random().toString(36).slice(2, 10);

  private roomCode = '';
  private mode: TwoPlayerMode = 'coop';
  private role: 'host' | 'guest' = 'host';
  private state: ConnectionState = 'idle';

  private bc: BroadcastChannel | null = null;
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;

  private seqOut = 0;
  private readonly seenSeqBySender = new Map<string, number>();

  private onEventCb: ((ev: SyncEvent) => void) | null = null;
  private onStateCb: ((state: ConnectionState, info?: string) => void) | null =
    null;

  public onEvent(cb: (ev: SyncEvent) => void): void {
    this.onEventCb = cb;
  }

  public onStateChange(
    cb: (state: ConnectionState, info?: string) => void
  ): void {
    this.onStateCb = cb;
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public getMode(): TwoPlayerMode {
    return this.mode;
  }

  public getRole(): 'host' | 'guest' {
    return this.role;
  }

  public getConnectionState(): ConnectionState {
    return this.state;
  }

  public isConnected(): boolean {
    return (
      this.state === 'connected_local' || this.state === 'connected_webrtc'
    );
  }

  private setState(state: ConnectionState, info?: string): void {
    this.state = state;
    this.onStateCb?.(state, info);
  }

  public hostRoom(
    code: string,
    mode: TwoPlayerMode,
    baristaId: string
  ): void {
    this.disconnect();
    this.roomCode = sanitizeRoomCode(code) || generateRoomCode();
    this.mode = mode;
    this.role = 'host';
    this.setState('hosting', `Room ${this.roomCode} ready (BroadcastChannel + WebRTC)`);

    this.setupBroadcastChannel();
    this.setupPeerHost(baristaId);
  }

  public joinRoom(
    code: string,
    mode: TwoPlayerMode,
    baristaId: string
  ): void {
    const clean = sanitizeRoomCode(code);
    if (clean.length !== 4) return;
    this.disconnect();
    this.roomCode = clean;
    this.mode = mode;
    this.role = 'guest';
    this.setState('joining', `Joining room ${this.roomCode}...`);

    this.setupBroadcastChannel();
    // Immediately announce presence via BroadcastChannel for instant local 2-tab play
    this.send({
      type: 'HELLO',
      mode: this.mode,
      role: 'guest',
      baristaId
    });

    this.setupPeerGuest(baristaId);
  }

  public send(
    payload: Omit<SyncEvent, 'senderId' | 'seq'>
  ): void {
    const event: SyncEvent = {
      ...payload,
      senderId: this.peerIdLocal,
      seq: ++this.seqOut
    };

    if (this.bc) {
      try {
        this.bc.postMessage(event);
      } catch {
        // Ignore closed channel
      }
    }

    if (this.conn && this.conn.open) {
      try {
        this.conn.send(event);
      } catch {
        // Ignore transient WebRTC send errors
      }
    }
  }

  public disconnect(): void {
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // ignore
      }
      this.bc = null;
    }
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.seenSeqBySender.clear();
    this.setState('idle');
  }

  private setupBroadcastChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    this.bc = new BroadcastChannel(`kwench-room-${this.roomCode}`);
    this.bc.onmessage = (msg) => {
      const ev = msg.data as SyncEvent | undefined;
      if (!ev || typeof ev.type !== 'string') return;
      this.handleIncoming(ev, 'local');
    };
  }

  private setupPeerHost(baristaId: string): void {
    const peerId = `kwench-sa-room-${this.roomCode}`;
    try {
      const peer = new Peer(peerId, { debug: 0 });
      this.peer = peer;

      peer.on('connection', (connection) => {
        this.conn = connection;
        connection.on('open', () => {
          this.setState('connected_webrtc', `WebRTC connected (${this.roomCode})`);
          this.send({
            type: 'HELLO',
            mode: this.mode,
            role: 'host',
            baristaId
          });
        });
        connection.on('data', (data) => {
          this.handleIncoming(data as SyncEvent, 'webrtc');
        });
        connection.on('close', () => {
          if (this.state === 'connected_webrtc') {
            this.setState('disconnected', 'Peer disconnected');
          }
        });
      });

      peer.on('error', () => {
        // PeerJS cloud broker unreachable or ID taken: stay seamlessly on BroadcastChannel!
      });
    } catch {
      // BroadcastChannel remains active
    }
  }

  private setupPeerGuest(baristaId: string): void {
    const hostId = `kwench-sa-room-${this.roomCode}`;
    try {
      const peer = new Peer({ debug: 0 });
      this.peer = peer;
      peer.on('open', () => {
        try {
          const connection = peer.connect(hostId, { reliable: true });
          this.conn = connection;
          connection.on('open', () => {
            this.setState('connected_webrtc', `WebRTC connected (${this.roomCode})`);
            this.send({
              type: 'HELLO',
              mode: this.mode,
              role: 'guest',
              baristaId
            });
          });
          connection.on('data', (data) => {
            this.handleIncoming(data as SyncEvent, 'webrtc');
          });
          connection.on('close', () => {
            if (this.state === 'connected_webrtc') {
              this.setState('disconnected', 'Host disconnected');
            }
          });
        } catch {
          // BroadcastChannel fallback remains active
        }
      });
      peer.on('error', () => {
        // BroadcastChannel fallback remains active
      });
    } catch {
      // BroadcastChannel fallback remains active
    }
  }

  private handleIncoming(ev: SyncEvent, via: 'local' | 'webrtc'): void {
    if (!ev || ev.senderId === this.peerIdLocal) return;

    const lastSeq = this.seenSeqBySender.get(ev.senderId) ?? -1;
    if (ev.seq <= lastSeq) return;
    this.seenSeqBySender.set(ev.senderId, ev.seq);

    if (via === 'webrtc') {
      this.setState('connected_webrtc', `WebRTC live (${this.roomCode})`);
    } else if (this.state !== 'connected_webrtc') {
      this.setState('connected_local', `Local Tab Sync (${this.roomCode})`);
    }

    if (ev.type === 'HELLO' && this.role === 'host' && ev.role === 'guest') {
      // Reply so the guest tab immediately sees host connection state too
      this.send({
        type: 'HELLO',
        mode: this.mode,
        role: 'host'
      });
    }

    this.onEventCb?.(ev);
  }
}
