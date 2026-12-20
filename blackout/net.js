// Only opt into public PeerJS signalling from the co-op screen.
// An optional PeerServer configuration can be supplied by a self-hosted build.
import { act, player, remove } from "./world.js?v=1";
const prefix = "dilly-blackout-1-";
export async function room(code, events) {
  await import("./vendor/peerjs.min.js");
  const hosting = !code;
  if (hosting)
    code = Array.from(
      crypto.getRandomValues(new Uint8Array(7)),
      (x) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 32],
    ).join("");
  const peer = new window.Peer(hosting ? prefix + code : undefined, window.BLACKOUT_SIGNAL || {});
  let ended = false,
    open = false;
  const peers = new Map(),
    inputs = {};
  const timer = setTimeout(
    () => fail("Connection timed out. Check the room code or try a different network."),
    18000,
  );
  function close() {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    peer.destroy();
  }
  function fail(text) {
    if (ended) return;
    close();
    events.error(text);
  }
  function ready(id, state) {
    clearTimeout(timer);
    open = true;
    events.ready(id, code, state);
  }
  function send(link, data) {
    if (link?.open && link.dataChannel?.bufferedAmount < 131072) link.send(data);
  }
  function bind(link) {
    let id;
    link.on("open", () => {
      if (!hosting) return;
      id = [1, 2, 3].find((n) => !peers.has(n));
      if (!id) {
        link.send({ full: true });
        setTimeout(() => link.close(), 400);
        return;
      }
      peers.set(id, link);
      let g = events.game();
      g.players[id] = player(id);
      send(link, { state: g, id });
    });
    link.on("data", (data) => {
      if (!data || typeof data !== "object" || ended) return;
      if (!hosting) {
        if (data.full) return fail("The squad is full. A room holds four players.");
        if (!data.state?.players) return;
        if (!open) {
          if (![1, 2, 3].includes(data.id)) return;
          peers.set(0, link);
          ready(data.id, data.state);
        } else events.update(data.state);
      } else if (id && peers.get(id) === link) {
        if (data.input) {
          const { s, f, look, run } = data.input;
          if ([s, f, look].every(Number.isFinite))
            inputs[id] = { s, f, look, run: !!run, received: performance.now() };
        }
        if (data.type && events.game().started) act(events.game(), id, data.type, data.value);
      }
    });
    function lost() {
      if (ended) return;
      if (!hosting) return fail("Host disconnected. The session has ended.");
      if (id && peers.get(id) === link) {
        peers.delete(id);
        remove(events.game(), id);
        delete inputs[id];
      }
    }
    link.on("close", lost);
    link.on("error", lost);
    link.peerConnection?.addEventListener("connectionstatechange", () => {
      if (link.peerConnection?.connectionState === "failed") {
        lost();
        link.close();
      }
    });
  }
  peer.on("connection", (link) => (hosting ? bind(link) : link.close()));
  peer.on("open", () => {
    if (hosting) ready(0);
    else bind(peer.connect(prefix + code, { reliable: true, serialization: "json" }));
  });
  peer.on("error", (e) => {
    if (open && e.type !== "server-error" && e.type !== "disconnected" && e.type !== "network") return;
    fail(
      e.type === "peer-unavailable"
        ? "Room unavailable. Check the code and ask the host to keep the game open."
        : "Couldn’t reach the co-op service. Try again or play solo.",
    );
  });
  let last = 0;
  return {
    code,
    hosting,
    inputs,
    close,
    action(type, value) {
      send(peers.get(0), { type, value });
    },
    sync(now, input) {
      if (!open || ended || now - last < 60) return;
      last = now;
      if (hosting) {
        for (let id of peers.keys()) if (now - inputs[id]?.received > 500) delete inputs[id];
        for (let link of peers.values()) send(link, { state: events.game() });
      } else send(peers.get(0), { input });
    },
  };
}
