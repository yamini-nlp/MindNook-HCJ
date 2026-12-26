const path = require('path');

const load = (file) => require(path.join(__dirname, '..', '..', file));

describe('shared modules', () => {
  it('counts tone and flips negated words', () => {
    const { countTone } = load('sentiment_lexicon.js');
    expect(countTone('I am happy and calm')).toMatchObject({ pos: 2, neg: 0 });
    expect(countTone("I don't feel happy")).toMatchObject({ pos: 0, neg: 1 });
  });

  it('keeps hyperbole scoring identical on client and server', async () => {
    const client = load('hyperbole_lexicon.js');
    const server = await import('../../../supabase/functions/pragmatic-analysis/core_logic.ts');
    expect(server.SUPERLATIVE_MARKERS).toEqual(client.SUPERLATIVE_MARKERS);
    ['Worst day ever! Everything is ruined!', 'A calm, ordinary day.', ''].forEach((text) => {
      expect(server.scoreHyperbole(text)).toEqual(client.scoreHyperbole(text));
    });
  });

  it('enables the weight sliders', () => {
    expect(load('utility_decomposition.js').WEIGHTS_CONFIGURABLE).toBe(true);
  });
});
