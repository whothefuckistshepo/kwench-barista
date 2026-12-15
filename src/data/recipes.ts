export type CupType = 'clear' | 'frosted';
export type BaseType = 'lemonade' | 'milkshake' | 'coffee';
export type FlavorType =
  | 'cherry'
  | 'strawberry'
  | 'strawberry_puree'
  | 'chocolate'
  | 'caramel';
export type MixType = 'fizz' | 'blend';
export type GarnishType = 'oreo' | 'speculoos' | 'shortcake' | 'lemon';

export interface CupState {
  id: string;
  cupType: CupType | null;
  hasIce: boolean;
  base: BaseType | null;
  flavor: FlavorType | null;
  mix: MixType | null;
  garnish: GarnishType | null;
  hasStraw: boolean;
  fillProgress: number;
  bobaProgress: number;
  mixProgress: number;
  strawProgress: number;
}

export interface Recipe {
  id: string;
  name: string;
  shortName: string;
  shiftTier: 1 | 2;
  cupType: CupType;
  hasIce: boolean;
  base: BaseType;
  flavor: FlavorType | null;
  mix: MixType;
  garnish: GarnishType | null;
  hasStraw: true;
  accentColor: string;
}

export interface ShiftConfig {
  id: number;
  title: string;
  subtitle: string;
  quota: number;
  durationSec: number;
  autoBelt: boolean;
  baseBeltSpeed: number;
  streakSpeedBonus: number;
  maxBeltSpeed: number;
  tiers: ReadonlyArray<1 | 2>;
}

export type StepKey =
  | 'cup'
  | 'ice'
  | 'base'
  | 'flavor'
  | 'mix'
  | 'garnish'
  | 'straw';

export type StepStatus = 'done' | 'wrong' | 'pending';

export interface EvaluationResult {
  perfect: boolean;
  mismatchReason?: string;
  stepStatus: Record<StepKey, StepStatus>;
}

export const RECIPES: readonly Recipe[] = [
  {
    id: 'cloudy_lemonade',
    name: 'Cloudy Sparkling Lemonade',
    shortName: 'Cloudy Lemon',
    shiftTier: 1,
    cupType: 'clear',
    hasIce: true,
    base: 'lemonade',
    flavor: null,
    mix: 'fizz',
    garnish: 'lemon',
    hasStraw: true,
    accentColor: '#FACC15'
  },
  {
    id: 'strawberry_lemonade',
    name: 'Strawberry Sparkling Lemonade',
    shortName: 'Berry Lemon',
    shiftTier: 1,
    cupType: 'clear',
    hasIce: true,
    base: 'lemonade',
    flavor: 'strawberry_puree',
    mix: 'fizz',
    garnish: null,
    hasStraw: true,
    accentColor: '#FB567C'
  },
  {
    id: 'cherry_boba',
    name: 'Cherry Boba Refresher',
    shortName: 'Cherry Boba',
    shiftTier: 1,
    cupType: 'clear',
    hasIce: true,
    base: 'lemonade',
    flavor: 'cherry',
    mix: 'fizz',
    garnish: null,
    hasStraw: true,
    accentColor: '#E11D48'
  },
  {
    id: 'strawberry_boba',
    name: 'Strawberry Boba Refresher',
    shortName: 'Berry Boba',
    shiftTier: 1,
    cupType: 'clear',
    hasIce: true,
    base: 'lemonade',
    flavor: 'strawberry',
    mix: 'fizz',
    garnish: null,
    hasStraw: true,
    accentColor: '#FF4F93'
  },
  {
    id: 'iced_latte',
    name: 'Iced Latte',
    shortName: 'Iced Latte',
    shiftTier: 2,
    cupType: 'clear',
    hasIce: true,
    base: 'coffee',
    flavor: null,
    mix: 'blend',
    garnish: null,
    hasStraw: true,
    accentColor: '#C98A54'
  },
  {
    id: 'mocha_latte',
    name: 'Mocha Iced Latte',
    shortName: 'Mocha Latte',
    shiftTier: 2,
    cupType: 'clear',
    hasIce: true,
    base: 'coffee',
    flavor: 'chocolate',
    mix: 'blend',
    garnish: null,
    hasStraw: true,
    accentColor: '#5B3420'
  },
  {
    id: 'caramel_latte',
    name: 'Caramel Iced Latte',
    shortName: 'Caramel Latte',
    shiftTier: 2,
    cupType: 'clear',
    hasIce: true,
    base: 'coffee',
    flavor: 'caramel',
    mix: 'blend',
    garnish: null,
    hasStraw: true,
    accentColor: '#D9822B'
  },
  {
    id: 'chocolate_krunch',
    name: 'Chocolate Krunch Shake',
    shortName: 'Choco Krunch',
    shiftTier: 2,
    cupType: 'frosted',
    hasIce: false,
    base: 'milkshake',
    flavor: 'chocolate',
    mix: 'blend',
    garnish: 'oreo',
    hasStraw: true,
    accentColor: '#4A2511'
  },
  {
    id: 'caramel_krunch',
    name: 'Caramel Krunch Shake',
    shortName: 'Caramel Krunch',
    shiftTier: 2,
    cupType: 'frosted',
    hasIce: false,
    base: 'milkshake',
    flavor: 'caramel',
    mix: 'blend',
    garnish: 'speculoos',
    hasStraw: true,
    accentColor: '#D97706'
  },
  {
    id: 'strawberry_shortcake',
    name: 'Strawberry Shortcake Krunch Shake',
    shortName: 'Shortcake Shake',
    shiftTier: 2,
    cupType: 'frosted',
    hasIce: false,
    base: 'milkshake',
    flavor: 'strawberry_puree',
    mix: 'blend',
    garnish: 'shortcake',
    hasStraw: true,
    accentColor: '#FB7185'
  }
];

export const RECIPE_BY_ID: Readonly<Record<string, Recipe>> = Object.fromEntries(
  RECIPES.map((r) => [r.id, r])
);

export const SHIFTS: readonly ShiftConfig[] = [
  {
    id: 1,
    title: 'Morning Rush',
    subtitle: 'Refreshers & Lemonades • Manual Belt',
    quota: 5,
    durationSec: 120,
    autoBelt: false,
    baseBeltSpeed: 0,
    streakSpeedBonus: 0,
    maxBeltSpeed: 0,
    tiers: [1]
  },
  {
    id: 2,
    title: 'Lunch rush',
    subtitle: 'Full Kwench Menu • Manual Belt',
    quota: 8,
    durationSec: 165,
    autoBelt: false,
    baseBeltSpeed: 0,
    streakSpeedBonus: 0,
    maxBeltSpeed: 0,
    tiers: [1, 2]
  },
  {
    id: 3,
    title: 'Golden Hour',
    subtitle: 'Full Menu • Auto-Scrolling Belt',
    quota: 12,
    durationSec: 210,
    autoBelt: true,
    baseBeltSpeed: 0.16,
    streakSpeedBonus: 0.032,
    maxBeltSpeed: 0.42,
    tiers: [1, 2]
  }
];

export function createEmptyCup(id: string): CupState {
  return {
    id,
    cupType: null,
    hasIce: false,
    base: null,
    flavor: null,
    mix: null,
    garnish: null,
    hasStraw: false,
    fillProgress: 0,
    bobaProgress: 0,
    mixProgress: 0,
    strawProgress: 0
  };
}

export function evaluateCup(cup: CupState, recipe: Recipe): EvaluationResult {
  const stepStatus: Record<StepKey, StepStatus> = {
    cup: 'pending',
    ice: 'pending',
    base: 'pending',
    flavor: 'pending',
    mix: 'pending',
    garnish: 'pending',
    straw: 'pending'
  };

  let mismatchReason: string | undefined;
  const setMismatch = (reason: string) => {
    if (!mismatchReason) mismatchReason = reason;
  };

  // Cup check
  if (cup.cupType === null) {
    stepStatus.cup = 'pending';
    setMismatch(`Needs ${recipe.cupType} cup`);
  } else if (cup.cupType === recipe.cupType) {
    stepStatus.cup = 'done';
  } else {
    stepStatus.cup = 'wrong';
    setMismatch(`Wrong cup (needed ${recipe.cupType})`);
  }

  // Ice check
  if (recipe.hasIce) {
    if (cup.hasIce) {
      stepStatus.ice = 'done';
    } else {
      stepStatus.ice = 'pending';
      setMismatch('Needs ice cubes');
    }
  } else {
    if (cup.hasIce) {
      stepStatus.ice = 'wrong';
      setMismatch('No ice in Krunch Shakes');
    } else {
      stepStatus.ice = 'done';
    }
  }

  // Base check
  if (cup.base === null) {
    stepStatus.base = 'pending';
    setMismatch(`Needs ${recipe.base}`);
  } else if (cup.base === recipe.base) {
    stepStatus.base = 'done';
  } else {
    stepStatus.base = 'wrong';
    setMismatch(`Wrong base (needed ${recipe.base})`);
  }

  // Boba / Syrup check
  if (recipe.flavor !== null) {
    if (cup.flavor === null) {
      stepStatus.flavor = 'pending';
      setMismatch(`Needs ${recipe.flavor}`);
    } else if (cup.flavor === recipe.flavor) {
      stepStatus.flavor = 'done';
    } else {
      stepStatus.flavor = 'wrong';
      setMismatch(`Wrong flavor (needed ${recipe.flavor})`);
    }
  } else {
    if (cup.flavor !== null) {
      stepStatus.flavor = 'wrong';
      setMismatch('No syrup or boba needed');
    } else {
      stepStatus.flavor = 'done';
    }
  }

  // Mix / Fizz check
  if (cup.mix === null) {
    stepStatus.mix = 'pending';
    setMismatch(`Needs ${recipe.mix}`);
  } else if (cup.mix === recipe.mix) {
    stepStatus.mix = 'done';
  } else {
    stepStatus.mix = 'wrong';
    setMismatch(`Wrong mix (needed ${recipe.mix})`);
  }

  // Garnish check
  if (recipe.garnish !== null) {
    if (cup.garnish === null) {
      stepStatus.garnish = 'pending';
      setMismatch(`Needs ${recipe.garnish}`);
    } else if (cup.garnish === recipe.garnish) {
      stepStatus.garnish = 'done';
    } else {
      stepStatus.garnish = 'wrong';
      setMismatch(`Wrong topping (needed ${recipe.garnish})`);
    }
  } else {
    if (cup.garnish !== null) {
      stepStatus.garnish = 'wrong';
      setMismatch('No extra topping needed');
    } else {
      stepStatus.garnish = 'done';
    }
  }

  // Straw check
  if (cup.hasStraw) {
    stepStatus.straw = 'done';
  } else {
    stepStatus.straw = 'pending';
    setMismatch('Snap in a pink straw');
  }

  const perfect =
    stepStatus.cup === 'done' &&
    stepStatus.ice === 'done' &&
    stepStatus.base === 'done' &&
    stepStatus.flavor === 'done' &&
    stepStatus.mix === 'done' &&
    stepStatus.garnish === 'done' &&
    stepStatus.straw === 'done';

  return {
    perfect,
    mismatchReason: perfect ? undefined : mismatchReason,
    stepStatus
  };
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getRecipesForTiers(tiers: ReadonlyArray<1 | 2>): Recipe[] {
  return RECIPES.filter((r) => tiers.includes(r.shiftTier));
}
