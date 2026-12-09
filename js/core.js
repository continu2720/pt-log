// 순수 로직: 카톡 텍스트 파싱·포맷, 세트 계산, 운동 이름 검색, 운동 목록 병합.
// DOM에 의존하지 않으므로 node --test 로 검증한다.
//
// 정규 형식(canonical) = formatSession 의 출력. 불변 조건:
//   formatSession(toStoredSession(parse(formatSession(s)))) === formatSession(s)
// 사람이 쓴 변형 표기(vv 25, 8/9/10, 20회 3세트 등)는 가져올 때 정규 형식으로 바꿔 저장한다.

/** 운동 타입(기록의 부위 칩) 기본값. 화면에서 추가·수정·삭제·순서 변경할 수 있다 (db.parts) */
export const DEFAULT_PARTS = ['하체', '상체'];

export const DEMO_MEMBER_ID = 'demo_hong';

/**
 * 첫 방문 체험용 샘플 회원(홍길동)과 3회 기록을 만든다.
 * 11/2(5) → 11/4(10) → 11/10(15): 스쿼트(중량 5·10·15 × 12회 × 3세트), 레그 레이즈(무중량 5·10·15회 × 3세트).
 */
export function createDemoData(ref = new Date()) {
  const now = ref.getTime();
  const member = {
    id: DEMO_MEMBER_ID,
    name: '홍길동',
    createdAt: now,
    memo: '체험용 샘플 회원입니다. 요약·그래프·기록 편집을 눌러 보신 뒤, 필요 없으면 회원 삭제를 눌러 지워 주세요.',
  };
  const plan = [
    { day: 2, val: '5' },
    { day: 4, val: '10' },
    { day: 10, val: '15' },
  ];
  const sessions = plan.map(({ day, val }, i) => ({
    id: `demo_hong_11_${day}`,
    memberId: DEMO_MEMBER_ID,
    date: resolveDate(11, day, ref),
    title: '하체',
    tag: '',
    memo: '',
    exercises: [
      {
        name: '스쿼트',
        tag: '',
        cues: ['허리 중립 유지, 무릎이 안쪽으로 모이지 않게'],
        memo: '',
        groups: [{ weight: val, reps: '12', sets: 3, note: '' }],
      },
      {
        name: '레그 레이즈',
        tag: '',
        cues: ['허리가 바닥에서 뜨지 않게 복부 힘 유지'],
        memo: '',
        groups: [{ weight: '', reps: val, sets: 3, note: '' }],
      },
    ],
    updatedAt: now + i,
  }));
  return { member, sessions };
}

/** 운동 타입 목록 정리: 문자열만, 앞뒤 공백 제거, 빈 것·중복(normName) 제거. 형식이 틀리면 기본값 */
export function cleanParts(list) {
  if (!Array.isArray(list)) return [...DEFAULT_PARTS];
  const seen = new Set();
  const out = [];
  for (const p of list) {
    if (typeof p !== 'string' || !p.trim() || seen.has(normName(p))) continue;
    seen.add(normName(p));
    out.push(p.trim());
  }
  return out;
}

/** 기록의 부위(title)가 oldName과 같으면(normName) newName으로 바꾼다. 바뀐 기록 수를 돌려준다 */
export function renameTitleInSessions(sessions, oldName, newName) {
  let n = 0;
  for (const s of sessions) {
    if (normName(s.title || '') === normName(oldName)) {
      s.title = newName;
      s.updatedAt = Date.now(); // 회원 파일을 합칠 때 예전 이름으로 덮이지 않게
      n += 1;
    }
  }
  return n;
}

/**
 * 기본 운동 목록에서 이름을 바꾼(같은 운동으로 확인된) 것: [예전 이름, 지금 이름].
 * 예전 기본 목록을 받은 기기의 운동 목록을 한 번 정리하는 데 쓴다 (applyRenamedDefaults).
 */
export const RENAMED_DEFAULTS = [
  ['사이드 레터럴 레이즈', '사레레(사이드 레터럴 레이즈) 머신'],
  ['고블릿 스쿼트', '고블렛 스쿼트'],
  ['맨몸 박스 스쿼트', '박스 스쿼트'],
  ['어시스트 풀업', '어시스티드 풀업'],
  ['힙 어덕션', '힙 어브덕션'],
];

/**
 * 운동 목록의 예전 기본 이름을 지금 이름으로 바꾼다. 지금 이름이 이미 있으면 코칭 포인트를 합치고 예전 항목을 지운다.
 * 기록 속 운동 이름은 바꾸지 않는다. 바꾼 항목 수를 돌려준다.
 */
export function applyRenamedDefaults(lib) {
  let n = 0;
  for (const [from, to] of RENAMED_DEFAULTS) {
    const old = findExercise(lib, from);
    if (!old) continue;
    const cur = findExercise(lib, to);
    if (cur) {
      for (const c of old.cues || []) if (!cur.cues.includes(c)) cur.cues.push(c);
      lib.splice(lib.indexOf(old), 1);
    } else {
      old.name = to;
    }
    n += 1;
  }
  return n;
}

export const DEFAULT_EXERCISES = [
  // 하체
  '스쿼트', '맨몸 스쿼트', '박스 스쿼트', '와이드 스쿼트', '고블렛 스쿼트', '불가리안 스플릿 스쿼트',
  '런지', '레그 프레스', '시티드 레그 프레스', '레그 익스텐션', '라잉 레그 컬', '시티드 레그 컬',
  '닐링 레그 컬', '루마니안 데드리프트', '컨벤셔널 데드리프트', '힙 쓰러스트', '힙 어브덕션', // 힙 어덕션은 같은 운동으로 본다 (사용자 확인, 2026-12-04)
  '카프 레이즈',
  // 등
  '랫 풀다운', '시티드 케이블 로우', '바벨 로우', '원암 덤벨 로우', '티바 로우', '풀업', '어시스티드 풀업',
  // 가슴
  '벤치 프레스', '인클라인 벤치 프레스', '덤벨 프레스', '인클라인 덤벨 프레스', '체스트 프레스',
  '펙 덱 플라이', '케이블 크로스오버', '푸시업',
  // 어깨
  '오버헤드 프레스', '덤벨 숄더 프레스', '사레레(사이드 레터럴 레이즈) 머신', '프론트 레이즈', '리어 델트 플라이', '페이스 풀',
  // 팔
  '바벨 컬', '덤벨 컬', '해머 컬', '케이블 푸시다운', '오버헤드 트라이셉스 익스텐션',
  // 코어
  '플랭크', '크런치', '레그 레이즈', '데드버그', '버드독',
];

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const pad = (n) => String(n).padStart(2, '0');
export function isoDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * 연도 없는 월/일을 기준일 기준으로 해석한다. 기준일보다 31일 넘게 미래면 작년으로 본다.
 * 일수는 달력 날짜끼리 비교한다 (기준일의 시각·서머타임에 영향받지 않게).
 */
export function resolveDate(month, day, ref = new Date()) {
  let y = ref.getFullYear();
  const days = (Date.UTC(y, month - 1, day) - Date.UTC(y, ref.getMonth(), ref.getDate())) / 86400000;
  if (days > 31) y -= 1;
  return `${y}-${pad(month)}-${pad(day)}`;
}

/** 'YYYY-MM-DD'가 실제로 있는 날짜인지 (2025-02-29, 4/31 등은 false) */
export function isValidIso(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// ---------- 세트 표기 ----------

/** 한 줄의 세트 수 상한. 이보다 큰 값은 세트 줄로 읽지 않고, 파일에서도 거절한다 */
export const MAX_SETS = 99;

/** 세트 수 → 체크 표기. 1세트는 표기 없음, 2세트 이상은 두 개씩 묶는다 (3 → "vv v"). */
export function marks(sets) {
  const n = Math.min(Number(sets) || 0, MAX_SETS);
  if (n <= 1) return '';
  const out = [];
  for (let i = 0; i < n; i += 2) out.push(n - i >= 2 ? 'vv' : 'v');
  return out.join(' ');
}

/** groups 항목: 세트 줄 {weight, reps, sets, note} 또는 라벨 줄 {text} (예: "(원암)") */
export const isLabel = (g) => typeof g?.text === 'string';
export const exerciseSets = (ex) => ex.groups.reduce((n, g) => n + (isLabel(g) ? 0 : Number(g.sets) || 0), 0);
export const sessionSets = (s) => s.exercises.reduce((n, ex) => n + exerciseSets(ex), 0);

/**
 * 적은 내용이 하나도 없는 기록인지. `+ 오늘 운동 기록`만 누르고 나간 기록을 지울 때 쓴다.
 * 날짜·부위만 고른 것은 내용으로 보지 않는다. 세트 수(기본 1)도 보지 않는다.
 */
const blank = (v) => !String(v ?? '').trim();
export const isBlankSession = (s) => blank(s.memo) && blank(s.tag)
  && (s.exercises || []).every((ex) => blank(ex.name) && blank(ex.tag) && blank(ex.memo) && !(ex.cues || []).some((c) => !blank(c))
    && (ex.groups || []).every((g) => blank(g.weight) && blank(g.reps) && blank(g.note) && blank(g.text)));

/**
 * 카톡으로 보내기 전에 알려 줄 빠진 곳. 복사는 막지 않고 안내만 한다.
 * 중량이 빈 줄은 무중량(No)이라 정상이고, 횟수가 빈 줄은 `No-?`처럼 `?`로 나가서 알린다.
 */
export function incompleteParts(s) {
  const out = [];
  if (blank(s.title)) out.push('부위 없음');
  const unnamed = s.exercises.filter((ex) => blank(ex.name)).length;
  if (unnamed) out.push(`이름 없는 운동 ${unnamed}개`);
  const noReps = s.exercises.reduce((n, ex) => n + ex.groups.filter((g) => !isLabel(g) && blank(g.reps)).length, 0);
  if (noReps) out.push(`횟수 빈 세트 줄 ${noReps}개`);
  return out;
}

export function formatGroup(g) {
  if (isLabel(g)) return g.text.trim();
  const w = String(g.weight ?? '').trim() || 'No';
  const r = String(g.reps ?? '').trim() || '?';
  const m = marks(g.sets);
  const note = String(g.note ?? '').trim();
  return `${w}-${r}${m ? ' ' + m : ''}${note ? ` (${note})` : ''}`;
}

const textLines = (s) => String(s ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

export function exerciseHeader(ex, no) {
  const n = exerciseSets(ex);
  const tag = ex.tag?.trim();
  const paren = n || tag ? ` (${tag ? tag + ' / ' : ''}${n}세트)` : '';
  return `${no}. ${ex.name.trim() || NO_NAME}${paren}`;
}

export function sessionHeader(s) {
  const [, m, d] = s.date.split('-').map(Number);
  const total = sessionSets(s);
  const tag = s.tag?.trim();
  const paren = total || tag ? ` (${total}세트${tag ? ' + ' + tag : ''})` : '';
  return `${m}/${d}${s.title?.trim() ? ' ' + s.title.trim() : ''}${paren}`;
}

/** 저장된 세션 → 카톡용 텍스트 (정규 형식). */
export function formatSession(s) {
  const out = [sessionHeader(s)];
  const memo = textLines(s.memo);
  if (memo.length) out.push('', ...memo);

  let no = Number.isInteger(s.startNo) ? s.startNo : 1;
  for (const ex of s.exercises.filter((e) => !isEmptyExercise(e))) {
    out.push('', exerciseHeader(ex, no));
    no += 1;
    for (const c of ex.cues.map(stripCue).filter(Boolean)) out.push(`-${c}`);
    out.push(...textLines(ex.memo));
    const rows = ex.groups.map(formatGroup).filter(Boolean);
    if (rows.length) out.push('', ...rows);
  }
  return out.join('\n');
}

/** 내보낼 내용이 하나도 없는 운동 (이름·태그·코칭 포인트·메모·세트·라벨 모두 빈 것). 내보내기에서 건너뛴다. */
export function isEmptyExercise(ex) {
  return !ex.name?.trim() && !ex.tag?.trim() && !ex.cues.some((c) => stripCue(c)) && !textLines(ex.memo).length
    && !ex.groups.some((g) => formatGroup(g));
}

/** 내보내기에 드러나는 내용만 남긴 비교용 형태 */
export function canonical(s) {
  const shown = s.exercises.filter((e) => !isEmptyExercise(e));
  return {
    date: s.date,
    title: s.title?.trim() || '',
    tag: s.tag?.trim() || '',
    // 내보낼 운동이 없으면 번호도 드러나지 않으므로 비교하지 않는다
    startNo: shown.length && Number.isInteger(s.startNo) ? s.startNo : 1,
    memo: textLines(s.memo),
    exercises: shown.map((ex) => ({
      name: ex.name.trim(),
      tag: ex.tag?.trim() || '',
      cues: ex.cues.map(stripCue).filter(Boolean),
      memo: textLines(ex.memo),
      groups: ex.groups.filter((g) => formatGroup(g)).map((g) => (isLabel(g)
        ? { text: g.text.trim() }
        : { weight: String(g.weight ?? '').trim(), reps: String(g.reps ?? '').trim(), sets: Number(g.sets) || 0, note: String(g.note ?? '').trim() })),
    })),
  };
}

/** 내보낸 텍스트를 다시 가져오면 같은 내용(텍스트·구조)이 되는지. 편집 화면 경고에 쓴다. */
export function roundTrips(s) {
  const text = formatSession(s);
  const { sessions, warnings } = parseMessages(text);
  if (sessions.length !== 1 || warnings.length) return false;
  const back = toStoredSession(sessions[0], s.memberId, s.date);
  return formatSession(back) === text && JSON.stringify(canonical(back)) === JSON.stringify(canonical(s));
}

// ---------- 파싱 ----------

// 날짜 줄: "12/2 하체 (21세트)", "12.2 하체", "11/18 하체 (18세트 + 복근)"
// 점 구분은 숫자가 바로 붙고, 날짜 뒤는 공백·괄호·끝이어야 한다 ("7.5-25", "3. 5분 사이클" 오인 방지)
const DATE_RE = /^(\d{1,2})(?:\s*\/\s*|\.)(\d{1,2})(?=\s|\(|$)(?!\s*(?:kg|lb)\b)\s*(.*?)\s*$/i;
// 괄호 안은 괄호를 포함하지 않는다 → 마지막 괄호만 세트 표기로 해석 ("로우 (머신) (원암 / 1세트)")
const DATE_PAREN_RE = /^(.*?)\s*\(\s*(\d+)\s*세트\s*(?:\+\s*([^()]*?))?\s*\)$/;
// 운동 줄: "1. 닐링 레그 컬 (3세트)", "2. ISO 레터럴 로우 (원암 / 4세트)", "2.프론트풀다운(5세트)"
const EX_RE = /^(\d{1,2})\s*[.)]\s*(?!\d)(.+?)\s*$/;
const EX_PAREN_RE = /^(.*?)\s*\(\s*(?:([^()]*?)\s*\/\s*)?(\d+)\s*세트\s*\)$/;
const CUE_RE = /^[-·•‧*\s]+/;
export const NO_NAME = '(이름 없음)';

/** 코칭 포인트 앞의 기호(- · • ‧ * 공백)를 떼어 낸다. 가져오기·화면·운동 목록이 모두 이 함수를 쓴다. */
export const stripCue = (line) => String(line ?? '').replace(CUE_RE, '').trim();

// 세트 줄: "12-15 vv v", "No-15", "55-10 vv (드롭 25-21)", "No-20 vv 25", "7.5-25 v20", "61-8/9/10", "No-? vv"
const SET_RE = /^(no|노|맨몸|\d+(?:\.\d+)?)\s*(?:kg)?\s*[-x×*]\s*(\?|\d+(?:\s*[~+]\s*\d+)?(?:\s*\/\s*\d+)*)\s*(.*?)$/i;
const TOKENS_RE = /^(?:(?:[vV✓]+\d*|\d+)(?:\s+|$))*$/;
// "20회 3세트", "15회 vv vv v", "12회"
const HOE_RE = /^(\d+)\s*회\s*(?:([1-9]\d*)\s*세트|((?:[vV✓]+\s*)*))\s*(?:\(([^()]*)\))?$/;
// "4세트"
const SETS_ONLY_RE = /^([1-9]\d*)\s*세트$/;
// 화면에서 입력할 수 있는 횟수 형식 (SET_RE와 같은 범위): "12", "12~15", "10+5"
export const REPS_RE = /^\d+(?:[~+]\d+)?$/;

const countV = (s) => (s.match(/[vV✓]/g) || []).length;

/** 세트 줄 한 줄 → 세트 그룹 배열 (같은 횟수는 합친다). 세트 줄이 아니면 null. */
export function parseSetLine(line) {
  let m = line.match(SET_RE);
  if (m) {
    const weight = /^(no|노|맨몸)$/i.test(m[1]) ? '' : m[1];
    let rest = m[3].trim();
    let note = '';
    const nm = rest.match(/^(.*?)\s*\(([^()]*)\)$/);
    if (nm) { rest = nm[1].trim(); note = nm[2].trim(); }
    // "vv / vv / vv" (그립별 2세트씩): 체크 묶음(v, v20) 뒤 · 체크 묶음 앞의 / 하나만 구분 기호로 본다.
    // 그 밖의 / ("11/24", "1/2", 끝에 남은 "/", "//")는 세트 줄이 아니다.
    // lookbehind는 iOS Safari 16.4 미만에서 문법 오류라 쓰지 않는다
    rest = rest.replace(/([vV✓]\d*)\s*\/\s*(?=[vV✓])/g, '$1 ').trim();
    if (!TOKENS_RE.test(rest)) return null;
    const repsPart = m[2].replace(/\s/g, '');
    const reps = [];
    if (repsPart.includes('/')) {
      if (rest) return null;
      reps.push(...repsPart.split('/'));
    } else {
      const base = repsPart === '?' ? '' : repsPart;
      const tokens = rest ? rest.split(/\s+/) : [];
      if (!tokens.length) reps.push(base);
      // v 하나 = 기본 횟수로 1세트, 숫자 = 그 횟수로 1세트. "v20"은 "v 20"과 같다
      // (10/26 "7.5-25 v20" = 25회 + 20회 → 적힌 28세트와 일치)
      for (const t of tokens) {
        const tm = t.match(/^([vV✓]+)(\d*)$/);
        if (tm) {
          for (let i = 0; i < tm[1].length; i++) reps.push(base);
          if (tm[2]) reps.push(tm[2]);
        } else {
          reps.push(t);
        }
      }
    }
    const groups = [];
    // Array.prototype.at 은 iOS 15.4 미만에 없어서 쓰지 않는다
    for (const r of reps) {
      const last = groups[groups.length - 1];
      if (last && last.reps === r) last.sets += 1;
      else groups.push({ weight, reps: r, sets: 1, note: '' });
    }
    if (groups.some((g) => g.sets > MAX_SETS)) return null;
    groups[groups.length - 1].note = note;
    return groups;
  }
  if ((m = line.match(HOE_RE))) {
    const sets = m[2] ? Number(m[2]) : countV(m[3] || '') || 1;
    if (sets > MAX_SETS) return null;
    return [{ weight: '', reps: m[1], sets, note: (m[4] || '').trim() }];
  }
  if ((m = line.match(SETS_ONLY_RE))) {
    if (Number(m[1]) > MAX_SETS) return null;
    return [{ weight: '', reps: '', sets: Number(m[1]), note: '' }];
  }
  return null;
}

/**
 * 카톡 메시지(여러 개 이어 붙여도 됨)를 세션 목록으로 해석한다.
 * 운동 안에서는 머리줄 다음 첫 빈 줄 전까지가 코칭 포인트 영역이고(- 줄 = 코칭 포인트, 그 외 = 기타 메모),
 * 그 뒤는 세트 영역이다(세트 줄이 아니면 라벨 줄). 세트 줄은 어느 영역에서든 세트로 읽는다.
 * @returns {{sessions: Array, warnings: string[]}}
 */
export function parseMessages(text) {
  const sessions = [];
  const warnings = [];
  let s = null;
  let ex = null;
  let area = 'head';
  let prevBlank = true;

  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    const afterBlank = prevBlank;
    prevBlank = !line;
    if (!line) {
      if (ex) area = 'sets';
      continue;
    }
    let m;

    if (ex) {
      const groups = parseSetLine(line);
      if (groups) {
        ex.groups.push(...groups);
        area = 'sets';
        continue;
      }
    }

    // 운동 안에서는 빈 줄 바로 뒤에 올 때만 날짜 줄로 본다 ("7.5 (패드)", "10/12 목표" 같은 메모 오인 방지)
    if ((!ex || afterBlank) && (m = line.match(DATE_RE)) && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
      const pm = m[3].match(DATE_PAREN_RE);
      s = {
        month: +m[1],
        day: +m[2],
        title: pm ? pm[1] : m[3],
        tag: pm?.[3]?.trim() || '',
        declaredSets: pm ? +pm[2] : null,
        startNo: null,
        memo: [],
        exercises: [],
      };
      sessions.push(s);
      ex = null;
      continue;
    }

    if (!s) {
      warnings.push(`날짜 줄 앞이라 건너뜀: "${line}"`);
      continue;
    }

    if ((m = line.match(EX_RE))) {
      const pm = m[2].match(EX_PAREN_RE);
      const name = (pm ? pm[1] : m[2]).trim();
      ex = {
        name: name === NO_NAME ? '' : name,
        tag: pm?.[2]?.trim() || '',
        declaredSets: pm ? +pm[3] : null,
        cues: [],
        memo: [],
        groups: [],
      };
      if (s.startNo == null) s.startNo = +m[1];
      s.exercises.push(ex);
      area = 'head';
      continue;
    }

    const isCue = /^[-·•‧*]/.test(line);
    if (!ex) s.memo.push(line);
    // 머리줄과 코칭 포인트 사이에 빈 줄이 있어도, 세트가 나오기 전의 - 줄은 코칭 포인트다
    else if (isCue && (area === 'head' || !ex.groups.length)) ex.cues.push(stripCue(line));
    else if (area === 'sets') ex.groups.push({ text: line });
    else ex.memo.push(line);
  }

  for (const ps of sessions) {
    const label = `${ps.month}/${ps.day}`;
    for (const pe of ps.exercises) {
      const n = exerciseSets(pe);
      if (pe.declaredSets != null && pe.declaredSets !== n) {
        warnings.push(`${label} ${pe.name}: 적힌 세트 ${pe.declaredSets} ≠ 계산 ${n}`);
      }
    }
    const total = sessionSets(ps);
    if (ps.declaredSets != null && ps.declaredSets !== total) {
      warnings.push(`${label} 전체: 적힌 세트 ${ps.declaredSets} ≠ 계산 ${total}`);
    }
  }
  return { sessions, warnings };
}

/**
 * 붙여넣은 글에 날짜 줄이 없으면(첫 운동 줄이 날짜 줄보다 먼저 나오거나 둘 다 없으면) 기준일의 "M/D" 줄을 앞에 붙인다.
 * @returns {{text: string, added: boolean}}
 */
export function withDefaultDate(text, ref = new Date()) {
  const t = String(text ?? '');
  for (const raw of t.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const dm = line.match(DATE_RE);
    if (dm && +dm[1] >= 1 && +dm[1] <= 12 && +dm[2] >= 1 && +dm[2] <= 31) return { text: t, added: false };
    if (EX_RE.test(line)) break;
  }
  if (!t.trim()) return { text: t, added: false };
  return { text: `${ref.getMonth() + 1}/${ref.getDate()}\n\n${t}`, added: true };
}

/** 파싱 결과 하나 → 저장용 세션 객체 */
export function toStoredSession(ps, memberId, date) {
  const s = {
    id: uid(),
    memberId,
    date,
    title: ps.title,
    tag: ps.tag || '',
    memo: ps.memo.join('\n'),
    exercises: ps.exercises.map((pe) => ({
      name: pe.name,
      tag: pe.tag || '',
      cues: [...pe.cues],
      memo: pe.memo.join('\n'),
      groups: pe.groups.map((g) => ({ ...g })),
    })),
    updatedAt: Date.now(),
  };
  if (ps.startNo != null && ps.startNo !== 1) s.startNo = ps.startNo;
  return s;
}

// ---------- 카카오톡 대화 내보내기 파일 ----------
// 카톡 "대화 내보내기"(대화 내용 저장) 파일 전체를 받아, 운동 기록 메시지만 골라 parseMessages로 읽는다.
// 지원 형식:
//   PC:      "--------------- 2026년 3월 5일 목요일 ---------------" / "[이름] [오후 7:30] 내용"
//   안드로이드: "2026년 3월 5일 목요일" / "2026년 3월 5일 오후 7:30, 이름 : 내용"
//   아이폰:   "2026년 3월 5일 목요일" / "2026. 3. 5. 오후 7:30, 이름 : 내용"
// 메시지 머리줄이 아닌 줄은 앞 메시지에 이어지는 줄이다 (여러 줄 메시지).

const KAKAO_TITLE_RE = /^(.+?)\s*님과\s*카카오톡\s*대화$/;
const KAKAO_DAY_RE = /^-*\s*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*\S*요일\s*-*$/;
const KAKAO_PC_RE = /^\[([^\]]+)\]\s*\[(?:(오전|오후)\s*)?(\d{1,2}):(\d{2})\]\s?(.*)$/;
const KAKAO_MOBILE_HEAD = '^(\\d{4})(?:년\\s*|\\.\\s*)(\\d{1,2})(?:월\\s*|\\.\\s*)(\\d{1,2})(?:일|\\.)\\s*(?:(오전|오후)\\s*)?(\\d{1,2}):(\\d{2}),?\\s*';
const KAKAO_MOBILE_RE = new RegExp(`${KAKAO_MOBILE_HEAD}(.+?)\\s:\\s(.*)$`);
// 들어옴·나감 같은 시스템 줄 (보낸 사람 없음): 메시지를 끝내기만 한다
const KAKAO_MOBILE_SYS_RE = new RegExp(KAKAO_MOBILE_HEAD);

const to24 = (ampm, h) => (ampm === '오후' ? (h % 12) + 12 : ampm === '오전' ? h % 12 : h);
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/** 카톡 대화 내보내기(또는 PC에서 여러 메시지를 복사한) 글인지. 메시지 머리줄이 하나라도 있으면 대화로 본다 */
export function isKakaoChat(text) {
  for (const raw of String(text ?? '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (KAKAO_TITLE_RE.test(line) || KAKAO_PC_RE.test(line) || KAKAO_MOBILE_RE.test(line)) return true;
  }
  return false;
}

/** 나뉜 파일 이름 끝 번호: "Talk_2026.12.9 11:30-2.txt" → 2 (없으면 0) */
const partNo = (name) => { const m = String(name).match(/-(\d+)\.txt$/i); return m ? +m[1] : 0; };

/**
 * 아이폰 카톡 내보내기처럼 여러 .txt로 나뉜 대화를 하나로 잇는다.
 * 파일 이름 끝 번호(-1, -2, …) 순서로 붙이고, 두 번째 파일부터는 첫 메시지·날짜 줄 앞의 머리말
 * (채팅방 이름, "저장한 날짜" 등)을 뺀다. 빼지 않으면 앞 파일 마지막 메시지 뒤에 붙어 버린다.
 * @param {Array<{name: string, text: string}>} parts
 */
export function joinKakaoParts(parts) {
  const sorted = [...parts].sort((a, b) => partNo(a.name) - partNo(b.name) || a.name.localeCompare(b.name, 'ko', { numeric: true }));
  return sorted.map(({ text }, i) => {
    const t = String(text ?? '').replace(/^﻿/, '').replace(/\r/g, '');
    if (i === 0) return t.replace(/\n+$/, '');
    const lines = t.split('\n');
    const first = lines.findIndex((raw) => {
      const line = raw.trim();
      return KAKAO_PC_RE.test(line) || KAKAO_MOBILE_SYS_RE.test(line) || KAKAO_DAY_RE.test(line);
    });
    return (first < 0 ? lines : lines.slice(first)).join('\n').replace(/\n+$/, '');
  }).filter(Boolean).join('\n');
}

/**
 * 카톡 대화 글 → 메시지 목록.
 * @returns {{room: string, messages: Array<{date: string|null, time: string, sender: string, text: string}>}}
 *   date는 'YYYY-MM-DD'(날짜 구분선이 없던 부분은 null), time은 'HH:MM'(24시간)
 */
export function parseKakaoChat(text) {
  const messages = [];
  let room = '';
  let day = null;
  let cur = null;
  const lines = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    let m;
    if (!messages.length && !room && (m = line.match(KAKAO_TITLE_RE))) { room = m[1].trim(); continue; }
    if ((m = line.match(KAKAO_PC_RE))) {
      const h = to24(m[2], +m[3]);
      cur = { date: day, time: `${pad(h)}:${m[4]}`, sender: m[1].trim(), lines: [m[5]] };
      messages.push(cur);
      continue;
    }
    if ((m = line.match(KAKAO_MOBILE_RE))) {
      day = ymd(+m[1], +m[2], +m[3]);
      const h = to24(m[4], +m[5]);
      cur = { date: day, time: `${pad(h)}:${m[6]}`, sender: m[7].trim(), lines: [m[8]] };
      messages.push(cur);
      continue;
    }
    if ((m = line.match(KAKAO_DAY_RE))) {
      day = ymd(+m[1], +m[2], +m[3]);
      cur = null;
      continue;
    }
    if (KAKAO_MOBILE_SYS_RE.test(line)) { cur = null; continue; }
    if (cur) cur.lines.push(raw.replace(/\s+$/, ''));
    // 첫 메시지 전의 줄("저장한 날짜 : ..." 등)과 시스템 줄 뒤의 줄은 버린다
  }
  return {
    room,
    messages: messages.map(({ lines: ls, ...rest }) => ({ ...rest, text: ls.join('\n').replace(/\n+$/, '') })),
  };
}

/** 운동 기록으로 볼 세션: 운동이 하나 이상 있고, 그중 하나라도 세트·라벨 줄이 있다 ("3/7 오후 2시로 변경할게요" 같은 대화 제외) */
const isRecord = (ps) => ps.exercises.length > 0 && ps.exercises.some((pe) => pe.groups.length > 0);

/**
 * 카톡 대화 글에서 운동 기록 메시지만 골라 세션 목록으로 만든다.
 * 연도는 메시지를 보낸 날짜를 기준일로 정한다 (1/2에 보낸 "12/30 하체" → 전년도 12/30).
 * 날짜 줄이 없는 기록 메시지는 보낸 날짜의 기록으로 보고 경고한다.
 * 같은 날짜·부위 기록이 여러 번 있으면 마지막 메시지(고쳐 다시 보낸 것)를 쓴다.
 * @param {string} text
 * @param {Date} ref 날짜 구분선이 없을 때 쓸 기준일
 * @returns {{room: string, messageCount: number, senders: string[], sessions: Array, warnings: string[]}}
 *   sessions의 각 항목은 parseMessages 결과에 date(YYYY-MM-DD)·sender·sentAt이 더해진 것
 */
export function parseKakaoExport(text, ref = new Date()) {
  const chat = parseKakaoChat(text);
  const warnings = [];
  const found = [];
  for (const msg of chat.messages) {
    if (!msg.text.trim()) continue;
    const msgRef = msg.date ? new Date(+msg.date.slice(0, 4), +msg.date.slice(5, 7) - 1, +msg.date.slice(8, 10)) : ref;
    const sent = `${msg.date ? `${+msg.date.slice(5, 7)}/${+msg.date.slice(8, 10)} ` : ''}${msg.time}`;
    const src = withDefaultDate(msg.text, msgRef);
    const r = parseMessages(src.text);
    const records = r.sessions.filter(isRecord);
    if (!records.length) continue;
    // 기록 메시지 안의 경고만 남긴다 (일반 대화 메시지의 경고는 버린다)
    warnings.push(...r.warnings.map((w) => `[${sent} ${msg.sender}] ${w}`));
    if (src.added) warnings.push(`[${sent} ${msg.sender}] 날짜 줄이 없어 보낸 날짜(${isoDate(msgRef)})의 기록으로 읽었습니다`);
    for (const ps of records) {
      found.push({ ...ps, date: resolveDate(ps.month, ps.day, msgRef), sender: msg.sender, sentAt: `${msg.date || ''} ${msg.time}`.trim() });
    }
  }
  // 같은 날짜·부위는 마지막 메시지만 남긴다 (순서는 처음 나온 자리를 유지)
  const sessions = [];
  const at = new Map();
  for (const ps of found) {
    const key = `${ps.date}|${normName(ps.title)}`;
    if (at.has(key)) {
      sessions[at.get(key)] = ps;
      warnings.push(`${ps.month}/${ps.day} ${ps.title}: 같은 기록이 여러 번 있어 마지막 메시지(${ps.sentAt})를 씁니다`);
    } else {
      at.set(key, sessions.length);
      sessions.push(ps);
    }
  }
  return {
    room: chat.room,
    messageCount: chat.messages.length,
    senders: [...new Set(sessions.map((ps) => ps.sender))],
    sessions,
    warnings,
  };
}

// ---------- 운동 이름 검색 / 목록 ----------

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
export function chosung(str) {
  return [...str]
    .map((c) => {
      const k = c.charCodeAt(0) - 0xac00;
      return k >= 0 && k < 11172 ? CHO[Math.floor(k / 588)] : c;
    })
    .join('');
}

export const normName = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();

// 자모 단위 비교: 폰 키보드가 조합 중인 글자도 맞게 한다 ("쇼" → "숄더", "렉" → "레그", "오" → "와이드", "널" → "넓게").
// 겹모음·겹받침은 낱자로 나누고, 받침과 초성은 같은 글자로 본다.
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
// 따로 친 겹낱자 (ㄳ, ㅘ 등)
const SPLIT = { 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ', 'ㅘ': 'ㅗㅏ', 'ㅙ': 'ㅗㅐ', 'ㅚ': 'ㅗㅣ', 'ㅝ': 'ㅜㅓ', 'ㅞ': 'ㅜㅔ', 'ㅟ': 'ㅜㅣ', 'ㅢ': 'ㅡㅣ' };
function jamo(str) {
  let out = '';
  for (const c of str) {
    const k = c.charCodeAt(0) - 0xac00;
    if (k >= 0 && k < 11172) out += CHO[Math.floor(k / 588)] + JUNG[Math.floor((k % 588) / 28)] + JONG[k % 28];
    else out += SPLIT[c] || c;
  }
  return out;
}

const isCho = (c) => CHO.includes(c);
// 검색어에 낱자 자음이 섞여 있으면 그 자리는 초성으로, 나머지 글자는 그대로 비교한다 ("ㄹㄱㅍ", "레ㄱㅍ" → 레그 프레스)
function choAt(t, q, at) {
  if (q.length > t.length - at) return false;
  for (let i = 0; i < q.length; i++) {
    const x = t[at + i];
    if (x !== q[i] && !(isCho(q[i]) && chosung(x) === q[i])) return false;
  }
  return true;
}

/** 검색어 하나를 미리 준비해 둔 비교기. 글자·자모·초성 중 하나로 맞으면 맞다고 본다 */
function matcher(query) {
  const q = normName(query);
  if (!q) return null;
  const jq = jamo(q);
  const qa = [...q];
  const useCho = qa.some(isCho);
  const starts = (t) => t.startsWith(q) || jamo(t).startsWith(jq) || (useCho && choAt([...t], qa, 0));
  const has = (t) => {
    if (t.includes(q) || jamo(t).includes(jq)) return true;
    if (!useCho) return false;
    const ta = [...t];
    for (let at = 0; at + qa.length <= ta.length; at++) if (choAt(ta, qa, at)) return true;
    return false;
  };
  return { starts, has };
}

function rankWith(m, name) {
  const t = normName(name);
  if (m.starts(t)) return 0;
  const words = String(name).split(/[\s()/]+/).filter(Boolean);
  for (let i = 1; i < words.length; i++) {
    if (m.starts(normName(words.slice(i).join('')))) return 1;
  }
  return m.has(t) ? 2 : -1;
}

/**
 * 이름이 검색어와 얼마나 맞는지: 0 = 이름 맨 앞부분과 일치, 1 = 뒤쪽 단어의 앞부분과 일치 ("숄" → "MTS 숄더 프레스"),
 * 2 = 중간 일치, -1 = 불일치. 단어는 공백·괄호·/로 나눈다. 공백은 무시한다.
 */
export function matchRank(name, query) {
  const m = matcher(query);
  return m ? rankWith(m, name) : -1;
}

/** 부분 일치 + 초성 검색 ("ㄹㄱㅍ" → 레그 프레스). 이름 맨 앞 일치, 단어 앞부분 일치, 중간 일치 순으로 보여준다. */
export function searchExercises(lib, query, limit = 8) {
  const m = matcher(query);
  if (!m) return [];
  return lib
    .map((e) => {
      const rank = rankWith(m, e.name);
      return rank < 0 ? null : { e, rank };
    })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank || a.e.name.localeCompare(b.e.name, 'ko'))
    .slice(0, limit)
    .map((x) => x.e);
}

export const findExercise = (lib, name) => lib.find((e) => normName(e.name) === normName(name));

/**
 * 코칭 포인트 자동완성 후보. 그 운동의 "자주 쓰는 코칭 포인트"(운동 목록에서 직접 입력한 것)를 먼저,
 * 검색어가 있으면 다른 운동의 코칭 포인트도 뒤에 붙인다. 부분 일치 + 초성 검색, 앞부분 일치 우선.
 * @param {string[]} own 그 운동의 코칭 포인트
 * @param {string[]} others 다른 운동들의 코칭 포인트
 * @param {string} query 지금 입력 중인 줄
 * @param {string[]} exclude 이미 적은 코칭 포인트
 */
export function searchCues(own, others, query, exclude = [], limit = 6) {
  const q = normName(stripCue(query || ''));
  const skip = new Set(exclude.map((c) => normName(stripCue(String(c ?? '')))));
  const seen = new Set();
  const m = matcher(q);
  const rank = (c) => (m ? rankWith(m, c) : 0);
  const pick = (list, group) => list
    .filter((c) => typeof c === 'string' && c.trim())
    .map((c) => ({ c: c.trim(), r: rank(c), group }))
    .filter((x) => x.r >= 0 && !skip.has(normName(x.c)) && normName(x.c) !== q);
  const all = [...pick(own, 0), ...(q ? pick(others, 1) : [])]
    .sort((a, b) => a.group - b.group || a.r - b.r);
  const out = [];
  for (const x of all) {
    if (seen.has(normName(x.c))) continue;
    seen.add(normName(x.c));
    out.push(x.c);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * 운동 이름을 목록에 학습시킨다. 새로 추가된 운동 수를 돌려준다.
 * 코칭 포인트는 기본으로 학습하지 않는다 (기록에 쓴 코칭 포인트는 그 기록에만 남는다).
 * withCues는 운동 목록 항목끼리 합칠 때(회원 파일의 운동 목록)만 쓴다.
 */
export function learnExercises(lib, exercises, { withCues = false } = {}) {
  let added = 0;
  for (const ex of exercises) {
    const name = ex.name?.trim();
    if (!name || /^[ㄱ-ㅎㅏ-ㅣ\s]+$/.test(name)) continue; // 초성 검색어가 운동으로 학습되지 않게
    let entry = findExercise(lib, name);
    if (!entry) {
      entry = { id: uid(), name, cues: [] };
      lib.push(entry);
      added += 1;
    }
    for (const c of withCues ? ex.cues || [] : []) {
      if (typeof c !== 'string') continue;
      const cue = stripCue(c); // 가져오기·편집 화면과 같은 규칙 (SPEC §3.1)
      if (cue && !entry.cues.includes(cue)) entry.cues.push(cue);
    }
  }
  return added;
}

/** 기록 속 운동 이름을 일괄 변경한다. 바뀐 운동 수를 돌려준다. */
export function renameInSessions(sessions, oldName, newName) {
  let n = 0;
  for (const s of sessions) {
    let changed = false;
    for (const ex of s.exercises) {
      if (normName(ex.name) === normName(oldName)) {
        ex.name = newName;
        n += 1;
        changed = true;
      }
    }
    if (changed) s.updatedAt = Date.now(); // 회원 파일을 합칠 때 예전 이름으로 덮이지 않게
  }
  return n;
}

// ---------- 파일 검증 (회원 파일·백업 파일) ----------
// 가져온 파일은 믿지 않는다. 형식이 틀리면 db를 건드리기 전에 거절하고, 통과한 값은 새 객체로 정규화한다.

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
class FileError extends Error {}
const bad = (msg) => { throw new FileError(msg); };
// 해시 라우팅(#/m/<id>)에 쓰이므로 비어 있거나 / # ? 공백이 들어간 id는 거절한다
const okId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && !/[\s/#?%]/.test(v);
/** 문자열 필드: 없으면 '', 문자열 배열이면 줄바꿈으로 합침, 그 밖의 타입은 거절 */
function textField(v, what) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v.join('\n');
  return bad(`${what} 형식이 맞지 않습니다`);
}
// 카톡 텍스트에서 한 줄로 나가는 필드(부위·이름·괄호 메모 등)는 줄바꿈을 공백으로 바꾼다 (다시 읽을 때 줄이 갈라지지 않게)
const oneLine = (v) => v.replace(/[\r\n]+/g, ' ');
const lineField = (v, what) => oneLine(textField(v, what));
const numText = (v, what) => (v == null ? '' : typeof v === 'string' || typeof v === 'number' ? String(v) : bad(`${what} 형식이 맞지 않습니다`));
function cueList(v, what) {
  if (v == null) return [];
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) return bad(`${what} 코칭 포인트 형식이 맞지 않습니다`);
  return v.flatMap((c) => c.split(/[\r\n]+/)).map(stripCue).filter(Boolean);
}

function cleanGroup(g, what) {
  if (!isObj(g)) return bad(`${what} 세트 형식이 맞지 않습니다`);
  if (typeof g.text === 'string') return { text: oneLine(g.text) };
  // 숫자(또는 숫자 글자)만. null·''·true 는 Number()로 0·1이 되므로 따로 거절한다. 0은 화면·내보내기처럼 1세트로 본다
  const okType = typeof g.sets === 'number' || (typeof g.sets === 'string' && /^\d+$/.test(g.sets));
  const sets = okType ? Number(g.sets) : NaN;
  if (!Number.isInteger(sets) || sets < 0 || sets > MAX_SETS) return bad(`${what} 세트 수가 맞지 않습니다`);
  return { weight: oneLine(numText(g.weight, what)), reps: oneLine(numText(g.reps, what)), sets: Math.max(1, sets), note: lineField(g.note, what) };
}

function cleanExercise(e, what) {
  if (!isObj(e) || typeof e.name !== 'string') return bad(`${what} 운동 형식이 맞지 않습니다`);
  if (!Array.isArray(e.groups)) return bad(`${what} 세트 목록이 없습니다`);
  return { name: oneLine(e.name), tag: lineField(e.tag, what), cues: cueList(e.cues, what), memo: textField(e.memo, what), groups: e.groups.map((g) => cleanGroup(g, what)) };
}

/** 저장된 세션 하나를 검증·정규화한다. 틀리면 FileError. */
export function cleanSession(s) {
  if (!isObj(s) || !okId(s.id)) return bad('기록 id가 맞지 않습니다');
  if (!isValidIso(s.date)) return bad(`기록 날짜가 맞지 않습니다: ${String(s.date)}`);
  const what = s.date;
  if (!Array.isArray(s.exercises)) return bad(`${what} 운동 목록이 없습니다`);
  const out = {
    id: s.id,
    memberId: typeof s.memberId === 'string' ? s.memberId : '',
    date: s.date,
    title: lineField(s.title, what),
    tag: lineField(s.tag, what),
    memo: textField(s.memo, what),
    exercises: s.exercises.map((e) => cleanExercise(e, what)),
    updatedAt: Number.isFinite(s.updatedAt) ? s.updatedAt : 0,
  };
  if (Number.isInteger(s.startNo) && s.startNo >= 0 && s.startNo < 100) out.startNo = s.startNo;
  return out;
}

function cleanMember(m) {
  if (!isObj(m) || !okId(m.id)) return bad('회원 id가 맞지 않습니다');
  if (typeof m.name !== 'string' || !m.name.trim()) return bad('회원 이름이 없습니다');
  const out = { id: m.id, name: oneLine(m.name).trim(), createdAt: Number.isFinite(m.createdAt) ? m.createdAt : Date.now() };
  const memo = textField(m.memo, '회원 메모');
  if (memo) out.memo = memo;
  return out;
}

function cleanLibrary(list) {
  if (list == null) return [];
  if (!Array.isArray(list)) return bad('운동 목록 형식이 맞지 않습니다');
  return list.map((e) => {
    if (!isObj(e) || typeof e.name !== 'string' || !e.name.trim()) return bad('운동 목록 형식이 맞지 않습니다');
    return { id: typeof e.id === 'string' && e.id ? e.id : uid(), name: oneLine(e.name).trim(), cues: cueList(e.cues, e.name) };
  });
}

const asMessage = (f) => {
  try { f(); return null; } catch (e) { if (e instanceof FileError) return e.message; throw e; }
};

/**
 * 전체 백업 파일을 검증·정규화한다. 회원 없는 기록은 거절한다.
 * @returns {{db?: object, error?: string}}
 */
export function cleanBackup(d) {
  let db;
  const error = asMessage(() => {
    if (!isObj(d) || d.version !== 1) bad('백업 파일이 아닙니다');
    if (!Array.isArray(d.members) || !Array.isArray(d.sessions) || !Array.isArray(d.exercises)) bad('백업 파일이 아닙니다');
    const members = d.members.map(cleanMember);
    const ids = new Set(members.map((m) => m.id));
    if (ids.size !== members.length) bad('회원 id가 겹칩니다');
    const sessions = d.sessions.map(cleanSession);
    if (new Set(sessions.map((s) => s.id)).size !== sessions.length) bad('기록 id가 겹칩니다');
    if (sessions.some((s) => !ids.has(s.memberId))) bad('회원이 없는 기록이 있습니다');
    db = { version: 1, members, sessions, exercises: cleanLibrary(d.exercises), parts: cleanParts(d.parts), seeded: true };
    // 예전 기본 이름 정리를 이미 한 백업이면 복원 뒤 다시 하지 않는다 (사용자가 일부러 다시 넣은 이름을 지키려고)
    if (Number.isInteger(d.defaultsRev) && d.defaultsRev >= 0) db.defaultsRev = d.defaultsRev;
  });
  return error ? { error } : { db };
}

// ---------- 회원별 내보내기 / 가져오기 ----------

export const MEMBER_FILE_TYPE = 'ptlog-member';

/** 회원 한 명의 기록과, 그 기록에 쓰인 운동 목록 항목(코칭 포인트 포함)을 파일용 객체로 만든다. */
export function memberBundle(db, memberId) {
  const member = db.members.find((m) => m.id === memberId);
  if (!member) throw new Error('회원 없음');
  const sessions = db.sessions.filter((s) => s.memberId === memberId);
  const used = new Set(sessions.flatMap((s) => s.exercises.map((e) => normName(e.name))));
  const exercises = db.exercises.filter((e) => used.has(normName(e.name)));
  return { type: MEMBER_FILE_TYPE, version: 1, exportedAt: new Date().toISOString(), member, sessions, exercises };
}

function cleanBundle(b) {
  if (!isObj(b) || b.type !== MEMBER_FILE_TYPE || b.version !== 1) bad('회원 파일이 아닙니다');
  const member = cleanMember(b.member);
  if (!Array.isArray(b.sessions)) bad('기록 형식이 맞지 않습니다');
  const sessions = b.sessions.map((s) => ({ ...cleanSession(s), memberId: member.id }));
  if (new Set(sessions.map((s) => s.id)).size !== sessions.length) bad('기록 id가 겹칩니다');
  return { member, sessions, exercises: cleanLibrary(b.exercises) };
}

/** 회원 파일 형식 검사. 문제가 있으면 이유 문자열, 없으면 null. */
export function checkMemberBundle(b) {
  return asMessage(() => cleanBundle(b));
}

/**
 * 회원 파일을 db에 합친다. 파일 전체를 먼저 검증하고, 통과해야 db를 바꾼다.
 * - 같은 회원 id가 있으면 그 회원에 합치고, 없으면 새 회원으로 추가한다.
 * - 같은 기록 id가 있으면 더 최근에 고친 쪽(updatedAt)을 남긴다. 같으면 파일 내용으로 바꾼다.
 * - 기록 id가 다른 회원의 기록과 겹치면 `<id>_<회원 id>`로 넣는다 (같은 파일을 다시 가져와도 늘지 않게).
 * - 운동 목록은 없는 이름만 추가하고 코칭 포인트를 보탠다.
 * dryRun이면 db를 바꾸지 않고 결과 수만 돌려준다 (확인창용).
 */
export function mergeMemberBundle(db, b, { dryRun = false } = {}) {
  let c;
  const error = asMessage(() => { c = cleanBundle(b); });
  if (error) throw new Error(error);
  const mid = c.member.id;
  const existing = db.members.find((m) => m.id === mid);
  const sameName = existing ? null : db.members.find((m) => normName(m.name) === normName(c.member.name));
  const ops = [];
  const taken = new Set(); // 이번 파일에서 이미 쓴 id (파일 속 다른 기록의 파생 id와 겹치지 않게)
  let added = 0, replaced = 0, kept = 0;
  for (const s of c.sessions) {
    let id = s.id;
    let cur = db.sessions.find((x) => x.id === id);
    if (cur && cur.memberId !== mid) {
      id = `${s.id}_${mid}`;
      cur = db.sessions.find((x) => x.id === id);
      if ((cur && cur.memberId !== mid) || !okId(id)) { id = uid(); cur = null; }
    }
    if (taken.has(id)) { id = uid(); cur = null; }
    taken.add(id);
    const copy = { ...s, id };
    if (!cur) {
      added++;
      ops.push(() => db.sessions.push(copy));
    } else if ((cur.updatedAt || 0) > copy.updatedAt) {
      kept++;
    } else {
      replaced++;
      ops.push(() => { db.sessions[db.sessions.indexOf(cur)] = copy; });
    }
  }
  const result = { memberId: mid, merged: Boolean(existing), sameName: sameName ? sameName.name : null, added, replaced, kept, learned: 0 };
  if (dryRun) return result;
  if (!existing) db.members.push(c.member);
  else if (!existing.memo && c.member.memo) existing.memo = c.member.memo;
  for (const op of ops) op();
  // 파일의 운동 목록(자주 쓰는 코칭 포인트 포함)은 합치고, 기록 속 운동은 이름만 학습한다
  result.learned = learnExercises(db.exercises, c.exercises, { withCues: true })
    + learnExercises(db.exercises, c.sessions.flatMap((s) => s.exercises));
  return result;
}

/**
 * 여러 줄 글에서 커서(pos)가 있는 줄의 [시작, 끝]. 끝은 줄바꿈 위치(없으면 글 끝).
 * lastIndexOf(.., -1)은 0으로 바뀌어 맨 앞 줄바꿈을 찾으므로 pos 0은 따로 본다.
 */
export function lineRange(text, pos) {
  const start = pos <= 0 ? 0 : text.lastIndexOf('\n', pos - 1) + 1;
  const nl = text.indexOf('\n', pos);
  return [start, nl < 0 ? text.length : nl];
}

/**
 * 운동 목록에서 from 을 이미 있는 into 로 합친다 (이름을 다른 운동 이름으로 바꿨을 때). into 의 이름은 그대로 둔다.
 * - replace=false (합치기): into 의 코칭 포인트 뒤에 from 의 것을 보탠다 (띄어쓰기 무시하고 겹치는 것은 하나만).
 * - replace=true (대체): into 의 코칭 포인트를 버리고 from 의 것으로 바꾼다.
 * from 은 목록에서 지운다. 기록 속 이름은 바꾸지 않는다 (renameInSessions 를 따로 부른다).
 */
export function mergeExercise(lib, from, into, { replace = false } = {}) {
  if (from === into) return;
  const cues = replace ? [] : [...into.cues];
  for (const c of from.cues) {
    if (!cues.some((x) => normName(x) === normName(c))) cues.push(c);
  }
  into.cues = cues;
  const i = lib.indexOf(from);
  if (i >= 0) lib.splice(i, 1);
}
