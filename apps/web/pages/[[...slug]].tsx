import dynamic from 'next/dynamic';
import Head from 'next/head';

/** 모든 주소를 기존 React Router 앱이 처리한다(브라우저에서만 — window·localStorage를 쓰는 코드가 많다) */
const App = dynamic(() => import('../src/App'), { ssr: false });

export default function Spa() {
  return (
    <>
      <Head>
        {/* viewport-fit=cover — 아이폰 홈 표시줄·노치 영역까지 그리고, 고정 막대는 env(safe-area-inset-*)로 비킨다 */}
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <title>Happiness</title>
      </Head>
      <div id="root">
        <App />
      </div>
    </>
  );
}

/** 정적 내보내기 — 셸(index.html) 하나만 만들고 나머지 경로는 SPA 폴백 */
export function getStaticPaths() {
  return { paths: [{ params: { slug: [] } }], fallback: false };
}

export function getStaticProps() {
  return { props: {} };
}
