import type { Metadata } from 'next';
import type { CSSProperties, ReactNode } from 'react';
import { COLORS } from '../../src/constants/colors';
import { BP, mq } from '../../src/constants/breakpoints';
import { contrast } from '../../src/design-system/contrast';
import { ButtonDemo, ChoiceDemo, FeedbackDemo, InputDemo, MotionDemo, StateDemo } from '../../src/design-system/Demos';

/** 디자인 시스템 견본 — 실제 토큰과 공통 컴포넌트를 그대로 띄운다. 설명은 DESIGN_PROMPTS/design/DESIGN_SYSTEM.md */
export const metadata: Metadata = { title: '디자인 시스템', robots: { index: false } };

const COLOR_GROUPS: [string, (keyof typeof COLORS)[]][] = [
  ['브랜드', ['primary', 'primaryDark', 'primaryLight', 'primaryTonal', 'accent']],
  ['면과 선', ['bg', 'fill', 'surface', 'surfaceDim', 'border', 'borderLight']],
  ['글자', ['text', 'textSecondary', 'textMuted', 'textHint']],
  ['상태', ['danger', 'dangerDark', 'dangerTonal', 'dangerText', 'success', 'successTonal', 'successText', 'warning']],
  ['어두운 화면', ['darkBg', 'darkSurface', 'darkElevated', 'darkBorder', 'darkText', 'darkTextSub', 'darkTextHint', 'darkAccent', 'darkOnAccent']],
];

/** 실제로 겹쳐 쓰는 글자와 바탕 */
const PAIRS: [keyof typeof COLORS, keyof typeof COLORS][] = [
  ['text', 'bg'], ['textSecondary', 'bg'], ['textMuted', 'bg'], ['textHint', 'bg'],
  ['dangerText', 'dangerTonal'], ['successText', 'successTonal'], ['surface', 'primary'], ['surface', 'danger'], ['surface', 'dangerDark'],
  ['darkText', 'darkBg'], ['darkTextSub', 'darkBg'],
];

const TEXT = [['3xl', 36], ['2xl', 28], ['xl', 22], ['lg', 18], ['md', 16], ['base', 15], ['sm', 13], ['xs', 11]] as const;
const SPACE = [['1', 4], ['2', 8], ['3', 12], ['4', 16], ['5', 20], ['6', 24], ['8', 32], ['10', 40]] as const;
const RADIUS = [['xs', 6], ['sm', 10], ['md', 14], ['lg', 18], ['xl', 24]] as const;

const code: CSSProperties = { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 12, color: COLORS.textSecondary };

export default function DesignSystemPage() {
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: '48px 20px 96px' }}>
      <style>{`
        .ds-row { display:grid; grid-template-columns:200px minmax(0,1fr); gap:32px; padding:40px 0; border-top:1px solid ${COLORS.border}; }
        ${mq.mobile} { .ds-row { grid-template-columns:minmax(0,1fr); gap:20px; padding:32px 0; } }
        .ds-colors { display:grid; grid-template-columns:repeat(auto-fill,minmax(128px,1fr)); gap:16px 12px; }
        .ds-table { width:100%; border-collapse:collapse; font-size:14px; }
        .ds-table th { text-align:left; font-weight:500; color:${COLORS.textSecondary}; font-size:13px; }
        .ds-table th, .ds-table td { padding:10px 12px 10px 0; border-bottom:1px solid ${COLORS.border}; }
      `}</style>
      <h1 style={{ fontSize: 28, fontWeight: 700 }}>해피니스 디자인 시스템</h1>
      <p style={{ margin: '12px 0 40px', maxWidth: 560, color: COLORS.textSecondary, lineHeight: 1.7, wordBreak: 'keep-all' }}>
        사진이 주인공이라 화면은 검정과 회색만 씁니다. 색은 상태를 알릴 때만 나옵니다. 아래 견본은 그림이 아니라 앱이 쓰는 컴포넌트 그대로입니다.
      </p>

      <Row title="색" note="화면은 COLORS 토큰으로 씁니다. theme.css의 같은 이름 변수와 값이 다르면 단위 시험이 실패합니다.">
        {COLOR_GROUPS.map(([name, keys]) => (
          <div key={name} style={{ marginBottom: 28 }}>
            <h3 style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{name}</h3>
            <div className="ds-colors">
              {keys.map((k) => (
                <div key={k}>
                  <div style={{ height: 56, borderRadius: 10, background: COLORS[k], border: `1px solid ${COLORS.border}` }} />
                  <div style={{ fontSize: 13, marginTop: 6 }}>{k}</div>
                  <div style={code}>{COLORS[k].toUpperCase()}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </Row>

      <Row title="글자 대비" note="작은 글자는 4.5:1 이상이어야 합니다(WCAG AA). 이 표는 토큰 값으로 바로 계산합니다.">
        <table className="ds-table">
          <thead><tr><th>글자와 바탕</th><th>견본</th><th>대비</th><th style={{ whiteSpace: 'nowrap' }}>작은 글자</th></tr></thead>
          <tbody>
            {PAIRS.map(([fg, bg]) => {
              const ratio = contrast(COLORS[fg], COLORS[bg]);
              return (
                <tr key={fg + bg}>
                  <td style={{ wordBreak: 'break-word' }}>{fg} / {bg}</td>
                  <td><span style={{ background: COLORS[bg], color: COLORS[fg], padding: '4px 8px', borderRadius: 6, whiteSpace: 'nowrap' }}>가나다</span></td>
                  {/* 4.49를 4.5로 올려 보이지 않게 버림 */}
                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>{(Math.floor(ratio * 10) / 10).toFixed(1)}</td>
                  <td>{ratio >= 4.5 ? '가능' : '안 됨'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Row>

      <Row title="글자 크기" note="Pretendard 한 가지입니다. 제목은 700, 이름표와 버튼은 600을 가장 많이 씁니다.">
        {TEXT.map(([name, px]) => (
          <div key={name} style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 10 }}>
            <span style={{ ...code, width: 76, flexShrink: 0 }}>{name} {px}px</span>
            <span style={{ fontSize: `var(--text-${name})`, lineHeight: 1.3 }}>오늘의 빛</span>
          </div>
        ))}
      </Row>

      <Row title="간격과 모서리" note="간격은 4의 배수입니다.">
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap', marginBottom: 28 }}>
          {SPACE.map(([name, px]) => (
            <div key={name}>
              <div style={{ width: `var(--space-${name})`, height: `var(--space-${name})`, background: COLORS.primary }} />
              <div style={{ ...code, marginTop: 6 }}>{px}</div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          {RADIUS.map(([name, px]) => (
            <div key={name}>
              <div style={{ width: 72, height: 72, borderRadius: `var(--radius-${name})`, border: `1px solid ${COLORS.primary}` }} />
              <div style={{ ...code, marginTop: 6 }}>{name} {px}</div>
            </div>
          ))}
        </div>
      </Row>

      <Row title="화면 폭" note="breakpoints.ts의 mq로 나눕니다. 숫자를 직접 적은 옛 화면이 아직 있습니다.">
        <table className="ds-table">
          <tbody>
            <tr><td>휴대폰</td><td>{BP.md - 1}px까지</td></tr>
            <tr><td>태블릿</td><td>{BP.md}px부터 {BP.lg - 1}px까지</td></tr>
            <tr><td>PC</td><td>{BP.lg}px부터</td></tr>
          </tbody>
        </table>
      </Row>

      <Row title="버튼" note="Button. 검정은 그 화면에서 가장 중요한 행동에 씁니다."><ButtonDemo /></Row>
      <Row title="입력" note="FormField가 이름표, 도움말, 오류 문구를 입력란과 이어 줍니다."><InputDemo /></Row>
      <Row title="고르기와 숫자" note="SegmentedControl과 Stepper. 화살표 키로도 바뀝니다."><ChoiceDemo /></Row>
      <Row title="알림, 확인, 시트" note="toast, confirmDialog, BottomSheet. 휴대폰에서는 아래에서 올라오고 PC에서는 가운데에 뜹니다."><FeedbackDemo /></Row>
      <Row title="기다림, 비어 있음, 완료" note="받는 동안, 받은 것이 없을 때, 끝났을 때의 모양입니다."><StateDemo /></Row>
      <Row title="움직임" note="기기에서 움직임 줄이기를 켜면 멈춥니다."><MotionDemo /></Row>
    </main>
  );
}

function Row({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="ds-row">
      <div>
        <h2 style={{ fontSize: 18, fontWeight: 700 }}>{title}</h2>
        <p style={{ marginTop: 8, fontSize: 13, lineHeight: 1.6, color: COLORS.textSecondary, wordBreak: 'keep-all' }}>{note}</p>
      </div>
      <div style={{ minWidth: 0 }}>{children}</div>
    </section>
  );
}
