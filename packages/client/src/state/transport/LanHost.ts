import { handleConnection, RoomManager, WS_PATH, type ConnectionHandler, type RoomDirectory } from '@kalamkari/shared';
import { lanUrl, type LanBridge } from '../../platform/lan';
import { createStore } from '../store';

export interface LanHosting {
  port: number;
  /** This device's addresses on the local network, for joining by hand. */
  addresses: string[];
}

/** Set while this device hosts a LAN game. */
export const lanHost = createStore<{ hosting: LanHosting | null }>({ hosting: null });

let active: { bridge: LanBridge; rooms: RoomManager; off: () => void } | null = null;

/**
 * Hosts a LAN game on this device: the shell's WebSocket server carries the frames, and a
 * RoomManager running here (the same room code as the Node server) plays the host. The host player
 * connects to it like everyone else, over loopback, so there is no special host path in the game.
 *
 * Returns the URL the host player's own WebSocketTransport should use.
 */
export async function startLanHost(bridge: LanBridge, hostName: string): Promise<string> {
  await stopLanHost();
  const { port, addresses } = await bridge.startServer();
  const rooms = new RoomManager();
  let advertised = false;
  const directory: RoomDirectory = {
    create() {
      const room = rooms.create();
      // Only the first room (the host's own) is announced on the network.
      if (!advertised) {
        advertised = true;
        bridge.advertise({ name: hostName, code: room.code, port }).catch(() => {
          /* discovery is a convenience: players can still join by address */
        });
      }
      return room;
    },
    get: (code) => rooms.get(code),
  };

  const peers = new Map<string, ConnectionHandler>();
  const peer = (id: string) => {
    let handler = peers.get(id);
    if (!handler) {
      handler = handleConnection(directory, (msg) => bridge.send(id, JSON.stringify(msg)));
      peers.set(id, handler);
    }
    return handler;
  };
  const off = bridge.onServerEvent((ev) => {
    if (ev.type === 'open') peer(ev.id);
    else if (ev.type === 'message') peer(ev.id).message(ev.data);
    else {
      peers.get(ev.id)?.close();
      peers.delete(ev.id);
    }
  });

  active = { bridge, rooms, off };
  lanHost.set({ hosting: { port, addresses } });
  return lanUrl('127.0.0.1', port, WS_PATH);
}

/** Ends hosting: everyone connected is dropped and the game stops being announced. */
export async function stopLanHost(): Promise<void> {
  const a = active;
  if (!a) return;
  active = null;
  lanHost.set({ hosting: null });
  a.off();
  a.rooms.dispose();
  await Promise.allSettled([a.bridge.stopAdvertising(), a.bridge.stopServer()]);
}
