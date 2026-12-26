const path = require('path');
import { fakeSupabase, loadFunction, post, mockGroq } from '../support/edge.mjs';

const allowed = { consume_rate_limit: { data: true, error: null } };

afterEach(() => vi.unstubAllGlobals());

describe('crisis screening', () => {
  const samples = [
    ['I want to die', true],
    ['I have been thinking about suicide', true],
    ['I am not going to hurt myself', false],
    ['I am not sure, but I want to end my life', true],
    ['why not kill myself', true],
    ['Work was tiring today', false],
  ];

  it('client and server screens agree', async () => {
    const client = require(path.join(__dirname, '..', '..', 'crisis_screen.js'));
    const { hasAcuteRisk } = await import('../../../supabase/functions/_shared/safety.ts');
    samples.forEach(([text, expected]) => {
      expect(client.screenForAcuteRisk(text).triggered, text).toBe(expected);
      expect(hasAcuteRisk(text), text).toBe(expected);
    });
  });

  it.each(['chat', 'story', 'quote'])('%s returns the safety reply without calling the model', async (mode) => {
    const fetchMock = mockGroq({});
    const handler = await loadFunction('analyze-journal', fakeSupabase({ rpc: allowed }));
    const body = await (await handler(post({ mode, text: 'I want to die' }))).json();
    expect(body.safety).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('consent', () => {
  const denied = { sentiment: false, pragmatic: false, temporal: false, goal_inference: false, ai_full_history: false };

  it('denies every scope when consent cannot be loaded', async () => {
    const { loadConsent } = await import('../../../supabase/functions/_shared/common.ts');
    const scopes = await loadConsent(fakeSupabase({ errors: { user_consent_scopes: 'down' } }), 'user-1');
    expect(scopes).toEqual(denied);
  });

  it('strips sentiment from analysis when sentiment consent is off', async () => {
    mockGroq({ sentiment: 'Negative', sentimentScore: 10, emotionWords: ['sad'] });
    const client = fakeSupabase({ rpc: allowed, tables: { user_consent_scopes: [{ sentiment: false }] } });
    const handler = await loadFunction('analyze-journal', client);
    const body = await (await handler(post({ mode: 'analyze', text: 'A sad day.' }))).json();
    expect(body).toMatchObject({ sentiment: 'Neutral', sentimentScore: null, emotionWords: [] });
  });

  it('does not read history for insights without full-history consent', async () => {
    const fetchMock = mockGroq({});
    const client = fakeSupabase({ rpc: allowed, tables: { user_consent_scopes: [{ ai_full_history: false }] } });
    const handler = await loadFunction('analyze-journal', client);
    const body = await (await handler(post({ mode: 'insights' }))).json();
    expect(body.disabled).toBe(true);
    expect(client.calls.some((c) => c.table === 'journal_entries')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('temporal-lstm stays disabled without temporal consent', async () => {
    const client = fakeSupabase({ tables: { user_consent_scopes: [{ temporal: false }] } });
    const handler = await loadFunction('temporal-lstm', client);
    const body = await (await handler(post({ mode: 'update', sentiment_score: 20 }))).json();
    expect(body.disabled).toBe(true);
    expect(client.calls.some((c) => c.op !== 'select')).toBe(false);
  });
});
