import './styles/main.css';
import { SoundFX } from './audio/SoundFX';
import { SpriteStackRenderer } from './engine/SpriteStackRenderer';
import { TextureRegistry } from './engine/TextureRegistry';
import { GameController } from './game/GameController';
import { setUiIconResolver } from './ui/OrderTicketView';
import { UIManager } from './ui/UIManager';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const stageZone = document.getElementById('stage-zone');
  if (!canvas || !stageZone) {
    throw new Error('Missing stage canvas container');
  }

  // 1. Load studio sprite atlas, painted cafe backdrop, and compact FX tiles
  const registry = new TextureRegistry();
  await registry.init();
  setUiIconResolver((name) => registry.getIconDataUrl(name));

  // 2. Initialize low-draw-call Three.js renderer
  const renderer = new SpriteStackRenderer(canvas, registry);
  const resizeCanvas = () => {
    const rect = stageZone.getBoundingClientRect();
    renderer.resize(rect.width, rect.height);
  };
  resizeCanvas();

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => resizeCanvas());
    ro.observe(stageZone);
  }
  window.addEventListener('resize', resizeCanvas);

  // 3. Initialize Audio, GameController, and streamlined UI
  const sound = new SoundFX();
  const game = new GameController(
    sound,
    renderer.cameraCtrl,
    (kind, x, y, z, count, spread, upSpeed, settleY) =>
      renderer.spawnBurst(kind, x, y, z, count, spread, upSpeed, settleY)
  );
  const ui = new UIManager(game, sound, renderer.cameraCtrl);

  game.onUIUpdate((snap) => ui.renderSnapshot(snap));

  // Expose registry handle on window for swappable PNG sprite-sheet overrides
  (window as unknown as { __kwenchRegistry?: TextureRegistry }).__kwenchRegistry =
    registry;

  // 4. Main animation loop (zero per-frame allocations)
  let lastTime = performance.now();

  const tick = (now: number) => {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    game.update(dt);
    game.emitUIIfNeeded();

    const snap = game.getSnapshot();
    if (snap.phase === 'playing') {
      ui.updateTimerDisplay(snap.timeRemaining);
    }

    renderer.render(dt, game.getSceneRenderState());
    ui.updateDebugStats(renderer.getDebugStats());

    requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}

void bootstrap();
