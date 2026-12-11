import React, { useEffect, useRef, useState } from 'react';
import { CompanionDecor, CompanionOutfit, LoadAction, LoadEmotion } from '../../types';

export type TouchInteractionZone = 'pet_head' | 'poke_cheek' | 'caught_peek' | 'touch_outfit';

interface OutfitCalibration {
  id: CompanionOutfit;
  label: string;
  src: string;
  aspectRatio: number;
  heightClass?: string;
}

export const OUTFIT_CONFIG: Record<CompanionOutfit, OutfitCalibration> = {
  casual: {
    id: 'casual',
    label: '宽松服',
    src: '/assets/sprites/load_casual.png',
    aspectRatio: 1170 / 2102,
    heightClass: 'h-[160%]',
  },
  uniform: {
    id: 'uniform',
    label: '校服',
    src: '/assets/sprites/load_uniform.png',
    aspectRatio: 1174 / 2148,
    heightClass: 'h-[160%]',
  },
  outing: {
    id: 'outing',
    label: '出门服',
    src: '/assets/sprites/load_outing.png',
    aspectRatio: 1167 / 2126,
    heightClass: 'h-[160%]',
  },
};

export const DECOR_OPTIONS: Array<{ id: CompanionDecor; label: string }> = [
  { id: 'pure_black', label: '黑白渐变' },
];

export function normalizeCompanionDecor(_decor?: CompanionDecor | string): CompanionDecor {
  return 'pure_black';
}

interface LoadLive2DStageProps {
  outfit: CompanionOutfit;
  decor: CompanionDecor;
  emotion: LoadEmotion;
  action: LoadAction;
  actionSeq: number;
  isTypingByUser: boolean;
  isCharacterSpeaking: boolean;
  characterName: string;
  cameraMonitorEnabled?: boolean;
  onCameraSnapshot?: (base64Jpeg: string) => void;
  onInteract: (zone: TouchInteractionZone) => void;
}

const DecoratedBackdrop: React.FC<{ decor: CompanionDecor }> = () => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{
        background:
          'linear-gradient(180deg, #ffffff 0%, #f4f4f4 10%, #d2d2d2 30%, #969696 54%, #525252 78%, #1c1c1c 94%, #0d0d0d 100%)',
      }}
    />
  );
};

export const LoadLive2DStage: React.FC<LoadLive2DStageProps> = ({
  outfit,
  decor,
  action,
  actionSeq,
  characterName,
  onInteract,
}) => {
  const cal = OUTFIT_CONFIG[outfit];

  const headAnchorRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const warmthTimerRef = useRef<number | null>(null);
  const [showPatWarmth, setShowPatWarmth] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.src = cal.src;
  }, [cal.src]);

  useEffect(() => {
    if (action === 'pat_head') {
      setShowPatWarmth(true);
      const t = window.setTimeout(() => setShowPatWarmth(false), 2200);
      return () => window.clearTimeout(t);
    }
  }, [action, actionSeq]);

  useEffect(() => {
    return () => {
      if (warmthTimerRef.current) {
        window.clearTimeout(warmthTimerRef.current);
      }
    };
  }, []);

  const classifyTouchZone = (clientY: number): TouchInteractionZone => {
    const rect = headAnchorRef.current?.getBoundingClientRect();
    if (!rect) return 'touch_outfit';
    const relY = (clientY - rect.top) / rect.height;
    if (relY < 0.16) return 'pet_head';
    if (relY < 0.265) return 'poke_cheek';
    return 'touch_outfit';
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = headAnchorRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    const hitHead = relX >= 0.3 && relX <= 0.7 && relY >= 0.02 && relY <= 0.28;
    const hitTorso = relX >= 0.22 && relX <= 0.78 && relY > 0.28 && relY <= 0.74;
    if (!hitHead && !hitTorso) {
      return;
    }

    const nowMs = Date.now();
    const prevTap = lastTapRef.current;
    const isDoubleTap =
      nowMs - prevTap.time <= 380 && Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <= 44;
    if (!isDoubleTap) {
      lastTapRef.current = { time: nowMs, x: e.clientX, y: e.clientY };
      return;
    }
    lastTapRef.current = { time: 0, x: 0, y: 0 };

    const zone = classifyTouchZone(e.clientY);
    if (zone === 'pet_head') {
      setShowPatWarmth(true);
      if (warmthTimerRef.current) window.clearTimeout(warmthTimerRef.current);
      warmthTimerRef.current = window.setTimeout(() => {
        setShowPatWarmth(false);
        warmthTimerRef.current = null;
      }, 1800);
    }

    onInteract(zone);
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      className="relative w-full h-full flex items-start justify-center overflow-hidden touch-none cursor-pointer"
    >
      <DecoratedBackdrop decor={decor} />

      {showPatWarmth && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-[6%] left-[24%] right-[24%] z-20 flex justify-center"
        >
          <div
            className="w-28 h-12 rounded-full blur-xl opacity-75"
            style={{
              background:
                'radial-gradient(circle, rgba(245,194,142,0.5) 0%, rgba(244,174,146,0.2) 60%, transparent 100%)',
            }}
          />
        </div>
      )}

      {/* Smooth 2D Otome Visual Novel Half-Body Sprite & Crossfading Expression Differentials */}
      <div
        className={`relative ${cal.heightClass || 'h-[160%]'} pt-[3%] flex items-start justify-center pointer-events-none`}
      >
        <div
          style={{
            aspectRatio: String(cal.aspectRatio),
          }}
          className="relative h-full max-w-none origin-top pointer-events-auto"
        >
          <div ref={headAnchorRef} className="relative w-full h-full">
            <img
              src={cal.src}
              alt={characterName}
              draggable={false}
              referrerPolicy="no-referrer"
              style={{
                filter: 'drop-shadow(0 6px 14px rgba(0, 0, 0, 0.14))',
              }}
              className="relative z-10 w-full h-full object-contain select-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
