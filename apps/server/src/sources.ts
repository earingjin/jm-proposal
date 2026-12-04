// 자료 등록 (BE-02): 형식·크기 검증, 원본 보존, 추출, 캐시.
import fs from 'node:fs';
import path from 'node:path';
import type { BidSource, SourceKind } from '@jm/shared';
import { bad } from './http';
import { type BidDB, type Store, atomicWrite, safeName, now } from './store';
import { ALLOWED_EXT, extractFile, sha256 } from './extract';
import { log } from './log';

export const MAX_MB = 30;
const KINDS: SourceKind[] = ['RFP', '공고문', '과업지시서', '메모', '기타'];

export async function ingestSource(s: Store, b: BidDB, fileName: string, buf: Buffer, kindIn: string, editionIn?: string): Promise<{ src: BidSource; cached: boolean }> {
  const ext = path.extname(fileName).slice(1).toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) throw bad(`허용하지 않는 형식입니다(.${ext || '없음'}). PDF·DOCX·PPTX·HWP만 올릴 수 있습니다`, { file: '허용하지 않는 형식' });
  if (buf.length > MAX_MB * 1024 * 1024) throw bad(`파일이 너무 큽니다. 최대 ${MAX_MB}MB까지 올릴 수 있습니다`, { file: '크기 초과' });
  if (!buf.length) throw bad('빈 파일입니다', { file: '빈 파일' });
  const kind = (KINDS.includes(kindIn as SourceKind) ? kindIn : 'RFP') as SourceKind;
  const base = safeName(path.basename(fileName, '.' + ext)); // 경로 문자 제거(업로드 파일명 조작 방지)
  // 같은 이름이 있으면 덮어쓰지 않고 새 판으로 저장한다
  let stored = `${base}.${ext}`; let n = 1;
  const dup = fs.existsSync(s.bidPath(b, 'source', stored));
  while (fs.existsSync(s.bidPath(b, 'source', stored))) stored = `${base}.v${++n}.${ext}`;
  const file = s.bidPath(b, 'source', stored);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf, { flag: 'wx' }); try { fs.chmodSync(file, 0o444); } catch { /* 읽기 전용 표시 실패는 무시 */ }
  const src: BidSource = { id: s.nextId('SRC'), fileName: stored, kind, edition: editionIn || String(b.bid.rfpYear), pageCount: null, status: 'pending', missingPages: [] };
  if (dup) src.note = '같은 이름 파일이 있어 새 판으로 저장했습니다(원본은 지우지 않음)';
  if (ext === 'hwp') {
    src.status = 'failed'; src.note = 'HWP는 추출하지 않습니다. PDF 변환본이 필요합니다. PDF로 저장해 함께 올려 주세요';
    b.sources.push(src); s.persist(b); return { src, cached: false };
  }
  try {
    const cacheDir = s.bidPath(b, 'source', '.extract');
    const { ex, cached } = await extractFile(file, buf, cacheDir);
    if (cached) log.info('extract cache hit', { sourceId: src.id });
    const map = path.join(cacheDir, 'by-name.json');
    let m: Record<string, string> = {}; try { m = JSON.parse(fs.readFileSync(map, 'utf8')); } catch { /* 처음 */ }
    m[stored] = ex.hash; atomicWrite(map, JSON.stringify(m));
    const missing = ex.pages.filter((p) => p.status === 'missing').map((p) => p.pdfPage);
    src.pageCount = ex.pageCount; src.missingPages = [...missing, ...ex.gaps];
    src.status = ex.pages.length === 0 ? 'failed' : src.missingPages.length ? 'partial' : 'done';
    const notes = [src.note, ex.pages.length === 0 && '추출된 텍스트가 없습니다', missing.length && `PDF ${missing.join('·')}쪽은 이미지·빈 쪽이라 미추출입니다`, ex.gaps.length && `인쇄면 ${ex.gaps.join('·')}쪽이 이어지지 않아 빠진 쪽으로 봅니다`, ex.twoUp && '2쪽 모아찍기(인쇄면 2쪽 = PDF 1쪽)'].filter(Boolean);
    if (notes.length) src.note = notes.join(' · ');
    b.sources.push(src); b.bid.updatedAt = now(); s.persist(b);
    return { src, cached };
  } catch (e) {
    src.status = 'failed'; src.note = `추출하지 못했습니다: ${(e as Error).message.slice(0, 120)}`;
    b.sources.push(src); s.persist(b); return { src, cached: false };
  }
}
void sha256;
