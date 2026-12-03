import type { Metadata } from 'next';
import { listCollections } from '@/lib/queries/collections';
import { CollectionCard } from '@/components/collection/CollectionCard';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Collections', description: '에디터가 하나의 주제로 엮은 자료 묶음.' };

export default async function CollectionsPage() {
  const list = await listCollections();
  return (
    <div className="px-4 pt-8 pb-16 md:px-10 md:pt-14">
      <div className="mb-10 flex flex-col gap-4 border-b border-line pb-8 md:mb-14 md:flex-row md:items-end md:justify-between">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[44px] leading-[0.9] font-extrabold tracking-[-0.05em] md:text-[96px]">COLLECTIONS</h1>
          <span className="font-mono text-xs text-muted md:text-sm">{list.length}</span>
        </div>
        <p className="prose-kr max-w-md text-[15px]">하나의 주제·재료·태도로 엮은 자료 묶음. 따로 볼 때 보이지 않던 연결을 보여 줍니다.</p>
      </div>
      {list.length ? (
        <div className="grid grid-cols-1 gap-x-6 gap-y-14 md:grid-cols-2 lg:grid-cols-3">
          {list.map((c, i) => <CollectionCard key={c.id} c={c} priority={i < 3} />)}
        </div>
      ) : (
        <p className="prose-kr border-t border-ink py-16">아직 공개된 컬렉션이 없습니다.</p>
      )}
    </div>
  );
}
