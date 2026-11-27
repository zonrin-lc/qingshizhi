import { Application, Container, Graphics } from 'pixi.js';

export interface DiceRisk {
  roll: number;
  rate: number;
  success: boolean;
}

const SIZE = 64;
const INK = 0x3a3630;
const PAPER = 0xf5efe2;
const RED = 0xb03a2e;

const PIP_OFF = SIZE * 0.22;
const PIP_PATTERNS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [[-PIP_OFF, -PIP_OFF], [PIP_OFF, PIP_OFF]],
  3: [[-PIP_OFF, -PIP_OFF], [0, 0], [PIP_OFF, PIP_OFF]],
  4: [[-PIP_OFF, -PIP_OFF], [PIP_OFF, -PIP_OFF], [-PIP_OFF, PIP_OFF], [PIP_OFF, PIP_OFF]],
  5: [[-PIP_OFF, -PIP_OFF], [PIP_OFF, -PIP_OFF], [0, 0], [-PIP_OFF, PIP_OFF], [PIP_OFF, PIP_OFF]],
  6: [[-PIP_OFF, -PIP_OFF], [-PIP_OFF, 0], [-PIP_OFF, PIP_OFF], [PIP_OFF, -PIP_OFF], [PIP_OFF, 0], [PIP_OFF, PIP_OFF]],
};

function drawDie(g: Graphics, face: number, failed: boolean): void {
  g.clear();
  g.roundRect(3, 3, SIZE - 6, SIZE - 6, 12);
  g.fill(PAPER);
  g.stroke({ width: 2.5, color: failed ? 0x8a8478 : INK });
  const pips = PIP_PATTERNS[face] ?? [[0, 0] as [number, number]];
  const big = face === 1 || face === 4;
  const r = big ? SIZE * 0.085 : SIZE * 0.055;
  for (const [dx, dy] of pips) {
    g.circle(SIZE / 2 + dx, SIZE / 2 + dy, r);
    g.fill(big && !failed ? RED : INK);
  }
}

export function mountDice(host: HTMLElement, risk: DiceRisk | null): () => void {
  const finalFace = risk
    ? Math.min(6, Math.max(1, Math.ceil((risk.roll / 100) * 6)))
    : 1 + Math.floor(Math.random() * 6);
  const failed = risk ? !risk.success : false;

  const app = new Application();
  let destroyed = false;
  let tickerFn: ((ticker: { deltaMS: number }) => void) | null = null;

  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    try {
      if (tickerFn) app.ticker.remove(tickerFn);
      app.destroy(true, { children: true });
    } catch {
      /* init may not have finished */
    }
  };

  const forceDestroy = (): void => {
    destroyed = true;
    try {
      if (tickerFn) app.ticker.remove(tickerFn);
      app.destroy(true, { children: true });
    } catch {
      /* ignore */
    }
  };

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const ready = app.init({
    width: SIZE,
    height: SIZE,
    backgroundAlpha: 0,
    antialias: true,
    resolution: Math.min(2, window.devicePixelRatio || 1),
    autoDensity: true,
  });

  ready
    .then(() => {
      if (destroyed) {
        forceDestroy();
        return;
      }
      app.canvas.classList.add('dice-canvas');
      host.append(app.canvas);

      const root = new Container();
      root.pivot.set(SIZE / 2, SIZE / 2);
      root.position.set(SIZE / 2, SIZE / 2);
      app.stage.addChild(root);
      const die = new Graphics();
      root.addChild(die);

      if (failed) root.alpha = 0.85;

      if (reduced) {
        drawDie(die, finalFace, failed);
        return;
      }

      const t0 = performance.now();
      const SHAKE_MS = 650;
      const LAND_MS = 900;
      let face = 1 + Math.floor(Math.random() * 6);
      drawDie(die, face, failed);
      let lastSwap = t0;

      tickerFn = (): void => {
        const now = performance.now();
        const t = now - t0;
        if (t >= LAND_MS) {
          app.ticker.remove(tickerFn!);
          tickerFn = null;
          drawDie(die, finalFace, failed);
          root.rotation = 0;
          root.scale.set(1, 1);
          return;
        }
        if (t < SHAKE_MS) {
          if (now - lastSwap >= 70) {
            lastSwap = now;
            let next = 1 + Math.floor(Math.random() * 6);
            if (next === face) next = (next % 6) + 1;
            face = next;
            drawDie(die, face, failed);
          }
          root.rotation = (Math.random() - 0.5) * 1.2;
          root.position.set(SIZE / 2 + (Math.random() - 0.5) * 6, SIZE / 2 + (Math.random() - 0.5) * 6);
          return;
        }
        // 收势：ease-out 归位到最终面
        const k = (t - SHAKE_MS) / (LAND_MS - SHAKE_MS);
        const ease = 1 - (1 - k) * (1 - k);
        drawDie(die, finalFace, failed);
        root.rotation = (1 - ease) * (root.rotation || 0);
        root.position.set(SIZE / 2, SIZE / 2);
        const squash = 1 + 0.15 * Math.sin(ease * Math.PI);
        root.scale.set(squash, 2 - squash);
      };
      app.ticker.add(tickerFn);
    })
    .catch(() => {
      /* Pixi init failed; text dice still runs */
    });

  return destroy;
}
