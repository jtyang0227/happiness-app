#!/usr/bin/env node
/**
 * happiness-retouch-mcp — Retouch4me Cloud API로 인물 사진을 "자연스럽게" 마무리하는 MCP 서버.
 * 프리셋은 감송필름 영상(이보토 실전 보정)의 설정을 옮긴 것(src/presets.ts).
 *
 * 원본은 절대 덮어쓰지 않는다 — 결과는 <이름>_retouched.jpg 로 새로 저장.
 * 사진은 Retouch4me(해외 서버)로 업로드된다. 모델 동의를 받은 사진만 쓴다.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { existsSync } from "node:fs";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { NOT_AVAILABLE, PRESETS, buildPayload, type BuildOptions } from "./presets.js";
import { RetouchClient, RetouchError } from "./client.js";

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png"]);
const MAX_FOLDER = 200;

const client = new RetouchClient();
const server = new McpServer({ name: "happiness-retouch-mcp", version: "1.0.0" });

const text = (s: string) => ({ content: [{ type: "text" as const, text: s }] });
const errorText = (e: unknown) => ({
  content: [{ type: "text" as const, text: e instanceof Error ? e.message : String(e) }],
  isError: true,
});

const presetEnum = z.enum(Object.keys(PRESETS) as [string, ...string[]]);

const commonShape = {
  preset: presetEnum.default("natural").describe("natural(영상 기본) · smile(웃는 사진, 더 가볍게) · minimal(잡티·실핏줄만)"),
  strength: z.number().min(0).max(1.5).optional().describe("프리셋 전체 세기 배율. 1=그대로, 0.5=절반"),
  overrides: z
    .record(z.number().min(0).max(2))
    .optional()
    .describe('플러그인별 Alpha1 직접 지정, 0이면 끔. 예: {"Mattifier":0, "Eye Brilliance":0.1}'),
  scale: z.number().int().min(0).max(3).optional().describe("0 자동 · 1 얼굴 클로즈업 · 2 상반신 · 3 전신"),
  glasses: z.boolean().optional().describe("안경 반사 제거 추가"),
  color_correction: z
    .enum(["none", "exposure", "exposure_wb"])
    .optional()
    .describe("AI 노출/화이트밸런스 보정. 기본 none(영상처럼 Lightroom에서 직접 맞추는 걸 권장)"),
  dry_run: z.boolean().optional().describe("true면 업로드하지 않고 보낼 설정만 보여 준다(크레딧 안 씀)"),
  overwrite: z.boolean().optional().describe("결과 파일이 이미 있으면 덮어쓸지(원본은 어떤 경우에도 안 덮어씀)"),
};

function buildOpts(a: {
  preset: string;
  strength?: number;
  overrides?: Record<string, number>;
  scale?: number;
  glasses?: boolean;
  color_correction?: "none" | "exposure" | "exposure_wb";
}): BuildOptions {
  return {
    preset: a.preset,
    strength: a.strength,
    overrides: a.overrides,
    scale: a.scale,
    glasses: a.glasses,
    colorCorrection: a.color_correction,
  };
}

function outputPathFor(input: string, outputDir?: string): string {
  const name = basename(input, extname(input));
  return join(outputDir ? resolve(outputDir) : dirname(input), `${name}_retouched.jpg`);
}

async function retouchOne(input: string, payload: object, outputDir: string | undefined, overwrite: boolean) {
  const abs = resolve(input);
  if (!IMAGE_EXT.has(extname(abs).toLowerCase())) throw new RetouchError(`JPG·PNG만 보낼 수 있어요: ${abs}`);
  if (!existsSync(abs)) throw new RetouchError(`파일이 없어요: ${abs}`);
  const out = outputPathFor(abs, outputDir);
  if (out === abs) throw new RetouchError("결과 파일 경로가 원본과 같아요 — output_dir을 바꿔 주세요");
  if (existsSync(out) && !overwrite) {
    return { input: abs, output: out, skipped: "결과 파일이 이미 있어 건너뜀(overwrite=true로 다시)" };
  }
  const started = Date.now();
  const id = await client.start(abs, payload);
  await client.waitDone(id);
  const bytes = await client.download(id);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, bytes);
  return { input: abs, output: out, taskId: id, seconds: Math.round((Date.now() - started) / 1000) };
}

server.registerTool(
  "retouch_presets",
  {
    title: "보정 프리셋 보기",
    description: "영상 방식 프리셋과 각 플러그인 값, 영상에 나오지만 지원하지 않는 기능을 보여 준다.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    const lines = Object.values(PRESETS).map(
      (p) => `- ${p.name} — ${p.label}\n  ${p.description}\n  값: ${Object.entries(p.alpha).map(([k, v]) => `${k} ${v}`).join(", ")}`,
    );
    return text(
      `프리셋\n${lines.join("\n")}\n\n항상 꺼 둔 것: Skin Tone(피부톤 보정), Face Lifting\n지원 안 함(영상에는 있음): ${NOT_AVAILABLE.join(", ")}`,
    );
  },
);

server.registerTool(
  "retouch_balance",
  {
    title: "Retouch4me 크레딧 확인",
    description: "남은 클라우드 보정 크레딧과 파일 제한을 확인한다.",
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async () => {
    try {
      const [balance, limits] = await Promise.all([client.balance(), client.limits().catch(() => null)]);
      return text(JSON.stringify({ balance, limits }, null, 2));
    } catch (e) {
      return errorText(e);
    }
  },
);

server.registerTool(
  "retouch_photo",
  {
    title: "사진 한 장 보정",
    description:
      "인물 사진 한 장을 Retouch4me에 보내 프리셋으로 보정하고 <이름>_retouched.jpg로 저장한다. 원본은 그대로. 크레딧을 쓴다 — 처음엔 dry_run으로 설정을 확인할 것. 사진이 해외 서버로 업로드되므로 모델 동의를 받은 사진만.",
    inputSchema: {
      input_path: z.string().describe("보정할 JPG/PNG 파일 경로"),
      output_dir: z.string().optional().describe("결과 저장 폴더(기본: 원본과 같은 폴더)"),
      ...commonShape,
    },
    annotations: { destructiveHint: false, openWorldHint: true },
  },
  async (a) => {
    try {
      const { payload, warnings } = buildPayload(buildOpts(a));
      const warn = warnings.length ? `\n주의: ${warnings.join(" / ")}` : "";
      if (a.dry_run) {
        return text(`dry_run — 업로드 안 함\n보낼 설정:\n${JSON.stringify(payload, null, 2)}\n결과 저장 위치: ${outputPathFor(resolve(a.input_path), a.output_dir)}${warn}`);
      }
      const r = await retouchOne(a.input_path, payload, a.output_dir, a.overwrite ?? false);
      return text(`${JSON.stringify(r, null, 2)}${warn}`);
    } catch (e) {
      return errorText(e);
    }
  },
);

server.registerTool(
  "retouch_folder",
  {
    title: "폴더 전체 보정",
    description: `폴더 안의 JPG/PNG(이미 _retouched인 파일 제외, 최대 ${MAX_FOLDER}장)를 한 장씩 보정한다. 한 장이 실패해도 나머지는 계속. 크레딧을 장 수만큼 쓴다 — 먼저 dry_run으로 장 수를 확인할 것.`,
    inputSchema: {
      folder: z.string().describe("사진 폴더 경로(하위 폴더는 보지 않음)"),
      output_dir: z.string().optional().describe("결과 저장 폴더(기본: 같은 폴더)"),
      limit: z.number().int().min(1).max(MAX_FOLDER).optional().describe("앞에서부터 몇 장만"),
      ...commonShape,
    },
    annotations: { destructiveHint: false, openWorldHint: true },
  },
  async (a) => {
    try {
      const dir = resolve(a.folder);
      if (!(await stat(dir)).isDirectory()) throw new RetouchError(`폴더가 아니에요: ${dir}`);
      const files = (await readdir(dir))
        .filter((f) => IMAGE_EXT.has(extname(f).toLowerCase()) && !/_retouched\.[a-z]+$/i.test(f))
        .sort()
        .slice(0, a.limit ?? MAX_FOLDER)
        .map((f) => join(dir, f));
      if (files.length === 0) return text(`보정할 JPG/PNG가 없어요: ${dir}`);
      const { payload, warnings } = buildPayload(buildOpts(a));
      const warn = warnings.length ? `\n주의: ${warnings.join(" / ")}` : "";
      if (a.dry_run) {
        return text(`dry_run — ${files.length}장 (업로드 안 함)\n${files.map((f) => `- ${basename(f)}`).join("\n")}\n보낼 설정:\n${JSON.stringify(payload, null, 2)}${warn}`);
      }
      const results: unknown[] = [];
      let ok = 0;
      for (const f of files) {
        try {
          const r = await retouchOne(f, payload, a.output_dir, a.overwrite ?? false);
          if (!("skipped" in r)) ok++;
          results.push(r);
        } catch (e) {
          results.push({ input: f, error: e instanceof Error ? e.message : String(e) });
          // 토큰·크레딧 문제면 나머지도 실패하니 멈춘다
          if (e instanceof RetouchError && (e.status === 401 || e.status === 402 || e.status === 460)) break;
        }
      }
      return text(`완료 ${ok}/${files.length}장\n${JSON.stringify(results, null, 2)}${warn}`);
    } catch (e) {
      return errorText(e);
    }
  },
);

async function main() {
  await server.connect(new StdioServerTransport());
  console.error(`happiness-retouch-mcp 실행 중 (${client.baseUrl})`);
}

main().catch((e) => {
  console.error("서버 오류:", e);
  process.exit(1);
});
