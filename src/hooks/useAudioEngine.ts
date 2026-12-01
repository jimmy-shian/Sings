import { useState, useRef, useCallback, useEffect } from 'react';
import type { VocalTake, AudioState } from '../types';
import {
  audioBufferToMp3Blob,
  audioBufferToWavBlob,
  extractWaveformPeaks as extractPeaksWithContext,
} from '../utils/audioEncoder';
import { renderMixedAudioBuffer as renderMixedBuffer } from '../utils/audioMixer';
import { usePitchGraph } from './usePitchGraph';
import { useMixPreview } from './useMixPreview';

export function useAudioEngine() {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const backingAudioRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const monitorGainRef = useRef<GainNode | null>(null);
  const compressorRef = useRef<DynamicsCompressorNode | null>(null);
  const filterNodeRef = useRef<BiquadFilterNode | null>(null);
  const backingObjectUrlRef = useRef<string | null>(null);
  const recordingBackingEnabledRef = useRef(true);
  const finishResolveRef = useRef<(() => void) | null>(null);
  const discardActiveTakeRef = useRef(false);

  const [audioState, setAudioState] = useState<AudioState>({
    isRecording: false,
    isPaused: false,
    isBackingSoloPlaying: false,
    isPlayingMix: false,
    sourceMode: 'local',
    currentBackingUrl: null,
    backingDuration: 0,
    currentTime: 0,
    liveBackingVolume: 1.0,
    backingVolume: 1.0,
    vocalVolume: 1.0,
    backingMuted: false,
    vocalMuted: false,
    reverbEnabled: true,
    latencyOffsetMs: -40,
    isVocalCancellationEnabled: false,
    isMonitoringEnabled: false,
    monitorVolume: 1.0,
    micSensitivity: 0.85,
    isNoiseFilterEnabled: true,
    playbackRate: 1,
    pitchSemitones: 0,
  });

  const [vocalTakes, setVocalTakes] = useState<VocalTake[]>([]);
  const [waveformPeaks, setWaveformPeaks] = useState<Float32Array | null>(null);
  const [inputLevel, setInputLevel] = useState(-60);
  const [liveVocalWave, setLiveVocalWave] = useState<Float32Array | null>(null);
  const [currentBackingBlob, setCurrentBackingBlob] = useState<Blob | null>(null);
  const vocalTakesRef = useRef<VocalTake[]>([]);

  const activeTakeChunksRef = useRef<Blob[]>([]);
  const recordingActiveDurationRef = useRef(0);
  const recordingSegmentStartedAtRef = useRef(0);
  const currentTakeStartTimeRef = useRef(0);
  const reRecordLimitTimerRef = useRef<any>(null);
  const reRecordRemainingMsRef = useRef<number | null>(null);
  const reRecordTimerStartRef = useRef(0);
  const animationFrameRef = useRef<number>(0);
  const levelUpdateRef = useRef<(() => void) | null>(null);
  const timeDataRef = useRef<Float32Array>(new Float32Array(1024));
  const decodedTakeBuffersRef = useRef<Map<number, AudioBuffer>>(new Map());

  useEffect(() => {
    vocalTakesRef.current = vocalTakes;
  }, [vocalTakes]);

  useEffect(() => {
    const element = backingAudioRef.current;
    if (!element) return;
    const onPlay = () => setAudioState(prev => ({ ...prev, isBackingSoloPlaying: true }));
    const onPause = () => setAudioState(prev => ({ ...prev, isBackingSoloPlaying: false }));
    const onEnded = () => setAudioState(prev => ({ ...prev, isBackingSoloPlaying: false, currentTime: element.duration || prev.currentTime }));
    element.addEventListener('play', onPlay);
    element.addEventListener('pause', onPause);
    element.addEventListener('ended', onEnded);
    return () => {
      element.removeEventListener('play', onPlay);
      element.removeEventListener('pause', onPause);
      element.removeEventListener('ended', onEnded);
    };
  }, []);

  // 初始化 AudioContext
  const ensureAudioContext = useCallback(async () => {
    if (!audioCtxRef.current) {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      try {
        audioCtxRef.current = new AudioCtxClass({
          latencyHint: 'interactive',
          sampleRate: 48000,
        });
      } catch (e) {
        audioCtxRef.current = new AudioCtxClass({ latencyHint: 'interactive' });
      }
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  // 提取波形峰值
  const extractWaveformPeaks = useCallback(async (blob: Blob, numPoints = 800): Promise<Float32Array | null> => {
    const ctx = await ensureAudioContext();
    return extractPeaksWithContext(blob, ctx, numPoints);
  }, [ensureAudioContext]);

  // 變速 / 升降 KEY：伴奏元素 → (PitchWorklet) → MasterGain → 輸出
  const {
    playbackRateRef,
    updatePlaybackRate,
    updatePitchSemitones,
    resetPlaybackPitch,
  } = usePitchGraph({
    audioCtxRef,
    backingAudioRef,
    ensureAudioContext,
    isLocked: audioState.isRecording || audioState.isPaused,
    sourceMode: audioState.sourceMode,
    setAudioState,
  });

  // 混音即時預覽播放與 seek
  const {
    mixCurrentTime,
    playMixedPreview,
    stopMixedPreview,
    seekMixedPreview,
    toggleMixedPreview,
  } = useMixPreview({
    ensureAudioContext,
    audioState,
    setAudioState,
    currentBackingBlob,
    vocalTakes,
    decodedTakeBuffersRef,
  });

  // 載入本地伴奏檔案
  const loadBackingTrack = useCallback(async (file: File | Blob): Promise<number> => {
    await ensureAudioContext();
    setCurrentBackingBlob(file);
    const url = URL.createObjectURL(file);

    const element = backingAudioRef.current || new Audio();
    backingAudioRef.current = element;
    element.pause();
    if (backingObjectUrlRef.current) URL.revokeObjectURL(backingObjectUrlRef.current);
    backingObjectUrlRef.current = url;
    element.src = url;
    element.load();
    // 變速：保持音高（preservesPitch），升降 KEY 由 Web Audio 圖處理
    element.preservesPitch = true;
    (element as any).webkitPreservesPitch = true;
    element.playbackRate = playbackRateRef.current;

    const peaks = await extractWaveformPeaks(file, 800);
    setWaveformPeaks(peaks);

    const dur = await new Promise<number>((resolve, reject) => {
      const onLoaded = () => {
        element.removeEventListener('loadedmetadata', onLoaded);
        element.removeEventListener('error', onError);
        if (Number.isFinite(element.duration) && element.duration > 0) resolve(element.duration);
        else reject(new Error('音訊檔案沒有有效的播放長度'));
      };
      const onError = () => {
        element.removeEventListener('loadedmetadata', onLoaded);
        element.removeEventListener('error', onError);
        reject(new Error('瀏覽器無法解碼此音訊檔案'));
      };
      if (element.readyState >= HTMLMediaElement.HAVE_METADATA) {
        onLoaded();
      } else {
        element.addEventListener('loadedmetadata', onLoaded, { once: true });
        element.addEventListener('error', onError, { once: true });
      }
    });

    setAudioState(prev => ({
      ...prev,
      sourceMode: 'local',
      currentBackingUrl: url,
      backingDuration: dur,
      currentTime: 0,
    }));

    return dur;
  }, [ensureAudioContext, extractWaveformPeaks]);

  const clearBackingTrack = useCallback(() => {
    const element = backingAudioRef.current;
    if (element) {
      element.pause();
      element.removeAttribute('src');
      element.load();
    }
    if (backingObjectUrlRef.current) URL.revokeObjectURL(backingObjectUrlRef.current);
    backingObjectUrlRef.current = null;
    setCurrentBackingBlob(null);
    setWaveformPeaks(null);
    setAudioState(prev => ({ ...prev, currentBackingUrl: null, backingDuration: 0, currentTime: 0, isBackingSoloPlaying: false }));
  }, []);

  const replaceVocalTakes = useCallback((takes: VocalTake[]) => {
    setVocalTakes(prev => {
      for (const take of prev) if (!takes.some(next => next.id === take.id)) URL.revokeObjectURL(take.url);
      return takes;
    });
  }, []);

  // 麥克風與監聽節點初始化
  const initMicrophone = useCallback(async () => {
    const ctx = await ensureAudioContext();
    try {
      if (!micStreamRef.current) {
        micStreamRef.current = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            sampleRate: 48000,
            channelCount: 1,
          }
        });
      }

      micSourceRef.current = ctx.createMediaStreamSource(micStreamRef.current);
      analyserRef.current = ctx.createAnalyser();
      analyserRef.current.fftSize = 2048;
      analyserRef.current.smoothingTimeConstant = 0.3;

      micGainRef.current = ctx.createGain();
      micGainRef.current.gain.value = audioState.micSensitivity;

      monitorGainRef.current = ctx.createGain();
      monitorGainRef.current.gain.value = audioState.isMonitoringEnabled ? audioState.monitorVolume : 0;

      filterNodeRef.current = ctx.createBiquadFilter();
      filterNodeRef.current.type = 'highpass';
      filterNodeRef.current.frequency.value = 120;

      compressorRef.current = ctx.createDynamicsCompressor();
      compressorRef.current.threshold.value = -24;
      compressorRef.current.knee.value = 30;
      compressorRef.current.ratio.value = 12;
      compressorRef.current.attack.value = 0.003;
      compressorRef.current.release.value = 0.25;

      micSourceRef.current.connect(filterNodeRef.current);
      filterNodeRef.current.connect(micGainRef.current);
      micGainRef.current.connect(analyserRef.current);
      analyserRef.current.connect(compressorRef.current);
      compressorRef.current.connect(monitorGainRef.current);
      monitorGainRef.current.connect(ctx.destination);

      return true;
    } catch (e) {
      console.error('麥克風存取失敗:', e);
      return false;
    }
  }, [audioState.micSensitivity, audioState.isMonitoringEnabled, audioState.monitorVolume, ensureAudioContext]);

  // 開始錄音 (支援 Punch-in)
  const startRecording = useCallback(async (punchInTime = 0, playBacking = true) => {
    const micOk = await initMicrophone();
    if (!micOk || !micStreamRef.current) return false;

    const stream = micStreamRef.current;

    const preferredMimeTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    const supportedMimeType = preferredMimeTypes.find(type => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, supportedMimeType
      ? { mimeType: supportedMimeType, audioBitsPerSecond: 128000 }
      : { audioBitsPerSecond: 128000 });
    const mimeType = recorder.mimeType || supportedMimeType || 'audio/webm';
    mediaRecorderRef.current = recorder;

    activeTakeChunksRef.current = [];
    recordingActiveDurationRef.current = 0;
    recordingSegmentStartedAtRef.current = performance.now();
    currentTakeStartTimeRef.current = punchInTime;
    recordingBackingEnabledRef.current = playBacking;

    mediaRecorderRef.current.ondataavailable = (e) => {
      if (e.data.size > 0) {
        activeTakeChunksRef.current.push(e.data);
      }
    };

    mediaRecorderRef.current.onstop = async () => {
      const blob = new Blob(activeTakeChunksRef.current, { type: mimeType });
      const takeId = Date.now();

      if (window.electronAPI) {
        try {
          const buf = await blob.arrayBuffer();
          const extension = mimeType.includes('mp4') ? 'm4a' : 'webm';
          await window.electronAPI.writeTempFile(`temp_${takeId}.${extension}`, buf);
        } catch (err) {
          console.warn('寫入磁碟暫存失敗:', err);
        }
      }

      if (discardActiveTakeRef.current) {
        discardActiveTakeRef.current = false;
        activeTakeChunksRef.current = [];
        finishResolveRef.current?.();
        finishResolveRef.current = null;
        return;
      }

      let exactDuration = Math.max(0.2, recordingActiveDurationRef.current);
      try {
        const audioCtx = await ensureAudioContext();
        const arrayBuf = await blob.arrayBuffer();
        const decodedBuffer = await audioCtx.decodeAudioData(arrayBuf.slice(0));
        decodedTakeBuffersRef.current.set(takeId, decodedBuffer);
        if (decodedBuffer.duration > 0.05) {
          exactDuration = decodedBuffer.duration;
        }
      } catch (err) {
        console.warn('音訊解碼失敗，採用時間計數:', err);
      }

      const newTake: VocalTake = {
        id: takeId,
        startTime: currentTakeStartTimeRef.current,
        duration: exactDuration,
        url: URL.createObjectURL(blob),
        blob,
      };

      setVocalTakes(prev => [...prev, newTake]);
      activeTakeChunksRef.current = [];
      finishResolveRef.current?.();
      finishResolveRef.current = null;
    };

    mediaRecorderRef.current.start(500);

    if (playBacking && backingAudioRef.current && backingAudioRef.current.src) {
      backingAudioRef.current.currentTime = punchInTime;
      backingAudioRef.current.volume = audioState.liveBackingVolume;
      backingAudioRef.current.play().catch(e => console.warn(e));
    }

    setAudioState(prev => ({ ...prev, isRecording: true, isPaused: false, currentTime: punchInTime }));

    const updateLevel = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getFloatTimeDomainData(timeDataRef.current as any);
      let sum = 0;
      for (let i = 0; i < timeDataRef.current.length; i++) {
        sum += timeDataRef.current[i] * timeDataRef.current[i];
      }
      const rms = Math.sqrt(sum / timeDataRef.current.length);
      const db = rms > 0 ? 20 * Math.log10(rms) : -60;
      setInputLevel(db);

      const wave = new Float32Array(timeDataRef.current);
      setLiveVocalWave(wave);

      if (mediaRecorderRef.current?.state === 'recording') {
        animationFrameRef.current = requestAnimationFrame(updateLevel);
      }
    };
    levelUpdateRef.current = updateLevel;
    updateLevel();
    return true;
  }, [initMicrophone, audioState.liveBackingVolume]);

  const pauseRecording = useCallback(() => {
    // 重錄自動結束 timer：暫停時凍結剩餘時間
    if (reRecordRemainingMsRef.current !== null) {
      const remaining = reRecordRemainingMsRef.current - (performance.now() - reRecordTimerStartRef.current);
      clearTimeout(reRecordLimitTimerRef.current);
      reRecordLimitTimerRef.current = null;
      if (remaining <= 0) {
        reRecordRemainingMsRef.current = null;
        finishRecording();
        return;
      }
      reRecordRemainingMsRef.current = remaining;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      if (recordingSegmentStartedAtRef.current) {
        recordingActiveDurationRef.current += (performance.now() - recordingSegmentStartedAtRef.current) / 1000;
        recordingSegmentStartedAtRef.current = 0;
      }
      mediaRecorderRef.current.pause();
    }
    if (backingAudioRef.current) {
      backingAudioRef.current.pause();
    }
    setAudioState(prev => ({ ...prev, isRecording: false, isPaused: true }));
    cancelAnimationFrame(animationFrameRef.current);
  }, []);

  const resumeRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
      recordingSegmentStartedAtRef.current = performance.now();
      if (recordingBackingEnabledRef.current && backingAudioRef.current) {
        backingAudioRef.current.play().catch(e => console.warn(e));
      }
      // 恢復重錄自動結束 timer（以凍結的剩餘時間）
      if (reRecordRemainingMsRef.current !== null) {
        const remaining = Math.max(reRecordRemainingMsRef.current, 100);
        reRecordTimerStartRef.current = performance.now();
        reRecordLimitTimerRef.current = setTimeout(() => {
          reRecordRemainingMsRef.current = null;
          finishRecording();
        }, remaining);
      }
      setAudioState(prev => ({ ...prev, isRecording: true, isPaused: false }));
      levelUpdateRef.current?.();
    }
    // finishRecording 為穩定 useCallback（deps []），且宣告於本函式之後，故不入依賴
  }, []);

  const finishRecording = useCallback(() => new Promise<void>((resolve) => {
    finishResolveRef.current = resolve;
    if (reRecordLimitTimerRef.current) {
      clearTimeout(reRecordLimitTimerRef.current);
      reRecordLimitTimerRef.current = null;
    }
    reRecordRemainingMsRef.current = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      if (recordingSegmentStartedAtRef.current) {
        recordingActiveDurationRef.current += (performance.now() - recordingSegmentStartedAtRef.current) / 1000;
        recordingSegmentStartedAtRef.current = 0;
      }
      mediaRecorderRef.current.stop();
    } else {
      finishResolveRef.current?.();
      finishResolveRef.current = null;
    }
    if (backingAudioRef.current) {
      backingAudioRef.current.pause();
    }
    setAudioState(prev => ({ ...prev, isRecording: false, isPaused: false }));
    cancelAnimationFrame(animationFrameRef.current);
    setInputLevel(-60);
    setLiveVocalWave(null);
  }), []);

  const resetRecording = useCallback(() => {
    if (reRecordLimitTimerRef.current) {
      clearTimeout(reRecordLimitTimerRef.current);
      reRecordLimitTimerRef.current = null;
    }
    reRecordRemainingMsRef.current = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      discardActiveTakeRef.current = true;
      recordingSegmentStartedAtRef.current = 0;
      recordingActiveDurationRef.current = 0;
      mediaRecorderRef.current.stop();
    }
    finishResolveRef.current?.();
    finishResolveRef.current = null;
    if (backingAudioRef.current) {
      backingAudioRef.current.pause();
      backingAudioRef.current.currentTime = 0;
    }
    setVocalTakes([]);
    setAudioState(prev => ({ ...prev, isRecording: false, isPaused: false, currentTime: 0 }));
    cancelAnimationFrame(animationFrameRef.current);
    setInputLevel(-60);
    setLiveVocalWave(null);
  }, []);

  const reRecordTake = useCallback(async (
    takeId: number,
    options?: { playExternalBacking?: (startAt: number) => void },
  ) => {
    const take = vocalTakes.find(t => t.id === takeId);
    if (!take) return;

    setVocalTakes(prev => prev.filter(t => t.id !== takeId));
    // 有外部伴奏（YouTube）時交由呼叫端驅動播放；引擎只處理錄音與內部伴奏
    const started = await startRecording(take.startTime, !options?.playExternalBacking);
    if (!started) return;
    options?.playExternalBacking?.(take.startTime);

    // 自動結束：take 原長度，暫停時凍結（見 pause/resumeRecording）
    reRecordRemainingMsRef.current = take.duration * 1000;
    reRecordTimerStartRef.current = performance.now();
    reRecordLimitTimerRef.current = setTimeout(() => {
      reRecordRemainingMsRef.current = null;
      finishRecording();
    }, take.duration * 1000);
  }, [vocalTakes, startRecording, finishRecording]);

  const deleteTake = useCallback((takeId: number) => {
    setVocalTakes(prev => {
      const take = prev.find(t => t.id === takeId);
      if (take?.url) URL.revokeObjectURL(take.url);
      return prev.filter(t => t.id !== takeId);
    });
  }, []);

  const playTake = useCallback((take: VocalTake) => {
    const a = new Audio(take.url);
    a.play();
  }, []);

  const playBackingOnly = useCallback(async (startAtSec = 0) => {
    if (backingAudioRef.current && backingAudioRef.current.src) {
      // 伴奏元素一旦接上 Web Audio 圖，播放前必須 resume，否則靜音
      await ensureAudioContext();
      backingAudioRef.current.currentTime = startAtSec;
      backingAudioRef.current.volume = audioState.liveBackingVolume;
      backingAudioRef.current.play().catch(e => {
        setAudioState(prev => ({ ...prev, isBackingSoloPlaying: false }));
        console.warn('伴奏播放失敗:', e);
      });
    }
  }, [audioState.liveBackingVolume, ensureAudioContext]);

  const pauseBackingOnly = useCallback(() => {
    if (backingAudioRef.current) {
      backingAudioRef.current.pause();
    }
    setAudioState(prev => ({ ...prev, isBackingSoloPlaying: false }));
  }, []);

  const seekBackingOnly = useCallback((time: number) => {
    if (backingAudioRef.current && backingAudioRef.current.src) {
      backingAudioRef.current.currentTime = time;
    }
    setAudioState(prev => ({ ...prev, currentTime: time }));
  }, []);

  // 離線渲染最終混音（伴奏 + 人聲 + 殘響 + 延遲補償）
  const renderMixedAudioBuffer = useCallback(async (includeBackingTrack = true): Promise<AudioBuffer> => {
    const audioCtx = await ensureAudioContext();
    return renderMixedBuffer({
      audioCtx,
      backingBlob: currentBackingBlob,
      backingDuration: audioState.backingDuration,
      backingVolume: audioState.backingVolume,
      backingMuted: audioState.backingMuted,
      vocalTakes,
      vocalVolume: audioState.vocalVolume,
      vocalMuted: audioState.vocalMuted,
      reverbEnabled: audioState.reverbEnabled,
      latencyOffsetMs: audioState.latencyOffsetMs,
      includeBackingTrack,
    });
  }, [ensureAudioContext, audioState, vocalTakes, currentBackingBlob]);

  const exportMixedWavBlob = useCallback(async (includeBackingTrack = true): Promise<Blob> => {
    const rendered = await renderMixedAudioBuffer(includeBackingTrack);
    return audioBufferToWavBlob(rendered);
  }, [renderMixedAudioBuffer]);

  const exportMixedMp3Blob = useCallback(async (includeBackingTrack = true, kbps = 192): Promise<Blob> => {
    const rendered = await renderMixedAudioBuffer(includeBackingTrack);
    return audioBufferToMp3Blob(rendered, kbps);
  }, [renderMixedAudioBuffer]);

  const updateBackingVolume = useCallback((volume: number) => {
    setAudioState(prev => ({ ...prev, liveBackingVolume: volume, backingVolume: volume }));
    if (backingAudioRef.current) {
      backingAudioRef.current.volume = volume;
    }
  }, []);

  const updateVocalVolume = useCallback((volume: number) => {
    setAudioState(prev => ({ ...prev, vocalVolume: volume }));
  }, []);

  const updateLatencyOffset = useCallback((offsetMs: number) => {
    setAudioState(prev => ({ ...prev, latencyOffsetMs: offsetMs }));
  }, []);

  const toggleBackingMute = useCallback(() => {
    setAudioState(prev => ({ ...prev, backingMuted: !prev.backingMuted }));
  }, []);

  const toggleVocalMute = useCallback(() => {
    setAudioState(prev => ({ ...prev, vocalMuted: !prev.vocalMuted }));
  }, []);

  const toggleReverb = useCallback(() => {
    setAudioState(prev => ({ ...prev, reverbEnabled: !prev.reverbEnabled }));
  }, []);

  const updateMonitorVolume = useCallback((volume: number) => {
    setAudioState(prev => ({ ...prev, monitorVolume: volume }));
    if (monitorGainRef.current) {
      monitorGainRef.current.gain.value = volume;
    }
  }, []);

  const updateMicSensitivity = useCallback((sens: number) => {
    setAudioState(prev => ({ ...prev, micSensitivity: sens }));
    if (micGainRef.current) {
      micGainRef.current.gain.value = sens;
    }
  }, []);

  const toggleMonitor = useCallback(() => {
    setAudioState(prev => {
      const next = !prev.isMonitoringEnabled;
      if (monitorGainRef.current) {
        monitorGainRef.current.gain.value = next ? prev.monitorVolume : 0;
      }
      return { ...prev, isMonitoringEnabled: next };
    });
  }, []);

  const toggleVocalCancellation = useCallback(() => {
    setAudioState(prev => ({ ...prev, isVocalCancellationEnabled: !prev.isVocalCancellationEnabled }));
  }, []);

  const toggleNoiseFilter = useCallback(() => {
    setAudioState(prev => ({ ...prev, isNoiseFilterEnabled: !prev.isNoiseFilterEnabled }));
  }, []);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(animationFrameRef.current);
      if (backingObjectUrlRef.current) URL.revokeObjectURL(backingObjectUrlRef.current);
      for (const take of vocalTakesRef.current) URL.revokeObjectURL(take.url);
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  return {
    audioState,
    vocalTakes,
    waveformPeaks,
    inputLevel,
    liveVocalWave,
    currentBackingBlob,
    mixCurrentTime,
    audioCtxRef,
    backingAudioRef,
    ensureAudioContext,
    initMicrophone,
    loadBackingTrack,
    clearBackingTrack,
    replaceVocalTakes,
    playBackingOnly,
    pauseBackingOnly,
    seekBackingOnly,
    startRecording,
    pauseRecording,
    resumeRecording,
    finishRecording,
    resetRecording,
    reRecordTake,
    deleteTake,
    playTake,
    playMixedPreview,
    pauseMixedPreview: stopMixedPreview,
    stopMixedPreview,
    seekMixedPreview,
    toggleMixedPreview,
    exportMixedWavBlob,
    exportMixedMp3Blob,
    renderMixedAudioBuffer,
    updateBackingVolume,
    updateVocalVolume,
    updateLatencyOffset,
    toggleBackingMute,
    toggleVocalMute,
    toggleReverb,
    updateMonitorVolume,
    updateMicSensitivity,
    toggleMonitor,
    toggleVocalCancellation,
    toggleNoiseFilter,
    updatePlaybackRate,
    updatePitchSemitones,
    resetPlaybackPitch,
  };
}
