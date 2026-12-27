import { fakeSupabase, loadFunction, post, mockGroq } from '../support/edge.mjs';
const { loadFrontendModules } = require('../support/load_frontend.js');

afterEach(() => vi.unstubAllGlobals());

describe('audit fixes', () => {
  it('detects a question mid-text', () => {
    const { baseline } = loadFrontendModules();
    expect(baseline.classifyPragmatic('Today went fine. Maybe this will last?').distribution.question).toBe(50);
  });

  it('matches client and server weight normalisation', async () => {
    const { utility } = loadFrontendModules();
    const server = await import('../../../supabase/functions/pragmatic-analysis/core_logic.ts');
    const raw = { w_task: 0.9, w_safety: 0.6, lambda_privacy: 0.8, lambda_autonomy: 0.8 };
    expect(utility.normalizeWeights(raw)).toEqual(server.normalizeWeights(raw));
  });

  it('matches reworded goals', async () => {
    const { isSimilarGoal } = await import('../../../supabase/functions/pragmatic-analysis/core_logic.ts');
    expect(isSimilarGoal('manage stress', 'reduce my anxiety')).toBe(true);
    expect(isSimilarGoal('manage stress', 'improve writing')).toBe(false);
  });

  it('keeps the weight sum and preset cost total after learning', async () => {
    const client = fakeSupabase({ tables: {
      action_feedback: Array.from({ length: 10 }, () => ({ rating: 'down', action: 'intervene', created_at: '2026-01-01' })),
      user_preferences: [{ w_task: 0.6, w_safety: 0.2, lambda_privacy: 0.15, lambda_autonomy: 0.05, cfp_weight: 0.7, cfn_weight: 0.7,
        calibration_baseline: { cfp_weight: 0.7, cfn_weight: 0.7, w_task: 0.6, w_safety: 0.2, lambda_privacy: 0.15, lambda_autonomy: 0.05 } }],
    } });
    const handler = await loadFunction('preference-learning', client);
    const { new_weights: w } = await (await handler(post({}))).json();
    expect(w.w_task + w.w_safety + w.lambda_privacy + w.lambda_autonomy).toBeCloseTo(1);
    expect(w.cfp_weight + w.cfn_weight).toBeCloseTo(1.4);
  });

  it('rejects an invalid date', async () => {
    const handler = await loadFunction('research-metrics', fakeSupabase());
    expect((await handler(post({ from: 'nope' }))).status).toBe(400);
  });

  it('pages past 1000 rows', async () => {
    const journal_entries = Array.from({ length: 2300 }, (_, id) => ({ id }));
    const handler = await loadFunction('privacy-export', fakeSupabase({ tables: { journal_entries } }));
    expect((await (await handler(post())).json()).journal_entries).toHaveLength(2300);
  });

  it('moderates inside the chat request', async () => {
    const client = fakeSupabase();
    const handler = await loadFunction('analyze-journal', client);
    mockGroq({ violations: [] });
    const body = await (await handler(post({ mode: 'chat', text: 'hello there' }))).json();
    expect(body.usedFallback).toBe(false);
    expect(client.rpcCalls.filter((c) => c.name === 'consume_rate_limit')).toHaveLength(1);
  });
});
