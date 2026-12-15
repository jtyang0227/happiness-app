import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AgentBoard, AgentConfirm, HelperAskResult, HelperNudgePreview, HelperSignalKind, HelperSignals } from '@happiness/api-contract';
import { gatheringApi } from '../src/api/gatheringApi';
import { followApi } from '../src/api/followApi';
import { COLORS } from '../constants/colors';
import { FONT, RADIUS, SPACING } from '../constants/layout';
import { WEB_ORIGIN } from '../constants/config';
import { HelperCard, HelperRole, helperCards } from '../utils/helperCards';
import { apiErrorMessage } from '../utils/errorMessage';

/**
 * 모임 속 도우미 "해피" — 웹 HelperPanel과 같은 카드 규칙(utils/helperCards).
 * 알림을 보내는 일은 모임장이 확인 창에서 눌러야 하고, 모임장 전용 화면(참여자 관리·다시 열기)은 웹으로 연다.
 */
type Props = { gathering: any; role: HelperRole; user: { id: number } | null };

const errMsg = (e: any, fallback: string) => apiErrorMessage(e, fallback);
const SIGNAL_CARDS = new Set(['SOON', 'LIVE', 'ENDED_MEMBER', 'ENDED_CREATOR']);
const openWeb = (path: string) => Linking.openURL(`${WEB_ORIGIN}${path}`).catch(() => Alert.alert('알림', '브라우저를 열지 못했어요.'));

/** "민지, 준호, 서연 외 2명" */
function namesLabel(names: string[], count: number) {
  const shown = names.slice(0, 3).join(', ');
  const rest = count - Math.min(names.length, 3);
  return rest > 0 ? `${shown}${shown ? ' ' : ''}외 ${rest}명` : shown;
}

export default function HelperSection({ gathering, role, user }: Props) {
  // 해피에게 맡긴 모임이면 "더 모으기"·"다시 열기" 카드는 진행표의 확인 카드가 대신한다
  const [agentOn, setAgentOn] = useState(false);
  const cards = helperCards(gathering, role).filter((c) => !(agentOn && (c.kind === 'NUDGE' || c.kind === 'ENDED_CREATOR')));
  const needsSignals = !!user && cards.some((c) => SIGNAL_CARDS.has(c.kind));
  const [signals, setSignals] = useState<HelperSignals | null>(null);
  useEffect(() => {
    if (!needsSignals) return undefined;
    let alive = true;
    gatheringApi.getHelperSignals(gathering.id).then((s) => { if (alive) setSignals(s); }).catch(() => {});
    return () => { alive = false; };
  }, [needsSignals, gathering.id]);

  if (!user || role === 'NONE') return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={styles.avatar}><Text style={styles.avatarText}>해</Text></View>
        <Text style={styles.headTitle} accessibilityRole="header">해피 <Text style={styles.headSub}>· 모임 도우미</Text></Text>
      </View>
      {role === 'CREATOR' ? <AgentSection gatheringId={gathering.id} onEntrusted={setAgentOn} /> : null}
      {cards.map((c) => (
        <View key={c.kind} style={styles.card}>
          <CardBody card={c} gathering={gathering} user={user} role={role} signals={signals} onSignals={setSignals} />
        </View>
      ))}
      <ShareTextButton gatheringId={gathering.id} />
      <AskBox gatheringId={gathering.id} />
    </View>
  );
}

/** 해피 진행표 요약 — 확인 카드·멈추기만. 맡기기·자동 범위 바꾸기는 웹에서 */
function AgentSection({ gatheringId, onEntrusted }: { gatheringId: number; onEntrusted: (on: boolean) => void }) {
  const [board, setBoard] = useState<AgentBoard | null>(null);
  const [busy, setBusy] = useState(false);
  const apply = (b: AgentBoard) => { setBoard(b); onEntrusted(b.entrusted && b.status !== 'DONE'); };
  useEffect(() => {
    let alive = true;
    gatheringApi.getAgent(gatheringId).then((b) => { if (alive) apply(b); }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gatheringId]);
  if (!board || !board.entrusted) return null;

  const run = async (c: AgentConfirm, action: 'DO' | 'SKIP') => {
    setBusy(true);
    try {
      const r = await gatheringApi.confirmAgent(gatheringId, { step: c.step, action });
      apply(r.board);
      if (r.link) { openWeb(r.link); return; }
      Alert.alert('해피', action === 'SKIP' ? '이번 일은 넘겼어요.' : r.sent ? `${r.sent}명에게 보냈어요.` : '보낼 사람이 없어 넘겼어요.');
    } catch (e) {
      Alert.alert('알림', errMsg(e, '처리하지 못했어요. 새로 고친 뒤 다시 해 주세요.'));
    } finally { setBusy(false); }
  };
  const ask = (c: AgentConfirm) => {
    if (c.step === 'NEXT') { run(c, 'DO'); return; }
    Alert.alert(c.recipientCount ? `${c.recipientCount}명에게 보낼까요?` : '보낼까요?', c.preview, [
      { text: '취소', style: 'cancel' }, { text: '보내기', onPress: () => run(c, 'DO') },
    ]);
  };
  const toggle = async () => {
    setBusy(true);
    try { apply(await gatheringApi.updateAgent(gatheringId, { status: board.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED' })); }
    catch (e) { Alert.alert('알림', errMsg(e, '바꾸지 못했어요.')); }
    finally { setBusy(false); }
  };
  const label = board.status === 'DONE' ? '다 했어요' : board.status === 'PAUSED' ? '멈춤' : '맡아서 하는 중';
  return (
    <View style={[styles.card, { borderColor: COLORS.textPrimary }]}>
      <Text style={[styles.text, { fontWeight: '800' }]}>해피가 맡은 일 <Text style={styles.headSub}>· {label}</Text></Text>
      {board.stoppedReason ? <Text style={[styles.muted, { color: COLORS.dangerText }]}>{board.stoppedReason}</Text> : null}
      {board.status === 'PAUSED' && !board.stoppedReason ? <Text style={styles.muted}>멈춰 있는 동안은 아무것도 보내지 않아요.</Text> : null}
      {board.confirms.map((c) => (
        <View key={c.step} style={{ marginTop: SPACING.md, padding: SPACING.md, borderRadius: 12, backgroundColor: COLORS.inputBg }}>
          <Text style={[styles.text, { fontWeight: '700' }]}>{c.title}</Text>
          <Text style={styles.muted}>{c.preview}</Text>
          <View style={styles.row}>
            <TouchableOpacity style={styles.primaryBtn} disabled={busy} onPress={() => ask(c)} accessibilityRole="button">
              <Text style={styles.primaryBtnText}>{c.actionLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghostBtn} disabled={busy} onPress={() => run(c, 'SKIP')} accessibilityRole="button">
              <Text style={styles.ghostBtnText}>안 할래요</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
      {board.done.length > 0 ? (
        <Text style={styles.muted}>한 일 · {board.done.slice(-3).map((d) => d.text).join(' / ')}</Text>
      ) : null}
      {board.todo[0] ? <Text style={styles.muted}>다음 · {board.todo[0].label} ({board.todo[0].when})</Text> : null}
      {board.status !== 'DONE' ? (
        <View style={styles.row}>
          <TouchableOpacity style={styles.ghostBtn} disabled={busy} onPress={toggle} accessibilityRole="button">
            <Text style={styles.ghostBtnText}>{board.status === 'PAUSED' ? '다시 맡기기' : '멈추기'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghostBtn} onPress={() => openWeb(`/gatherings/${gatheringId}?tab=story`)} accessibilityRole="link">
            <Text style={styles.ghostBtnText}>전체 진행표(웹)</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

type SignalProps = { signals: HelperSignals | null; onSignals: (s: HelperSignals) => void };

function CardBody({ card, gathering, user, role, signals, onSignals }: { card: HelperCard; gathering: any; user: { id: number }; role: HelperRole } & SignalProps) {
  const noun = gathering.category === 'PERFORMANCE' ? '모임' : '출사';
  switch (card.kind) {
    case 'NUDGE': return <NudgeCard text={card.text} gatheringId={gathering.id} />;
    case 'FULL':
      return (<>
        <Text style={styles.text}>{card.text}</Text>
        <View style={styles.row}><GhostButton label="참여자 관리 (웹)" onPress={() => openWeb(`/gatherings/${gathering.id}/manage`)} /></View>
      </>);
    case 'SOON':
    case 'LIVE':
      return (<>
        <Text style={styles.text}>{card.text}</Text>
        {role === 'CREATOR' && signals && signals.lateCount > 0 ? (
          <Text style={styles.muted}>조금 늦는 사람 {signals.lateCount}명 · {namesLabel(signals.lateNames, signals.lateCount)}</Text>
        ) : null}
        {role === 'PARTICIPATING' ? (
          <SignalButton gatheringId={gathering.id} kind="LATE" done={!!signals?.myLate} onSignals={onSignals}
            label="조금 늦어요" doneLabel="늦는다고 알렸어요" hint="누르면 모임장에게만 알려요." />
        ) : null}
      </>);
    case 'PREP': return <PrepCard text={card.text} items={card.items} storageKey={`helper_prep_${gathering.id}_${user.id}`} />;
    case 'ENDED_MEMBER': {
      const hostId = gathering.createdBy;
      const followHost = async () => {
        if (!hostId || hostId === user.id) return;
        const r = await followApi.isFollowing(user.id, hostId);
        if (!r?.data?.following) await followApi.follow(user.id, hostId);
      };
      return (<>
        <Text style={styles.text}>{noun} 끝! 아래 베스트 포토에서 마음에 드는 3장을 골라 주세요.</Text>
        {signals ? (
          <SignalButton gatheringId={gathering.id} kind="NEXT" done={signals.myNext} onSignals={onSignals} after={followHost}
            label="다음에도 갈래요" doneLabel="다음에도 간다고 알렸어요" hint={`모임장에게 알리고, 다음 ${noun} 소식도 받아요.`} />
        ) : null}
      </>);
    }
    case 'ENDED_CREATOR':
      return (<>
        <Text style={styles.text}>{card.text}</Text>
        {signals && signals.nextCount > 0 ? (
          <Text style={styles.muted}>다음에도 오고 싶다는 사람 {signals.nextCount}명 · {namesLabel(signals.nextNames, signals.nextCount)}</Text>
        ) : null}
        <View style={styles.row}><PrimaryButton label="같은 모임 다시 열기" onPress={() => openWeb(`/gatherings/new?from=${gathering.id}`)} /></View>
        <Text style={styles.hint}>모임 만들기는 웹에서 열려요.</Text>
      </>);
    default: return null;
  }
}

function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity style={[styles.primaryBtn, disabled && styles.disabled]} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }}>
      <Text style={styles.primaryBtnText}>{label}</Text>
    </TouchableOpacity>
  );
}

function GhostButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity style={[styles.ghostBtn, disabled && styles.disabled]} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }}>
      <Text style={styles.ghostBtnText}>{label}</Text>
    </TouchableOpacity>
  );
}

/** 카톡·메일로 보낼 문구 — 서버 규칙 문구를 시스템 공유 창으로(카톡에서 고쳐서 보내면 된다). 이름·연락처 없음 */
function ShareTextButton({ gatheringId }: { gatheringId: number }) {
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    try {
      const r = await gatheringApi.getHelperShare(gatheringId);
      await Share.share({ message: r.text, title: r.subject });
    } catch (e: any) {
      Alert.alert('문구를 만들지 못했어요', apiErrorMessage(e, '잠시 후 다시 눌러 주세요.'));
    } finally { setBusy(false); }
  }
  return (
    <View style={{ alignItems: 'flex-end', marginBottom: SPACING.sm }}>
      <GhostButton label={busy ? '만드는 중…' : '카톡·메일로 보낼 문구'} onPress={open} disabled={busy} />
    </View>
  );
}

/** 더 모으기 — 받는 사람 수와 문구를 확인 창에 그대로 보여 주고, 확인해야 보낸다 */
function NudgeCard({ text, gatheringId }: { text: string; gatheringId: number }) {
  const [preview, setPreview] = useState<HelperNudgePreview | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    gatheringApi.getHelperNudge(gatheringId).then((p) => { if (alive) setPreview(p); }).catch(() => {});
    return () => { alive = false; };
  }, [gatheringId]);

  async function sendConfirmed(p: HelperNudgePreview) {
    setBusy(true);
    try {
      const r = await gatheringApi.sendHelperNudge(gatheringId);
      setPreview({ ...p, canSend: false, alreadySent: r.sent > 0, sentCount: r.sent, reason: '이미 한 번 알렸어요.' });
      Alert.alert('알렸어요', r.sent ? `${r.sent}명에게 알렸어요.` : '알릴 사람이 없었어요.');
    } catch (e) {
      Alert.alert('알림', errMsg(e, '알리지 못했어요. 잠시 후 다시 눌러 주세요.'));
    } finally { setBusy(false); }
  }

  async function start() {
    setBusy(true);
    try {
      const p = await gatheringApi.getHelperNudge(gatheringId);
      setPreview(p);
      if (!p.canSend) { Alert.alert('알림', p.reason || '지금은 알릴 수 없어요.'); return; }
      Alert.alert(`${p.recipientCount}명에게 알릴까요?`,
        `보낼 알림: ${p.message}\n\n팔로워와 지난 모임에 함께한 분께 앱 알림으로 가요. 이 모임에는 한 번만 보낼 수 있어요.`,
        [{ text: '그만두기', style: 'cancel' }, { text: '알리기', onPress: () => { sendConfirmed(p); } }]);
    } catch (e) {
      Alert.alert('알림', errMsg(e, '지금은 알릴 수 없어요.'));
    } finally { setBusy(false); }
  }

  const sent = preview?.alreadySent;
  const empty = !!preview && !sent && !preview.canSend && preview.recipientCount === 0;
  return (<>
    <Text style={styles.text}>{text}</Text>
    <View style={styles.row}>
      {sent
        ? <View style={styles.ghostBtn}><Text style={[styles.ghostBtnText, { color: COLORS.textSecondary }]}>알렸어요 · {preview.sentCount}명</Text></View>
        : <PrimaryButton label={busy ? '알리는 중…' : '더 모으기'} onPress={start} disabled={busy || empty} />}
    </View>
    {!sent && preview ? (
      <Text style={styles.hint}>{empty ? preview.reason : `팔로워·지난 모임 참여자 ${preview.recipientCount}명에게 한 번 알릴 수 있어요.`}</Text>
    ) : null}
  </>);
}

/** 참여자 → 모임장 신호. 한 번 누르면 끝(서버도 한 번만 보낸다) */
function SignalButton({ gatheringId, kind, done, onSignals, label, doneLabel, hint, after }: {
  gatheringId: number; kind: HelperSignalKind; done: boolean; onSignals: (s: HelperSignals) => void;
  label: string; doneLabel: string; hint: string; after?: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try {
      onSignals(await gatheringApi.sendHelperSignal(gatheringId, kind));
      if (after) await after().catch(() => {});
    } catch (e) {
      Alert.alert('알림', errMsg(e, '보내지 못했어요. 잠시 후 다시 눌러 주세요.'));
    } finally { setBusy(false); }
  }
  if (done) {
    return <View style={styles.row}><View style={styles.ghostBtn}><Text style={[styles.ghostBtnText, { color: COLORS.textSecondary }]}>✓ {doneLabel}</Text></View></View>;
  }
  return (<>
    <View style={styles.row}><GhostButton label={busy ? '보내는 중…' : label} onPress={send} disabled={busy} /></View>
    <Text style={styles.hint}>{hint}</Text>
  </>);
}

/** 준비물 체크 — 이 기기에만 저장 */
function PrepCard({ text, items, storageKey }: { text: string; items: string[]; storageKey: string }) {
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    AsyncStorage.getItem(storageKey).then((v) => {
      try { const arr = JSON.parse(v || '[]'); if (Array.isArray(arr)) setDone(arr); } catch { /* 깨진 값은 무시 */ }
    }).catch(() => {});
  }, [storageKey]);
  const toggle = (it: string) => setDone((prev) => {
    const next = prev.includes(it) ? prev.filter((x) => x !== it) : [...prev, it];
    AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => {});
    return next;
  });
  const count = items.filter((it) => done.includes(it)).length;
  return (<>
    <View style={styles.prepHead}>
      <Text style={[styles.text, { flex: 1 }]}>{text}</Text>
      <Text style={styles.prepCount}>{count}/{items.length}</Text>
    </View>
    <View style={{ marginTop: SPACING.sm, gap: 6 }}>
      {items.map((it) => {
        const on = done.includes(it);
        return (
          <TouchableOpacity key={it} style={styles.prepItem} onPress={() => toggle(it)}
            accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={it}>
            <View style={[styles.checkbox, on && styles.checkboxOn]}>{on ? <Text style={styles.checkMark}>✓</Text> : null}</View>
            <Text style={[styles.prepText, on && styles.prepTextDone]}>{it}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
    <Text style={styles.hint}>체크는 이 기기에만 남아요.</Text>
  </>);
}

/** 해피에게 묻기 — 답은 나에게만 보이고 저장하지 않는다 */
function AskBox({ gatheringId }: { gatheringId: number }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState('');
  const [result, setResult] = useState<HelperAskResult | null>(null);
  const [error, setError] = useState('');
  const text = q.trim();
  async function ask() {
    if (text.length < 2 || busy) return;
    setBusy(true); setError('');
    try {
      const r = await gatheringApi.askHelper(gatheringId, text);
      setAsked(text); setResult(r); setQ('');
    } catch (e) {
      setError(errMsg(e, '지금은 답하지 못했어요. 잠시 후 다시 물어봐 주세요.'));
    } finally { setBusy(false); }
  }
  const off = busy || text.length < 2;
  return (
    <View style={styles.askBox}>
      <View style={styles.askRow}>
        <TextInput
          style={styles.askInput} value={q} onChangeText={setQ} maxLength={200} placeholder="예: 몇 시에 끝나요?"
          placeholderTextColor={COLORS.textMuted} returnKeyType="send" onSubmitEditing={ask} accessibilityLabel="해피에게 물어보기"
        />
        <TouchableOpacity style={[styles.askBtn, off && styles.disabled]} onPress={ask} disabled={off} accessibilityRole="button" accessibilityLabel="묻기">
          {busy ? <ActivityIndicator size="small" color={COLORS.white} /> : <Text style={styles.primaryBtnText}>묻기</Text>}
        </TouchableOpacity>
      </View>
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
      {result ? (
        <View style={{ marginTop: SPACING.md }} accessibilityLiveRegion="polite">
          <Text style={styles.hintTop}>나: {asked}</Text>
          <View style={styles.answer}><Text style={styles.text}>{result.answer}</Text></View>
          {result.source !== 'NONE' ? (
            <Text style={styles.hint}>{result.source === 'RULE' ? '모임 정보로 답했어요' : '모임 정보를 보고 해피가 정리했어요'} · 나에게만 보여요</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: SPACING.lg, marginBottom: SPACING.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: COLORS.textPrimary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  headTitle: { fontSize: FONT.base, fontWeight: '800', color: COLORS.textPrimary },
  headSub: { fontWeight: '500', color: COLORS.textMuted },
  card: { backgroundColor: COLORS.white, borderRadius: RADIUS.card, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.lg, marginBottom: 10 },
  text: { fontSize: FONT.md, lineHeight: 22, color: COLORS.textPrimary },
  muted: { fontSize: FONT.sm, lineHeight: 20, color: COLORS.textSecondary, marginTop: SPACING.sm },
  hint: { fontSize: FONT.xs, color: COLORS.textMuted, marginTop: SPACING.sm },
  hintTop: { fontSize: FONT.xs, color: COLORS.textMuted, marginBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: SPACING.md },
  primaryBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { color: COLORS.white, fontSize: FONT.md, fontWeight: '700' },
  ghostBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, alignItems: 'center', justifyContent: 'center' },
  ghostBtnText: { color: COLORS.textPrimary, fontSize: FONT.md, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  prepHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  prepCount: { fontSize: FONT.sm, fontWeight: '700', color: COLORS.textSecondary },
  prepItem: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: RADIUS.md, backgroundColor: COLORS.inputBg },
  checkbox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: COLORS.textMuted, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.white },
  checkboxOn: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  checkMark: { color: COLORS.white, fontSize: 12, fontWeight: '800' },
  prepText: { flex: 1, fontSize: FONT.md, color: COLORS.textPrimary },
  prepTextDone: { color: COLORS.textMuted, textDecorationLine: 'line-through' },
  askBox: { backgroundColor: COLORS.inputBg, borderRadius: RADIUS.card, padding: SPACING.lg },
  askRow: { flexDirection: 'row', gap: 8 },
  askInput: { flex: 1, minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, fontSize: FONT.md, color: COLORS.textPrimary },
  askBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  error: { fontSize: FONT.sm, color: COLORS.dangerText, marginTop: 10 },
  answer: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, borderTopLeftRadius: 4, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border },
});
