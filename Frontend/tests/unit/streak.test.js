const path = require('path');

describe('writing streak', () => {
  let history;

  beforeAll(() => {
    require(path.join(__dirname, '..', '..', 'app.js'));
    history = window.MindNookHistory;
  });

  const daysAgo = (n) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - n);
    return { created_at: d.toISOString() };
  };

  it('keeps yesterday\u2019s streak before today\u2019s entry is written', () => {
    expect(history.computeStreak([daysAgo(1), daysAgo(2)])).toBe(2);
  });

  it('is not capped at 20 days', () => {
    expect(history.computeStreak(Array.from({ length: 45 }, (_, i) => daysAgo(i)))).toBe(45);
  });
});
