import type { Server } from 'node:http';
import { handleConnection, MAX_MESSAGE_BYTES, WS_PATH, type RoomManager } from '@kalamkari/shared';
import { WebSocket, WebSocketServer } from 'ws';

/** Maps sockets to room members and routes validated messages to rooms (see handleConnection). */
export function attachWebSockets(server: Server, rooms: RoomManager): WebSocketServer {
  const wss = new WebSocketServer({ server, path: WS_PATH, maxPayload: MAX_MESSAGE_BYTES });

  wss.on('connection', (ws) => {
    const handler = handleConnection(rooms, (msg) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    });
    ws.on('message', (data) => handler.message(String(data)));
    ws.on('close', () => handler.close());
  });

  return wss;
}
