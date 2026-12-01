import {
  Application,
  Container,
  Graphics,
  Rectangle,
  Assets,
  Sprite,
} from "pixi.js";
import { POND } from "./config";
import { Koi } from "./Koi";
import type { Vec } from "./Koi";
import { createWater } from "./water";
import type { Texture } from "pixi.js";

export async function createPond(host: HTMLElement) {
  const app = new Application();
  await app.init({
    resizeTo: host,
    preference: "webgl", // our shader is GLSL only
    background: "#2f6f73",
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio, POND.maxDpr),
  });
  app.canvas.style.touchAction = "pan-y"; // let phones scroll past the hero
  app.canvas.setAttribute("aria-hidden", "true");
  host.prepend(app.canvas);

  const art = (name: string) => `${import.meta.env.BASE_URL}art/${name}`;

  // Layers, bottom to top
  const underwater = new Container();
  const shadowLayer = new Container();
  const floor = new Sprite(await Assets.load<Texture>(art("floor.webp")));
  const foodLayer = new Container();
  const fishLayer = new Container();
  const surface = new Container(); // lily pads: not distorted
  underwater.addChild(floor, shadowLayer, foodLayer, fishLayer);
  app.stage.addChild(underwater, surface);

  const water = createWater();
  underwater.filters = [water.filter];
  underwater.filterArea = new Rectangle(
    0,
    0,
    app.screen.width,
    app.screen.height,
  );

  const drawFloor = () => {
    const { width, height } = app.screen;
    const { texture } = floor;
    floor.anchor.set(0.5);
    floor.position.set(width / 2, height / 2);
    floor.scale.set(
      Math.max(width / texture.width, height / texture.height) * 1.03,
    );
    underwater.filterArea = new Rectangle(0, 0, width, height);
  };
  drawFloor();
  app.renderer.on("resize", drawFloor);

  const skins: Texture[] = await Promise.all(
    ["koi-1.webp"].map((n) => Assets.load<Texture>(art(n))),
  );
  const fish = Array.from({ length: POND.fishCount }, (_, i) => {
    const koi = new Koi(
      skins[i % skins.length],
      app.screen.width,
      app.screen.height,
    );
    fishLayer.addChild(koi.view);
    shadowLayer.addChild(koi.shadow);
    return koi;
  });

  const padTexture = await Assets.load<Texture>(art("lilypad.webp"));
  for (const [fx, fy, r] of [
    [0.1, 0.8, 75],
    [0.17, 0.88, 58],
    [0.9, 0.65, 68],
  ]) {
    const pad = new Sprite(padTexture);
    pad.anchor.set(0.5);
    pad.width = pad.height = r * 2;
    pad.label = `${fx},${fy}`;
    surface.addChild(pad);
  }

  // Input: listen on the hero so navbar and headline stay clickable
  const food: { x: number; y: number; view: Graphics }[] = [];
  let lure: Vec | null = null;
  let threat: Vec | null = null;
  let threatTime = 0;
  let down: Vec | null = null;
  let lastTrail = 0;
  let feeding = false;

  const feedButton = host.querySelector<HTMLButtonElement>(".feed");
  feedButton?.addEventListener("click", () => {
    feeding = !feeding;
    feedButton.setAttribute("aria-pressed", String(feeding));
  });

  const local = (e: PointerEvent): Vec => {
    const box = app.canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const onUi = (e: Event) =>
    (e.target as Element).closest("a, button") !== null;

  host.addEventListener("pointerdown", (e) => {
    down = onUi(e) ? null : local(e);
  });
  host.addEventListener("pointercancel", () => {
    down = null;
  }); // it was a scroll
  host.addEventListener("pointerup", (e) => {
    if (!down) return;
    const p = local(e);
    const moved = Math.hypot(p.x - down.x, p.y - down.y);
    down = null;
    if (moved > 10) return;
    water.ripple(p.x, p.y);
    if (!feeding) {
      // normal tap: fish scatter
      threat = p;
      threatTime = 0.7;
    } else if (food.length < POND.maxFood) {
      const view = new Graphics().circle(0, 0, 5).fill(0xb9824a);
      view.position.set(p.x, p.y);
      foodLayer.addChild(view);
      food.push({ x: p.x, y: p.y, view });
    }
  });
  host.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const p = local(e);
    lure = onUi(e) ? null : p; // fish gather toward the cursor
    const now = performance.now();
    if (now - lastTrail > 140) {
      water.ripple(p.x, p.y, 0.3);
      lastTrail = now;
    }
  });
  host.addEventListener("pointerleave", () => {
    lure = null;
  });

  const petalTexture = await Assets.load<Texture>(art("petal.webp"));
  const petalLayer = new Container(); // separate from the lily pads
  app.stage.addChild(petalLayer);
  const petals = Array.from({ length: 4 }, () => {
    const petal = new Sprite(petalTexture);
    petal.anchor.set(0.5);
    petal.width = petal.height = 32;
    petal.position.set(
      Math.random() * app.screen.width,
      Math.random() * app.screen.height,
    );
    petalLayer.addChild(petal);
    return petal;
  });

  let clock = 0;
  const tick = () => {
    const dt = Math.min(app.ticker.deltaMS / 1000, 0.05);
    const { width, height } = app.screen;
    clock += dt;
    water.update(dt);
    threatTime -= dt;
    if (threatTime <= 0) threat = null;

    for (const koi of fish) {
      let nearest: Vec | null = null;
      let best = Infinity;
      for (const f of food) {
        const d = Math.hypot(f.x - koi.x, f.y - koi.y);
        if (d < best) {
          best = d;
          nearest = f;
        }
      }
      koi.update(dt, width, height, nearest, lure, threat);
      // Eat anything within reach of the mouth
      const i = food.findIndex(
        (f) => Math.hypot(f.x - koi.mouth.x, f.y - koi.mouth.y) < 24,
      );
      if (i >= 0) {
        water.ripple(food[i].x, food[i].y, 0.5);
        food[i].view.destroy();
        food.splice(i, 1);
        koi.grow();
      }
    }

    petals.forEach((petal, i) => {
      petal.x = ((petal.x + 30 + dt * (6 + i * 2)) % (width + 60)) - 30;
      petal.y += Math.sin(clock * 0.6 + i) * dt * 5;
      petal.rotation += dt * 0.15 * (i % 2 ? 1 : -1);
    });

    surface.children.forEach((pad, i) => {
      const [fx, fy] = pad.label.split(",").map(Number);
      pad.position.set(fx * width, fy * height + Math.sin(clock + i) * 3);
      pad.rotation = Math.sin(clock * 0.4 + i * 2) * 0.06;
    });
  };
  app.ticker.add(tick);

  // Only animate when the pond can be seen
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let visible = true;
  const sync = () => {
    if (visible && !document.hidden && !still) app.start();
    else app.stop();
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(host);
  document.addEventListener("visibilitychange", sync);
  if (still) {
    if (feedButton) feedButton.hidden = true;
    tick();
    app.render();
    app.renderer.on("resize", () => {
      tick();
      app.render();
    });
  }
  sync();
}
