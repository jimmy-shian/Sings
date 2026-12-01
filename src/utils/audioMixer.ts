// ============================================================================
// SingStudio - audioMixer.ts
// 離線混音渲染與共用殘響 (Reverb) 效果節點建構
// ============================================================================

import type { VocalTake } from '../types';

export interface RenderMixedAudioOptions {
  audioCtx: AudioContext;
  backingBlob: Blob | null;
  backingDuration: number;
  backingVolume: number;
  backingMuted: boolean;
  vocalTakes: VocalTake[];
  vocalVolume: number;
  vocalMuted: boolean;
  reverbEnabled: boolean;
  latencyOffsetMs: number;
  includeBackingTrack?: boolean;
}

/**
 * 建立共用立體聲殘響 (Reverb) Convolver + WetGain 節點
 */
export function createReverbConvolver(
  ctx: BaseAudioContext,
  durationSec = 1.5,
  decayPower = 2.2,
  wetLevel = 0.22,
): { convolver: ConvolverNode; wetGain: GainNode } {
  const convolver = ctx.createConvolver();
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  const left = impulse.getChannelData(0);
  const right = impulse.getChannelData(1);

  for (let i = 0; i < impulse.length; i++) {
    const decay = Math.pow(1 - i / impulse.length, decayPower);
    left[i] = (Math.random() * 2 - 1) * decay;
    right[i] = (Math.random() * 2 - 1) * decay;
  }

  convolver.buffer = impulse;
  const wetGain = ctx.createGain();
  wetGain.gain.value = wetLevel;
  convolver.connect(wetGain);
  return { convolver, wetGain };
}

/**
 * 離線渲染最終混音（伴奏 + 人聲 + 殘響 + 延遲補償）
 */
export async function renderMixedAudioBuffer(
  options: RenderMixedAudioOptions,
): Promise<AudioBuffer> {
  const {
    audioCtx,
    backingBlob,
    backingDuration,
    backingVolume,
    backingMuted,
    vocalTakes,
    vocalVolume,
    vocalMuted,
    reverbEnabled,
    latencyOffsetMs,
    includeBackingTrack = true,
  } = options;

  const sampleRate = 44100;
  const totalDuration = Math.max(
    includeBackingTrack ? backingDuration : 0,
    ...vocalTakes.map(t => t.startTime + t.duration),
    1,
  );

  const offlineCtx = new OfflineAudioContext(2, Math.ceil(sampleRate * totalDuration), sampleRate);

  if (includeBackingTrack && backingBlob) {
    try {
      const bArray = await backingBlob.arrayBuffer();
      const bBuffer = await audioCtx.decodeAudioData(bArray.slice(0));
      const bSource = offlineCtx.createBufferSource();
      const bGain = offlineCtx.createGain();
      bSource.buffer = bBuffer;
      bGain.gain.value = backingMuted ? 0 : backingVolume;
      bSource.connect(bGain);
      bGain.connect(offlineCtx.destination);
      bSource.start(0);
    } catch (e) {
      console.warn('伴奏渲染失敗:', e);
    }
  }

  const offsetSec = (latencyOffsetMs || 0) / 1000;

  for (const take of vocalTakes) {
    if (!take.blob) continue;
    try {
      const vArray = await take.blob.arrayBuffer();
      const vBuffer = await audioCtx.decodeAudioData(vArray.slice(0));
      const vSource = offlineCtx.createBufferSource();
      const vGain = offlineCtx.createGain();
      vSource.buffer = vBuffer;
      vGain.gain.value = vocalMuted ? 0 : vocalVolume;

      const alignedStart = Math.max(0, take.startTime + offsetSec);

      if (reverbEnabled) {
        const { convolver, wetGain } = createReverbConvolver(offlineCtx);
        vSource.connect(convolver);
        wetGain.connect(offlineCtx.destination);
      }

      vSource.connect(vGain);
      vGain.connect(offlineCtx.destination);
      vSource.start(alignedStart);
    } catch (e) {
      console.warn(`Take ${take.id} 渲染失敗:`, e);
    }
  }

  const rendered = await offlineCtx.startRendering();
  return rendered;
}
