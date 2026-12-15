import * as THREE from 'three';
import { SoundFX } from '../audio/SoundFX';
import { BaseType, CupState, CupType, FlavorType, GarnishType, MixType } from '../data/recipes';
import { ActionCamera } from '../engine/ActionCamera';
import { DebugStats } from '../engine/SpriteStackRenderer';
import { GameController, UIStateSnapshot } from '../game/GameController';
import { getIngredientSvg, renderOrderTicketHtml } from './OrderTicketView';

const ONBOARDING_KEY = 'kwench_onboarded_v1';

const ICON_SOUND_ON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const ICON_SOUND_OFF = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

interface DeckActionSpec {
  id: string;
  label: string;
  icon: string;
  chosen: boolean;
  onPress: () => void;
}

export class UIManager {
  private readonly game: GameController;
  private readonly sound: SoundFX;
  private readonly camera: ActionCamera;

  private readonly hudShiftLabel = document.getElementById('hud-shift-label')!;
  private readonly hudQuotaText = document.getElementById('hud-quota-text')!;
  private readonly hudLivesEl = document.getElementById('hud-lives')!;
  private readonly hudScoreText = document.getElementById('hud-score-text')!;
  private readonly hudQuotaFill = document.getElementById('hud-quota-fill')!;
  private readonly hudStreak = document.getElementById('hud-streak')!;
  private readonly hudTimer = document.getElementById('hud-timer')!;
  private readonly orderTicketsEl = document.getElementById('order-tickets')!;

  private readonly stageZoneEl = document.getElementById('stage-zone')!;
  private readonly canvasEl = document.getElementById('game-canvas') as HTMLCanvasElement;
  private readonly stageToastEl = document.getElementById('stage-toast')!;
  private readonly debugOverlayEl = document.getElementById('debug-overlay')!;
  private readonly dbgFpsEl = document.getElementById('dbg-fps')!;
  private readonly dbgDrawsEl = document.getElementById('dbg-draws')!;
  private readonly dbgTrisEl = document.getElementById('dbg-tris')!;
  private readonly dbgDprEl = document.getElementById('dbg-dpr')!;
  private readonly dbgPoolEl = document.getElementById('dbg-pool')!;
  private readonly dbgSlicesEl = document.getElementById('dbg-slices')!;

  private readonly deckTabsEl = document.getElementById('deck-tabs')!;
  private readonly deckActionsEl = document.getElementById('deck-actions')!;
  private readonly btnTrash = document.getElementById('btn-trash') as HTMLButtonElement;
  private readonly btnServe = document.getElementById('btn-serve') as HTMLButtonElement;

  private readonly btnDebug = document.getElementById('btn-debug')!;
  private readonly btnMute = document.getElementById('btn-mute')!;

  // Streamlined overlays
  private readonly overlayOnboarding = document.getElementById('overlay-onboarding')!;
  private readonly overlayQuickstart = document.getElementById('overlay-quickstart')!;
  private readonly overlayResults = document.getElementById('overlay-results')!;

  private readonly resultsBadgeEl = document.getElementById('results-badge')!;
  private readonly resultsHeadlineEl = document.getElementById('results-headline')!;
  private readonly resultsSublineEl = document.getElementById('results-subline')!;
  private readonly resScoreEl = document.getElementById('res-score')!;
  private readonly resStreakEl = document.getElementById('res-streak')!;
  private readonly resMistakesEl = document.getElementById('res-mistakes')!;
  private readonly btnResPrimary = document.getElementById('btn-res-primary') as HTMLButtonElement;

  private debugVisible = false;
  private hasOnboarded = false;

  private lastSnap: UIStateSnapshot | null = null;
  private lastTimerDisplay = '';
  private lastOrdersSig = '';
  private lastLives = -1;
  private lastDeckSig = '';
  private lastToastId = -1;
  private currentDeckActions: DeckActionSpec[] = [];

  private readonly projVec = new THREE.Vector3();
  private swipeStartX = 0;
  private swipeStartY = 0;

  constructor(game: GameController, sound: SoundFX, camera: ActionCamera) {
    this.game = game;
    this.sound = sound;
    this.camera = camera;

    this.hasOnboarded = this.readOnboardedFlag();
    this.btnMute.innerHTML = ICON_SOUND_ON;
    this.bindControls();
  }

  private readOnboardedFlag(): boolean {
    try {
      return window.localStorage.getItem(ONBOARDING_KEY) === '1';
    } catch {
      return false;
    }
  }

  private writeOnboardedFlag(): void {
    this.hasOnboarded = true;
    try {
      window.localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  private bindControls(): void {
    const unlockAudio = () => this.sound.unlock();
    window.addEventListener('pointerdown', unlockAudio, { once: true });

    this.btnDebug.addEventListener('click', () => {
      this.toggleDebug();
    });

    this.btnMute.addEventListener('click', () => {
      const next = !this.sound.isMuted();
      this.sound.setMuted(next);
      this.btnMute.innerHTML = next ? ICON_SOUND_OFF : ICON_SOUND_ON;
      this.btnMute.classList.toggle('is-on', next);
    });

    // Order ticket focusing
    this.orderTicketsEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-order-index]');
      if (!btn) return;
      this.game.focusOrder(Number(btn.dataset.orderIndex));
    });

    // Bottom station tabs & Thumb Deck controls
    this.deckTabsEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-station]');
      if (!btn) return;
      this.game.setDeckStation(Number(btn.dataset.station));
    });

    this.btnTrash.addEventListener('click', () => this.game.trashCup());
    this.btnServe.addEventListener('click', () => this.game.serveCup());

    // Onboarding & Quick Start
    document
      .getElementById('btn-onboarding-start')!
      .addEventListener('click', () => {
        this.sound.unlock();
        this.sound.uiTap();
        this.writeOnboardedFlag();
        this.game.startGame();
      });

    document.getElementById('btn-quick-start')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.uiTap();
      this.game.startGame();
    });

    document
      .getElementById('btn-show-onboarding')!
      .addEventListener('click', () => {
        this.sound.uiTap();
        this.overlayQuickstart.classList.add('hidden');
        this.overlayOnboarding.classList.remove('hidden');
      });

    // Results single primary button
    this.btnResPrimary.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.uiTap();
      if (this.lastSnap?.resultWin) {
        this.game.startNextShift();
      } else {
        this.game.replayShift();
      }
    });

    // Stage swipe to flip tabs & tap-on-barista crew cycle
    this.stageZoneEl.addEventListener('pointerdown', (e) => {
      this.swipeStartX = e.clientX;
      this.swipeStartY = e.clientY;
    });

    this.stageZoneEl.addEventListener('pointerup', (e) => {
      if (this.lastSnap?.phase !== 'playing') return;
      const dx = e.clientX - this.swipeStartX;
      const dy = e.clientY - this.swipeStartY;
      if (Math.abs(dx) > 44 && Math.abs(dy) < 52) {
        this.game.moveStation(dx > 0 ? -1 : 1);
        return;
      }
      if (
        e.target === this.canvasEl &&
        Math.abs(dx) < 10 &&
        Math.abs(dy) < 10
      ) {
        this.handleCanvasTap(e.clientX, e.clientY);
      }
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Backquote' || e.code === 'F3') {
        e.preventDefault();
        this.toggleDebug();
        return;
      }

      if (this.lastSnap?.phase === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.sound.unlock();
          if (!this.hasOnboarded) {
            this.writeOnboardedFlag();
          }
          this.game.startGame();
        }
        return;
      }

      if (this.lastSnap?.phase === 'results') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.btnResPrimary.click();
        }
        return;
      }

      if (this.lastSnap?.phase !== 'playing') return;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyQ') {
        e.preventDefault();
        this.game.moveStation(-1);
      } else if (
        e.code === 'ArrowRight' ||
        e.code === 'KeyD' ||
        e.code === 'KeyE' ||
        e.code === 'Tab'
      ) {
        e.preventDefault();
        this.game.moveStation(1);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.game.serveCup();
      } else if (e.code === 'Backspace' || e.code === 'Delete') {
        e.preventDefault();
        this.game.trashCup();
      } else if (e.code.startsWith('Digit')) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        if (idx >= 0 && idx < this.currentDeckActions.length) {
          e.preventDefault();
          this.currentDeckActions[idx].onPress();
        }
      }
    });
  }

  private handleCanvasTap(clientX: number, clientY: number): void {
    const rect = this.canvasEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.projVec.set(this.game.getBaristaX(), 1.15, -0.9);
    this.projVec.project(this.camera.camera);

    const screenX = rect.left + (this.projVec.x * 0.5 + 0.5) * rect.width;
    const screenY = rect.top + (-this.projVec.y * 0.5 + 0.5) * rect.height;

    const dist = Math.hypot(clientX - screenX, clientY - screenY);
    if (dist <= Math.min(rect.width, rect.height) * 0.19) {
      this.game.cycleBarista();
    }
  }

  public toggleDebug(): void {
    this.debugVisible = !this.debugVisible;
    this.debugOverlayEl.classList.toggle('hidden', !this.debugVisible);
    this.btnDebug.classList.toggle('is-on', this.debugVisible);
  }

  public updateDebugStats(stats: DebugStats): void {
    if (!this.debugVisible) return;
    this.dbgFpsEl.textContent = String(stats.fps);
    this.dbgDrawsEl.textContent = String(stats.drawCalls);
    this.dbgTrisEl.textContent = String(stats.triangles);
    this.dbgDprEl.textContent = stats.dpr.toFixed(2);
    this.dbgPoolEl.textContent = `${stats.activeParticles}/256`;
    this.dbgSlicesEl.textContent = String(
      stats.opaqueInstances + stats.glassInstances
    );
  }

  public updateTimerDisplay(seconds: number): void {
    const s = Math.max(0, Math.ceil(seconds));
    const mm = Math.floor(s / 60);
    const ss = s % 60;
    const text = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    if (text !== this.lastTimerDisplay) {
      this.lastTimerDisplay = text;
      this.hudTimer.textContent = text;
      this.hudTimer.classList.toggle('is-urgent', s <= 15 && s > 0);
    }
  }

  public renderSnapshot(snap: UIStateSnapshot): void {
    this.lastSnap = snap;

    const isTitle = snap.phase === 'title';
    this.overlayOnboarding.classList.toggle(
      'hidden',
      !(isTitle && !this.hasOnboarded)
    );
    this.overlayQuickstart.classList.toggle(
      'hidden',
      !(isTitle && this.hasOnboarded)
    );
    this.overlayResults.classList.toggle('hidden', snap.phase !== 'results');

    if (snap.phase === 'results') {
      this.resultsBadgeEl.textContent = snap.resultBadge;
      this.resultsHeadlineEl.textContent = snap.resultHeadline;
      this.resultsSublineEl.textContent = snap.resultSubline;
      this.resScoreEl.textContent = String(snap.score);
      this.resStreakEl.textContent = `${snap.bestStreak}x`;
      this.resMistakesEl.textContent = String(snap.mistakes);
      this.btnResPrimary.textContent = snap.resultPrimaryLabel;
    }

    // HUD top bar
    this.hudShiftLabel.textContent = `Shift ${snap.shiftId}`;
    this.hudQuotaText.textContent = `${snap.completed} / ${snap.quota}`;
    if (this.lastLives !== snap.lives) {
      const hurtIdx =
        this.lastLives !== -1 && snap.lives < this.lastLives ? snap.lives : -1;
      const hearts: string[] = [];
      for (let i = 0; i < snap.maxLives; i++) {
        const cls =
          i < snap.lives
            ? 'is-alive'
            : i === hurtIdx
              ? 'is-lost is-hurt'
              : 'is-lost';
        hearts.push(
          `<svg class="life-heart ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`
        );
      }
      this.hudLivesEl.innerHTML = hearts.join('');
      this.lastLives = snap.lives;
    }
    this.hudScoreText.textContent = `${snap.score} pts`;
    const pct = Math.min(100, (snap.completed / Math.max(1, snap.quota)) * 100);
    this.hudQuotaFill.style.width = `${pct}%`;

    this.hudStreak.classList.toggle('hidden', snap.streak < 2);
    this.hudStreak.textContent = `x${snap.streak}`;
    this.updateTimerDisplay(snap.timeRemaining);

    // Bottom station tabs
    this.deckTabsEl.querySelectorAll<HTMLElement>('.deck-tab').forEach((el) => {
      const idx = Number(el.dataset.station);
      const status = snap.stationStatuses[idx] ?? 'pending';
      el.classList.toggle('is-active', idx === snap.deckStation);
      el.classList.toggle('is-done', status === 'done');
      el.classList.toggle('is-wrong', status === 'wrong');
    });

    // Toast
    if (snap.toastId !== this.lastToastId) {
      this.lastToastId = snap.toastId;
      if (snap.toastText) {
        this.stageToastEl.textContent = snap.toastText;
        this.stageToastEl.className = `stage-toast toast-${snap.toastKind}`;
      } else {
        this.stageToastEl.classList.add('hidden');
      }
    } else if (!snap.toastText) {
      this.stageToastEl.classList.add('hidden');
    }

    // Order tickets
    const orderSig = JSON.stringify({
      orders: snap.activeOrders.map((o) => o.orderId),
      focus: snap.focusedOrderIndex,
      cup: [
        snap.cup.cupType,
        snap.cup.hasIce,
        snap.cup.base,
        snap.cup.flavor,
        snap.cup.mix,
        snap.cup.garnish,
        snap.cup.hasStraw
      ]
    });
    if (orderSig !== this.lastOrdersSig) {
      this.lastOrdersSig = orderSig;
      this.orderTicketsEl.innerHTML = snap.activeOrders
        .map((ord, idx) =>
          renderOrderTicketHtml(
            ord.recipe,
            idx === snap.focusedOrderIndex,
            snap.cup,
            idx
          )
        )
        .join('');
    }

    // Thumb Deck action buttons
    const deckSig = JSON.stringify({
      phase: snap.phase,
      station: snap.deckStation,
      perfect: snap.isFocusedCupPerfect,
      cup: [
        snap.cup.cupType,
        snap.cup.hasIce,
        snap.cup.base,
        snap.cup.flavor,
        snap.cup.mix,
        snap.cup.garnish,
        snap.cup.hasStraw
      ]
    });
    if (deckSig !== this.lastDeckSig) {
      this.lastDeckSig = deckSig;
      this.rebuildDeck(snap);
    }
  }

  private rebuildDeck(snap: UIStateSnapshot): void {
    this.btnServe.disabled = !snap.cup.cupType;
    this.btnServe.classList.toggle('is-ready', snap.isFocusedCupPerfect);
    this.btnTrash.disabled = !snap.cup.cupType;

    const actions = this.getStationActions(snap.deckStation, snap.cup);
    this.currentDeckActions = actions;
    this.deckActionsEl.className =
      actions.length >= 4 ? 'deck-center-pad is-wrap' : 'deck-center-pad';
    this.deckActionsEl.innerHTML = '';

    for (const act of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tactile-btn ing-btn ${act.chosen ? 'is-chosen' : ''}`;
      btn.dataset.actionId = act.id;
      btn.innerHTML = `${getIngredientSvg(act.icon)}<span class="ing-label">${act.label}</span>`;
      btn.addEventListener('click', act.onPress);
      this.deckActionsEl.appendChild(btn);
    }
  }

  private getStationActions(station: number, cup: CupState): DeckActionSpec[] {
    if (station === 0) {
      const pickCup = (t: CupType) => () => this.game.selectCup(t);
      return [
        {
          id: 'cup_clear',
          label: 'Clear Cup',
          icon: 'cup_clear',
          chosen: cup.cupType === 'clear',
          onPress: pickCup('clear')
        },
        {
          id: 'cup_frosted',
          label: 'Frosted',
          icon: 'cup_frosted',
          chosen: cup.cupType === 'frosted',
          onPress: pickCup('frosted')
        },
        {
          id: 'ice',
          label: 'Add Ice',
          icon: 'ice',
          chosen: cup.hasIce,
          onPress: () => this.game.toggleIce()
        }
      ];
    }

    if (station === 1) {
      const pickBase = (b: BaseType) => () => this.game.selectBase(b);
      return [
        {
          id: 'base_lemonade',
          label: 'Lemonade',
          icon: 'base_lemonade',
          chosen: cup.base === 'lemonade',
          onPress: pickBase('lemonade')
        },
        {
          id: 'base_milkshake',
          label: 'Milkshake',
          icon: 'base_milkshake',
          chosen: cup.base === 'milkshake',
          onPress: pickBase('milkshake')
        },
        {
          id: 'base_coffee',
          label: 'Espresso Milk',
          icon: 'base_coffee',
          chosen: cup.base === 'coffee',
          onPress: pickBase('coffee')
        }
      ];
    }

    if (station === 2) {
      const pickFlavor = (f: FlavorType) => () => this.game.selectFlavor(f);
      return [
        {
          id: 'flavor_cherry',
          label: 'Cherry Boba',
          icon: 'flavor_cherry',
          chosen: cup.flavor === 'cherry',
          onPress: pickFlavor('cherry')
        },
        {
          id: 'flavor_strawberry',
          label: 'Berry Boba',
          icon: 'flavor_strawberry',
          chosen: cup.flavor === 'strawberry',
          onPress: pickFlavor('strawberry')
        },
        {
          id: 'flavor_strawberry_puree',
          label: 'Berry Puree',
          icon: 'flavor_strawberry_puree',
          chosen: cup.flavor === 'strawberry_puree',
          onPress: pickFlavor('strawberry_puree')
        },
        {
          id: 'flavor_chocolate',
          label: 'Chocolate',
          icon: 'flavor_chocolate',
          chosen: cup.flavor === 'chocolate',
          onPress: pickFlavor('chocolate')
        },
        {
          id: 'flavor_caramel',
          label: 'Caramel',
          icon: 'flavor_caramel',
          chosen: cup.flavor === 'caramel',
          onPress: pickFlavor('caramel')
        },
      ];
    }

    if (station === 3) {
      const pickMix = (m: MixType) => () => this.game.applyMix(m);
      return [
        {
          id: 'mix_fizz',
          label: 'Carbonate',
          icon: 'mix_fizz',
          chosen: cup.mix === 'fizz',
          onPress: pickMix('fizz')
        },
        {
          id: 'mix_blend',
          label: 'Blend / Stir',
          icon: 'mix_blend',
          chosen: cup.mix === 'blend',
          onPress: pickMix('blend')
        }
      ];
    }

    const pickGarnish = (g: GarnishType) => () => this.game.selectGarnish(g);
    return [
      {
        id: 'top_oreo',
        label: 'Oreo Crumbs',
        icon: 'top_oreo',
        chosen: cup.garnish === 'oreo',
        onPress: pickGarnish('oreo')
      },
      {
        id: 'top_speculoos',
        label: 'Speculoos',
        icon: 'top_speculoos',
        chosen: cup.garnish === 'speculoos',
        onPress: pickGarnish('speculoos')
      },
      {
        id: 'top_shortcake',
        label: 'Shortcake',
        icon: 'top_shortcake',
        chosen: cup.garnish === 'shortcake',
        onPress: pickGarnish('shortcake')
      },
      {
        id: 'top_lemon',
        label: 'Lemon Wedge',
        icon: 'top_lemon',
        chosen: cup.garnish === 'lemon',
        onPress: pickGarnish('lemon')
      },
      {
        id: 'top_straw',
        label: 'Pink Straw',
        icon: 'top_straw',
        chosen: cup.hasStraw,
        onPress: () => this.game.snapStraw()
      }
    ];
  }
}
