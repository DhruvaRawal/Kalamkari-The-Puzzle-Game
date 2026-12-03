import { WS_PATH, type LobbyInfo, type PlayerView } from '@kalamkari/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket as WsSocket, WebSocketServer } from 'ws';
import { lanUrl, parseLanAddress, type LanBridge, type LanServerEvent } from '../src/platform/lan';
import { lanHost, startLanHost, stopLanHost } from '../src/state/transport/LanHost';
import type { TransportEvent } from '../src/state/transport/Transport';
import { WebSocketTransport } from '../src/state/transport/WebSocketTransport';

/** Stands in for the Android plugin: a real WebSocket server that hands frames to the page. */
function fakeBridge() {
  let wss: WebSocketServer | null = null;
  const clients = new Map<string, WsSocket>();
  const listeners = new Set<(ev: LanServerEvent) => void>();
  const emit = (ev: LanServerEvent) => listeners.forEach((l) => l(ev));
  const advertised: { name: string; code: string; port: number }[] = [];
  let next = 1;
  const bridge: LanBridge = {
    async startServer() {
      await bridge.stopServer();
      const server = new WebSocketServer({ port: 0 });
      wss = server;
      await new Promise((r) => server.once('listening', r));
      server.on('connection', (ws) => {
        const id = `c${next++}`;
        clients.set(id, ws);
        emit({ type: 'open', id });
        ws.on('message', (data) => emit({ type: 'message', id, data: String(data) }));
        ws.on('close', () => {
          clients.delete(id);
          emit({ type: 'close', id });
        });
      });
      return { port: (server.address() as { port: number }).port, addresses: ['192.168.1.5'] };
    },
    async stopServer() {
      const server = wss;
      wss = null;
      if (!server) return;
      for (const ws of server.clients) ws.terminate();
      await new Promise((r) => server.close(r));
    },
    send(id, text) {
      const ws = clients.get(id);
      if (ws?.readyState === WsSocket.OPEN) ws.send(text);
    },
    onServerEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async advertise(info) {
      advertised.push(info);
    },
    async stopAdvertising() {},
    discover: () => () => {},
  };
  return { bridge, advertised, isRunning: () => wss !== null };
}

/** Records a transport's events and lets a test wait for one. */
function watch(t: WebSocketTransport) {
  const events: TransportEvent[] = [];
  const waiters: { test: (e: TransportEvent) => boolean; done: (e: TransportEvent) => void }[] = [];
  t.subscribe((e) => {
    events.push(e);
    for (const w of [...waiters]) if (w.test(e)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.done(e);
    }
  });
  const until = <E extends TransportEvent>(test: (e: TransportEvent) => e is E, ms = 3000) =>
    new Promise<E>((resolve, reject) => {
      const hit = events.find(test);
      if (hit) return resolve(hit as E);
      const timer = setTimeout(() => reject(new Error('timed out')), ms);
      waiters.push({ test, done: (e) => (clearTimeout(timer), resolve(e as E)) });
    });
  return { events, until };
}

const lobbyWith = (n: number) => (e: TransportEvent): e is { type: 'lobby'; lobby: LobbyInfo } => e.type === 'lobby' && e.lobby.players.length === n;
const isView = (e: TransportEvent): e is { type: 'view'; view: PlayerView; serverNow: number } => e.type === 'view';

afterEach(async () => {
  await stopLanHost();
});

describe('LAN play', () => {
  it('hosts a room on the device, announces it, and lets another phone join and play', async () => {
    const { bridge, advertised, isRunning } = fakeBridge();
    const url = await startLanHost(bridge, 'Asha');
    expect(url).toMatch(/^ws:\/\/127\.0\.0\.1:\d+\/ws$/);
    const { port } = lanHost.get().hosting!;
    expect(lanHost.get().hosting!.addresses).toEqual(['192.168.1.5']);

    const host = new WebSocketTransport(url, () => void stopLanHost());
    const hostEvents = watch(host);
    host.create('Asha', {});
    const { lobby } = await hostEvents.until(lobbyWith(1));
    expect(advertised).toEqual([{ name: 'Asha', code: lobby.code, port }]);

    const guest = new WebSocketTransport(lanUrl('127.0.0.1', port, WS_PATH));
    const guestEvents = watch(guest);
    guest.join(lobby.code, 'Ravi');
    await hostEvents.until(lobbyWith(2));
    await guestEvents.until(lobbyWith(2));

    host.start();
    const hostView = (await hostEvents.until(isView)).view;
    const guestView = (await guestEvents.until(isView)).view;
    const nameOf = (v: PlayerView) => v.players.find((p) => p.id === v.me?.id)?.name;
    expect(nameOf(hostView)).toBe('Asha');
    expect(nameOf(guestView)).toBe('Ravi');
    // Each phone gets its own private view: none of the host's pieces reach the guest.
    const guestJson = JSON.stringify(guestView);
    for (const piece of hostView.me!.hand) expect(guestJson).not.toContain(piece.id);

    // The host leaving ends hosting, and the guest notices.
    host.dispose();
    await guestEvents.until((e): e is TransportEvent => e.type === 'status' && e.status === 'reconnecting');
    expect(isRunning()).toBe(false);
    expect(lanHost.get().hosting).toBeNull();
    guest.dispose();
  });

  it('parses addresses typed by hand', () => {
    expect(parseLanAddress('192.168.1.5')).toEqual({ host: '192.168.1.5', port: 8787 });
    expect(parseLanAddress(' 10.0.0.2:9000 ')).toEqual({ host: '10.0.0.2', port: 9000 });
    expect(parseLanAddress('[fe80::1]:9000')).toEqual({ host: 'fe80::1', port: 9000 });
    expect(parseLanAddress('nope here')).toBeNull();
    expect(parseLanAddress('1.2.3.4:70000')).toBeNull();
    expect(lanUrl('fe80::1', 9000, '/ws')).toBe('ws://[fe80::1]:9000/ws');
  });
});
