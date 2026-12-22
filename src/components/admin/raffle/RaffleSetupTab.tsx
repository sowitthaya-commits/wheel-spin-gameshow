'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { RafflePrize, RaffleEntry } from '../../../types/game';
import { parseExcelBuffer, parseUniqueNames } from '../../../lib/excel-import';
import { compressImageToBase64 } from '../../../lib/image-utils';
import { normalizeParticipantName, getRemainingRaffleEntries } from '../../../lib/raffle-math';
import {
  Gift,
  Plus,
  Trash2,
  Upload,
  FileSpreadsheet,
  Image as ImageIcon,
  Clock,
  Users,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';

interface RaffleSetupTabProps {
  prizes: RafflePrize[];
  activePrizeId?: string;
  isStageSwitchLocked?: boolean;
  onUpdatePrizes: (prizes: RafflePrize[]) => Promise<void> | void;
  onResetActivePrizeState?: () => Promise<void> | void;
}

interface PendingImport {
  fileName: string;
  rawRows: string[];
  skipHeader: boolean;
}

export const RaffleSetupTab: React.FC<RaffleSetupTabProps> = ({
  prizes,
  activePrizeId,
  isStageSwitchLocked = false,
  onUpdatePrizes,
  onResetActivePrizeState,
}) => {
  const [selectedPrizeId, setSelectedPrizeId] = useState<string>(prizes[0]?.id || '');
  const [manualInput, setManualInput] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importError, setImportError] = useState<string>('');
  const [imageError, setImageError] = useState<string>('');
  const [isCompressingImage, setIsCompressingImage] = useState<boolean>(false);

  const selectedPrize = useMemo(
    () => prizes.find(p => p.id === selectedPrizeId) || prizes[0] || null,
    [prizes, selectedPrizeId]
  );

  // Local draft inputs saved onBlur to avoid whole-array Firebase writes on every keystroke
  const [draftName, setDraftName] = useState<string>(selectedPrize?.name || '');
  const [draftImageUrl, setDraftImageUrl] = useState<string>(selectedPrize?.imageUrl || '');
  const [draftTargetRound, setDraftTargetRound] = useState<string>(
    String(selectedPrize?.targetRound ?? 10)
  );
  const [draftSpinDur, setDraftSpinDur] = useState<string>(
    String(selectedPrize?.spinDurationSec ?? 4)
  );
  const [draftFinalDur, setDraftFinalDur] = useState<string>(
    String(selectedPrize?.finalSpinDurationSec ?? 6)
  );
  const [draftElimPause, setDraftElimPause] = useState<string>(
    String(selectedPrize?.elimPauseSec ?? 2.5)
  );

  useEffect(() => {
    if (!selectedPrize) return;
    setDraftName(selectedPrize.name);
    setDraftImageUrl(selectedPrize.imageUrl || '');
    setDraftTargetRound(String(selectedPrize.targetRound));
    setDraftSpinDur(String(selectedPrize.spinDurationSec));
    setDraftFinalDur(String(selectedPrize.finalSpinDurationSec));
    setDraftElimPause(String(selectedPrize.elimPauseSec));
  }, [
    selectedPrize?.id,
    selectedPrize?.name,
    selectedPrize?.imageUrl,
    selectedPrize?.targetRound,
    selectedPrize?.spinDurationSec,
    selectedPrize?.finalSpinDurationSec,
    selectedPrize?.elimPauseSec,
  ]);

  const isSelectedLockedForDestructiveEdit = Boolean(
    isStageSwitchLocked && selectedPrize && selectedPrize.id === activePrizeId
  );

  const updateSelectedPrize = (updater: (prize: RafflePrize) => RafflePrize) => {
    if (!selectedPrize) return;
    const updated = prizes.map(p => (p.id === selectedPrize.id ? updater(p) : p));
    onUpdatePrizes(updated);
  };

  const handleAddPrize = () => {
    const newId = `raffle_prize_${Date.now()}`;
    const newPrize: RafflePrize = {
      id: newId,
      name: `รางวัลที่ ${prizes.length + 1}`,
      imageUrl: '',
      entries: [],
      eliminatedIds: [],
      disqualifiedEntries: [],
      targetRound: 10,
      spinDurationSec: 4,
      finalSpinDurationSec: 6,
      elimPauseSec: 2.5,
      winner: null,
      winnerRemovedFromOthers: false,
    };
    onUpdatePrizes([...prizes, newPrize]);
    setSelectedPrizeId(newId);
  };

  const handleDeletePrize = (id: string) => {
    if (isStageSwitchLocked && id === activePrizeId) {
      return;
    }
    if (prizes.length <= 1) {
      alert('ต้องมีอย่างน้อย 1 รางวัลในระบบจับฉลาก');
      return;
    }
    if (typeof window !== 'undefined' && !window.confirm('ยืนยันลบรางวัลนี้และรายชื่อทั้งหมดในรางวัลนี้?')) {
      return;
    }
    // Prune any orphaned cross-prize disqualifications referencing the deleted prize
    const remaining = prizes
      .filter(p => p.id !== id)
      .map(p => ({
        ...p,
        disqualifiedEntries: (p.disqualifiedEntries || []).filter(d => d.byPrizeId !== id),
      }));
    onUpdatePrizes(remaining);
    if (selectedPrize?.id === id) {
      setSelectedPrizeId(remaining[0]?.id || '');
    }
    if (id === activePrizeId) {
      onResetActivePrizeState?.();
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPrize) return;

    setImageError('');
    setIsCompressingImage(true);
    try {
      const compressed = await compressImageToBase64(file, { maxDimension: 800, quality: 0.8 });
      updateSelectedPrize(p => ({ ...p, imageUrl: compressed }));
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดรูปได้');
    } finally {
      setIsCompressingImage(false);
    }
  };

  const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError('');
    try {
      const buffer = await file.arrayBuffer();
      const { rawRows, detectedHeader } = parseExcelBuffer(buffer, file.name);
      if (rawRows.length === 0) {
        setImportError('ไม่พบรายชื่อในคอลัมน์แรกของไฟล์นี้');
        return;
      }
      setPendingImport({
        fileName: file.name,
        rawRows,
        skipHeader: detectedHeader,
      });
    } catch {
      setImportError('ไม่สามารถอ่านไฟล์ Excel/CSV นี้ได้ กรุณาตรวจสอบรูปแบบไฟล์');
    }
  };

  const importPreview = useMemo(() => {
    if (!pendingImport) return null;
    return parseUniqueNames(pendingImport.rawRows, pendingImport.skipHeader);
  }, [pendingImport]);

  const applyExcelImport = (mode: 'replace' | 'append') => {
    if (!selectedPrize || !importPreview) return;

    if (mode === 'replace') {
      if (isSelectedLockedForDestructiveEdit) return;
      const nextEntries: RaffleEntry[] = importPreview.names.map((name, idx) => ({
        id: `ent_${Date.now()}_${idx}`,
        name,
      }));
      const targetId = selectedPrize.id;
      const updated = prizes.map(p => {
        if (p.id === targetId) {
          return {
            ...p,
            entries: nextEntries,
            eliminatedIds: [],
            disqualifiedEntries: [],
            winner: null,
            winnerRemovedFromOthers: false,
          };
        }
        return {
          ...p,
          disqualifiedEntries: (p.disqualifiedEntries || []).filter(d => d.byPrizeId !== targetId),
        };
      });
      onUpdatePrizes(updated);
      if (targetId === activePrizeId) {
        onResetActivePrizeState?.();
      }
    } else {
      const existingKeys = new Set(selectedPrize.entries.map(e => normalizeParticipantName(e.name)));
      const toAdd: RaffleEntry[] = [];
      importPreview.names.forEach((name, idx) => {
        const key = normalizeParticipantName(name);
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          toAdd.push({ id: `ent_${Date.now()}_${idx}`, name });
        }
      });
      updateSelectedPrize(p => ({
        ...p,
        entries: [...p.entries, ...toAdd],
      }));
    }

    setPendingImport(null);
  };

  const handleManualAdd = () => {
    if (!selectedPrize || !manualInput.trim()) return;
    const rawLines = manualInput.split(/\r?\n/);
    const { names } = parseUniqueNames(rawLines, false);

    const existingKeys = new Set(selectedPrize.entries.map(e => normalizeParticipantName(e.name)));
    const newEntries: RaffleEntry[] = [];
    names.forEach((name, idx) => {
      const key = normalizeParticipantName(name);
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        newEntries.push({ id: `ent_${Date.now()}_${idx}`, name });
      }
    });

    if (newEntries.length > 0) {
      updateSelectedPrize(p => ({
        ...p,
        entries: [...p.entries, ...newEntries],
      }));
    }
    setManualInput('');
  };

  const handleDeleteEntry = (entryId: string) => {
    if (!selectedPrize) return;
    updateSelectedPrize(p => ({
      ...p,
      entries: p.entries.filter(e => e.id !== entryId),
      eliminatedIds: p.eliminatedIds.filter(id => id !== entryId),
      disqualifiedEntries: (p.disqualifiedEntries || []).filter(d => d.entryId !== entryId),
    }));
  };

  const handleClearEntries = () => {
    if (!selectedPrize || selectedPrize.entries.length === 0 || isSelectedLockedForDestructiveEdit) return;
    if (typeof window !== 'undefined' && !window.confirm('ยืนยันล้างรายชื่อทั้งหมดและผลจับรางวัลของรางวัลนี้?')) {
      return;
    }
    const targetId = selectedPrize.id;
    const updated = prizes.map(p => {
      if (p.id === targetId) {
        return {
          ...p,
          entries: [],
          eliminatedIds: [],
          disqualifiedEntries: [],
          winner: null,
          winnerRemovedFromOthers: false,
        };
      }
      return {
        ...p,
        disqualifiedEntries: (p.disqualifiedEntries || []).filter(d => d.byPrizeId !== targetId),
      };
    });
    onUpdatePrizes(updated);
    if (targetId === activePrizeId) {
      onResetActivePrizeState?.();
    }
  };

  const filteredEntries = useMemo(() => {
    if (!selectedPrize) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return selectedPrize.entries;
    return selectedPrize.entries.filter(e => e.name.toLowerCase().includes(q));
  }, [selectedPrize, searchQuery]);

  const estimatedImageKb = selectedPrize?.imageUrl?.startsWith('data:')
    ? Math.round((selectedPrize.imageUrl.length * 3) / 4 / 1024)
    : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
      {/* Left Sidebar: Prize List */}
      <div className="rounded-3xl border border-white/10 bg-stage-card/80 p-5 backdrop-blur-md shadow-xl flex flex-col gap-3 h-fit">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-gold font-bold text-sm uppercase tracking-wider">
            <Gift className="h-4 w-4" />
            <span>รายการรางวัล ({prizes.length})</span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {prizes.map((p, index) => {
            const isSelected = selectedPrize?.id === p.id;
            const activeCount = getRemainingRaffleEntries(p).length;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 rounded-2xl p-3 border transition cursor-pointer ${
                  isSelected
                    ? 'bg-gold/15 border-gold text-white shadow-md'
                    : 'bg-stage-dark/80 border-white/10 text-white/75 hover:border-white/30'
                }`}
                onClick={() => {
                  setSelectedPrizeId(p.id);
                  setPendingImport(null);
                  setImportError('');
                  setImageError('');
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                      isSelected ? 'bg-gold text-stage-dark' : 'bg-white/10 text-white/60'
                    }`}
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{p.name}</p>
                    <p className="text-[11px] text-white/50">
                      {activeCount}/{p.entries.length} ชื่อ • รอบที่ {p.targetRound}
                    </p>
                  </div>
                </div>

                {p.winner && <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />}
              </div>
            );
          })}
        </div>

        <button
          onClick={handleAddPrize}
          className="mt-1 flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gold/40 bg-gold/5 py-2.5 px-4 text-xs font-bold text-gold hover:bg-gold/15 hover:border-gold transition"
        >
          <Plus className="h-4 w-4" />
          <span>เพิ่มรางวัลใหม่</span>
        </button>
      </div>

      {/* Right Main Area: Selected Prize Editor */}
      {selectedPrize ? (
        <div className="flex flex-col gap-6">
          {/* 1. Prize Details & Compressed Image */}
          <div className="rounded-3xl border border-white/10 bg-stage-card/80 p-6 backdrop-blur-md shadow-xl">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2 text-gold font-bold text-sm uppercase tracking-wider">
                <ImageIcon className="h-5 w-5" />
                <span>ตั้งค่ารางวัล & รูปภาพประกอบ</span>
              </div>
              <button
                onClick={() => handleDeletePrize(selectedPrize.id)}
                disabled={isSelectedLockedForDestructiveEdit}
                title={isSelectedLockedForDestructiveEdit ? 'รอให้การหมุนรางวัลนี้จบก่อน' : undefined}
                className="flex items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>ลบรางวัลนี้</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-white/70 block mb-1">ชื่อรางวัล:</label>
                <input
                  type="text"
                  value={draftName}
                  onChange={e => setDraftName(e.target.value)}
                  onBlur={() => {
                    if (draftName !== selectedPrize.name) {
                      updateSelectedPrize(p => ({ ...p, name: draftName }));
                    }
                  }}
                  placeholder="เช่น รางวัลที่ 1: iPhone 16 Pro"
                  className="w-full rounded-2xl border border-white/20 bg-stage-dark p-3 text-sm font-bold text-white focus:border-gold outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-white/70 block mb-1">
                  รูปรางวัล (วาง URL หรือ อัปโหลด — ย่อขนาดอัตโนมัติ):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draftImageUrl}
                    onChange={e => setDraftImageUrl(e.target.value)}
                    onBlur={() => {
                      if (draftImageUrl !== (selectedPrize.imageUrl || '')) {
                        updateSelectedPrize(p => ({ ...p, imageUrl: draftImageUrl }));
                      }
                    }}
                    placeholder="https://example.com/prize.png"
                    className="w-full rounded-2xl border border-white/20 bg-stage-dark p-3 text-sm text-white focus:border-gold outline-none"
                  />
                  <label className="flex items-center gap-1.5 shrink-0 rounded-2xl border border-gold/40 bg-gold/15 px-4 py-2 text-xs font-bold text-gold cursor-pointer hover:bg-gold/25 transition">
                    <Upload className="h-4 w-4" />
                    <span>{isCompressingImage ? 'กำลังย่อ...' : 'อัปโหลดรูป'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                      disabled={isCompressingImage}
                    />
                  </label>
                </div>
                {imageError && <p className="text-xs text-red-400 mt-1.5">{imageError}</p>}
              </div>
            </div>

            {selectedPrize.imageUrl && (
              <div className="mt-4 flex items-center gap-4 p-3 rounded-2xl bg-black/40 border border-white/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedPrize.imageUrl}
                  alt={selectedPrize.name}
                  className="h-20 w-20 object-contain rounded-xl bg-black/50 p-1 border border-gold/30"
                />
                <div className="text-xs text-white/70">
                  <p className="font-bold text-white">พรีวิวรูปรางวัล (จะแสดงขนาดใหญ่ตอนประกาศผล)</p>
                  {estimatedImageKb !== null && (
                    <p className="text-emerald-400 mt-0.5">
                      บีบอัดแล้วประมาณ {estimatedImageKb} KB
                    </p>
                  )}
                </div>
                <button
                  onClick={() => updateSelectedPrize(p => ({ ...p, imageUrl: '' }))}
                  className="ml-auto text-xs font-bold text-red-400 hover:underline"
                >
                  ลบรูป
                </button>
              </div>
            )}

            {/* Round & Timing Settings */}
            <div className="mt-6 pt-5 border-t border-white/10">
              <div className="flex items-center gap-2 text-gold font-bold text-xs uppercase tracking-wider mb-3">
                <Clock className="h-4 w-4" />
                <span>ตั้งค่ารอบตัดสิน & ความเร็วการหมุน</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] text-white/60 block mb-1">รอบตัดสินผู้ชนะ:</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={draftTargetRound}
                    onChange={e => setDraftTargetRound(e.target.value)}
                    onBlur={() => {
                      const val = Math.min(200, Math.max(1, parseInt(draftTargetRound, 10) || 1));
                      setDraftTargetRound(String(val));
                      if (val !== selectedPrize.targetRound) {
                        updateSelectedPrize(p => ({ ...p, targetRound: val }));
                      }
                    }}
                    className="w-full rounded-xl border border-gold/40 bg-stage-dark p-2.5 text-center text-sm font-black text-gold focus:border-gold outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/60 block mb-1">เวลาหมุนรอบคัดออก (วิ):</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    step={0.5}
                    value={draftSpinDur}
                    onChange={e => setDraftSpinDur(e.target.value)}
                    onBlur={() => {
                      const val = Math.min(30, Math.max(1, parseFloat(draftSpinDur) || 4));
                      setDraftSpinDur(String(val));
                      if (val !== selectedPrize.spinDurationSec) {
                        updateSelectedPrize(p => ({ ...p, spinDurationSec: val }));
                      }
                    }}
                    className="w-full rounded-xl border border-white/20 bg-stage-dark p-2.5 text-center text-sm font-bold text-white focus:border-gold outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/60 block mb-1">เวลาหมุนรอบตัดสิน (วิ):</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    step={0.5}
                    value={draftFinalDur}
                    onChange={e => setDraftFinalDur(e.target.value)}
                    onBlur={() => {
                      const val = Math.min(30, Math.max(1, parseFloat(draftFinalDur) || 6));
                      setDraftFinalDur(String(val));
                      if (val !== selectedPrize.finalSpinDurationSec) {
                        updateSelectedPrize(p => ({ ...p, finalSpinDurationSec: val }));
                      }
                    }}
                    className="w-full rounded-xl border border-white/20 bg-stage-dark p-2.5 text-center text-sm font-bold text-white focus:border-gold outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/60 block mb-1">เวลาโชว์ป้ายขีดฆ่า (วิ):</label>
                  <input
                    type="number"
                    min={0.5}
                    max={15}
                    step={0.5}
                    value={draftElimPause}
                    onChange={e => setDraftElimPause(e.target.value)}
                    onBlur={() => {
                      const val = Math.min(15, Math.max(0.5, parseFloat(draftElimPause) || 2.5));
                      setDraftElimPause(String(val));
                      if (val !== selectedPrize.elimPauseSec) {
                        updateSelectedPrize(p => ({ ...p, elimPauseSec: val }));
                      }
                    }}
                    className="w-full rounded-xl border border-white/20 bg-stage-dark p-2.5 text-center text-sm font-bold text-white focus:border-gold outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2. Participant List & Excel Import */}
          <div className="rounded-3xl border border-white/10 bg-stage-card/80 p-6 backdrop-blur-md shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2 text-gold font-bold text-sm uppercase tracking-wider">
                <Users className="h-5 w-5" />
                <span>
                  รายชื่อผู้มีสิทธิ์ ({selectedPrize.entries.length} คน • เหลือลุ้น{' '}
                  {getRemainingRaffleEntries(selectedPrize).length} คน)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-bold text-white cursor-pointer shadow hover:brightness-110 transition">
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>นำเข้า Excel / CSV</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleExcelFileSelect}
                    className="hidden"
                  />
                </label>

                {selectedPrize.entries.length > 0 && (
                  <button
                    onClick={handleClearEntries}
                    className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-400 hover:bg-red-500/20 transition"
                  >
                    ล้างรายชื่อทั้งหมด
                  </button>
                )}
              </div>
            </div>

            {importError && (
              <div className="mb-4 flex items-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            {/* Inline Excel Import Preview */}
            {pendingImport && importPreview && (
              <div className="mb-5 rounded-2xl border-2 border-emerald-400/50 bg-emerald-950/40 p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-sm font-black text-emerald-300">
                    พรีวิวไฟล์: {pendingImport.fileName}
                  </span>
                  <button
                    onClick={() => setPendingImport(null)}
                    className="text-white/50 hover:text-white"
                    aria-label="Cancel import"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-xs text-white/80">
                  พบรายชื่อไม่ซ้ำ <strong className="text-gold">{importPreview.names.length} คน</strong>
                  {importPreview.duplicateCount > 0 && (
                    <span className="text-amber-300">
                      {' '}(ตัดชื่อซ้ำออกอัตโนมัติ {importPreview.duplicateCount} รายการ)
                    </span>
                  )}
                </p>

                <label className="mt-2.5 inline-flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pendingImport.skipHeader}
                    onChange={e =>
                      setPendingImport(prev => (prev ? { ...prev, skipHeader: e.target.checked } : null))
                    }
                    className="rounded accent-gold"
                  />
                  <span>ข้ามแถวแรก (หัวตาราง: &ldquo;{pendingImport.rawRows[0]}&rdquo;)</span>
                </label>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={() => applyExcelImport('replace')}
                    className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-stage-dark hover:brightness-110 transition"
                  >
                    แทนที่รายชื่อเดิม ({importPreview.names.length} คน)
                  </button>
                  <button
                    onClick={() => applyExcelImport('append')}
                    className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 transition"
                  >
                    เพิ่มต่อท้ายรายชื่อเดิม
                  </button>
                </div>
              </div>
            )}

            {/* Manual Multi-line Add */}
            <div className="flex flex-col sm:flex-row gap-2 mb-4">
              <textarea
                rows={2}
                value={manualInput}
                onChange={e => setManualInput(e.target.value)}
                placeholder="พิมพ์ชื่อหรือวางรายชื่อ (1 บรรทัดต่อ 1 ชื่อ)"
                className="flex-1 rounded-2xl border border-white/20 bg-stage-dark p-3 text-sm text-white focus:border-gold outline-none resize-none"
              />
              <button
                onClick={handleManualAdd}
                className="shrink-0 rounded-2xl bg-gradient-to-r from-gold-dark via-gold to-gold-light px-5 py-3 text-sm font-black text-stage-dark shadow hover:brightness-110 active:scale-95 transition"
              >
                + เพิ่มรายชื่อ
              </button>
            </div>

            {/* Search Filter */}
            {selectedPrize.entries.length > 0 && (
              <div className="relative mb-3">
                <Search className="h-4 w-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="ค้นหารายชื่อ..."
                  className="w-full rounded-xl border border-white/15 bg-stage-dark pl-10 pr-4 py-2 text-xs text-white focus:border-gold outline-none"
                />
              </div>
            )}

            {/* Entries List */}
            {filteredEntries.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-black/20 p-6 text-center text-xs text-white/45">
                ยังไม่มีรายชื่อในรางวัลนี้ — กด &ldquo;นำเข้า Excel / CSV&rdquo; หรือพิมพ์เพิ่มด้านบน
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredEntries.map((entry, idx) => {
                  const disq = (selectedPrize.disqualifiedEntries || []).find(
                    d => d.entryId === entry.id
                  );
                  const isElim = selectedPrize.eliminatedIds.includes(entry.id);
                  return (
                    <div
                      key={entry.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                        disq
                          ? 'border-amber-500/30 bg-amber-950/30 text-white/60'
                          : isElim
                          ? 'border-red-500/30 bg-red-950/30 text-white/50'
                          : 'border-white/10 bg-stage-dark text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span className="text-[10px] font-bold text-white/40 w-5">{idx + 1}.</span>
                        <span className={`font-semibold truncate ${disq || isElim ? 'line-through' : ''}`}>
                          {entry.name}
                        </span>
                        {disq && (
                          <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                            ตัดสิทธิ์จาก: {disq.byPrizeName}
                          </span>
                        )}
                        {isElim && !disq && (
                          <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-300">
                            คัดออกแล้ว
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => handleDeleteEntry(entry.id)}
                        className="text-white/40 hover:text-red-400 transition shrink-0"
                        title="ลบชื่อนี้"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
