import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_BASE_URL = "https://retoucher.hz.labs.retouch4.me";

export class RetouchError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

/** 키를 환경 변수 → 현재 폴더 .env → 저장소 루트 .env 순서로 찾는다(.env는 커밋 금지). */
export function readSetting(key: string): string | undefined {
  const fromEnv = process.env[key]?.trim();
  if (fromEnv) return fromEnv;
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [join(process.cwd(), ".env"), resolve(here, "..", ".env"), resolve(here, "..", "..", ".env")];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && m[1] === key) {
        const v = m[2].replace(/^['"]|['"]$/g, "").trim();
        if (v) return v;
      }
    }
  }
  return undefined;
}

const ERROR_TEXT: Record<number, string> = {
  400: "요청이 잘못됐어요(파일 또는 설정 확인)",
  401: "토큰이 틀렸거나 만료됐어요 — retouch4.me/token_page 에서 새로 발급",
  402: "크레딧이 부족해요 — retouch4.me 에서 크레딧 충전",
  404: "작업을 찾을 수 없어요(결과는 12시간 뒤 지워져요)",
  460: "토큰을 찾을 수 없어요 — RETOUCH4ME_TOKEN 확인",
  462: "보정 서버가 받을 수 없는 작업이에요(플러그인 설정 확인)",
  500: "Retouch4me 서버 오류 — 잠시 뒤 다시",
};

export interface ClientOptions {
  token?: string;
  baseUrl?: string;
  pollMs?: number;
  timeoutMs?: number;
}

export interface TaskStatus {
  state: string;
  progress?: number;
  reason?: string;
  [key: string]: unknown;
}

export class RetouchClient {
  readonly baseUrl: string;
  private readonly pollMs: number;
  private readonly timeoutMs: number;

  constructor(private readonly opts: ClientOptions = {}) {
    this.baseUrl = (opts.baseUrl ?? readSetting("RETOUCH4ME_BASE_URL") ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.pollMs = opts.pollMs ?? Number(readSetting("RETOUCH4ME_POLL_MS") ?? 5000);
    this.timeoutMs = opts.timeoutMs ?? Number(readSetting("RETOUCH4ME_TIMEOUT_MS") ?? 10 * 60 * 1000);
  }

  private token(): string {
    const t = this.opts.token ?? readSetting("RETOUCH4ME_TOKEN");
    if (!t) {
      throw new RetouchError(
        "RETOUCH4ME_TOKEN이 없어요. retouch4.me/token_page 에서 토큰을 받아 저장소 루트 .env에 RETOUCH4ME_TOKEN=... 으로 넣어 주세요.",
      );
    }
    return t;
  }

  private async fail(res: Response, what: string): Promise<never> {
    let body = "";
    try {
      body = (await res.text()).slice(0, 300);
    } catch {
      /* 본문 없음 */
    }
    const hint = ERROR_TEXT[res.status] ?? "알 수 없는 오류";
    throw new RetouchError(`${what} 실패 (HTTP ${res.status}: ${hint})${body ? ` — ${body}` : ""}`, res.status);
  }

  async balance(): Promise<unknown> {
    const res = await fetch(`${this.baseUrl}/api/v1/balance`, {
      method: "POST",
      headers: { "X-Retouch-Token": this.token(), "Content-Type": "application/json" },
      body: JSON.stringify({ modes: ["professional"] }),
    });
    if (!res.ok) await this.fail(res, "잔액 조회");
    return res.json();
  }

  async limits(): Promise<unknown> {
    const res = await fetch(`${this.baseUrl}/api/v1/info/limits`);
    if (!res.ok) await this.fail(res, "제한 조회");
    return res.json();
  }

  async start(filePath: string, payload: object): Promise<string> {
    const bytes = await readFile(filePath);
    const lower = filePath.toLowerCase();
    const type = lower.endsWith(".png") ? "image/png" : "image/jpeg";
    const form = new FormData();
    form.append("file", new Blob([bytes], { type }), basename(filePath));
    form.append("token", this.token());
    form.append("payload", JSON.stringify(payload));
    const res = await fetch(`${this.baseUrl}/api/v1/retoucher/start`, { method: "POST", body: form });
    if (!res.ok) await this.fail(res, "보정 요청");
    const json = (await res.json()) as { id?: string; status?: number };
    if (!json.id) throw new RetouchError(`보정 요청 응답에 작업 id가 없어요: ${JSON.stringify(json).slice(0, 200)}`);
    return json.id;
  }

  async status(id: string): Promise<TaskStatus> {
    const res = await fetch(`${this.baseUrl}/api/v1/retoucher/status/${encodeURIComponent(id)}`);
    if (!res.ok) await this.fail(res, "상태 조회");
    return (await res.json()) as TaskStatus;
  }

  async waitDone(id: string): Promise<TaskStatus> {
    const started = Date.now();
    for (;;) {
      const s = await this.status(id);
      if (s.state === "completed") return s;
      if (s.state === "failed") throw new RetouchError(`보정 실패: ${s.reason ?? "이유 없음"}`);
      if (Date.now() - started > this.timeoutMs) {
        throw new RetouchError(`보정이 ${Math.round(this.timeoutMs / 60000)}분 안에 끝나지 않았어요 (작업 id ${id})`);
      }
      await new Promise((r) => setTimeout(r, this.pollMs));
    }
  }

  async download(id: string): Promise<Buffer> {
    // 완료 직후에도 파일이 아직 준비 안 됐을 수 있어 몇 번 더 시도한다(문서 안내)
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await fetch(`${this.baseUrl}/api/v1/retoucher/getFile/${encodeURIComponent(id)}`);
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      if (res.status !== 404 || attempt === 4) await this.fail(res, "결과 받기");
      await new Promise((r) => setTimeout(r, this.pollMs));
    }
    throw new RetouchError("결과 받기 실패");
  }
}
