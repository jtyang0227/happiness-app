/** 이만큼 조용하면 다 두드린 것으로 듣는다(초) */
const QUIET = 1.3;
const MOST = 8;
/** 답하고 나서 다시 걷기까지 */
const REST = 1.2;

/** 계단의 사람. 두드리는 장단을 듣고 있다가, 조용해지면 같은 장단으로 답한다 */
export class Answer {
  private heard: number[] = [];
  private reply: number[] = [];
  private restUntil = 0;

  /** 두드리는 소리를 들었다. 답하던 중이면 그만두고 다시 듣는다 */
  hear(now: number): void {
    this.reply = [];
    this.heard = [...this.heard, now].slice(-MOST);
  }

  /** 답을 시작하는 순간에만 몇 번 두드릴지 알려 준다 */
  begin(now: number): number | null {
    const last = this.heard.at(-1);
    if (last === undefined || now - last < QUIET) return null;
    const first = this.heard[0]!;
    this.reply = this.heard.map((t) => now + t - first);
    this.heard = [];
    return this.reply.length;
  }

  /** 지금 두드릴 차례인가 */
  strikes(now: number): boolean {
    if (this.reply[0] === undefined || this.reply[0] > now) return false;
    this.reply.shift();
    this.restUntil = now + REST;
    return true;
  }

  /** 듣거나 답하는 동안에는 걸음을 멈춘다 */
  standing(now: number): boolean {
    return this.heard.length > 0 || this.reply.length > 0 || now < this.restUntil;
  }
}

const COUNTS = ['한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟'];
export const times = (n: number) => `${COUNTS[n - 1] ?? n} 번`;
