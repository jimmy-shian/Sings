/**
 * SingStudio - format.ts
 * 時間格式化、時長顯示與歌曲/音訊標題淨化模組
 */

export interface FormatTimeOptions {
  /** 小數位精度：0 = mm:ss（預設）、1 = mm:ss.d、2 = mm:ss.cc */
  precision?: 0 | 1 | 2;
  /** 分鐘是否補零至 2 位（預設 true） */
  padMinutes?: boolean;
}

/**
 * 將秒數格式化為時間字串，支援秒、十分之一秒 (0.1s) 與百分之一秒 (0.01s) 精度
 * 例如:
 * - formatTime(65) -> "01:05"
 * - formatTime(65.4, { precision: 1, padMinutes: false }) -> "1:05.4"
 * - formatTime(65.42, { precision: 2 }) -> "01:05.42"
 */
export function formatTime(seconds: number, options?: FormatTimeOptions): string {
  const precision = options?.precision ?? 0;
  const padMinutes = options?.padMinutes ?? true;
  const safe = Number.isFinite(seconds) && seconds >= 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const minStr = padMinutes ? mins.toString().padStart(2, '0') : String(mins);
  const secStr = secs.toString().padStart(2, '0');

  if (precision === 1) {
    const tenths = Math.floor((safe % 1) * 10);
    return `${minStr}:${secStr}.${tenths}`;
  }
  if (precision === 2) {
    const centis = Math.floor((safe % 1) * 100);
    return `${minStr}:${secStr}.${centis.toString().padStart(2, '0')}`;
  }
  return `${minStr}:${secStr}`;
}

/**
 * 時間軸刻度格式化：刻度間距小於 1 秒時顯示 0.1 秒精度，否則顯示 mm:ss
 */
export function formatTimelineTick(seconds: number, step: number): string {
  return formatTime(seconds, { precision: step < 1 ? 1 : 0, padMinutes: true });
}

/**
 * 將秒數格式化為可選 m:ss 格式 (適用於簡短標籤)
 */
export function formatDuration(sec?: number): string {
  if (!sec || isNaN(sec) || sec < 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * 淨化歌曲/音訊標題，剔除檔案副檔名及常見 MV/官方冗贅詞彙，
 * 提煉出最精確的「歌手 - 歌名」以利 LRCLIB / 歌詞庫高精準搜尋
 */
export function cleanTrackTitle(rawTitle: string): string {
  if (!rawTitle) return '';

  let cleaned = rawTitle.trim();

  // 1. 移除音訊副檔名
  cleaned = cleaned.replace(/\.(mp3|wav|m4a|flac|ogg|aac|wma)$/i, '');

  // 2. 移除常見的官方影片與格式標註 (支援中英文大小括號與方括號)
  const noisePatterns = [
    /[[【(（]\s*(official\s*(music\s*)?(video|audio)|official|mv|hd|hq|4k|1080p|720p|audio|lyrics?|官方\s*mv|官方音樂錄影帶|高畫質|無損|動態歌詞|伴奏|純伴奏|karaoke|instrumental|純音|無人聲|消音版)\s*[\]】)）]/gi,
    /\|\s*official\s*(music\s*)?(video|audio)/gi,
    /-\s*official\s*(music\s*)?(video|audio)/gi,
    /純伴奏|無人聲|消音版/gi,
  ];

  for (const pattern of noisePatterns) {
    cleaned = cleaned.replace(pattern, ' ');
  }

  // 3. 清理可能遺留的空括號
  cleaned = cleaned.replace(/[[【(（]\s*[\]】)）]/g, ' ');

  // 4. 壓縮連續多餘空白
  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim();

  return cleaned || rawTitle.trim();
}

/**
 * 將字串清理為跨平台安全的檔名（移除非法字元並限制長度）
 */
export function safeFilename(name: string): string {
  return (name || '').replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 80);
}
