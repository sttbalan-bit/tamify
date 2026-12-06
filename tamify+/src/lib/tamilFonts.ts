/**
 * Tamil Unicode fonts offered for Word export. The TAU family is the Tamil Nadu
 * Government standard set published by the Tamil Virtual Academy; the fonts are
 * NOT bundled with Tamify (no redistribution licence is published) — Word uses
 * them when they are installed on the computer, from the official page below.
 */
export const TVA_FONTS_URL = 'https://www.tamilvu.org/ta/tkbd-index-341488';

export const TAU_FONTS = [
  'TAU-Marutham', 'TAU-Valluvar', 'TAU-Kambar', 'TAU-Barathi', 'TAU-Kabilar', 'TAU-Kaveri',
  'TAU-Ezhil', 'TAU-Kurinji', 'TAU-Mullai', 'TAU-Paalai', 'TAU-Neythal', 'TAU-Malar',
  'TAU-Nilavu', 'TAU-Urai', 'TAU-Achu',
] as const;

export type TauFont = (typeof TAU_FONTS)[number];

export const SYSTEM_TAMIL_FONTS = ['Nirmala UI', 'Noto Sans Tamil', 'Latha', 'Vijaya', 'Tamil Sangam MN'] as const;

export type TamilWordFont = TauFont | (typeof SYSTEM_TAMIL_FONTS)[number] | 'Marutham' | 'Arial Unicode MS';
