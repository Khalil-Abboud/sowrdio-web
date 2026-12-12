import type Phaser from "phaser";

// Bake the fluid outline once so its lobes stay fixed as it spreads.
export function makeSplat(
  scene: Phaser.Scene,
  color: number,
  direction: number,
) {
  const texture = scene.textures.createCanvas("splat-" + nextId++, 384, 384)!;
  const ctx = texture.context;
  ctx.translate(192, 192);
  ctx.scale(76, 76);
  ctx.rotate(direction);
  const random = (min: number, max: number) =>
    min + Math.random() * (max - min);
  const path = new Path2D();
  const count = 11;
  const turn = (Math.PI * 2) / count;
  const drops: { x: number; y: number; r: number; angle: number }[] = [];
  const point = (angle: number, r: number) =>
    [Math.cos(angle) * r, Math.sin(angle) * r * 0.85] as const;
  const roots = Array.from({ length: count }, (_, i) =>
    point((i - 0.5) * turn, random(0.59, 0.87)),
  );
  path.moveTo(...roots[0]);
  for (let i = 0; i < count; i++) {
    const angle = i * turn + random(-0.045, 0.045);
    const long = i === 0 || Math.random() < 0.36;
    const length = long ? random(1.34, 1.82) : random(0.97, 1.21);
    const neck = long ? 0.045 : 0.14;
    const tip = long ? random(0.055, 0.105) : random(0.09, 0.15);
    const bend = long ? random(-0.09, 0.09) : random(-0.04, 0.04);
    const end = angle + bend;
    path.bezierCurveTo(
      ...point(angle - 0.12, 0.78),
      ...point(angle - neck, 0.91),
      ...point(end - tip, length - 0.12),
    );
    path.bezierCurveTo(
      ...point(end - tip * 1.3, length + 0.11),
      ...point(end + tip * 1.3, length + 0.11),
      ...point(end + tip, length - 0.12),
    );
    path.bezierCurveTo(
      ...point(angle + neck, 0.9),
      ...point(angle + 0.14, 0.77),
      ...roots[(i + 1) % count],
    );
    const n = long ? 3 : 1;
    for (let j = 0; j < n; j++) {
      const a = end + random(-0.15, 0.15);
      const [x, y] = point(a, random(length + 0.23, 2.24));
      drops.push({ x, y, r: random(0.027, 0.095), angle: a });
    }
  }
  path.closePath();
  for (const { x, y, r, angle } of drops) {
    const drop = new Path2D();
    drop.moveTo(-2 * r, 0);
    drop.bezierCurveTo(0, -1.3 * r, r, -r, r, 0);
    drop.bezierCurveTo(r, r, 0, 1.3 * r, -2 * r, 0);
    path.addPath(
      drop,
      new DOMMatrix().translate(x, y).rotate((angle * 180) / Math.PI),
    );
  }
  ctx.fillStyle = "#" + color.toString(16).padStart(6, "0");
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  ctx.lineWidth = 0.065;
  ctx.strokeStyle = "rgba(34,8,35,.28)";
  ctx.stroke(path);
  ctx.translate(0.018, 0.035);
  ctx.strokeStyle = "rgba(255,255,255,.21)";
  ctx.lineWidth = 0.035;
  ctx.stroke(path);
  ctx.restore();
  ctx.rotate(-direction);
  const sheen = ctx.createLinearGradient(-0.3, -0.85, 0.3, 0.85);
  sheen.addColorStop(0, "rgba(255,255,255,.14)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(20,5,30,.19)");
  ctx.rotate(direction);
  ctx.fillStyle = sheen;
  ctx.fill(path);
  ctx.rotate(-direction);
  ctx.fillStyle = "rgba(255,255,255,.36)";
  ctx.beginPath();
  ctx.ellipse(-0.35, -0.32, 0.19, 0.042, -0.58, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-0.55, -0.16, 0.045, 0.03, -0.7, 0, Math.PI * 2);
  ctx.fill();
  texture.refresh();
  return scene.add.image(0, 0, texture).setDepth(0.5);
}
let nextId = 0;
