if (typeof window === 'undefined') { global.window = global; }
window.MindNookSentiment = (function () {
  const POSITIVE = new Set(["happy", "happiness", "joy", "joyful", "glad", "grateful", "gratitude", "thankful", "love", "loved", "loving", "hopeful", "hope", "peace", "peaceful", "calm", "content", "contented", "proud", "pride", "excited", "excitement", "inspired", "inspiration", "motivated", "motivation", "amazing", "wonderful", "fantastic", "great", "good", "excellent", "beautiful", "blessed", "cheerful", "delight", "delighted", "energised", "energized", "enthusiastic", "optimistic", "pleased", "positive", "radiant", "refreshed", "satisfied", "uplifted", "warm", "bright", "elated", "ecstatic", "confident", "empowered", "fulfilled", "lively", "playful", "serene", "sunny", "thrilled", "victorious", "vibrant", "alive", "appreciative", "brave", "caring", "charmed", "creative", "eager", "free", "generous", "gentle", "glowing", "graceful", "healing", "honest", "imaginative", "kind", "light", "mindful", "nurturing", "open", "patient", "receptive", "resilient", "safe", "strong", "tender", "trusting", "whole", "wise", "fun", "laugh", "smile", "smiling", "enjoy", "enjoyed", "enjoying", "celebrate", "celebration", "achievement", "accomplish", "accomplished", "success", "successful", "progress", "grow", "growth", "adventure"]);
  const NEGATIVE = new Set(["sad", "sadness", "angry", "anger", "tired", "tiredness", "stress", "stressed", "worry", "worried", "fear", "fearful", "lonely", "loneliness", "hurt", "pain", "painful", "lost", "dark", "difficult", "struggle", "struggling", "hopeless", "anxious", "anxiety", "frustrated", "frustration", "overwhelmed", "exhausted", "exhaustion", "upset", "depressed", "depression", "nervous", "scared", "terrible", "awful", "horrible", "miserable", "disappointed", "disappointment", "annoyed", "confused", "helpless", "weak", "broken", "cry", "crying", "tears", "grief", "grieving", "regret", "regretful", "shame", "ashamed", "guilt", "guilty", "hate", "hatred", "bored", "boredom", "burned", "burnout", "chaos", "chaotic", "cruel", "defeated", "desperate", "doubt", "dread", "dull", "empty", "fail", "failure", "gloomy", "heavy", "hollow", "ignored", "insecure", "irritated", "jealous", "meaningless", "numb", "panicked", "paralysed", "paralyzed", "powerless", "rejection", "resentment", "restless", "shattered", "silent", "sorrow", "stuck", "suffering", "tense", "tension", "tragic", "trapped", "troubled", "uncertain", "uncomfortable", "unfair", "unhappy", "unloved", "unworthy", "useless", "vulnerable", "worthless", "wrong", "mistake", "mistakes", "hard", "bad", "worse", "worst", "never", "cannot", "alone", "miss", "missing"]);
  const NEGATION = new Set(["not", "never", "no", "without", "hardly", "barely", "scarcely", "neither", "nor", "cannot", "cant", "can't", "won't", "don't", "doesn't", "didn't", "isn't", "aren't", "wasn't", "weren't"]);
  const SUFFIXES = [/ing$/, /ed$/, /ly$/, /ness$/, /ful$/, /less$/, /s$/];

  function tokenise(text) {
    return text.toLowerCase().replace(/['’‘]/g, '').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(w => w.length > 2);
  }

  function isNegationWord(word) {
    return NEGATION.has(word) || NEGATION.has(word.replace(/nt$/, "n't"));
  }

  function countTone(text) {
    const words = tokenise(text);
    let pos = 0;
    let neg = 0;
    const posFound = [];
    const negFound = [];
    words.forEach((word, i) => {
      const negated = words.slice(Math.max(0, i - 3), i).some(isNegationWord);
      const forms = [word, ...SUFFIXES.map(suffix => word.replace(suffix, ''))];
      const isPositive = forms.some(f => POSITIVE.has(f));
      const isNegative = forms.some(f => NEGATIVE.has(f));
      if (!isPositive && !isNegative) return;
      if (isPositive !== negated) {
        pos++;
        posFound.push(word);
      } else {
        neg++;
        negFound.push(word);
      }
    });
    return {
      pos,
      neg,
      neu: Math.max(0, words.length - pos - neg),
      total: words.length,
      posFound: [...new Set(posFound)].slice(0, 6),
      negFound: [...new Set(negFound)].slice(0, 6)
    };
  }

  function isNegatedInText(text, word) {
    const target = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!target) return false;
    let seen = 0;
    let negated = 0;
    String(text || '').toLowerCase().replace(/['’‘]/g, '').split(/[.!?;,\n]|\bbut\b/).forEach(clause => {
      const words = clause.split(/[^a-z]+/).filter(Boolean);
      words.forEach((current, i) => {
        if (current !== target) return;
        seen++;
        if (words.slice(Math.max(0, i - 3), i).some(isNegationWord)) negated++;
      });
    });
    return seen > 0 && negated === seen;
  }

  return { POSITIVE, NEGATIVE, NEGATION, tokenise, countTone, isNegatedInText };
})();
if (typeof module !== 'undefined' && module.exports) { module.exports = window.MindNookSentiment; }
