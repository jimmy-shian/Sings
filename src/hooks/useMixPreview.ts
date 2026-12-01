// ============================================================================
// SingStudio - useMixPreview.ts
// 混音即時預覽播放、硬體時鐘排程與 seek 控制
// ============================================================================

import { useState, useRef, useCallback, useEffect } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { AudioState, VocalTake } from '../types';
import { createReverbConvolver } from '../utils/audioMixer';

interface UseMixPreviewOptions {
  ensureAudioContext: () => Promise<AudioContext>;
  audioState: AudioState;
  setAudioState: Dispatch<SetStateAction<AudioState>>;
  currentBackingBlob: Blob | null;
  vocalTakes: VocalTake[];
  decodedTakeBuffersRef: MutableRefObject<Map<number, AudioBuffer>>;
}

export function useMixPreview({
  ensureAudioContext,
  audioState,
  setAudioState,
  currentBackingBlob,
  vocalTakes,
  decodedTakeBuffersRef,
}: UseMixPreviewOptions) {
  const [mixCurrentTime, setMixCurrentTime] = useState(0);
  const previewAudiosRef = useRef<{ id: number; audio: HTMLAudioElement; startTime: number; duration: number }[]>([]);
  const previewBackingRef = useRef<HTMLAudioElement | null>(null);
  const previewBackingUrlRef = useRef<string | null>(null);
  const previewRafRef = useRef<number | null>(null);
  const previewStartStampRef = useRef<number>(0);
  const previewStartOffsetRef = useRef<number>(0);
  const previewSourcesRef = useRef<{ source: AudioBufferSourceNode; gainNode: GainNode }[]>([]);

  const stopMixedPreview = useCallback(() => {
    if (previewRafRef.current) {
      cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
    // 停止所有 Web Audio Buffer Sources
    previewSourcesRef.current.forEach(({ source, gainNode }) => {
      try {
        source.stop();
        source.disconnect();
        gainNode.disconnect();
      } catch (e) {}
    });
    previewSourcesRef.current = [];

    if (previewBackingRef.current) {
      previewBackingRef.current.pause();
      previewBackingRef.current.src = '';
      previewBackingRef.current = null;
    }
    if (previewBackingUrlRef.current) URL.revokeObjectURL(previewBackingUrlRef.current);
    previewBackingUrlRef.current = null;
    previewAudiosRef.current.forEach(item => {
      item.audio.pause();
    });
    setAudioState(prev => ({ ...prev, isPlayingMix: false }));
  }, [setAudioState]);

  const playMixedPreview = useCallback(async (startAt = 0, includeBackingTrack = true) => {
    stopMixedPreview();
    const ctx = await ensureAudioContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const scheduledSources: { source: AudioBufferSourceNode; gainNode: GainNode }[] = [];
    const baseAudioTime = ctx.currentTime + 0.05; // 50ms 預先排程裕度，完全杜絕啟動抖動
    const latencySec = (audioState.latencyOffsetMs || 0) / 1000;

    // 播放伴奏
    if (includeBackingTrack && currentBackingBlob) {
      try {
        let backingBuf: AudioBuffer | null = null;
        const bArray = await currentBackingBlob.arrayBuffer();
        backingBuf = await ctx.decodeAudioData(bArray.slice(0));

        if (backingBuf) {
          const bSource = ctx.createBufferSource();
          const bGain = ctx.createGain();
          bSource.buffer = backingBuf;
          bGain.gain.value = audioState.backingMuted ? 0 : audioState.backingVolume;
          bSource.connect(bGain);
          bGain.connect(ctx.destination);

          if (startAt < backingBuf.duration) {
            bSource.start(baseAudioTime, startAt);
            scheduledSources.push({ source: bSource, gainNode: bGain });
          }
        }
      } catch (err) {
        // 退回 HTMLAudioElement 播放
        const bUrl = URL.createObjectURL(currentBackingBlob);
        previewBackingUrlRef.current = bUrl;
        const bAudio = new Audio(bUrl);
        bAudio.volume = audioState.backingMuted ? 0 : audioState.backingVolume;
        bAudio.currentTime = startAt;
        bAudio.play().catch(e => console.warn(e));
        previewBackingRef.current = bAudio;
      }
    }

    // 播放人聲 Take (使用 Web Audio Buffer 硬體時鐘排程)
    for (const take of vocalTakes) {
      if (!take.blob) continue;
      try {
        let vBuffer = decodedTakeBuffersRef.current.get(take.id);
        if (!vBuffer) {
          const vArray = await take.blob.arrayBuffer();
          vBuffer = await ctx.decodeAudioData(vArray.slice(0));
          decodedTakeBuffersRef.current.set(take.id, vBuffer);
        }

        const alignedStart = take.startTime + latencySec;
        const takeEnd = alignedStart + vBuffer.duration;

        // 若當前播放時間已超過此 Take，略過
        if (startAt >= takeEnd) continue;

        const vSource = ctx.createBufferSource();
        const vGain = ctx.createGain();
        vSource.buffer = vBuffer;
        vGain.gain.value = audioState.vocalMuted ? 0 : audioState.vocalVolume;

        // 殘響 (Reverb) 效果節點
        if (audioState.reverbEnabled) {
          const { convolver, wetGain } = createReverbConvolver(ctx);
          vSource.connect(convolver);
          wetGain.connect(ctx.destination);
        }

        vSource.connect(vGain);
        vGain.connect(ctx.destination);

        if (startAt <= alignedStart) {
          // 在未來時間點準確起播
          const delayUntilStart = alignedStart - startAt;
          vSource.start(baseAudioTime + delayUntilStart, 0);
        } else {
          // 從中途 offset 播放
          const offsetIntoBuffer = startAt - alignedStart;
          vSource.start(baseAudioTime, offsetIntoBuffer);
        }

        scheduledSources.push({ source: vSource, gainNode: vGain });
      } catch (e) {
        console.warn(`Take ${take.id} Web Audio 排程失敗:`, e);
      }
    }

    previewSourcesRef.current = scheduledSources;
    previewStartStampRef.current = performance.now();
    previewStartOffsetRef.current = startAt;
    setAudioState(prev => ({ ...prev, isPlayingMix: true }));

    const maxDuration = Math.max(
      includeBackingTrack ? audioState.backingDuration : 0,
      ...vocalTakes.map(t => t.startTime + t.duration),
      1,
    );

    const updatePreview = () => {
      const elapsed = (performance.now() - previewStartStampRef.current) / 1000;
      const cur = previewStartOffsetRef.current + elapsed;

      if (cur >= maxDuration) {
        stopMixedPreview();
        setMixCurrentTime(maxDuration);
        return;
      }

      setMixCurrentTime(cur);
      previewRafRef.current = requestAnimationFrame(updatePreview);
    };

    previewRafRef.current = requestAnimationFrame(updatePreview);
  }, [
    stopMixedPreview,
    ensureAudioContext,
    currentBackingBlob,
    audioState.backingMuted,
    audioState.backingVolume,
    audioState.vocalMuted,
    audioState.vocalVolume,
    audioState.backingDuration,
    audioState.latencyOffsetMs,
    audioState.reverbEnabled,
    vocalTakes,
    decodedTakeBuffersRef,
    setAudioState,
  ]);

  const seekMixedPreview = useCallback((time: number, includeBackingTrack = true) => {
    const isPlaying = audioState.isPlayingMix;
    if (isPlaying) {
      playMixedPreview(time, includeBackingTrack);
    } else {
      setMixCurrentTime(time);
    }
  }, [audioState.isPlayingMix, playMixedPreview]);

  const toggleMixedPreview = useCallback((includeBackingTrack = true) => {
    if (audioState.isPlayingMix) {
      stopMixedPreview();
      return false;
    } else {
      playMixedPreview(mixCurrentTime, includeBackingTrack);
      return true;
    }
  }, [audioState.isPlayingMix, stopMixedPreview, playMixedPreview, mixCurrentTime]);

  useEffect(() => {
    return () => {
      if (previewRafRef.current) cancelAnimationFrame(previewRafRef.current);
      previewSourcesRef.current.forEach(({ source, gainNode }) => {
        try {
          source.stop();
          source.disconnect();
          gainNode.disconnect();
        } catch (e) {}
      });
      if (previewBackingRef.current) previewBackingRef.current.pause();
      if (previewBackingUrlRef.current) URL.revokeObjectURL(previewBackingUrlRef.current);
    };
  }, []);

  return {
    mixCurrentTime,
    playMixedPreview,
    stopMixedPreview,
    seekMixedPreview,
    toggleMixedPreview,
  };
}
