export interface Period { label: string; start: number; end: number; range: string }

const DAY = 86400000;
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, couple: 2, few: 3 };
const ADVICE = /\b(how|what)\s+(can|could|should|do|might)\s+(i|we)\b/i;
const ASKS = /^\s*(so\s+|and\s+|hey\s+|ok(ay)?\s+)?((can|could|would)\s+you\s+|please\s+)?(why|how|what|when|which|did|was|were|have|has|am|is|do|does|summari[sz]e|recap|review|analy[sz]e|show|tell me|describe|give me)\b/i;
const OWN_RECORD = /\bmy\s+(entries|entry|journal|mood|moods|week|month|year|day|writing|reflections|emotions|feelings|patterns|stress|anxiety)\b/i;
const ABOUT_SELF = /\b(i|my|me|i've|i’ve)\b/i;

function format(time: number, offset: number): string {
  return new Date(time - offset).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatDay(value: string, tzOffset: unknown): string {
  return format(new Date(value).getTime(), offsetMs(tzOffset));
}

function offsetMs(tzOffset: unknown): number {
  const minutes = Number(tzOffset);
  return Number.isFinite(minutes) && Math.abs(minutes) <= 840 ? minutes * 60000 : 0;
}

export function detectPeriod(text: string, tzOffset: unknown, now = Date.now()): Period | null {
  if (ADVICE.test(text)) return null;
  if (!OWN_RECORD.test(text) && !(ASKS.test(text) && ABOUT_SELF.test(text))) return null;

  const offset = offsetMs(tzOffset);
  const local = new Date(now - offset);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const today = Date.UTC(year, month, local.getUTCDate());
  const tomorrow = today + DAY;
  const monday = today - ((local.getUTCDay() + 6) % 7) * DAY;
  const lower = text.toLowerCase();

  const build = (label: string, start: number, end: number): Period => {
    const first = format(start + offset, offset);
    const last = format(end - 1 + offset, offset);
    return { label, start: start + offset, end: end + offset, range: first === last ? first : `${first} to ${last}` };
  };

  const rolling = lower.match(/\b(?:last|past|previous)\s+(?:(\d{1,3})|(one|two|three|four|five|six|seven)|(?:a\s+)?(couple|few))\s+(?:of\s+)?(day|week|month)s?\b/);
  if (rolling) {
    const count = rolling[1] ? Number(rolling[1]) : WORDS[rolling[2] || rolling[3]];
    const size = rolling[4] === "day" ? 1 : rolling[4] === "week" ? 7 : 30;
    return build(`the last ${count} ${rolling[4]}${count === 1 ? "" : "s"}`, tomorrow - count * size * DAY, tomorrow);
  }
  if (/\byesterday\b/.test(lower)) return build("yesterday", today - DAY, today);
  if (/\btoday\b/.test(lower)) return build("today", today, tomorrow);
  if (/\b(past|previous 7)\s+week\b/.test(lower)) return build("the past week", tomorrow - 7 * DAY, tomorrow);
  if (/\blast\s+week\b|\bprevious\s+week\b/.test(lower)) return build("last week", monday - 7 * DAY, monday);
  if (/\bthis\s+week\b/.test(lower)) return build("this week", monday, tomorrow);
  if (/\bpast\s+month\b/.test(lower)) return build("the past month", tomorrow - 30 * DAY, tomorrow);
  if (/\b(last|previous)\s+month\b/.test(lower)) return build("last month", Date.UTC(year, month - 1, 1), Date.UTC(year, month, 1));
  if (/\bthis\s+month\b/.test(lower)) return build("this month", Date.UTC(year, month, 1), tomorrow);
  if (/\b(last|previous)\s+year\b/.test(lower)) return build("last year", Date.UTC(year - 1, 0, 1), Date.UTC(year, 0, 1));
  if (/\bthis\s+year\b/.test(lower)) return build("this year", Date.UTC(year, 0, 1), tomorrow);
  return null;
}