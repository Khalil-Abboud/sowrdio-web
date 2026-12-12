import { makeSplat } from "./splat";
import Phaser from "phaser";
import {
  width,
  height,
  radius,
  reach,
  sweep,
  windup,
  dashDuration,
  clamp,
  type Frame,
  type View,
  type Point,
} from "../shared/arena";
const colors = [0xa4de7d, 0xffca6f, 0xfc8fa2, 0x6dd2e6, 0xc3a4fc];
const ink =
  "BC5B34 D3902F 6B8C78 779243 938542 486ED3 735584 AE3657 4B64D2 B47135 8C356E 3B9696 D89029 5441B3 7956B6 D76232 5CB5E8 7D4FB7 529255 8C6443 3F78BA A74650 4CABC6 9C3F53 852DB0 B83D32 D68032 6339A3 E9A43A C5A361"
    .split(" ")
    .map((s) => parseInt(s, 16));
function dashMotion(
  g: Phaser.GameObjects.Graphics,
  a: View,
  time: number,
  x: number,
  y: number,
  r: number,
) {
  const age = time - a.dashEnd;
  if (!a.dashEnd || age >= 0.16) return { stretch: 1, facing: a.angle };

  const phase = clamp(1 + age / dashDuration, 0, 1);
  const release = Phaser.Math.SmoothStep(age, 0, 0.16);
  const launch = Phaser.Math.SmoothStep(phase, 0, 0.3);
  const settle = Phaser.Math.SmoothStep(phase, 0.5, 1);
  const strength = launch * (1 - release);
  const stretch = 1 + 0.13 * strength - 0.07 * settle * (1 - release);
  const turn = Phaser.Math.Angle.Wrap(a.dashAngle - a.angle);
  const facing = a.angle + turn * strength;

  g.save().translateCanvas(x, y).rotateCanvas(a.dashAngle);
  for (const [offset, length, alpha] of [
    [-0.38, 1.4, 0.22],
    [0.08, 1.8, 0.17],
    [0.49, 1.05, 0.15],
  ]) {
    const start = -r * (0.7 + 0.55 * release);
    const trail = r * length * (0.35 + 0.65 * launch);
    g.fillStyle(0xb6e5f4, alpha * strength)
      .fillEllipse(start - trail / 2, offset * r, trail, r * 0.12);
  }
  g.restore();
  return { stretch, facing };
}

function sprites(scene: Phaser.Scene, a: View) {
  const sword = scene.add.image(0, 0, "weapon").setDepth(1);
  const body = scene.add.image(0, 0, "character").setDepth(2);
  const label = scene.add
    .text(0, 0, a.name, {
      fontFamily: "Segoe UI, sans-serif",
      fontStyle: "bold",
      fontSize: "54px",
      stroke: "#131727",
      strokeThickness: 12,
    })
    .setOrigin(0.5)
    .setDepth(3);
  return { x: a.x, y: a.y, sword, body, label };
}
export class Field extends Phaser.Scene {
  views = new Map<number, ReturnType<typeof sprites>>();
  effects: { a: View; t: number; image: Phaser.GameObjects.Image }[] = [];
  food = new Map<number, Point>();
  g!: Phaser.GameObjects.Graphics;
  focus: Point = { x: width / 2, y: height / 2 };
  zoom = 1;
  scaleFactor = 1;
  viewportWidth = 0;
  viewportHeight = 0;
  constructor(
    private ready: () => void,
    private loop: (dt: number) => void,
  ) {
    super("field");
  }
  preload() {
    for (const key of ["character", "weapon"])
      this.load.spritesheet(key, key + "-atlas-cartoon.png", {
        frameWidth: 144,
        frameHeight: 144,
      });
  }
  create() {
    this.g = this.add.graphics();
    this.syncViewport();
    this.ready();
  }
  private syncViewport() {
    const parent = this.scale.parent;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (!w || !h) return;

    // Use native phone resolution within a three-megapixel rendering budget.
    const ratio = Math.max(1, Math.min(window.devicePixelRatio || 1, 3,
      Math.sqrt(3_000_000 / (w * h))));
    const bufferWidth = Math.round(w * ratio);
    const bufferHeight = Math.round(h * ratio);
    const camera = this.cameras.main;
    const canvas = this.game.canvas;
    if (w === this.viewportWidth && h === this.viewportHeight &&
        canvas.width === bufferWidth && canvas.height === bufferHeight &&
        camera.width === bufferWidth && camera.height === bufferHeight) return;

    this.viewportWidth = w;
    this.viewportHeight = h;
    this.scale.resize(bufferWidth, bufferHeight);
    camera.setViewport(0, 0, bufferWidth, bufferHeight)
      .setOrigin(0, 0).setZoom(bufferWidth / w, bufferHeight / h);
    const context = this.game.context;
    if (context instanceof CanvasRenderingContext2D) context.imageSmoothingQuality = "high";
  }
  update(_: number, ms: number) {
    // Mobile browsers can report intermediate sizes while rotating or hiding toolbars.
    this.syncViewport();
    this.loop(Math.min(ms / 1000, 0.15));
  }
  reset() {
    for (const { body, sword, label } of this.views.values()) {
      body.destroy();
      sword.destroy();
      label.destroy();
    }
    this.views.clear();
    this.food.clear();
    this.clearSplats(Infinity);
    this.focus = { x: width / 2, y: height / 2 };
  }
  clearSplats(time: number) {
    this.effects = this.effects.filter(({ t, image }) => {
      if (time - t < 2) return true;
      const key = image.texture.key;
      image.destroy();
      this.textures.remove(key);
      return false;
    });
  }
  receive(frame: Frame) {
    for (const [id, x, y] of frame.food)
      if (x < 0) this.food.delete(id);
      else this.food.set(id, { x, y });
    for (const a of frame.deaths) {
      const attacker = frame.actors.find((v) => v.id === a.killerId);
      const angle = attacker
        ? Math.atan2(a.y - attacker.y, a.x - attacker.x)
        : a.angle;
      const image = makeSplat(this, ink[a.level - 1], angle);
      this.effects.push({ a, t: frame.time, image });
    }
    for (const [id, v] of this.views)
      if (!frame.actors.some((a) => a.id === id)) {
        v.body.destroy();
        v.sword.destroy();
        v.label.destroy();
        this.views.delete(id);
      }
    for (const a of frame.actors)
      if (!this.views.has(a.id)) {
        const view = sprites(this, a);
        this.views.set(a.id, view);
      }
  }
  draw(frame: Frame, me: View | undefined, time: number, dt: number) {
    const g = this.g.clear(),
      w = this.viewportWidth,
      h = this.viewportHeight;
    const progress = ((me?.level ?? 1) - 1) / 29;
    this.zoom +=
      (1 + 0.28 * progress + 0.36 * progress ** 3 - this.zoom) *
      (1 - Math.exp(-dt * 6));
    const s = (this.scaleFactor =
      clamp(
        w < h ? Math.min(w / 380, h / 555) : Math.min(w / 555, h / 369),
        0.35,
        4,
      ) / this.zoom);
    for (const a of frame.actors) {
      const v = this.views.get(a.id)!;
      const speed = 1 - Math.exp(-dt * 22);
      v.x += (a.x - v.x) * speed;
      v.y += (a.y - v.y) * speed;
    }
    if (me) {
      const v = this.views.get(me.id)!;
      this.focus = { x: v.x, y: v.y };
    }
    const left = w / 2 - this.focus.x * s,
      top = h / 2 - this.focus.y * s;
    g.fillStyle(0x1f333c).fillRect(left, top, width * s, height * s);
    g.lineStyle(1, 0x273d46);
    for (let i = 0; i <= width; i += 60)
      g.lineBetween(left + i * s, top, left + i * s, top + height * s);
    for (let i = 0; i <= height; i += 60)
      g.lineBetween(left, top + i * s, left + width * s, top + i * s);
    g.lineStyle(3, 0x547888).strokeRect(left, top, width * s, height * s);
    for (const [id, p] of this.food) {
      const x = left + p.x * s,
        y = top + p.y * s;
      if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
      g.fillStyle(colors[id % 5], 0.15)
        .fillCircle(x, y, 4.5 * s)
        .fillStyle(colors[id % 5])
        .fillCircle(x, y, 3 * s);
    }
    this.clearSplats(time);
    for (const { a, t, image } of this.effects) {
      const age = Math.max(0, time - t);
      const spread = 1 - 0.65 * Math.pow(1 - Math.min(1, age / 0.18), 3);
      image
        .setPosition(left + s * a.x, top + s * a.y)
        .setScale((radius(a.level) * s * spread) / 76)
        .setAlpha(0.88 * clamp((2 - age) / 0.48, 0, 1));
    }
    for (const a of frame.actors) {
      const v = this.views.get(a.id)!,
        { body, sword, label } = v;
      const x = left + v.x * s,
        y = top + v.y * s,
        r = radius(a.level) * s;
      const elapsed = time - a.swing,
        active = elapsed >= windup && elapsed < windup + sweep;
      const arc = active ? (elapsed - windup) / sweep : 0;
      const angle = a.angle + (arc - 0.5) * Math.PI;
      const inner = r * 0.72,
        outer = (active ? a.blade : reach(a.level)) * s,
        center = (inner + outer) / 2;
      const length = ((outer - inner) * 144) / 136;
      const { stretch, facing } = dashMotion(g, a, time, x, y, r);
      if (active)
        for (let i = 1; i <= 8; i++) {
          const start = angle - Math.min(arc * Math.PI, i * 0.12);
          g.lineStyle(s, 0xffe6a3, 0.9 - i * 0.1)
            .beginPath()
            .arc(x, y, outer - i * s, start, angle)
            .strokePath();
        }
      if (time < a.shield)
        g.fillStyle(0x42a3ff, 0.25)
          .fillCircle(x, y, r * 1.27)
          .lineStyle(2, 0x75caff)
          .strokeCircle(x, y, r * 1.27);
      sword
        .setFrame(a.level - 1)
        .setPosition(x + Math.cos(angle) * center, y + Math.sin(angle) * center)
        .setRotation(angle)
        .setDisplaySize(length, length)
        .setTint(elapsed < windup ? 0xffbe80 : 0xffffff);
      if (Math.abs(Math.cos(facing)) > 0.12)
        body.setFlipX(Math.cos(facing) < 0);
      body
        .setFrame(a.level - 1)
        .setPosition(x, y)
        .setRotation(facing + (body.flipX ? Math.PI : 0))
        .setDisplaySize(2.56 * r * stretch, (2.56 * r) / stretch);
      label
        .setPosition(x, y + r * 0.58)
        .setScale(Math.min(1 / 3, (r * 1.9) / label.width, (r * 0.031) / 3))
        .setColor(me === a ? "#aaffda" : "#ffffff");
    }
  }
}
