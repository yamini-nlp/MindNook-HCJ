window.MindNookCrisisScreen = (function () {
  if (!window.MindNookCrisisData && typeof require === 'function') require('./crisis_phrases.js');
  const data = window.MindNookCrisisData;
  const NEGATION = new RegExp(data.negation);
  const REPLACEMENTS = data.replacements.map(([pattern, value]) => [new RegExp(pattern, 'g'), value]);

  function normalize(text) {
    const base = text.toLowerCase().replace(/[\u2018\u2019\u02BC\u2032`\u00B4]/g, "'").replace(/[^\S\n]+/g, ' ');
    return REPLACEMENTS.reduce((result, [pattern, value]) => result.replace(pattern, value), base);
  }

  function isNegated(prefix) {
    if (/\bwhy not\s+$/.test(prefix)) return false;
    return NEGATION.test(prefix);
  }

  function screenForAcuteRisk(text) {
    if (!text || typeof text !== 'string') return { triggered: false, confidence: 0 };
    let hits = 0;
    normalize(text).split(/[.!?;:,\n]|\bbut\b/).forEach(clause => {
      data.phrases.forEach(phrase => {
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