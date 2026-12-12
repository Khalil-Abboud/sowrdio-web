import test from "node:test";
import assert from "node:assert/strict";
import { Arena, Player, required, reward, radius, step } from "../shared/arena";
const player = () => new Player({ gold: 0, best: 0 }, () => {});
test("population, food sweep and cumulative XP", () => {
  const a = new Arena(),
    p = player();
  a.input(p, { action: "play", name: "1234567890" });
  assert.equal(p.actor!.name, "123456789");
  assert.equal(a.actors.length, 20);
  assert.equal(a.food.length, 240);
  const b = p.actor!;
  a.actors = [b];
  b.previous = { x: 100, y: 100 };
  b.pos = { x: 150, y: 100 };
  a.food = [
    { x: 125, y: 100, ready: 0 },
    { x: 190, y: 100, ready: 0 },
  ];
  a.collect();
  a.collect();
  assert.equal(b.total, 1);
  b.award(9);
  assert.equal(b.level, 2);
  assert.equal(required(2), 12);
  assert.equal(reward(2), 5.5);
  b.award(1e6);
  assert.equal(b.level, 30);
  assert.equal(b.xp, 0);
});
test("shield, dash lock, cooldown, boundaries and invalid input", () => {
  const a = new Arena(),
    p = player();
  a.input(p, { action: "play" });
  const b = p.actor!;
  b.attack(0);
  assert.equal(b.swing, -10);
  b.pos = { x: 16, y: 100 };
  a.input(p, { action: "move", x: Infinity, y: 0 });
  assert.equal(b.moving, false);
  a.input(p, { action: "dash", x: -1, y: 0 });
  a.move();
  assert.equal(b.pos.x, radius(1));
  assert.equal(b.dashReady, 3);
  b.dash(1);
  assert.equal(b.dashReady, 3);
  b.attack(3);
  b.dash(3.2);
  assert.equal(b.dashReady, 3);
});
function duel() {
  const a = new Arena(),
    p = player(),
    q = player();
  a.input(p, { action: "play" });
  a.input(q, { action: "play" });
  const first = p.actor!,
    second = q.actor!;
  a.actors = [first, second];
  a.time = 3;
  first.pos = { x: 500, y: 500 };
  second.pos = { x: 545, y: 500 };
  second.angle = Math.PI;
  first.attack(3);
  return { a, p, q, first, second };
}
test("both swings resolve before death", () => {
  const { a, p, q, second } = duel();
  second.attack(3);
  a.time = 3.23;
  a.combat();
  assert.equal(p.dead?.total, 2.5);
  assert.equal(q.dead?.total, 2.5);
});
test("shield knockback", () => {
  const { a, second } = duel();
  second.shield = 4;
  a.time = 3.23;
  a.combat();
  assert.ok(second.pos.x > 600);
  assert.equal(a.actors.length, 2);
});
test("revive preserves progress once and settles gold exactly once", () => {
  const { a, q, second } = duel();
  second.award(24);
  a.time = 3.23;
  a.combat();
  assert.equal(q.dead, second);
  a.input(q, { action: "play" });
  assert.equal(q.actor, undefined);
  a.input(q, { action: "revive" });
  a.input(q, { action: "revive" });
  assert.equal(q.status().id > 0, true);
  assert.equal(a.actors.filter((b) => b.player === q).length, 1);
  assert.equal(a.actors.find((b) => b.player === q)?.xp, 2);
  a.leave(q);
  a.leave(q);
  assert.deepEqual(q.profile, { gold: 2, best: 24 });
});
test("expired revive cannot be claimed", () => {
  const { a, q, second } = duel();
  second.award(11);
  a.time = 3.23;
  a.combat();
  a.time = q.expires + step;
  a.tick();
  a.input(q, { action: "revive" });
  assert.equal(q.actor, undefined);
  assert.equal(q.profile.gold, 1);
});

test("start levels validate funds and charge once per run", () => {
  const a = new Arena(), p = player();
  p.profile.gold = 23;
  for (const startLevel of [0, 2.5, 5, 11]) {
    a.input(p, { action: "play", startLevel });
    assert.ok(!p.actor);
    assert.equal(p.profile.gold, 23);
  }
  a.input(p, { action: "play", startLevel: 4 });
  assert.equal(p.actor!.level, 4);
  assert.equal(p.actor!.total, 0);
  assert.equal(p.profile.gold, 0);
});
