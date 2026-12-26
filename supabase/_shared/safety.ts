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

function normalize(text: string) {
  return text.toLowerCase().replace(/[\u2018\u2019\u02BC\u2032`\u00B4]/g, "'").replace(/[^\S\n]+/g, " ");
}

function isNegated(prefix: string) {
  if (/\bwhy not\s+$/.test(prefix)) return false;
  return NEGATION.test(prefix);
}

export function hasAcuteRisk(text: unknown): boolean {
  if (!text || typeof text !== "string") return false;
  return normalize(text).split(/[.!?;:,\n]|\bbut\b/).some((clause) =>
    ACUTE_PHRASES.some((phrase) => {
      const pattern = new RegExp("\\b" + phrase + "\\b", "g");
      let match = pattern.exec(clause);
      while (match) {
        if (!isNegated(clause.slice(0, match.index))) return true;
        match = pattern.exec(clause);
      }
      return false;
    })
  );
}

export const SAFETY_REPLY =
  "I'm really glad you wrote this down, and I'm concerned about your safety. Please contact a crisis line or your local emergency number now, and if you can, tell someone you trust and ask them to stay with you. You deserve support from a person right now.";