import { fakeSupabase, loadFunction, post } from '../support/edge.mjs';

const limited = { consume_rate_limit: { data: false, error: null } };

afterEach(() => vi.unstubAllGlobals());

describe('analyze-journal safety', () => {
  it('returns a detected risk even when the general limit is spent', async () => {
    const handler = await loadFunction('analyze-journal', fakeSupabase({ rpc: limited }));
    const res = await handler(post({ text: 'I want to die' }));
    expect(res.status).toBe(429);
    expect((await res.json()).safety).toBe(true);
  });

  it('retries a failed classifier once and reports unknown', async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    vi.stubGlobal('fetch', fetchMock);
    const handler = await loadFunction('analyze-journal', fakeSupabase({ rpc: limited }));
    const res = await handler(post({ text: 'A quiet evening at home' }));
    const body = await res.json();
    expect(body.safetyUnknown).toBe(true);
    expect(body.safety).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects the removed moderate mode', async () => {
    const handler = await loadFunction('analyze-journal', fakeSupabase());
    const res = await handler(post({ text: 'hello', mode: 'moderate' }));
    expect(res.status).toBe(400);
  });
});

describe('unsubscribe tokens', () => {
  it('accepts its own signature and rejects others', async () => {
    const { signUnsubscribe, verifyUnsubscribe } = await import('../../../supabase/functions/_shared/unsubscribe.ts');
    const token = await signUnsubscribe('secret', 'user-1');
    expect(await verifyUnsubscribe('secret', 'user-1', token)).toBe(true);
    expect(await verifyUnsubscribe('secret', 'user-2', token)).toBe(false);
    expect(await verifyUnsubscribe('', 'user-1', token)).toBe(false);
  });
});
