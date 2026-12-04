import type { JobKind, Source } from '@jm/shared';

export interface AiInputFile { name: string; content: string }
export interface AiRequest {
  jobId: string; kind: JobKind; bidDir: string; bidId: string;
  files: AiInputFile[]; // 이 작업에 넘기는 입력의 전부. 여기에 없는 것은 AI가 볼 수 없다.
  params: Record<string, string>;
  pass: number; // 같은 작업을 반복할 때 몇 번째 (모의 평가 2회 채점)
  signal: AbortSignal; onProgress: (message: string) => void;
}
export interface AiAdapter {
  name: string;
  /** 결과에 찍을 출처: 실제 AI면 'ai', 내장 예시를 돌려주는 어댑터면 'sample' */
  resultSource: Source;
  run(req: AiRequest): Promise<unknown>;
}
