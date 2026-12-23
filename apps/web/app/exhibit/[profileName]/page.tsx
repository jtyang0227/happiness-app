import type { Metadata } from 'next';
import ExhibitScreen from '../../../src/exhibit/ExhibitScreen';
import { parseOptions } from '../../../src/exhibit/options';

/** 전시 모드 — TV·태블릿에 작가의 사진을 차례로 거는 화면 (DESIGN_PROMPT_exhibit-mode.md) */
export const metadata: Metadata = { title: '전시 모드', robots: { index: false } };

interface Props {
  params: Promise<{ profileName: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ExhibitPage({ params, searchParams }: Props) {
  const { profileName } = await params;
  return <ExhibitScreen profileName={decodeURIComponent(profileName)} initial={parseOptions(await searchParams)} />;
}
