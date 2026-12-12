import Phaser from "phaser";
import {
  Arena,
  Player,
  width,
  height,
  step,
  required,
  startCost,
  clamp,
  cooldown,
  type Frame,
  type Status,
  type Score,
  type Input,
  type View,
} from "../shared/arena";
import { Field } from "./field";
import {
  enable,
  toggle,
  sounds,
  pauseAudio,
  volumes,
  setVolume,
} from "./audio";
import { prepareAds, watch } from "./ads";
import type { Room } from "@colyseus/sdk";

const el = (id: string) => document.getElementById(id)!;
const mode = el("mode") as HTMLSelectElement,
  nickname = el("name") as HTMLInputElement;
const play = el("play") as HTMLButtonElement;
const endpoint =
  import.meta.env.VITE_ARENA_URL ||
  (import.meta.env.DEV ? "ws://127.0.0.1:2567" : "");
if (!endpoint) mode.querySelector('[value="online"]')?.remove();
if (!endpoint) {
  mode.hidden = true;
  nickname.style.width = "58%";
}
function read(key: string) {
  try {
    return localStorage.getItem("sowrdio." + key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem("sowrdio." + key, value);
  } catch {}
}
nickname.value = read("name") ?? "";
const token =
  read("token") ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
write("token", token);
let records: Score[] = [];
let wallet = { best: 0, gold: 0 };
try {
  const data = JSON.parse(read("solo") || "{}");
  if (
    Number.isFinite(data.gold) &&
    Number.isFinite(data.best) &&
    Array.isArray(data.records)
  ) {
    wallet = { gold: data.gold, best: data.best };
    records = data.records;
  }
} catch {}
const local = new Player(wallet, (score) => {
  if (score.score > 0)
    records = [
      ...records.filter((r) => r.name !== score.name),
      {
        name: score.name,
        score: Math.max(
          score.score,
          records.find((r) => r.name === score.name)?.score ?? 0,
        ),
      },
    ]
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);
  write("solo", JSON.stringify({ ...wallet, records }));
});
local.spend = (price) => {
  try {
    const saved = JSON.parse(read("solo") || "{}");
    if (saved.gold !== wallet.gold) return false;
    localStorage.setItem(
      "sowrdio.solo",
      JSON.stringify({ ...saved, gold: wallet.gold - price }),
    );
    return true;
  } catch {
    return false;
  }
};
let world = new Arena(),
  frame = world.frame(true),
  status = local.status();
let room: Room | undefined,
  connected = false,
  acc = 0,
  clock = 0,
  nextInput = 0,
  nextHud = 0,
  adPlaying = false,
  hasAds = false;
let aim = { x: 0, y: 0 },
  joystick: { id: number; x: number; y: number } | undefined;
const idle = () => {
  aim = { x: 0, y: 0 };
  joystick = undefined;
  el("stick").hidden = true;
};
const help = matchMedia("(pointer:coarse)").matches
  ? "Drag to move　 •　 Tap Attack or Dash"
  : el("help").textContent!;
function setStatus(s: Status) {
  const previous = status;
  status = s;
  if (
    s.id === previous.id &&
    s.expires === previous.expires &&
    s.score === previous.score
  )
    return;
  if (!s.id && !s.expires) goHome();
  if (s.id !== previous.id) {
    idle();
    nextInput = nextHud = 0;
    if (!s.id) sounds.death();
  }
  el("overlay").hidden = !!s.id;
  el("hud").hidden = !s.id;
  el("home").hidden = !!s.expires;
  el("lost").hidden = !s.expires;
  if (s.id || s.expires) el("details").hidden = true;
  el("result").textContent =
    Math.floor(s.score) + " XP   •   +" + Math.floor(s.score / 10) + " gold";
  el("summary").textContent =
    s.score >= 0
      ? "Last run  " +
        Math.floor(s.score) +
        " XP  •  +" +
        Math.floor(s.score / 10) +
        " gold"
      : endpoint ? "Free-for-all sword arena" : "Solo arena vs. bots";
  play.textContent = s.score >= 0 ? "Play again" : "Play";
  el("revive").textContent =
    hasAds && !room ? "Watch ad to revive" : "Free revive";
}
function receive(f: Frame) {
  const killed = f.deaths.some((death) => death.killerId === status.id);
  if (killed) sounds.splat();
  const me = f.actors.find((a) => a.id === status.id);
  const old = frame.actors.find((a) => a.id === status.id);
  if (me && old) {
    if (me.level > old.level) sounds.level();
    else if (!killed && me.total > old.total) sounds.food();
    if (me.swing > old.swing) sounds.attack();
    if (me.dashEnd > old.dashEnd) sounds.dash();
  }
  frame = f;
  clock = connected ? Math.max(clock, f.time) : f.time;
  field.receive(f);
}
function send(input: Input) {
  if (room) room.send("input", input);
  else if (mode.value === "local") world.input(local, input);
}
function goHome() {
  el("details").hidden = true;
  el("home").hidden = false;
}
function showScores(scores: Score[]) {
  const rows = el("rows");
  rows.textContent = scores.length ? "Best run XP" : "No records yet";
  scores.forEach(({ name, score }, i) => {
    const row = document.createElement("div"),
      value = document.createElement("b");
    row.className = "row";
    value.textContent = String(score);
    row.append(i + 1 + ".　" + name, value);
    rows.append(row);
  });
}
function showDetails(shop: boolean) {
  el("details").classList.toggle("store", shop);
  el("details").hidden = false;
  el("home").hidden = true;
  el("title").textContent = shop ? "Shop" : "All-time records";
  const rows = el("rows");
  if (shop) {
    rows.innerHTML =
      '<div class="funds">Your gold <strong class="wallet"></strong></div><p>Choose your starting level for one run. Earn 1 gold per 10 XP. Level 1 is always free.</p><div class="levels"></div><button id="buyStart" disabled>Choose a level</button>';
    const grid = rows.querySelector(".levels")!;
    const balance = rows.querySelector(".wallet")!;
    balance.textContent = String(status.gold);
    const buy = rows.querySelector<HTMLButtonElement>("#buyStart")!;
    for (let level = 2; level <= 10; level++) {
      const price = startCost(level);
      const card = document.createElement("button");
      card.className = "level-card";
      card.setAttribute("aria-pressed", "false");
      card.innerHTML =
        "<i></i><span>Level " +
        level +
        '</span><b class="wallet">' +
        price +
        "</b>";
      card.querySelector("i")!.style.backgroundPosition =
        ((level - 1) % 6) * 20 + "% " + Math.floor((level - 1) / 6) * 25 + "%";
      card.onclick = () => {
        grid
          .querySelector('[aria-pressed="true"]')
          ?.setAttribute("aria-pressed", "false");
        card.setAttribute("aria-pressed", "true");
        const missing = price - status.gold;
        buy.disabled = missing > 0;
        buy.textContent =
          missing > 0
            ? "Need " + missing + " more gold"
            : "Start level " + level + " · " + price + " gold";
        buy.onclick = () => {
          buy.disabled = true;
          enable();
          write("name", nickname.value);
          send({ action: "play", name: nickname.value, startLevel: level });
          setTimeout(() => {
            if (!status.id && buy.isConnected) {
              buy.textContent = "Check balance and reopen shop";
              balance.textContent = String(status.gold);
            }
          }, 1500);
        };
      };
      grid.append(card);
    }
  } else if (room) {
    rows.textContent = "Loading…";
    room.send("records");
  } else showScores(records);
}
function solo(message = help) {
  room = undefined;
  connected = false;
  mode.value = "local";
  mode.disabled = false;
  play.disabled = false;
  field.reset();
  world = new Arena();
  receive(world.frame(true));
  status = { ...local.status(), score: -2 };
  setStatus(local.status());
  goHome();
  el("help").textContent = message;
}
mode.onchange = async () => {
  if (mode.value === "local") {
    void room?.leave();
    solo();
    return;
  }
  goHome();
  mode.disabled = true;
  play.disabled = true;
  el("help").textContent = "Connecting…";
  try {
    const { Client } = await import("@colyseus/sdk");
    const session = await new Client(endpoint).joinOrCreate("arena", { token });
    room = session;
    connected = true;
    field.reset();
    frame = { time: 0, actors: [], food: [], deaths: [] };
    clock = 0;
    nextInput = nextHud = 0;
    session.onMessage("frame", receive);
    session.onMessage("status", (s: Status) => {
      setStatus(s);
      play.disabled = false;
      mode.disabled = false;
    });
    session.onMessage("records", (scores: Score[]) => {
      if (el("title").textContent === "All-time records") showScores(scores);
    });
    session.onLeave(() => {
      if (room === session) solo("Disconnected. Solo mode is ready.");
    });
    el("help").textContent = help;
  } catch {
    solo("Server unavailable. Solo mode is ready.");
  }
};
play.onclick = () => {
  enable();
  write("name", nickname.value);
  send({ action: "play", name: nickname.value });
};
nickname.onkeydown = (e) => {
  if (e.key === "Enter") play.click();
};
el("records").onclick = () => showDetails(false);
el("shop").onclick = () => showDetails(true);
el("back").onclick = goHome;
el("audio").onclick = () => {
  const panel = el("audio-panel");
  panel.hidden = !panel.hidden;
  el("audio").setAttribute("aria-expanded", String(!panel.hidden));
  if (!panel.hidden) enable();
};
for (const channel of ["music", "effects"] as const) {
  const slider = el(channel + "-volume") as HTMLInputElement;
  const output = el(channel + "-value");
  slider.value = String(Math.round(volumes[channel] * 100));
  output.textContent = slider.value + "%";
  slider.oninput = () => {
    setVolume(channel, Number(slider.value) / 100);
    output.textContent = slider.value + "%";
  };
}
document.addEventListener("pointerdown", (event) => {
  if (!el("audio-controls").contains(event.target as Node)) {
    el("audio-panel").hidden = true;
    el("audio").setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    el("audio-panel").hidden = true;
    el("audio").setAttribute("aria-expanded", "false");
    el("audio").focus();
  }
});
el("mute").onclick = () => {
  const muted = toggle();
  el("mute").textContent = muted ? "Unmute" : "Mute all";
  el("waves").setAttribute(
    "d",
    muted ? "M16 9l6 6m0-6-6 6" : "M16 9q3 3 0 6M19 5q6 7 0 14",
  );
};
el("end").onclick = () => {
  if (!adPlaying) send({ action: "finish" });
};
el("revive").onclick = async () => {
  if (adPlaying) return;
  if (hasAds && !room) {
    adPlaying = true;
    pauseAudio();
    el("lost").inert = true;
    const success = await watch();
    adPlaying = false;
    enable();
    el("lost").inert = false;
    if (!success) {
      el("result").textContent = "Ad unavailable. Try again or end run.";
      return;
    }
  }
  send({ action: "revive" });
};
function aimAt(x: number, y: number, minimum = 7) {
  const d = Math.hypot(x, y);
  aim = d > minimum ? { x: x / d, y: y / d } : { x: 0, y: 0 };
}
function action(action: "attack" | "dash") {
  if (status.id) send({ action, ...aim });
}
el("strike").onpointerdown = (e) => {
  e.preventDefault();
  action("attack");
};
el("dash").onpointerdown = (e) => {
  e.preventDefault();
  action("dash");
};
window.addEventListener("keydown", (e) => {
  if (e.code === "KeyQ" && !e.repeat) action("dash");
});
function mouse(e: PointerEvent) {
  const cursor = { x: e.clientX, y: e.clientY };
  aimAt(
    cursor.x - innerWidth / 2,
    cursor.y - innerHeight / 2,
    Math.max(7, 5 * field.scaleFactor),
  );
}
const game = el("game");
game.onpointerdown = (e) => {
  if (!status.id) return;
  if (e.pointerType === "mouse") {
    mouse(e);
    if (!e.button) action("attack");
    return;
  }
  if (joystick) return;
  game.setPointerCapture(e.pointerId);
  joystick = { id: e.pointerId, x: e.clientX, y: e.clientY };
  const stick = el("stick");
  stick.hidden = false;
  stick.style.left = e.clientX + "px";
  stick.style.top = e.clientY + "px";
  stick.firstElementChild!.setAttribute("style", "");
};
game.onpointermove = (e) => {
  if (!status.id) return;
  if (e.pointerType === "mouse") {
    mouse(e);
    return;
  }
  if (joystick?.id !== e.pointerId) return;
  const x = e.clientX - joystick.x,
    y = e.clientY - joystick.y;
  aimAt(x, y);
  const d = Math.min(30, Math.hypot(x, y));
  el("stick").firstElementChild!.setAttribute(
    "style",
    "transform:translate(" + aim.x * d + "px," + aim.y * d + "px)",
  );
};
game.onlostpointercapture = (e) => {
  if (joystick?.id === e.pointerId) idle();
};
window.addEventListener("blur", idle);
function hud(me: View) {
  const need = required(me.level);
  el("level").textContent = "Level " + me.level;
  el("xp").textContent =
    me.level === 30
      ? "MAX LEVEL"
      : Math.floor(me.xp) + " / " + Math.ceil(need) + " XP";
  (el("bar") as HTMLProgressElement).value = me.level === 30 ? 1 : me.xp / need;
  el("coins").textContent = String(status.gold + Math.floor(me.total / 10));
  const wait = Math.max(0, me.dashReady - clock);
  el("count").textContent = wait
    ? wait.toFixed(1)
    : matchMedia("(pointer:coarse)").matches
      ? ""
      : "Q";
  el("count").style.background = wait
    ? "conic-gradient(#10172bca " +
      (wait / cooldown) * 360 +
      "deg,transparent 0)"
    : "";
  const x = (me.x / width) * 100,
    y = (me.y / height) * 100;
  const scope = el("scope").style,
    dot = el("dot").style;
  dot.left = x + "%";
  dot.top = y + "%";
  const sw = (field.viewportWidth / field.scaleFactor / width) * 100,
    sh = (field.viewportHeight / field.scaleFactor / height) * 100;
  scope.left = x - sw / 2 + "%";
  scope.top = y - sh / 2 + "%";
  scope.width = sw + "%";
  scope.height = sh + "%";
  const leaders = el("leaders");
  leaders.innerHTML = "<header>Leaderboard<span>TOTAL XP</span></header>";
  for (const a of [...frame.actors]
    .sort((a, b) => b.total - a.total)
    .slice(0, 6)) {
    const row = document.createElement("div"),
      value = document.createElement("span");
    row.className = "row" + (a === me ? " me" : "");
    value.textContent = String(Math.floor(a.total));
    row.append(a.name, value);
    leaders.append(row);
  }
}
function loop(dt: number) {
  if (adPlaying) return;
  if (!connected) {
    acc += dt;
    while (acc >= step) {
      world.tick();
      acc -= step;
    }
    receive(world.frame());
    world.clear();
    setStatus(local.status());
  } else clock = clamp(clock + dt, frame.time, frame.time + 0.08);
  const me = frame.actors.find((a) => a.id === status.id);
  if (me) {
    if (clock >= nextInput) {
      send({ action: "move", ...aim });
      nextInput = clock + 1 / 28;
    }
    if (clock >= nextHud) {
      hud(me);
      nextHud = clock + 0.07;
    }
  }
  if (status.expires)
    (el("timer") as HTMLProgressElement).value = Math.max(
      0,
      status.expires - clock,
    );
  field.draw(frame, me, clock, dt);
}
window.addEventListener("pagehide", () => {
  if (!connected) {
    world.leave(local);
    world.balance();
  }
});
const field = new Field(() => {
  field.receive(frame);
  play.disabled = false;
  el("help").textContent = help;
  void prepareAds().then((ready) => {
    hasAds = ready;
    if (ready && !room) el("revive").textContent = "Watch ad to revive";
  });
}, loop);
new Phaser.Game({
  type: navigator.maxTouchPoints > 0 ? Phaser.CANVAS : Phaser.AUTO,
  parent: "game",
  scale: { mode: Phaser.Scale.NONE, width: "100%", height: "100%" },
  backgroundColor: "#142431",
  scene: field,
  banner: false,
  input: { mouse: false, touch: false, keyboard: false },
});
