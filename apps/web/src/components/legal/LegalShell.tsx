import type { ReactNode } from 'react';
import Link from 'next/link';
import { COLORS } from '../../constants/colors';
import { LEGAL_UPDATED_DATE, type LegalSection } from '../../constants/legal';

/**
 * 공개 정책 화면의 틀(서버 컴포넌트) — /privacy · /terms · /account-deletion. 로그인 없이, 헤더 없는 단독 화면.
 * App Store Connect·Google Play Console의 "개인정보처리방침 URL" 칸에 넣는 주소다. 문구는 constants/legal.ts.
 */
const LINKS = [
  { to: '/privacy', label: '개인정보처리방침' },
  { to: '/terms', label: '이용약관' },
  { to: '/account-deletion', label: '계정 삭제 안내' },
];

export function LegalShell({ title, current, children }: { title: string; current: string; children: ReactNode }) {
  return (
    <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg }}>
      <header style={{ borderBottom: `1px solid ${COLORS.border}` }}>
        <div style={{ maxWidth: 760, margin: '0 auto', padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          {/* 둘러보기는 기존 SPA 화면이라 새로 연다 */}
          <a href="/explore" style={{ fontSize: 16, fontWeight: 800, color: COLORS.text, textDecoration: 'none' }}>Happiness</a>
          <nav aria-label="정책 문서" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {LINKS.map(l => (
              <Link key={l.to} href={l.to} aria-current={l.to === current ? 'page' : undefined}
                style={{ fontSize: 13, textDecoration: 'none', color: l.to === current ? COLORS.text : COLORS.textMuted, fontWeight: l.to === current ? 700 : 500 }}>
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 20px 72px' }}>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: COLORS.text, wordBreak: 'keep-all' }}>{title}</h1>
        <p style={{ margin: '6px 0 28px', fontSize: 13, color: COLORS.textMuted }}>최종 수정일: {LEGAL_UPDATED_DATE}</p>
        {children}
      </main>
    </div>
  );
}

export function LegalSections({ sections }: { sections: LegalSection[] }) {
  return (
    <>
      {sections.map(s => (
        <section key={s.title} style={{ marginBottom: 26 }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, color: COLORS.text }}>{s.title}</h2>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.75, color: COLORS.textSecondary, whiteSpace: 'pre-line', wordBreak: 'keep-all' }}>{s.body}</p>
        </section>
      ))}
    </>
  );
}
