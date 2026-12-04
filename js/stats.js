// 회원별 운동 진행 통계 (DOM 의존 없음, 테스트 대상). 저장된 기록에서 화면을 열 때 계산한다. 데이터 구조는 바꾸지 않는다.
import { normName, isLabel } from './core.js';

/** 중량 글자 → 0보다 큰 수, 아니면 null (빈 값 = 무중량) */
export function parseWeight(raw) {
  const n = Number(String(raw ?? '').trim());
  return Number.isFinite(n) && n > 0 && String(raw).trim() !== '' ? n : null;
}

/** 횟수 글자 → 비교용 최소 횟수 ("12~15" → 12, "10+5" → 10, 빈 값 → null) */
export function repsMin(raw) {
  const m = String(raw ?? '').match(/\d+/);
  return m ? Number(m[0]) : null;
}

/** 숫자가 작을수록 강도가 높은 운동 (보조 중량). 이름으로 알아본다 */
export const isAssisted = (name) => /어시스티드|어시스트|assist/i.test(String(name));

/**
 * 조건(원암·투암 등) 글자: 라벨 줄 "(원암 / 최대 수축 2초 퍼즈)" → "원암" (첫 "/" 앞), 괄호는 뗀다.
 * 같은 운동이라도 조건이 다르면 따로 집계한다.
 */
export function conditionOf(text) {
  return String(text ?? '').replace(/^\s*\(|\)\s*$/g, '').split('/')[0].trim();
}

/** 날짜 사이 일수 (YYYY-MM-DD, 시간대와 무관) */
function daysBetween(a, b) {
  const t = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}

const sortSessions = (sessions) =>
  [...sessions].sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || 0) - (b.updatedAt || 0));

/**
 * 회원 요약.
 * @returns {{ total, totalSets, firstDate, lastDate, daysSinceLast, perWeek, last, recentTitles }}
 */
export function summarizeMember(sessions, todayIso) {
  const list = sortSessions(sessions);
  if (!list.length) return { total: 0, totalSets: 0, firstDate: null, lastDate: null, daysSinceLast: null, perWeek: null, last: null, recentTitles: [] };
  const firstDate = list[0].date;
  const last = list[list.length - 1];
  const span = daysBetween(firstDate, last.date);
  const totalSets = list.reduce((n, s) => n + s.exercises.reduce((k, ex) => k + ex.groups.reduce((j, g) => j + (isLabel(g) ? 0 : Number(g.sets) || 0), 0), 0), 0);
  return {
    total: list.length,
    totalSets,
    firstDate,
    lastDate: last.date,
    daysSinceLast: todayIso ? daysBetween(last.date, todayIso) : null,
    // 2주 미만이면 주당 횟수가 들쭉날쭉해서 보여주지 않는다
    perWeek: span >= 14 ? Math.round((list.length / ((span + 1) / 7)) * 10) / 10 : null,
    last,
    recentTitles: list.slice(-5).map((s) => s.title || '').filter(Boolean),
  };
}

/**
 * 하루 동안 한 운동(+조건)의 세트들 → 그날의 대표 값.
 * 중량이 있는 세트가 있으면 중량 기준(맨몸 세트는 워밍업으로 본다), 없으면 맨몸 횟수 기준.
 * 보조 중량 운동은 가장 낮은 중량이 가장 강한 세트다.
 */
function dayPoint(date, groups, assisted, sessionIds) {
  const sets = groups.reduce((n, g) => n + (Number(g.sets) || 0), 0);
  const weighted = groups.filter((g) => parseWeight(g.weight) != null);
  if (weighted.length) {
    const ws = weighted.map((g) => parseWeight(g.weight));
    const best = assisted ? Math.min(...ws) : Math.max(...ws);
    const top = weighted.filter((g) => parseWeight(g.weight) === best);
    const reps = Math.max(...top.map((g) => repsMin(g.reps) ?? 0));
    const repsText = (top.find((g) => repsMin(g.reps) === reps) || top[0]).reps || '';
    return {
      date, sessionIds, groups, mode: 'weight', value: best, reps: reps || null, repsText,
      setsAtTop: top.reduce((n, g) => n + (Number(g.sets) || 0), 0), sets,
      note: top.map((g) => g.note).filter(Boolean).join(', '),
    };
  }
  const reps = Math.max(0, ...groups.map((g) => repsMin(g.reps) ?? 0));
  const top = groups.filter((g) => (repsMin(g.reps) ?? 0) === reps);
  return {
    date, sessionIds, groups, mode: 'body', value: reps || null, reps: reps || null,
    repsText: (top[0] && top[0].reps) || '', setsAtTop: top.reduce((n, g) => n + (Number(g.sets) || 0), 0), sets,
    note: top.map((g) => g.note).filter(Boolean).join(', '),
  };
}

/** a가 b보다 강한지 (보조 중량은 반대) */
const better = (a, b, assisted) => (assisted ? a < b : a > b);

/**
 * 같은 값(중량, 맨몸이면 횟수)이 최근 몇 번 이어졌는지. 그 사이 횟수가 늘었으면 정체가 아니라 0.
 * 최근 기록부터 거꾸로 센다.
 */
function sameStreak(points) {
  if (!points.length) return { n: 0, repsUp: false };
  const last = points[points.length - 1];
  let i = points.length - 1;
  while (i > 0 && points[i - 1].mode === last.mode && points[i - 1].value === last.value) i--;
  const n = points.length - i;
  // 중량은 같아도 그 사이 횟수가 늘었으면 정체가 아니다
  const repsUp = n > 1 && last.mode === 'weight' && (last.reps ?? 0) > (points[i].reps ?? 0);
  return { n: repsUp ? 0 : n, repsUp };
}

export const PLATEAU_MIN = 3; // "같은 중량 N회째"를 띄우는 기준

/**
 * 회원의 운동별 진행 통계. 같은 운동이라도 조건(라벨 줄·괄호 메모)이 다르면 따로 나눈다.
 * 같은 날 같은 운동(+조건)은 하루 한 점으로 합친다.
 * @returns {Array<{ key, name, condition, assisted, points, first, latest, prev, best, bestDate, signal, streak, lastDate, days }>}
 *   points: 날짜 오름차순. 각 점 { date, mode:'weight'|'body', value, reps, repsText, setsAtTop, sets, note, sessionIds, groups(그날 세트 원본) }
 *   signal: 'pr'(최고 갱신) | 'same'(같은 값 PLATEAU_MIN회 이상, 횟수도 그대로) | 'reps'(같은 중량, 횟수 증가) | 'tie'(최고 타이) | null
 */
export function exerciseStats(sessions) {
  const byKey = new Map();
  for (const s of sortSessions(sessions)) {
    for (const ex of s.exercises) {
      if (!normName(ex.name)) continue;
      let cond = conditionOf(ex.tag);
      for (const g of ex.groups) {
        if (isLabel(g)) { cond = conditionOf(g.text) || conditionOf(ex.tag); continue; }
        const key = `${normName(ex.name)}|${normName(cond)}`;
        let e = byKey.get(key);
        if (!e) byKey.set(key, (e = { key, name: ex.name, condition: cond, days: new Map() }));
        e.name = ex.name; // 가장 최근 표기
        e.condition = cond;
        let d = e.days.get(s.date);
        if (!d) e.days.set(s.date, (d = { groups: [], sessionIds: [] }));
        d.groups.push(g);
        if (!d.sessionIds.includes(s.id)) d.sessionIds.push(s.id);
      }
    }
  }
  const out = [];
  for (const e of byKey.values()) {
    const assisted = isAssisted(e.name);
    const points = [...e.days.entries()].map(([date, d]) => dayPoint(date, d.groups, assisted, d.sessionIds));
    const latest = points[points.length - 1];
    // 비교는 최근 기록과 같은 방식(중량/무중량)의 기록끼리만 한다. 무중량을 0kg으로 보지 않는다.
    // 보조 중량 역비교(낮을수록 강함)는 중량 기록에만 적용하고, 무중량 횟수는 많을수록 강하다.
    const rev = assisted && latest.mode === 'weight';
    const same = points.filter((p) => p.mode === latest.mode && p.value != null);
    const first = same[0] || null;
    const prev = same.length > 1 ? same[same.length - 2] : null;
    let best = null;
    for (const p of same) if (!best || !better(best.value, p.value, rev)) best = p; // 같은 값이면 최근 것
    let signal = null;
    const { n: streak, repsUp } = sameStreak(same);
    if (same.length > 1 && latest.value != null) {
      const before = same.slice(0, -1);
      const beforeBest = before.reduce((b, p) => (b == null || better(p.value, b, rev) ? p.value : b), null);
      if (better(latest.value, beforeBest, rev)) signal = 'pr';
      else if (streak >= PLATEAU_MIN) signal = 'same';
      else if (repsUp) signal = 'reps';
      else if (latest.value === beforeBest) signal = 'tie';
    }
    out.push({
      key: e.key, name: e.name, condition: e.condition, assisted, points,
      first, latest, prev, best, signal, streak, lastDate: latest.date, days: points.length,
    });
  }
  return out;
}

/**
 * 기록 화면 한 줄용: 이 운동의 지난번 기록과 최고 기록. 지금 기록(excludeId)은 빼고, 그 날짜까지만 본다.
 * 조건이 없는(기본) 집계를 먼저 찾고, 없으면 같은 운동의 가장 최근 조건을 쓴다.
 */
export function previousOf(sessions, name, { excludeId, until, condition = '' } = {}) {
  const past = sessions.filter((s) => s.id !== excludeId && (!until || s.date <= until));
  return previousFrom(exerciseStats(past), name, condition);
}

/** previousOf 와 같되 미리 계산한 exerciseStats 결과에서 찾는다 (기록 화면에서 운동 카드마다 다시 계산하지 않게) */
export function previousFrom(stats, name, condition = '') {
  const n = normName(name);
  if (!n) return null;
  const all = stats.filter((x) => x.key.split('|')[0] === n);
  if (!all.length) return null;
  return all.find((x) => normName(x.condition) === normName(condition))
    || [...all].sort((a, b) => b.lastDate.localeCompare(a.lastDate))[0];
}

/** 화면 표시용 값: 중량 "10 × 12", 무중량 "무중량 15회" */
export function pointText(p) {
  if (!p) return '';
  if (p.mode === 'body') return p.reps ? `무중량 ${p.repsText || p.reps}회` : '무중량';
  const reps = p.repsText ? ` × ${p.repsText}` : '';
  return `${p.value}${reps}`;
}
