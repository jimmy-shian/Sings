// ============================================================================
// SingStudio - timelineMath.ts
// 時間軸純計算模組（可見區間、時間/座標轉換、吸附判斷、刻度間距）
// ============================================================================

import type { VocalTake } from '../types';

export const DEFAULT_SNAP_THRESHOLD = 0.05;

const TICK_STEP_CHOICES = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300] as const;

export function getVisibleDuration(duration: number, zoomLevel: number): number {
  return Math.max(1, duration / zoomLevel);
}

export function timeToX(
  time: number,
  viewStartTime: number,
  visibleDuration: number,
  width: number,
): number {
  return ((time - viewStartTime) / visibleDuration) * width;
}

export function xToTime(
  x: number,
  viewStartTime: number,
  visibleDuration: number,
  width: number,
): number {
  return viewStartTime + (x / width) * visibleDuration;
}

export function checkSnap(
  time: number,
  vocalTakes: readonly Pick<VocalTake, 'startTime' | 'duration'>[],
  threshold = DEFAULT_SNAP_THRESHOLD,
): { snappedTime: number; isSnapped: boolean } {
  let closest = time;
  let minDist = threshold;
  let isSnapped = false;

  if (Math.abs(time - 0) < minDist) {
    minDist = Math.abs(time - 0);
    closest = 0;
    isSnapped = true;
  }

  for (const take of vocalTakes) {
    const distStart = Math.abs(time - take.startTime);
    const distEnd = Math.abs(time - (take.startTime + take.duration));
    if (distStart < minDist) {
      minDist = distStart;
      closest = take.startTime;
      isSnapped = true;
    }
    if (distEnd < minDist) {
      minDist = distEnd;
      closest = take.startTime + take.duration;
      isSnapped = true;
    }
  }

  return { snappedTime: closest, isSnapped };
}

export function getTickInterval(
  visibleDuration: number,
  canvasWidth: number,
  minPixelPerTick = 80,
): number {
  const maxTicks = Math.max(2, Math.floor(canvasWidth / minPixelPerTick));
  const idealStep = visibleDuration / maxTicks;
  return TICK_STEP_CHOICES.find((s) => s >= idealStep) || 60;
}

export function findHitTake<T extends Pick<VocalTake, 'startTime' | 'duration'>>(
  time: number,
  vocalTakes: readonly T[],
): T | null {
  return vocalTakes.find((t) => time >= t.startTime && time <= t.startTime + t.duration) || null;
}
