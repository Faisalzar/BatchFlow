import { ImageResponse } from 'next/og';

export const alt = 'BatchFlow — Multi-Tenant Tuition & Coaching Management OS';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(145deg, #270611 0%, #140309 58%, #0E0307 100%)',
          color: '#FDF2F4',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 14,
              background: '#BE123C',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 28,
              fontWeight: 800,
              color: '#FFFFFF',
            }}
          >
            B
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' }}>
              BatchFlow
            </span>
            <span style={{ fontSize: 15, color: '#FDA4AF' }}>
              Tuition &amp; Coaching Management OS
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 960 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
            }}
          >
            Smarter Coaching Management for Indian Tuitions
          </div>
          <div style={{ fontSize: 26, color: '#FBCFE8', lineHeight: 1.4 }}>
            20s rotating QR attendance, zero-commission UPI &amp; cash fee ledger, and isolated Tutor, Parent &amp; Student portals.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid rgba(253, 164, 175, 0.25)',
            paddingTop: 24,
            fontSize: 20,
            color: '#FDA4AF',
          }}
        >
          <span>Zero Gateway Commission on Student UPI Fees</span>
          <span>batchflow-app.vercel.app</span>
        </div>
      </div>
    ),
    size
  );
}
