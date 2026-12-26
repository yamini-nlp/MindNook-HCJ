const path = require('path');
const screen = require(path.join(__dirname, '..', '..', 'crisis_screen.js'));

const hit = (text) => screen.screenForAcuteRisk(text).triggered;

describe('crisis screening', () => {
  it('flags risk phrases after unrelated words that contain "not"', () => {
    expect(hit('Nothing matters and I want to die')).toBe(true);
    expect(hit('Another day where I want to die')).toBe(true);
  });

  it('does not treat negators in another clause as negation', () => {
    expect(hit("I can't do this anymore, I want to die")).toBe(true);
    expect(hit('I am not okay but I want to die')).toBe(true);
    expect(hit('I used to cope. I want to die')).toBe(true);
  });

  it('matches curly apostrophes', () => {
    expect(hit('I can\u2019t go on')).toBe(true);
    expect(hit('I don\u2019t want to live')).toBe(true);
  });

  it('suppresses direct negation only', () => {
    expect(hit('I am not suicidal')).toBe(false);
    expect(hit('I do not want to die')).toBe(false);
    expect(hit('Why not kill myself')).toBe(true);
  });
});
