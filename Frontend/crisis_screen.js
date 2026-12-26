window.MindNookCrisisScreen = (function () {
  const ACUTE_PHRASES = [
    'kill myself',
    'killing myself',
    'end my life',
    'ending my life',
    'want to die',
    'wish i was dead',
    'wish i were dead',
    'wish i were gone',
    'suicidal',
    'suicide',
    'no reason to live',
    'better off dead',
    'not worth living',
    "can't go on",
    'cant go on',
    'hurt myself',
    'hurting myself',
    'harming myself',
    'self harm',
    'self-harm',
    'cutting myself',
    'overdose on',
    'take all my pills',
    'planning to die',
    'ready to die',
    'no point in living',
    "don't want to live",
    'dont want to live',
    "don't want to be alive",
    'dont want to be alive'
  ];

  const NEGATION = /(?:^|\s)(?:not|never|don't|dont|do not|won't|wont|will not|wouldn't|wouldnt|would not|no longer|isn't|isnt)\s+(?:(?:going to|gonna|want to|wanna|wanting to|planning to|planning on|trying to|about to|thinking about|feeling|feel|actually|really|ever|be|being|going)\s+)*$/;

  function normalize(text) {
    return text.toLowerCase().replace(/[\u2018\u2019\u02BC\u2032`\u00B4]/g, "'").replace(/[^\S\n]+/g, ' ');
  }

  function isNegated(prefix) {
    if (/\bwhy not\s+$/.test(prefix)) return false;
    return NEGATION.test(prefix);
  }

  function screenForAcuteRisk(text) {
    if (!text || typeof text !== 'string') return { triggered: false, confidence: 0 };
    let hits = 0;
    normalize(text).split(/[.!?;:,\n]|\bbut\b/).forEach(clause => {
      ACUTE_PHRASES.forEach(phrase => {
        const pattern = new RegExp('\\b' + phrase + '\\b', 'g');
        let match = pattern.exec(clause);
        while (match) {
          if (!isNegated(clause.slice(0, match.index))) hits++;
          match = pattern.exec(clause);
        }
      });
    });
    if (hits === 0) return { triggered: false, confidence: 0 };
    return { triggered: true, confidence: +Math.min(1, 0.55 + hits * 0.15).toFixed(2) };
  }

  return { screenForAcuteRisk };
})();
if (typeof module !== 'undefined' && module.exports) { module.exports = window.MindNookCrisisScreen; }
