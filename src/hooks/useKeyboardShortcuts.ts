// ============================================================================
// SingStudio - useKeyboardShortcuts.ts
// 全域鍵盤快捷鍵（空白鍵切換預覽/錄音暫停/伴奏播放）
// ============================================================================

import { useEffect } from 'react';

interface UseKeyboardShortcutsOptions {
  showReviewModal: boolean;
  isRecording: boolean;
  isPaused: boolean;
  onReviewPreviewToggle: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onToggleBackingPlay: () => void;
}

export function useKeyboardShortcuts({
  showReviewModal,
  isRecording,
  isPaused,
  onReviewPreviewToggle,
  onPauseRecording,
  onResumeRecording,
  onToggleBackingPlay,
}: UseKeyboardShortcutsOptions) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (showReviewModal) {
          onReviewPreviewToggle();
        } else if (isRecording) {
          onPauseRecording();
        } else if (isPaused) {
          onResumeRecording();
        } else {
          onToggleBackingPlay();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showReviewModal,
    isRecording,
    isPaused,
    onReviewPreviewToggle,
    onToggleBackingPlay,
    onPauseRecording,
    onResumeRecording,
  ]);
}
