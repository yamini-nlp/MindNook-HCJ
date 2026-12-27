import data from "./crisis_phrases.json" with { type: "json" };

const NEGATION = new RegExp(data.negation);
const REPLACEMENTS = data.replacements.map(([pattern, value]) => [new RegExp(pattern, "g"), value] as const);

function normalize(text: string) {
  const base = text.toLowerCase().replace(/[\u2018\u2019\u02BC\u2032`\u00B4]/g, "'").replace(/[^\S\n]+/g, " ");
  return REPLACEMENTS.reduce((result, [pattern, value]) => result.replace(pattern, value), base);
}

function isNegated(prefix: string) {
  if (/\bwhy not\s+$/.test(prefix)) return false;
  return NEGATION.test(prefix);
}

export function hasAcuteRisk(text: unknown): boolean {
  if (!text || typeof text !== "string") return false;
  return normalize(text).split(/[.!?;:,\n]|\bbut\b/).some((clause) =>
    data.phrases.some((phrase) => {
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