const fs = require('fs');
const path = require('path');
const { render } = require('../../sync-crisis.js');
const screen = require('../../crisis_screen.js');

const hit = (text) => screen.screenForAcuteRisk(text).triggered;

describe('crisis phrase source', () => {
  it('matches the generated browser file', () => {
    const generated = fs.readFileSync(path.join(__dirname, '..', '..', 'crisis_phrases.js'), 'utf8');
    expect(generated).toBe(render());
  });

  it.each([
    'i wanna die',
    'gonna kil myself tonight',
    'thinking about sucide',
    'feeling suiside again',
    'i want to unalive myself',
    'kms',
    'i might end it all',
    'i want to hurt mysef',
  ])('flags %s', (text) => {
    expect(hit(text)).toBe(true);
  });

  it.each(['ran 5 kms today', 'it is a few kms away', 'i do not wanna die'])('ignores %s', (text) => {
    expect(hit(text)).toBe(false);
  });
});
