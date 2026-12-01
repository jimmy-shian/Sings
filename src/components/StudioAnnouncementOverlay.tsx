import React, { useEffect, useState } from 'react';
import {
  buildRichStyleCss,
  isAllowedUrl,
  renderRichAnnouncementHtml,
  renderRichTitleHtml,
} from '../lib/shared/richTextSanitizer';
import {
  STUDIO_ANNOUNCEMENTS_URL,
  fetchEligibleAnnouncement,
  markDismissed,
  type StudioAnnouncement,
} from '../lib/shared/studioAnnouncements';

export { STUDIO_ANNOUNCEMENTS_URL, type StudioAnnouncement };

const RICH_STYLE_CSS = buildRichStyleCss({
  h1Color: 'var(--text-primary,#f4f5f8)',
  h2Color: 'var(--text-primary,#f4f5f8)',
  h3Color: 'var(--text-primary,#f4f5f8)',
  strongColor: 'var(--text-primary,#f4f5f8)',
  blockquoteColor: 'var(--text-primary,#f4f5f8)',
});

interface Props {
  appId: string;
  blocked: boolean;
  defaultTag?: string;
  okLabel?: string;
}

export const StudioAnnouncementOverlay: React.FC<Props> = ({
  appId,
  blocked,
  defaultTag = '官方公告',
  okLabel = '我知道了',
}) => {
  const [announcement, setAnnouncement] = useState<StudioAnnouncement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchEligibleAnnouncement(appId, { signal: controller.signal })
      .then((matched) => {
        if (!controller.signal.aborted) setAnnouncement(matched);
      })
      .catch(() => undefined);

    return () => {
      controller.abort();
    };
  }, [appId]);

  if (blocked || !announcement) return null;

  const dismissible = announcement.dismissible !== false;
  const hasCta = Boolean(announcement.cta_text?.trim() && isAllowedUrl(announcement.cta_url));
  const tagText = announcement.tag?.trim() || defaultTag;

  const handleDismiss = () => {
    markDismissed(announcement);
    setAnnouncement(null);
  };

  const handleCta = () => {
    const url = announcement.cta_url?.trim();
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    if (dismissible) handleDismiss();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999990,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        background: 'var(--bg, #090a0d)',
        color: 'var(--text-primary, #f4f5f8)',
        padding:
          'calc(var(--sat, 0px) + 18px) max(20px, var(--sar, 0px)) calc(var(--sab, 0px) + 18px) max(20px, var(--sal, 0px))',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span
          style={{
            display: 'inline-block',
            padding: '5px 11px',
            borderRadius: 8,
            background: 'var(--surface-highlight, #1f222b)',
            border: '1px solid var(--border, rgba(255,255,255,0.08))',
            color: 'var(--text-primary, #f4f5f8)',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          {tagText}
        </span>
        {dismissible && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="關閉"
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              border: '1px solid var(--border, rgba(255,255,255,0.08))',
              background: 'var(--surface, #111318)',
              color: 'var(--text-secondary, #9ea3b2)',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        )}
      </div>

      <div
        style={{
          width: '100%',
          maxWidth: 460,
          margin: '0 auto',
          background: 'var(--surface, #111318)',
          border: '1px solid var(--border, rgba(255,255,255,0.08))',
          borderRadius: 16,
          padding: 22,
          boxShadow: '0 20px 48px rgba(0,0,0,0.55)',
        }}
      >
        <style>{RICH_STYLE_CSS}</style>
        {announcement.title && (
          <h2
            style={{ margin: 0, fontSize: 21, fontWeight: 800, lineHeight: 1.35, color: 'var(--text-primary, #f4f5f8)' }}
            dangerouslySetInnerHTML={{ __html: renderRichTitleHtml(announcement.title) }}
          />
        )}
        {announcement.message && (
          <div
            className="yesolve-ann-rich"
            style={{
              marginTop: 12,
              maxHeight: '42vh',
              overflowY: 'auto',
              fontSize: 15,
              lineHeight: 1.65,
              color: 'var(--text-secondary, #9ea3b2)',
            }}
            dangerouslySetInnerHTML={{ __html: renderRichAnnouncementHtml(announcement.message) }}
          />
        )}
        <div style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {hasCta && (
            <button
              type="button"
              onClick={handleCta}
              style={{
                width: '100%',
                minHeight: 46,
                borderRadius: 12,
                border: 0,
                background: 'var(--accent, #3b82f6)',
                color: '#ffffff',
                fontSize: 15,
                fontWeight: 700,
                cursor: 'pointer',
                padding: '0 16px',
              }}
            >
              {announcement.cta_text}
            </button>
          )}
          {dismissible && (
            <button
              type="button"
              onClick={handleDismiss}
              style={{
                width: '100%',
                minHeight: 46,
                borderRadius: 12,
                border: hasCta ? '1px solid var(--border, rgba(255,255,255,0.08))' : 0,
                background: hasCta ? 'var(--surface-subtle, #16181f)' : 'var(--accent, #3b82f6)',
                color: hasCta ? 'var(--text-primary, #f4f5f8)' : '#ffffff',
                fontSize: hasCta ? 14 : 15,
                fontWeight: 700,
                cursor: 'pointer',
                padding: '0 16px',
              }}
            >
              {okLabel}
            </button>
          )}
        </div>
      </div>

      <div
        style={{
          textAlign: 'center',
          fontSize: 11,
          letterSpacing: '0.18em',
          color: 'var(--text-muted, #5e6475)',
        }}
      >
        yesolve studio
      </div>
    </div>
  );
};
