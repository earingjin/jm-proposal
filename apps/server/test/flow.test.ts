import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { start, type TestApp } from './helpers';

let t: TestApp;
beforeAll(async () => { t = await start(); });
afterAll(async () => { await t.close(); });

describe('전체 흐름(내장 예시 어댑터)', () => {
  it('예시 입찰 → 분석 → 적합도 → 전략 → 목차 → 초안 → 검사 → 리허설', async () => {
    const sample = await t.call('POST', '/bids/sample');
    expect(sample.status).toBe(200);
    const id = sample.body.id as string;
    for (const k of ['analyze', 'fit', 'strategy', 'outline', 'draft', 'review', 'rehearsal']) {
      const j = await t.job(id, k);
      expect(j.status, `${k}: ${j.error}`).toBe('done');
    }
    const ov = await t.call('GET', `/bids/${id}`);
    expect(ov.status).toBe(200);
    const cw = await t.call('GET', `/bids/${id}/crosswalk`);
    expect(cw.body.crosswalk.coveragePct).toBeGreaterThan(0);
    const rounds = await t.call('GET', `/bids/${id}/reviews`);
    expect(rounds.body.length).toBe(1);
  });
});
