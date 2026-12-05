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
import { showNativeAdInSlot, syncNativeAdInSlot, hideNativeAdInSlot } from '../lib/startup-ad';
import { isNativeApp } from '../lib/adsense';

export const DEFAULT_AD_DURATION_SEC = 5;
const DEFAULT_NATIVE_SLOT_MIN_HEIGHT = 240;
const NATIVE_SETTLE_TIMEOUT_MS = 3000;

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
  const native = isNativeApp();
  const [countdown, setCountdown] = useState(durationSec);
  const [adSettled, setAdSettled] = useState(!native);
  const [adFinished, setAdFinished] = useState(false);
  const [slotHeight, setSlotHeight] = useState<number | undefined>(
    native ? DEFAULT_NATIVE_SLOT_MIN_HEIGHT : undefined,
  );
  const adSlotRef = useRef<HTMLDivElement | null>(null);
  const requestIdRef = useRef(0);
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
    if (!visible || isBypassed) {
      setAdSettled(!native);
      setAdFinished(false);
      return;
    }
    setAdFinished(false);
    setAdSettled(!native);
    if (native) {
      setSlotHeight(DEFAULT_NATIVE_SLOT_MIN_HEIGHT);
    }

    const mountedSlot = adSlotRef.current;
    const reqId = ++requestIdRef.current;
    const waitTimer = native
      ? setTimeout(() => {
          if (reqId === requestIdRef.current) setAdSettled(true);
        }, NATIVE_SETTLE_TIMEOUT_MS)
      : null;

    let rafId = 0;
    let syncRafId = 0;
    rafId = requestAnimationFrame(() => {
      const slot = adSlotRef.current;
      if (!slot) {
        if (reqId === requestIdRef.current) setAdSettled(true);
        return;
      }
      void showNativeAdInSlot(slot, adUnitKey).then((result) => {
        if (reqId !== requestIdRef.current) return;
        setAdSettled(true);
        if (result?.loaded && adSlotRef.current === slot) {
          if (result.height) {
            setSlotHeight(Math.max(DEFAULT_NATIVE_SLOT_MIN_HEIGHT, result.height));
          }
          syncRafId = requestAnimationFrame(() => {
            if (reqId === requestIdRef.current && adSlotRef.current === slot) {
              syncNativeAdInSlot(slot);
            }
          });
        }
      });
    });

    const handleResize = () => {
      syncNativeAdInSlot(adSlotRef.current);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      requestIdRef.current += 1;
      if (waitTimer !== null) clearTimeout(waitTimer);
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(syncRafId);
      window.removeEventListener('resize', handleResize);
      hideNativeAdInSlot(mountedSlot ?? adSlotRef.current);
    };
  }, [visible, isBypassed, adUnitKey, native]);

  useEffect(() => {
    if (!visible || isBypassed) {
      if (isBypassed && visible) onFinishRef.current();
      backdoorRef.current.reset();
      return;
    }
    if (!adSettled) return;

    setCountdown(durationSec);
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setAdFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [visible, isBypassed, durationSec, adSettled]);

  useEffect(() => {
    if (adFinished && visible && !isBypassed) {
      onFinishRef.current();
    }
  }, [adFinished, visible, isBypassed]);

  // 後門略過：5 秒內累計 5 次點擊
  const handleBackdoorClick = useCallback(() => {
    backdoorRef.current.recordClick();
  }, []);

  return {
    countdown,
    isBypassed,
    shouldRender: visible && !isBypassed,
    adSlotRef,
    slotHeight,
    handleBackdoorClick,
  };
}
