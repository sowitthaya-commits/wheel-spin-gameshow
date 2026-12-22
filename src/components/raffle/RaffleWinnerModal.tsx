'use client';

import React, { useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { Trophy, Sparkles, X, Clock, Gift } from 'lucide-react';

interface RaffleWinnerModalProps {
  isOpen: boolean;
  winnerName: string;
  prizeName: string;
  prizeImageUrl?: string;
  winningRound: number;
  onClose: () => void;
}

export const RaffleWinnerModal: React.FC<RaffleWinnerModalProps> = ({
  isOpen,
  winnerName,
  prizeName,
  prizeImageUrl,
  winningRound,
  onClose,
}) => {
  const [cooldown, setCooldown] = useState<number>(5);

  useEffect(() => {
    if (isOpen) {
      setCooldown(5);

      const timer = setInterval(() => {
        setCooldown(prev => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      // Festive gold fireworks confetti
      const duration = 4 * 1000;
      const animationEnd = Date.now() + duration;
      const defaults = { startVelocity: 32, spread: 360, ticks: 65, zIndex: 9999 };
      const randomInRange = (min: number, max: number) => Math.random() * (max - min) + min;

      const interval: NodeJS.Timeout = setInterval(() => {
        const timeLeft = animationEnd - Date.now();
        if (timeLeft <= 0) {
          return clearInterval(interval);
        }
        const particleCount = 55 * (timeLeft / duration);
        confetti({
          ...defaults,
          particleCount,
          origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 },
          colors: ['#FFE57F', '#FFD700', '#F5B041', '#FFFFFF', '#D4AF37'],
        });
        confetti({
          ...defaults,
          particleCount,
          origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 },
          colors: ['#FFE57F', '#FFD700', '#F5B041', '#FFFFFF', '#D4AF37'],
        });
      }, 250);

      return () => {
        clearInterval(timer);
        clearInterval(interval);
      };
    } else {
      setCooldown(5);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSafeClose = () => {
    if (cooldown === 0) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 backdrop-blur-xl p-4 animate-in fade-in duration-300 overflow-y-auto">
      <div className="relative w-full max-w-2xl overflow-hidden rounded-3xl border-4 border-gold-bright bg-gradient-to-b from-black via-stage-card to-black p-6 sm:p-8 text-center shadow-[0_0_100px_rgba(245,176,65,0.9)] animate-in zoom-in-95 duration-300 my-auto">
        {/* Close Button (X) - Disabled during 5s cooldown */}
        <button
          onClick={handleSafeClose}
          disabled={cooldown > 0}
          className={`absolute right-4 top-4 rounded-full p-2 transition ${
            cooldown > 0
              ? 'opacity-20 cursor-not-allowed text-white/30'
              : 'bg-white/10 text-white/70 hover:bg-white/20 hover:text-white'
          }`}
          aria-label="Close"
        >
          <X className="h-6 w-6" />
        </button>

        {/* Celebration Header */}
        <div className="flex items-center justify-center gap-2 text-gold-light font-black text-base sm:text-lg tracking-wider uppercase">
          <Sparkles className="h-5 w-5 text-gold animate-spin" />
          <span>ยินดีด้วย! ผู้โชคดี (รอบตัดสินที่ {winningRound})</span>
          <Sparkles className="h-5 w-5 text-gold animate-spin" />
        </div>

        {/* LARGE Prize Image Showcase */}
        {prizeImageUrl ? (
          <div className="mt-5 flex justify-center">
            <div className="relative rounded-2xl border-2 border-gold/70 bg-black/60 p-2 shadow-[0_0_45px_rgba(245,176,65,0.5)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={prizeImageUrl}
                alt={prizeName}
                className="max-h-64 sm:max-h-72 w-auto max-w-full object-contain rounded-xl"
              />
            </div>
          </div>
        ) : (
          <div className="mx-auto mt-4 flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-tr from-gold-dark via-gold to-gold-light shadow-[0_0_40px_rgba(245,176,65,0.9)] animate-bounce">
            <Trophy className="h-14 w-14 text-stage-dark" />
          </div>
        )}

        {/* Prize Title Badge */}
        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-gold/50 bg-gold/15 px-5 py-1.5 text-gold font-extrabold text-base sm:text-xl shadow-inner">
          <Gift className="h-5 w-5 text-gold-light shrink-0" />
          <span>{prizeName}</span>
        </div>

        {/* Winner Name */}
        <div className="mt-4 rounded-2xl border border-white/20 bg-white/10 px-6 py-5 backdrop-blur-sm shadow-inner">
          <p className="text-xs font-bold uppercase tracking-widest text-white/60">
            ผู้ได้รับรางวัล
          </p>
          <h2 className="mt-1.5 text-3xl sm:text-5xl font-black text-white drop-shadow-[0_2px_14px_rgba(245,176,65,0.7)] break-words">
            {winnerName}
          </h2>
        </div>

        {/* Action Button with 5s Cooldown */}
        <button
          onClick={handleSafeClose}
          disabled={cooldown > 0}
          className={`mt-6 w-full flex items-center justify-center gap-2 rounded-2xl py-4 text-lg sm:text-xl font-bold transition-all duration-200 select-none ${
            cooldown > 0
              ? 'bg-white/10 text-white/40 cursor-not-allowed border border-white/10'
              : 'bg-gradient-to-r from-gold-dark via-gold to-gold-light text-stage-dark shadow-[0_0_30px_rgba(245,176,65,0.7)] hover:brightness-110 active:scale-95'
          }`}
        >
          {cooldown > 0 ? (
            <>
              <Clock className="h-5 w-5 animate-pulse" />
              <span>ฉลองชัยชนะ... (ปิดได้ใน {cooldown} วิ)</span>
            </>
          ) : (
            <span>ตกลง / ปิดหน้าต่าง</span>
          )}
        </button>
      </div>
    </div>
  );
};
