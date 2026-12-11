import { CompanionOutfit, LoadEmotion } from '../types';

export interface PatchRect {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export interface OutfitPatchSpec {
  face: PatchRect;
  exprMouth: PatchRect;
}

export const VN_EMOTIONS: readonly LoadEmotion[] = [
  'neutral',
  'smile',
  'closed_smile',
  'shy',
  'blush',
  'smirk',
  'angry',
  'surprised',
  'sad',
] as const;

const LEGACY_EMOTION_MAP: Record<string, LoadEmotion> = {
  gentle_peek: 'smile',
  peek: 'shy',
  blink: 'neutral',
  sleepy: 'sad',
  happy: 'smile',
  jealous: 'angry',
  annoyed: 'angry',
  shocked: 'surprised',
};

export function normalizeVnEmotion(raw?: string): LoadEmotion {
  const key = String(raw || '').trim().toLowerCase();
  if ((VN_EMOTIONS as readonly string[]).includes(key)) {
    return key as LoadEmotion;
  }
  return LEGACY_EMOTION_MAP[key] || 'neutral';
}

export function getExpressionPatchPaths(
  outfit: CompanionOutfit,
  emotion: LoadEmotion
): { faceSrc?: string; exprMouthSrc?: string } {
  if (emotion === 'neutral') {
    return outfit === 'outing'
      ? { exprMouthSrc: '/assets/sprites/patches/expr_outing_neutral_mouth.png' }
      : {};
  }
  return {
    faceSrc: `/assets/sprites/patches/expr_${outfit}_${emotion}_face.png`,
    exprMouthSrc: `/assets/sprites/patches/expr_${outfit}_${emotion}_mouth.png`,
  };
}

export const LOAD_PATCH_MANIFEST: Record<CompanionOutfit, OutfitPatchSpec> = {
  casual: {
    face: { leftPct: 39.402, topPct: 12.274, widthPct: 21.197, heightPct: 6.185 },
    exprMouth: { leftPct: 46.752, topPct: 19.363, widthPct: 8.034, heightPct: 1.427 },
  },
  uniform: {
    face: { leftPct: 39.438, topPct: 13.594, widthPct: 21.124, heightPct: 6.052 },
    exprMouth: { leftPct: 46.763, topPct: 20.531, widthPct: 8.007, heightPct: 1.397 },
  },
  outing: {
    face: { leftPct: 39.237, topPct: 12.752, widthPct: 21.017, heightPct: 6.095 },
    exprMouth: { leftPct: 46.525, topPct: 19.737, widthPct: 7.966, heightPct: 1.406 },
  },
};
