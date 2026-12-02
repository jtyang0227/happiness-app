import postgres from 'postgres';

// 서버 전용. 클라이언트 컴포넌트에서 import 하면 빌드가 실패하도록 node 모듈만 쓴다.
type Sql = ReturnType<typeof postgres>;
const g = globalThis as unknown as { __archiveSql?: Sql };

function create(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return postgres(url, {
    prepare: false, // Supabase 풀러(트랜잭션 모드) 호환
    max: Number(process.env.DATABASE_POOL_MAX || 5),
    idle_timeout: 20,
    onnotice: () => {},
  });
}

export function db(): Sql {
  if (!g.__archiveSql) g.__archiveSql = create();
  return g.__archiveSql;
}
