// 화면과 서버가 함께 쓰는 규칙

export const MAX_DEG = 45;
export const LIMITS = {
  title: 50,
  option: 12,
  detail: 300,
  push: 80,
  nick: 12,
  letter: 1000,
  replyTo: 80,
  pushesPerPerson: 3,
  counsels: 2,
} as const;

export type Side = 'a' | 'b';
export type Source = 'person' | 'ai' | 'editor';
export type Feel = 'good' | 'soso' | 'bad';

export const clampDeg = (n: number) => Math.max(-MAX_DEG, Math.min(MAX_DEG, Math.round(n)));
export const sideOf = (deg: number): Side | null => (deg < 0 ? 'a' : deg > 0 ? 'b' : null);
export const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');
/** 어떤 말이 자기 쪽으로 끌어온 각도. 반대로 움직였으면 0 */
export const pull = (side: Side, from: number, to: number) =>
  Math.max(0, side === 'b' ? to - from : from - to);

export const BINS = 10;
export const binOf = (deg: number) => Math.min(BINS - 1, Math.floor(((deg + MAX_DEG) / (MAX_DEG * 2)) * BINS));

export const HANDLE = /^[a-z0-9_]{4,16}$/;
export const PASSWORD_MIN = 8;

/** 글을 한 줄로 다듬고 길이를 맞춘다 */
export const tidy = (v: unknown, max: number, lines = false) => {
  if (typeof v !== 'string') return '';
  const s = v
    .normalize('NFC')
    // 보이지 않는 제어 문자와 글자 방향을 뒤집는 문자는 지운다
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, ' ')
    .replace(lines ? /[^\S\n]+/g : /\s+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return [...s].slice(0, max).join('');
};

const CARE =
  /자살|자해|극단적\s*(인\s*)?선택|목숨을?\s*(끊|버리)|죽고\s*싶|죽어\s*버(릴|리고)|죽을까\s*(말까|살까|봐)|뛰어\s*내리|살기\s*싫|(삶|생)을\s*(끝|마감)|사라지고\s*싶/;
const CONTACT = [
  /https?:\/\/|www\./i,
  /[a-z0-9-]{2,}\.(com|net|org|kr|io|me|gg|ly|app|dev|xyz|shop|site|link|store|info|tv)(\b|\/)/i,
  /[\w.+-]+@[\w-]+\.[a-z]{2,}/i,
  /01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/,
  /\b0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}\b/,
  /\d{6}\s?-\s?[1-4]\d{6}/,
  /(카톡|카카오톡|텔레그램|텔레|라인)\s*(아이디|id)/i,
];
const ABUSE = /씨발|씨빨|ㅅㅂ|병신|ㅂㅅ|개새끼|개새기|좆|니애미|느금마|창녀|한남충|김치녀|된장녀|짱깨|쪽바리|깜둥이|뒤져라|죽어라|자살해/;

export type TextProblem = 'care' | 'contact' | 'abuse';
/** 올리기 전에 걸러야 하는 글인지 본다 */
export const problemIn = (...texts: string[]): TextProblem | null => {
  const s = texts.join('\n');
  if (ABUSE.test(s)) return 'abuse';
  if (CARE.test(s)) return 'care';
  if (CONTACT.some((r) => r.test(s))) return 'contact';
  return null;
};

// --- 주고받는 자료 모양 ---

export interface Me {
  id: string;
  nick: string;
  handle: string | null;
  role: 'guest' | 'member' | 'admin';
  news: number;
}
export interface Push {
  id: string;
  side: Side;
  body: string;
  source: Source;
  nick: string;
  moved: number;
  movers: number;
  mine: boolean;
  waiting: boolean;
  hidden: boolean;
  at: number;
}
export interface Move {
  from: number;
  to: number;
  pushId: string | null;
  at: number;
}
export interface Question {
  id: string;
  title: string;
  detail: string;
  a: string;
  b: string;
  degStart: number;
  deg: number;
  openTo: 'link' | 'plaza';
  state: 'open' | 'decided' | 'hidden';
  picked: Side | null;
  pickedAt: number | null;
  feel: Feel | null;
  closesAt: number | null;
  at: number;
  owner: string;
  mine: boolean;
  counselsLeft: number;
  pushes: Push[];
  silent: { a: number; b: number };
  moves: Move[];
  pushed: number;
}
export interface Daily {
  id: string;
  no: number;
  today: number;
  title: string;
  a: string;
  b: string;
  play: { before: number; after: number | null; pushId: string | null } | null;
  counters: Push[];
  result: DailyResult | null;
}
export interface DailyResult {
  before: number[];
  after: number[];
  people: number;
  movedPeople: number;
  average: number;
  top: Push[];
  myPush: Push | null;
}
export interface PlazaItem {
  id: string;
  title: string;
  a: string;
  b: string;
  deg: number;
  state: 'open' | 'decided';
  picked: Side | null;
  pushes: number;
  owner: string;
  at: number;
}
export interface PastDaily {
  no: number;
  title: string;
  a: string;
  b: string;
  after: number | null;
}
export interface Mine {
  me: Me;
  plays: number;
  sway: number | null;
  power: number;
  movers: number;
  questions: (PlazaItem & { feel: Feel | null; pickedAt: number | null; openTo: 'link' | 'plaza' })[];
  pushes: {
    id: string;
    questionId: string;
    no: number | null;
    title: string;
    side: Side;
    label: string;
    body: string;
    moved: number;
    movers: number;
    state: 'open' | 'decided' | 'hidden';
    picked: Side | null;
    fresh: boolean;
  }[];
  history: { no: number; title: string; a: string; b: string; before: number; after: number }[];
}
