import { SoundFX } from '../audio/SoundFX';
import { CREW_BY_ID, getRandomBarista, KWENCH_CREW } from '../data/crew';
import {
  BaseType,
  createEmptyCup,
  CupState,
  CupType,
  evaluateCup,
  EvaluationResult,
  FlavorType,
  GarnishType,
  getRecipesForTiers,
  MixType,
  mulberry32,
  Recipe,
  SHIFTS,
  StepKey,
  StepStatus
} from '../data/recipes';
import {
  BaristaAnim,
  ParticleKind,
  PourStreamKind,
  RenderCupEntry,
  SceneRenderState,
  STATION_X
} from '../engine/SpriteStackRenderer';
import { ActionCamera } from '../engine/ActionCamera';

export type GamePhase = 'title' | 'playing' | 'results';

export interface ActiveOrder {
  orderId: string;
  recipe: Recipe;
  isNewSlam: boolean;
  slamTimer: number;
}

export interface UIStateSnapshot {
  phase: GamePhase;
  shiftId: number;
  shiftTitle: string;
  autoBelt: boolean;
  quota: number;
  completed: number;
  lives: number;
  maxLives: number;
  score: number;
  streak: number;
  bestStreak: number;
  mistakes: number;
  timeRemaining: number;
  activeStation: number;
  deckStation: number;
  stationStatuses: StepStatus[];
  activeOrders: ActiveOrder[];
  focusedOrderIndex: number;
  focusedEval: Record<StepKey, StepStatus> | null;
  isFocusedCupPerfect: boolean;
  cup: CupState;
  baristaId: string;
  toastText: string | null;
  toastKind: 'good' | 'bad' | 'info';
  toastId: number;
  resultWin: boolean;
  resultBadge: string;
  resultHeadline: string;
  resultSubline: string;
  resultPrimaryLabel: string;
}

interface SlidingCup {
  entry: RenderCupEntry;
  vx: number;
  vy: number;
  fadeRate: number;
}

export class GameController {
  private readonly sound: SoundFX;
  private readonly camera: ActionCamera;
  private readonly spawnBurst: (
    kind: ParticleKind,
    x: number,
    y: number,
    z: number,
    count: number,
    spread?: number,
    upSpeed?: number,
    settleY?: number
  ) => void;

  private phase: GamePhase = 'title';
  private shiftIndex = 0;

  private baristaId = getRandomBarista().id;
  private prng = mulberry32(1337);
  private orderCounter = 0;
  private cupCounter = 0;

  private activeOrders: ActiveOrder[] = [];
  private focusedOrderIndex = 0;

  private cup: CupState = createEmptyCup('cup-0');
  private cupX: number = STATION_X[0];
  private cupY = 0;
  private cupTargetX: number = STATION_X[0];
  private cupSquashY = 1;
  private cupSquashXZ = 1;
  private activeStation = 0;
  private deckStation = 0;

  private baristaX: number = STATION_X[0] + 1.12;
  private baristaAnim: BaristaAnim = 'idle';
  private baristaAnimTimer = 0;
  private baristaAnimDuration = 0.25;

  private readonly machineBounce = [0, 0, 0, 0, 0];
  private beltScrollOffset = 0;
  private punchGlow = 0;
  private nozzlePreviewFlavor: FlavorType = 'cherry';

  private pourStreamKind: PourStreamKind | null = null;
  private pourStreamTimer = 0;
  private autoServeTimer = 0;
  private matchedRecipeId: string | null = null;

  private readonly extraCups: SlidingCup[] = [];

  private readonly maxLives = 3;
  private lives = 3;
  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private mistakes = 0;
  private completed = 0;
  private quota = 5;
  private timeRemaining = 120;
  private roundEndTimeMs = 0;

  private resultWin = true;
  private resultBadge = 'SHIFT CLEAR!';
  private resultHeadline = '';
  private resultSubline = '';
  private resultPrimaryLabel = 'Start Shift 2';

  private toastText: string | null = null;
  private toastKind: 'good' | 'bad' | 'info' = 'info';
  private toastTimer = 0;
  private toastId = 0;

  private uiDirty = true;
  private onUiChange: ((snap: UIStateSnapshot) => void) | null = null;

  constructor(
    sound: SoundFX,
    camera: ActionCamera,
    spawnBurst: GameController['spawnBurst']
  ) {
    this.sound = sound;
    this.camera = camera;
    this.spawnBurst = spawnBurst;
    this.setupTitleShowcase();
  }

  public onUIUpdate(cb: (snap: UIStateSnapshot) => void): void {
    this.onUiChange = cb;
    cb(this.getSnapshot());
  }

  public cycleBarista(): string {
    const idx = KWENCH_CREW.findIndex((b) => b.id === this.baristaId);
    const next = KWENCH_CREW[(idx + 1) % KWENCH_CREW.length];
    this.baristaId = next.id;
    this.baristaAnim = 'cheer';
    this.baristaAnimTimer = 0;
    this.baristaAnimDuration = 0.65;
    this.sound.uiTap();
    this.spawnBurst('pt_star_pink', this.baristaX, 1.55, -0.75, 6, 0.8, 2.0);
    this.showToast(`${next.name} stepped in!`, 'info');
    this.uiDirty = true;
    return next.id;
  }

  public getBaristaX(): number {
    return this.baristaX;
  }

  private setupTitleShowcase(): void {
    this.extraCups.length = 0;
    this.pourStreamKind = null;
    this.pourStreamTimer = 0;
    this.autoServeTimer = 0;
    this.matchedRecipeId = 'caramel_krunch';
    this.cup = {
      id: 'showcase',
      cupType: 'frosted',
      hasIce: false,
      base: 'milkshake',
      flavor: 'caramel',
      mix: 'blend',
      garnish: 'speculoos',
      hasStraw: true,
      fillProgress: 1,
      bobaProgress: 1,
      mixProgress: 1,
      strawProgress: 1
    };
    this.cupX = STATION_X[2];
    this.cupTargetX = STATION_X[2];
    this.cupY = 0;
    this.activeStation = 2;
    this.deckStation = 0;
    this.baristaX = STATION_X[2] - 1.12;
    this.baristaAnim = 'idle';
  }

  public startGame(): void {
    this.baristaId = getRandomBarista().id;
    this.startShift(0);
  }

  public startNextShift(): void {
    if (this.resultWin && this.shiftIndex < SHIFTS.length - 1) {
      this.startShift(this.shiftIndex + 1);
    } else {
      this.baristaId = getRandomBarista(this.baristaId).id;
      this.startShift(0);
    }
  }

  public replayShift(): void {
    this.startShift(this.shiftIndex);
  }

  private startShift(shiftIdx: number): void {
    this.shiftIndex = Math.max(0, Math.min(SHIFTS.length - 1, shiftIdx));
    const shift = SHIFTS[this.shiftIndex];

    this.prng = mulberry32(Date.now() ^ Math.floor(Math.random() * 999999));
    this.resetRoundState(shift.quota, shift.durationSec);
    this.refillOrders(shift.tiers);
    this.spawnFreshTray(0);
    this.phase = 'playing';
    this.camera.setTitleMode(false);
    this.camera.snapTo(STATION_X[0], 0.94);
    this.camera.triggerMacroPullback(0.75);
    this.sound.ticketSlam();
    const baristaName = CREW_BY_ID[this.baristaId]?.name ?? 'Barista';
    this.showToast(`Shift ${shift.id}: ${shift.title} • ${baristaName}`, 'info');
    this.uiDirty = true;
  }

  private resetRoundState(quota: number, durationSec: number): void {
    this.extraCups.length = 0;
    this.activeOrders = [];
    this.focusedOrderIndex = 0;
    this.orderCounter = 0;
    this.cupCounter = 0;
    this.lives = this.maxLives;
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.mistakes = 0;
    this.completed = 0;
    this.quota = quota;
    this.timeRemaining = durationSec;
    this.roundEndTimeMs = Date.now() + durationSec * 1000;
    this.baristaAnim = 'idle';
    this.baristaAnimTimer = 0;
    this.pourStreamKind = null;
    this.pourStreamTimer = 0;
    this.autoServeTimer = 0;
    this.matchedRecipeId = null;
  }

  private refillOrders(tiers: ReadonlyArray<1 | 2>): void {
    const pool = getRecipesForTiers(tiers);
    while (this.activeOrders.length < 3) {
      const recipe = pool[Math.floor(this.prng() * pool.length)];
      this.activeOrders.push({
        orderId: `ord-${++this.orderCounter}`,
        recipe,
        isNewSlam: true,
        slamTimer: 0.65
      });
    }
  }

  private spawnFreshTray(stationIdx: number): void {
    this.cup = createEmptyCup(`cup-${++this.cupCounter}`);
    this.activeStation = stationIdx;
    this.deckStation = stationIdx;
    this.cupX = STATION_X[stationIdx];
    this.cupTargetX = STATION_X[stationIdx];
    this.cupY = 0;
    this.cupSquashY = 1;
    this.cupSquashXZ = 1;
    this.autoServeTimer = 0;
    this.matchedRecipeId = null;
  }

  public focusOrder(index: number): void {
    if (index >= 0 && index < this.activeOrders.length) {
      this.focusedOrderIndex = index;
      this.sound.uiTap();
      this.uiDirty = true;
    }
  }

  public setDeckStation(stationIdx: number): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    const clamped = Math.max(0, Math.min(4, stationIdx));
    this.deckStation = clamped;
    this.activeStation = clamped;
    this.cupTargetX = STATION_X[clamped];
    this.sound.uiTap();
    this.uiDirty = true;
  }

  public moveStation(delta: -1 | 1): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    const next = Math.max(0, Math.min(4, this.deckStation + delta));
    if (next !== this.deckStation) {
      this.deckStation = next;
      this.activeStation = next;
      this.cupTargetX = STATION_X[next];
      this.sound.beltNudge();
      this.uiDirty = true;
    }
  }

  private syncBeltToActionStation(stationIdx: number): void {
    this.activeStation = stationIdx;
    this.cupTargetX = STATION_X[stationIdx];
  }

  public selectCup(cupType: CupType): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    const wasNull = this.cup.cupType === null;
    this.cup.cupType = cupType;
    this.syncBeltToActionStation(0);
    this.triggerActionJuice(0, wasNull ? 1.1 : 0.75);
    this.sound.cupPlace();
    this.spawnBurst('pt_star_pink', this.cupX, 0.55, 0.48, 5, 0.7, 2.0);
    // Frosted Krunch Shakes never take ice — advance straight to Base behind the scenes
    if (cupType === 'frosted') {
      this.deckStation = 1;
    }
    this.checkAutoServe();
    this.uiDirty = true;
  }

  public toggleIce(): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    if (!this.cup.cupType) {
      this.showToast('Pick Clear or Frosted cup first!', 'info');
      return;
    }
    this.cup.hasIce = true;
    this.syncBeltToActionStation(0);
    this.triggerActionJuice(0, 1.0);
    this.sound.iceClink();
    this.spawnBurst('pt_ice', this.cupX, 1.25, 0.48, 7, 0.45, 1.5, 0.4);
    this.deckStation = 1;
    this.checkAutoServe();
    this.uiDirty = true;
  }

  public selectBase(base: BaseType): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    if (!this.cup.cupType) {
      this.showToast('Grab a Clear or Frosted cup first!', 'info');
      return;
    }
    this.cup.base = base;
    this.cup.fillProgress = 0.1;
    this.syncBeltToActionStation(1);
    this.triggerActionJuice(1, 1.05);
    this.pourStreamKind = base;
    this.pourStreamTimer = 0.36;
    this.sound.liquidPour();
    const pKind: ParticleKind =
      base === 'lemonade'
        ? 'pt_fizz'
        : base === 'milkshake'
          ? 'pt_cream'
          : 'pt_syrup_choco';
    this.spawnBurst(pKind, this.cupX, 1.2, 0.48, 6, 0.35, 1.2, 0.4);
    this.deckStation = 2;
    this.checkAutoServe();
    this.uiDirty = true;
  }

  public selectFlavor(flavor: FlavorType): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    if (!this.cup.cupType) {
      this.showToast('Grab a Clear or Frosted cup first!', 'info');
      return;
    }
    this.cup.flavor = flavor;
    this.cup.bobaProgress = 0.08;
    this.nozzlePreviewFlavor = flavor;
    this.syncBeltToActionStation(2);
    this.triggerActionJuice(2, 1.1);
    this.pourStreamKind = flavor;
    this.pourStreamTimer = 0.34;
    this.sound.bobaPlop();

    const pKind: ParticleKind =
      flavor === 'cherry'
        ? 'pt_boba_cherry'
        : flavor === 'strawberry' || flavor === 'strawberry_puree'
          ? 'pt_boba_strawberry'
          : flavor === 'caramel'
            ? 'pt_syrup_caramel'
            : 'pt_syrup_choco';
    this.spawnBurst(pKind, this.cupX, 1.32, 0.48, 9, 0.32, 1.1, 0.24);
    this.deckStation = 3;
    this.checkAutoServe();
    this.uiDirty = true;
  }

  public applyMix(mix: MixType): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    if (!this.cup.cupType) {
      this.showToast('Grab a Clear or Frosted cup first!', 'info');
      return;
    }
    this.cup.mix = mix;
    this.cup.mixProgress = 0.12;
    this.syncBeltToActionStation(3);
    this.triggerActionJuice(3, 1.15);
    if (mix === 'fizz') {
      this.sound.fizz();
      this.spawnBurst('pt_fizz', this.cupX, 1.05, 0.48, 12, 0.48, 2.2, 0.5);
    } else {
      this.sound.blend();
      this.spawnBurst('pt_cream', this.cupX, 1.1, 0.48, 10, 0.5, 1.9, 0.5);
    }
    this.deckStation = 4;
    this.checkAutoServe();
    this.uiDirty = true;
  }

  public selectGarnish(garnish: GarnishType): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    if (!this.cup.cupType) {
      this.showToast('Grab a Clear or Frosted cup first!', 'info');
      return;
    }
    this.cup.garnish = garnish;
    this.syncBeltToActionStation(4);
    this.triggerActionJuice(4, 0.95);
    this.sound.sprinkle();
    const pKind: ParticleKind =
      garnish === 'oreo'
        ? 'pt_oreo'
        : garnish === 'speculoos'
          ? 'pt_speculoos'
          : garnish === 'shortcake'
            ? 'pt_shortcake'
            : 'pt_star_gold';
    this.spawnBurst(pKind, this.cupX, 1.45, 0.48, 7, 0.38, 1.4, 0.85);
    this.checkAutoServe();
    this.uiDirty = true;
  }

  public snapStraw(): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    if (!this.cup.cupType) {
      this.showToast('Grab a Clear or Frosted cup first!', 'info');
      return;
    }
    this.cup.hasStraw = true;
    this.cup.strawProgress = 0.1;
    this.syncBeltToActionStation(4);
    this.triggerActionJuice(4, 1.25);
    this.sound.strawSnap();
    this.spawnBurst('pt_star_gold', this.cupX + 0.2, 1.5, 0.48, 6, 0.9, 2.2);
    this.spawnBurst('pt_star_pink', this.cupX + 0.2, 1.5, 0.48, 6, 0.9, 2.2);
    this.checkAutoServe();
    this.uiDirty = true;
  }

  private checkAutoServe(): void {
    if (this.autoServeTimer > 0 || !this.cup.cupType || this.activeOrders.length === 0) {
      return;
    }
    const checkOrder = (idx: number): Recipe | null => {
      const ord = this.activeOrders[idx];
      if (!ord) return null;
      return evaluateCup(this.cup, ord.recipe).perfect ? ord.recipe : null;
    };
    let match = checkOrder(this.focusedOrderIndex);
    if (!match) {
      for (let i = 0; i < this.activeOrders.length; i++) {
        if (i === this.focusedOrderIndex) continue;
        match = checkOrder(i);
        if (match) break;
      }
    }
    if (match) {
      this.matchedRecipeId = match.id;
      this.autoServeTimer = 0.28;
      this.cupSquashY = 1.16;
      this.cupSquashXZ = 0.9;
      this.punchGlow = 1.0;
      this.spawnBurst('pt_star_gold', this.cupX, 1.48, 0.48, 8, 1.0, 2.2);
    }
  }

  public trashCup(): void {
    if (this.phase !== 'playing' || this.autoServeTimer > 0) return;
    if (!this.cup.cupType) {
      this.showToast('Tray is already empty!', 'info');
      return;
    }
    this.extraCups.push({
      entry: {
        cup: { ...this.cup },
        x: this.cupX,
        y: this.cupY,
        z: 0.48,
        squashY: 0.85,
        squashXZ: 1.15,
        rotY: 0,
        reaction: null,
        reactionAlpha: 0,
        matchedRecipeId: null
      },
      vx: 0,
      vy: -3.8,
      fadeRate: 0
    });
    this.sound.uiTap();
    this.showToast('Cup cleared!', 'info');
    this.spawnFreshTray(0);
    this.uiDirty = true;
  }

  public serveCup(): void {
    if (this.phase !== 'playing') return;
    this.autoServeTimer = 0;
    if (!this.cup.cupType) {
      this.showToast('Build a drink first!', 'info');
      return;
    }

    let matchedIdx = this.focusedOrderIndex;
    let evalRes: EvaluationResult = evaluateCup(
      this.cup,
      this.activeOrders[matchedIdx].recipe
    );

    if (!evalRes.perfect) {
      for (let i = 0; i < this.activeOrders.length; i++) {
        if (i === matchedIdx) continue;
        const alt = evaluateCup(this.cup, this.activeOrders[i].recipe);
        if (alt.perfect) {
          matchedIdx = i;
          evalRes = alt;
          break;
        }
      }
    }

    const matchedRecipeId = evalRes.perfect ? this.activeOrders[matchedIdx].recipe.id : null;

    const servedCup: CupState = {
      ...this.cup,
      fillProgress: this.cup.base ? 1 : 0,
      bobaProgress: this.cup.flavor ? 1 : 0,
      mixProgress: this.cup.mix ? 1 : 0,
      strawProgress: this.cup.hasStraw ? 1 : 0
    };

    if (evalRes.perfect) {
      this.streak++;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;
      this.completed++;
      const pts = 100 + Math.min(6, this.streak) * 25;
      this.score += pts;

      this.extraCups.push({
        entry: {
          cup: servedCup,
          x: this.cupX,
          y: 0,
          z: 0.48,
          squashY: 1.15,
          squashXZ: 0.9,
          rotY: 0,
          reaction: 'happy',
          reactionAlpha: 1,
          matchedRecipeId
        },
        vx: 6.6,
        vy: 0,
        fadeRate: 0.45
      });

      this.baristaAnim = 'cheer';
      this.baristaAnimTimer = 0;
      this.baristaAnimDuration = 0.85;
      this.sound.servePerfect(this.streak);
      this.camera.triggerPunch(1.3);
      this.camera.triggerMacroPullback(0.6);
      this.spawnBurst('pt_star_gold', this.cupX + 0.5, 1.35, 0.48, 10, 1.4, 3.0);
      this.spawnBurst('pt_star_pink', this.cupX + 0.5, 1.35, 0.48, 8, 1.4, 2.8);

      const label =
        this.streak >= 3 ? `STREAK x${this.streak}! +${pts}` : `PERFECT! +${pts}`;
      this.showToast(label, 'good');

      this.activeOrders.splice(matchedIdx, 1);
      this.focusedOrderIndex = 0;
      this.refillOrders(SHIFTS[this.shiftIndex].tiers);
      this.sound.ticketSlam();
    } else {
      this.streak = 0;
      this.mistakes++;
      this.lives = Math.max(0, this.lives - 1);

      this.extraCups.push({
        entry: {
          cup: servedCup,
          x: this.cupX,
          y: 0,
          z: 0.48,
          squashY: 0.82,
          squashXZ: 1.18,
          rotY: 0,
          reaction: 'dizzy',
          reactionAlpha: 1,
          matchedRecipeId: null
        },
        vx: 5.4,
        vy: 0,
        fadeRate: 0.45
      });

      this.baristaAnim = 'panic';
      this.baristaAnimTimer = 0;
      this.baristaAnimDuration = 0.95;
      this.sound.serveWrong();
      this.camera.triggerPunch(0.85);
      const reason = evalRes.mismatchReason ?? 'Wrong order!';
      this.showToast(
        this.lives > 0
          ? `${reason} (${this.lives} ${this.lives === 1 ? 'heart' : 'hearts'} left)`
          : `${reason} — Out of lives!`,
        'bad'
      );
      if (this.lives <= 0) {
        this.finishRound(false, 'lives');
        return;
      }
    }

    if (this.completed >= this.quota) {
      this.finishRound(true);
      return;
    }

    this.spawnFreshTray(0);
    this.uiDirty = true;
  }

  private finishRound(win: boolean, loseReason: 'time' | 'lives' = 'time'): void {
    this.phase = 'results';
    this.resultWin = win;
    const shift = SHIFTS[this.shiftIndex];

    if (win) {
      this.sound.shiftClear();
      const isFinalShift = this.shiftIndex >= SHIFTS.length - 1;
      this.resultBadge = isFinalShift ? 'ALL SHIFTS CLEAR!' : 'SHIFT CLEAR!';
      this.resultHeadline = isFinalShift
        ? 'Master Barista!'
        : `Shift ${shift.id} Complete!`;
      this.resultSubline = `Served ${this.completed}/${this.quota} Kwench drinks with ${this.bestStreak}x top streak.`;
      this.resultPrimaryLabel = isFinalShift
        ? 'Play Again'
        : `Start Shift ${shift.id + 1}`;
    } else if (loseReason === 'lives') {
      this.sound.serveWrong();
      this.resultBadge = 'OUT OF LIVES';
      this.resultHeadline = 'All 3 Hearts Lost!';
      this.resultSubline = `Served ${this.completed}/${this.quota} drinks accurately. Check the ticket details and try again!`;
      this.resultPrimaryLabel = 'Try Again';
    } else {
      this.sound.serveWrong();
      this.resultBadge = 'TIME UP';
      this.resultHeadline = 'Closing Bell!';
      this.resultSubline = `Completed ${this.completed}/${this.quota} drinks before shift end.`;
      this.resultPrimaryLabel = 'Try Again';
    }
    this.uiDirty = true;
  }

  private triggerActionJuice(stationIdx: number, intensity: number): void {
    this.machineBounce[stationIdx] = 1.0;
    this.cupSquashY = 0.8;
    this.cupSquashXZ = 1.15;
    this.punchGlow = 1.0;
    this.baristaAnim = 'scoop';
    this.baristaAnimTimer = 0;
    this.baristaAnimDuration = 0.28;
    this.camera.triggerPunch(intensity);
  }

  private showToast(text: string, kind: 'good' | 'bad' | 'info'): void {
    this.toastText = text;
    this.toastKind = kind;
    this.toastTimer = 2.0;
    this.toastId++;
  }

  public update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    this.cupSquashY += (1 - this.cupSquashY) * Math.min(1, safeDt * 14);
    this.cupSquashXZ += (1 - this.cupSquashXZ) * Math.min(1, safeDt * 14);
    this.punchGlow *= Math.exp(-safeDt * 8);

    if (this.pourStreamTimer > 0) {
      this.pourStreamTimer = Math.max(0, this.pourStreamTimer - safeDt);
      if (this.pourStreamTimer === 0) {
        this.pourStreamKind = null;
      }
    }

    for (let i = 0; i < 5; i++) {
      this.machineBounce[i] *= Math.exp(-safeDt * 14);
    }

    for (let i = 0; i < this.activeOrders.length; i++) {
      if (this.activeOrders[i].slamTimer > 0) {
        this.activeOrders[i].slamTimer = Math.max(
          0,
          this.activeOrders[i].slamTimer - safeDt
        );
        if (this.activeOrders[i].slamTimer === 0) {
          this.activeOrders[i].isNewSlam = false;
        }
      }
    }

    // Crisp fast animations behind the scenes
    if (this.cup.base && this.cup.fillProgress < 1) {
      this.cup.fillProgress = Math.min(1, this.cup.fillProgress + safeDt * 5.2);
    }
    if (this.cup.flavor && this.cup.bobaProgress < 1) {
      this.cup.bobaProgress = Math.min(1, this.cup.bobaProgress + safeDt * 5.2);
    }
    if (this.cup.mix && this.cup.mixProgress < 1) {
      this.cup.mixProgress = Math.min(1, this.cup.mixProgress + safeDt * 4.4);
    }
    if (this.cup.hasStraw && this.cup.strawProgress < 1) {
      this.cup.strawProgress = Math.min(1, this.cup.strawProgress + safeDt * 6.8);
    }

    for (let i = this.extraCups.length - 1; i >= 0; i--) {
      const ex = this.extraCups[i];
      ex.entry.x += ex.vx * safeDt;
      ex.entry.y += ex.vy * safeDt;
      ex.entry.squashY += (1 - ex.entry.squashY) * Math.min(1, safeDt * 10);
      ex.entry.squashXZ += (1 - ex.entry.squashXZ) * Math.min(1, safeDt * 10);
      if (ex.entry.reactionAlpha > 0) {
        ex.entry.reactionAlpha = Math.max(
          0,
          ex.entry.reactionAlpha - ex.fadeRate * safeDt
        );
      }
      if (ex.entry.x > 8.2 || ex.entry.y < -2.4) {
        this.extraCups.splice(i, 1);
      }
    }

    if (this.phase === 'title') {
      this.beltScrollOffset += safeDt * 0.45;
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    this.timeRemaining = Math.max(0, (this.roundEndTimeMs - Date.now()) / 1000);
    if (this.timeRemaining <= 0) {
      this.finishRound(false);
      return;
    }

    if (this.autoServeTimer > 0) {
      this.autoServeTimer = Math.max(0, this.autoServeTimer - safeDt);
      if (this.autoServeTimer === 0) {
        this.serveCup();
        return;
      }
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - safeDt);
      if (this.toastTimer === 0) {
        this.toastText = null;
        this.uiDirty = true;
      }
    }

    if (this.baristaAnim !== 'idle') {
      this.baristaAnimTimer += safeDt;
      if (this.baristaAnimTimer >= this.baristaAnimDuration) {
        this.baristaAnim = this.timeRemaining <= 15 ? 'panic' : 'idle';
        this.baristaAnimTimer = 0;
      }
    } else if (this.timeRemaining <= 15) {
      this.baristaAnim = 'panic';
    }

    const shift = SHIFTS[this.shiftIndex];
    if (shift.autoBelt && this.cup.cupType !== null && this.autoServeTimer === 0) {
      const speed = Math.min(
        shift.maxBeltSpeed,
        shift.baseBeltSpeed + this.streak * shift.streakSpeedBonus
      );
      const stationSpan = 2.5;
      this.cupTargetX += speed * stationSpan * safeDt;
      this.beltScrollOffset += speed * stationSpan * safeDt;

      let nearest = 0;
      let bestDist = Infinity;
      for (let i = 0; i < 5; i++) {
        const d = Math.abs(this.cupTargetX - STATION_X[i]);
        if (d < bestDist) {
          bestDist = d;
          nearest = i;
        }
      }
      if (nearest !== this.activeStation) {
        this.activeStation = nearest;
        this.uiDirty = true;
      }

      if (this.cupTargetX > STATION_X[4] + 1.05) {
        this.serveCup();
        return;
      }
    } else {
      const diff = this.cupTargetX - this.cupX;
      this.beltScrollOffset += diff * safeDt * 2.5;
    }

    const prevX = this.cupX;
    this.cupX += (this.cupTargetX - this.cupX) * Math.min(1, safeDt * 18);
    const isSliding = Math.abs(this.cupTargetX - prevX) > 0.25;

    const sideOffset = this.activeStation === 0 ? 1.12 : -1.12;
    const targetBaristaX = this.cupX + sideOffset;
    this.baristaX += (targetBaristaX - this.baristaX) * Math.min(1, safeDt * 10);

    this.camera.setTargetStationX(this.cupX, isSliding);

    if (this.uiDirty) {
      this.uiDirty = false;
      this.onUiChange?.(this.getSnapshot());
    }
  }

  public emitUIIfNeeded(): void {
    if (this.uiDirty) {
      this.uiDirty = false;
      this.onUiChange?.(this.getSnapshot());
    }
  }

  public getSceneRenderState(): SceneRenderState {
    const baristaPhase =
      this.baristaAnimDuration > 0
        ? Math.min(1, this.baristaAnimTimer / this.baristaAnimDuration)
        : 0;

    return {
      activeCup: this.cup.cupType
        ? {
            cup: this.cup,
            x: this.cupX,
            y: this.cupY,
            z: 0.48,
            squashY: this.cupSquashY,
            squashXZ: this.cupSquashXZ,
            rotY: 0,
            reaction: null,
            reactionAlpha: 0,
            matchedRecipeId: this.matchedRecipeId
          }
        : null,
      extraCups: this.extraCups.map((e) => e.entry),
      activeStation: this.activeStation,
      baristaId: this.baristaId,
      baristaX: this.baristaX,
      baristaAnim: this.baristaAnim,
      baristaAnimPhase: baristaPhase,
      beltScrollOffset: this.beltScrollOffset,
      machineBounce: this.machineBounce,
      nozzlePreviewFlavor: this.nozzlePreviewFlavor,
      coopRange: null,
      punchGlow: this.punchGlow,
      pourStreamKind: this.pourStreamKind,
      pourStreamTimer: this.pourStreamTimer,
      pourStreamX: this.cupX
    };
  }

  private computeStationStatuses(
    evalStatus: Record<StepKey, StepStatus> | null
  ): StepStatus[] {
    if (!evalStatus) return ['pending', 'pending', 'pending', 'pending', 'pending'];
    const merge = (arr: StepStatus[]): StepStatus => {
      if (arr.includes('wrong')) return 'wrong';
      if (arr.every((s) => s === 'done')) return 'done';
      return 'pending';
    };
    return [
      merge([evalStatus.cup, evalStatus.ice]),
      evalStatus.base,
      evalStatus.flavor,
      evalStatus.mix,
      merge([evalStatus.garnish, evalStatus.straw])
    ];
  }

  public getSnapshot(): UIStateSnapshot {
    const shift = SHIFTS[this.shiftIndex];
    const focused = this.activeOrders[this.focusedOrderIndex] ?? this.activeOrders[0];
    const evalResult = focused ? evaluateCup(this.cup, focused.recipe) : null;
    const anyOrderPerfect =
      (evalResult?.perfect ?? false) ||
      this.activeOrders.some((o) => evaluateCup(this.cup, o.recipe).perfect);

    return {
      phase: this.phase,
      shiftId: shift.id,
      shiftTitle: shift.title,
      autoBelt: shift.autoBelt,
      quota: this.quota,
      completed: this.completed,
      lives: this.lives,
      maxLives: this.maxLives,
      score: this.score,
      streak: this.streak,
      bestStreak: this.bestStreak,
      mistakes: this.mistakes,
      timeRemaining: this.timeRemaining,
      activeStation: this.activeStation,
      deckStation: this.deckStation,
      stationStatuses: this.computeStationStatuses(evalResult?.stepStatus ?? null),
      activeOrders: this.activeOrders,
      focusedOrderIndex: this.focusedOrderIndex,
      focusedEval: evalResult?.stepStatus ?? null,
      isFocusedCupPerfect: anyOrderPerfect,
      cup: { ...this.cup },
      baristaId: this.baristaId,
      toastText: this.toastText,
      toastKind: this.toastKind,
      toastId: this.toastId,
      resultWin: this.resultWin,
      resultBadge: this.resultBadge,
      resultHeadline: this.resultHeadline,
      resultSubline: this.resultSubline,
      resultPrimaryLabel: this.resultPrimaryLabel
    };
  }
}
