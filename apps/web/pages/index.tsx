import dynamic from 'next/dynamic';
import Head from 'next/head';

/** app/에 없는 모든 주소를 기존 React Router 앱이 처리한다(브라우저에서만 — window·localStorage를 쓰는 코드가 많다) */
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

/** 셸은 빌드 때 한 번 만들어 둔다 — 나머지 주소는 next.config.mjs의 rewrites.fallback이 이 셸로 보낸다 */
export function getStaticProps() {
  return { props: {} };
}
