import React, { useState } from 'react';
import type { VocalTake } from '../types';
import { TimelineCanvas } from './TimelineCanvas';
import { ReviewSaveDialog } from './ReviewSaveDialog';
import { useTimeline } from '../hooks/useTimeline';
import { formatTime } from '../utils/format';

interface ReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  backingPeaks: Float32Array | null;
  vocalTakes: VocalTake[];
  backingVolume: number;
  backingVolumeMax: number;
  vocalVolume: number;
  backingMuted: boolean;
  vocalMuted: boolean;
  reverbEnabled: boolean;
  latencyOffsetMs: number;
  defaultTitle: string;
  sourceMode: 'local' | 'youtube';
  onTogglePlayPreview: () => void;
  onSeekPreview: (time: number) => void;
  onResetPreview: () => void;
  onBackingVolumeChange: (vol: number) => void;
  onVocalVolumeChange: (vol: number) => void;
  onToggleBackingMute: () => void;
  onToggleVocalMute: () => void;
  onToggleReverb: () => void;
  onLatencyOffsetChange: (offsetMs: number) => void;
  onSaveToLibrary: (title: string) => Promise<void>;
  onExportWav: () => Promise<void>;
  onExportMp3: () => Promise<void>;
  onExportVideo: () => Promise<void>;
  videoExporting?: boolean;
  videoProgress?: number;
}

export const ReviewModal: React.FC<ReviewModalProps> = ({
  isOpen,
  onClose,
  duration,
  currentTime,
  isPlaying,
  backingPeaks,
  vocalTakes,
  backingVolume,
  backingVolumeMax,
  vocalVolume,
  backingMuted,
  vocalMuted,
  reverbEnabled,
  latencyOffsetMs,
  defaultTitle,
  sourceMode,
  onTogglePlayPreview,
  onSeekPreview,
  onResetPreview,
  onBackingVolumeChange,
  onVocalVolumeChange,
  onToggleBackingMute,
  onToggleVocalMute,
  onToggleReverb,
  onLatencyOffsetChange,
  onSaveToLibrary,
  onExportWav,
  onExportMp3,
  onExportVideo,
  videoExporting = false,
  videoProgress = 0,
}) => {
  const reviewTimeline = useTimeline(duration);
  const [saveTitle, setSaveTitle] = useState(defaultTitle || '我的演唱作品');
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  if (!isOpen) return null;

  const handleExport = async () => {
    setIsExporting(true);
    try {
      await onExportWav();
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportMp3Click = async () => {
    setIsExporting(true);
    try {
      await onExportMp3();
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportVideoClick = async () => {
    if (videoExporting) return;
    await onExportVideo();
  };

  const anyExporting = isExporting || videoExporting;

  const handleSaveConfirm = async () => {
    if (!saveTitle.trim()) return;
    await onSaveToLibrary(saveTitle.trim());
    setShowSaveDialog(false);
  };

  return (
    <div className="modal-overlay review-modal-overlay">
      <div className="modal-card review-modal-card">
        {/* Header */}
        <div className="review-modal-header">
          <div className="review-modal-title-row">
            <div className="review-modal-icon-box">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="4" y1="21" x2="4" y2="14"></line>
                <line x1="4" y1="10" x2="4" y2="3"></line>
                <line x1="12" y1="21" x2="12" y2="12"></line>
                <line x1="12" y1="8" x2="12" y2="3"></line>
                <line x1="20" y1="21" x2="20" y2="16"></line>
                <line x1="20" y1="12" x2="20" y2="3"></line>
                <line x1="1" y1="14" x2="7" y2="14"></line>
                <line x1="9" y1="8" x2="15" y2="8"></line>
                <line x1="17" y1="16" x2="23" y2="16"></line>
              </svg>
            </div>
            <span className="review-modal-title">
              MASTERING & MIX CONSOLE
            </span>
            <span className="review-modal-sync-badge">
              HARDWARE SYNC
            </span>
          </div>
          <button
            type="button"
            className="review-modal-close"
            onClick={onClose}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="review-modal-body">
          {/* Timeline Section */}
          <div className="review-timeline-section">
            <div className="review-timeline-header">
              <span className="review-timeline-label">
                {sourceMode === 'youtube' ? 'Vocal Track (YouTube Streaming)' : 'Dual-Track Waveform Preview'}
              </span>
              <div className="review-timeline-zoom">
                <button className="btn btn-sm review-zoom-btn" type="button" onClick={reviewTimeline.zoomOut}>-</button>
                <span className="review-zoom-value">
                  {reviewTimeline.timelineState.zoomLevel.toFixed(1)}x
                </span>
                <button className="btn btn-sm review-zoom-btn" type="button" onClick={reviewTimeline.zoomIn}>+</button>
                <button className="btn btn-sm review-zoom-btn" type="button" onClick={reviewTimeline.zoomReset}>1:1</button>
              </div>
            </div>

            <div className="review-timeline-canvas-wrap">
              <TimelineCanvas
                duration={duration}
                currentTime={currentTime}
                viewStartTime={reviewTimeline.timelineState.viewStartTime}
                zoomLevel={reviewTimeline.timelineState.zoomLevel}
                backingPeaks={backingPeaks}
                vocalTakes={vocalTakes}
                onSeek={onSeekPreview}
                onZoom={reviewTimeline.zoom}
                onPan={reviewTimeline.pan}
              />
            </div>
          </div>

          {/* Transport Bar */}
          <div className="review-transport-bar">
            <button
              type="button"
              className={`review-play-btn${isPlaying ? ' is-playing' : ''}`}
              onClick={onTogglePlayPreview}
            >
              {isPlaying ? (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="4" width="4" height="16" rx="1"></rect>
                    <rect x="14" y="4" width="4" height="16" rx="1"></rect>
                  </svg>
                  <span>PAUSE</span>
                </>
              ) : (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3"></polygon>
                  </svg>
                  <span>PLAY PREVIEW</span>
                </>
              )}
            </button>

            <button
              className="btn btn-sm review-reset-btn"
              type="button"
              onClick={onResetPreview}
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
              </svg>
              <span>RESET</span>
            </button>

            <input
              type="range"
              className="review-seek-slider"
              min="0"
              max={Math.max(1, duration)}
              step="0.05"
              value={currentTime}
              onChange={(e) => onSeekPreview(Number(e.target.value))}
            />

            <span className="review-time-readout">
              {formatTime(currentTime, { precision: 2 })} / {formatTime(duration, { precision: 2 })}
            </span>
          </div>

          {/* Mixing Channels Grid */}
          <div className="review-channels-grid">
            {/* Backing Channel */}
            <div className="review-channel-card">
              <div className="review-channel-head">
                <span className="review-channel-title">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
                  </svg>
                  BACKING TRACK
                </span>
                <button
                  type="button"
                  className={`review-channel-toggle${backingMuted ? ' is-muted' : ''}`}
                  onClick={onToggleBackingMute}
                >
                  {backingMuted ? 'MUTED' : 'MUTE'}
                </button>
              </div>
              <div className="review-channel-row">
                <span className="review-channel-param">VOL</span>
                <input
                  type="range"
                  className="review-channel-slider"
                  min="0"
                  max={backingVolumeMax}
                  step="0.01"
                  value={backingVolume}
                  onChange={(e) => onBackingVolumeChange(Number(e.target.value))}
                />
                <span className="review-channel-value">
                  {Math.round(Math.min(backingVolume, backingVolumeMax) * 100)}%
                </span>
              </div>
            </div>

            {/* Vocal Channel */}
            <div className="review-channel-card">
              <div className="review-channel-head">
                <span className="review-channel-title">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" />
                  </svg>
                  VOCAL TRACK
                </span>
                <button
                  type="button"
                  className={`review-channel-toggle${vocalMuted ? ' is-muted' : ''}`}
                  onClick={onToggleVocalMute}
                >
                  {vocalMuted ? 'MUTED' : 'MUTE'}
                </button>
              </div>
              <div className="review-channel-row">
                <span className="review-channel-param">VOL</span>
                <input
                  type="range"
                  className="review-channel-slider"
                  min="0"
                  max="1.5"
                  step="0.01"
                  value={vocalVolume}
                  onChange={(e) => onVocalVolumeChange(Number(e.target.value))}
                />
                <span className="review-channel-value">
                  {Math.round(vocalVolume * 100)}%
                </span>
              </div>
            </div>

            {/* FX & Latency Offset */}
            <div className="review-channel-card">
              <div className="review-channel-head">
                <span className="review-channel-title">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                  DSP & ALIGNMENT
                </span>
                <button
                  type="button"
                  className={`review-channel-toggle${reverbEnabled ? ' is-reverb-on' : ''}`}
                  onClick={onToggleReverb}
                >
                  REVERB: {reverbEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="review-channel-row">
                <span className="review-channel-param">SYNC</span>
                <input
                  type="range"
                  className="review-channel-slider"
                  min="-250"
                  max="250"
                  step="1"
                  value={latencyOffsetMs}
                  onChange={(e) => onLatencyOffsetChange(Number(e.target.value))}
                />
                <span className="review-channel-sync-value">
                  {latencyOffsetMs > 0 ? '+' : ''}{latencyOffsetMs}ms
                </span>
              </div>
            </div>
          </div>

          {showSaveDialog && (
            <ReviewSaveDialog
              saveTitle={saveTitle}
              onSaveTitleChange={setSaveTitle}
              onConfirm={handleSaveConfirm}
              onCancel={() => setShowSaveDialog(false)}
            />
          )}
        </div>

        {/* Footer Actions */}
        <div className="review-modal-footer">
          {videoExporting && (
            <div className="review-video-progress">
              <span className="review-video-progress-label">
                RENDERING MP4: {Math.round(videoProgress * 100)}%
              </span>
              <div className="review-video-progress-track">
                <div
                  className="review-video-progress-fill"
                  style={{ width: `${Math.round(videoProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          <button
            className="btn btn-outline review-footer-btn"
            type="button"
            onClick={() => setShowSaveDialog(true)}
            disabled={anyExporting}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            <span>保存專案</span>
          </button>

          <button
            className="btn btn-outline review-footer-btn"
            type="button"
            onClick={handleExportMp3Click}
            disabled={anyExporting}
          >
            {isExporting ? (
              <span>編碼中...</span>
            ) : (
              <>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
                </svg>
                <span>匯出 MP3</span>
              </>
            )}
          </button>

          <button
            className="btn review-footer-btn-wav"
            type="button"
            onClick={handleExport}
            disabled={anyExporting}
          >
            {isExporting ? (
              <span>渲染中...</span>
            ) : (
              <>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>匯出 WAV</span>
              </>
            )}
          </button>

          <button
            className="btn btn-primary review-footer-btn-video"
            type="button"
            onClick={handleExportVideoClick}
            disabled={anyExporting}
          >
            {videoExporting ? (
              <span>渲染中 {Math.round(videoProgress * 100)}%...</span>
            ) : (
              <>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="23 7 16 12 23 17 23 7" />
                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                </svg>
                <span>匯出 MP4 影片</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
