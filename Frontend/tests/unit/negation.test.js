const path = require('path');

describe('emotion negation', () => {
  const sentiment = require(path.join(__dirname, '..', '..', 'sentiment_lexicon.js'));

  it('reads negation from the original sentence', () => {
    expect(sentiment.isNegatedInText('I am not happy today.', 'happy')).toBe(true);
    expect(sentiment.isNegatedInText("I wasn't sad at all.", 'sad')).toBe(true);
  });

  it('does not carry negation across clauses', () => {
    expect(sentiment.isNegatedInText('It was not easy, happy anyway.', 'happy')).toBe(false);
  });
});
