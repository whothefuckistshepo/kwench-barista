export type HairStyle =
  | 'locs_cap'
  | 'crisp_fade'
  | 'high_puffs'
  | 'knotless_visor'
  | 'braids_beads_glasses'
  | 'taper_glasses'
  | 'bun_cap'
  | 'wavy_visor';

export type HeadwearType = 'cap' | 'visor' | 'ties' | 'beads' | 'none';

export interface BaristaProfile {
  id: string;
  name: string;
  roleTag: string;
  skinBase: string;
  skinShadow: string;
  skinHighlight: string;
  hairBase: string;
  hairHighlight: string;
  hairStyle: HairStyle;
  hasGlasses: boolean;
  headwear: HeadwearType;
  apronAccent: string;
}

export const KWENCH_CREW: readonly BaristaProfile[] = [
  {
    id: 'thandi',
    name: 'Thandi',
    roleTag: 'Boba Boss • Joburg',
    skinBase: '#5C3422',
    skinShadow: '#422214',
    skinHighlight: '#794932',
    hairBase: '#1C1414',
    hairHighlight: '#362727',
    hairStyle: 'locs_cap',
    hasGlasses: false,
    headwear: 'cap',
    apronAccent: '#FF7EB6'
  },
  {
    id: 'bongani',
    name: 'Bongani',
    roleTag: 'Fizz Ace • Soweto',
    skinBase: '#4A291B',
    skinShadow: '#331B11',
    skinHighlight: '#673C2A',
    hairBase: '#161111',
    hairHighlight: '#2D2323',
    hairStyle: 'crisp_fade',
    hasGlasses: false,
    headwear: 'none',
    apronAccent: '#FF5C9E'
  },
  {
    id: 'naledi',
    name: 'Naledi',
    roleTag: 'Shake Star • Pretoria',
    skinBase: '#7A462B',
    skinShadow: '#59301C',
    skinHighlight: '#965B3D',
    hairBase: '#1E1515',
    hairHighlight: '#3B2A2A',
    hairStyle: 'high_puffs',
    hasGlasses: false,
    headwear: 'ties',
    apronAccent: '#FF8AC0'
  },
  {
    id: 'sipho',
    name: 'Sipho',
    roleTag: 'Latte Pro • Durban',
    skinBase: '#663A24',
    skinShadow: '#4A2817',
    skinHighlight: '#844F34',
    hairBase: '#181212',
    hairHighlight: '#332525',
    hairStyle: 'knotless_visor',
    hasGlasses: false,
    headwear: 'visor',
    apronAccent: '#FF6AA8'
  },
  {
    id: 'zanele',
    name: 'Zanele',
    roleTag: 'Krunch Queen • Cape Town',
    skinBase: '#522D1D',
    skinShadow: '#391D11',
    skinHighlight: '#70422E',
    hairBase: '#1B1314',
    hairHighlight: '#392729',
    hairStyle: 'braids_beads_glasses',
    hasGlasses: true,
    headwear: 'beads',
    apronAccent: '#FF7EB6'
  },
  {
    id: 'kagiso',
    name: 'Kagiso',
    roleTag: 'Chill Brewer • Polokwane',
    skinBase: '#8C5332',
    skinShadow: '#693B20',
    skinHighlight: '#AB6B46',
    hairBase: '#1D1513',
    hairHighlight: '#3D2E28',
    hairStyle: 'taper_glasses',
    hasGlasses: true,
    headwear: 'none',
    apronAccent: '#FF5C9E'
  },
  {
    id: 'aisha',
    name: 'Aisha',
    roleTag: 'Swirl Stylist • Bo-Kaap',
    skinBase: '#B87B52',
    skinShadow: '#915C38',
    skinHighlight: '#D1976E',
    hairBase: '#2B1B15',
    hairHighlight: '#4C3328',
    hairStyle: 'bun_cap',
    hasGlasses: false,
    headwear: 'cap',
    apronAccent: '#FF85BD'
  },
  {
    id: 'liam',
    name: 'Liam',
    roleTag: 'Ice Sprinter • Gqeberha',
    skinBase: '#E5B293',
    skinShadow: '#C28A69',
    skinHighlight: '#F6CDB3',
    hairBase: '#7D5836',
    hairHighlight: '#A3774C',
    hairStyle: 'wavy_visor',
    hasGlasses: false,
    headwear: 'visor',
    apronAccent: '#FF6AA8'
  }
];

export const CREW_BY_ID: Readonly<Record<string, BaristaProfile>> = Object.fromEntries(
  KWENCH_CREW.map((b) => [b.id, b])
);

export function getRandomBarista(excludeId?: string): BaristaProfile {
  const pool = excludeId ? KWENCH_CREW.filter((b) => b.id !== excludeId) : KWENCH_CREW;
  return pool[Math.floor(Math.random() * pool.length)];
}
