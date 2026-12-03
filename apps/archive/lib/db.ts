import postgres from 'postgres';

// 서버 전용. 클라이언트 컴포넌트에서 import 하면 빌드가 실패하도록 node 모듈만 쓴다.
type Sql = ReturnType<typeof postgres>;
const g = globalThis as unknown as { __archiveSql?: Sql };

function create(): Sql {
  // POSTGRES_URL: Vercel–Supabase 연동이 넣어 주는 Transaction pooler 주소
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw new Error('DATABASE_URL (or POSTGRES_URL) is not set');
  return postgres(url, {
    prepare: false, // Supabase 풀러(트랜잭션 모드) 호환
    // 한 연결에 쿼리를 겹쳐 보내지 않는다. Supabase 트랜잭션 풀러에서 여러 쿼리를 동시에(Promise.all)
    // 보내면 응답이 오지 않아 페이지가 멈췄다(2026-12-03 운영 /, /archive, /discover).
    max_pipeline: 1,
    max: Number(process.env.DATABASE_POOL_MAX || 5),
    idle_timeout: 20,
    connect_timeout: 10, // 연결이 막히면 오래 붙잡지 않고 실패
    onnotice: () => {},
  });
}

export function db(): Sql {
  if (!g.__archiveSql) g.__archiveSql = create();
  return g.__archiveSql;
}
