// 2026-11-04 - SmartVoca - 홈 화면: 오늘 할 일, 전체 진도, 연속 학습일, 최근 정답률 (FR-03, FR-17). 2026-12-02 대시보드형(디자인 B)으로 개편
// 파일 위치: src/web/static/js/home.js

window.Views.home = async function renderHome(root) {
  const data = await api("api/home");

  let plan;
  if (data.total === 0) {
    plan = "단어가 없습니다. '단어 목록'에서 CSV를 불러오세요.";
  } else if (data.allDone) {
    plan = "모든 단어를 외웠습니다!";
  } else {
    const state = data.inProgress ? " (진행 중)" : "";
    plan = `${data.dayNo}일차${state} · 신규 최대 ${data.dailyNewCount}개 · 복습 최대 ${data.dailyReviewCount}개`;
  }
  const percent = data.total ? Math.round((data.studied / data.total) * 100) : 0;
  const accuracy = data.recentAnswers ? Math.round((data.recentCorrect / data.recentAnswers) * 100) : null;

  root.replaceChildren(
    el("div", { class: "dashboard" }, [
      el("section", { class: "card hero" }, [
        el("div", { class: "ring", style: `--percent: ${percent}` }, el("span", { text: `${percent}%` })),
        el("div", { class: "hero-text" }, [
          el("p", { class: "eyebrow", text: "오늘의 학습" }),
          el("h2", { text: plan }),
          el("p", { class: "hint", text: `암기한 단어 ${data.studied} / ${data.total}개` }),
          el("div", { class: "button-row" }, [
            navButton("오늘 암기하기", "study"),
            navButton("시험 보기", "quiz"),
          ]),
        ]),
      ]),
      el("div", { class: "stat-row" }, [
        statCard("연속 학습", `${data.streak || 0}일`, data.streak ? "꾸준히 이어가고 있어요" : "오늘 학습을 시작해 보세요"),
        statCard(
          "최근 정답률",
          accuracy === null ? "-" : `${accuracy}%`,
          accuracy === null ? "아직 시험 기록이 없습니다" : `최근 ${data.recentQuizCount}회 · ${data.recentAnswers}문항`
        ),
        statCard("전체 진도", `${data.studied} / ${data.total}`, `${percent}% 암기 완료`),
      ]),
      el("section", { class: "card" }, [
        el("h3", { text: "바로가기" }),
        el("div", { class: "shortcut-grid" }, [
          shortcutButton("이력 보기", "history"),
          shortcutButton("통계", "stats"),
          shortcutButton("단어 목록", "words"),
          shortcutButton("설정", "settings"),
        ]),
      ]),
    ])
  );
};

// 홈의 주요 버튼. 누르면 해당 탭으로 이동한다 (app.js의 navigate)
function navButton(text, tabName) {
  return el("button", { class: "primary", text, onclick: () => window.navigate(tabName) });
}

function shortcutButton(text, tabName) {
  return el("button", { class: "shortcut", text, onclick: () => window.navigate(tabName) });
}

function statCard(label, value, note) {
  return el("section", { class: "card stat" }, [
    el("p", { class: "eyebrow", text: label }),
    el("p", { class: "stat-number", text: value }),
    el("p", { class: "hint", text: note }),
  ]);
}
