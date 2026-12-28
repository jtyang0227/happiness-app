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
  { who: 'Olafur Eliasson', work: 'The weather project, 2003', took: '반쪽 둘이 만나 온전한 하나가 되는 방법. 안개와 거울 천장은 쓰지 않았다.', href: 'https://publicdelivery.org/olafur-eliasson-the-weather-project', room: '마주 보는 두 지평선' },
  { who: 'Studio Other Spaces', work: 'The Seeing City', took: '머리 위에 뒤집혀 걸린 도시. 건물의 모양과 거울은 쓰지 않았다.', href: 'https://studiootherspaces.net/project/the-seeing-city.html', room: '마주 보는 두 지평선' },
  { who: 'HKUST Smedia Lab', work: 'Drag A Star 3.0, 2017', took: '손짓 하나로 밤하늘에 별을 보태고, 지나가는 별을 붙잡는 놀이.', href: 'https://smedia.hkust.edu.hk/dragastar/ACM_MM_2017_Drag3.pdf', room: '마주 보는 두 지평선' },
  { who: 'Rafael Lozano-Hemmer', work: 'Border Tuner, 2019', took: '마주 본 두 도시가 빛으로 이어진다는 생각. 서치라이트와 목소리는 쓰지 않았다.', href: 'https://lozano-hemmer.com/border_tuner__sintonizador_fronterizo.php', room: '마주 보는 두 지평선' },
  { who: 'teamLab', work: 'Forest of Resonating Lamps', took: '가장 가까운 등불부터 차례로 빛이 옮겨 가는 방식. 등불의 모양과 배치는 쓰지 않았다.', href: 'https://www.teamlab.art/ru/ew/forest-resonatinglamps-cherryblossoms-jeddah/', room: '마주 보는 두 지평선' },
  { who: 'Lotte Geeven', work: 'The Sand Machine', took: '사막 모래를 돌려 모래언덕의 소리를 되살린다는 생각. 기계와 소리는 쓰지 않았다.', href: 'https://www.smithsonianmag.com/smart-news/artist-crowdsourcing-sand-around-world-recreate-sound-singing-deserts-180966966/', room: '노래하는 모래' },
  { who: 'Shannon Garden-Smith', work: 'Snail-work (for the lake), 2024', took: '관객이 모래를 흐트러뜨려야 완성되는 방식. 무늬는 쓰지 않았다.', href: 'https://amp.cbc.ca/arts/this-stunning-sand-artwork-isn-t-complete-until-it-s-been-walked-all-over-1.7387568', room: '노래하는 모래' },
  { who: 'James Turrell', work: 'Wadi AlFann 계획', took: '어두운 방의 둥근 구멍 하나로 드는 빛. 방의 모양과 배치는 쓰지 않았다.', href: 'https://www.dezeen.com/2025/01/23/james-turrell-land-art-commission-alula-desert/', room: '노래하는 모래' },
  { who: 'ARTE France 외', work: 'Notes on Blindness, 2016', took: '소리가 나는 곳만 어둠에서 드러나는 방. 빛 알갱이 그림과 목소리는 쓰지 않았다.', href: 'https://docubase.mit.edu/project/notes-on-blindness/', room: '소리로 보는 방' },
  { who: 'IEEE VIS 2024 예술 프로그램', work: 'EchoVision', took: '박쥐처럼 소리를 내어 둘레를 보는 관람 방식. 기기와 그림은 쓰지 않았다.', href: 'https://aa.ieeevis.org/year/2024/program/paper_a-visap-1004.html', room: '소리로 보는 방' },
  { who: 'Oskar Fischinger', work: 'Ornament Sound', took: '줄무늬를 곧 소리로 여긴 생각. 무늬와 소리는 쓰지 않았다.', href: 'https://centerforvisualmusic.org/Fischinger/SoundOrnaments.htm', room: '소리로 보는 방' },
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

      <Section title="두 지구">
        <p>「마주 보는 두 지평선」은 지구 둘이 다가오는 영화를 보고 떠올렸다. 영화의 장면, 음악, 이름은 들어 있지 않다.</p>
        <p className="mt-4">도시 불빛과 땅의 그림은 npm 패키지 <a className={A} href="https://github.com/vasturiano/three-globe">three-globe</a>에 든 예제 그림을 줄여 썼다. NASA가 공개한 Black Marble과 Blue Marble로 보이지만 원본과 대조하지는 못했다. NASA가 만들거나 후원한 전시가 아니다.</p>
        <p className="mt-4">도시의 자리와 해가 뜨는 방향, 두 지평선 사이의 거리는 계산한 값이다. 지구가 둘인 것은 상상이다. 실제라면 닿기 훨씬 전에 땅과 바다가 부서진다. 공기층은 실제보다 두껍게, 해는 크게 그렸다. 가까이에서 보이는 불빛 점과 뒤의 별은 자리를 지어낸 것이다.</p>
      </Section>

      <Section title="모래">
        <p>「노래하는 모래」는 사막이 나오는 영화를 보고 떠올렸다. 영화의 장면, 음악, 이름은 들어 있지 않다.</p>
        <p className="mt-4">큰 모래언덕이 무너질 때 70~105Hz로 우는 것은 실제 현상이다. <a className={A} href="https://thesis.caltech.edu/5891/">캘리포니아 공과대학의 연구</a>에서 가져왔다.</p>
        <p className="mt-4">사실과 다르게 둔 것도 있다. 소리는 녹음이 아니라 만들어 낸 것이고, 실제 언덕은 비탈의 왼쪽과 오른쪽이 다른 음을 내지 않는다. 무너진 비탈이 1분 남짓에 되돌아오는 것도 지어낸 것이다. 모래는 알갱이를 하나하나 세지 않고 칸마다 높이만 계산한다.</p>
      </Section>

      <Section title="메아리">
        <p>「소리로 보는 방」도 사막이 나오는 영화를 보고 떠올렸다. 영화의 장면, 음악, 이름은 들어 있지 않다. 방의 모양은 인도의 계단 우물 <a className={A} href="https://en.wikipedia.org/wiki/Chand_Baori">찬드 바오리</a>처럼 네모난 단이 층층이 내려가는 우물에서 가져왔고, 크기와 기둥은 지어낸 것이다.</p>
        <p className="mt-4">메아리는 녹음이 아니다. 우물의 모양 안에서 소리가 부딪혀 돌아오는 길을 계산해 만든다. 그래서 두드린 자리에 따라 울림이 다르다.</p>
        <p className="mt-4">사실과 다르게 둔 것도 있다. 소리는 1초에 343m를 가지만, 눈으로 따라갈 수 있게 1초에 13m로 늦춰 보여 준다. 메아리를 계산할 때 작은 계단은 뺐다. 줄무늬로 보이는 소리와 계단을 도는 사람은 상상이다.</p>
      </Section>

      <Section title="글꼴">
        <p>Noto Serif KR, Pretendard. 둘 다 SIL Open Font License.</p>
      </Section>

      <Section title="만든 방법">
        <p>TypeScript, React, Next.js, Tailwind CSS로 만들고 pnpm과 Turborepo로 관리한다. 어떤 기술로 방을 몇 곳 더할지는 사람이 정했고, 「마주 보는 두 지평선」, 「노래하는 모래」, 「소리로 보는 방」은 여러 방향 가운데 사람이 골랐다. 작품 조사, 방의 주제, 코드와 글은 AI 도구(Claude Code)가 만들었다.</p>
      </Section>
    </main>
  );
}
