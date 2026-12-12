export const width = 2400,
  height = 1800,
  step = 1 / 60,
  windup = 0.12,
  sweep = 0.22,
  cooldown = 3,
  dashDuration = 0.145;
export const radius = (level: number) => 14 + (level - 1) * 2.25;
export const reach = (level: number) => 40 + (level - 1) * 6.8;
export const required = (level: number) => 10 * 1.2 ** (level - 1);
export function reward(level: number) {
  let sum = 0;
  for (let i = 1; i <= level; i++) sum += required(i);
  return sum * 0.25;
}
export type Point = { x: number; y: number };
export type Score = { name: string; score: number };
export type Profile = { gold: number; best: number };
export function startCost(level: number) {
  if (!Number.isInteger(level) || level < 1 || level > 10) return Infinity;
  return level === 1 ? 0 : Math.round(10 * 1.5 ** (level - 2));
}
export type Input = {
  startLevel?: number;
  action: "play" | "move" | "attack" | "dash" | "revive" | "finish";
  x?: number;
  y?: number;
  name?: string;
};
export const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
const random = (a: number, b: number) => a + Math.random() * (b - a);
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function spot(margin: number) {
  return {
    x: random(margin, width - margin),
    y: random(margin, height - margin),
  };
}
function bound(p: Point, r: number) {
  p.x = clamp(p.x, r, width - r);
  p.y = clamp(p.y, r, height - r);
}
function segment(p: Point, a: Point, b: Point) {
  const x = b.x - a.x,
    y = b.y - a.y;
  const t = clamp(
    ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1),
    0,
    1,
  );
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t);
}
export class Fighter {
  level = 1;
  xp = 0;
  total = 0;
  angle = 0;
  moving = false;
  lastInput = 0;
  dashAngle = 0;
  dashEnd = 0;
  dashReady = 0;
  swing = -10;
  attackReady = 0;
  blade = 40;
  shieldHits = new Set<number>();
  think = 0;
  hunt = 0;
  aggro = random(95, 140);
  side = Math.random() < 0.5 ? 1 : -1;
  previous: Point;
  constructor(
    public id: number,
    public name: string,
    public pos: Point,
    public shield: number,
    public player?: Player,
  ) {
    this.previous = pos;
  }
  award(amount: number) {
    this.total += amount;
    this.xp += amount;
    while (this.level < 30 && this.xp + 1e-8 >= required(this.level)) {
      this.xp = Math.max(0, this.xp - required(this.level));
      this.level++;
    }
    if (this.level === 30) this.xp = 0;
  }
  attack(t: number) {
    if (t < this.shield || t < this.attackReady || t < this.dashEnd) return;
    this.swing = t;
    this.blade = reach(this.level);
    this.shieldHits.clear();
    this.attackReady = t + windup + sweep + 0.22 + (this.level - 1) * 0.011;
  }
  dash(t: number) {
    if (t < this.dashReady || t < this.swing + windup + sweep) return;
    this.dashAngle = this.angle;
    this.dashEnd = t + dashDuration;
    this.dashReady = t + cooldown;
  }
  view() {
    const {
      id,
      name,
      level,
      xp,
      total,
      pos,
      angle,
      shield,
      dashAngle,
      dashEnd,
      dashReady,
      swing,
      blade,
    } = this;
    return {
      id,
      name,
      level,
      xp,
      total,
      ...pos,
      angle,
      shield,
      dashAngle,
      dashEnd,
      dashReady,
      swing,
      blade,
    };
  }
}
export type View = ReturnType<Fighter["view"]>;
export class Player {
  actor?: Fighter;
  dead?: Fighter;
  expires = 0;
  revived = false;
  last = -1;
  name = "Guest";
  constructor(
    public profile: Profile,
    public save: (score: Score) => void,
    public spend?: (price: number) => boolean,
  ) {}
  finish() {
    const run = this.actor ?? this.dead;
    if (!run) return;
    this.actor = this.dead = undefined;
    this.last = Math.floor(run.total);
    this.profile.gold += Math.floor(this.last / 10);
    this.profile.best = Math.max(this.profile.best, this.last);
    this.save({ name: this.name, score: this.last });
  }
  status() {
    return {
      id: this.actor?.id ?? 0,
      expires: this.dead ? this.expires : 0,
      score: this.dead?.total ?? this.last,
      ...this.profile,
    };
  }
}
export type Status = ReturnType<Player["status"]>;
const names =
  "Rook Ember Mistral Pip Quill Haze Aster Finch Bramble Echo Juno Flint Sable Nox Rivet Moss Drift Frost Wren Briar Reed Slate Dune Marsh Fern Lumen Vesper Vale Thorn Orion Lark Kite".split(
    " ",
  );
export type Food = Point & { ready: number };
export type Frame = {
  time: number;
  actors: View[];
  food: [number, number, number][];
  deaths: (View & { killerId: number })[];
};
export class Arena {
  time = 0;
  nextId = 1;
  actors: Fighter[] = [];
  players = new Set<Player>();
  food: Food[] = Array.from({ length: 240 }, () => ({ ...spot(9), ready: 0 }));
  changes = new Set<number>();
  deaths: (View & { killerId: number })[] = [];
  constructor() {
    this.balance();
  }
  spawn(name: string, player?: Player, level = 1) {
    const r = radius(level);
    let pos = spot(90),
      best = -Infinity;
    for (let i = 0; i < 38; i++) {
      const p = spot(Math.max(45, r));
      let clearance = Infinity;
      for (const a of this.actors)
        clearance = Math.min(clearance, distance(a.pos, p) - radius(a.level));
      if (clearance > best) {
        best = clearance;
        pos = p;
      }
      if (best > 120) break;
    }
    if (best <= r) return;
    const actor = new Fighter(this.nextId++, name, pos, this.time + 2, player);
    actor.level = level;
    this.actors.push(actor);
    return actor;
  }
  remove(a: Fighter) {
    this.actors = this.actors.filter((b) => b !== a);
  }
  leave(p: Player) {
    if (p.actor) this.remove(p.actor);
    this.players.delete(p);
    p.finish();
  }
  input(p: Player, msg: Input) {
    if (!msg || typeof msg !== "object") return;
    const t = this.time,
      a = p.actor;
    if (!a) {
      if (msg.action === "finish" && p.dead) {
        p.finish();
        return;
      }
      const old = p.dead;
      if (
        old
          ? msg.action !== "revive" || p.revived || t >= p.expires
          : msg.action !== "play"
      )
        return;
      if (!old)
        p.name =
          Array.from(
            typeof msg.name === "string"
              ? msg.name.replace(/[^\p{L}\p{M}\p{N}_ -]/gu, "").trim()
              : "",
          )
            .slice(0, 9)
            .join("") || "Guest";
      const level = old?.level ?? msg.startLevel ?? 1;
      const price = old ? 0 : startCost(level);
      if (!Number.isFinite(price) || price > p.profile.gold) return;
      const next = this.spawn(p.name, p, level);
      if (!next) return;
      if (price > 0) {
        if (p.spend && !p.spend(price)) {
          this.remove(next);
          return;
        }
        p.profile.gold -= price;
      }
      if (old) {
        next.xp = old.xp;
        next.total = old.total;
      }
      p.actor = next;
      p.dead = undefined;
      p.revived = !!old;
      p.last = -1;
      this.players.add(p);
      this.balance();
      return;
    }
    const { x, y, action } = msg;
    if (
      typeof x !== "number" ||
      typeof y !== "number" ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      Math.hypot(x, y) > 1.01
    )
      return;
    const moving = Math.hypot(x, y) > 0.01;
    if (moving) a.angle = Math.atan2(y, x);
    if (action === "move") {
      a.moving = moving;
      a.lastInput = t;
    }
    if (action === "attack") a.attack(t);
    if (action === "dash") a.dash(t);
  }
  balance() {
    if (this.actors.length === 20) return;
    const taken = new Set(this.actors.map((a) => a.name));
    while (this.actors.length < 20) {
      const available = names.filter((name) => !taken.has(name));
      const name = available[Math.floor(Math.random() * available.length)];
      if (!name || !this.spawn(name)) break;
      taken.add(name);
    }
    if (this.actors.length > 20) {
      const bots = this.actors
        .filter((a) => !a.player)
        .sort((a, b) => a.total - b.total);
      for (const bot of bots.slice(0, this.actors.length - 20))
        this.remove(bot);
    }
  }
  steer(a: Fighter) {
    const t = this.time;
    a.think = t + random(0.085, 0.17);
    let foe: Fighter | undefined,
      d = a.aggro;
    for (const b of this.actors) {
      if (a === b || b.shield > t) continue;
      const dist = distance(a.pos, b.pos);
      if (dist < d) {
        foe = b;
        d = dist;
      }
    }
    let goal: Point | undefined;
    if (foe && d > 0.01) {
      const x = (foe.pos.x - a.pos.x) / d,
        y = (foe.pos.y - a.pos.y) / d;
      const offset = (ahead: number, side: number) => ({
        x: a.pos.x + x * ahead - y * side * a.side,
        y: a.pos.y + y * ahead + x * side * a.side,
      });
      const range = reach(a.level) + radius(foe.level),
        danger = reach(foe.level) + radius(a.level);
      const swinging = foe.swing + windup + sweep > t;
      if (
        swinging &&
        x * Math.cos(foe.angle) + y * Math.sin(foe.angle) < 0 &&
        d < danger + 22
      ) {
        goal = offset(-65, 72);
        if (d < danger + 8 && Math.random() < 0.3) {
          a.angle = Math.atan2(goal.y - a.pos.y, goal.x - a.pos.x);
          a.dash(t);
        }
      } else if (t >= a.hunt && t >= a.shield) {
        if (d < range + 6 && t >= a.attackReady && t >= a.dashEnd) {
          a.attack(t);
          a.hunt = a.attackReady + random(0.6, 1.35);
          goal = offset(35, 12);
        } else
          goal =
            d < danger + 28 && d > range
              ? offset(swinging ? 13 : 36, 75)
              : offset(d, 14);
      }
    }
    if (!goal) {
      let best = Infinity;
      for (const f of this.food) {
        if (f.ready) continue;
        const dist = (f.x - a.pos.x) ** 2 + (f.y - a.pos.y) ** 2;
        if (dist < best) {
          best = dist;
          goal = { x: f.x, y: f.y };
        }
      }
    }
    goal ??= { x: width / 2, y: height / 2 };
    bound(goal, radius(a.level));
    a.moving = distance(goal, a.pos) > 0.01;
    if (a.moving) a.angle = Math.atan2(goal.y - a.pos.y, goal.x - a.pos.x);
    a.lastInput = t;
  }
  move() {
    const t = this.time;
    for (const a of this.actors) {
      if (!a.player && t >= a.think) this.steer(a);
      a.previous = { ...a.pos };
      const dash = t < a.dashEnd;
      if (!dash && (!a.moving || t - a.lastInput > 0.35)) continue;
      const angle = dash ? a.dashAngle : a.angle;
      const speed = dash
        ? 375
        : (121 - (a.level - 1) * 1.12) *
          (t < a.swing + windup + sweep ? 0.8 : 1);
      a.pos.x += Math.cos(angle) * speed * step;
      a.pos.y += Math.sin(angle) * speed * step;
      bound(a.pos, radius(a.level));
    }
    for (const a of this.actors)
      for (const b of this.actors) {
        if (b.id <= a.id) continue;
        const d = distance(a.pos, b.pos),
          overlap = radius(a.level) + radius(b.level) - d;
        if (overlap <= 0) continue;
        const push = Math.min(6, overlap / 2);
        const x = d ? ((b.pos.x - a.pos.x) * push) / d : push,
          y = d ? ((b.pos.y - a.pos.y) * push) / d : 0;
        a.pos.x -= x;
        a.pos.y -= y;
        b.pos.x += x;
        b.pos.y += y;
        bound(a.pos, radius(a.level));
        bound(b.pos, radius(b.level));
      }
  }
  collect() {
    for (const [i, f] of this.food.entries()) {
      if (f.ready > this.time) continue;
      if (f.ready) {
        Object.assign(f, spot(9), { ready: 0 });
        this.changes.add(i);
      }
      let winner: Fighter | undefined,
        best = Infinity;
      for (const a of this.actors) {
        const r = radius(a.level) + 3;
        if (
          Math.abs(f.x - a.pos.x) > r + Math.abs(a.pos.x - a.previous.x) ||
          Math.abs(f.y - a.pos.y) > r + Math.abs(a.pos.y - a.previous.y)
        )
          continue;
        const d = segment(f, a.previous, a.pos);
        if (d <= r && d < best) {
          best = d;
          winner = a;
        }
      }
      if (winner) {
        winner.award(1);
        f.ready = this.time + random(0.65, 2.4);
        this.changes.add(i);
      }
    }
  }
  push(b: Fighter, a: Fighter) {
    const r = radius(b.level),
      safe = Math.max(a.blade, reach(a.level)) + r * 1.27 + 45;
    const base = Math.atan2(b.pos.y - a.pos.y, b.pos.x - a.pos.x);
    let best = distance(a.pos, b.pos);
    for (const n of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
      const angle = base + (n * Math.PI) / 6;
      const pos = {
        x: a.pos.x + Math.cos(angle) * safe,
        y: a.pos.y + Math.sin(angle) * safe,
      };
      bound(pos, r);
      const d = distance(pos, a.pos);
      if (
        d < best ||
        this.actors.some(
          (o) => o !== b && distance(o.pos, pos) < r + radius(o.level),
        )
      )
        continue;
      best = d;
      b.pos = pos;
      if (d >= safe - 0.01) break;
    }
    b.dashEnd = 0;
  }
  combat() {
    const hits = new Map<Fighter, { a: Fighter; d: number; xp: number }>(),
      pushes = new Map<Fighter, Fighter>();
    for (const a of this.actors) {
      const elapsed = this.time - a.swing - windup;
      if (elapsed < 0 || elapsed > step + sweep) continue;
      for (const b of this.actors) {
        if (a === b || a.shieldHits.has(b.id)) continue;
        const shield = b.shield > this.time,
          r = radius(b.level) * (shield ? 1.27 : 1);
        const d = distance(a.pos, b.pos);
        if (d > a.blade + r || d >= (hits.get(b)?.d ?? Infinity)) continue;
        for (let i = 0; i <= 3; i++) {
          const progress =
            clamp((elapsed - step) / sweep, 0, 1) * (1 - i / 3) +
            (clamp(elapsed / sweep, 0, 1) * i) / 3;
          const angle = a.angle + (progress - 0.5) * Math.PI;
          const point = (length: number) => ({
            x: a.pos.x + Math.cos(angle) * length,
            y: a.pos.y + Math.sin(angle) * length,
          });
          if (segment(b.pos, point(radius(a.level) * 0.72), point(a.blade)) > r)
            continue;
          if (shield) {
            a.shieldHits.add(b.id);
            if ((pushes.get(b)?.blade ?? 0) < a.blade) pushes.set(b, a);
          } else hits.set(b, { a, d, xp: reward(b.level) });
          break;
        }
      }
    }
    for (const { a, xp } of hits.values()) a.award(xp);
    for (const [b, a] of pushes) this.push(b, a);
    for (const [b, { a }] of hits) {
      this.deaths.push({ ...b.view(), killerId: a.id });
      this.remove(b);
      const p = b.player;
      if (p) {
        p.actor = undefined;
        p.dead = b;
        p.expires = this.time + 10;
        if (p.revived) p.finish();
      }
    }
  }
  tick() {
    this.time += step;
    for (const p of this.players)
      if (p.dead && this.time >= p.expires) p.finish();
    this.move();
    this.collect();
    this.combat();
    this.balance();
  }
  frame(full = false): Frame {
    const food: Frame["food"] = [];
    for (const i of full ? this.food.keys() : this.changes) {
      const f = this.food[i];
      food.push([i, f.ready ? -1 : f.x, f.y]);
    }
    return {
      time: this.time,
      actors: this.actors.map((a) => a.view()),
      food,
      deaths: this.deaths,
    };
  }
  clear() {
    this.changes.clear();
    this.deaths = [];
  }
}
