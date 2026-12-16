import React, { useEffect, useState } from 'react';
import AdminLayout from '../../components/layout/AdminLayout';
import BottomSheet from '../../components/common/BottomSheet';
import SegmentedControl from '../../components/common/SegmentedControl';
import Button from '../../components/common/Button';
import { apiCall } from '../../api/typedApi';
import type { AdminNotice, NoticeInput, NoticeKind } from '@happiness/api-contract';
import { confirmDialog } from '../../utils/confirm';
import { toast } from '../../utils/toast';
import { COLORS } from '../../constants/colors';
import { apiErrorMessage } from '../../utils/errorMessage';
import { fmt, input, PageHead, SmallButton, StateRow, tableWrap, td, th } from '../../components/admin/adminUi';

const KIND_LABEL: Record<NoticeKind, string> = { NOTICE: '공지', BANNER: '배너', POPUP: '팝업' };
const KIND_HELP: Record<NoticeKind, string> = {
  NOTICE: '화면 위 얇은 줄로 보여요. 닫으면 그 사람에겐 다시 안 보여요.',
  BANNER: '화면 위 눈에 띄는 띠로 보여요. 닫으면 다시 안 보여요.',
  POPUP: '처음 들어올 때 한 번 창으로 보여요.',
};

type Form = { kind: NoticeKind; title: string; body: string; linkUrl: string; active: boolean; startsAt: string; endsAt: string };
const EMPTY: Form = { kind: 'NOTICE', title: '', body: '', linkUrl: '', active: true, startsAt: '', endsAt: '' };

function stateOf(n: AdminNotice): { label: string; color: string } {
  if (!n.active) return { label: '꺼짐', color: COLORS.textMuted };
  const now = new Date();
  const wall = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (n.startsAt && n.startsAt > wall) return { label: '예약', color: COLORS.textSecondary };
  if (n.endsAt && n.endsAt <= wall) return { label: '끝남', color: COLORS.textMuted };
  return { label: '보이는 중', color: COLORS.successText };
}

/** 앱 /admin/notices — 공지·배너·팝업 (표 notices, 12-16) */
export default function AdminNoticesPage() {
  const [list, setList] = useState<AdminNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<{ id: number | null; form: Form } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    apiCall('GET /admin/notices')
      .then(r => setList(r.data ?? []))
      .catch(err => { setList([]); setError(apiErrorMessage(err, '공지를 불러오지 못했어요.')); })
      .finally(() => setLoading(false));
  }, [reload]);

  const openNew = () => { setFormError(''); setEditing({ id: null, form: { ...EMPTY } }); };
  const openEdit = (n: AdminNotice) => {
    setFormError('');
    setEditing({
      id: n.id,
      form: {
        kind: n.kind, title: n.title, body: n.body ?? '', linkUrl: n.linkUrl ?? '', active: n.active,
        startsAt: (n.startsAt ?? '').slice(0, 16), endsAt: (n.endsAt ?? '').slice(0, 16),
      },
    });
  };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setEditing(e => (e ? { ...e, form: { ...e.form, [k]: v } } : e));

  const save = async () => {
    if (!editing) return;
    const f = editing.form;
    if (!f.title.trim()) { setFormError('제목을 적어 주세요.'); return; }
    if (f.startsAt && f.endsAt && f.endsAt <= f.startsAt) { setFormError('끝나는 시각은 시작 시각보다 뒤여야 해요.'); return; }
    const body: NoticeInput = {
      kind: f.kind, title: f.title.trim(), body: f.body.trim() || null, linkUrl: f.linkUrl.trim() || null,
      active: f.active, startsAt: f.startsAt || null, endsAt: f.endsAt || null,
    };
    setSaving(true);
    setFormError('');
    try {
      if (editing.id == null) await apiCall('POST /admin/notices', { body });
      else await apiCall('PUT /admin/notices/{id}', { params: { id: editing.id }, body });
      toast(editing.id == null ? '공지를 만들었어요.' : '공지를 고쳤어요.', { kind: 'success' });
      setEditing(null);
      setReload(n => n + 1);
    } catch (err) {
      setFormError(apiErrorMessage(err, '저장하지 못했어요.'));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (n: AdminNotice) => {
    try {
      await apiCall('PUT /admin/notices/{id}', {
        params: { id: n.id },
        body: { kind: n.kind, title: n.title, body: n.body, linkUrl: n.linkUrl, active: !n.active, startsAt: n.startsAt, endsAt: n.endsAt },
      });
      toast(n.active ? '공지를 껐어요.' : '공지를 켰어요.', { kind: 'success' });
      setReload(x => x + 1);
    } catch (err) {
      toast(apiErrorMessage(err, '바꾸지 못했어요.'), { kind: 'error' });
    }
  };

  const remove = async (n: AdminNotice) => {
    const ok = await confirmDialog({
      title: '이 공지를 지울까요?', message: `"${n.title}"\n지우면 되돌릴 수 없어요. 잠깐 숨기려면 끄기를 쓰세요.`,
      confirmLabel: '삭제', danger: true,
    });
    if (!ok) return;
    try {
      await apiCall('DELETE /admin/notices/{id}', { params: { id: n.id } });
      toast('공지를 지웠어요.', { kind: 'success' });
      setReload(x => x + 1);
    } catch (err) {
      toast(apiErrorMessage(err, '지우지 못했어요.'), { kind: 'error' });
    }
  };

  const label: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 6 };
  const field: React.CSSProperties = { ...input, width: '100%', boxSizing: 'border-box' };

  return (
    <AdminLayout currentPageTitle="공지·배너·팝업">
      <div style={{ maxWidth: 1100 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <PageHead title="공지·배너·팝업" desc="앱 화면 위에 띄울 안내를 만들고 기간을 정합니다. 시각은 한국 시간이에요." />
          <Button size="sm" onClick={openNew}>새 공지</Button>
        </div>
        <div style={tableWrap}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
            <thead>
              <tr>
                <th style={th}>종류</th><th style={th}>제목</th><th style={th}>상태</th>
                <th style={th}>시작</th><th style={th}>끝</th><th style={{ ...th, textAlign: 'right' }}>관리</th>
              </tr>
            </thead>
            <tbody>
              {loading ? <StateRow colSpan={6}>불러오는 중…</StateRow>
                : error ? <StateRow colSpan={6}><span style={{ color: COLORS.dangerText }}>{error}</span></StateRow>
                : list.length === 0 ? <StateRow colSpan={6}>아직 공지가 없어요. "새 공지"로 만들어 보세요.</StateRow>
                : list.map(n => {
                  const st = stateOf(n);
                  return (
                    <tr key={n.id}>
                      <td style={td}>{KIND_LABEL[n.kind]}</td>
                      <td style={{ ...td, maxWidth: 360 }}>
                        <div style={{ fontWeight: 600, color: COLORS.text }}>{n.title}</div>
                        {n.body && <div style={{ fontSize: 12, color: COLORS.textMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.body}</div>}
                      </td>
                      <td style={{ ...td, color: st.color, fontWeight: 600, whiteSpace: 'nowrap' }}>{st.label}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{n.startsAt ? fmt(n.startsAt) : '바로'}</td>
                      <td style={{ ...td, whiteSpace: 'nowrap' }}>{n.endsAt ? fmt(n.endsAt) : '계속'}</td>
                      <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <span style={{ display: 'inline-flex', gap: 6 }}>
                          <SmallButton onClick={() => openEdit(n)}>고치기</SmallButton>
                          <SmallButton onClick={() => toggle(n)}>{n.active ? '끄기' : '켜기'}</SmallButton>
                          <SmallButton danger onClick={() => remove(n)}>삭제</SmallButton>
                        </span>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <BottomSheet
          title={editing.id == null ? '새 공지' : '공지 고치기'}
          onClose={() => setEditing(null)}
          maxWidth={480}
          footer={(
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '12px 20px 20px', borderTop: `1px solid ${COLORS.border}` }}>
              <Button variant="secondary" onClick={() => setEditing(null)}>취소</Button>
              <Button onClick={save} loading={saving}>{saving ? '저장 중' : '저장'}</Button>
            </div>
          )}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '8px 20px 16px' }}>
            <div>
              <span style={label}>종류</span>
              <SegmentedControl<NoticeKind>
                ariaLabel="공지 종류"
                value={editing.form.kind}
                onChange={v => set('kind', v)}
                options={(['NOTICE', 'BANNER', 'POPUP'] as NoticeKind[]).map(k => ({ value: k, label: KIND_LABEL[k] }))}
              />
              <p style={{ fontSize: 12, color: COLORS.textMuted, marginTop: 6 }}>{KIND_HELP[editing.form.kind]}</p>
            </div>
            <div>
              <label htmlFor="notice-title" style={label}>제목</label>
              <input id="notice-title" maxLength={100} value={editing.form.title} onChange={e => set('title', e.target.value)} style={field} />
            </div>
            <div>
              <label htmlFor="notice-body" style={label}>내용 (선택)</label>
              <textarea id="notice-body" maxLength={2000} rows={4} value={editing.form.body} onChange={e => set('body', e.target.value)} style={{ ...field, resize: 'vertical' }} />
            </div>
            <div>
              <label htmlFor="notice-link" style={label}>링크 (선택)</label>
              <input id="notice-link" placeholder="/gatherings 또는 https://…" maxLength={500} value={editing.form.linkUrl} onChange={e => set('linkUrl', e.target.value)} style={field} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              <div>
                <label htmlFor="notice-start" style={label}>시작 (비우면 바로)</label>
                <input id="notice-start" type="datetime-local" value={editing.form.startsAt} onChange={e => set('startsAt', e.target.value)} style={field} />
              </div>
              <div>
                <label htmlFor="notice-end" style={label}>끝 (비우면 계속)</label>
                <input id="notice-end" type="datetime-local" value={editing.form.endsAt} onChange={e => set('endsAt', e.target.value)} style={field} />
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: COLORS.text }}>
              <input type="checkbox" checked={editing.form.active} onChange={e => set('active', e.target.checked)} />
              켜기 (끄면 기간과 상관없이 안 보여요)
            </label>
            {formError && <p role="alert" style={{ fontSize: 13, color: COLORS.dangerText }}>{formError}</p>}
          </div>
        </BottomSheet>
      )}
    </AdminLayout>
  );
}
