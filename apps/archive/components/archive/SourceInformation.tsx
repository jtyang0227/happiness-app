import type { SourceInfo } from '@/lib/types';
import { hostOf, safeHref } from '@/lib/safe-url';

export const PERMISSION_LABEL: Record<SourceInfo['permissionStatus'], string> = {
  permitted: '사용 허락됨',
  fair_use: '인용(출처 표기)',
  requested: '허락 요청 중',
  denied: '사용 불가',
  unknown: '권리 확인 전',
};

export function SourceInformation({ source, sourceUrl }: { source: SourceInfo | null; sourceUrl: string | null }) {
  const href = safeHref(source?.originalUrl ?? sourceUrl);
  const rows: [string, React.ReactNode][] = [];
  if (href) rows.push(['Original', <a key="o" href={href} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline underline-offset-4">{hostOf(href)} ↗</a>]);
  if (source?.sourceTitle) rows.push(['Source', source.sourceTitle]);
  if (source?.creatorCredit) rows.push(['Credit', source.creatorCredit]);
  if (source?.licenseType) rows.push(['License', source.licenseType]);
  if (source) rows.push(['Rights', PERMISSION_LABEL[source.permissionStatus]]);
  return (
    <section aria-labelledby="source-h" className="border-t border-ink pt-4">
      <h2 id="source-h" className="eyebrow mb-4">Source Information</h2>
      {rows.length ? (
        <dl className="grid grid-cols-[88px_1fr] gap-x-4 gap-y-2.5 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-xs text-muted uppercase">{k}</dt>
              <dd className="font-kr">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="prose-kr text-sm">출처 정보가 아직 없습니다.</p>
      )}
      {source?.attributionText ? <p className="prose-kr mt-4 text-[13px]">{source.attributionText}</p> : null}
      <p className="mt-4 font-kr text-xs leading-relaxed text-muted">
        이 자료의 저작권은 원 제작자와 출처에 있습니다. HAPPINESS는 영감과 참고를 위해 기록하며, 권리자의 요청이 있으면 즉시 수정·삭제합니다.
      </p>
    </section>
  );
}
