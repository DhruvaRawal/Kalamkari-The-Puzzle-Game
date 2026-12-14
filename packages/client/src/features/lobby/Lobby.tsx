import { BOT_LEVEL_LABEL, BOT_LEVELS, defaultGameConfig, isBotLevel, WS_PATH, type GameSettings, type LobbyInfo } from '@kalamkari/shared';
import { useEffect, useState } from 'preact/hooks';
import { useStoredState } from '../../hooks/useStoredState';
import { useUpdateAvailable } from '../../platform/appUpdate';
import { getLanBridge, lanUrl, parseLanAddress, type LanBridge, type LanGame } from '../../platform/lan';
import { UpdatePrompt } from './UpdatePrompt';
import { app, connect, disconnect, showToast } from '../../state/session';
import { useStore } from '../../state/store';
import { lanHost, startLanHost, stopLanHost } from '../../state/transport/LanHost';
import { LocalTransport } from '../../state/transport/LocalTransport';
import { WebSocketTransport } from '../../state/transport/WebSocketTransport';

const TURN_OPTIONS = [60_000, 90_000, 120_000, 300_000];

/** The player's name, remembered on this device so it is filled in next time (and still editable). */
const useSavedName = () => useStoredState('kalamkari.name', '', (raw) => raw.slice(0, 24));

function SettingsFields({ value, onChange, disabled }: { value: GameSettings; onChange: (s: GameSettings) => void; disabled?: boolean }) {
  const v = { ...defaultGameConfig, ...value };
  return (
    <fieldset class="settings" disabled={disabled}>
      <legend>Settings</legend>
      <label class="check">
        <input type="checkbox" checked={v.showFixedCounts} onChange={(e) => onChange({ ...value, showFixedCounts: (e.target as HTMLInputElement).checked })} />
        <span class="label-text">
          Show how many pieces each player has fixed <span class="muted">(never which ones)</span>
        </span>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={v.randomInitialRotation}
          onChange={(e) => onChange({ ...value, randomInitialRotation: (e.target as HTMLInputElement).checked })}
        />
        <span class="label-text">
          Deal pieces rotated <span class="muted">(rotate them before they fit)</span>
        </span>
      </label>
      <label class="field">
        Turn timer
        <select value={v.turnTimeoutMs} onChange={(e) => onChange({ ...value, turnTimeoutMs: Number((e.target as HTMLSelectElement).value) })}>
          {TURN_OPTIONS.map((ms) => (
            <option value={ms}>{ms / 1000} seconds</option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}

function LocalSetup() {
  const [count, setCount] = useState(2);
  const [names, setNames] = useState(['', '', '', '']);
  const [settings, setSettings] = useState<GameSettings>({});
  const start = (e: Event) => {
    e.preventDefault();
    try {
      connect(new LocalTransport(names.slice(0, count).map((n, i) => n.trim() || `Player ${i + 1}`), settings));
    } catch (err) {
      showToast(String((err as Error).message), 'error');
    }
  };
  return (
    <form class="card lobby-card" onSubmit={start}>
      <h2>Pass &amp; play</h2>
      <p class="muted">One device, shared between turns. A privacy curtain hides each board.</p>
      <fieldset class="player-count">
        <legend>Players</legend>
        {[2, 3, 4].map((n) => (
          <label class={`chip${count === n ? ' is-active' : ''}`}>
            <input type="radio" name="count" value={n} checked={count === n} onChange={() => setCount(n)} />
            {n}
          </label>
        ))}
      </fieldset>
      {names.slice(0, count).map((name, i) => (
        <label class="field">
          Player {i + 1} name
          <input
            value={name}
            maxLength={24}
            placeholder={`Player ${i + 1}`}
            onInput={(e) => setNames(names.map((n, j) => (j === i ? (e.target as HTMLInputElement).value : n)))}
          />
        </label>
      ))}
      <SettingsFields value={settings} onChange={setSettings} />
      <button class="btn btn--primary btn--large" type="submit">
        Start game
      </button>
    </form>
  );
}

type NetPage = 'choose' | 'host' | 'join';

/** Online (website) or Nearby (Android app): first choose Host or Join, each on its own page. */
function NetworkPlay({ lan }: { lan: LanBridge | null }) {
  const [page, setPage] = useState<NetPage>('choose');
  const back = () => setPage('choose');
  if (page === 'host') return lan ? <NearbyHost bridge={lan} onBack={back} /> : <OnlineHost onBack={back} />;
  if (page === 'join') return lan ? <NearbyJoin bridge={lan} onBack={back} /> : <OnlineJoin onBack={back} />;
  return (
    <div class="card lobby-card">
      <h2>{lan ? 'Nearby' : 'Online'}</h2>
      <p class="muted">
        {lan
          ? 'Each player uses their own phone, on the same Wi-Fi or hotspot. One player hosts.'
          : 'Each player uses their own device. One player hosts and shares the room code.'}
      </p>
      <div class="mode-choices">
        <button class="btn btn--primary btn--large mode-choice" onClick={() => setPage('host')}>
          Host a game
          <span class="mode-choice-note">{lan ? 'Start a game the others can find' : 'Create a room and share its code'}</span>
        </button>
        <button class="btn btn--large mode-choice" onClick={() => setPage('join')}>
          Join a game
          <span class="mode-choice-note">{lan ? 'Find a game on this network' : 'Enter the code from the host'}</span>
        </button>
      </div>
    </div>
  );
}

/** Title row of a Host / Join page, with a way back to the choice. */
function PageHead({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div class="card-head">
      <h2>{title}</h2>
      <button class="btn btn--small btn--ghost" onClick={onBack}>
        ← Back
      </button>
    </div>
  );
}

function NameField({ name, setName }: { name: string; setName: (v: string) => void }) {
  return (
    <label class="field">
      Your name
      <input value={name} maxLength={24} placeholder="e.g. Meera" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
    </label>
  );
}

function RoomCodeField({ code, setCode, class: cls }: { code: string; setCode: (v: string) => void; class?: string }) {
  return (
    <label class={`field${cls ? ` ${cls}` : ''}`}>
      Room code
      <input
        value={code}
        maxLength={4}
        autoCapitalize="characters"
        placeholder="ABCD"
        onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase())}
      />
    </label>
  );
}

/** True if a name was entered; otherwise says so. */
const hasName = (name: string) => {
  if (name.trim()) return true;
  showToast('Enter your name first.', 'error');
  return false;
};

function onlineConnect(name: string, fn: (t: WebSocketTransport) => void) {
  if (!hasName(name)) return;
  const t = new WebSocketTransport();
  connect(t);
  fn(t);
}

function OnlineHost({ onBack }: { onBack: () => void }) {
  const [name, setName] = useSavedName();
  const [settings, setSettings] = useState<GameSettings>({});
  return (
    <div class="card lobby-card">
      <PageHead title="Host a game" onBack={onBack} />
      <NameField name={name} setName={setName} />
      <SettingsFields value={settings} onChange={setSettings} />
      <button class="btn btn--primary btn--large" onClick={() => onlineConnect(name, (t) => t.create(name.trim(), settings))}>
        Create room
      </button>
    </div>
  );
}

function OnlineJoin({ onBack }: { onBack: () => void }) {
  const [name, setName] = useSavedName();
  const [code, setCode] = useState('');
  return (
    <form
      class="card lobby-card"
      onSubmit={(e) => {
        e.preventDefault();
        onlineConnect(name, (t) => t.join(code, name.trim()));
      }}
    >
      <PageHead title="Join a game" onBack={onBack} />
      <NameField name={name} setName={setName} />
      <RoomCodeField code={code} setCode={setCode} />
      <p class="muted">Rejoining a game you left? Use the same name as before to get your seat back.</p>
      <button class="btn btn--primary btn--large" type="submit" disabled={code.trim().length !== 4}>
        Join
      </button>
    </form>
  );
}

/*
 * Local-network play (the Android app): one phone hosts, the others on the same Wi-Fi or hotspot
 * find it on the Join page or join by address. Everything after joining is the same as online.
 */
function NearbyHost({ bridge, onBack }: { bridge: LanBridge; onBack: () => void }) {
  const [name, setName] = useSavedName();
  const [settings, setSettings] = useState<GameSettings>({});
  const [busy, setBusy] = useState(false);
  const host = async () => {
    if (!hasName(name) || busy) return;
    setBusy(true);
    try {
      const url = await startLanHost(bridge, name.trim());
      const t = new WebSocketTransport(url, () => void stopLanHost());
      connect(t);
      t.create(name.trim(), settings);
    } catch (err) {
      await stopLanHost();
      showToast(`Could not start hosting: ${(err as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="card lobby-card">
      <PageHead title="Host a game" onBack={onBack} />
      <NameField name={name} setName={setName} />
      <SettingsFields value={settings} onChange={setSettings} />
      <button class="btn btn--primary btn--large" disabled={busy} onClick={host}>
        {busy ? 'Starting…' : 'Host game'}
      </button>
    </div>
  );
}

function NearbyJoin({ bridge, onBack }: { bridge: LanBridge; onBack: () => void }) {
  const [name, setName] = useSavedName();
  const [games, setGames] = useState<LanGame[]>([]);
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');

  // Only look for games while this page is open.
  useEffect(() => bridge.discover(setGames), [bridge]);

  const join = (host: string, port: number, roomCode: string) => {
    if (!hasName(name)) return;
    const t = new WebSocketTransport(lanUrl(host, port, WS_PATH));
    connect(t);
    t.join(roomCode, name.trim());
  };
  const joinByAddress = (e: Event) => {
    e.preventDefault();
    const addr = parseLanAddress(address);
    if (!addr) return showToast('Enter the address shown on the host’s screen, like 192.168.1.5:8787.', 'error');
    join(addr.host, addr.port, code);
  };

  return (
    <div class="card lobby-card">
      <PageHead title="Join a game" onBack={onBack} />
      <NameField name={name} setName={setName} />
      <fieldset>
        <legend>Games nearby</legend>
        {games.length ? (
          <ul class="lobby-players lan-games">
            {games.map((g) => (
              <li key={g.id}>
                <span class="lobby-player-name">
                  {g.name}’s game <span class="tag">{g.code}</span>
                </span>
                <button class="btn btn--small" onClick={() => join(g.host, g.port, g.code)}>
                  Join
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p class="muted lan-searching" role="status">
            Looking for games on this network…
          </p>
        )}
        <details class="lan-manual">
          <summary>Join by address</summary>
          <form class="join-row" onSubmit={joinByAddress}>
            <label class="field">
              Host address
              <input value={address} inputMode="url" placeholder="192.168.1.5:8787" onInput={(e) => setAddress((e.target as HTMLInputElement).value)} />
            </label>
            <RoomCodeField code={code} setCode={setCode} class="lan-code" />
            <button class="btn" type="submit" disabled={!address.trim() || code.trim().length !== 4}>
              Join
            </button>
          </form>
        </details>
      </fieldset>
    </div>
  );
}

/** Online / nearby waiting room: shown after create/join until the host starts. */
export function WaitingRoom({ transport, lobby }: { transport: WebSocketTransport; lobby: LobbyInfo | null }) {
  const status = useStore(app, (s) => s.status);
  const hosting = useStore(lanHost, (s) => s.hosting);
  if (!lobby) {
    return (
      <div class="card lobby-card">
        <p role="status">{status === 'offline' ? 'Could not join.' : 'Connecting…'}</p>
        <button class="btn btn--ghost" onClick={disconnect}>
          Back
        </button>
      </div>
    );
  }
  const isHost = transport.playerId === lobby.hostId;
  const canStart = lobby.players.length >= lobby.minPlayers;
  const seatsLeft = lobby.maxPlayers - lobby.players.length;
  return (
    <div class="card lobby-card waiting">
      <h2>
        Room <span class="room-code">{lobby.code}</span>
      </h2>
      {hosting ? (
        <p class="muted">
          Players on the same Wi-Fi will find this game under <strong>Nearby</strong>. Or they can join by address{' '}
          {hosting.addresses.length ? (
            hosting.addresses.map((a, i) => (
              <>
                {i > 0 && ' or '}
                <strong class="lan-address">
                  {a}:{hosting.port}
                </strong>
              </>
            ))
          ) : (
            <strong>(no Wi-Fi address found: are you connected?)</strong>
          )}{' '}
          with this code. {lobby.minPlayers}–{lobby.maxPlayers} players.
        </p>
      ) : (
        <p class="muted">Share this code. {lobby.minPlayers}–{lobby.maxPlayers} players.</p>
      )}
      <ul class="lobby-players">
        {lobby.players.map((p) => (
          <li class={p.bot ? 'is-bot' : undefined}>
            <span class="lobby-player-name">
              {p.name}
              {p.id === lobby.hostId && <span class="tag">host</span>}
              {p.id === transport.playerId && <span class="tag">you</span>}
              {!p.connected && <span class="tag tag--off">offline</span>}
              {p.bot && !isHost && <span class="tag">{BOT_LEVEL_LABEL[p.bot]}</span>}
            </span>
            {p.bot && isHost && (
              <span class="bot-controls">
                <select
                  class="bot-level"
                  value={p.bot}
                  aria-label={`${p.name} difficulty`}
                  onChange={(e) => {
                    const level = (e.target as HTMLSelectElement).value;
                    if (isBotLevel(level)) transport.setBotLevel(p.id, level);
                  }}
                >
                  {BOT_LEVELS.map((l) => (
                    <option value={l}>{BOT_LEVEL_LABEL[l]}</option>
                  ))}
                </select>
                <button class="btn btn--small btn--ghost bot-remove" onClick={() => transport.removeBot(p.id)} aria-label={`Remove ${p.name}`} title="Remove bot">
                  ✕
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {isHost && seatsLeft > 0 && (
        <button class="btn add-bot" onClick={() => transport.addBot()}>
          + Add bot
        </button>
      )}
      <SettingsFields value={lobby.settings} onChange={(s) => transport.updateSettings(s)} disabled={!isHost} />
      {isHost ? (
        <button class="btn btn--primary btn--large" disabled={!canStart} onClick={() => transport.start()}>
          {canStart ? 'Start game' : 'Waiting for players…'}
        </button>
      ) : (
        <p role="status">Waiting for the host to start…</p>
      )}
      <button class="btn btn--ghost" onClick={disconnect}>
        Leave room
      </button>
    </div>
  );
}

/** The app offers a new version once per launch, not every time the lobby shows. */
let updateOfferedThisLaunch = false;

export function Lobby() {
  const [tab, setTab] = useState<'local' | 'online'>('local');
  // In the Android app the native shell provides LAN play, which replaces online play.
  const lan = getLanBridge();
  // Only the Android app can be out of date; on the web this stays false.
  const updateAvailable = useUpdateAvailable();
  const [updatePrompt, setUpdatePrompt] = useState<'launch' | 'nearby' | null>(null);
  useEffect(() => {
    if (!updateAvailable || updateOfferedThisLaunch) return;
    updateOfferedThisLaunch = true;
    setUpdatePrompt('launch');
  }, [updateAvailable]);
  // Phones on different versions can't play Nearby together, so an old version must update first.
  const nearbyLocked = !!lan && updateAvailable;
  const openNetwork = () => (nearbyLocked ? setUpdatePrompt('nearby') : setTab('online'));
  const shown = nearbyLocked ? 'local' : tab;
  return (
    <main class="lobby">
      <div class="hero">
        <div class="motif-ring" aria-hidden="true" />
        <h1>Kalamkari</h1>
        <p class="tagline">Bid, barter and piece together your secret hand-painted design.</p>
      </div>
      <div class="tabs" role="tablist" aria-label="Game mode">
        <button role="tab" aria-selected={shown === 'local'} class={`tab${shown === 'local' ? ' is-active' : ''}`} onClick={() => setTab('local')}>
          This device
        </button>
        <button role="tab" aria-selected={shown === 'online'} class={`tab${shown === 'online' ? ' is-active' : ''}`} onClick={openNetwork}>
          {lan ? 'Nearby' : 'Online'}
        </button>
      </div>
      {shown === 'local' ? <LocalSetup /> : <NetworkPlay lan={lan} />}
      {updatePrompt && <UpdatePrompt reason={updatePrompt} onLater={() => setUpdatePrompt(null)} />}
      <details class="card rules-summary">
        <summary>How to play</summary>
        <ul>
          <li>You secretly own one design. Complete all its pieces first to win.</li>
          <li>
            On your turn you may <strong>Buy</strong> (1 coin for a random piece) and <strong>Sell</strong> (the Auction House pays you, then auctions
            the piece face-down), once each, in either order.
          </li>
          <li>Any time, even off-turn, drag pieces onto your board. Correct pieces lock in for good. Rotate with double-tap or R.</li>
          <li>If the pool runs dry and everyone passes for a full round, the most fixed pieces wins.</li>
        </ul>
      </details>
    </main>
  );
}
