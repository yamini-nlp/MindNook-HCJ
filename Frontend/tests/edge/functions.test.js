import { fakeSupabase, loadFunction, post } from '../support/edge.mjs';

const names = ['analyze-journal', 'preference-learning', 'privacy-delete', 'privacy-export', 'research-metrics', 'user-history'];

describe('authentication', () => {
  it.each(names)('%s rejects a request without a token', async (name) => {
    const handler = await loadFunction(name, fakeSupabase({ user: null }));
    expect((await handler(post({}, null))).status).toBe(401);
  });
});

describe('analyze-journal', () => {
  it('returns 429 when rate limited', async () => {
    const client = fakeSupabase({ rpc: { consume_rate_limit: { data: false, error: null } } });
    const handler = await loadFunction('analyze-journal', client);
    expect((await handler(post({ mode: 'analyze', text: 'hello' }))).status).toBe(429);
  });
});

describe('preference-learning', () => {
  const feedback = (rating, action = 'intervene') => Array.from({ length: 10 }, () => ({ rating, action }));

  async function run(tables, body = {}) {
    const client = fakeSupabase({ tables });
    const handler = await loadFunction('preference-learning', client);
    const json = await (await handler(post(body))).json();
    return { client, json };
  }

  it('adjusts weights after repeated over-intervention complaints', async () => {
    const { client, json } = await run({ action_feedback: feedback('down'), user_preferences: [{}] });
    expect(json.adjusted).toBe(true);
    expect(json.new_weights.lambda_autonomy).toBeCloseTo(0.12);
    expect(client.calls.some((c) => c.table === 'user_preferences' && c.op === 'update')).toBe(true);
  });

  it('waits for ten feedback events', async () => {
    const { json } = await run({ action_feedback: feedback('down').slice(0, 9) });
    expect(json.reason).toBe('insufficient_feedback');
  });

  it('counts a thumbs-down on encourage as under-intervention', async () => {
    const { json } = await run({ action_feedback: feedback('down', 'encourage'), user_preferences: [{}] });
    expect(json.adjusted).toBe(true);
    expect(json.new_weights.cfn_weight).toBeGreaterThan(0.6);
  });

  it('does not adjust after positive feedback', async () => {
    const { json } = await run({ action_feedback: [{ rating: 'up', action: 'support' }, ...feedback('down')] });
    expect(json.reason).toBe('no_new_complaint');
  });

  it('reverts to the defaults when no calibration is stored', async () => {
    const { json } = await run({ user_preferences: [{}] }, { revert: true });
    expect(json.weights.w_task).toBe(0.4);
  });

  it('reverts to the chosen calibration', async () => {
    const user_preferences = [{ calibration_baseline: { cfp_weight: 0.25, cfn_weight: 0.75 } }];
    const { json } = await run({ user_preferences }, { revert: true });
    expect(json.weights).toMatchObject({ cfp_weight: 0.25, cfn_weight: 0.75 });
  });
});

describe('privacy', () => {
  it('requires the confirmation phrase before deleting', async () => {
    const client = fakeSupabase();
    const handler = await loadFunction('privacy-delete', client);
    expect((await handler(post({ confirmationPhrase: 'no' }))).status).toBe(400);
    expect(client.calls).toHaveLength(0);
  });

  it('deletes only the signed-in user rows', async () => {
    const client = fakeSupabase();
    const handler = await loadFunction('privacy-delete', client);
    expect((await handler(post({ confirmationPhrase: 'DELETE MY DATA' }))).status).toBe(200);
    expect(client.calls).toHaveLength(0);
    expect(client.rpcCalls).toContainEqual({ name: 'delete_user_data', args: { p_user_id: 'user-1' } });
  });

  it('exports every table scoped to the user', async () => {
    const client = fakeSupabase({ tables: { journal_entries: [{ id: 1 }] } });
    const handler = await loadFunction('privacy-export', client);
    const body = await (await handler(post())).json();
    expect(body.journal_entries).toEqual([{ id: 1 }]);
    client.calls.forEach((c) => expect(c.filters).toContainEqual(['user_id', 'user-1']));
  });
});

describe('user-history', () => {
  it('hides sentiment scores without consent', async () => {
    const client = fakeSupabase({
      tables: { user_consent_scopes: [{ sentiment: false }] },
      rpc: { get_user_history: { data: [{ x: 1, t: 't', s: 80, entry: { id: 1, sentiment_score: 80 } }], error: null } },
    });
    const handler = await loadFunction('user-history', client);
    const { history } = await (await handler(post({ limit: 5 }))).json();
    expect(history[0].s).toBeNull();
    expect(history[0].sentiment_score).toBeUndefined();
  });
});

describe('research-metrics', () => {
  it('computes feedback rates', async () => {
    const client = fakeSupabase({ tables: { action_feedback: [{ action: 'support', rating: 'down' }, { action: 'affirm', rating: 'up' }] } });
    const handler = await loadFunction('research-metrics', client);
    const body = await (await handler(post())).json();
    expect(body.false_intervention_rate).toBe(1);
    expect(body.user_perceived_appropriateness).toBe(0.5);
  });
});

describe('pragmatic-analysis', () => {
  it('returns 429 without calling the model when rate limited', async () => {
    const { createHandler } = await import('../../../supabase/functions/pragmatic-analysis/handler.ts');
    const groqFetch = vi.fn();
    const client = fakeSupabase({ rpc: { consume_rate_limit: { data: false, error: null } } });
    const handler = createHandler({ env: { get: () => 'key' }, createSupabaseClient: () => client, groqFetch });
    expect((await handler(post({ type: 'combined', content: 'hello' }))).status).toBe(429);
    expect(groqFetch).not.toHaveBeenCalled();
  });

  it.each(['pragmatic', 'goal'])('rejects the removed %s request type', async (type) => {
    const { createHandler } = await import('../../../supabase/functions/pragmatic-analysis/handler.ts');
    const groqFetch = vi.fn();
    const handler = createHandler({ env: { get: () => 'key' }, createSupabaseClient: () => fakeSupabase(), groqFetch });
    expect((await handler(post({ type, content: 'hello' }))).status).toBe(400);
    expect(groqFetch).not.toHaveBeenCalled();
  });
});
