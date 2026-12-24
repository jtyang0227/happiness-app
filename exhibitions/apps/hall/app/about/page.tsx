import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { STARS, STAR_SOURCE } from '@exhibit/sky';
import { LINK } from '../link';

export const metadata: Metadata = { title: '참고한 작품과 자료' };

const REFERENCES = [
  { who: 'd’strict', work: 'Starry Beach, 2020', took: '사방이 어두운 방, 바닥까지 이어지는 하늘. 파도 영상은 쓰지 않았다.', href: 'https://www.koreajoongangdaily.com/lifestyle/starry-beach-immerses-its-audience-in-another-world/10414345', room: '별 헤는 밤' },
  { who: 'teamLab', work: 'The Infinite Crystal Universe', took: '보는 사람이 고른 것이 공간에 남는다는 관람 방식. 빛의 입자 조각은 쓰지 않았다.', href: 'https://www.teamlab.art/ko/ew/infinite_crystaluniverse_beijing', room: '별 헤는 밤' },
  { who: 'Ryoji Ikeda', work: 'data.gram [n°5], data-verse', took: '한 자료를 여러 화면이 저마다 다른 눈금으로 읽는 구성. 번쩍임과 소리는 쓰지 않았다.', href: 'https://amosrex.fi/en/gallery-guide/ryoji-ikeda/', room: '빛의 시간표' },
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-14 border-t border-line pt-6 md:grid md:grid-cols-[12rem_1fr] md:gap-8">
      <h2 className="font-serif text-xl">{title}</h2>
      <div className="mt-4 leading-7 text-paper/85 md:mt-0">{children}</div>
    </section>
  );
}

const A = 'underline decoration-paper/40 decoration-1 underline-offset-4 transition-colors hover:decoration-paper focus-visible:outline-2 focus-visible:outline-signal';

export default function About() {
  return (
    <main className="mx-auto max-w-4xl px-5 pt-4 pb-20 break-keep md:px-10">
      <nav className="-ml-3"><Link href="/" className={LINK}>전시실로</Link></nav>
      <h1 className="mt-10 font-serif text-3xl md:text-5xl">참고한 작품과 자료</h1>

      <Section title="참고한 작품">
        <ul className="space-y-6">
          {REFERENCES.map((r) => (
            <li key={r.work}>
              <a href={r.href} className={A}>{r.who}, {r.work}</a>
              <span className="block">{r.took}</span>
              <span className="block text-sm text-paper/70">{r.room}</span>
            </li>
          ))}
        </ul>
        <p className="mt-6">형식과 분위기만 참고했다. 이 작품들의 영상, 소리, 이미지는 들어 있지 않다.</p>
      </Section>

      <Section title="시">
        <p>윤동주, 「별 헤는 밤」. 1941년 11월 5일에 쓰고 1948년 『하늘과 바람과 별과 시』에 실렸다. 보호 기간이 끝난 글이다. <a className={A} href="https://encykorea.aks.ac.kr/Article/E0071330">한국민족문화대백과</a></p>
      </Section>

      <Section title="하늘">
        <p>별 {STARS.length.toLocaleString('ko-KR')}개: {STAR_SOURCE}</p>
        <p className="mt-4">해는 미국해양대기청(NOAA)이 공개한 계산식으로 구한다. 달과 행성은 js-ephemeris-lite로 미리 계산해 두었다.</p>
        <p className="mt-4">사실과 다르게 둔 것도 있다. 달은 실제보다 크게 그렸고, 달빛에 묻혔을 별까지 그렸다. 달의 자리는 지구 중심에서 본 값이라 실제 하늘과 1도쯤 어긋날 수 있다. 행성의 밝기는 어림값이다.</p>
      </Section>

      <Section title="글꼴">
        <p>Noto Serif KR, Pretendard. 둘 다 SIL Open Font License.</p>
      </Section>

      <Section title="만든 방법">
        <p>TypeScript, React, Next.js, Tailwind CSS로 만들고 pnpm과 Turborepo로 관리한다. 어떤 기술로 방을 몇 곳 더할지는 사람이 정했다. 작품 조사, 방의 주제, 코드와 글은 AI 도구(Claude Code)가 만들었다.</p>
      </Section>
    </main>
  );
}
