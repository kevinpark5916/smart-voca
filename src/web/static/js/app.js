// 2026-11-04 - SmartVoca - 웹 앱 진입 스크립트: 상단 탭 구성, 화면 전환, 테마·글자 크기 적용
// 파일 위치: src/web/static/js/app.js

// 탭 이름, 표시 글자, 아이콘(고정된 SVG 문자열. 사용자 입력이 들어가지 않는다)
const TAB_LIST = [
  ["home", "홈", '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'],
  ["study", "암기", '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v15H6.5A2.5 2.5 0 0 0 4 19.5z"/><path d="M4 19.5V22h16"/>'],
  ["quiz", "시험", '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h9"/>'],
  ["history", "이력", '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'],
  ["stats", "통계", '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'],
  ["words", "단어", '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'],
  ["settings", "설정", '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'],
];

window.currentView = null;

// 화면 전환. 각 화면 함수는 자기 root에 내용을 그린다
window.navigate = async function navigate(name) {
  window.currentView = name;
  for (const button of document.querySelectorAll("#tabs button")) {
    button.classList.toggle("active", button.dataset.tab === name);
  }
  const root = document.getElementById("view");
  try {
    await window.Views[name](root);
  } catch (error) {
    showError(error);
  }
};

// 설정 저장 후(또는 처음 불러올 때) 테마와 글자 크기를 화면 전체에 적용한다
window.applySettings = function applySettings(settings) {
  document.body.dataset.theme = settings.theme;
  document.documentElement.dataset.font = settings.font_scale;
  updateThemeButton(settings.theme);
};

// 상단 테마 버튼 아이콘 (고정 SVG)
const MOON_ICON = '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>';
const SUN_ICON = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';

// 버튼은 '지금 테마를 바꾼 결과'를 보여 준다: 밝은 테마면 달, 어두운 테마면 해
function updateThemeButton(theme) {
  const button = document.getElementById("theme-toggle");
  const goingDark = theme !== "dark";
  button.title = goingDark ? "어두운 테마로 바꾸기" : "밝은 테마로 바꾸기";
  button.setAttribute("aria-label", button.title);
  button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${goingDark ? MOON_ICON : SUN_ICON}</svg>`;
}

// 테마만 바꿔서 설정에 저장한다. 설정 화면의 테마 값과 같은 값이다
async function toggleTheme() {
  const nextTheme = document.body.dataset.theme === "dark" ? "light" : "dark";
  try {
    window.applySettings(await api("api/settings", { method: "PUT", body: { theme: nextTheme } }));
  } catch (error) {
    showError(error);
  }
}

function buildTabs() {
  const nav = document.getElementById("tabs");
  for (const [name, label, iconBody] of TAB_LIST) {
    const icon = el("span", { class: "tab-icon", "aria-hidden": "true" });
    icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${iconBody}</svg>`;
    nav.append(el("button", { "data-tab": name, onclick: () => window.navigate(name) }, [icon, el("span", { text: label })]));
  }
}

async function start() {
  buildTabs();
  document.getElementById("theme-toggle").addEventListener("click", toggleTheme);
  try {
    window.applySettings(await api("api/settings"));
  } catch (error) {
    showError(error);
  }
  window.navigate("home");
}

start();
