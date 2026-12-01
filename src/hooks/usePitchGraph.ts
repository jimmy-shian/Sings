// ============================================================================
// SingStudio - usePitchGraph.ts
// 變速 / 升降 KEY：伴奏元素 → (PitchWorklet) → MasterGain → 輸出
// ============================================================================

import { useRef, useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { AudioState } from '../types';
import { createPitchShifterNode } from '../utils/pitchWorklet';

interface UsePitchGraphOptions {
  audioCtxRef: MutableRefObject<AudioContext | null>;
  backingAudioRef: MutableRefObject<HTMLAudioElement | null>;
  ensureAudioContext: () => Promise<AudioContext>;
  isLocked: boolean;
  sourceMode: 'local' | 'youtube';
  setAudioState: Dispatch<SetStateAction<AudioState>>;
}

export function usePitchGraph({
  audioCtxRef,
  backingAudioRef,
  ensureAudioContext,
  isLocked,
  sourceMode,
  setAudioState,
}: UsePitchGraphOptions) {
  // 變速 / 升降 KEY：伴奏元素經 Web Audio 圖路由，pitch=0 時直通（bypass）
  const elementSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const pitchNodeRef = useRef<AudioWorkletNode | null>(null);
  const backingMasterGainRef = useRef<GainNode | null>(null);
  const playbackRateRef = useRef(1);
  const pitchSemitonesRef = useRef(0);

  // 建立伴奏元素的 Web Audio 圖（每個元素只能建一次 MediaElementSource，之後固定走圖）
  const ensurePitchGraph = useCallback(async (): Promise<boolean> => {
    const ctx = await ensureAudioContext();
    const element = backingAudioRef.current;
    if (!ctx || !element) return false;
    if (!elementSourceRef.current) {
      try {
        elementSourceRef.current = ctx.createMediaElementSource(element);
        backingMasterGainRef.current = ctx.createGain();
        elementSourceRef.current.connect(backingMasterGainRef.current);
        backingMasterGainRef.current.connect(ctx.destination);
      } catch (e) {
        console.warn('建立伴奏音訊圖失敗:', e);
        return false;
      }
    }
    if (!pitchNodeRef.current) {
      try {
        pitchNodeRef.current = await createPitchShifterNode(ctx);
        const param = pitchNodeRef.current.parameters.get('semitones');
        param?.setValueAtTime(pitchSemitonesRef.current, ctx.currentTime);
      } catch (e) {
        console.warn('載入升降 KEY 處理器失敗:', e);
        pitchNodeRef.current = null;
        return false;
      }
    }
    return true;
  }, [ensureAudioContext, backingAudioRef]);

  // 依 semitones 接線：0 = 直通 bypass，≠0 = 經 pitch worklet
  const routePitch = useCallback((semi: number) => {
    const src = elementSourceRef.current;
    const master = backingMasterGainRef.current;
    if (!src || !master) return;
    try { src.disconnect(); } catch { /* noop */ }
    if (semi !== 0 && pitchNodeRef.current) {
      try { pitchNodeRef.current.disconnect(); } catch { /* noop */ }
      src.connect(pitchNodeRef.current);
      pitchNodeRef.current.connect(master);
    } else {
      src.connect(master);
    }
  }, []);

  const updatePlaybackRate = useCallback((rate: number) => {
    if (isLocked) return;
    const clamped = Math.min(2, Math.max(0.5, rate));
    setAudioState(prev => ({ ...prev, playbackRate: clamped }));
    playbackRateRef.current = clamped;
    if (backingAudioRef.current) {
      backingAudioRef.current.playbackRate = clamped;
    }
  }, [isLocked, setAudioState, backingAudioRef]);

  const updatePitchSemitones = useCallback(async (semi: number) => {
    if (isLocked) return;
    const clamped = Math.max(-6, Math.min(6, Math.round(semi)));
    setAudioState(prev => ({ ...prev, pitchSemitones: clamped }));
    pitchSemitonesRef.current = clamped;
    // YouTube 音訊無法路由進 Web Audio（跨來源限制），僅記錄狀態供 UI 顯示
    if (sourceMode === 'youtube') return;
    if (clamped === 0 && !pitchNodeRef.current) return;
    const ok = await ensurePitchGraph();
    if (!ok || !audioCtxRef.current) return;
    const param = pitchNodeRef.current?.parameters.get('semitones');
    if (param) {
      param.setTargetAtTime(clamped, audioCtxRef.current.currentTime, 0.02);
    }
    routePitch(clamped);
  }, [isLocked, sourceMode, ensurePitchGraph, routePitch, setAudioState, audioCtxRef]);

  // 開始錄音前回復原速原調（速度≠1 會使 take 對位錯置）
  const resetPlaybackPitch = useCallback(() => {
    setAudioState(prev => ({ ...prev, playbackRate: 1, pitchSemitones: 0 }));
    playbackRateRef.current = 1;
    pitchSemitonesRef.current = 0;
    if (backingAudioRef.current) {
      backingAudioRef.current.playbackRate = 1;
    }
    if (pitchNodeRef.current && audioCtxRef.current) {
      const param = pitchNodeRef.current.parameters.get('semitones');
      param?.setValueAtTime(0, audioCtxRef.current.currentTime);
    }
    routePitch(0);
  }, [routePitch, setAudioState, backingAudioRef, audioCtxRef]);

  return {
    playbackRateRef,
    updatePlaybackRate,
    updatePitchSemitones,
    resetPlaybackPitch,
  };
}
