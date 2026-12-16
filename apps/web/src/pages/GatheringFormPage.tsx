import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { COLORS } from '../constants/colors';
import gatheringApi from '../services/gatheringApi';
import AiSuggestPanel from '../components/gathering/AiSuggestPanel';
import NoticePastePanel from '../components/gathering/NoticePastePanel';
import { applyNotice } from '../utils/ticketHelper';
import { toast } from '../utils/toast';
import { uploadImage } from '../services/uploadApi';
import { nextWeekday, quickDefaults } from '../utils/quickGathering';
import { parseInvite, inviteToForm } from '../utils/guestInvite';
import useAuthStore from '../store/authStore';
import Stepper from '../components/common/Stepper';
import SegmentedControl from '../components/common/SegmentedControl';
import { shakeFirstInvalid } from '../utils/shake';
import Button from '../components/common/Button';
import { apiErrorMessage } from '../utils/errorMessage';
import { formTimesFor } from '../utils/datePoll';

/* 태블릿(768px) 이상에서 좌: 기본 정보 / 우: 장소·일정·참여 정보·이미지
 * 2컬럼으로 전환 (DESIGN_PROMPT_tablet-layouts.md C-4). 모바일은 기존
 * 단일 컬럼 순서(기본정보→장소→일정→참여정보→이미지) 그대로 유지. */
const GFORM_LAYOUT_CSS = `
  .gform-container { max-width: 640px; }
  .gform-columns { display: flex; flex-direction: column; gap: 20px; }
  .gform-left, .gform-right { display: flex; flex-direction: column; gap: 20px; }
  @media (min-width: 768px) {
    .gform-container { max-width: 900px; }
    .gform-columns { flex-direction: row; align-items: flex-start; }
    .gform-left, .gform-right { flex: 1; min-width: 0; }
  }
  .gform-chip-btn { height: 34px; min-width: 34px; padding: 0 12px; border-radius: 999px; border: 1px solid ${COLORS.border};
    background: ${COLORS.surface}; color: ${COLORS.textSecondary}; font-size: 13px; font-weight: 600; cursor: pointer; }
  .gform-chip-btn:hover { background: ${COLORS.surfaceDim}; }
  .gform-chip-btn:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
  .gform-chip-btn[aria-pressed="true"] { background: ${COLORS.primary}; border-color: ${COLORS.primary}; color: #fff; }
  .gform-more-btn { display: block; width: 100%; margin: 12px 0 20px; min-height: 48px; padding: 10px 16px; border-radius: 12px;
    border: 1px dashed ${COLORS.border}; background: ${COLORS.surface}; color: ${COLORS.text}; font-size: 14px; font-weight: 700;
    text-align: left; cursor: pointer; font-family: inherit; }
  .gform-more-btn:hover { background: ${COLORS.surfaceDim}; }
  .gform-more-btn:focus-visible { outline: 2px solid ${COLORS.primary}; outline-offset: 2px; }
`;

/* ── 유틸: ISO LocalDateTime ↔ datetime-local input ───────
 * datetime-local: "2026-09-20T18:00"
 * 백엔드: "2026-09-20T18:00:00"
 */
function toInputValue(iso) {
  if (!iso) return '';
  // 초 단위 이하 제거
  return iso.slice(0, 16);
}
function toApiValue(inputVal) {
  if (!inputVal) return '';
  return inputVal + ':00';
}

const QUICK_WHEN = [
  { label: '이번 토요일 오전', day: 6, hour: 10 },
  { label: '이번 일요일 오후', day: 0, hour: 15 },
];
const QUICK_PEOPLE = [4, 6, 8, 12];

/* ── 폼 필드 공통 스타일 ─────────────────────────────────── */
function Field({ label, required, children, error }: { label?: any; required?: any; children?: React.ReactNode; error?: any }) {
  // 입력란 하나를 감싼 필드면 label을 그 입력란에 연결(스크린리더·라벨 클릭 포커스). 버튼 묶음 등은 그대로 둔다.
  const id = React.useId();
  const errId = `${id}-err`;
  const single = React.isValidElement(children) && (LABELLABLE as readonly unknown[]).includes(children.type);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label htmlFor={single ? id : undefined} style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary }}>
        {label}{required && <span style={{ color: COLORS.dangerText, marginLeft: 2 }}>*</span>}
      </label>
      {single ? React.cloneElement(children as React.ReactElement<any>, { id, invalid: !!error, describedBy: error ? errId : undefined }) : children}
      {error && <span id={errId} role="alert" style={{ fontSize: 12, color: COLORS.dangerText }}>{error}</span>}
    </div>
  );
}

/* 예매 단계 이름 — 자주 쓰는 것만 고르게 한다(예전에 직접 쓴 이름은 수정 화면에서 그대로 보인다) */
const PHASE_NAMES = ['일반 예매', '선예매', '팬클럽 선예매', '추가 예매'];

/* 예매 링크 주소 → 예매처 이름. 모르는 곳이면 '' (그때만 이름 입력란을 보인다) */
const VENDOR_HOSTS: [RegExp, string][] = [
  [/(^|\.)melon\.com$/, '멜론티켓'],
  [/(^|\.)ticketlink\.co\.kr$/, '티켓링크'],
  [/(^|\.)(interpark\.com|nol\.com)$/, '인터파크(NOL) 티켓'],
  [/(^|\.)yes24\.com$/, '예스24 티켓'],
  [/(^|\.)weverse\.io$/, '위버스샵'],
  [/(^|\.)booking\.naver\.com$/, '네이버 예약'],
];
function vendorFromUrl(url: string): string {
  try {
    const host = new URL(url.trim()).hostname.toLowerCase();
    return VENDOR_HOSTS.find(([re]) => re.test(host))?.[1] ?? '';
  } catch { return ''; }
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '10px 12px',
  border: `1px solid ${COLORS.border}`, borderRadius: 10,
  fontSize: 14, color: COLORS.text,
  background: COLORS.surface,
  outline: 'none',
  boxSizing: 'border-box',
  transition: 'border-color 0.15s',
};

function TextInput({ value, onChange, placeholder, onFocus, onBlur, id, invalid, describedBy }: { value?: any; onChange?: (...args: any[]) => any; placeholder?: any; onFocus?: (...args: any[]) => any; onBlur?: (...args: any[]) => any; id?: any; invalid?: any; describedBy?: any }) {
  return (
    <input
      id={id} aria-invalid={invalid || undefined} aria-describedby={describedBy}
      type="text"
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      onFocus={onFocus}
      onBlur={onBlur}
      style={inputStyle}
    />
  );
}

function TextareaInput({ value, onChange, placeholder, rows = 3, id, invalid, describedBy }: { value?: any; onChange?: (...args: any[]) => any; placeholder?: any; rows?: number; id?: any; invalid?: any; describedBy?: any }) {
  return (
    <textarea
      id={id} aria-invalid={invalid || undefined} aria-describedby={describedBy}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
    />
  );
}

function DateTimeInput({ value, onChange, id, invalid, describedBy }: { value?: any; onChange?: (...args: any[]) => any; id?: any; invalid?: any; describedBy?: any }) {
  return (
    <input
      id={id} aria-invalid={invalid || undefined} aria-describedby={describedBy}
      type="datetime-local"
      value={value}
      onChange={e => onChange(e.target.value)}
      style={inputStyle}
    />
  );
}

function NumberInput({ value, onChange, min = 1, max = 9999, id, invalid, describedBy, ariaLabel = '인원', allowEmpty = false }: { value?: any; onChange?: (...args: any[]) => any; min?: number; max?: number; id?: any; invalid?: any; describedBy?: any; ariaLabel?: string; allowEmpty?: boolean }) {
  // ④ 스테퍼 — − 8명 + (가운데 칸은 직접 적기도 됨)
  return (
    <Stepper id={id} value={value} onChange={onChange} min={min} max={max} unit="명" ariaLabel={ariaLabel}
      allowEmpty={allowEmpty} invalid={invalid} describedBy={describedBy} />
  );
}

/* ── GatheringFormPage ─────────────────────────────────── */
export default function GatheringFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);
  const [searchParams] = useSearchParams();
  const routerLocation = useLocation();

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, any>>({});
  const [apiError, setApiError] = useState(routerLocation.state?.pollError || '');

  // 출사 스팟 + 배지 + 장소 투표 (ANALYSIS_chulsa P1)
  const [beginnerFriendly, setBeginnerFriendly] = useState(false);
  const [portraitConsentRule, setPortraitConsentRule] = useState(true);
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollOptions, setPollOptions] = useState<{ label: string; spotId?: number | null; spotName?: string }[]>([{ label: '' }, { label: '' }]);   // [{ label, spotId? }]
  const [pollLocked, setPollLocked] = useState(false);  // 이미 표가 있으면 후보를 바꿀 수 없다
  const [hadPoll, setHadPoll] = useState(false);
  const initialPollRef = useRef('[]');   // 바뀌었을 때만 저장(마감된 모임 수정 시 불필요한 400 방지)

  // 모임 종류 — 공연·전시면 예매 정보(PLANNING_gathering-performance-ticket.md). 예매처 접속·자동 선택은 하지 않는다
  const [category, setCategory] = useState<'OUTING' | 'PERFORMANCE'>(searchParams.get('category') === 'PERFORMANCE' ? 'PERFORMANCE' : 'OUTING');
  const [ticketVendor, setTicketVendor] = useState('');
  const [ticketUrl, setTicketUrl] = useState('');
  const [vendorEditing, setVendorEditing] = useState(false);
  // 링크를 붙이면 예매처를 알아서 채운다 — 직접 고친 이름은 덮어쓰지 않는다
  const onTicketUrl = (v: string) => {
    const prevAuto = vendorFromUrl(ticketUrl);
    const nextAuto = vendorFromUrl(v);
    setTicketUrl(v);
    if (!vendorEditing && (!ticketVendor || ticketVendor === prevAuto)) setTicketVendor(nextAuto || '');
  };
  const [phases, setPhases] = useState<{ name: string; opensAt: string }[]>([{ name: '일반 예매', opensAt: '' }]);
  const perf = category === 'PERFORMANCE';
  // 새 출사 모임은 "30초 출사" 4칸이 먼저 — 나머지 칸은 "더 적기"를 열어야 보인다
  const quick = !isEdit && !perf;
  const [moreOpen, setMoreOpen] = useState(false);

  // 폼 상태
  const [form, setForm] = useState({
    title: '',
    description: '',
    detailDescription: '',
    location: '',
    locationIntro: '',
    startDateTime: '',
    endDateTime: '',
    recruitmentEndDateTime: '',
    maxParticipants: '8',
    minParticipants: '',
    fee: '',
    shootTheme: '',
    preparationNote: '',
    thumbnailUrl: '',
    referenceImageUrl: '',
    hashtags: '',
  });

  // 수정 시 기존 데이터 로드
  useEffect(() => {
    if (!isEdit) return;
    gatheringApi.getDetail(id)
      .then(data => {
        const g = data;
        setForm({
          title: g.title || '',
          description: g.description || '',
          detailDescription: g.detailDescription || '',
          location: g.location || '',
          locationIntro: g.locationIntro || '',
          startDateTime: toInputValue(g.startDateTime),
          endDateTime: toInputValue(g.endDateTime),
          recruitmentEndDateTime: toInputValue(g.recruitmentEndDateTime),
          maxParticipants: String(g.maxParticipants || '8'),
          minParticipants: g.minParticipants ? String(g.minParticipants) : '',
          fee: g.fee || '',
          shootTheme: g.shootTheme || '',
          preparationNote: g.preparationNote || '',
          thumbnailUrl: g.thumbnailUrl || '',
          referenceImageUrl: g.referenceImageUrl || '',
          hashtags: g.hashtags || '',
        });
        setCategory(g.category === 'PERFORMANCE' ? 'PERFORMANCE' : 'OUTING');
        setTicketVendor(g.ticketVendor || '');
        setTicketUrl(g.ticketUrl || '');
        if (g.category === 'PERFORMANCE') setPhases((g.ticketPhases || []).map(p => ({ name: p.name, opensAt: toInputValue(p.opensAt) })));
        setBeginnerFriendly(!!g.beginnerFriendly);
        setPortraitConsentRule(!!g.portraitConsentRule);
        return gatheringApi.getPlacePoll(id).then(poll => {
          if (poll.options.length) {
            setPollEnabled(true); setHadPoll(true);
            setPollOptions(poll.options.map(o => ({ label: o.label, spotId: o.spotId })));
            initialPollRef.current = JSON.stringify(poll.options.map(o => ({ label: o.label, spotId: o.spotId || null })));
            setPollLocked(poll.totalVotes > 0);
          }
        }).catch(() => {});
      })
      .catch(() => setApiError('모임 정보를 불러오지 못했습니다.'))
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  // 같은 모임 다시 열기(해피, PLANNING_gathering-helper.md) — /gatherings/new?from={id}
  // 내가 만든 모임만 내용을 옮긴다. 날짜·시간·예매 일정은 새로 고르게 비워 둔다
  const me = useAuthStore((s: any) => s.user);
  const fromId = !isEdit ? searchParams.get('from') : null;
  const [copiedFrom, setCopiedFrom] = useState('');
  // 다음 출사 날짜 투표에서 "이 날로 열기" — ?from={id}&dateOption={후보 id}. 만들면 그 날 가능한 사람에게 먼저 알린다
  const dateOptionId = fromId ? Number(searchParams.get('dateOption')) || null : null;
  const [pickedDate, setPickedDate] = useState<{ id: number; available: number } | null>(null);
  useEffect(() => {
    if (!fromId || !me?.id) return;
    let alive = true;
    gatheringApi.getDetail(fromId)
      .then((g: any) => {
        if (!alive || !g || g.createdBy !== me.id) return;
        setForm(prev => ({
          ...prev,
          title: g.title || '',
          description: g.description || '',
          detailDescription: g.detailDescription || '',
          location: g.location || '',
          locationIntro: g.locationIntro || '',
          maxParticipants: String(g.maxParticipants || prev.maxParticipants),
          minParticipants: g.minParticipants ? String(g.minParticipants) : '',
          fee: g.fee || '',
          shootTheme: g.shootTheme || '',
          preparationNote: g.preparationNote || '',
          thumbnailUrl: g.thumbnailUrl || '',
          referenceImageUrl: g.referenceImageUrl || '',
          hashtags: g.hashtags || '',
        }));
        setCategory(g.category === 'PERFORMANCE' ? 'PERFORMANCE' : 'OUTING');
        if (g.category === 'PERFORMANCE') { setTicketVendor(g.ticketVendor || ''); setTicketUrl(g.ticketUrl || ''); }
        setBeginnerFriendly(!!g.beginnerFriendly);
        setPortraitConsentRule(g.portraitConsentRule !== false);
        setMoreOpen(true);
        setCopiedFrom(g.title || '지난 모임');
        if (dateOptionId) {
          gatheringApi.getDatePoll(fromId).then((poll) => {
            const o = poll.options.find((x) => x.id === dateOptionId);
            const times = o && formTimesFor(o.startsAt, g.startDateTime, g.endDateTime, new Date());
            if (!alive || !o || !times) return;
            setForm(prev => ({ ...prev, ...times }));
            setPickedDate({ id: o.id, available: o.available });
          }).catch(() => {});
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [fromId, me?.id]);

  // 로그인 전 첫 화면 "출사 초대장"으로 들어온 경우 — /gatherings/new?invite=night.sat (DESIGN_PROMPT_guest-invite.md)
  const invite = !isEdit && !fromId ? parseInvite(searchParams.get('invite')) : null;
  const [fromInvite, setFromInvite] = useState(false);
  useEffect(() => {
    if (!invite) return;
    setForm(prev => ({ ...prev, ...inviteToForm(invite.what, invite.when) }));
    setBeginnerFriendly(true);
    setFromInvite(true);   // 30초 출사 4칸만 보이게 — 제목·소개 등은 '더 적기' 안에 채워져 있다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invite?.what.key, invite?.when.key]);

  const setField = (key) => (val) => setForm(prev => ({ ...prev, [key]: val }));


  /* ── 유효성 검사 ──────────────────────────────────── */
  function validate() {
    const errs: Record<string, any> = {};
    if (!quick && !form.title.trim()) errs.title = '모임 제목을 입력해주세요.';
    if (!form.location.trim()) errs.location = '장소를 입력해주세요.';
    const maxP = parseInt(form.maxParticipants, 10);
    if (!form.maxParticipants || isNaN(maxP) || maxP < 1) {
      errs.maxParticipants = '최대 참여 인원은 1명 이상이어야 합니다.';
    }
    if (form.minParticipants !== '') {
      const minP = parseInt(form.minParticipants, 10);
      if (isNaN(minP) || minP < 1) errs.minParticipants = '최소 인원은 1명 이상이어야 합니다.';
      else if (!isNaN(maxP) && minP > maxP) errs.minParticipants = '최소 인원은 최대 참여 인원보다 클 수 없어요.';
    }
    if (!form.startDateTime) errs.startDateTime = '시작 일시를 입력해주세요.';
    else if (quick && new Date(form.startDateTime) <= new Date()) errs.startDateTime = '지금보다 뒤의 시간을 골라 주세요.';
    // 30초 출사에선 종료·모집 마감을 비워 두면 알아서 채운다
    if (!quick && !form.endDateTime) errs.endDateTime = '종료 일시를 입력해주세요.';
    if (!quick && !form.recruitmentEndDateTime) errs.recruitmentEndDateTime = '모집 마감 일시를 입력해주세요.';

    if (form.startDateTime && form.endDateTime) {
      if (new Date(form.startDateTime) >= new Date(form.endDateTime)) {
        errs.endDateTime = '종료 일시는 시작 일시보다 늦어야 합니다.';
      }
    }
    if (form.recruitmentEndDateTime && form.startDateTime) {
      if (new Date(form.recruitmentEndDateTime) >= new Date(form.startDateTime)) {
        errs.recruitmentEndDateTime = '모집 마감 일시는 시작 일시보다 앞서야 합니다.';
      }
    }
    if (perf) {
      const u = ticketUrl.trim();
      if (u && !/^https?:\/\/\S+$/i.test(u)) errs.ticketUrl = '예매 링크는 http:// 또는 https:// 로 시작해야 해요.';
      phases.forEach((ph, i) => {
        if (!ph.name.trim() && !ph.opensAt) return;
        if (!ph.name.trim()) errs[`phase${i}`] = '단계 이름을 적어 주세요.';
        else if (!ph.opensAt) errs[`phase${i}`] = '오픈 시각을 적어 주세요.';
        else if (form.startDateTime && new Date(ph.opensAt) >= new Date(form.startDateTime)) errs[`phase${i}`] = '오픈 시각은 시작 일시보다 앞서야 해요.';
      });
    }
    if (!perf && pollEnabled && !pollLocked && (!quick || moreOpen)) {
      const filled = pollOptions.filter(o => o.label.trim() || o.spotId);
      if (filled.length < 2 || filled.length > 5) errs.poll = '장소 후보는 2~5개를 채워 주세요.';
    }
    return errs;
  }

  /* ── 제출 ─────────────────────────────────────────── */
  async function handleSubmit(e) {
    e.preventDefault();
    setApiError('');
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      shakeFirstInvalid(e.currentTarget);
      // 접힌 칸에 오류가 있으면 펼쳐서 보이게
      if (quick && !moreOpen && Object.keys(errs).some(k => !['location', 'startDateTime', 'maxParticipants'].includes(k))) setMoreOpen(true);
      return;
    }

    const auto = quick ? quickDefaults(form.startDateTime, form.location) : null;
    const endDateTime = form.endDateTime || auto?.endDateTime || '';
    const recruitmentEndDateTime = form.recruitmentEndDateTime || auto?.recruitmentEndDateTime || '';

    const payload = {
      title: form.title.trim() || auto?.title || '',
      description: form.description.trim() || undefined,
      detailDescription: form.detailDescription.trim() || undefined,
      location: form.location.trim(),
      locationIntro: form.locationIntro.trim() || undefined,
      startDateTime: toApiValue(form.startDateTime),
      endDateTime: toApiValue(endDateTime),
      recruitmentEndDateTime: toApiValue(recruitmentEndDateTime),
      maxParticipants: parseInt(form.maxParticipants, 10),
      // 비워 두면 제한 없음 — 수정에서 0 = 최소 인원 해제
      minParticipants: form.minParticipants !== '' ? parseInt(form.minParticipants, 10) : (isEdit ? 0 : undefined),
      fee: form.fee.trim() || undefined,
      shootTheme: form.shootTheme.trim() || undefined,
      preparationNote: form.preparationNote.trim() || undefined,
      thumbnailUrl: form.thumbnailUrl.trim() || undefined,
      referenceImageUrl: form.referenceImageUrl.trim() || undefined,
      hashtags: form.hashtags.trim() || undefined,
      beginnerFriendly: perf ? false : beginnerFriendly,
      portraitConsentRule: perf ? false : portraitConsentRule,
      category,
      ...(perf ? {
        ticketVendor: ticketVendor.trim(),
        ticketUrl: ticketUrl.trim(),
        // 빈 줄은 빼고 보낸다 — 보낸 목록으로 통째로 바뀐다
        ticketPhases: phases.filter(ph => ph.name.trim() && ph.opensAt).map(ph => ({ name: ph.name.trim(), opensAt: toApiValue(ph.opensAt) })),
      } : {}),
    };

    setSaving(true);
    try {
      let result;
      if (isEdit) {
        result = await gatheringApi.update(id, payload);
      } else {
        result = await gatheringApi.create(payload);
      }
      const newId = result?.id || result?.data?.id || id;
      // 장소 투표는 모임 저장 뒤 따로 저장한다 — 실패하면 수정 화면에서 다시 시도할 수 있게 남긴다
      const opts = pollEnabled && !perf && (!quick || moreOpen)
        ? pollOptions.filter(o => o.label.trim() || o.spotId).map(o => ({ label: o.label.trim(), spotId: o.spotId || null }))
        : [];
      if (newId && !pollLocked && (pollEnabled || hadPoll) && JSON.stringify(opts) !== initialPollRef.current) {
        try {
          await gatheringApi.setPlacePoll(newId, opts);
        } catch (pollErr) {
          const msg = `모임은 저장됐지만 장소 투표를 저장하지 못했어요: ${apiErrorMessage(pollErr, '잠시 후 다시 시도해 주세요.')}`;
          if (isEdit) { setApiError(msg); return; }
          navigate(`/gatherings/${newId}/edit`, { replace: true, state: { pollError: msg } });
          return;
        }
      }
      if (!isEdit && newId && fromId && pickedDate) {
        try {
          const r = await gatheringApi.openFromDatePoll(fromId, pickedDate.id, Number(newId));
          if (r.notified) toast(`그 날 가능하다고 한 ${r.notified}명에게 먼저 알렸어요.`, { kind: 'success' });
        } catch { /* 모임은 만들어졌다 — 알림만 못 보냄 */ }
      }
      navigate(newId ? `/gatherings/${newId}` : '/gatherings');
    } catch (err) {
      const msg = apiErrorMessage(err, '저장 중 오류가 발생했습니다.');
      setApiError(msg);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: COLORS.textMuted, fontSize: 14 }}>불러오는 중...</div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: 'var(--app-vh)', background: COLORS.bg, paddingBottom: 80 }}>
      <style>{GFORM_LAYOUT_CSS}</style>
      <div className="gform-container" style={{ margin: '0 auto', padding: '24px 20px' }}>

        {/* 뒤로가기 + 제목 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <button
            onClick={() => navigate(-1)}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              fontSize: 20, color: COLORS.textSecondary, width: 40, height: 40, marginLeft: -8, lineHeight: 1,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10,
            }}
            aria-label="뒤로가기"
          >
            ←
          </button>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: COLORS.text }}>
            {isEdit ? '모임 수정' : quick ? '30초 출사 만들기' : '새 모임 만들기'}
          </h1>
        </div>

        {/* API 에러 */}
        {apiError && (
          <div style={{
            padding: '12px 16px', borderRadius: 10,
            background: COLORS.dangerTonal, color: COLORS.dangerText,
            fontSize: 14, marginBottom: 20,
          }}>
            {apiError}
          </div>
        )}

        {fromInvite && !copiedFrom && (
          <div role="status" style={{
            padding: '12px 16px', borderRadius: 12, background: COLORS.fill, color: COLORS.text,
            fontSize: 14, lineHeight: 1.5, marginBottom: 20,
          }}>
            초대장 내용을 채워 뒀어요. 장소와 시간만 확인하고 열면 돼요.
          </div>
        )}

        {copiedFrom && (
          <div role="status" style={{
            padding: '12px 16px', borderRadius: 12, background: COLORS.fill, color: COLORS.text,
            fontSize: 14, lineHeight: 1.5, marginBottom: 20,
          }}>
            {pickedDate
              ? `‘${copiedFrom}’ 내용과 투표로 고른 날짜를 넣어 뒀어요. 만들면 그 날 가능하다고 한 ${pickedDate.available}명에게 먼저 알려요.`
              : `‘${copiedFrom}’ 내용을 옮겨 왔어요. 날짜와 시간만 새로 골라 주세요.`}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <SegmentedControl ariaLabel="모임 종류" value={category} onChange={(v) => setCategory(v as typeof category)}
            options={[{ value: 'OUTING', label: '출사' }, { value: 'PERFORMANCE', label: '공연·전시' }]}
            style={{ marginBottom: 20, maxWidth: 360 }} />
          {perf && !isEdit && (
            <NoticePastePanel onApply={(n) => {
              const before = { form: { ...form }, ticketUrl, ticketVendor, phases: phases.map(p => ({ ...p })) };
              const nowLocal = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16);
              const r = applyNotice({
                title: form.title, location: form.location, startDateTime: form.startDateTime,
                endDateTime: form.endDateTime, recruitmentEndDateTime: form.recruitmentEndDateTime,
                ticketUrl, ticketVendor, phases,
              }, n, nowLocal);
              setForm(prev => ({ ...prev, ...r.form }));
              setTicketUrl(r.ticketUrl);
              setTicketVendor(r.ticketVendor);
              setPhases(r.phases);
              toast(r.filled.length ? `공지로 채웠어요: ${r.filled.join(', ')}` : '공지에서 채울 값을 못 찾았어요', {
                kind: r.filled.length ? 'success' : 'info',
                action: r.filled.length ? { label: '되돌리기', onClick: () => {
                  setForm(before.form); setTicketUrl(before.ticketUrl); setTicketVendor(before.ticketVendor); setPhases(before.phases);
                } } : undefined,
              });
            }} />
          )}
          {quick && (
            <QuickCard
              form={form} setField={setField} errors={errors}
            />
          )}
          {quick && (
            <button type="button" className="gform-more-btn" aria-expanded={moreOpen} aria-controls="gform-more"
              onClick={() => setMoreOpen(o => !o)}>
              {moreOpen ? '− 접기' : '＋ 더 적기'}
              <span style={{ fontWeight: 500, color: COLORS.textMuted }}> · 제목·소개·참가비·준비물·장소 투표·이미지</span>
            </button>
          )}
          {(!quick || moreOpen) && (
          <div className="gform-columns" id="gform-more">

            {/* 좌: 기본 정보 */}
            <div className="gform-left">
              <SectionCard title="기본 정보">
                <Field label="모임 제목" required={!quick} error={errors.title}>
                  <TextInput value={form.title} onChange={setField('title')} placeholder={quick && form.location.trim() ? `비워 두면 "${form.location.trim()} 출사"` : '모임 제목을 입력하세요'} />
                </Field>
                <AiSuggestPanel
                  title={form.title} category={category}
                  current={{ description: form.description, detailDescription: form.detailDescription, shootTheme: form.shootTheme, preparationNote: form.preparationNote, hashtags: form.hashtags }}
                  onApply={next => setForm(prev => ({ ...prev, ...next }))}
                />
                <Field label="모임 소개">
                  <TextareaInput value={form.description} onChange={setField('description')} placeholder="모임을 소개해주세요" rows={3} />
                </Field>
                <Field label="모임 상세 설명">
                  <TextareaInput value={form.detailDescription} onChange={setField('detailDescription')} placeholder="자세한 진행 방식, 준비물 등을 알려주세요" rows={4} />
                </Field>
                <Field label="촬영 테마">
                  <TextInput value={form.shootTheme} onChange={setField('shootTheme')} placeholder="예: 도심 야경, 자연 인물, 패션" />
                </Field>
              </SectionCard>
            </div>

            {/* 우: 장소·일정·참여 정보·이미지 */}
            <div className="gform-right">
              {perf && (
                /* 2026-12-04 사용자 요청 "예매 정보가 너무 길어" — 예매처는 링크 주소에서 알아내고(모르는 곳만 직접 입력),
                   단계 이름은 고르기, 한 단계 = 한 줄, 안내는 한 줄로 줄였다. */
                <SectionCard title="예매 정보">
                  <Field label="예매 링크 (선택)" error={errors.ticketUrl}>
                    <TextInput value={ticketUrl} onChange={onTicketUrl} placeholder="예매 페이지 주소를 붙여넣어 주세요" />
                    {(vendorFromUrl(ticketUrl) && !vendorEditing) ? (
                      <span style={{ fontSize: 12, color: COLORS.textMuted }}>
                        예매처: {ticketVendor || vendorFromUrl(ticketUrl)}{' · '}
                        <button type="button" onClick={() => setVendorEditing(true)}
                          style={{ border: 'none', background: 'none', padding: 0, fontSize: 12, color: COLORS.textSecondary, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit' }}>바꾸기</button>
                      </span>
                    ) : (ticketUrl.trim() || ticketVendor || vendorEditing) ? (
                      <input aria-label="예매처" value={ticketVendor} maxLength={50} placeholder="예매처 이름 (예: 멜론티켓)"
                        onChange={e => setTicketVendor(e.target.value)} style={{ ...inputStyle, marginTop: 6 }} />
                    ) : null}
                  </Field>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary }}>예매 오픈</span>
                    {phases.map((ph, i) => (
                      <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: phases.length > 1 ? '104px minmax(0,1fr) 36px' : '104px minmax(0,1fr)', gap: 6, alignItems: 'center' }}>
                          <select aria-label={`예매 단계 ${i + 1} 이름`} value={ph.name}
                            onChange={e => setPhases(prev => prev.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                            style={{ ...inputStyle, padding: '10px 8px' }}>
                            {[...PHASE_NAMES, ...(ph.name && !PHASE_NAMES.includes(ph.name) ? [ph.name] : [])].map(n => <option key={n} value={n}>{n}</option>)}
                          </select>
                          <input aria-label={`예매 단계 ${i + 1} 오픈 시각`} type="datetime-local" value={ph.opensAt}
                            onChange={e => setPhases(prev => prev.map((x, j) => (j === i ? { ...x, opensAt: e.target.value } : x)))}
                            style={{ ...inputStyle, padding: '10px 8px', minWidth: 0 }} />
                          {phases.length > 1 && (
                            <button type="button" className="gform-chip-btn" aria-label={`예매 단계 ${i + 1} 빼기`} style={{ padding: 0, height: 40 }}
                              onClick={() => setPhases(prev => prev.filter((_, j) => j !== i))}>✕</button>
                          )}
                        </div>
                        {errors[`phase${i}`] && <span role="alert" style={{ fontSize: 12, color: COLORS.dangerText }}>{errors[`phase${i}`]}</span>}
                      </div>
                    ))}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      {phases.length < 4 && (
                        <button type="button" className="gform-chip-btn"
                          onClick={() => setPhases(prev => [...prev, { name: PHASE_NAMES.find(n => !prev.some(q => q.name === n)) || '추가 예매', opensAt: '' }])}>＋ 단계</button>
                      )}
                      <span style={{ fontSize: 12, color: COLORS.textMuted }}>한국 시간 · 하루 전·1시간 전·10분 전 알림</span>
                    </div>
                  </div>
                </SectionCard>
              )}

              <SectionCard title={perf ? '공연장' : '장소'}>
                {!quick && <Field label={perf ? '공연장' : '장소'} required error={errors.location}>
                  <TextInput value={form.location} onChange={setField('location')} placeholder={perf ? '예: 고척스카이돔' : '예: 서울 홍대 걷고 싶은 거리'} />
                </Field>}
                <Field label="장소 소개">
                  <TextareaInput value={form.locationIntro} onChange={setField('locationIntro')} placeholder="장소의 특징이나 접근 방법을 알려주세요" rows={2} />
                </Field>
                {!perf && <div style={{ borderTop: `1px solid ${COLORS.borderLight}`, paddingTop: 14 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, color: COLORS.text, cursor: pollLocked ? 'default' : 'pointer' }}>
                    <input type="checkbox" checked={pollEnabled} disabled={pollLocked} onChange={e => setPollEnabled(e.target.checked)} style={{ width: 18, height: 18 }} />
                    장소 투표 열기
                  </label>
                  <p style={{ margin: '4px 0 0 26px', fontSize: 12, color: COLORS.textMuted }}>
                    참여 신청한 사람이 후보 중에서 골라요. 모집이 마감되면 표를 가장 많이 받은 곳이 장소가 돼요.
                  </p>
                  {pollEnabled && (
                    <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
                      {pollLocked && <div role="status" style={{ fontSize: 13, color: COLORS.textSecondary }}>이미 투표가 시작돼 후보를 바꿀 수 없어요.</div>}
                      {pollOptions.map((o, i) => (
                        <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <span aria-hidden="true" style={{ width: 20, fontSize: 13, color: COLORS.textMuted }}>{o.spotId ? '📍' : `${i + 1}.`}</span>
                          <input aria-label={`장소 후보 ${i + 1}`} value={o.label} disabled={pollLocked} maxLength={100}
                            onChange={e => setPollOptions(prev => prev.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                            placeholder="예: 응봉산 팔각정" style={{ ...inputStyle, flex: 1 }} />
                          {!pollLocked && pollOptions.length > 2 && (
                            <button type="button" className="gform-chip-btn" aria-label={`후보 ${i + 1} 빼기`}
                              onClick={() => setPollOptions(prev => prev.filter((_, j) => j !== i))}>✕</button>
                          )}
                        </div>
                      ))}
                      {!pollLocked && pollOptions.length < 5 && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button type="button" className="gform-chip-btn" onClick={() => setPollOptions(prev => [...prev, { label: '' }])}>＋ 후보 추가</button>
                        </div>
                      )}
                      {errors.poll && <span role="alert" style={{ fontSize: 12, color: COLORS.dangerText }}>{errors.poll}</span>}
                    </div>
                  )}
                </div>}
              </SectionCard>

              <SectionCard title="일정">
                {!quick && <Field label="시작 일시" required error={errors.startDateTime}>
                  <DateTimeInput value={form.startDateTime} onChange={setField('startDateTime')} />
                </Field>}
                <Field label="종료 일시" required={!quick} error={errors.endDateTime}>
                  <DateTimeInput value={form.endDateTime} onChange={setField('endDateTime')} />
                  {quick && <span style={{ fontSize: 12, color: COLORS.textMuted }}>비워 두면 시작 2시간 뒤</span>}
                </Field>
                <Field label="모집 마감 일시" required={!quick} error={errors.recruitmentEndDateTime}>
                  <DateTimeInput value={form.recruitmentEndDateTime} onChange={setField('recruitmentEndDateTime')} />
                  <span style={{ fontSize: 12, color: COLORS.textMuted }}>{quick ? '비워 두면 시작 1시간 전' : '시작 일시 이전이어야 합니다'}</span>
                </Field>
              </SectionCard>

              <SectionCard title="참여 정보">
                {!quick && <Field label="최대 참여 인원" required error={errors.maxParticipants}>
                  <NumberInput value={form.maxParticipants} onChange={setField('maxParticipants')} min={1} max={500} ariaLabel="최대 참여 인원" />
                </Field>}
                <Field label="최소 인원 (선택)" error={errors.minParticipants}>
                  <NumberInput value={form.minParticipants} onChange={setField('minParticipants')} min={1} max={parseInt(form.maxParticipants, 10) || 500} ariaLabel="최소 인원" allowEmpty />
                  <span style={{ fontSize: 12, color: COLORS.textMuted }}>모집이 끝났을 때 이보다 적으면 알려드려요. 비워 두면 제한 없음</span>
                </Field>
                <div style={{ background: COLORS.bg, borderRadius: 12, padding: '12px 14px', fontSize: 13, color: COLORS.textSecondary, lineHeight: 1.7 }}>
                  <div style={{ fontWeight: 700, color: COLORS.text, marginBottom: 4 }}>🔔 자동으로 보내는 알림</div>
                  <div>· 나에게: 정원이 다 찼을 때, 모집 마감 24시간 전(현재 인원), 마감 때 최소 인원 미달</div>
                  <div>· 참여자에게: 시작 전날과 2시간 전에 시간·장소·준비물</div>
                  {perf && <div>· 참여자와 나에게: 예매 오픈 하루 전·1시간 전·10분 전</div>}
                  <div>· 나를 팔로우한 사람에게: 모임을 열었을 때</div>
                </div>
                <Field label="참가비">
                  <TextInput value={form.fee} onChange={setField('fee')} placeholder="예: 무료, 5,000원" />
                </Field>
                <Field label="준비 안내">
                  <TextareaInput value={form.preparationNote} onChange={setField('preparationNote')} placeholder="참가자가 준비해야 할 사항을 알려주세요" rows={2} />
                </Field>
                {!perf && <>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: COLORS.text, cursor: 'pointer' }}>
                  <input type="checkbox" checked={beginnerFriendly} onChange={e => setBeginnerFriendly(e.target.checked)} style={{ width: 18, height: 18 }} />
                  초보 환영
                </label>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 14, color: COLORS.text, cursor: 'pointer' }}>
                  <input type="checkbox" checked={portraitConsentRule} onChange={e => setPortraitConsentRule(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1 }} />
                  <span>인물 촬영 동의 안내 표시<br /><span style={{ fontSize: 12, color: COLORS.textMuted }}>"사람을 찍을 땐 먼저 동의를 받아 주세요" 문구가 모임에 고정돼요</span></span>
                </label>
                </>}
              </SectionCard>

              <SectionCard title="이미지">
                {!quick && <Field label="대표 사진">
                  <PhotoPick value={form.thumbnailUrl} onChange={setField('thumbnailUrl')} />
                </Field>}
                <Field label="참고 이미지 URL">
                  <TextInput value={form.referenceImageUrl} onChange={setField('referenceImageUrl')} placeholder="https://..." />
                </Field>
                <Field label="해시태그">
                  <TextInput value={form.hashtags} onChange={setField('hashtags')} placeholder="#서울촬영 #인물사진 #주말모임" />
                </Field>
              </SectionCard>
            </div>
          </div>
          )}


          {/* 저장 버튼 */}
          <div style={{ marginTop: 20 }}>
            <SubmitButton saving={saving} isEdit={isEdit} />
          </div>
        </form>
      </div>
    </div>
  );
}

function SectionCard({ title, children }: { title?: any; children?: React.ReactNode }) {
  return (
    <div style={{
      background: COLORS.surface,
      border: `1px solid ${COLORS.border}`,
      borderRadius: 16, padding: '20px 20px 16px',
    }}>
      <h3 style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 700, color: COLORS.textSecondary, letterSpacing: '0.02em' }}>
        {title}
      </h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {children}
      </div>
    </div>
  );
}

function SubmitButton({ saving, isEdit }: { saving?: any; isEdit?: any }) {
  // ⑥ 로딩 버튼 — 공통 Button의 회전 표시
  return (
    <Button type="submit" size="lg" fullWidth loading={saving}>
      {saving ? '저장 중' : (isEdit ? '수정 완료' : '모임 만들기')}
    </Button>
  );
}

/* 30초 출사 — 어디서·언제·몇 명·사진 */
function QuickCard({ form, setField, errors }: { form: any; setField: (k: string) => (v: any) => void; errors: Record<string, any> }) {
  const maxNum = parseInt(form.maxParticipants, 10);
  return (
    <SectionCard title="어디서, 언제, 몇 명이서 찍을까요?">
      <Field label="어디서" required error={errors.location}>
        <TextInput value={form.location} onChange={setField('location')} placeholder="예: 서울숲, 성수동 골목" />
      </Field>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Field label="언제" required error={errors.startDateTime}>
          <DateTimeInput value={form.startDateTime} onChange={setField('startDateTime')} />
        </Field>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {QUICK_WHEN.map(w => {
            const v = nextWeekday(w.day, w.hour);
            return (
              <button key={w.label} type="button" className="gform-chip-btn" aria-pressed={form.startDateTime === v}
                onClick={() => setField('startDateTime')(v)}>{w.label}</button>
            );
          })}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span id="quick-people" style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary }}>몇 명<span style={{ color: COLORS.dangerText, marginLeft: 2 }}>*</span></span>
        <div role="group" aria-labelledby="quick-people" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {QUICK_PEOPLE.map(n => (
            <button key={n} type="button" className="gform-chip-btn" aria-pressed={maxNum === n}
              onClick={() => setField('maxParticipants')(String(n))}>{n}명</button>
          ))}
          <Stepper value={form.maxParticipants} onChange={setField('maxParticipants')} min={1} max={500} unit="명" ariaLabel="몇 명 직접 정하기"
            invalid={!!errors.maxParticipants} />
        </div>
        {errors.maxParticipants && <span role="alert" style={{ fontSize: 12, color: COLORS.dangerText }}>{errors.maxParticipants}</span>}
      </div>
      <Field label="사진 한 장 (선택)">
        <PhotoPick value={form.thumbnailUrl} onChange={setField('thumbnailUrl')} />
      </Field>
      <p style={{ margin: 0, fontSize: 12, color: COLORS.textMuted, lineHeight: 1.6 }}>
        제목은 "{form.location.trim() || '장소'} 출사", 끝나는 시간은 2시간 뒤, 모집 마감은 1시간 전으로 알아서 정해요.
      </p>
    </SectionCard>
  );
}

/* 사진 고르기 — 주소(URL)를 적는 대신 사진첩에서 한 장 */
function PhotoPick({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(''); setBusy(true);
    try {
      onChange(await uploadImage(file, 'gatherings'));
    } catch (ex: any) {
      setErr(apiErrorMessage(ex, '사진을 올리지 못했어요. 다시 골라 주세요.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      {value && <img src={value} alt="고른 사진" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 10, border: `1px solid ${COLORS.border}` }} />}
      <button type="button" className="gform-chip-btn" style={{ height: 44 }} disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? '올리는 중…' : value ? '다른 사진' : '사진 고르기'}
      </button>
      {value && !busy && (
        <button type="button" className="gform-chip-btn" style={{ height: 44 }} onClick={() => onChange('')}>빼기</button>
      )}
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={onFile} />
      {err && <span role="alert" style={{ width: '100%', fontSize: 12, color: COLORS.dangerText }}>{err}</span>}
    </div>
  );
}

// Field가 label을 연결해 주는 입력 컴포넌트들
const LABELLABLE = [TextInput, TextareaInput, DateTimeInput, NumberInput];
