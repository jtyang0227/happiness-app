import { PageHead } from './ui';

export function Forbidden({ title }: { title: string }) {
  return (
    <>
      <PageHead title={title} />
      <p className="prose-kr">이 화면은 관리자(ADMIN)만 쓸 수 있습니다.</p>
    </>
  );
}
