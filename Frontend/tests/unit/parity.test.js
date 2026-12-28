const path = require('path');
const { loadFrontendModules } = require('../support/load_frontend');
const screen = require(path.join(__dirname, '..', '..', 'crisis_screen.js'));

const load = async () => ({
  core: await import('../../../supabase/functions/pragmatic-analysis/core_logic.ts'),
  safety: await import('../../../supabase/functions/_shared/safety.ts'),
});

const TEXTS = [
  'Today was the worst day ever. Everything is ruined. Nothing works!',
  'I had a calm walk and felt fine, although work was busy.',
  'I always fail. Everyone hates me. It is hopeless!!!',
  'best day, totally perfect!',
  '',
];

const CRISIS_TEXTS = [
  'I want to die',
  'I do not want to die',
  'I have been thinking about suicide',
  'why not kill myself',
  'This homework is killing me',
  'I wanna end my life, but not today',
  'A quiet and ordinary evening',
];

describe('browser and server logic stay in step', () => {
  it('scores hyperbole the same way', async () => {
    const { core } = await load();
    const { hyperbole } = loadFrontendModules();
    TEXTS.forEach(text => expect(hyperbole.scoreHyperbole(text)).toEqual(core.scoreHyperbole(text)));
  });

  it('applies the hyperbole guard the same way', async () => {
    const { core } = await load();
    const { baseline } = loadFrontendModules();
    ['Negative', 'Neutral'].forEach(sentiment => {
      [null, 0.4, 0.9].forEach(sentimentConfidence => {
        ['stable', 'declining', 'improving', 'insufficient data'].forEach(label => {
          [0.2, 0.55, 0.9].forEach(score => {
            const l1 = { sentiment, sentimentConfidence, negativeWordCount: 3, positiveWordCount: 1 };
            const l3 = { label, direction: 'neutral', slope: 0 };
            expect(baseline.contextCollapseGuard(l1, l3, { score })).toEqual(core.contextCollapseGuard(l1, l3, { score }));
          });
        });
      });
    });
  });

  it('computes utility the same way', async () => {
    const { core } = await load();
    const { utility } = loadFrontendModules();
    const weights = core.DEFAULT_UTILITY_WEIGHTS;
    core.ACTIONS.forEach(action => {
      ['Positive', 'Neutral', 'Negative'].forEach(sentiment => {
        ['up', 'neutral', 'down'].forEach(direction => {
          [[], [20, 25, 30], [70, 60, 80]].forEach(history => {
            const l1 = { sentiment, positiveWordCount: 2, negativeWordCount: 2 };
            const l2 = { dominant: 'help-seeking', distribution: {} };
            const l3 = { direction, label: 'stable', slope: 0 };
            const l4 = { score: 70, label: 'Partially aligned' };
            const browser = utility.computeDecomposedUtility(action, { l1, l2, l3, l4, entryHistory: history.map(sentiment_score => ({ sentiment_score })), inferenceDepth: 1, autonomyPreference: 0.5 }, weights);
            const server = core.computeDecomposedUtility(action, l1, l2, l3, l4, history, 1, 0.5, weights);
            expect(browser.utility).toBe(server.utility);
            expect(browser.breakdown).toEqual(server.breakdown);
          });
        });
      });
    });
  });

  it('screens for acute risk the same way', async () => {
    const { safety } = await load();
    CRISIS_TEXTS.forEach(text => expect(screen.screenForAcuteRisk(text).triggered).toBe(safety.hasAcuteRisk(text)));
  });
});
