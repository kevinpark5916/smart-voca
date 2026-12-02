// 2026-11-04 - SmartVoca - 암기 화면: 플래시카드 뒤집기, 알았음/다시 기록, 되돌리기 (FR-03, FR-04). 2026-12-02 방향 선택·힌트·목록 보기 추가
// 파일 위치: src/web/static/js/study.js

const STUDY_DIRECTIONS = [["en_ko", "영→한"], ["ko_en", "한→영"], ["mixed", "혼합"]];
const DIRECTION_NAMES = { en_ko: "영→한", ko_en: "한→영" };
const RESULT_NAMES = { know: "알았음", again: "내일 복습", repeat: "오늘 한 번 더", left: "남음" };
const DIRECTION_STORAGE_KEY = "smartvoca.studyDirection";

// 방향은 화면 취향이라 브라우저에만 저장한다 (서버 설정·DB와 무관)
function loadStudyDirection() {
  const saved = localStorage.getItem(DIRECTION_STORAGE_KEY);
  return STUDY_DIRECTIONS.some(([value]) => value === saved) ? saved : "en_ko";
}

// 화면 상태. session은 서버가 준 세션 요약을 그대로 쓴다
const studyState = {
  root: null,
  session: null,
  status: "",
  revealed: false,
  showExample: false,
  hintShown: false,
  busy: false,
  mode: "card",            // "card" | "list"
  direction: loadStudyDirection(),
  listMeaningHidden: false,
  listOpened: new Set(),   // 뜻을 가린 목록에서 한 줄씩 연 카드 id
};

window.Views.study = async function renderStudy(root) {
  studyState.root = root;
  root.replaceChildren(el("p", { text: "불러오는 중..." }));
  const data = await api("api/study/session");
  setStudyData(data);
};

function setStudyData(data) {
  studyState.session = data.session;
  studyState.status = data.state;
  studyState.revealed = false;
  studyState.showExample = false;
  studyState.hintShown = false;
  drawStudy();
}

// 서버 응답으로 세션을 갱신한다 (답하기·되돌리기 후 공통)
async function studyRequest(path, body) {
  if (studyState.busy || !studyState.session) return;
  studyState.busy = true;
  try {
    const data = await api(path, { method: "POST", body: { sessionId: studyState.session.sessionId, dayNo: studyState.session.dayNo, ...body } });
    studyState.session = data.session;
    studyState.revealed = false;
    studyState.showExample = false;
    studyState.hintShown = false;
    drawStudy();
  } catch (error) {
    showError(error);
  } finally {
    studyState.busy = false;
  }
}

async function startNextDay() {
  try {
    setStudyData(await api("api/study/start", { method: "POST" }));
  } catch (error) {
    showError(error);
  }
}

function drawStudy() {
  const root = studyState.root;
  if (!root || window.currentView !== "study") return;
  const body = studyState.mode === "list" ? listBody() : cardBody();
  root.replaceChildren(modeBar(), body);
}

function setStudyMode(mode) {
  studyState.mode = mode;
  drawStudy();
}

function modeBar() {
  const modes = [["card", "카드 학습"], ["list", "목록 보기"]];
  return el("div", { class: "segmented" }, modes.map(([mode, label]) =>
    el("button", { class: studyState.mode === mode ? "active" : "", text: label, onclick: () => setStudyMode(mode) })
  ));
}

// 방향에 따라 카드에 보여 줄 쪽(prompt)과 맞출 쪽(answer)을 고른다.
// 혼합은 카드 번호로 정해서 다시 그려도 같은 방향이 나온다
function sidesFor(card) {
  const direction = studyState.direction === "mixed" ? (card.recordId % 2 === 0 ? "en_ko" : "ko_en") : studyState.direction;
  if (direction === "ko_en") return { direction, prompt: card.word.meaning, answer: card.word.word };
  return { direction, prompt: card.word.word, answer: card.word.meaning };
}

// 힌트: 첫 글자만 보여 주고 나머지는 칸으로 가린다. 띄어쓰기와 문장부호는 그대로 둔다
function hintMask(answer) {
  return Array.from(answer).map((ch, i) => (i === 0 || /[\s,.()·/-]/.test(ch) ? ch : "_")).join(" ");
}

function directionBar() {
  return el("div", { class: "segmented" }, STUDY_DIRECTIONS.map(([value, label]) =>
    el("button", { class: studyState.direction === value ? "active" : "", text: label, onclick: () => setStudyDirection(value) })
  ));
}

function setStudyDirection(value) {
  studyState.direction = value;
  localStorage.setItem(DIRECTION_STORAGE_KEY, value);
  drawStudy();
}

function cardBody() {
  const session = studyState.session;
  if (!session) return noSessionCard();
  if (session.isFinished) return finishedCard(session);

  const index = session.cards.findIndex((card) => card.result === null);
  const card = session.cards[index];
  const word = card.word;
  const sides = sidesFor(card);
  const kindLabel = card.kind === "review" ? "복습" : "신규";
  const counts = countResults(session);

  // 디자인 B: 진행률 막대, 가운데 단어, 뒤집은 뒤에만 나오는 뜻 패널
  const answered = session.total - counts.left;
  const percent = session.total ? Math.round((answered / session.total) * 100) : 0;
  const revealLead = sides.direction === "ko_en" ? `${word.word}  ${word.pos}` : `${word.pos}  ${word.meaning}`;
  const reveal = studyState.revealed
    ? el("div", { class: "reveal" }, [
        el("p", { class: "lead", text: revealLead }),
        studyState.showExample ? el("p", { class: "example", text: word.example }) : null,
      ])
    : null;
  const hint = !studyState.revealed && studyState.hintShown
    ? el("p", { class: "hint-text", text: `힌트: ${hintMask(sides.answer)}` })
    : null;

  return el("div", { class: "study-body" }, [
    directionBar(),
    el("section", { class: "card study-card" }, [
      el("p", { class: "eyebrow", text: `${session.dayNo}일차 · ${kindLabel} · ${DIRECTION_NAMES[sides.direction]}` }),
      el("div", { class: "progress" }, el("div", { class: "bar", style: `width: ${percent}%` })),
      el("p", { class: "hint", text: `${index + 1} / ${session.total}` }),
      el("h2", { class: "word", text: sides.prompt }),
      hint,
      reveal,
      el("div", { class: "button-row", style: "justify-content: center" }, studyButtons(card)),
      el("p", { class: "hint shortcut-hint", text: `알았음 ${counts.know} · 내일 복습 ${counts.again} · 오늘 한 번 더 ${counts.repeat} · 남은 카드 ${counts.left}` }),
      el("p", { class: "hint shortcut-hint", text: "단축키: Space 뒤집기 · H 힌트 · E 예문 · Enter 알았음 · Backspace 다시(내일 복습) · R 다시(오늘 한 번 더) · Ctrl+Z 되돌리기" }),
      el("div", { class: "button-row", style: "justify-content: center" }, [
        el("button", { text: "오늘 세션 초기화", onclick: resetSession }),
      ]),
    ]),
  ]);
}

function noSessionCard() {
  const messages = {
    no_words: "단어가 없습니다. '단어 목록' 탭에서 CSV를 불러오세요.",
    all_done: "모든 단어를 외웠습니다!",
    ready: "오늘 암기를 시작할 준비가 되었습니다.",
  };
  const action = studyState.status === "ready" ? el("button", { class: "primary", text: "다음 일차 시작", onclick: startNextDay }) : null;
  return el("section", { class: "card center" }, [el("p", { class: "lead", text: messages[studyState.status] || "" }), action]);
}

function finishedCard(session) {
  return el("section", { class: "card center" }, [
    el("h2", { text: `${session.dayNo}일차 암기 완료` }),
    el("p", { text: "수고하셨습니다!" }),
    el("p", { class: "hint", text: "마지막 답을 되돌리려면 Ctrl+Z를 누르세요." }),
    el("div", { class: "button-row" }, [
      el("button", { class: "primary", text: "다음 일차 시작", onclick: startNextDay }),
      el("button", { text: "마지막 답 되돌리기 (Ctrl+Z)", onclick: undoStudy }),
    ]),
  ]);
}

// 목록 보기: 오늘 세션 단어를 표로 본다. 기록은 남기지 않는다 (답은 카드 학습에서 누른다)
function listBody() {
  const session = studyState.session;
  if (!session) {
    return el("section", { class: "card center" }, [el("p", { class: "lead", text: "진행 중인 암기 세션이 없습니다. '카드 학습'에서 시작하세요." })]);
  }
  const hidden = studyState.listMeaningHidden;
  const rows = session.cards.map((card, index) => {
    const shown = !hidden || studyState.listOpened.has(card.recordId);
    const meaningCell = shown
      ? el("td", { text: card.word.meaning })
      : el("td", {
          class: "masked",
          text: "눌러서 보기",
          onclick: () => {
            studyState.listOpened.add(card.recordId);
            drawStudy();
          },
        });
    return el("tr", {}, [
      el("td", { text: String(index + 1) }),
      el("td", { class: "list-word", text: card.word.word }),
      meaningCell,
      el("td", { text: card.kind === "review" ? "복습" : "신규" }),
      el("td", { text: RESULT_NAMES[card.result ?? "left"] }),
    ]);
  });
  const toggle = el("button", {
    text: hidden ? "뜻 보이기" : "뜻 가리기",
    onclick: () => {
      studyState.listMeaningHidden = !hidden;
      studyState.listOpened = new Set();
      drawStudy();
    },
  });
  return el("section", { class: "card" }, [
    el("div", { class: "list-head" }, [el("h2", { text: `${session.dayNo}일차 단어 목록` }), toggle]),
    el("p", { class: "hint", text: "목록 보기에서는 기록을 남기지 않습니다. 답은 카드 학습에서 누르세요." }),
    el("table", {}, [
      el("thead", {}, el("tr", {}, ["#", "영단어", "뜻", "구분", "상태"].map((text) => el("th", { text })))),
      el("tbody", {}, rows),
    ]),
  ]);
}

// 뜻을 보기 전에는 '힌트'와 '뒤집기'만 보인다. 뒤집은 뒤에야 알았음/다시를 누를 수 있다.
// '오늘 한 번 더'는 서버가 허용한 카드(canRepeat)에서만 보인다
function studyButtons(card) {
  if (!studyState.revealed) {
    const buttons = [];
    if (!studyState.hintShown) buttons.push(el("button", { text: "힌트 (H)", onclick: showHint }));
    buttons.push(el("button", { class: "primary", text: "뒤집기 (Space)", onclick: revealCard }));
    return buttons;
  }
  const buttons = [
    el("button", { text: studyState.showExample ? "예문 숨기기 (E)" : "예문 보기 (E)", onclick: toggleExample }),
    el("button", { class: "again", text: "다시 · 내일 복습 (Backspace)", onclick: () => answerCard("again") }),
  ];
  if (card.canRepeat) {
    buttons.push(el("button", { class: "again", text: "다시 · 오늘 한 번 더 (R)", onclick: () => answerCard("repeat") }));
  }
  buttons.push(el("button", { class: "know primary", text: "알았음 (Enter)", onclick: () => answerCard("know") }));
  return buttons;
}

function answerCard(result) {
  studyRequest("api/study/answer", { result });
}

function countResults(session) {
  const counts = { know: 0, again: 0, repeat: 0, left: 0 };
  for (const card of session.cards) {
    if (card.result === null) counts.left += 1;
    else counts[card.result] += 1;
  }
  return counts;
}

function showHint() {
  studyState.hintShown = true;
  drawStudy();
}

function revealCard() {
  studyState.revealed = true;
  drawStudy();
}

function toggleExample() {
  studyState.showExample = !studyState.showExample;
  drawStudy();
}

// 진행 중인 오늘 세션의 기록을 모두 지우고 같은 일차를 처음부터 다시 시작한다
async function resetSession() {
  const session = studyState.session;
  if (studyState.busy || !session) return;
  if (!window.confirm(`${session.dayNo}일차 진행 기록을 모두 지우고 처음부터 다시 시작합니다. 계속할까요?`)) return;
  studyState.busy = true;
  try {
    await api("api/study/reset", { method: "POST", body: { sessionId: session.sessionId, dayNo: session.dayNo } });
    setStudyData(await api("api/study/start", { method: "POST" }));
  } catch (error) {
    showError(error);
  } finally {
    studyState.busy = false;
  }
}

function undoStudy() {
  studyRequest("api/study/undo", {});
}

// 암기 화면 단축키. 다른 화면, 목록 보기, 입력 중이면 무시한다
document.addEventListener("keydown", (event) => {
  if (window.currentView !== "study" || !studyState.session || studyState.busy || studyState.mode !== "card") return;
  if (event.target.matches("input, textarea, select")) return;
  const session = studyState.session;
  const finished = session.isFinished;

  if (event.ctrlKey && event.key.toLowerCase() === "z") {
    event.preventDefault();
    if (session.answeredCount > 0) undoStudy();
    return;
  }
  if (finished) return;
  if (event.key === " " && !studyState.revealed) {
    event.preventDefault();
    revealCard();
  } else if (!studyState.revealed && (event.key === "h" || event.key === "H")) {
    showHint();
  } else if (studyState.revealed && (event.key === "e" || event.key === "E")) {
    toggleExample();
  } else if (studyState.revealed && event.key === "Enter") {
    answerCard("know");
  } else if (studyState.revealed && event.key === "Backspace") {
    event.preventDefault();
    answerCard("again");
  } else if (studyState.revealed && (event.key === "r" || event.key === "R")) {
    const card = session.cards.find((item) => item.result === null);
    if (card && card.canRepeat) answerCard("repeat");
  }
});
