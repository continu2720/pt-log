import * as core from './core.js';
import * as stats from './stats.js';
import { unzip, isZip } from './unzip.js';

// ---------- DOM 도우미 ----------

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k in el && typeof el[k] !== 'object') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, label);

/**
 * 홈 메뉴 선 아이콘 (24 격자, 선 굵기 1.8, 둥근 끝). 색은 currentColor라 테마를 따른다.
 * 가져오기 두 개는 같은 '아래 화살표'로 맞춘다.
 */
const ICONS = {
  // 말풍선 + 아래 화살표: 카톡 대화를 가져온다
  kakao: ['M6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.5V16A2.5 2.5 0 0 1 4 13.5v-7A2.5 2.5 0 0 1 6.5 4z',
    'M12 7v5.5', 'M9.5 10.25 12 12.75l2.5-2.5'],
  // 덤벨
  dumbbell: ['M7 5h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M15 5h2a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
    'M6 8.5H3.75a.75.75 0 0 0-.75.75v5.5c0 .41.34.75.75.75H6', 'M18 8.5h2.25c.41 0 .75.34.75.75v5.5c0 .41-.34.75-.75.75H18', 'M10 12h4'],
  // 저장(디스크)
  backup: ['M6 4h10l4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M8 4v4.5h7V4', 'M7.5 20v-5.5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1V20'],
  // 사람 + 아래 화살표: 회원 파일을 가져온다
  member: ['M10 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M3.5 20a6.5 6.5 0 0 1 13 0', 'M19.5 7v7', 'M17 11.5l2.5 2.5 2.5-2.5'],
};
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', class: 'ico', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(k, v);
  for (const d of ICONS[name]) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

let toastTimer = 0;
/** 아래쪽 안내. action({ label, run })을 주면 버튼(예: 실행 취소)을 달고 5초 띄운다. 긴 문장은 글자 수만큼 더 오래 둔다 */
function toast(msg, action) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.replaceChildren(msg);
  if (action) t.append(h('button', { type: 'button', class: 'toast-action', onclick: () => { hideToast(); action.run(); } }, action.label), h('span', { class: 'toast-bar' }));
  t.classList.toggle('has-action', !!action);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 5000 : Math.min(6000, 2200 + Math.max(0, msg.length - 20) * 60));
}
function hideToast() {
  clearTimeout(toastTimer);
  document.getElementById('toast')?.classList.remove('show', 'has-action');
}

/** 앱 스타일 확인 모달 (브라우저 기본 confirm 대체). 취소·배경 클릭·Esc·화면 이동 시 false */
let activeConfirmClose = null;
function askConfirm(message, { title = '확인', okText = '확인', cancelText = '취소', danger = false } = {}) {
  if (activeConfirmClose) activeConfirmClose(false);
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const appEl = document.getElementById('app');
    if (appEl) appEl.inert = true;
    let done = false;
    const close = (val) => {
      if (done) return;
      done = true;
      activeConfirmClose = null;
      document.removeEventListener('keydown', onKey);
      if (appEl) appEl.inert = false;
      backdrop.remove();
      if (prevFocus && prevFocus.isConnected) prevFocus.focus();
      resolve(val);
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); close(false); }
    };
    activeConfirmClose = close;
    const msgId = `confirm-msg-${Date.now()}`;
    const cancelBtn = btn(cancelText, () => close(false), 'grow');
    const okBtn = btn(okText, () => close(true), `${danger ? 'danger-solid' : 'primary'} grow confirm-ok`);
    const card = h('div', {
      class: 'card confirm-card',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': title,
      'aria-describedby': msgId,
      onclick: (ev) => ev.stopPropagation(),
    },
      h('strong', { class: 'confirm-title' }, title),
      h('p', { id: msgId, class: 'confirm-msg' }, message),
      h('div', { class: 'row' }, cancelBtn, okBtn));
    const backdrop = h('div', { class: 'confirm-backdrop', onclick: () => close(false) }, card);
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop);
    (danger ? cancelBtn : okBtn).focus();
  });
}

function daysSince(iso, todayIso = core.isoDate()) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const t = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(todayIso) - t(iso)) / 86400000);
}

// ---------- 저장소 (이 기기 브라우저의 localStorage) ----------

const KEY = 'ptlog.v1';
let loadError = false;
let rawBackupText = null;
let lastSavedRaw = undefined;
let dirty = false;
let saveFailed = false;
let conflict = false;
const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const emptyDb = () => ({ version: 1, members: [], sessions: [], exercises: [], parts: [...core.DEFAULT_PARTS], seeded: false });

function safeGetItem(k) {
  try {
    return { ok: true, value: localStorage.getItem(k) };
  } catch (e) {
    console.error(e);
    return { ok: false, value: null };
  }
}

function load() {
  const r = safeGetItem(KEY);
  if (!r.ok) {
    loadError = true;
    rawBackupText = null;
    lastSavedRaw = undefined;
    return emptyDb();
  }
  const raw = r.value;
  lastSavedRaw = raw;
  if (!raw) {
    loadError = false;
    rawBackupText = null;
    return emptyDb();
  }
  try {
    const d = JSON.parse(raw);
    if (
      isObj(d) && d.version === 1
      && Array.isArray(d.members) && d.members.every(isObj)
      && Array.isArray(d.sessions) && d.sessions.every((s) => isObj(s) && Array.isArray(s.exercises))
      && Array.isArray(d.exercises) && d.exercises.every(isObj)
    ) {
      loadError = false;
      rawBackupText = null;
      return d;
    }
  } catch (e) {
    console.error(e);
  }
  loadError = true; // 손상된 데이터를 빈 값으로 덮어쓰지 않도록 저장을 막는다
  rawBackupText = raw;
  return emptyDb();
}

let db = load();
let saveTimer = 0;

function renderSaveBanner() {
  const el = document.getElementById('save-banner');
  if (!el) return;
  if (conflict) {
    el.hidden = false;
    el.replaceChildren(
      h('p', null, '다른 탭에서 기록이 바뀌어 자동 저장을 멈췄습니다. 최신 기록을 불러오거나 지금 화면으로 덮어쓰세요.'),
      h('div', { class: 'row' },
        btn('최신 기록 불러오기', () => {
          db = load();
          dirty = false;
          saveFailed = false;
          conflict = false;
          renderSaveBanner();
          render();
          toast('최신 기록을 불러왔습니다');
        }, 'primary grow'),
        btn('현재 화면으로 덮어쓰기', () => {
          if (persist({ force: true })) toast('현재 화면 내용으로 저장했습니다');
        })));
    return;
  }
  if (saveFailed) {
    el.hidden = false;
    el.replaceChildren(
      h('p', null, '저장되지 않은 변경이 있습니다. 폰 저장 공간을 확인한 뒤 다시 저장해 주세요.'),
      h('div', { class: 'row' },
        btn('다시 저장', () => { if (persist()) toast('저장했습니다'); }, 'primary grow')));
    return;
  }
  el.hidden = true;
  el.replaceChildren();
}

/** 저장. 성공하면 true. 실패하면 알리고 false (호출한 쪽은 성공 안내·화면 이동을 하지 않는다) */
function persist({ force = false } = {}) {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (loadError && !force) {
    toast('저장된 기록이 손상되어 자동 저장을 멈췄습니다. 백업 화면에서 복원해 주세요.');
    return false;
  }
  if (!force && lastSavedRaw !== undefined) {
    const cur = safeGetItem(KEY);
    if (cur.ok && cur.value !== lastSavedRaw) {
      dirty = true;
      conflict = true;
      renderSaveBanner();
      toast('다른 탭에서 기록이 바뀌어 저장을 멈췄습니다. 상단 안내를 확인해 주세요.');
      return false;
    }
  }
  try {
    const nextRaw = JSON.stringify(db);
    localStorage.setItem(KEY, nextRaw);
    lastSavedRaw = nextRaw;
    dirty = false;
    saveFailed = false;
    conflict = false;
    renderSaveBanner();
    return true;
  } catch {
    dirty = true;
    saveFailed = true;
    renderSaveBanner();
    toast('저장하지 못했습니다. 폰 저장 공간이 부족하지 않은지 확인해 주세요.');
    return false;
  }
}

/** 기록 편집처럼 글자마다 바뀌는 곳은 잠깐 모았다가 저장한다 (긴 데이터를 매 글자 직렬화하지 않게) */
function saveSoon() {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 400);
}
function flushSave() {
  if (saveTimer || (dirty && !conflict)) persist();
}
window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(); });
window.addEventListener('storage', (ev) => {
  if (ev.key !== KEY && ev.key !== null) return;
  if (activeConfirmClose) activeConfirmClose(false);
  if (!dirty && !saveTimer) {
    db = load();
    if (!loadError && migrate(db)) persist();
    renderSaveBanner();
    render();
  } else {
    conflict = true;
    renderSaveBanner();
  }
});

/** 여러 항목을 바꾼 뒤 저장에 실패하면 메모리의 변경도 되돌린다 (저장된 상태와 화면이 어긋나지 않게) */
function commit() {
  if (persist()) return true;
  if (!loadError && !conflict) db = load();
  return false;
}

/** 깊은 복사. structuredClone 은 iOS 15.4 미만에 없어서 JSON으로 한다 (기록은 JSON 값뿐) */
const deepCopy = (x) => JSON.parse(JSON.stringify(x));

/** 시작·백업 복원 때 같은 순서로 한 번씩 하는 정리. 바뀐 것이 있으면 true */
function migrate(d) {
  let changed = false;
  if (!d.seeded) {
    d.exercises.push(...core.DEFAULT_EXERCISES.map((name) => ({ id: core.uid(), name, cues: [] })));
    // 처음 방문한 빈 상태에만 체험용 샘플 회원(홍길동)을 1회 넣어 준다 (지운 뒤에는 다시 생기지 않는다)
    if (!d.members.length && !d.sessions.length) {
      const demo = core.createDemoData();
      d.members.push(demo.member);
      d.sessions.push(...demo.sessions);
    }
    d.seeded = true;
    changed = true;
  }
  // 예전 기본 운동 이름(같은 운동으로 확인되어 바꾼 것)을 운동 목록에서 한 번 정리한다. 기록은 그대로
  if ((d.defaultsRev || 0) < 1) {
    core.applyRenamedDefaults(d.exercises);
    d.defaultsRev = 1;
    changed = true;
  }
  // 운동 타입 목록은 나중에 추가한 필드라 없으면 기본값(하체·상체)으로 채운다
  if (!Array.isArray(d.parts)) {
    d.parts = [...core.DEFAULT_PARTS];
    changed = true;
  }
  return changed;
}
if (!loadError && migrate(db)) persist();

const member = (id) => db.members.find((m) => m.id === id);
const sessionsOf = (mid) =>
  db.sessions.filter((s) => s.memberId === mid).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
const sortedLibrary = () => [...db.exercises].sort((a, b) => a.name.localeCompare(b.name, 'ko'));

async function copyText(text, missing = []) {
  let ok = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // iOS Safari는 readOnly + setSelectionRange 가 있어야 선택·복사된다
    const ta = h('textarea', { value: text, readOnly: true });
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  const check = missing.length ? ` 확인: ${missing.join(' · ')}` : '';
  toast(ok ? `복사했습니다. 카톡에 붙여넣으세요.${check}` : '복사하지 못했습니다. 아래 미리보기를 길게 눌러 복사하세요.');
  return ok;
}

// ---------- 기록 화면 안의 움직임 (FLIP) ----------
// 다시 그리기 전후의 위치를 재서 차이만큼 되돌렸다가 제자리로 움직인다. 동기로 끝나서 연타·키보드 포커스를 막지 않는다.
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// 화면 전환(slideIn)도 같은 판단·곡선을 쓴다
const EASE = 'cubic-bezier(.2, .8, .2, 1)';
/** 운동·세트 줄 객체마다 바뀌지 않는 키 (다시 그려도 같은 카드·줄을 알아보게) */
const keyOf = (() => { const m = new WeakMap(); let n = 0; return (o) => { if (!m.has(o)) m.set(o, String(++n)); return m.get(o); }; })();
function flip(update) {
  if (reduceMotion()) return update();
  const snap = () => {
    const m = new Map();
    for (const el of app.querySelectorAll('[data-k]')) {
      const r = el.getBoundingClientRect();
      const parent = el.parentElement.closest('[data-k]'); // 세트 줄은 카드 안 위치로 잰다 (카드 움직임과 겹치지 않게)
      m.set(el.dataset.k, { top: r.top - (parent ? parent.getBoundingClientRect().top : 0), h: r.height });
    }
    return m;
  };
  const before = snap();
  update();
  const after = snap();
  // 카드 높이가 바뀌면 그 카드 높이를 움직이고, 아래 카드는 레이아웃이 따라 밀어 준다
  const resized = [...after].some(([k, a]) => k[0] === 'c' && before.has(k) && Math.abs(before.get(k).h - a.h) > 1);
  for (const el of app.querySelectorAll('[data-k]')) {
    const k = el.dataset.k;
    const b = before.get(k);
    const a = after.get(k);
    if (!b) { el.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE }); continue; }
    if (k[0] === 'c' && Math.abs(b.h - a.h) > 1) {
      el.animate([{ height: `${b.h}px`, overflow: 'hidden' }, { height: `${a.h}px`, overflow: 'hidden' }], { duration: 220, easing: EASE });
      continue;
    }
    if (resized && k[0] === 'c') continue;
    const dy = b.top - a.top;
    if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 240, easing: EASE });
  }
}
/** 지울 카드를 접으며 사라지게 한 뒤 끝나면 돌아온다 */
function collapseOut(el) {
  if (!el || reduceMotion()) return Promise.resolve();
  return el.animate([{ height: `${el.offsetHeight}px`, opacity: 1, overflow: 'hidden' },
    { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', borderWidth: '0px', overflow: 'hidden' }],
  { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
}

/** 복사한 버튼을 잠깐 '✓ 복사됨'으로 바꿨다가 되돌린다 (안내를 놓쳐도 손가락 아래에서 확인되게) */
function flashDone(b, label = '✓ 복사됨') {
  if (!b.dataset.label) b.dataset.label = b.textContent;
  clearTimeout(b._doneTimer);
  b.textContent = label;
  b.classList.add('done');
  b._doneTimer = setTimeout(() => { b.textContent = b.dataset.label; b.classList.remove('done'); }, 1200);
}

async function shareText(text, missing = []) {
  if (!navigator.share) return copyText(text, missing);
  if (missing.length) toast(`확인: ${missing.join(' · ')}`);
  try {
    await navigator.share({ text });
  } catch { /* 사용자가 취소 */ }
}

const WEEK = '일월화수목금토';
function dateLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const thisYear = new Date().getFullYear();
  return `${y !== thisYear ? y + '. ' : ''}${m}/${d} (${WEEK[new Date(y, m - 1, d).getDay()]})`;
}

function bar(title, back, ...actions) {
  return h('header', { class: 'bar' },
    back ? h('a', { class: 'back', href: back, 'aria-label': '뒤로 가기', onclick: (e) => goBack(e, back) }, '‹') : null,
    h('h1', null, title),
    ...actions);
}

// ---------- 라우팅 ----------

const app = document.getElementById('app');
/** 화면 요소를 붙인다. 조건부로 빠진 요소(null·false)는 건너뛴다 ("null" 글자가 찍히지 않게) */
const show = (...kids) => app.append(...kids.flat(Infinity).filter((c) => c != null && c !== false));

// 폰(특히 iOS 홈 화면 앱)에서는 <a download>가 동작하지 않거나 JSON 원문 화면에 갇힐 수 있어 공유 시트를 쓴다
// iPadOS Safari 는 Mac UA 를 보내므로 터치 지원으로 구분한다
const isPhone = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) || matchMedia('(display-mode: standalone)').matches;

/** 파일 저장: 폰은 공유 시트(Android Chrome은 .json 공유를 막아 .json.txt 폴백), 그 밖에는 다운로드 */
async function download(name, data, { rawText = false } = {}) {
  const text = rawText ? String(data) : JSON.stringify(data, null, 1);
  const mime = rawText ? 'text/plain' : 'application/json';
  if (isPhone() && typeof File === 'function') {
    const primary = new File([text], name, { type: mime });
    const txtFallback = !rawText ? new File([text], name.replace(/\.json$/i, '.json.txt'), { type: 'text/plain' }) : null;
    const shareFile = navigator.canShare?.({ files: [primary] })
      ? primary
      : (txtFallback && navigator.canShare?.({ files: [txtFallback] }) ? txtFallback : null);
    if (shareFile) {
      try {
        await navigator.share({ files: [shareFile], title: shareFile.name });
        return true;
      } catch (e) {
        if (e?.name === 'AbortError') return false; // 사용자가 취소
      }
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  toast('파일을 저장했습니다. 다운로드 폴더를 확인해 주세요.');
  setTimeout(() => URL.revokeObjectURL(url), 60000); // 다운로드 확인창을 늦게 눌러도 되게
  return true;
}

/** 파일 고르기 → JSON 읽기. 취소했거나 JSON이 아니면 null */
function pickJson() {
  return new Promise((resolve) => {
    // 카톡·파일 앱에서 받은 .json / .json.txt 가 text/plain 등으로 분류돼도 고를 수 있게 넓게 받는다
    // iOS 16.3 이하는 cancel 이벤트가 없어 취소한 입력칸이 남으므로 다음에 열 때 치운다
    document.querySelectorAll('input.pick-json').forEach((el) => el.remove());
    const input = h('input', { class: 'pick-json', type: 'file', accept: '.json,.txt,application/json,text/plain,application/octet-stream', hidden: true });
    let done = false;
    const finish = (v) => { if (done) return; done = true; input.remove(); resolve(v); };
    input.addEventListener('change', async () => {
      const f = input.files[0];
      if (!f) return finish(null);
      try { finish(JSON.parse(await f.text())); } catch { toast('올바른 백업·회원 파일이 아니거나 파일을 읽지 못했습니다.'); finish(null); }
    });
    input.addEventListener('cancel', () => finish(null));
    document.body.append(input);
    input.click();
  });
}

/**
 * 카톡 대화 내보내기 파일을 글로 읽는다. 취소하거나 못 읽으면 null.
 * - .txt 하나 또는 여러 개(아이폰처럼 -1, -2 …로 나뉜 것을 한 번에 고르면 순서대로 잇는다)
 * - .zip(아이폰 메일 첨부): 안의 .txt를 꺼내 순서대로 잇는다
 */
function pickText() {
  return new Promise((resolve) => {
    document.querySelectorAll('input.pick-text').forEach((el) => el.remove());
    const input = h('input', { class: 'pick-text', type: 'file', multiple: true,
      accept: '.txt,.zip,text/plain,application/zip,application/x-zip-compressed,application/octet-stream', hidden: true });
    let done = false;
    const finish = (v) => { if (done) return; done = true; input.remove(); resolve(v); };
    input.addEventListener('change', async () => {
      const files = [...input.files];
      if (!files.length) return finish(null);
      try {
        const parts = [];
        for (const f of files) {
          const bytes = new Uint8Array(await f.arrayBuffer());
          if (isZip(bytes)) {
            const inner = await unzip(bytes, (name) => /\.txt$/i.test(name));
            parts.push(...inner.map((x) => ({ name: x.name.split('/').pop(), text: new TextDecoder('utf-8').decode(x.data) })));
          } else parts.push({ name: f.name, text: new TextDecoder('utf-8').decode(bytes) });
        }
        if (!parts.length) { toast('zip 안에 .txt 파일이 없습니다.'); return finish(null); }
        finish(parts.length === 1 ? parts[0].text : core.joinKakaoParts(parts));
      } catch (e) { toast(e?.message || '파일을 읽지 못했습니다.'); finish(null); }
    });
    input.addEventListener('cancel', () => finish(null));
    document.body.append(input);
    input.click();
  });
}

const safeFileName = (s) => s.replace(/[\\/:*?"<>|\s]+/g, '_');

async function importMemberFile(d) {
  if (loadError) return toast('기존 기록을 읽지 못한 상태라 가져올 수 없습니다. 먼저 백업 화면에서 복원해 주세요.');
  let plan;
  try {
    plan = core.mergeMemberBundle(db, d, { dryRun: true });
  } catch (e) {
    return toast(e.message);
  }
  const name = d.member.name.trim();
  const counts = [`새 기록 ${plan.added}개 추가`, plan.replaced && `기존 기록 ${plan.replaced}개 업데이트`, plan.kept && `이 폰 기록이 더 최신이라 ${plan.kept}개 유지`].filter(Boolean).join(', ');
  const msg = plan.merged
    ? `'${member(plan.memberId).name}' 회원에 합칠까요?\n${counts}`
    : `'${name}' 회원을 새로 추가할까요?\n${counts}${plan.sameName ? `\n\n※ 같은 이름의 '${plan.sameName}' 회원이 이미 있지만, 기존 회원과 합치지 않고 새 회원으로 따로 추가됩니다.` : ''}`;
  if (!await askConfirm(msg, { title: '회원 파일 가져오기', okText: '가져오기' })) return;
  const r = core.mergeMemberBundle(db, d);
  if (!commit()) return;
  toast([`추가 ${r.added}개`, r.replaced && `바뀜 ${r.replaced}개`, r.kept && `유지 ${r.kept}개`, r.learned && `새 운동 ${r.learned}개`].filter(Boolean).join(' · '));
  location.hash = `#/m/${r.memberId}`;
}

function render() {
  const [, view, id, sub, key] = (location.hash.slice(1) || '/').split('/');
  app.replaceChildren();
  if (loadError) app.append(h('p', { class: 'warn' }, '저장된 기록을 읽지 못했습니다. 기존 기록이 지워지지 않도록 새로 수정하지 말고, 백업 화면에서 복원해 주세요.'));
  switch (view) {
    case 'm':
      if (!member(id)) return (location.hash = '#/');
      if (sub === 'ex') {
        let decoded;
        try { decoded = decodeURIComponent(key || ''); } catch { return (location.hash = `#/m/${id}`); }
        return exerciseDetailView(id, decoded);
      }
      return memberView(id, sub === 'log' ? 'log' : 'home');
    case 's': return db.sessions.some((s) => s.id === id) ? sessionView(id) : (location.hash = '#/');
    case 'import': return importView(id);
    case 'library': return libraryView();
    case 'parts': return partsView();
    case 'backup': return backupView();
    case 'help': return helpView();
    default: return homeView();
  }
}
/** 기록 화면을 떠날 때 아무것도 적지 않은 기록이면 지운다 (잘못 누른 `+ 오늘 운동 기록`이 0세트 기록으로 남지 않게) */
function dropBlankSession(fromHash, toHash) {
  const [, view, id] = (fromHash.slice(1) || '/').split('/');
  // 타입 편집은 기록 화면에서 잠깐 다녀오는 곳이라 지우지 않는다 (돌아올 기록이 없어지지 않게)
  if (view !== 's' || toHash === fromHash || toHash.startsWith('#/parts') || loadError || conflict) return;
  const s = db.sessions.find((x) => x.id === id);
  if (!s || !core.isBlankSession(s)) return;
  db.sessions = db.sessions.filter((x) => x !== s);
  if (commit()) toast('적은 내용이 없는 기록은 남기지 않았습니다');
}
let lastHash = '';
let currentHash = location.hash;
// 앱 안에서 쌓인 화면 순서. 상단 ‹ 가 방문 기록을 계속 쌓으면 안드로이드 뒤로 가기가 방금 떠난 화면으로 돌아가서 직접 관리한다
const normHash = (x) => (x && x !== '#' ? x : '#/');
const navStack = [normHash(location.hash)];
let replacingHash = false;
function goBack(e, target) {
  e.preventDefault();
  if (normHash(target) === normHash(location.hash)) return;
  if (navStack.length > 1 && navStack[navStack.length - 2] === normHash(target)) history.back();
  else { replacingHash = true; location.replace(target); }
}
window.addEventListener('hashchange', () => {
  const now = normHash(location.hash);
  let dir = 'forward';
  if (replacingHash) { navStack[navStack.length - 1] = now; replacingHash = false; dir = 'back'; }
  else if (navStack.length > 1 && navStack[navStack.length - 2] === now) { navStack.pop(); dir = 'back'; }
  else navStack.push(now);
  if (activeConfirmClose) activeConfirmClose(false);
  if (document.getElementById('toast')?.classList.contains('has-action')) hideToast(); // 실행 취소는 그 화면에서만
  flushSave();
  dropBlankSession(currentHash, location.hash);
  lastHash = currentHash;
  currentHash = location.hash;
  render();
  window.scrollTo(0, 0);
  slideIn(dir);
});

/**
 * 화면 전환: 새 화면을 바로 그린 뒤 내용만 옆에서 살짝 밀려 들어오게 한다(상단 바는 글자만 페이드).
 * View Transitions는 전환 중(약 0.3초) 탭을 모두 삼켜서 쓰지 않는다. 이 방식은 움직이는 동안에도 바로 누를 수 있다.
 */
function slideIn(dir) {
  if (reduceMotion()) return;
  const dx = dir === 'back' ? -24 : 24;
  for (const el of app.children) {
    if (el.classList.contains('bar')) {
      for (const c of el.children) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    } else el.animate([{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE });
  }
}

// ---------- 회원 목록 ----------

function homeView() {
  const list = h('ul', { class: 'list' });
  const search = h('input', { type: 'search', placeholder: '회원 검색', oninput: fill });
  const nameIn = h('input', { placeholder: '새 회원 이름' });

  function fill() {
    const q = core.normName(search.value);
    // 회원별 최근 기록·기록 수를 한 번에 센다
    const stat = new Map();
    for (const s of db.sessions) {
      const t = stat.get(s.memberId) || { count: 0, last: null };
      t.count++;
      if (!t.last || s.date > t.last.date || (s.date === t.last.date && s.updatedAt > t.last.updatedAt)) t.last = s;
      stat.set(s.memberId, t);
    }
    const today = core.isoDate();
    const rows = db.members
      .filter((m) => !q || core.normName(m.name).includes(q))
      .map((m) => ({ m, last: stat.get(m.id)?.last, count: stat.get(m.id)?.count || 0 }))
      .sort((a, b) => (b.last?.date || '').localeCompare(a.last?.date || '') || a.m.name.localeCompare(b.m.name, 'ko'));
    list.replaceChildren(...rows.map(({ m, last, count }) => {
      const days = last ? daysSince(last.date, today) : null;
      return h('li', null, h('a', { href: `#/m/${m.id}` },
        h('div', { class: 'member-row' },
          h('strong', null, m.name),
          days != null ? h('span', { class: `visit-badge${days >= 14 ? ' stale' : ''}` }, agoText(days)) : null),
        h('span', { class: 'sub' }, last ? `최근 ${dateLabel(last.date)} ${last.title} · 총 ${count}회` : '기록 없음')));
    }));
    if (!rows.length) list.append(h('li', { class: 'empty' }, db.members.length ? '검색 결과 없음' : '회원을 먼저 추가하세요'));
  }

  function add() {
    const name = nameIn.value.trim();
    if (!name) return;
    const m = { id: core.uid(), name, createdAt: Date.now() };
    db.members.push(m);
    if (!commit()) return;
    location.hash = `#/m/${m.id}`;
  }

  const lastBk = getLastBackup();
  const bkDays = lastBk ? daysSince(lastBk) : null;
  const hasRealSessions = db.sessions.some((s) => s.memberId !== core.DEMO_MEMBER_ID);
  const needBk = hasRealSessions && (bkDays == null || bkDays >= BACKUP_REMIND_DAYS);

  show(
    bar('PT 기록', null,
      themeToggleBtn(),
      h('a', { class: 'button ghost bar-action', href: '#/help' }, '사용법')),
    h('nav', { class: 'menu' },
      h('a', { href: '#/import' }, icon('kakao'), '카톡 기록 가져오기'),
      h('a', { href: '#/library' }, icon('dumbbell'), '운동 목록'),
      h('a', { href: '#/backup', class: needBk ? 'menu-warn' : null },
        icon('backup'), '백업',
        needBk ? h('span', { class: 'menu-badge' }, bkDays == null ? '권장' : `${bkDays}일 전`) : null),
      h('button', { type: 'button', onclick: async () => { const d = await pickJson(); if (d) importMemberFile(d); } }, icon('member'), '회원 파일 가져오기')),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); add(); } }, nameIn, h('button', { class: 'primary' }, '추가')),
    search,
    list,
    h('footer', { class: 'app-footer' },
      '문의 ',
      h('a', { href: 'mailto:continu2720@gmail.com' }, 'continu2720@gmail.com')));
  fill();
}

// ---------- 회원 상세 ----------

function newSession(memberId, from) {
  const s = {
    id: core.uid(),
    memberId,
    date: core.isoDate(),
    title: from?.title || '',
    tag: from?.tag || '',
    memo: '',
    exercises: from ? deepCopy(from.exercises) : [],
    ...(Number.isInteger(from?.startNo) ? { startNo: from.startNo } : {}),
    updatedAt: Date.now(),
  };
  db.sessions.push(s);
  if (!commit()) return;
  location.hash = `#/s/${s.id}`;
}

function memberView(id, tab) {
  const m = member(id);
  const list = sessionsOf(id);
  const today = core.isoDate();
  const todaySession = list.find((s) => s.date === today); // 오늘 것 중 가장 최근에 고친 기록
  const renameBtn = btn('이름 수정', toggleRename, 'ghost');
  renameBtn.setAttribute('aria-expanded', 'false');
  const nameIn = h('input', {
    type: 'text',
    value: m.name,
    placeholder: '회원 이름',
    'aria-label': '회원 이름',
    autocomplete: 'off',
    enterkeyhint: 'done',
    onkeydown: (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); closeRename(); } },
  });
  const renameBox = h('form', {
    class: 'card rename-box',
    hidden: true,
    onsubmit: (ev) => {
      ev.preventDefault();
      const name = nameIn.value.trim();
      if (!name) { toast('이름을 입력하세요'); nameIn.focus(); return; }
      if (name === m.name) { closeRename(); return; }
      m.name = name;
      if (!commit()) return;
      toast('이름을 바꿨습니다');
      render();
    },
  },
    h('span', { class: 'rename-label' }, '회원 이름 수정'),
    nameIn,
    h('div', { class: 'row' },
      h('button', { type: 'submit', class: 'primary grow' }, '저장'),
      btn('취소', closeRename)));

  function closeRename() {
    renameBox.hidden = true;
    renameBtn.textContent = '이름 수정';
    renameBtn.setAttribute('aria-expanded', 'false');
  }
  function toggleRename() {
    if (!renameBox.hidden) return closeRename();
    nameIn.value = m.name;
    renameBox.hidden = false;
    renameBtn.textContent = '닫기';
    renameBtn.setAttribute('aria-expanded', 'true');
    nameIn.focus();
    nameIn.select();
  }

  show(
    bar(m.name, '#/', renameBtn),
    renameBox,
    // 오늘 기록이 이미 있으면 그 기록을 이어 쓰게 한다 (누를 때마다 같은 날 기록이 또 생기지 않게)
    todaySession
      ? h('div', { class: 'row' },
        h('a', { class: 'button primary grow', href: `#/s/${todaySession.id}` }, '오늘 기록 이어쓰기'),
        btn('+ 새 기록', () => newSession(id)),
        h('a', { class: 'button', href: `#/import/${id}` }, '붙여넣기'))
      : h('div', { class: 'row' },
        btn('+ 오늘 운동 기록', () => newSession(id), 'primary grow'),
        h('a', { class: 'button', href: `#/import/${id}` }, '붙여넣기')),
    memberMemoBox(m),
    h('nav', { class: 'tabs' },
      h('a', { href: `#/m/${id}`, class: tab === 'home' ? 'on' : null }, '요약'),
      h('a', { href: `#/m/${id}/log`, class: tab === 'log' ? 'on' : null }, `기록 (${list.length})`)),
    ...(tab === 'home' ? memberHome(id, list) : memberLog(m, list)),
    h('div', { class: 'danger-zone' },
      btn('회원 삭제', async () => {
        if (!await askConfirm(`${m.name} 회원과 기록 ${list.length}개를 삭제할까요?\n되돌릴 수 없습니다.`, { title: '회원 삭제', okText: '삭제', danger: true })) return;
        db.members = db.members.filter((x) => x.id !== id);
        db.sessions = db.sessions.filter((s) => s.memberId !== id);
        if (!commit()) return;
        location.hash = '#/';
      }, 'danger')));
}

/** 회원별 고정 메모 (부상·주의사항·목표). 회원 홈과 기록 화면에서 함께 참고한다 */
function memberMemoBox(m) {
  const wrap = h('div', { class: 'memo-wrap' });
  function drawView() {
    if (m.memo) {
      wrap.replaceChildren(h('section', { class: 'card memo-card' },
        h('div', { class: 'memo-head' },
          h('span', { class: 'memo-label' }, '📌 회원 메모'),
          btn('수정', drawEdit, 'ghost memo-edit-btn')),
        h('p', { class: 'memo-body' }, m.memo)));
    } else {
      wrap.replaceChildren(btn('+ 회원 메모 추가 (부상·주의사항·목표)', drawEdit, 'add small memo-add'));
    }
  }
  function drawEdit() {
    const ta = h('textarea', {
      rows: 3,
      value: m.memo || '',
      placeholder: '예: 왼쪽 무릎 주의, 허리 디스크 이력, 힙 강화 집중',
      'aria-label': '회원 메모',
      onkeydown: (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); drawView(); } },
    });
    wrap.replaceChildren(h('form', {
      class: 'card memo-card',
      onsubmit: (ev) => {
        ev.preventDefault();
        const text = ta.value.trim();
        if (text) m.memo = text;
        else delete m.memo;
        if (!commit()) return;
        toast(text ? '회원 메모를 저장했습니다' : '회원 메모를 지웠습니다');
        drawView();
      },
    },
      h('span', { class: 'memo-label' }, '📌 회원 메모 (부상·주의사항·목표)'),
      ta,
      h('div', { class: 'row' },
        h('button', { type: 'submit', class: 'primary grow' }, '저장'),
        btn('취소', drawView))));
    ta.focus();
  }
  drawView();
  return wrap;
}

const shortDate = (iso) => { const [, mo, d] = iso.split('-').map(Number); return `${mo}/${d}`; };
const agoText = (n) => (n == null ? '' : n < 0 ? `${-n}일 후` : n === 0 ? '오늘' : n === 1 ? '어제' : `${n}일 전`);
const SIGNAL = {
  pr: () => '최고 갱신',
  tie: () => '최고 타이',
  reps: () => '횟수 ↑',
  same: (st) => `같은 ${st.latest.mode === 'body' ? '횟수' : '중량'} ${st.streak}회째`,
};
/** 흐름 칸의 값: 중량은 숫자, 무중량은 횟수에 "회" ("15회"). 좁은 폭에서 잘리지 않게 짧게 */
const flowValue = (p) => (p.mode === 'body' ? (p.reps ? `${p.reps}회` : '무중량') : String(p.value)) + (p.note ? '*' : '');
const exTitle = (st) => (st.condition ? `${st.name} (${st.condition})` : st.name);

/** 요약 탭: 회원 한눈 요약 + 운동별 진행 카드 */
function memberHome(id, list) {
  if (!list.length) return [h('p', { class: 'hint' }, '아직 기록이 없습니다. 기록이 쌓이면 운동별 중량 변화가 여기 나옵니다.')];
  const sum = stats.summarizeMember(list, core.isoDate());
  const all = stats.exerciseStats(list).filter((st) => st.latest.value != null || st.latest.mode === 'body');
  const card = h('section', { class: 'summary' },
    h('div', null, h('strong', null, `총 ${sum.total}회`),
      ` · ${sum.perWeek ? `주 ${sum.perWeek}회 · ` : ''}${shortDate(sum.firstDate)} ~ ${shortDate(sum.lastDate)}`),
    h('a', { href: `#/s/${sum.last.id}` },
      `최근 ${dateLabel(sum.last.date)} ${sum.last.title} · ${core.sessionSets(sum.last)}세트 · ${agoText(sum.daysSinceLast)} ›`),
    sum.recentTitles.length > 1 ? h('div', { class: 'sub' }, `흐름  ${sum.recentTitles.join(' → ')}`) : null);

  let sort = 'recent';
  let showOnce = false;
  const listEl = h('ul', { class: 'list ex-stats' });
  const search = h('input', { type: 'search', placeholder: '운동 검색 (초성 가능)', oninput: fill });
  const sortBtns = [['recent', '최근순'], ['often', '자주 한 순']].map(([k, label]) =>
    h('button', { type: 'button', class: 'chip', onclick: () => { sort = k; fill(); } }, label));
  const more = h('button', { type: 'button', class: 'add small', onclick: () => { showOnce = true; fill(); } });

  function fill() {
    sortBtns.forEach((b, i) => b.classList.toggle('on', ['recent', 'often'][i] === sort));
    const q = search.value;
    let rows = core.normName(q) ? all.filter((st) => core.matchRank(exTitle(st), q) >= 0) : all;
    rows = [...rows].sort(sort === 'often'
      ? (a, b) => b.days - a.days || b.lastDate.localeCompare(a.lastDate)
      : (a, b) => b.lastDate.localeCompare(a.lastDate) || b.days - a.days);
    // 한 번만 한 운동은 접어 둔다 (검색할 때는 모두)
    const once = core.normName(q) || showOnce ? [] : rows.filter((st) => st.days < 2);
    const shown = once.length ? rows.filter((st) => st.days >= 2) : rows;
    listEl.replaceChildren(...shown.map((st) => exStatItem(id, st)));
    if (!shown.length) listEl.append(h('li', { class: 'empty' }, q ? '검색 결과 없음' : '두 번 이상 한 운동이 아직 없습니다'));
    more.hidden = !once.length;
    more.textContent = `한 번만 한 운동 ${once.length}개 보기`;
  }

  fill();
  return [card, h('h2', null, '운동별 변화'), search, h('div', { class: 'chips' }, sortBtns), listEl, more,
    h('p', { class: 'hint' }, '각 날짜에서 가장 무거운 세트를 기준으로 보여줍니다(무중량 운동은 최대 횟수). 숫자 뒤 * 표시는 메모가 적힌 세트이며, 원암·투암처럼 조건이 다른 기록은 따로 집계합니다.')];
}

function exStatItem(id, st) {
  const pts = st.points.slice(-5);
  const flow = (st.points.length > 5 ? '… → ' : '') + pts.map(flowValue).join(' → ');
  const best = st.best && st.best !== st.latest ? ` · 최고 ${stats.pointText(st.best)}` : '';
  const first = st.first && st.days > 2 && st.first.value !== st.latest.value && st.latest.mode === 'weight' ? ` · 첫 ${st.first.value}` : '';
  return h('li', null, h('a', { href: `#/m/${id}/ex/${encodeURIComponent(st.key)}` },
    h('div', { class: 'ex-head' },
      h('strong', null, st.name, st.condition ? h('span', { class: 'cond' }, ` (${st.condition})`) : null),
      st.signal ? h('span', { class: `badge ${st.signal}` }, SIGNAL[st.signal](st)) : null),
    h('span', { class: 'sub' }, `최근 ${stats.pointText(st.latest)}${st.latest.note ? ` (${st.latest.note})` : ''}${best}${first}`),
    st.assisted ? h('span', { class: 'sub' }, '보조 중량: 숫자가 낮을수록 강도가 높습니다') : null,
    h('div', { class: 'flow' }, h('span', null, flow), h('span', { class: 'sub' }, `${st.days}회 · ${shortDate(st.lastDate)}`))));
}

/** 기록 탭: 예전 회원 화면 그대로 */
function memberLog(m, list) {
  const id = m.id;
  return [
    h('ul', { class: 'list' },
      list.length
        ? list.map((s) => h('li', null, h('a', { href: `#/s/${s.id}` },
          h('strong', null, `${dateLabel(s.date)} ${s.title}`),
          h('span', { class: 'sub' }, `${s.exercises.map((e) => e.name).filter(Boolean).join(', ') || '운동 없음'} · ${core.sessionSets(s)}세트`))))
        : h('li', { class: 'empty' }, '아직 기록이 없습니다')),
    list.length
      ? h('div', { class: 'row' },
        btn('전체 기록 복사', () => copyText([...list].reverse().map(core.formatSession).join('\n\n\n')), 'grow'))
      : null,
    h('div', { class: 'row' },
      btn('회원 파일 내보내기', () => download(`pt-log-${safeFileName(m.name)}-${core.isoDate()}.json`, core.memberBundle(db, id)), 'grow')),
    h('p', { class: 'hint' }, '이 회원의 운동 기록·회원 메모와 자주 쓰는 코칭 포인트가 파일로 저장됩니다. 다른 폰이나 다른 선생님께 보낸 뒤, 홈 화면의 "회원 파일 가져오기"로 불러올 수 있습니다.'),
  ];
}

/** 운동 상세: 첫·최근·최고, 추이 그래프, 날짜별 세트 */
function exerciseDetailView(id, key) {
  const st = stats.exerciseStats(sessionsOf(id)).find((x) => x.key === key);
  if (!st) return (location.hash = `#/m/${id}`);
  const box = (label, p) => h('div', null, h('span', { class: 'sub' }, p ? `${label} ${shortDate(p.date)}` : label),
    h('strong', null, p ? stats.pointText(p) : '-'), p?.note ? h('span', { class: 'sub' }, `(${p.note})`) : null);
  const delta = (a, b) => { const d = Math.round((a - b) * 100) / 100; return `${d > 0 ? '+' : ''}${d}`; };
  const w = st.latest.mode === 'weight';
  const deltas = [
    st.first && st.first !== st.latest && st.latest.value != null ? `첫 대비 ${delta(st.latest.value, st.first.value)}${w ? '' : '회'}` : null,
    st.prev && st.latest.value != null ? `직전 대비 ${delta(st.latest.value, st.prev.value)}${w ? '' : '회'}` : null,
  ].filter(Boolean).join(' · ');
  show(
    bar(exTitle(st), `#/m/${id}`, h('span', { class: 'total' }, `${st.days}회`)),
    h('div', { class: 'trio' }, box('첫', st.first), box('최근', st.latest), box('최고', st.best)),
    deltas ? h('p', { class: 'hint' }, deltas) : null,
    st.assisted ? h('p', { class: 'hint' }, '보조 중량 운동입니다. 숫자가 낮을수록 강도가 높습니다.') : null,
    trendChart(st),
    h('h2', null, '날짜별 기록'),
    h('ul', { class: 'list' }, [...st.points].reverse().map((p) => h('li', null, h('a', { href: `#/s/${p.sessionIds[0]}` },
      h('strong', null, `${dateLabel(p.date)} · ${stats.pointText(p)}${p.note ? ` (${p.note})` : ''}`),
      h('span', { class: 'sub' }, p.groups.map(core.formatGroup).join(' · ')))))),
    h('p', { class: 'hint' }, `각 날짜에서 가장 ${st.assisted ? '가벼운(보조가 적은)' : '무거운'} 세트를 기준으로 집계합니다. 같은 날 중량 세트와 무중량(No) 세트를 함께 한 경우, 무중량 세트는 워밍업으로 보고 제외합니다.`));
}

/** 추이 꺾은선 (SVG 직접). 최근과 같은 방식(중량/맨몸) 기록이 2개 이상일 때만 */
function trendChart(st) {
  const pts = st.points.filter((p) => p.mode === st.latest.mode && p.value != null).slice(-30);
  if (pts.length < 2) return null;
  const NS = 'http://www.w3.org/2000/svg';
  const W = 320, H = 150, L = 34, R = 10, T = 12, B = 26;
  const vs = pts.map((p) => p.value);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (lo === hi) { lo -= 1; hi += 1; }
  const x = (i) => L + (i * (W - L - R)) / (pts.length - 1);
  const y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const el = (tag, attrs, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${exTitle(st)} 추이` });
  for (const v of [hi, lo]) {
    svg.append(el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }));
    svg.append(el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'axis' }, String(Math.round(v * 100) / 100)));
  }
  svg.append(el('polyline', { points: pts.map((p, i) => `${x(i)},${y(p.value)}`).join(' '), class: 'trend' }));
  pts.forEach((p, i) => svg.append(el('circle', { cx: x(i), cy: y(p.value), r: 4, class: p.note ? 'dot noted' : 'dot' })));
  svg.append(el('text', { x: L, y: H - 6, class: 'axis' }, shortDate(pts[0].date)));
  svg.append(el('text', { x: W - R, y: H - 6, 'text-anchor': 'end', class: 'axis' }, shortDate(pts[pts.length - 1].date)));
  return h('div', { class: 'card chart-wrap' }, svg,
    h('span', { class: 'sub' }, `${st.latest.mode === 'body' ? '무중량 횟수' : `중량${st.assisted ? ' (낮을수록 강함)' : ''}`} · 속이 빈 점 = 메모가 있는 날`));
}

// ---------- 운동 기록 편집 ----------


// 완료한 운동 카드 접힘 상태 (메모리에만 유지해 저장·백업·카톡 포맷에 영향 없음)
const collapsedExercises = new WeakSet();

function sessionView(id) {
  const s = db.sessions.find((x) => x.id === id);
  const m = member(s.memberId);
  const preview = h('pre', { class: 'preview' });
  const totalEl = h('span', { class: 'total' });

  const roundTripWarn = h('p', { class: 'warn', hidden: true },
    '카톡으로 복사한 뒤 나중에 다시 불러올 때 형식이 어긋날 수 있습니다. 메모가 숫자 세트(예: 20-10)나 번호(예: 1. )로 시작하지 않게 쓰고, '
    + '부위·운동 이름에 "(3세트)" 같은 괄호를 빼 주세요. 횟수는 12, 12~15, 10+5처럼 적어 주세요.');
  const incompleteWarn = h('p', { class: 'warn incomplete', hidden: true });
  const refresh = () => {
    preview.textContent = core.formatSession(s);
    const missing = core.incompleteParts(s);
    incompleteWarn.hidden = !missing.length;
    incompleteWarn.textContent = `보내기 전 확인: ${missing.join(' · ')}`;
    totalEl.textContent = `총 ${core.sessionSets(s)}세트`;
    // 내보낸 텍스트를 다시 가져왔을 때 텍스트와 구조가 같은지 확인한다
    roundTripWarn.hidden = core.roundTrips(s);
  };
  const touch = () => {
    s.updatedAt = Date.now();
    saveSoon();
    refresh();
  };
  const learn = () => { if (core.learnExercises(db.exercises, s.exercises)) persist(); };
  const rerender = () => { render(); };

  // 이 회원의 지난 기록(이 기록 제외, 이 날짜까지)으로 운동마다 "지난번·최고"를 보여 준다. 한 번만 계산한다
  const past = stats.exerciseStats(db.sessions.filter((x) => x.memberId === s.memberId && x.id !== s.id && x.date <= s.date));
  const titleIn = h('input', { value: s.title, placeholder: '부위 (예: 하체)', oninput: () => { s.title = titleIn.value; touch(); markChips(); } });
  // 지금 고른 부위 칩을 진하게 표시한다
  const partChips = (db.parts || []).map((p) =>
    h('button', { type: 'button', class: 'chip', onclick: () => { s.title = p; titleIn.value = p; touch(); markChips(); } }, p));
  const markChips = () => partChips.forEach((c) => {
    const on = c.textContent === s.title.trim();
    c.classList.toggle('on', on);
    c.setAttribute('aria-pressed', String(on));
  });
  markChips();

  show(
    bar(m.name, lastHash === `#/m/${m.id}` || lastHash.startsWith(`#/m/${m.id}/`) ? lastHash : `#/m/${m.id}`, totalEl),
    m.memo ? h('div', { class: 'memo-strip' }, h('strong', null, '📌 회원 메모'), h('p', { class: 'memo-body' }, m.memo)) : null,
    h('div', { class: 'row' },
      h('input', { type: 'date', value: s.date, onchange: (e) => { if (e.target.value) { s.date = e.target.value; touch(); } else e.target.value = s.date; } }), // iOS '지우기'로 비우면 되돌린다
      titleIn),
    h('div', { class: 'chips' },
      partChips,
      h('a', { class: 'chip ghost', href: '#/parts' }, '✎ 타입 편집')),
    h('details', { open: !!(s.memo || s.tag) },
      h('summary', null, '오늘 전체 메모'),
      h('input', { value: s.tag || '', placeholder: '상단 추가 메모 (예: 복근 → 18세트 + 복근)', oninput: (e) => { s.tag = cleanTag(e.target); touch(); } }),
      h('textarea', { rows: 2, value: s.memo, placeholder: '오늘 전체 특이사항·메모', oninput: (e) => { s.memo = e.target.value; touch(); } })),
    ...s.exercises.map((ex, i) => exerciseCard(s, ex, i, touch, learn, rerender, past)),
    btn('+ 운동 추가', () => {
      flip(() => {
        s.exercises.push({ name: '', cues: [], memo: '', groups: [{ weight: '', reps: '', sets: 1, note: '' }] });
        touch();
        rerender();
      });
      const names = app.querySelectorAll('.card input.name');
      names[names.length - 1]?.focus();
    }, 'add'),
    h('h2', null, '카톡 미리보기'),
    incompleteWarn,
    roundTripWarn,
    preview,
    h('div', { class: 'row' },
      btn('이 루틴으로 새 기록', () => newSession(s.memberId, s), 'grow'),
      btn('기록 삭제', async () => {
        if (!await askConfirm('이 기록을 삭제할까요?\n되돌릴 수 없습니다.', { title: '기록 삭제', okText: '삭제', danger: true })) return;
        db.sessions = db.sessions.filter((x) => x.id !== s.id);
        if (!commit()) return;
        location.hash = `#/m/${m.id}`;
      }, 'danger')),
    h('div', { class: 'sticky' },
      btn('카톡용 복사', async (e) => { const b = e.currentTarget; learn(); if (await copyText(core.formatSession(s), core.incompleteParts(s))) flashDone(b); }, 'primary grow'),
      btn('공유', () => { learn(); shareText(core.formatSession(s), core.incompleteParts(s)); })));
  refresh();
}

function exerciseCard(s, ex, i, touch, learn, rerender, past) {
  const hasSets = ex.groups.some((g) => !core.isLabel(g));
  const no = `${(Number.isInteger(s.startNo) ? s.startNo : 1) + i}.`;
  const sets = core.exerciseSets(ex);
  const collapsed = collapsedExercises.has(ex);
  const toggleCollapse = () => flip(() => {
    if (collapsed) collapsedExercises.delete(ex);
    else collapsedExercises.add(ex);
    rerender();
  });
  // 다시 그린 뒤 이 카드의 세트 줄 중량 칸으로 커서를 옮긴다 (수업 중 칸을 다시 누르지 않게)
  const focusWeight = (last) => {
    const ws = app.querySelectorAll('.card')[i]?.querySelectorAll('.group-row input.weight') || [];
    (last ? ws[ws.length - 1] : ws[0])?.focus();
  };
  const move = (d) => {
    const j = i + d;
    if (j < 0 || j >= s.exercises.length) return;
    flip(() => {
      [s.exercises[i], s.exercises[j]] = [s.exercises[j], s.exercises[i]];
      touch();
      rerender();
    });
  };

  if (collapsed) {
    return h('section', { class: 'card collapsed', 'data-k': `c${keyOf(ex)}` },
      h('div', { class: 'card-head' },
        h('span', { class: 'no' }, no),
        h('button', { type: 'button', class: 'collapse-summary', 'aria-expanded': 'false', onclick: toggleCollapse },
          h('strong', null, ex.name || '(이름 없음)'),
          ex.tag ? h('span', { class: 'cond' }, ` (${ex.tag})`) : null),
        h('button', { type: 'button', class: 'sets collapse-btn', 'aria-expanded': 'false', 'aria-label': '운동 펼치기', onclick: toggleCollapse }, `${sets}세트 ▸`)));
  }

  return h('section', { class: 'card', 'data-k': `c${keyOf(ex)}` },
    h('div', { class: 'card-head' },
      h('span', { class: 'no' }, no),
      nameField(ex, touch, learn, rerender, () => focusWeight(false)),
      h('button', { type: 'button', class: 'sets collapse-btn', 'aria-expanded': 'true', 'aria-label': '운동 접기', onclick: toggleCollapse }, `${sets}세트 ▾`)),
    prevHint(past, ex, (p) => fillFromPrev(ex, p, touch, rerender)),
    h('div', { class: 'card-tools' },
      h('input', { class: 'tag', value: ex.tag || '', placeholder: '운동 조건·방식 (예: 원암, 투암, 패드)', oninput: (e) => { ex.tag = cleanTag(e.target); touch(); } }),
      btn('↑', () => move(-1), 'ghost'),
      btn('↓', () => move(1), 'ghost'),
      btn('삭제', async (e) => {
        const cardEl = e.currentTarget.closest('.card');
        // 이름이 비어 있어도 세트·메모를 적어 두었으면 묻는다
        const name = (ex.name || '').trim();
        const msg = name ? `'${name}' 운동을 이 기록에서 뺄까요?` : '이름 없는 운동을 이 기록에서 뺄까요?\n적어 둔 세트와 메모도 함께 지워집니다.';
        if (!isBlankExercise(ex) && !await askConfirm(msg, { title: '운동 빼기', okText: '삭제', danger: true })) return;
        await collapseOut(cardEl);
        s.exercises.splice(i, 1);
        touch();
        rerender();
      }, 'ghost danger-text del')),
    cueField(ex, touch),
    h('details', { open: !!ex.memo },
      h('summary', null, '기타 메모'),
      h('textarea', { rows: 2, value: ex.memo || '', placeholder: '이 운동에 대한 기타 메모', oninput: (e) => { ex.memo = e.target.value; touch(); } })),
    h('div', { class: 'groups' },
      hasSets ? h('div', { class: 'group-head' }, h('span', null, '중량'), h('span', null, ''), h('span', null, '횟수'), h('span', null, '세트')) : null,
      ex.groups.map((g, gi) => (core.isLabel(g) ? labelRow : groupRow)(ex, g, gi, touch, rerender))),
    h('div', { class: 'row' },
      btn('+ 세트 추가', () => {
        const last = [...ex.groups].reverse().find((g) => !core.isLabel(g));
        flip(() => {
          ex.groups.push({ weight: last?.weight || '', reps: last?.reps || '', sets: 1, note: '' });
          touch();
          rerender();
        });
        focusWeight(true);
      }, 'add small add-set'),
      btn('라벨+', () => {
        flip(() => {
          ex.groups.push({ text: '' });
          touch();
          rerender();
        });
        const labels = app.querySelectorAll('.card')[i]?.querySelectorAll('.label-row input') || [];
        labels[labels.length - 1]?.focus();
      }, 'add small add-label')));
}

const isBlankExercise = (ex) => core.isBlankSession({ memo: '', tag: '', exercises: [ex] });

/** 세트 줄·라벨을 지우고 5초간 실행 취소를 띄운다 */
function removeGroup(ex, gi, touch, rerender) {
  let g;
  flip(() => { [g] = ex.groups.splice(gi, 1); touch(); rerender(); });
  toast(core.isLabel(g) ? '라벨을 지웠습니다' : '세트 줄을 지웠습니다', {
    label: '실행 취소',
    run: () => flip(() => { ex.groups.splice(Math.min(gi, ex.groups.length), 0, g); touch(); rerender(); }),
  });
}

/** 지난번 그 운동의 세트 줄로 채운다. 이미 적은 세트가 있으면 바꿀지 묻고, 채운 뒤 실행 취소를 띄운다 */
async function fillFromPrev(ex, p, touch, rerender) {
  const rows = (p.groups || []).filter((g) => !core.isLabel(g))
    .map((g) => ({ weight: g.weight ?? '', reps: g.reps ?? '', sets: Number(g.sets) || 1, note: g.note || '' }));
  if (!rows.length) return;
  const when = shortDate(p.date);
  const filled = ex.groups.some((g) => (core.isLabel(g) ? g.text.trim() : `${g.weight ?? ''}${g.reps ?? ''}${g.note ?? ''}`.trim()));
  if (filled && !await askConfirm(`지금 적은 세트 줄을 지난번(${when}) 세트로 바꿀까요?`, { title: '지난번 값 채우기', okText: '바꾸기' })) return;
  const before = ex.groups;
  flip(() => { ex.groups = rows; touch(); rerender(); });
  if (!reduceMotion()) for (const g of rows) app.querySelector(`[data-k="r${keyOf(g)}"]`)?.classList.add('flash');
  toast(`지난번(${when}) 세트 ${rows.length}줄을 채웠습니다`, { label: '실행 취소', run: () => flip(() => { ex.groups = before; touch(); rerender(); }) });
}

/** 운동 카드 위 한 줄: 지난번 11/26 10 × 30 · 2세트 (보조) · 최고 10. 누르면 그날 세트 줄로 채운다 */
function prevHint(past, ex, fill) {
  const st = stats.previousFrom(past, ex.name, stats.conditionOf(ex.tag));
  if (!st) return null;
  const p = st.latest;
  const sets = p.setsAtTop > 1 ? ` · ${p.setsAtTop}세트` : '';
  const best = st.best && st.best.value !== p.value ? ` · 최고 ${stats.pointText(st.best)}` : '';
  const text = `지난번 ${shortDate(p.date)}${st.condition ? ` (${st.condition})` : ''} ${stats.pointText(p)}${sets}${p.note ? ` (${p.note})` : ''}${best}`;
  if (!fill || !(p.groups || []).some((g) => !core.isLabel(g))) return h('p', { class: 'prev-hint' }, text);
  return h('button', { type: 'button', class: 'prev-hint fill', 'aria-label': `${text}. 누르면 이 세트로 채웁니다`, onclick: () => fill(p) },
    h('span', null, text), h('span', { class: 'fill-tag' }, '채우기'));
}

/**
 * 코칭 포인트 입력칸 (한 줄에 하나). 지금 쓰는 줄을 기준으로 자동완성한다.
 * 후보 = 운동 목록에서 그 운동에 직접 적어 둔 "자주 쓰는 코칭 포인트" (+ 검색어가 있으면 다른 운동의 것).
 * 새로 쓴 코칭 포인트는 이 기록에만 남고 운동 목록에는 저장하지 않는다.
 */
function cueField(ex, touch) {
  const list = h('div', { class: 'ac-list' });
  const grow = () => { ta.rows = Math.max(2, ta.value.split('\n').length + 1); };
  // 빈 줄은 저장하지 않는다 (입력칸의 글은 그대로 두고 데이터만)
  const sync = () => { ex.cues = ta.value.split('\n').map(core.stripCue).filter(Boolean); touch(); };
  const lineAt = () => core.lineRange(ta.value, ta.selectionStart ?? ta.value.length);
  const pick = (c) => {
    const [a, b] = lineAt();
    const rest = ta.value.slice(b);
    ta.value = ta.value.slice(0, a) + c + (rest || '\n');
    const caret = a + c.length + 1;
    ta.setSelectionRange(caret, caret);
    grow();
    sync();
    suggest();
  };
  const suggest = () => {
    const entry = core.findExercise(db.exercises, ex.name);
    const [a, b] = lineAt();
    const current = ta.value.slice(a, b);
    // 다른 운동의 코칭 포인트는 검색어가 있을 때만 쓰므로 그때만 모은다
    const others = core.normName(core.stripCue(current)) ? db.exercises.filter((e) => e !== entry).flatMap((e) => e.cues) : [];
    // 이미 적은 다른 줄은 후보에서 뺀다
    const idx = ta.value.slice(0, a).split('\n').length - 1;
    const written = ta.value.split('\n').filter((_, i) => i !== idx);
    const found = core.searchCues(entry?.cues || [], others, current, written);
    list.replaceChildren(...found.map((c) =>
      h('button', { type: 'button', onpointerdown: (ev) => ev.preventDefault(), onmousedown: (ev) => ev.preventDefault(), onclick: () => pick(c) }, c)));
  };
  const ta = h('textarea', {
    rows: Math.max(2, ex.cues.length + 1),
    placeholder: '코칭 포인트 입력 (한 줄에 하나씩, 앞의 - 기호는 자동 추가)',
    value: ex.cues.join('\n'),
    oninput: () => { grow(); sync(); suggest(); },
    onfocus: suggest,
    onclick: suggest,
    onkeyup: (ev) => { if (ev.key?.startsWith('Arrow')) suggest(); },
    onblur: () => setTimeout(() => list.replaceChildren(), 200),
  });
  // 폰은 화살표 키 대신 커서 핸들·스페이스바로 줄을 옮기므로 선택 위치 변화도 본다. 화면을 떠나면 리스너를 뗀다
  const onSel = () => {
    if (!ta.isConnected) return document.removeEventListener('selectionchange', onSel);
    if (document.activeElement === ta) suggest();
  };
  document.addEventListener('selectionchange', onSel);
  return h('div', { class: 'ac' }, ta, list);
}

function nameField(ex, touch, learn, rerender, afterPick) {
  const list = h('div', { class: 'ac-list' });
  // 다시 그릴 때 포커스된 입력칸이 제거되며 change가 발생하므로 입력칸 값부터 바꾼다. 고른 뒤에는 중량 칸으로 넘어간다
  const pick = (name) => { input.value = name; ex.name = name; touch(); learn(); rerender(); afterPick?.(); };
  const show = () => {
    const found = core.searchExercises(db.exercises, input.value).filter((e) => e.name !== input.value);
    list.replaceChildren(...found.map((e) =>
      h('button', { type: 'button', onpointerdown: (ev) => ev.preventDefault(), onmousedown: (ev) => ev.preventDefault(), onclick: () => pick(e.name) }, e.name)));
  };
  const input = h('input', {
    class: 'name',
    value: ex.name,
    placeholder: '운동 이름 (초성 검색 가능)',
    oninput: () => { ex.name = input.value; touch(); show(); },
    onfocus: show,
    onblur: () => setTimeout(() => list.replaceChildren(), 200),
    onchange: () => { ex.name = input.value.trim(); touch(); learn(); },
  });
  return h('div', { class: 'ac' }, input, list);
}

// 내보낸 뒤 다시 가져와도 같게 읽히도록 입력값을 정리한다
function cleanInput(el, re) {
  const v = el.value.replace(re, '');
  if (v !== el.value) el.value = v;
  return v;
}
const cleanTag = (el) => cleanInput(el, /[()]/g);

/** 횟수: 숫자, 그리고 숫자 사이의 ~ 또는 + 하나만 (core.REPS_RE). 입력 중에는 끝의 ~·+를 남기고, 입력을 마치면 지운다. */
function cleanReps(el, done) {
  let v = el.value.replace(/[^\d~+]/g, '').replace(/^[~+]+/, '');
  v = v.match(/^\d*(?:[~+]\d*)?/)[0];
  if (done) v = v.replace(/[~+]$/, '');
  if (v !== el.value) el.value = v;
  return v;
}

/** 중량: 숫자와 소수점 하나 (core.SET_RE). 쉼표(,)는 소수점으로 보정하고, 입력을 마치면 ".5" → "0.5", 끝의 "." 은 지운다. */
function cleanWeight(el, done) {
  let v = el.value.replace(/,/g, '.').replace(/[^\d.]/g, '');
  const dot = v.indexOf('.');
  if (dot >= 0) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '');
  if (done) v = v.replace(/^\./, '0.').replace(/\.$/, '');
  if (v !== el.value) el.value = v;
  return v;
}

/** 세트 사이 라벨 줄 (예: "(원암)"). 괄호로 감싸 저장해 세트 줄로 오인되지 않게 한다. */
function labelRow(ex, g, gi, touch, rerender) {
  const wrap = (t) => {
    const v = t.replace(/[()]/g, '').trim();
    return v ? `(${v})` : '';
  };
  return h('div', { class: 'label-row', 'data-k': `r${keyOf(g)}` },
    h('input', {
      value: g.text.replace(/^\(|\)$/g, ''),
      placeholder: '구분 라벨 (예: 원암, 투암, 패드 부착)',
      oninput: (e) => { g.text = wrap(e.target.value); touch(); },
    }),
    h('button', { type: 'button', class: 'ghost danger-text', 'aria-label': '라벨 삭제', onclick: () => removeGroup(ex, gi, touch, rerender) }, '✕'));
}

/** 숫자 칸은 누르면 전체 선택한다 (직전 줄에서 복사된 값을 지우지 않고 바로 덮어쓰게). 폰은 탭 직후 선택이 풀려 한 박자 늦춘다 */
function selectAll(e) {
  const t = e.target;
  setTimeout(() => { if (document.activeElement === t) t.select(); }, 0);
}

function groupRow(ex, g, gi, touch, rerender) {
  const setCount = (d) => { g.sets = Math.min(core.MAX_SETS, Math.max(1, (Number(g.sets) || 1) + d)); touch(); rerender(); };
  const noteIn = h('input', { class: 'note', value: g.note, placeholder: '세트 메모 (예: 드롭 25-21, 보조)', oninput: () => { g.note = cleanTag(noteIn); touch(); } });
  const noteWrap = h('div', { class: 'note-wrap', hidden: !g.note },
    noteIn,
    btn('줄 삭제', () => removeGroup(ex, gi, touch, rerender), 'ghost danger-text'));
  return h('div', { class: 'group', 'data-k': `r${keyOf(g)}` },
    h('div', { class: 'group-row' },
      h('input', { class: 'weight', value: g.weight, placeholder: 'No', 'aria-label': '중량', inputmode: 'decimal', onfocus: selectAll, oninput: (e) => { g.weight = cleanWeight(e.target, false); touch(); },
        onchange: (e) => { g.weight = cleanWeight(e.target, true); touch(); } }),
      h('span', { class: 'dash' }, '-'),
      h('input', { class: 'reps', value: g.reps, placeholder: '횟수', 'aria-label': '횟수', inputmode: 'text', autocomplete: 'off', onfocus: selectAll, oninput: (e) => { g.reps = cleanReps(e.target, false); touch(); },
        onchange: (e) => { g.reps = cleanReps(e.target, true); touch(); } }),
      h('div', { class: 'step' },
        h('button', { type: 'button', 'aria-label': '세트 줄이기', onclick: () => setCount(-1) }, '−'),
        // 화면에는 세트 수를 숫자로 보여 준다. 카톡 내보내기만 체크 표기(vv vv)를 쓴다
        h('span', { class: 'marks', title: core.marks(g.sets) || '표기 없음' }, String(Number(g.sets) || 1)),
        h('button', { type: 'button', 'aria-label': '세트 늘리기', onclick: () => setCount(1) }, '+')),
      h('button', { type: 'button', class: 'ghost more', 'aria-label': '세트 메모·삭제', onclick: () => { noteWrap.hidden = !noteWrap.hidden; if (!noteWrap.hidden) noteIn.focus(); } }, '⋯')),
    noteWrap);
}

// ---------- 카톡 기록 가져오기 ----------

function importView(presetMemberId) {
  const NEW = '__new__';
  const sel = h('select', null,
    db.members.map((m) => h('option', { value: m.id, selected: m.id === presetMemberId }, m.name)),
    h('option', { value: NEW, selected: !db.members.length }, '+ 새 회원'));
  const newName = h('input', { placeholder: '새 회원 이름' });
  const syncNew = () => { newName.hidden = sel.value !== NEW; };
  sel.addEventListener('change', syncNew);
  // 기준 날짜: 연도 판단(이 날짜보다 한 달 넘게 미래인 월/일은 작년)과 날짜 줄 없는 기록의 날짜에 쓴다
  const dateIn = h('input', { type: 'date', value: core.isoDate(), max: '9999-12-31', onchange: () => { if (parsed) previewParse(); } });
  const refDate = () => {
    const [y, m, d] = (dateIn.value || core.isoDate()).split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  // 미리보기 뒤에 글을 고치면 미리보기를 지운다 (예전 내용으로 저장되지 않게)
  const text = h('textarea', {
    rows: 12,
    placeholder: '카톡에서 보낸 기록을 그대로 붙여넣으세요.\n여러 날짜를 한 번에 붙여넣어도 됩니다.\n카톡 "대화 내보내기" 파일 내용을 통째로 넣어도 운동 기록만 골라 읽습니다.',
    oninput: () => { if (parsed) { parsed = null; out.replaceChildren(); } },
  });
  const overwrite = h('input', { type: 'checkbox' });
  const out = h('div', { class: 'import-result' });
  let parsed = null;

  // 대화 파일에서 읽은 기록은 보낸 날짜로 연도를 정해 date가 이미 있다
  const dateOf = (ps) => ps.date || core.resolveDate(ps.month, ps.day, refDate());

  let suggestedRoom = '';
  // 대화방 이름과 같은 회원이 있으면 고르고, 없으면 새 회원 이름 칸에 채운다 (회원 화면에서 들어왔으면 그대로 둔다)
  function suggestMember(room) {
    if (!room || presetMemberId) return;
    const same = db.members.find((m) => core.normName(m.name) === core.normName(room));
    if (same) sel.value = same.id;
    else {
      sel.value = NEW;
      if (!newName.value.trim()) newName.value = room;
    }
    syncNew();
  }

  async function openChatFile() {
    const t = await pickText();
    if (t == null) return;
    if (!core.isKakaoChat(t)) return toast('카톡 대화 내보내기 파일이 아닙니다. 기록 메시지는 아래 칸에 붙여넣으세요.');
    text.value = t;
    previewParse();
  }

  function parseChat() {
    const r = core.parseKakaoExport(text.value, refDate());
    // 같은 대화를 다시 미리보기할 때(기준 날짜 변경 등)는 사용자가 고른 회원을 바꾸지 않는다
    if (r.room !== suggestedRoom) { suggestedRoom = r.room; suggestMember(r.room); }
    const head = `카톡 대화${r.room ? ` "${r.room}"` : ''}: 메시지 ${r.messageCount}개 중 운동 기록 ${r.sessions.length}개`
      + (r.senders.length ? ` (보낸 사람: ${r.senders.join(', ')})` : '');
    return { sessions: r.sessions, warnings: r.warnings, head };
  }

  function previewParse() {
    const chat = core.isKakaoChat(text.value);
    let noDate = false;
    if (chat) parsed = parseChat();
    else {
      // 날짜 줄이 없으면(첫 운동 줄이 날짜 줄보다 먼저면) 기준 날짜의 기록 하나로 본다
      const src = core.withDefaultDate(text.value, refDate());
      noDate = src.added;
      parsed = core.parseMessages(src.text);
    }
    // 기준 날짜로 정한 연도에 없는 날짜(2/29 등)는 저장하지 않는다
    const invalid = parsed.sessions.filter((ps) => !core.isValidIso(dateOf(ps)));
    if (invalid.length) {
      parsed.sessions = parsed.sessions.filter((ps) => !invalid.includes(ps));
      parsed.warnings.push(...invalid.map((ps) => `없는 날짜라 건너뜀: ${dateOf(ps)}`));
    }
    out.replaceChildren(h('div', null,
      parsed.head ? h('p', { class: 'hint' }, parsed.head) : null,
      h('p', null, parsed.sessions.length
        ? `${parsed.sessions.length}개 기록을 찾았습니다.${noDate ? ' (날짜가 없어 기준 날짜로 저장합니다)' : ''}`
        : '기록을 찾지 못했습니다.'),
      h('ul', { class: 'list compact' }, parsed.sessions.map((ps) =>
        h('li', null, `${dateLabel(dateOf(ps))} ${ps.title} · 운동 ${ps.exercises.length}개 · ${core.sessionSets(ps)}세트`))),
      parsed.warnings.length
        ? h('details', { class: 'warn', open: !chat || parsed.warnings.length <= 5 }, h('summary', null, `확인 필요 ${parsed.warnings.length}건`),
          h('ul', null, parsed.warnings.map((w) => h('li', null, w))))
        : null,
      parsed.sessions.length ? btn('저장', save, 'primary') : null));
  }

  async function save() {
    let mid = sel.value;
    let isNew = mid === NEW;
    let name = isNew ? newName.value.trim() : db.members.find((m) => m.id === mid)?.name || '';
    if (isNew && !name) return toast('새 회원 이름을 입력하세요');
    // 같은 이름의 회원이 이미 있으면 새로 만들지 않고 그 회원에 저장한다 (같은 이름 회원이 둘 생기지 않게)
    const sameName = isNew ? db.members.find((m) => core.normName(m.name) === core.normName(name)) : null;
    if (sameName) {
      mid = sameName.id;
      name = sameName.name;
      isNew = false;
      sel.value = mid;
      syncNew();
    }
    // 대화 파일은 대화방 이름이 자동으로 채워지므로, 저장할 회원 이름을 한 번 더 확인받는다
    const count = parsed.sessions.length;
    const status = isNew ? ' (새 회원)' : sameName ? '\n(이미 있는 회원이라 새로 만들지 않고 이 회원에 추가합니다)' : '';
    const msg = `회원 이름: ${name}${status}\n\n`
      + `기록 ${count}개를 이 회원으로 저장합니다.${overwrite.checked ? '\n같은 날짜·부위 기록은 덮어씁니다.' : '\n이미 있는 같은 날짜·부위 기록은 건너뜁니다.'}\n회원 이름이 맞습니까?`;
    if (!await askConfirm(msg, { title: '가져오기 확인', okText: '예', cancelText: '아니오' })) return;
    if (isNew) {
      mid = core.uid();
      db.members.push({ id: mid, name, createdAt: Date.now() });
    }
    let added = 0, skipped = 0, replaced = 0;
    const savedExercises = []; // 건너뛴 기록의 원문 운동 이름은 운동 목록에 학습하지 않는다
    for (const ps of parsed.sessions) {
      const date = dateOf(ps);
      const dup = db.sessions.find((x) => x.memberId === mid && x.date === date && core.normName(x.title) === core.normName(ps.title));
      if (dup && !overwrite.checked) { skipped++; continue; }
      savedExercises.push(...ps.exercises);
      const stored = core.toStoredSession(ps, mid, date);
      if (dup) {
        // 덮어쓸 때는 기록 id를 유지한다 (전에 내보낸 회원 파일과 같은 기록으로 이어지게)
        stored.id = dup.id;
        db.sessions[db.sessions.indexOf(dup)] = stored;
        replaced++;
      } else {
        db.sessions.push(stored);
        added++;
      }
    }
    const learned = core.learnExercises(db.exercises, savedExercises);
    if (!commit()) return;
    toast([`${added + replaced}개 저장`, skipped && `중복 ${skipped}개 건너뜀`, learned && `새 운동 ${learned}개`].filter(Boolean).join(' · '));
    location.hash = `#/m/${mid}`;
  }

  show(
    bar('카톡 기록 가져오기', presetMemberId ? `#/m/${presetMemberId}` : '#/'),
    h('label', null, '회원', sel), newName,
    h('label', null, '기준 날짜', dateIn),
    h('p', { class: 'hint' }, '카톡에 연도가 빠진 날짜(예: 12/2)의 연도를 정하는 기준입니다. 기준 날짜보다 한 달(31일) 넘게 뒤의 날짜는 작년으로 계산하며, 날짜가 없는 기록은 이 날짜로 저장됩니다. 대화 파일은 메시지를 보낸 날짜로 연도를 정합니다.'),
    h('div', { class: 'row' }, btn('💬 카톡 대화 파일 열기', openChatFile, 'grow')),
    h('p', { class: 'hint' }, '카톡 채팅방 메뉴(≡) → 설정(⚙) → "대화 내용 내보내기" → "텍스트만 보내기"(PC는 "대화 내용 저장")로 받은 .txt 파일을 열면(아이폰에서 메일로 받은 .zip도 그대로 열 수 있고, 여러 .txt로 나뉜 대화는 한꺼번에 고르면 순서대로 이어집니다), 운동 기록 메시지만 골라 가져옵니다. 이미 있는 기록은 건너뛰므로 같은 대화를 나중에 다시 가져와도 새 기록만 추가됩니다.'),
    text,
    h('label', { class: 'check' }, overwrite, '같은 날짜·부위 기록이 있으면 덮어쓰기'),
    btn('미리보기', previewParse, 'grow'),
    out);
  syncNew();
}

// ---------- 운동 목록 ----------

function libraryView() {
  const listEl = h('ul', { class: 'list' });
  const search = h('input', { type: 'search', placeholder: '검색 (초성 가능)', oninput: fill });
  const nameIn = h('input', { placeholder: '새 운동 이름' });

  const clearBtn = btn('운동 목록 전체 비우기', async () => {
    if (!db.exercises.length) return toast('이미 운동 목록이 비어 있습니다');
    if (!await askConfirm(`운동 목록 ${db.exercises.length}개와 저장된 자주 쓰는 코칭 포인트를 모두 비울까요?\n(지난 회원 기록은 그대로 남습니다)`, { title: '운동 목록 전체 비우기', okText: '전체 비우기', danger: true })) return;
    db.exercises = [];
    if (!commit()) return;
    toast('운동 목록을 모두 비웠습니다');
    fill();
  }, 'danger');

  function fill() {
    const title = app.querySelector('header h1');
    if (title) title.textContent = `운동 목록 (${db.exercises.length})`;
    clearBtn.hidden = !db.exercises.length;
    const items = core.normName(search.value) ? core.searchExercises(db.exercises, search.value, 999) : sortedLibrary();
    listEl.replaceChildren(...items.map(libraryItem));
    if (!items.length) listEl.append(h('li', { class: 'empty' }, '없음'));
  }

  function libraryItem(e) {
    const li = h('li', null);
    const open = () => {
      const name = h('input', { value: e.name });
      const cues = h('textarea', { rows: Math.max(3, e.cues.length + 1), value: e.cues.join('\n'), placeholder: '자주 쓰는 코칭 포인트 (한 줄에 하나씩 입력하면 기록할 때 자동완성으로 뜹니다)' });
      const used = db.sessions.reduce((n, s) => n + s.exercises.filter((x) => core.normName(x.name) === core.normName(e.name)).length, 0);
      const renameAll = h('input', { type: 'checkbox', checked: used > 0 });
      const buttons = h('div', { class: 'row' });
      // 이미 있는 다른 운동 이름으로 바꾸면 그 운동에 합칠지(코칭 포인트 보태기) 대체할지(이쪽 것만 남기기) 고른다
      const askMerge = (other) => {
        const done = (replace) => {
          e.cues = cues.value.split('\n').map(core.stripCue).filter(Boolean);
          if (renameAll.checked) core.renameInSessions(db.sessions, e.name, other.name);
          core.mergeExercise(db.exercises, e, other, { replace });
          if (!commit()) return fill();
          toast(replace ? `'${other.name}'의 코칭 포인트를 바꿨습니다` : `'${other.name}'에 합쳤습니다`);
          fill();
        };
        buttons.replaceChildren(h('div', { class: 'merge-ask' },
          h('p', null, `'${other.name}'이(가) 이미 있습니다. 두 운동을 하나로 정리합니다.`),
          h('p', { class: 'hint' }, `합치기: 두 운동에 저장된 코칭 포인트를 모두 합쳐 남깁니다. / 대체: 기존 '${other.name}'의 코칭 포인트(${other.cues.length}개)를 지우고 지금 내용으로 바꿉니다. `
            + (used ? (renameAll.checked ? `기록 ${used}곳의 이름도 '${other.name}'(으)로 바꿉니다.` : '기록 속 이름은 그대로 둡니다.') : '')),
          h('div', { class: 'row' },
            btn('합치기', () => done(false), 'primary grow'),
            btn('대체', () => done(true), 'grow'),
            btn('취소', () => buttons.replaceChildren(...saveRow())))));
      };
      const saveRow = () => [
        btn('저장', () => {
          const newName = name.value.trim();
          if (!newName) return toast('이름을 입력하세요');
          const other = core.findExercise(db.exercises, newName);
          if (other && other !== e) return askMerge(other);
          if (renameAll.checked && newName !== e.name) core.renameInSessions(db.sessions, e.name, newName);
          e.name = newName;
          e.cues = cues.value.split('\n').map(core.stripCue).filter(Boolean);
          commit();
          fill();
        }, 'primary grow'),
        btn('취소', fill),
        btn('삭제', async () => {
          if (!await askConfirm(`'${e.name}'을(를) 운동 목록에서 지울까요?\n(지난 기록은 그대로 남습니다)`, { title: '운동 삭제', okText: '삭제', danger: true })) return;
          db.exercises = db.exercises.filter((x) => x !== e);
          commit();
          fill();
        }, 'danger')];
      buttons.append(...saveRow());
      li.replaceChildren(h('div', { class: 'edit' },
        name, cues,
        used ? h('label', { class: 'check' }, renameAll, `기록 ${used}곳의 이름도 함께 바꾸기`) : null,
        buttons));
      name.focus();
    };
    li.append(h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); open(); } },
      h('strong', null, e.name),
      h('span', { class: 'sub' }, e.cues.length ? `코칭 포인트 ${e.cues.length}개` : '')));
    return li;
  }

  function add() {
    const name = nameIn.value.trim();
    if (!name) return;
    if (core.findExercise(db.exercises, name)) return toast('이미 있는 운동입니다');
    db.exercises.push({ id: core.uid(), name, cues: [] });
    if (!commit()) return;
    nameIn.value = '';
    fill();
  }

  show(
    bar(`운동 목록 (${db.exercises.length})`, '#/'),
    h('p', { class: 'hint' }, '자주 부르는 운동 이름으로 수정해 쓰세요. 기록할 때 새 운동 이름을 적으면 목록에 자동 추가됩니다. 운동을 눌러 자주 쓰는 코칭 포인트를 미리 등록할 수 있습니다(기록 화면에서 바로 쓴 코칭 포인트는 목록에 자동 저장되지 않습니다).'),
    h('a', { class: 'button', href: '#/parts' }, `운동 타입 편집 (${(db.parts || []).join(' · ') || '없음'})`),
    h('form', { class: 'row', onsubmit: (ev) => { ev.preventDefault(); add(); } }, nameIn, h('button', { class: 'primary' }, '추가')),
    search,
    listEl,
    h('div', { class: 'danger-zone' }, clearBtn));
  fill();
}

// ---------- 운동 타입 (기록의 부위 칩) ----------

function partsView() {
  const listEl = h('ul', { class: 'list' });
  const nameIn = h('input', { placeholder: '새 타입 (예: 등, 전신)' });
  // 기록 화면의 "타입 편집"으로 왔으면 그 기록으로 돌아간다
  const back = /^#\/(s|library)\b/.test(lastHash) ? lastHash : '#/library';
  const exists = (name, except) => db.parts.some((p) => p !== except && core.normName(p) === core.normName(name));
  if (!Array.isArray(db.parts)) db.parts = [...core.DEFAULT_PARTS];
  let used = new Map();
  const usedBy = (name) => used.get(core.normName(name)) || 0;

  function fill() {
    used = new Map();
    for (const s of db.sessions) {
      const k = core.normName(s.title || '');
      used.set(k, (used.get(k) || 0) + 1);
    }
    listEl.replaceChildren(...db.parts.map(item));
    if (!db.parts.length) listEl.append(h('li', { class: 'empty' }, '등록된 타입이 없습니다. 기록 화면의 부위 칸에 직접 입력해도 됩니다.'));
  }

  function move(i, d) {
    const j = i + d;
    if (j < 0 || j >= db.parts.length) return;
    [db.parts[i], db.parts[j]] = [db.parts[j], db.parts[i]];
    commit();
    fill();
  }

  function item(p, i) {
    const li = h('li', null);
    const open = () => {
      const name = h('input', { value: p });
      const used = usedBy(p);
      const renameAll = h('input', { type: 'checkbox', checked: used > 0 });
      li.replaceChildren(h('div', { class: 'edit' },
        name,
        used ? h('label', { class: 'check' }, renameAll, `기록 ${used}곳의 부위도 함께 바꾸기`) : null,
        h('div', { class: 'row' },
          btn('저장', async () => {
            const newName = name.value.trim();
            if (!newName) return toast('이름을 입력하세요');
            const other = db.parts.find((x) => x !== p && core.normName(x) === core.normName(newName));
            if (other) {
              // 이미 있는 타입 이름이면 합친다 (타입은 이름뿐이라 합치기 = 대체)
              const note = renameAll.checked ? `\n기록 ${used}곳의 부위도 '${other}'(으)로 바꿉니다.` : '';
              if (!await askConfirm(`'${other}' 타입이 이미 있습니다.\n'${p}'을(를) '${other}'에 합칠까요?${note}`, { title: '타입 합치기', okText: '합치기' })) return;
              if (renameAll.checked) core.renameTitleInSessions(db.sessions, p, other);
              db.parts.splice(i, 1);
              if (commit()) toast(`'${other}'에 합쳤습니다`);
              return fill();
            }
            if (renameAll.checked && newName !== p) core.renameTitleInSessions(db.sessions, p, newName);
            db.parts[i] = newName;
            commit();
            fill();
          }, 'primary grow'),
          btn('취소', fill),
          btn('삭제', async () => {
            if (!await askConfirm(`'${p}' 타입을 지울까요?\n(지난 기록의 부위는 그대로 남습니다)`, { title: '타입 삭제', okText: '삭제', danger: true })) return;
            db.parts.splice(i, 1);
            commit();
            fill();
          }, 'danger'))));
      name.focus();
    };
    li.append(h('div', { class: 'row part-row' },
      h('a', { href: '#', class: 'grow', onclick: (ev) => { ev.preventDefault(); open(); } },
        h('strong', null, p),
        h('span', { class: 'sub' }, usedBy(p) ? `기록 ${usedBy(p)}개` : '')),
      btn('↑', () => move(i, -1), 'ghost'),
      btn('↓', () => move(i, 1), 'ghost')));
    return li;
  }

  function add() {
    const name = nameIn.value.trim();
    if (!name) return;
    if (exists(name)) return toast('이미 있는 타입입니다');
    db.parts.push(name);
    if (!commit()) return;
    nameIn.value = '';
    fill();
  }

  show(
    bar('운동 타입', back),
    h('p', { class: 'hint' }, '기록 화면에서 부위를 빠르게 고르는 선택 버튼으로 표시됩니다. 순서는 ↑↓ 버튼으로 바꿀 수 있습니다.'),
    h('form', { class: 'row', onsubmit: (ev) => { ev.preventDefault(); add(); } }, nameIn, h('button', { class: 'primary' }, '추가')),
    listEl,
    h('div', { class: 'danger-zone' },
      btn('기본 타입 다시 넣기 (없는 것만)', () => {
        const before = db.parts.length;
        db.parts = core.cleanParts([...db.parts, ...core.DEFAULT_PARTS]);
        if (!commit()) return;
        toast(`${db.parts.length - before}개 추가`);
        fill();
      })));
  fill();
}

// ---------- 화면 색 (테마) ----------
// theme-sky.css 는 style.css 위에 덮어쓰는 색·글꼴 층(연파랑)이다. "기본"은 이 층을 끈다.
// 처음 그릴 때의 적용은 index.html 이 한다 (깜빡임 없게). 여기 목록을 바꾸면 index.html 도 맞춘다.
const THEME_KEY = 'ptlog.theme';
const THEMES = [
  { id: 'sky', name: '연파랑', bar: '#dbebff', swatch: 'linear-gradient(135deg, #dbebff, #226ee0)' },
  { id: 'dark', name: '다크', bar: '#0f1b33', swatch: 'linear-gradient(135deg, #0b1220 40%, #8cbcff)' },
  { id: 'classic', name: '기본', bar: '#1f6feb', swatch: 'linear-gradient(135deg, #ffffff 30%, #6b7280)' },
];
// 실제로 적용된 상태(링크의 media, data-theme)를 기준으로 한다. 저장에 실패해도 표시가 화면과 어긋나지 않게
function currentTheme() {
  if (document.getElementById('theme-sky')?.media === 'not all') return 'classic';
  return document.documentElement.dataset.theme || 'sky';
}
function setTheme(id) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  const link = document.getElementById('theme-sky');
  if (link) link.media = t.id === 'classic' ? 'not all' : 'all';
  if (t.id === 'sky' || t.id === 'classic') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t.id;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = t.bar;
  const scheme = document.querySelector('meta[name=color-scheme]');
  if (scheme) scheme.content = t.id === 'dark' ? 'dark' : 'light';
  try {
    localStorage.setItem(THEME_KEY, t.id);
  } catch {
    toast('화면 테마 설정을 저장하지 못했습니다. 앱을 다시 열면 연파랑으로 돌아갑니다.');
  }
}
/** 홈 상단 바용 테마 전환 아이콘 버튼 (사용법 왼쪽). 누르면 테마 목록 순서대로 즉시 전환 */
function themeToggleBtn() {
  const swatch = h('span', { class: 'swatch', 'aria-hidden': 'true' });
  const sync = () => {
    const idx = Math.max(0, THEMES.findIndex((x) => x.id === currentTheme()));
    const cur = THEMES[idx];
    const next = THEMES[(idx + 1) % THEMES.length];
    swatch.style.background = cur.swatch;
    b.title = `화면 테마 변경 (현재: ${cur.name} → ${next.name})`;
    b.setAttribute('aria-label', `화면 테마 변경 (현재: ${cur.name})`);
  };
  const b = h('button', {
    type: 'button',
    class: 'ghost bar-action theme-toggle',
    onclick: () => {
      const idx = Math.max(0, THEMES.findIndex((x) => x.id === currentTheme()));
      const next = THEMES[(idx + 1) % THEMES.length];
      setTheme(next.id);
      sync();
      const cur = THEMES.find((x) => x.id === currentTheme()) || THEMES[0];
      toast(`화면 테마: ${cur.name}`);
    },
  }, swatch);
  sync();
  return b;
}
/** 테마 고르기 (색 견본 + 이름). 누르면 화면 전체를 다시 그리지 않고 표시만 바꾼다 */
function themePicker() {
  const buttons = THEMES.map((t) => h('button', { type: 'button', class: 'theme-opt', onclick: () => { setTheme(t.id); sync(); } },
    h('span', { class: 'swatch', style: `background: ${t.swatch}` }), t.name));
  const sync = () => {
    const cur = currentTheme();
    THEMES.forEach((t, i) => {
      buttons[i].classList.toggle('on', t.id === cur);
      buttons[i].setAttribute('aria-pressed', String(t.id === cur));
    });
  };
  sync();
  return h('div', { class: 'theme-pick', role: 'group', 'aria-label': '화면 테마' }, buttons);
}

// ---------- 백업 ----------

const BACKUP_KEY = 'ptlog.lastBackup';
const BACKUP_REMIND_DAYS = 14;
function getLastBackup() {
  const r = safeGetItem(BACKUP_KEY);
  return r.ok && /^\d{4}-\d{2}-\d{2}$/.test(r.value || '') ? r.value : null;
}
function markBackedUp() {
  try { localStorage.setItem(BACKUP_KEY, core.isoDate()); } catch { /* 무시 */ }
}

function backupView() {
  const status = h('p', { class: 'hint' });
  navigator.storage?.persisted?.().then((p) => {
    status.textContent = p ? '이 폰에서 기록 자동 삭제 방지(영구 보관)가 켜져 있습니다.' : '폰 저장 공간이 부족하면 브라우저가 기록을 자동으로 지울 수 있습니다. 아래 버튼으로 삭제 방지를 요청하고, 백업 파일도 자주 받아 두세요.';
  });

  async function restore() {
    const d = await pickJson();
    if (!d) return;
    if (d.type === core.MEMBER_FILE_TYPE) return importMemberFile(d); // 회원 파일이면 전체 복원 대신 그 회원만 합치기
    const { db: clean, error } = core.cleanBackup(d);
    if (error) return toast(`백업 파일을 쓸 수 없습니다: ${error}`);
    if (!await askConfirm(`현재 저장된 기록을 모두 지우고, 백업 파일(회원 ${clean.members.length}명 · 기록 ${clean.sessions.length}개)로 덮어쓸까요?`, { title: '백업 복원', okText: '덮어쓰기', danger: true })) return;
    const prev = { db, loadError, rawBackupText };
    migrate(clean); // 예전 백업이면 시작할 때와 같은 정리를 바로 한다
    db = clean;
    loadError = false;
    rawBackupText = null;
    if (!persist({ force: true })) { ({ db, loadError, rawBackupText } = prev); return; }
    markBackedUp();
    toast('복원했습니다');
    location.hash = '#/';
  }

  const lastBk = getLastBackup();
  const bkDays = lastBk ? daysSince(lastBk) : null;
  const hasRealSessions = db.sessions.some((s) => s.memberId !== core.DEMO_MEMBER_ID);
  const bkLine = lastBk
    ? `마지막 백업: ${agoText(bkDays)} (${lastBk})${bkDays >= BACKUP_REMIND_DAYS ? ' · 백업을 권장합니다' : ''}`
    : (hasRealSessions ? '아직 백업하지 않았습니다. 기록 보호를 위해 한 번 백업해 두세요.' : '');

  const backupBtn = loadError
    ? (rawBackupText != null
      ? btn('손상된 원본 파일 추출 (.txt)', () => download(`pt-log-raw-${core.isoDate()}.txt`, rawBackupText, { rawText: true }))
      : h('p', { class: 'hint' }, '저장소에 접근할 수 없어 원본을 추출할 수 없습니다.'))
    : btn('백업 파일 받기', async () => {
      if (await download(`pt-log-${core.isoDate()}.json`, db)) {
        markBackedUp();
        render();
      }
    }, 'primary');

  show(
    bar('백업', '#/'),
    h('p', null, `회원 ${db.members.length}명 · 기록 ${db.sessions.length}개 · 운동 ${db.exercises.length}개`),
    bkLine ? h('p', { class: bkDays == null || bkDays >= BACKUP_REMIND_DAYS ? 'warn' : 'hint' }, bkLine) : null,
    h('p', { class: 'hint' }, '모든 기록은 서버가 아니라 지금 쓰는 폰 안에만 저장됩니다. 폰을 바꾸거나 인터넷 사용 기록(캐시·사이트 데이터)을 지우면 기록이 사라지므로, 백업 파일을 받아 카톡 "나와의 채팅"이나 구글 드라이브에 자주 보관해 두세요. 아이폰은 Safari 브라우저와 "홈 화면에 추가"한 앱의 저장 공간이 따로 나뉘므로, 옮길 때는 백업 파일로 내보낸 뒤 복원하세요. 다른 선생님이 각자 폰으로 열면 기록은 서로 섞이지 않고 따로 저장됩니다.'),
    backupBtn,
    btn('백업 파일로 복원', restore),
    status,
    btn('기록 자동 삭제 방지 요청', async () => {
      const ok = await navigator.storage?.persist?.();
      toast(ok ? '자동 삭제 방지가 허용되었습니다.' : '지금은 허용되지 않았습니다. 브라우저 메뉴에서 "홈 화면에 추가"로 설치한 뒤 다시 눌러 주세요.');
    }, 'ghost'),
    h('h2', null, '화면 테마'),
    themePicker(),
    h('p', { class: 'hint' }, '지금 쓰는 폰의 화면 디자인만 바뀝니다. 저장된 회원·운동 기록은 그대로 유지됩니다.'));
}

// ---------- 비전문가용 사용법 (iOS / 안드로이드 구분) ----------

const isIOSDevice = () =>
  /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function helpView() {
  let os = isIOSDevice() ? 'ios' : 'android';
  const osBtns = [
    ['ios', '아이폰 (iOS)'],
    ['android', '안드로이드'],
  ].map(([k, label]) => h('button', { type: 'button', onclick: () => { os = k; draw(); } }, label));

  const installBox = h('section', { class: 'card help-card' });
  const backupBox = h('section', { class: 'card help-card' });

  const stepList = (...items) => h('ol', { class: 'help-steps' }, items.map((x) => h('li', null, x)));
  const bulletList = (...items) => h('ul', { class: 'help-bullets' }, items.map((x) => h('li', null, x)));

  function draw() {
    osBtns.forEach((b, i) => {
      const active = ['ios', 'android'][i] === os;
      b.classList.toggle('on', active);
      b.setAttribute('aria-pressed', String(active));
    });

    if (os === 'ios') {
      installBox.replaceChildren(
        h('h2', null, '1. 아이폰 홈 화면에 앱처럼 설치하기'),
        stepList(
          [h('strong', null, 'Safari(사파리)'), ' 앱으로 이 주소를 여세요. 카톡 안에서 열렸다면 오른쪽 아래 Safari 아이콘을 눌러 사파리로 이동하세요.'],
          ['화면 아래쪽 가운데의 ', h('strong', null, '공유 버튼'), '(네모 위 화살표)을 누르세요.'],
          ['아래로 내려 ', h('strong', null, '"홈 화면에 추가"'), '를 누른 뒤 오른쪽 위 ', h('strong', null, '"추가"'), '를 누르세요.'],
          ['바탕화면에 생긴 ', h('strong', null, 'PT 기록'), ' 아이콘을 눌러 앱처럼 사용하세요.'],
        ),
        h('p', { class: 'warn help-warn' },
          h('strong', null, '아이폰 주의사항: '),
          'Safari에서 그냥 쓰다가 나중에 홈 화면에 추가하면 저장 공간이 따로 나뉘어 기존 기록이 안 보일 수 있습니다. 먼저 홈 화면에 추가한 뒤 사용하시고, 이미 Safari에 기록이 있다면 백업 파일로 내보낸 뒤 홈 화면 앱에서 복원해 옮기세요.'));

      backupBox.replaceChildren(
        h('h2', null, '5. 백업 · 폰 교체 · 다른 선생님과 공유 (아이폰)'),
        bulletList(
          [h('strong', null, '기록 저장 위치: '), '모든 기록은 서버가 아니라 지금 쓰는 아이폰 안에만 저장됩니다. 폰을 바꾸거나 Safari 웹사이트 데이터를 지우면 사라지므로 주기적으로 백업하세요.'],
          [h('strong', null, '전체 백업하기: '), '홈 → ', h('strong', null, '백업 → 백업 파일 받기'), '를 누르면 공유 창이 뜹니다. ', h('strong', null, '카카오톡 "나와의 채팅"'), '이나 아이폰 ', h('strong', null, '"파일에 저장"'), '으로 보관하세요.'],
          [h('strong', null, '회원 1명만 보내기: '), '회원 화면 → ', h('strong', null, '기록 탭 → 회원 파일 내보내기'), '로 파일을 보내면, 받는 선생님 폰의 ', h('strong', null, '회원 파일 가져오기'), '로 그 회원 기록만 합칠 수 있습니다.'],
          [h('strong', null, '삭제 방지 설정: '), '홈 화면에 설치한 뒤 ', h('strong', null, '백업 → 기록 자동 삭제 방지 요청'), '을 한 번 눌러 두면 더 안전합니다.'],
        ));
    } else {
      installBox.replaceChildren(
        h('h2', null, '1. 안드로이드 홈 화면에 앱처럼 설치하기'),
        stepList(
          [h('strong', null, 'Chrome(크롬)'), ' 앱으로 이 주소를 여세요. 카톡 안에서 열렸다면 오른쪽 위 점 세 개 메뉴 → ', h('strong', null, '"다른 브라우저로 열기"'), '로 크롬에서 여세요.'],
          ['크롬 오른쪽 위 ', h('strong', null, '메뉴(점 세 개)'), '를 누르세요.'],
          [h('strong', null, '"홈 화면에 추가"'), ' 또는 ', h('strong', null, '"앱 설치"'), '를 누르고 확인을 누르세요.'],
          ['바탕화면에 생긴 ', h('strong', null, 'PT 기록'), ' 아이콘을 눌러 앱처럼 사용하세요. 지하 헬스장처럼 인터넷이 약한 곳에서도 열립니다.'],
        ),
        h('p', { class: 'hint' }, '안드로이드 크롬은 홈 화면에 설치해도 기존 크롬 기록과 그대로 이어집니다.'));

      backupBox.replaceChildren(
        h('h2', null, '5. 백업 · 폰 교체 · 다른 선생님과 공유 (안드로이드)'),
        bulletList(
          [h('strong', null, '기록 저장 위치: '), '모든 기록은 서버가 아니라 지금 쓰는 폰 안에만 저장됩니다. 폰을 바꾸거나 크롬 인터넷 사용 기록(사이트 데이터)을 지우면 사라지므로 주기적으로 백업하세요.'],
          [h('strong', null, '전체 백업하기: '), '홈 → ', h('strong', null, '백업 → 백업 파일 받기'), '를 누르세요. 공유 창이 뜨면 ', h('strong', null, '카카오톡 "나와의 채팅"'), '이나 구글 드라이브로 바로 보낼 수 있습니다. 파일로 바로 저장된 경우 ', h('strong', null, '내 파일 → 다운로드(Download)'), ' 폴더에서 ', h('code', null, 'pt-log-...'), ' 파일을 찾아 보관하세요.'],
          [h('strong', null, '회원 1명만 보내기: '), '회원 화면 → ', h('strong', null, '기록 탭 → 회원 파일 내보내기'), '로 파일을 보내면, 받는 선생님 폰의 ', h('strong', null, '회원 파일 가져오기'), '로 그 회원 기록만 합칠 수 있습니다.'],
          [h('strong', null, '삭제 방지 설정: '), '홈 화면에 설치한 뒤 ', h('strong', null, '백업 → 기록 자동 삭제 방지 요청'), '을 한 번 눌러 두면 더 안전합니다.'],
        ));
    }
  }

  show(
    bar('사용법', '#/'),
    h('p', { class: 'hint' }, '사용 중인 폰 종류를 고르면 설치와 백업 방법을 맞춰서 보여줍니다.'),
    h('div', { class: 'tabs help-tabs', role: 'group', 'aria-label': '기기 선택' }, osBtns),
    installBox,
    h('section', { class: 'card help-card' },
      h('h2', null, '2. 처음 시작하기'),
      stepList(
        [h('strong', null, '회원 추가: '), '홈 화면에서 회원 이름을 입력하고 ', h('strong', null, '추가'), '를 누르세요.'],
        [h('strong', null, '예전 카톡 기록 불러오기 (선택): '), '기존에 카톡으로 보내둔 운동 기록이 있다면 ', h('strong', null, '카톡 기록 가져오기'), '에 여러 날짜를 한 번에 붙여넣고 ', h('strong', null, '미리보기 → 저장'), '을 누르세요. 카톡 채팅방의 ', h('strong', null, '대화 내용 내보내기'), '로 받은 .txt 파일(아이폰은 메일로 온 .zip 그대로)을 ', h('strong', null, '카톡 대화 파일 열기'), '로 열면 운동 기록만 골라 한 번에 가져옵니다.'],
        [h('strong', null, '오늘 운동 기록: '), '회원 화면에서 ', h('strong', null, '+ 오늘 운동 기록'), '을 누르면 바로 입력할 수 있습니다.'],
      )),
    h('section', { class: 'card help-card' },
      h('h2', null, '3. 운동 기록 입력하고 카톡으로 보내기'),
      bulletList(
        [h('strong', null, '부위 고르기: '), '상단의 ', h('strong', null, '하체 · 상체'), ' 버튼을 누르거나 직접 적으세요. 자주 쓰는 부위는 ', h('strong', null, '타입 편집'), '에서 추가하고 순서를 바꿀 수 있습니다.'],
        [h('strong', null, '운동 이름 검색: '), '이름 일부나 초성(', h('code', null, 'ㄹㄱㅍ'), ' → 레그 프레스)만 쳐도 바로 찾습니다.'],
        [h('strong', null, '자주 쓰는 코칭 포인트: '), '홈의 ', h('strong', null, '운동 목록'), '에서 운동을 눌러 미리 적어 두면, 기록할 때 자동완성으로 뜹니다.'],
        [h('strong', null, '중량 · 횟수 · 세트: '), '무게를 안 다는 운동(맨몸·머신 무중량·밴드 등)은 중량 칸을 비워 두세요(카톡에 ', h('code', null, 'No'), '로 나갑니다). 횟수는 ', h('code', null, '12'), ', ', h('code', null, '12~15'), ', ', h('code', null, '10+5'), '처럼 적고, 세트 수는 ', h('strong', null, '− / +'), '로 조절합니다.'],
        [h('strong', null, '메모 · 줄 삭제 · 라벨: '), '세트 메모와 줄 삭제는 오른쪽 ', h('strong', null, '⋯'), ' 버튼에 있습니다. 원암·투암처럼 중간에 조건이 바뀌면 ', h('strong', null, '라벨+'), '를 눌러 구분하세요.'],
        [h('strong', null, '카톡 전송: '), '맨 아래 ', h('strong', null, '카톡용 복사'), '를 눌러 카톡에 붙여넣거나 ', h('strong', null, '공유'), ' 버튼으로 바로 보내세요. 체크 표기(', h('code', null, 'vv v'), ')와 총 세트 수는 자동 계산됩니다.'],
        [h('strong', null, '지난 루틴 재사용: '), '예전 기록 아래의 ', h('strong', null, '이 루틴으로 새 기록'), '을 누르면 운동 구성을 그대로 복사해 오늘 날짜로 새로 시작합니다.'],
      )),
    h('section', { class: 'card help-card' },
      h('h2', null, '4. 회원 변화 한눈에 보기'),
      bulletList(
        [h('strong', null, '요약 탭: '), '회원을 누르면 총 운동 횟수, 최근 기록, 운동별 중량·횟수 흐름과 ', h('strong', null, '최고 갱신 · 횟수 ↑ · 같은 중량 3회째'), ' 표시가 한눈에 보입니다.'],
        [h('strong', null, '운동 상세: '), '운동을 누르면 첫·최근·최고 기록과 변화 그래프, 날짜별 전체 세트를 확인할 수 있습니다.'],
        [h('strong', null, '자동 구분: '), '원암·투암처럼 조건이 다르면 따로 집계하고, 어시스티드 운동은 숫자가 낮을수록 강한 기록으로 계산합니다.'],
      )),
    backupBox,
    h('div', { class: 'row' },
      h('a', { class: 'button primary grow', href: '#/' }, '홈으로 돌아가기')));
  draw();
}

// ---------- 시작 ----------

render();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(console.error);
}
