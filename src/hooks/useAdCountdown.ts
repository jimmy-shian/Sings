// ============================================================================
// SingStudio - useAdCountdown.ts
// 統一管理廣告倒數、5 秒 5 點後門略過與原生廣告槽生命週期
// ============================================================================

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  resolveAdBypass,
  createAdBypassBackdoor,
  type AdResetConfig,
} from '../lib/shared/adBypass';
import { showNativeAdInSlot, hideNativeAdInSlot } from '../lib/startup-ad';

export const DEFAULT_AD_DURATION_SEC = 5;

export interface UseAdCountdownOptions {
  /** 是否顯示中（SplashAd 預設 true；PreRecordingAd 傳入 visible） */
  visible?: boolean;
  /** 統一倒數長度（秒，預設 5） */
  durationSec?: number;
  /** 原生廣告槽對應的 admob-config units key */
  adUnitKey: Parameters<typeof showNativeAdInSlot>[1];
  /** 可選：重設後門 token 設定（如 ad-reset-config.json） */
  resetConfig?: AdResetConfig | string | null;
  /** 倒數結束或後門略過時觸發 */
  onFinish: () => void;
}

export function useAdCountdown({
  visible = true,
  durationSec = DEFAULT_AD_DURATION_SEC,
  adUnitKey,
  resetConfig,
  onFinish,
}: UseAdCountdownOptions) {
  const isBypassed = resolveAdBypass(resetConfig);
  const [countdown, setCountdown] = useState(durationSec);
  const adSlotRef = useRef<HTMLDivElement | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const backdoorRef = useRef(
    createAdBypassBackdoor({
      onTrigger: () => onFinishRef.current(),
    }),
  );

  // 原生平台：廣告槽位置由 StartupAdPlugin 放真正的 AdMob 原生進階廣告。
  // 只在顯示／略過狀態變更時掛載／卸載，不隨倒數或父層重繪重新請求廣告。
  useEffect(() => {
    if (!visible || isBypassed) return;
    showNativeAdInSlot(adSlotRef.current, adUnitKey);
    return () => hideNativeAdInSlot();
  }, [visible, isBypassed, adUnitKey]);

  useEffect(() => {
    if (!visible || isBypassed) {
      if (isBypassed && visible) onFinish();
      backdoorRef.current.reset();
      return;
    }

    setCountdown(durationSec);
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          onFinish();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [visible, isBypassed, durationSec, onFinish]);

  // 後門略過：5 秒內累計 5 次點擊
  const handleBackdoorClick = useCallback(() => {
    backdoorRef.current.recordClick();
  }, []);

  return {
    countdown,
    isBypassed,
    shouldRender: visible && !isBypassed,
    adSlotRef,
    handleBackdoorClick,
  };
}
