function fakeSupabase({ user = { id: 'user-1' }, tables = {}, errors = {}, rpc = {} } = {}) {
  const calls = [];
  const rpcCalls = [];
  function from(table) {
    let window = null;
    const call = { table, op: 'select', payload: null, filters: [] };
    calls.push(call);
    const result = () => {
      const all = tables[table] || [];
      const rows = window ? all.slice(window[0], window[1] + 1) : all;
      return { data: errors[table] ? null : rows, error: errors[table] ? { message: errors[table] } : null, count: rows.length };
    };
    const single = async () => {
      const res = result();
      return { data: res.data ? res.data[0] || null : null, error: res.error };
    };
    const query = {
      range: (from, to) => { window = [from, to]; return query; },
      maybeSingle: single,
      single,
      then: (resolve, reject) => Promise.resolve(result()).then(resolve, reject),
    };
    ['select', 'order', 'limit', 'gte', 'gt', 'lte', 'ilike'].forEach((name) => { query[name] = () => query; });
    ['eq', 'in'].forEach((name) => {
      query[name] = (column, value) => { call.filters.push([column, value]); return query; };
    });
    ['insert', 'update', 'upsert', 'delete'].forEach((name) => {
      query[name] = (payload) => { call.op = name; call.payload = payload; return query; };
    });
    return query;
  }
  return {
    calls,
    rpcCalls,
    from,
    auth: { getUser: async () => ({ data: { user }, error: user ? null : { message: 'no user' } }) },
    rpc: (name, args) => {
      rpcCalls.push({ name, args });
      const result = rpc[name] || { data: name.includes('rate_limit') ? true : null, error: null };
      const promise = Promise.resolve(result);
      promise.range = (from, to) => Promise.resolve({ ...result, data: Array.isArray(result.data) ? result.data.slice(from, to + 1) : result.data });
      return promise;
    },
  };
}

async function loadFunction(name, client) {
  const env = {
    SUPABASE_URL: 'http://local',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'service',
    GROQ_API_KEY: 'groq',
  };
  globalThis.Deno = {
    env: { get: (key) => env[key] },
    serve: (handler) => { globalThis.__served = handler; },
  };
  globalThis.__createClient = () => client;
  vi.resetModules();
  await import(`../../../supabase/functions/${name}/index.ts`);
  return globalThis.__served;
}

function post(body = {}, token = 'user-token') {
  return new Request('http://local/fn', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}

function mockGroq(content) {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] }),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export { fakeSupabase, loadFunction, post, mockGroq };