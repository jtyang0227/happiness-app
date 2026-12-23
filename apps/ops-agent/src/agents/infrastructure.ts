import type { Kubectl } from '../lib/kubectl.ts';
import { mask } from '../lib/mask.ts';
import { SEVERITY_ORDER, type Agent, type PodProblem, type Severity } from '../types.ts';

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (typeof v === 'object' && v !== null ? (v as Json) : {});
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

const WAITING: Record<string, [Severity, string]> = {
  CrashLoopBackOff: ['critical', '컨테이너가 켜지자마자 꺼지기를 반복한다. 바로 전 로그를 확인'],
  ImagePullBackOff: ['critical', '이미지를 받지 못한다. 이미지 이름과 태그, kind에 넣었는지 확인'],
  ErrImagePull: ['critical', '이미지를 받지 못한다. 이미지 이름과 태그, kind에 넣었는지 확인'],
  ErrImageNeverPull: ['critical', '이미지가 클러스터에 없다. kind load docker-image로 넣었는지 확인'],
  CreateContainerConfigError: ['critical', '설정이나 Secret 이름이 맞지 않는다. Deployment가 가리키는 이름을 확인'],
};

function podProblems(pod: Json): PodProblem[] {
  const target = `pod/${str(obj(pod['metadata'])['name'])}`;
  const status = obj(pod['status']);
  const phase = str(status['phase']);
  const out: PodProblem[] = [];
  const add = (severity: Severity, reason: string, detail: string, nextCheck: string): void => {
    out.push({ severity, target, reason, detail: mask(detail), nextCheck });
  };
  if (phase === 'Succeeded') return out;
  if (phase === 'Failed') add('high', str(status['reason']) || 'Failed', str(status['message']), '실패한 Pod의 로그를 확인');
  for (const c of [...list(status['initContainerStatuses']), ...list(status['containerStatuses'])]) {
    const waiting = obj(obj(c['state'])['waiting']);
    const last = obj(obj(c['lastState'])['terminated']);
    const reason = str(waiting['reason']);
    const known = WAITING[reason];
    if (known) add(known[0], reason, `${str(c['name'])}: ${str(waiting['message'])}`, known[1]);
    if (str(last['reason']) === 'OOMKilled') add('high', 'OOMKilled', `${str(c['name'])}: 재시작 ${num(c['restartCount'])}번`, '메모리 한도와 실제 사용량을 비교');
    const running = obj(c['state'])['running'] !== undefined;
    if (running && c['ready'] === false) add('high', '준비 안 됨', `${str(c['name'])}: 켜져 있지만 준비 상태 확인에 실패`, 'DB와 Redis 연결, /actuator/health/readiness 응답을 확인');
  }
  const unscheduled = list(status['conditions']).find((c) => c['type'] === 'PodScheduled' && c['status'] === 'False');
  if (unscheduled) add('high', '자리 없음', str(unscheduled['message']), '요청한 CPU·메모리와 볼륨을 확인');
  return out;
}

export function findPodProblems(pods: unknown, events: unknown): PodProblem[] {
  const problems = list(obj(pods)['items']).flatMap(podProblems);
  if (!list(obj(pods)['items']).length) problems.push({ severity: 'high', target: 'happiness-dev', reason: 'Pod 없음', detail: '', nextCheck: '차트를 설치했는지 확인' });
  // 고장 난 Pod에 붙은 최근 경고만 근거로 덧붙인다. 이미 나은 Pod의 지난 경고는 알리지 않는다
  for (const p of problems) {
    const related = list(obj(events)['items']).filter((e) => `pod/${str(obj(e['involvedObject'])['name'])}` === p.target).at(-1);
    if (related) p.detail = [p.detail, `최근 경고: ${mask(str(related['message']))}`].filter(Boolean).join(' / ');
  }
  return problems.sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity));
}

export const infrastructureAgent: Agent<{ kubectl: Kubectl }, PodProblem[]> = {
  name: 'infrastructure',
  async run({ kubectl }, ctx) {
    const read = async (command: 'pods' | 'events'): Promise<unknown> => {
      try {
        const body: unknown = JSON.parse(await kubectl(command));
        ctx.audit({ action: 'kubectl-get', target: command, outcome: 'ok' });
        return body;
      } catch (e) {
        ctx.audit({ action: 'kubectl-get', target: command, outcome: 'failed' });
        throw e;
      }
    };
    return findPodProblems(await read('pods'), await read('events'));
  },
};
