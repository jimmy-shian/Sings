// ============================================================================
// SingStudio - useExportHandlers.ts
// 作品存檔（IndexedDB）與 WAV / MP3 / MP4 歌詞影片匯出流程
// ============================================================================

import { useState, useCallback } from 'react';
import type { AudioSourceMode, LyricsLine, SavedTake, VocalTake } from '../types';
import { cleanTrackTitle, safeFilename } from '../utils/format';
import { renderLyricVideoBlob } from '../utils/videoExport';
import { saveBlobToDisk } from '../utils/saveBlob';

interface SaveRecordingPayload {
  title: string;
  sourceType: AudioSourceMode;
  youtubeId?: string;
  duration: number;
  vocalBlob?: Blob;
  backingBlob?: Blob;
  lyrics?: string;
  note?: string;
  takesCount?: number;
  latencyOffset?: number;
  takes?: SavedTake[];
}

interface UseExportHandlersOptions {
  sourceMode: AudioSourceMode;
  localFileName: string;
  youtubeCurrentVideoId: string | null;
  backingDuration: number;
  timelineDuration: number;
  vocalTakes: VocalTake[];
  currentBackingBlob: Blob | null;
  latencyOffsetMs: number;
  rawLrcText: string;
  lyricsLines: LyricsLine[];
  saveRecording: (data: SaveRecordingPayload) => Promise<number | null>;
  exportMixedWavBlob: (includeBackingTrack?: boolean) => Promise<Blob>;
  exportMixedMp3Blob: (includeBackingTrack?: boolean, kbps?: number) => Promise<Blob>;
  renderMixedAudioBuffer: (includeBackingTrack?: boolean) => Promise<AudioBuffer>;
  stopMixedPreview: () => void;
  pauseYouTube: () => void;
}

export function useExportHandlers({
  sourceMode,
  localFileName,
  youtubeCurrentVideoId,
  backingDuration,
  timelineDuration,
  vocalTakes,
  currentBackingBlob,
  latencyOffsetMs,
  rawLrcText,
  lyricsLines,
  saveRecording,
  exportMixedWavBlob,
  exportMixedMp3Blob,
  renderMixedAudioBuffer,
  stopMixedPreview,
  pauseYouTube,
}: UseExportHandlersOptions) {
  const [videoExporting, setVideoExporting] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);

  const handleSaveToLibrary = useCallback(async (title: string) => {
    await saveRecording({
      title,
      sourceType: sourceMode,
      youtubeId: youtubeCurrentVideoId || undefined,
      duration: Math.max(backingDuration, timelineDuration),
      // 完整可再編輯專案：保留所有 Take 的對位 (startTime) 與長度，載入後可繼續編修
      takes: vocalTakes.map(take => ({
        id: take.id,
        startTime: take.startTime,
        duration: take.duration,
        blob: take.blob,
      })),
      vocalBlob: vocalTakes[vocalTakes.length - 1]?.blob,
      backingBlob: sourceMode === 'local' ? currentBackingBlob || undefined : undefined,
      lyrics: rawLrcText,
      takesCount: vocalTakes.length,
      latencyOffset: latencyOffsetMs,
    });
    alert('作品已安全寫入本地 IndexedDB 作品庫（含完整多軌 Take，可再載入續修）！');
  }, [
    saveRecording,
    sourceMode,
    youtubeCurrentVideoId,
    backingDuration,
    timelineDuration,
    vocalTakes,
    currentBackingBlob,
    rawLrcText,
    latencyOffsetMs,
  ]);

  const handleExportWav = useCallback(async () => {
    try {
      const wavBlob = await exportMixedWavBlob(sourceMode === 'local');
      const defaultFilename = `SingStudio_${safeFilename(cleanTrackTitle(localFileName) || 'Master')}_${Date.now()}.wav`;
      const result = await saveBlobToDisk(wavBlob, defaultFilename, [
        { name: 'WAV 音訊 (*.wav)', extensions: ['wav'] },
      ]);
      if (result === 'saved') alert(`混音母帶已成功匯出至：\n${defaultFilename}`);
      else if (result === 'downloaded') alert('混音母帶已成功生成並開始下載！');
    } catch (err: any) {
      alert(`匯出失敗: ${err.message}`);
    }
  }, [exportMixedWavBlob, localFileName, sourceMode]);

  const handleExportMp3 = useCallback(async () => {
    try {
      const mp3Blob = await exportMixedMp3Blob(sourceMode === 'local', 192);
      const defaultFilename = `SingStudio_${safeFilename(cleanTrackTitle(localFileName) || 'Master')}_${Date.now()}.mp3`;
      const result = await saveBlobToDisk(mp3Blob, defaultFilename, [
        { name: 'MP3 音訊 (*.mp3)', extensions: ['mp3'] },
      ]);
      if (result === 'saved') alert(`MP3 已成功匯出至：\n${defaultFilename}`);
      else if (result === 'downloaded') alert('MP3 已成功生成並開始下載！');
    } catch (err: any) {
      alert(`MP3 匯出失敗: ${err.message}`);
    }
  }, [exportMixedMp3Blob, localFileName, sourceMode]);

  // MP4 歌詞影片：離線混音 → Canvas + MediaRecorder 即時渲染（畫面含歌詞字幕與頻譜）
  const handleExportVideo = useCallback(async () => {
    if (videoExporting) return;
    setVideoExporting(true);
    setVideoProgress(0);
    try {
      // 匯出期間停掉所有試聽音源，避免混入
      stopMixedPreview();
      pauseYouTube();

      const mixedBuffer = await renderMixedAudioBuffer(sourceMode === 'local');
      const { blob, extension } = await renderLyricVideoBlob({
        audioBuffer: mixedBuffer,
        title: cleanTrackTitle(localFileName) || 'SingStudio 演唱作品',
        lyrics: lyricsLines,
        onProgress: setVideoProgress,
      });
      const defaultFilename = `SingStudio_${safeFilename(cleanTrackTitle(localFileName) || 'Master')}_${Date.now()}.${extension}`;
      const result = await saveBlobToDisk(blob, defaultFilename, [
        { name: extension === 'mp4' ? 'MP4 影片 (*.mp4)' : 'WebM 影片 (*.webm)', extensions: [extension] },
      ]);
      if (result === 'saved') alert(`歌詞影片已成功匯出至：\n${defaultFilename}`);
      else if (result === 'downloaded') alert('歌詞影片已成功生成並開始下載！');
    } catch (err: any) {
      alert(`影片匯出失敗: ${err.message}`);
    } finally {
      setVideoExporting(false);
      setVideoProgress(0);
    }
  }, [
    videoExporting,
    stopMixedPreview,
    pauseYouTube,
    renderMixedAudioBuffer,
    sourceMode,
    localFileName,
    lyricsLines,
  ]);

  return {
    videoExporting,
    videoProgress,
    handleSaveToLibrary,
    handleExportWav,
    handleExportMp3,
    handleExportVideo,
  };
}
