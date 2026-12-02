import type { Metadata } from 'next';
import Link from 'next/link';
import { getSiteSettings } from '@/lib/settings';

export const metadata: Metadata = { title: 'About', description: 'HAPPINESS는 영감이 되는 자료를 수집·분류·연결하는 크리에이티브 레퍼런스 아카이브입니다.' };

const PRINCIPLES = [
  ['COLLECT', '오래 남을 것만 모읍니다. 유행보다 다시 꺼내 보고 싶은 것을 고릅니다.'],
  ['CURATE', '형식·주제·태그로 분류하고, 출처와 권리를 함께 기록합니다.'],
  ['CONNECT', '서로 다른 형식의 자료를 같은 생각으로 엮어 컬렉션을 만듭니다.'],
  ['REDISCOVER', '랜덤과 연결로, 찾지 않았던 자료를 다시 만나게 합니다.'],
] as const;

export default async function AboutPage() {
  const email = (await getSiteSettings()).contactEmail;
  return (
    <>
      <section className="grid grid-cols-1 gap-8 border-b border-line px-4 pt-8 pb-12 md:grid-cols-12 md:px-10 md:pt-14 md:pb-18">
        <h1 className="text-[52px] leading-[0.9] font-extrabold tracking-[-0.05em] md:col-span-12 md:text-[96px]">ABOUT</h1>
        <p className="text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] md:col-span-8 md:text-[44px]">
          A Living Archive of Inspiration — 이미지, 텍스트, 웹사이트, 책, 오브젝트, 공간을 한 곳에.
        </p>
        <p className="prose-kr text-base md:col-span-5 md:col-start-8">
          HAPPINESS는 일상 속에서 발견한 영감의 조각을 수집하는 레퍼런스 아카이브입니다. 모든 자료는 번호를 가지고, 출처와 제작자를 함께 기록합니다.
        </p>
      </section>
      <section className="border-b border-line px-4 py-14 md:px-10 md:py-18">
        <ol className="grid grid-cols-1 border-t border-ink md:grid-cols-4">
          {PRINCIPLES.map(([k, v], i) => (
            <li key={k} className="flex flex-col gap-3 border-b border-line py-8 md:border-r md:border-b-0 md:pr-6 md:pl-4">
              <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</span>
              <span className="text-2xl font-extrabold tracking-[-0.02em] md:text-[28px]">{k}</span>
              <span className="prose-kr text-[15px]">{v}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="grid grid-cols-1 gap-10 border-b border-line px-4 py-14 md:grid-cols-12 md:px-10 md:py-18">
        <h2 className="text-[28px] font-extrabold tracking-[-0.03em] md:col-span-4 md:text-[40px]">How we archive</h2>
        <dl className="grid grid-cols-[110px_1fr] gap-y-4 text-[15px] md:col-span-7 md:col-start-6">
          <dt className="font-mono text-xs text-muted uppercase">Format</dt><dd className="prose-kr">Image · Text · Website · Book · Object · Space — 자료가 무엇인지.</dd>
          <dt className="font-mono text-xs text-muted uppercase">Subject</dt><dd className="prose-kr">그래픽, 건축, 사진, 타이포그래피 등 무엇에 관한 것인지.</dd>
          <dt className="font-mono text-xs text-muted uppercase">Tags</dt><dd className="prose-kr">재료·태도·분위기처럼 형식과 주제를 가로지르는 단어.</dd>
          <dt className="font-mono text-xs text-muted uppercase">Source</dt><dd className="prose-kr">원 출처 링크, 제작자, 라이선스와 권리 상태를 함께 기록합니다. 권리자가 요청하면 바로 고치거나 내립니다.</dd>
        </dl>
      </section>
      <section id="contact" className="grid grid-cols-1 gap-8 px-4 py-14 md:grid-cols-12 md:px-10 md:py-18">
        <h2 className="text-[28px] font-extrabold tracking-[-0.03em] md:col-span-4 md:text-[40px]">Contact</h2>
        <div className="prose-kr flex flex-col gap-4 text-base md:col-span-7 md:col-start-6">
          <p>자료 제안, 출처 정정, 게시 중단 요청은 메일로 보내 주세요. 지금은 외부 제출 기능을 열어 두지 않았습니다.</p>
          {email ? (
            <a href={`mailto:${email}`} className="self-start text-xl font-semibold text-ink underline underline-offset-4">{email}</a>
          ) : (
            <p className="text-muted">연락처 메일은 준비 중입니다.</p>
          )}
          <Link href="/archive" className="self-start text-[13px] font-medium tracking-[0.08em] text-ink hover:underline">BROWSE THE ARCHIVE →</Link>
        </div>
      </section>
    </>
  );
}
