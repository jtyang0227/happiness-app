import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** 이 에이전트가 볼 수 있는 곳은 내 컴퓨터의 테스트용 클러스터 하나다 */
export const CONTEXT = 'kind-happiness-dev';
export const NAMESPACE = 'happiness-dev';
const READER = `system:serviceaccount:${NAMESPACE}:ops-agent`;

/** 부를 수 있는 명령 전부. 밖에서 받은 글자는 인자로 들어가지 않는다 */
const COMMANDS = {
  pods: ['get', 'pods', '-o', 'json'],
  events: ['get', 'events', '--field-selector', 'type=Warning', '-o', 'json'],
  apiLogs: ['logs', 'deployment/api', '--tail=2000'],
} as const;
export type KubectlCommand = keyof typeof COMMANDS;
export type Kubectl = (command: KubectlCommand) => Promise<string>;

/** 내 권한이 아니라 읽기 전용 계정(ops-agent)으로 부른다. 쿠버네티스가 그 계정의 권한 밖 요청을 거절한다 */
export const kubectl: Kubectl = async (command) => {
  const { stdout } = await run('kubectl', ['--context', CONTEXT, '--namespace', NAMESPACE, '--as', READER, '--request-timeout=15s', ...COMMANDS[command]], {
    timeout: 30_000, maxBuffer: 20 * 1024 * 1024,
  });
  return stdout;
};
