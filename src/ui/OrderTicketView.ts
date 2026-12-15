import { CupState, evaluateCup, Recipe, StepKey, StepStatus } from '../data/recipes';

const ICON_FILE_MAP: Readonly<Record<string, string>> = {
  cup_clear: 'cup_clear',
  cup_frosted: 'cup_frosted',
  ice: 'ice',
  base_lemonade: 'base_lemonade',
  base_milkshake: 'base_milkshake',
  base_coffee: 'base_coffee',
  flavor_cherry: 'flavor_cherry',
  flavor_strawberry: 'flavor_strawberry',
  flavor_strawberry_puree: 'flavor_strawberry_puree',
  flavor_chocolate: 'flavor_chocolate',
  flavor_caramel: 'flavor_caramel',
  top_oreo: 'garnish_oreo',
  top_speculoos: 'garnish_speculoos',
  top_shortcake: 'garnish_shortcake',
  top_lemon: 'garnish_lemon',
  top_straw: 'straw'
};

let resolveIconUrl: (name: string) => string | undefined = () => undefined;

export function setUiIconResolver(fn: (name: string) => string | undefined): void {
  resolveIconUrl = fn;
}

export function getIngredientSvg(key: string): string {
  const mapped = ICON_FILE_MAP[key];
  if (mapped) {
    const src = resolveIconUrl(mapped) ?? '';
    return `<img class="btn-icon" src="${src}" alt="" draggable="false" />`;
  }

  switch (key) {
    case 'mix_fizz':
      return `<svg viewBox="0 0 36 36" class="btn-svg"><circle cx="13" cy="23" r="4.5" fill="#B8F3FF" stroke="#0891B2" stroke-width="1.8"/><circle cx="23" cy="19" r="5.5" fill="#E0FAFF" stroke="#0891B2" stroke-width="1.8"/><circle cx="16" cy="11" r="3.5" fill="#fff" stroke="#0891B2" stroke-width="1.8"/><path d="M26 9l2-2M9 11l-2-2" stroke="#FF5C9E" stroke-width="2" stroke-linecap="round"/></svg>`;
    case 'mix_blend':
      return `<svg viewBox="0 0 36 36" class="btn-svg"><path d="M18 7a11 11 0 1 1-9.5 16.5" fill="none" stroke="#FF5C9E" stroke-width="3" stroke-linecap="round"/><path d="M18 12a6 6 0 1 1-5 9" fill="none" stroke="#FF99C8" stroke-width="2.5" stroke-linecap="round"/><polygon points="18,4 22,8 17,10" fill="#FF5C9E"/></svg>`;
    default:
      return '';
  }
}

function renderMiniDrinkPreview(recipe: Recipe): string {
  const src = resolveIconUrl(`drink_${recipe.id}`) ?? '';
  return `<img class="ticket-cup-img" src="${src}" alt="${recipe.shortName}" draggable="false" />`;
}

function chipHtml(
  iconKey: string,
  status: StepStatus | null,
  tinyLabel: string
): string {
  const cls =
    status === 'done'
      ? 'chip-done'
      : status === 'wrong'
        ? 'chip-wrong'
        : 'chip-pending';
  return `<div class="ticket-chip ${cls}" title="${tinyLabel}">${getIngredientSvg(iconKey)}</div>`;
}

export function renderOrderTicketHtml(
  recipe: Recipe,
  focused: boolean,
  cup: CupState,
  index: number
): string {
  const statusMap: Record<StepKey, StepStatus> | null = focused
    ? evaluateCup(cup, recipe).stepStatus
    : null;

  const chips: string[] = [];
  chips.push(
    chipHtml(
      recipe.cupType === 'frosted' ? 'cup_frosted' : 'cup_clear',
      statusMap?.cup ?? null,
      recipe.cupType
    )
  );
  if (recipe.hasIce) {
    chips.push(chipHtml('ice', statusMap?.ice ?? null, 'Ice'));
  }
  chips.push(chipHtml(`base_${recipe.base}`, statusMap?.base ?? null, recipe.base));
  if (recipe.flavor) {
    chips.push(
      chipHtml(`flavor_${recipe.flavor}`, statusMap?.flavor ?? null, recipe.flavor)
    );
  }
  chips.push(chipHtml(`mix_${recipe.mix}`, statusMap?.mix ?? null, recipe.mix));
  if (recipe.garnish) {
    chips.push(
      chipHtml(`top_${recipe.garnish}`, statusMap?.garnish ?? null, recipe.garnish)
    );
  }
  chips.push(chipHtml('top_straw', statusMap?.straw ?? null, 'Straw'));

  if (!focused) {
    return `
      <button type="button" class="order-ticket is-compact" data-order-index="${index}">
        <span class="ticket-clip"></span>
        ${renderMiniDrinkPreview(recipe)}
        <div class="ticket-name">${recipe.shortName}</div>
      </button>
    `;
  }

  return `
    <button type="button" class="order-ticket is-focused" data-order-index="${index}">
      <span class="ticket-clip"></span>
      <div class="ticket-top-row">
        ${renderMiniDrinkPreview(recipe)}
        <div class="ticket-chips">${chips.join('')}</div>
      </div>
      <div class="ticket-name">${recipe.shortName}</div>
    </button>
  `;
}
