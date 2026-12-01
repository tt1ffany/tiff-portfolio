import { MeshSimple } from "pixi.js";
import type { Texture } from "pixi.js";
import { POND } from "./config";

export type Vec = { x: number; y: number };

const ACROSS = [0, 0.25, 0.5, 0.75, 1]; // mesh rows, fin edge to fin edge

export class Koi {
  readonly view: MeshSimple;
  readonly shadow: MeshSimple;
  private spine: Vec[]; // where the body is
  private center: Vec[]; // spine + tail wiggle
  private vertices = new Float32Array(POND.segments * ACROSS.length * 2);
  private base: number; // scale that gives POND.fishLength
  private size: number;
  private angle = Math.random() * Math.PI * 2;
  private speed = 40; // px per second
  private phase = Math.random() * 10;
  private texLength: number;
  private texWidth: number;
  x: number;
  y: number;

  constructor(texture: Texture, width: number, height: number) {
    this.x = Math.random() * width;
    this.y = Math.random() * height;
    this.texLength = texture.width;
    this.texWidth = texture.height;
    this.base = POND.fishLength / texture.width; // any art size works
    this.size = this.base * (0.75 + Math.random() * 0.3);
    const gap = (this.texLength / (POND.segments - 1)) * this.size;
    this.spine = Array.from({ length: POND.segments }, (_, i) => ({
      x: this.x - Math.cos(this.angle) * i * gap,
      y: this.y - Math.sin(this.angle) * i * gap,
    }));
    this.center = this.spine.map((p) => ({ x: p.x, y: p.y }));
    this.shape();

    // A grid of triangles with the fish image stretched over it
    const rows = ACROSS.length;
    const uvs = new Float32Array(this.vertices.length);
    const indices: number[] = [];
    for (let i = 0; i < POND.segments; i++) {
      for (let j = 0; j < rows; j++) {
        const k = i * rows + j;
        uvs[k * 2] = i / (POND.segments - 1);
        uvs[k * 2 + 1] = ACROSS[j];
        if (i < POND.segments - 1 && j < rows - 1) {
          indices.push(k, k + rows, k + 1, k + 1, k + rows, k + rows + 1);
        }
      }
    }
    this.view = new MeshSimple({
      texture,
      vertices: this.vertices,
      uvs,
      indices: new Uint32Array(indices),
    });
    this.shadow = new MeshSimple({
      texture,
      vertices: this.vertices,
      uvs, // same vertices, so it moves too
      indices: new Uint32Array(indices),
    });
    this.shadow.tint = 0x000000;
    this.shadow.alpha = 0.2;
    this.shadow.position.set(14, 22);
  }

  get mouth(): Vec {
    return { x: this.x, y: this.y };
  }

  grow() {
    this.size = Math.min(this.size + this.base * 0.04, this.base * 1.4);
  }

  update(
    dt: number,
    width: number,
    height: number,
    food: Vec | null,
    lure: Vec | null,
    threat: Vec | null,
  ) {
    // 1. Decide where to head. Priority: flee, edges, food, cursor, wander.
    let target = this.angle + (Math.random() - 0.5) * 1.2;
    let cruise = 40;
    let turnRate = 1.2;
    const margin = 80;

    if (
      threat &&
      Math.hypot(this.x - threat.x, this.y - threat.y) < POND.fleeRadius
    ) {
      target = Math.atan2(this.y - threat.y, this.x - threat.x);
      cruise = 150;
      turnRate = 4;
    } else if (
      this.x < margin ||
      this.x > width - margin ||
      this.y < margin ||
      this.y > height - margin
    ) {
      target = Math.atan2(height / 2 - this.y, width / 2 - this.x);
      turnRate = 1.8;
    } else if (food) {
      target = Math.atan2(food.y - this.y, food.x - this.x);
      cruise = 90;
      turnRate = 3;
    } else if (lure) {
      const away = Math.hypot(lure.x - this.x, lure.y - this.y);
      if (away > 85 && away < POND.lureRadius) {
        // gather, but don't pile up
        target = Math.atan2(lure.y - this.y, lure.x - this.x);
        cruise = 65;
        turnRate = 2;
      }
    }

    // 2. Turn and accelerate smoothly.
    const diff = Math.atan2(
      Math.sin(target - this.angle),
      Math.cos(target - this.angle),
    );
    this.angle += Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
    this.speed += (cruise - this.speed) * Math.min(1, dt * 2);
    this.x += Math.cos(this.angle) * this.speed * dt;
    this.y += Math.sin(this.angle) * this.speed * dt;

    // 3. Follow the leader: each joint trails the one in front.
    const gap = (this.texLength / (POND.segments - 1)) * this.size;
    this.spine[0].x = this.x;
    this.spine[0].y = this.y;
    for (let i = 1; i < this.spine.length; i++) {
      const prev = this.spine[i - 1];
      const cur = this.spine[i];
      const a = Math.atan2(cur.y - prev.y, cur.x - prev.x);
      cur.x = prev.x + Math.cos(a) * gap;
      cur.y = prev.y + Math.sin(a) * gap;
    }

    // 4. Tail wiggle: a sine wave that gets stronger toward the tail.
    this.phase += dt * (3 + this.speed * 0.06);
    for (let i = 0; i < this.spine.length; i++) {
      const a = this.spine[Math.max(0, i - 1)];
      const b = this.spine[Math.min(this.spine.length - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const t = i / (this.spine.length - 1);
      const wave =
        Math.sin(this.phase - t * 4) *
        t *
        t *
        this.texLength *
        0.07 *
        this.size;
      this.center[i].x = this.spine[i].x - ((b.y - a.y) / len) * wave;
      this.center[i].y = this.spine[i].y + ((b.x - a.x) / len) * wave;
    }

    // 5. Lay the mesh over the new body shape.
    this.shape();
  }

  // Places each row of vertices beside the body. Outer rows sway as fins.
  private shape() {
    const last = this.center.length - 1;
    for (let i = 0; i <= last; i++) {
      const a = this.center[Math.max(0, i - 1)];
      const b = this.center[Math.min(last, i + 1)];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = -(b.y - a.y) / len; // points sideways from the body
      const ny = (b.x - a.x) / len;
      const t = i / last;
      ACROSS.forEach((v, j) => {
        const edge = Math.abs(v - 0.5) * 2; // 0 at the spine, 1 at fin tips
        const sway =
          1 + Math.sin(this.phase * 0.7 - t * 5) * 0.12 * edge * edge;
        const side = (v - 0.5) * this.texWidth * this.size * sway;
        const k = (i * ACROSS.length + j) * 2;
        this.vertices[k] = this.center[i].x + nx * side;
        this.vertices[k + 1] = this.center[i].y + ny * side;
      });
    }
  }
}
