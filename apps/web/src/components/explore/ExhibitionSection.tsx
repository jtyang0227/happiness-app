import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COLORS } from '../../constants/colors';
import { shootTypeLabel } from '../../constants/shootTypes';
import { WALL_PIECES } from '../../utils/wallPieces';
import { seriesApi } from '../../services/api';
import Button from '../common/Button';
import HallIconLink from './HallIconLink';

/**
 * 둘러보기 › 전시 (공개) — 만지는 사진 벽 작품들 + 걸어서 보는 방들 + 작가 전시 (PLANNING_explore-section-modes.md).
 * 작가 전시는 에디터 추천 작업, 추천이 없으면 최근 작업. 누르면 공개 작업 화면이라 로그인이 필요 없다.
 */
const SIZE = 6;

/** 걸어서 보는 방 — 새로 연 방이 위 */
const ROOMS = [
  {
    to: '/exhibitions/incursion', title: '인커전', image: '/exhibitions/incursion.jpg',
    alt: '해 질 녘 기와지붕 너머로 남산과 서울이 펼쳐지고, 하늘에는 똑같은 서울이 거꾸로 매달려 로켓 연기가 오가는 장면',
    text: '기와지붕 위에 서면 발아래의 서울과 머리 위에 거꾸로 매달린 서울이 마주 보여요. 두 도시가 다가와 부딪히는 96초예요. 소리가 나요.',
  },
  {
    to: '/exhibitions/firefly-grove', title: '반딧불 대숲', image: '/exhibitions/firefly-grove.jpg',
    alt: '밤의 대숲에 연둣빛 반딧불이 가득 떠 있고 얕은 물에 그 빛이 비친 장면',
    text: '밤의 대숲에서 반딧불이 저마다 깜빡이다가 한 박자로 모여요. 얕은 물 위를 걸어서 봐요. 소리가 나요.',
  },
  {
    to: '/exhibitions/edo-seasons', title: '에도의 사계', image: '/exhibitions/edo-seasons.jpg',
    alt: '어두운 방의 벽에 히로시게의 판화 세 점이 크게 걸리고 방 안에 꽃잎이 내리는 장면',
    text: '히로시게의 판화 열두 점이 걸린 방에 봄, 여름, 가을, 겨울이 차례로 지나가요. 꽃잎과 비, 단풍과 눈이 내려요.',
  },
  {
    to: '/exhibitions/rain', title: '비', image: '/exhibitions/rain.jpg',
    alt: '어두운 들에 빗줄기가 빛의 실처럼 내리고 젖은 바닥에 물결이 번지는 장면',
    text: '돌담을 두른 들에 비가 내려요. 빛의 실 같은 빗줄기 사이를 걸어서 봐요. 가입하지 않아도 되고, 소리가 나요.',
  },
  {
    to: '/exhibitions/fuji-views', title: '후지산 서른여섯 경치', image: '/exhibitions/fuji-views.jpg',
    alt: '짙은 남색 벽의 긴 전시실 양쪽에 호쿠사이의 판화가 걸리고 끝 벽에 큰 파도 그림이 걸린 장면',
    text: '호쿠사이의 판화 아홉 점이 걸린 긴 전시실을 걸어요. 끝 벽에 큰 파도가 있어요.',
  },
  {
    to: '/exhibitions/paris-afternoon', title: '파리의 오후', image: '/exhibitions/paris-afternoon.jpg',
    alt: '붉은 벽의 긴 전시실 양쪽에 금빛 액자의 인상파 그림이 걸린 장면',
    text: '쇠라, 르누아르, 반 고흐의 그림 아홉 점이 걸린 붉은 전시실을 걸어요.',
  },
  {
    to: '/exhibitions/monet-day', title: '모네의 하루', image: '/exhibitions/monet-day.jpg',
    alt: '둥근 방의 벽을 모네의 수련 그림이 두르고 바닥의 연못에 그림이 비친 장면',
    text: '모네의 그림 여섯 점 사이로 새벽부터 해질녘까지 빛이 지나가요. 가입하지 않아도 되고, 소리가 나요.',
  },
  {
    to: '/exhibitions/spring-water', title: '솟는 물', image: '/exhibitions/spring-water.jpg',
    alt: '어두운 둥근 방 가운데에서 물이 솟고 빛줄기가 벽을 타고 오르는 장면',
    text: '땅속으로 스민 비가 다시 솟는 방을 걸어서 봐요. 가입하지 않아도 되고, 소리가 나요.',
  },
];

/** 방 카드 — 첫 방은 크게, 나머지는 두 칸으로 */
function room(r: (typeof ROOMS)[number], i: number) {
  return (
    <section key={r.to} aria-labelledby={`ex-room-${i}`} className="ex-room">
      <img src={r.image} width={1280} height={720} alt={r.alt} loading={i ? 'lazy' : undefined} />
      <div style={{ padding: i ? 'clamp(18px, 2.4vw, 26px)' : 'clamp(20px, 3vw, 36px)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'flex-start' }}>
        <h3 id={`ex-room-${i}`} style={{ margin: 0, fontSize: i ? 'clamp(22px, 2.4vw, 28px)' : 'clamp(28px, 3.4vw, 42px)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.15 }}>{r.title}</h3>
        <p style={{ margin: i ? '10px 0 18px' : '12px 0 22px', fontSize: 15, lineHeight: 1.65 }}>{r.text}</p>
        <Link to={r.to} className="ex-link" aria-label={`${r.title} 입장하기`} style={{
          minHeight: 48, padding: '0 26px', borderRadius: 999, background: COLORS.darkAccent, color: COLORS.darkOnAccent,
          fontSize: 15, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center',
        }}>입장하기</Link>
      </div>
    </section>
  );
}

export default function ExhibitionSection() {
  const [works, setWorks] = useState<any[] | null>(null);   // null = 불러오는 중
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setWorks(null);
    setFailed(false);
    try {
      const picked = (await seriesApi.discover({ featured: true, size: SIZE }))?.data ?? [];
      setWorks(picked.length ? picked : (await seriesApi.discover({ size: SIZE }))?.data ?? []);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '8px 16px 32px', wordBreak: 'keep-all' }}>
      <style>{`
        .ex-link:focus-visible { outline: 3px solid ${COLORS.primary}; outline-offset: 3px; }
        .ex-room { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr); background: ${COLORS.darkBg}; color: ${COLORS.darkText}; border-radius: 16px; overflow: hidden; }
        .ex-room img { width: 100%; height: 100%; min-height: 360px; object-fit: cover; display: block; }
        .ex-works { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 28px 16px; }
        .ex-walls { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 28px 16px; }
        .ex-wall { display: block; color: ${COLORS.text}; text-decoration: none; border-radius: 12px; }
        .ex-wall img { width: 100%; height: auto; aspect-ratio: 4 / 3; object-fit: cover; display: block; border-radius: 12px; background: ${COLORS.darkBg}; }
        /* 열한 점이 빈칸 없이 네 줄에 들어찬다 — 첫째는 왼쪽 위에 두 줄 높이로(옆 카드들이 높이를 정한다), 여섯째와 일곱째는 셋째 줄에 나란히 크게 */
        .ex-wall:is(:first-child, :nth-child(6), :nth-child(7)) { grid-column: span 2; }
        .ex-wall:is(:nth-child(6), :nth-child(7)) img { aspect-ratio: 16 / 10; }
        .ex-wall:first-child { grid-row: span 2; display: flex; flex-direction: column; }
        .ex-wall:first-child img { flex: 1 1 0; height: 0; min-height: 0; aspect-ratio: auto; }
        .ex-wall:hover h3 { text-decoration: underline; text-underline-offset: 3px; }
        .ex-rooms { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 16px; }
        .ex-rooms .ex-room { grid-template-columns: minmax(0, 1fr); }
        .ex-rooms .ex-room img { min-height: 0; aspect-ratio: 16 / 9; }
        @media (max-width: 767px) {
          .ex-rooms { grid-template-columns: minmax(0, 1fr); }
          .ex-room { grid-template-columns: minmax(0, 1fr); }
          .ex-room img { min-height: 0; aspect-ratio: 4 / 3; }
          .ex-works, .ex-walls { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px 12px; }
          .ex-wall:first-child { grid-row: auto; display: block; }
          .ex-wall:is(:first-child, :nth-child(6), :nth-child(7)) img { height: auto; aspect-ratio: 4 / 3; }
        }
      `}</style>

      <section aria-labelledby="ex-walls-title" style={{ marginBottom: 40 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
          <h2 id="ex-walls-title" style={{ margin: 0, fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em', color: COLORS.text }}>만지는 사진 벽</h2>
          <Link to="/" className="ex-link" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', fontSize: 14, fontWeight: 700, color: COLORS.text }}>차례로 보기</Link>
        </div>
        <div className="ex-walls">
          {WALL_PIECES.map(p => (
            <Link key={p.key} to={`/exhibitions/wall/${p.key}`} className="ex-link ex-wall">
              <img src={`/exhibitions/wall/${p.key}.jpg`} width={800} height={600} alt={p.alt} decoding="async" />
              <h3 style={{ margin: '12px 0 0', fontSize: 17, fontWeight: 800, letterSpacing: '-0.03em' }}>{p.title}</h3>
              <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6, color: COLORS.textSecondary }}>{p.text}</p>
            </Link>
          ))}
        </div>
      </section>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em', color: COLORS.text }}>걸어서 보는 전시</h2>
        <HallIconLink />
      </div>
      {room(ROOMS[0], 0)}
      <div className="ex-rooms">{ROOMS.slice(1).map((r, i) => room(r, i + 1))}</div>

      <section aria-labelledby="ex-works-title" style={{ marginTop: 40 }}>
        <h2 id="ex-works-title" style={{ margin: '0 0 16px', fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em', color: COLORS.text }}>작가 전시</h2>
        {failed ? (
          <div role="alert" style={{ fontSize: 14, color: COLORS.textSecondary }}>
            <p style={{ margin: '0 0 12px' }}>작가 전시를 불러오지 못했어요.</p>
            <Button variant="secondary" onClick={load}>다시 불러오기</Button>
          </div>
        ) : works === null ? (
          <div className="ex-works" role="status" aria-label="작가 전시를 불러오는 중">
            {[0, 1, 2].map(i => (
              <div key={i} aria-hidden="true" style={{ aspectRatio: '4 / 5', borderRadius: 12, background: COLORS.fill, animation: 'pulse 1.4s ease-in-out infinite' }} />
            ))}
          </div>
        ) : works.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.7, color: COLORS.textSecondary }}>
            아직 걸린 작가 전시가 없어요. 사진을 작업으로 묶어 공개하면 여기에 걸려요.{' '}
            <Link to="/series" className="ex-link" style={{ color: COLORS.text, fontWeight: 700 }}>내 작업 만들기</Link>
          </p>
        ) : (
          <div className="ex-works">
            {works.map(w => (
              <div key={w.id} style={{ minWidth: 0 }}>
                <Link to={`/portfolio/${w.memberProfileName}/work/${w.id}`} className="ex-link" style={{ display: 'block', color: COLORS.text, textDecoration: 'none' }}>
                  <div style={{ aspectRatio: '4 / 5', borderRadius: 12, overflow: 'hidden', background: COLORS.fill }}>
                    {w.coverImageUrl && (
                      <img src={w.coverImageUrl} alt="" loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        onError={e => { e.currentTarget.style.display = 'none'; }} />
                    )}
                  </div>
                  <div style={{ marginTop: 10, fontSize: 15, fontWeight: 700, lineHeight: 1.4 }}>{w.title}</div>
                  <div style={{ marginTop: 2, fontSize: 13, lineHeight: 1.5, color: COLORS.textSecondary }}>
                    {[w.memberName || w.memberProfileName, shootTypeLabel(w.shootType), `사진 ${w.photoCount}장`].filter(Boolean).join(', ')}
                  </div>
                </Link>
                {/* 전시 모드는 app/ 화면이라 전체 이동 */}
                <a href={`/exhibit/${encodeURIComponent(w.memberProfileName)}?work=${w.id}`} className="ex-link" aria-label={`${w.title} 전시 모드로 보기`}
                  style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, fontSize: 13, fontWeight: 700, color: COLORS.text }}>
                  전시 모드로 보기
                </a>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
