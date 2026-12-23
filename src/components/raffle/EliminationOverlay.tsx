'use client';

import React from 'react';
import { UserX } from 'lucide-react';

interface EliminationOverlayProps {
  isOpen: boolean;
  name: string;
  round: number;
  targetRound: number;
  isLastSurvivorNext?: boolean;
}

export const EliminationOverlay: React.FC<EliminationOverlayProps> = ({
  isOpen,
  name,
  round,
  targetRound,
  isLastSurvivorNext = false,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-in fade-in duration-200 pointer-events-none">
      <div className="relative w-full max-w-lg rounded-3xl border-2 border-red-500/80 bg-gradient-to-b from-red-950/90 via-stage-dark/95 to-black p-8 text-center shadow-[0_0_70px_rgba(239,68,68,0.6)] animate-in zoom-in-95 duration-200">
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-red-500/20 border border-red-400/50 text-red-400">
          <UserX className="h-9 w-9" />
        </div>

        <div className="inline-flex items-center gap-2 rounded-full bg-red-500/20 border border-red-400/40 px-4 py-1 text-xs font-black tracking-wider text-red-300 uppercase">
          <span>รอบที่ {round} / {targetRound} — ถูกคัดออก!</span>
        </div>

        {/* Name with animated glowing red strike-through sweep */}
        <div className="relative mt-5 inline-block max-w-full px-4 py-1">
          <h2 className="text-3xl sm:text-5xl font-black text-white/80 break-words">
            {name}
          </h2>
          <span
            data-testid="strikethrough-bar"
            className="animate-strikethrough pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-2 sm:h-2.5 rounded-full bg-gradient-to-r from-red-600 via-rose-400 to-red-600 shadow-[0_0_20px_rgba(239,68,68,0.95)]"
          />
        </div>

        <p
          className={`mt-4 text-sm font-bold animate-pulse ${
            isLastSurvivorNext ? 'text-gold-light' : 'text-white/60'
          }`}
        >
          {isLastSurvivorNext
            ? 'เหลือผู้โชคดีคนสุดท้ายแล้ว! กำลังประกาศรางวัล...'
            : 'กำลังตัดชื่อออกและหมุนรอบถัดไป...'}
        </p>
      </div>
    </div>
  );
};
