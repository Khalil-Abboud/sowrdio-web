import { Server, Room, type Client } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { Arena, Player, step, type Input, type Profile } from "../shared/arena";

const db = new DatabaseSync(process.env.ARENA_DB || "players.sqlite");
db.exec(
  "CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT, best INTEGER, gold INTEGER)",
);
const debit = db.prepare(
  "UPDATE players SET gold=gold-? WHERE id=? AND gold>=?",
);
const top = db.prepare(
  "SELECT name,best AS score FROM players WHERE best>0 ORDER BY best DESC,id LIMIT 8",
);
const load = db.prepare("SELECT best,gold FROM players WHERE id=?");
const save =
  db.prepare(`INSERT INTO players VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET
name=CASE WHEN excluded.best>best THEN excluded.name ELSE name END,
best=max(best,excluded.best), gold=gold+excluded.gold`);
class ArenaRoom extends Room {
  maxClients = 20;
  maxMessagesPerSecond = 80;
  world = new Arena();
  sessions = new Map<Client, Player>();
  onCreate() {
    this.onMessage("input", (client, data: Input) => {
      const player = this.sessions.get(client);
      if (player) this.world.input(player, data);
    });
    this.onMessage("records", (client) => client.send("records", top.all()));
    let elapsed = 0,
      frames = 0;
    this.setSimulationInterval((ms) => {
      elapsed += Math.min(0.2, ms / 1000);
      while (elapsed >= step) {
        elapsed -= step;
        this.world.tick();
        if (++frames % 3 === 0) {
          this.broadcast("frame", this.world.frame());
          for (const [client, p] of this.sessions)
            client.send("status", p.status());
          this.world.clear();
        }
      }
    }, 1000 / 60);
  }
  onJoin(client: Client, options: { token: string }) {
    if (
      typeof options?.token !== "string" ||
      !/^([a-f0-9]{32})$/.test(options.token)
    )
      throw new Error("Missing session");
    const id = createHash("sha256").update(options.token).digest("hex");
    const profile = (load.get(id) as Profile | undefined) ?? {
      best: 0,
      gold: 0,
    };
    const player = new Player(profile, ({ name, score }) => {
      save.run(id, name, score, Math.floor(score / 10));
      Object.assign(profile, load.get(id));
    });
    player.spend = (price) => {
      const paid = debit.run(price, id, price).changes === 1;
      if (!paid) Object.assign(profile, load.get(id));
      return paid;
    };
    this.sessions.set(client, player);
    client.send("frame", this.world.frame(true));
    client.send("status", player.status());
  }
  onLeave(client: Client) {
    const p = this.sessions.get(client);
    if (p) this.world.leave(p);
    this.sessions.delete(client);
  }
}
const server = new Server({
  transport: new WebSocketTransport({ maxPayload: 8192 }),
  greet: false,
});
server.define("arena", ArenaRoom);
const port = Number(process.env.PORT || 2567);
server
  .listen(port, process.env.HOST || "127.0.0.1")
  .then(() => console.log("Arena listening on", port));
