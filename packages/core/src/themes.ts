export type ThemeId =
  | 'emerald'
  | 'midnight'
  | 'ivory'
  | 'burgundy'
  | 'ocean'
  | 'obsidian';

export type CardBackId =
  | 'match'
  | 'royal'
  | 'crimson'
  | 'forest'
  | 'obsidian'
  | 'sunset'
  | 'indigo'
  | 'arcade'
  | 'linen';

export type CardBackPattern =
  | 'medallion'
  | 'diamond'
  | 'lattice'
  | 'deco'
  | 'stripes'
  | 'constellation'
  | 'pixel'
  | 'tattersall';

export type CardFaceId =
  | 'classic'
  | 'jumbo'
  | 'dark'
  | 'vintage'
  | 'minimal'
  | 'arcade';

export interface CardBackStyle {
  id: CardBackId;
  name: string;
  primary: string;
  secondary: string;
  trim: string;
  accent?: string;
  glyph: string;
  pattern: CardBackPattern;
}

export interface CardFaceStyle {
  id: CardFaceId;
  name: string;
  subtitle: string;
  isDark: boolean;
  background?: string;
  border?: string;
  innerBorder?: string;
  red?: string;
  black?: string;
  blue?: string;
  green?: string;
}

export interface AppTheme {
  id: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  tableGradient: [string, string, string];
  surface: string;
  surfaceElevated: string;
  surfaceBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  slotBg: string;
  slotBorder: string;
  cardFace: string;
  cardBorder: string;
  cardFaceId?: CardFaceId;
  cardFaceIsDark?: boolean;
  cardFaceInnerBorder?: string;
  cardRed: string;
  cardBlack: string;
  cardBlue?: string;
  cardGreen?: string;
  fourColorDeck?: boolean;
  cardBackPrimary: string;
  cardBackSecondary: string;
  cardBackTrim: string;
  cardBackAccent?: string;
  cardBackGlyph?: string;
  cardBackPattern?: CardBackPattern;
  hintGlow: string;
  success: string;
}

export const THEMES: Record<ThemeId, AppTheme> = {
  emerald: {
    id: 'emerald',
    name: 'Emerald Felt',
    subtitle: 'Classic club table with warm gold trim',
    isDark: true,
    tableGradient: ['#0F543D', '#0A3C2B', '#06261B'],
    surface: 'rgba(6, 32, 23, 0.84)',
    surfaceElevated: '#0D4330',
    surfaceBorder: 'rgba(244, 196, 78, 0.24)',
    textPrimary: '#F8FAFC',
    textSecondary: '#CBE3D8',
    textMuted: '#8AB3A1',
    accent: '#F4C44E',
    accentText: '#1A1405',
    accentSoft: 'rgba(244, 196, 78, 0.16)',
    slotBg: 'rgba(0, 0, 0, 0.22)',
    slotBorder: 'rgba(255, 255, 255, 0.18)',
    cardFace: '#FFFDF9',
    cardBorder: '#D8D3C8',
    cardRed: '#D62839',
    cardBlack: '#171C24',
    cardBackPrimary: '#17376E',
    cardBackSecondary: '#0F254C',
    cardBackTrim: '#E8C56B',
    cardBackGlyph: '✦',
    cardBackPattern: 'medallion',
    hintGlow: '#F4C44E',
    success: '#34D399',
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight Slate',
    subtitle: 'Low-glare dark mode for evening play',
    isDark: true,
    tableGradient: ['#182032', '#101624', '#090D16'],
    surface: 'rgba(13, 18, 30, 0.88)',
    surfaceElevated: '#1B253B',
    surfaceBorder: 'rgba(148, 163, 184, 0.22)',
    textPrimary: '#F1F5F9',
    textSecondary: '#CBD5E1',
    textMuted: '#8A99AF',
    accent: '#38BDF8',
    accentText: '#061926',
    accentSoft: 'rgba(56, 189, 248, 0.16)',
    slotBg: 'rgba(255, 255, 255, 0.04)',
    slotBorder: 'rgba(148, 163, 184, 0.2)',
    cardFace: '#F6F8FC',
    cardBorder: '#CBD5E1',
    cardRed: '#E11D48',
    cardBlack: '#0F172A',
    cardBackPrimary: '#312E81',
    cardBackSecondary: '#1E1B4B',
    cardBackTrim: '#818CF8',
    cardBackGlyph: '✧',
    cardBackPattern: 'constellation',
    hintGlow: '#38BDF8',
    success: '#4ADE80',
  },
  ivory: {
    id: 'ivory',
    name: 'Warm Ivory',
    subtitle: 'Crisp sunlit linen & espresso ink',
    isDark: false,
    tableGradient: ['#EFE9DE', '#E4DCCD', '#D8CEBC'],
    surface: 'rgba(255, 252, 246, 0.9)',
    surfaceElevated: '#FFFFFF',
    surfaceBorder: 'rgba(120, 102, 78, 0.2)',
    textPrimary: '#1C1917',
    textSecondary: '#57534E',
    textMuted: '#5C544D',
    accent: '#92400E',
    accentText: '#FFFBEB',
    accentSoft: 'rgba(146, 64, 14, 0.12)',
    slotBg: 'rgba(92, 75, 55, 0.07)',
    slotBorder: 'rgba(92, 75, 55, 0.22)',
    cardFace: '#FFFFFF',
    cardBorder: '#D6D0C4',
    cardRed: '#C81E1E',
    cardBlack: '#1C1917',
    cardBackPrimary: '#7C2D12',
    cardBackSecondary: '#581C0C',
    cardBackTrim: '#FCD34D',
    cardBackGlyph: '✦',
    cardBackPattern: 'medallion',
    hintGlow: '#D97706',
    success: '#059669',
  },
  burgundy: {
    id: 'burgundy',
    name: 'Royal Velvet',
    subtitle: 'Deep crimson parlor felt with champagne trim',
    isDark: true,
    tableGradient: ['#5C1628', '#3F0E1B', '#280710'],
    surface: 'rgba(46, 10, 20, 0.88)',
    surfaceElevated: '#541324',
    surfaceBorder: 'rgba(243, 207, 134, 0.26)',
    textPrimary: '#FFF8F5',
    textSecondary: '#F1D4DA',
    textMuted: '#BD949E',
    accent: '#F3CF86',
    accentText: '#280710',
    accentSoft: 'rgba(243, 207, 134, 0.16)',
    slotBg: 'rgba(0, 0, 0, 0.22)',
    slotBorder: 'rgba(255, 255, 255, 0.18)',
    cardFace: '#FFFDF9',
    cardBorder: '#DCD4CA',
    cardRed: '#C81E35',
    cardBlack: '#18181B',
    cardBackPrimary: '#7F1D1D',
    cardBackSecondary: '#450A0A',
    cardBackTrim: '#F3CF86',
    cardBackGlyph: '♛',
    cardBackPattern: 'diamond',
    hintGlow: '#F3CF86',
    success: '#34D399',
  },
  ocean: {
    id: 'ocean',
    name: 'Pacific Dusk',
    subtitle: 'Deep coastal teal with seafoam highlights',
    isDark: true,
    tableGradient: ['#0D4A59', '#093440', '#052029'],
    surface: 'rgba(6, 34, 42, 0.86)',
    surfaceElevated: '#0D414F',
    surfaceBorder: 'rgba(94, 234, 212, 0.24)',
    textPrimary: '#F0FDFA',
    textSecondary: '#BAE6E0',
    textMuted: '#7FB2AC',
    accent: '#5EEAD4',
    accentText: '#04232B',
    accentSoft: 'rgba(94, 234, 212, 0.15)',
    slotBg: 'rgba(0, 0, 0, 0.2)',
    slotBorder: 'rgba(255, 255, 255, 0.18)',
    cardFace: '#FCFEFE',
    cardBorder: '#CBD5E1',
    cardRed: '#DC2626',
    cardBlack: '#0F172A',
    cardBackPrimary: '#0F766E',
    cardBackSecondary: '#134E4A',
    cardBackTrim: '#99F6E4',
    cardBackGlyph: '❖',
    cardBackPattern: 'lattice',
    hintGlow: '#5EEAD4',
    success: '#4ADE80',
  },
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian Gold',
    subtitle: 'True OLED black with brushed gold foil',
    isDark: true,
    tableGradient: ['#141416', '#0A0A0C', '#020203'],
    surface: 'rgba(20, 20, 24, 0.92)',
    surfaceElevated: '#1C1C21',
    surfaceBorder: 'rgba(234, 179, 8, 0.28)',
    textPrimary: '#FAFAFA',
    textSecondary: '#D4D4D8',
    textMuted: '#8E8E98',
    accent: '#EAB308',
    accentText: '#09090B',
    accentSoft: 'rgba(234, 179, 8, 0.16)',
    slotBg: 'rgba(255, 255, 255, 0.05)',
    slotBorder: 'rgba(255, 255, 255, 0.16)',
    cardFace: '#FBFBF9',
    cardBorder: '#D4D4D8',
    cardRed: '#DC2626',
    cardBlack: '#111113',
    cardBackPrimary: '#27272A',
    cardBackSecondary: '#09090B',
    cardBackTrim: '#EAB308',
    cardBackGlyph: '♠',
    cardBackPattern: 'deco',
    hintGlow: '#EAB308',
    success: '#4ADE80',
  },
};

export const THEME_LIST: AppTheme[] = [
  THEMES.emerald,
  THEMES.midnight,
  THEMES.ivory,
  THEMES.burgundy,
  THEMES.ocean,
  THEMES.obsidian,
];

export const CARD_BACKS: Record<Exclude<CardBackId, 'match'>, CardBackStyle> = {
  royal: {
    id: 'royal',
    name: 'Royal Navy',
    primary: '#17376E',
    secondary: '#0F254C',
    trim: '#E8C56B',
    glyph: '✦',
    pattern: 'medallion',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson Crown',
    primary: '#881337',
    secondary: '#4C0519',
    trim: '#FDE68A',
    glyph: '♛',
    pattern: 'diamond',
  },
  forest: {
    id: 'forest',
    name: 'Botanical',
    primary: '#14532D',
    secondary: '#052E16',
    trim: '#86EFAC',
    glyph: '❀',
    pattern: 'lattice',
  },
  obsidian: {
    id: 'obsidian',
    name: 'Gold Foil',
    primary: '#27272A',
    secondary: '#09090B',
    trim: '#EAB308',
    glyph: '♠',
    pattern: 'deco',
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset Rays',
    primary: '#9A3412',
    secondary: '#431407',
    trim: '#FDBA74',
    accent: '#FB923C',
    glyph: '☀',
    pattern: 'stripes',
  },
  indigo: {
    id: 'indigo',
    name: 'Starlight',
    primary: '#312E81',
    secondary: '#17153B',
    trim: '#C4B5FD',
    accent: '#818CF8',
    glyph: '✧',
    pattern: 'constellation',
  },
  arcade: {
    id: 'arcade',
    name: 'Retro Neon',
    primary: '#1E1B4B',
    secondary: '#0B0D21',
    trim: '#38BDF8',
    accent: '#FF3B8D',
    glyph: '◆',
    pattern: 'pixel',
  },
  linen: {
    id: 'linen',
    name: 'Ivory Club',
    primary: '#F6EFE2',
    secondary: '#E6DAC2',
    trim: '#1E3A5F',
    accent: '#9F1239',
    glyph: '♣',
    pattern: 'tattersall',
  },
};

export const CARD_BACK_LIST: CardBackStyle[] = [
  {
    id: 'match',
    name: 'Match Felt',
    primary: '#1E293B',
    secondary: '#0F172A',
    trim: '#F4C44E',
    glyph: '✦',
    pattern: 'medallion',
  },
  CARD_BACKS.royal,
  CARD_BACKS.crimson,
  CARD_BACKS.forest,
  CARD_BACKS.obsidian,
  CARD_BACKS.sunset,
  CARD_BACKS.indigo,
  CARD_BACKS.arcade,
  CARD_BACKS.linen,
];

export const CARD_FACES: Record<CardFaceId, CardFaceStyle> = {
  classic: {
    id: 'classic',
    name: 'Classic',
    subtitle: 'Crisp linen stock & balanced court crests',
    isDark: false,
  },
  jumbo: {
    id: 'jumbo',
    name: 'Large Print',
    subtitle: 'Oversized bold ranks for effortless scanning',
    isDark: false,
    background: '#FFFFFF',
    border: '#CBD5E1',
    red: '#DC2626',
    black: '#0F172A',
    blue: '#1D4ED8',
    green: '#15803D',
  },
  dark: {
    id: 'dark',
    name: 'Midnight',
    subtitle: 'Low-glare OLED slate cards with luminous ink',
    isDark: true,
    background: '#192130',
    border: '#364359',
    innerBorder: 'rgba(248, 250, 252, 0.08)',
    red: '#FB7185',
    black: '#F8FAFC',
    blue: '#60A5FA',
    green: '#34D399',
  },
  vintage: {
    id: 'vintage',
    name: 'Heritage',
    subtitle: 'Warm parchment stock with classic serif crests',
    isDark: false,
    background: '#F6ECD8',
    border: '#C6B38E',
    innerBorder: 'rgba(133, 102, 58, 0.34)',
    red: '#9F1239',
    black: '#231F20',
    blue: '#1E40AF',
    green: '#166534',
  },
  minimal: {
    id: 'minimal',
    name: 'Modern',
    subtitle: 'Clean Swiss typography & uncluttered face',
    isDark: false,
    background: '#FFFFFF',
    border: '#E2E8F0',
    red: '#E11D48',
    black: '#111827',
    blue: '#2563EB',
    green: '#16A34A',
  },
  arcade: {
    id: 'arcade',
    name: 'GamerBoy',
    subtitle: 'Deep indigo cartridge stock with neon ink',
    isDark: true,
    background: '#111428',
    border: '#4F46E5',
    innerBorder: 'rgba(56, 189, 248, 0.3)',
    red: '#FF3B8D',
    black: '#38BDF8',
    blue: '#FACC15',
    green: '#4ADE80',
  },
};

export const CARD_FACE_LIST: CardFaceStyle[] = [
  CARD_FACES.classic,
  CARD_FACES.jumbo,
  CARD_FACES.dark,
  CARD_FACES.vintage,
  CARD_FACES.minimal,
  CARD_FACES.arcade,
];

export function resolveTheme(
  themeId: ThemeId,
  cardBackId: CardBackId = 'match',
  fourColorDeck: boolean = false,
  cardFaceId: CardFaceId = 'classic'
): AppTheme {
  const base = THEMES[themeId] ?? THEMES.emerald;
  const back = cardBackId === 'match' ? null : CARD_BACKS[cardBackId];
  const face = CARD_FACES[cardFaceId] ?? CARD_FACES.classic;
  return {
    ...base,
    cardFaceId: face.id,
    cardFaceIsDark: face.isDark,
    cardFaceInnerBorder: face.innerBorder,
    cardFace: face.background ?? base.cardFace,
    cardBorder: face.border ?? base.cardBorder,
    cardRed: face.red ?? base.cardRed,
    cardBlack: face.black ?? base.cardBlack,
    cardBlue: face.blue ?? base.cardBlue ?? '#1D4ED8',
    cardGreen: face.green ?? base.cardGreen ?? '#15803D',
    ...(back
      ? {
          cardBackPrimary: back.primary,
          cardBackSecondary: back.secondary,
          cardBackTrim: back.trim,
          cardBackAccent: back.accent,
          cardBackGlyph: back.glyph,
          cardBackPattern: back.pattern,
        }
      : {
          cardBackPattern: base.cardBackPattern ?? 'medallion',
        }),
    fourColorDeck,
  };
}
