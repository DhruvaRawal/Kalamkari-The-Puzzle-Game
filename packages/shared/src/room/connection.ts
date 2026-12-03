import { parseClientMessage, type ServerMessage } from '../protocol/messages';
import { isRoomError, type Connection, type Member, type Room, type RoomError } from './Room';

/** Where a connection looks up rooms: a RoomManager, or anything shaped like one. */
export interface RoomDirectory {
  create(): Room;
  get(code: string): Room | undefined;
}

export interface ConnectionHandler {
  /** One raw text frame from the client. */
  message(raw: string): void;
  /** The socket closed. */
  close(): void;
}

const RATE_PER_SEC = 25;

/**
 * One client socket: rate-limits and validates its messages and routes them to rooms. Every host
 * uses it (the Node WebSocket server, and a phone hosting a LAN game), so they behave identically.
 * `send` must drop the message quietly if the socket is no longer open.
 */
export function handleConnection(rooms: RoomDirectory, send: (msg: ServerMessage) => void, clock: () => number = Date.now): ConnectionHandler {
  let room: Room | null = null;
  let memberId: string | null = null;
  let tokens = RATE_PER_SEC;
  let lastRefill = clock();

  const conn: Connection = { send };
  const fail = (code: string, message: string, reqId?: number) => send({ t: 'error', code, message, reqId });
  const bind = (r: Room, result: Member | RoomError) => {
    if (isRoomError(result)) return fail(result.code, result.message);
    if (room && memberId && room !== r) room.leave(memberId);
    room = r;
    memberId = result.id;
  };

  return {
    message(raw: string) {
      const now = clock();
      tokens = Math.min(RATE_PER_SEC, tokens + ((now - lastRefill) / 1000) * RATE_PER_SEC);
      lastRefill = now;
      if (tokens < 1) return fail('RATE_LIMITED', 'Slow down a little.');
      tokens -= 1;

      const msg = parseClientMessage(raw);
      if (!msg) return fail('BAD_MESSAGE', 'Malformed message.');

      switch (msg.t) {
        case 'ping':
          return send({ t: 'pong', serverNow: now });
        case 'create': {
          const r = rooms.create();
          const joined = r.join(msg.name, conn);
          bind(r, joined);
          if (memberId && msg.settings) r.updateSettings(memberId, msg.settings);
          return;
        }
        case 'join': {
          const r = rooms.get(msg.code);
          if (!r) return fail('ROOM_NOT_FOUND', `No room with code ${msg.code}.`);
          return bind(r, r.join(msg.name, conn));
        }
        case 'resume': {
          const r = rooms.get(msg.code);
          if (!r) return fail('ROOM_NOT_FOUND', 'That room has closed.');
          return bind(r, r.resume(msg.token, conn));
        }
      }

      if (!room || !memberId) return fail('NOT_IN_ROOM', 'Join a room first.');
      switch (msg.t) {
        case 'settings': {
          const e = room.updateSettings(memberId, msg.settings);
          return e ? fail(e.code, e.message) : undefined;
        }
        case 'start': {
          const e = room.start(memberId);
          return e ? fail(e.code, e.message) : undefined;
        }
        case 'addBot':
        case 'removeBot':
        case 'botLevel': {
          const e =
            msg.t === 'addBot'
              ? room.addBot(memberId)
              : msg.t === 'removeBot'
                ? room.removeBot(memberId, msg.id)
                : room.setBotLevel(memberId, msg.id, msg.level);
          return e ? fail(e.code, e.message) : undefined;
        }
        case 'leave':
          room.leave(memberId);
          room = null;
          memberId = null;
          return;
        case 'action':
          return room.act(memberId, msg.action, msg.reqId);
      }
    },
    close() {
      if (room && memberId) room.detach(memberId, conn);
    },
  };
}
