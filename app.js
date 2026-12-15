import { localApiHandler } from './local_api.js';

// Lưu hàm fetch gốc của trình duyệt
const nativeFetch = window.fetch.bind(window);

window.fetch = async (input, init) => {
  const rawUrl = typeof input === 'string' ? input : input.url;

  // Chuẩn hóa đường dẫn để hỗ trợ cả root (/api/...) lẫn sub-path (/quiz/api/...)
  const apiIndex = rawUrl.indexOf('/api/');
  if (apiIndex !== -1) {
    const cleanUrl = rawUrl.slice(apiIndex); // Ví dụ: "/api/bootstrap"
    const method = (init && init.method) || (typeof input !== 'string' && input.method) || 'GET';

    let body = init && init.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch (_) {
        // Giữ nguyên nếu không phải chuỗi JSON hợp lệ
      }
    }

    try {
      const result = await localApiHandler(cleanUrl, { ...(init || {}), method, body });
      return new Response(JSON.stringify(result), {
        status: 200,
        statusText: 'OK',
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err && err.message ? err.message : 'Local API error' }),
        {
          status: 400,
          statusText: 'Bad Request',
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }
  }

  // Các request khác (tải ảnh, font, gọi trực tiếp Gemini API...) chạy bình thường
  return nativeFetch(input, init);
};
import { t } from "./i18n.js";
import { api, escapeHtml, isBrowserStorageMode, parseBulkText, showToast, speak } from "./utils.js";
import { exportFullBackup, importFullBackup } from "./local_api.js";
import { renderFlashcardsMode } from "./modes/flashcards.js";
import { renderLearnMode } from "./modes/learn.js";
import { renderTestMode } from "./modes/test.js";
import { renderMatchMode } from "./modes/match.js";
import { renderBlastMode } from "./modes/blast.js";
import { renderQTutorMode } from "./modes/qtutor.js";
import { renderLivePage } from "./modes/live.js";

const appState = {
  settings: { lang: "vi", theme: "light", daily_goal: "20", tts_rate: "1.0", user_name: "Bạn", ai_api_key: "", ai_model: "gemini-2.5-flash" },
  folders: [],
  classes: [],
  study_sets: [],
  streak: 0,
  today_cards: 0,
  recent_activity: [],
};

let activeCleanup = null;

const LANG_OPTIONS = [
  { code: "en-US", label: "English (US)" },
  { code: "vi-VN", label: "Tiếng Việt" },
  { code: "ja-JP", label: "日本語 (Japanese)" },
  { code: "ko-KR", label: "한국어 (Korean)" },
  { code: "zh-CN", label: "中文 (Chinese)" },
  { code: "fr-FR", label: "Français" },
  { code: "de-DE", label: "Deutsch" },
  { code: "es-ES", label: "Español" },
];

const SUBJECT_OPTIONS = ["General", "English", "Computer Science", "Japanese", "Biology", "History", "Math", "Physics", "Business"];

async function bootstrap() {
  const data = await api("/api/bootstrap");
  Object.assign(appState, data);
  applyThemeAndLang();
  renderSidebarLists();
  updateGlobalHud();
  route();
}

function applyThemeAndLang() {
  const theme = appState.settings.theme || "light";
  const lang = appState.settings.lang || "vi";
  document.documentElement.setAttribute("data-theme", theme);
  document.documentElement.lang = lang;

  const sun = document.getElementById("theme-icon-sun");
  const moon = document.getElementById("theme-icon-moon");
  if (sun && moon) {
    sun.classList.toggle("hidden", theme === "dark");
    moon.classList.toggle("hidden", theme !== "dark");
  }

  const badge = document.getElementById("lang-badge");
  if (badge) badge.textContent = lang.toUpperCase();

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n, lang);
  });

  const searchInp = document.getElementById("global-search-input");
  if (searchInp) searchInp.placeholder = t("search_placeholder", lang);
}

function updateGlobalHud() {
  const streakEl = document.getElementById("streak-count");
  if (streakEl) streakEl.textContent = appState.streak || 0;

  const goal = Math.max(1, Number(appState.settings.daily_goal || 20));
  const today = appState.today_cards || 0;
  const lbl = document.getElementById("goal-label");
  const fill = document.getElementById("goal-progress-fill");
  if (lbl) lbl.textContent = `${today} / ${goal}`;
  if (fill) fill.style.width = `${Math.min(100, Math.round((today / goal) * 100))}%`;
}

function renderSidebarLists() {
  const fRoot = document.getElementById("sidebar-folders");
  const cRoot = document.getElementById("sidebar-classes");
  if (fRoot) {
    fRoot.innerHTML = appState.folders
      .map(
        (f) => `
      <a href="#/folder/${f.id}" class="sidebar-subitem">
        <span class="dot" style="background:${escapeHtml(f.color || "#4255FF")}"></span>
        <span>${escapeHtml(f.name)}</span>
      </a>`
      )
      .join("");
  }
  if (cRoot) {
    cRoot.innerHTML = appState.classes
      .map(
        (c) => `
      <a href="#/class/${c.id}" class="sidebar-subitem">
        <span>🎓</span>
        <span>${escapeHtml(c.name)}</span>
      </a>`
      )
      .join("");
  }
}

async function recordActivity(setId, mode, cardsStudied, scorePct = 100) {
  try {
    const res = await api("/api/activity", {
      method: "POST",
      body: JSON.stringify({ set_id: setId, mode, cards_studied: cardsStudied, score_pct: scorePct }),
    });
    appState.streak = res.streak;
    appState.today_cards = res.today_cards;
    updateGlobalHud();
  } catch {
    // ignore
  }
}

function setActiveNav(routeName) {
  document.querySelectorAll(".nav-item").forEach((el) => {
    el.classList.toggle("active", el.dataset.route === routeName);
  });
}

function runCleanup() {
  if (typeof activeCleanup === "function") {
    activeCleanup();
    activeCleanup = null;
  }
  document.getElementById("fullscreen-fc-host")?.remove();
}

async function route() {
  runCleanup();
  const hash = window.location.hash || "#/";
  const path = hash.replace(/^#/, "");
  const main = document.getElementById("main-content");
  const isVi = (appState.settings.lang || "vi") === "vi";

  // Close mobile sidebar
  document.getElementById("sidebar")?.classList.remove("open");

  if (path === "/" || path === "") {
    setActiveNav("home");
    renderHomePage(main);
    return;
  }
  if (path === "/library") {
    setActiveNav("library");
    renderLibraryPage(main);
    return;
  }
  if (path === "/explore") {
    setActiveNav("explore");
    renderExplorePage(main);
    return;
  }
  if (path === "/magic-notes") {
    setActiveNav("magic-notes");
    activeCleanup = renderMagicNotesPage(main, "text");
    return;
  }
  if (path === "/scan-image") {
    setActiveNav("magic-notes");
    activeCleanup = renderMagicNotesPage(main, "image");
    return;
  }
  if (path === "/live") {
    setActiveNav("live");
    activeCleanup = await renderLivePage(main, {
      state: appState,
      settings: appState.settings,
      onActivity: (mode, count, pct) => recordActivity(null, mode, count, pct),
    });
    return;
  }
  if (path === "/create") {
    setActiveNav("");
    renderSetEditorPage(main, null);
    return;
  }
  if (path.startsWith("/edit/")) {
    setActiveNav("");
    const sid = Number(path.split("/")[2]);
    const setData = await api(`/api/sets/${sid}`);
    renderSetEditorPage(main, setData);
    return;
  }
  if (path.startsWith("/folder/")) {
    setActiveNav("");
    const fid = Number(path.split("/")[2]);
    renderFolderView(main, fid);
    return;
  }
  if (path.startsWith("/class/")) {
    setActiveNav("");
    const cid = Number(path.split("/")[2]);
    renderClassView(main, cid);
    return;
  }
  if (path.startsWith("/search")) {
    setActiveNav("");
    const q = new URLSearchParams(path.split("?")[1] || "").get("q") || "";
    renderSearchPage(main, q);
    return;
  }
  if (path.startsWith("/set/")) {
    setActiveNav("");
    const parts = path.split("/").filter(Boolean);
    const sid = Number(parts[1]);
    const mode = parts[2] || null;
    try {
      const setData = await api(`/api/sets/${sid}`);
      if (!mode) {
        renderSetDetailPage(main, setData);
      } else {
        const ctx = {
          settings: appState.settings,
          onActivity: (m, count, pct) => recordActivity(sid, m, count, pct),
          onExit: () => {
            window.location.hash = `#/set/${sid}`;
          },
        };
        if (mode === "flashcards") activeCleanup = renderFlashcardsMode(main, setData, ctx);
        else if (mode === "learn") activeCleanup = renderLearnMode(main, setData, ctx);
        else if (mode === "test") activeCleanup = renderTestMode(main, setData, ctx);
        else if (mode === "match") activeCleanup = renderMatchMode(main, setData, ctx);
        else if (mode === "blast") activeCleanup = renderBlastMode(main, setData, ctx);
        else if (mode === "qtutor") activeCleanup = renderQTutorMode(main, setData, ctx);
        else renderSetDetailPage(main, setData);
      }
    } catch {
      main.innerHTML = `<div class="editor-card"><h2>${isVi ? "Không tìm thấy học phần" : "Study set not found"}</h2><a href="#/" class="btn btn-primary">${isVi ? "Về trang chủ" : "Go home"}</a></div>`;
    }
    return;
  }

  renderHomePage(main);
}

/* ==========================================================================
   Pages
   ========================================================================== */

function renderSetCardHtml(s, lang) {
  const isVi = lang === "vi";
  const pct = s.card_count ? Math.round((s.mastered_count / s.card_count) * 100) : 0;
  return `
    <div class="set-card" data-open-set="${s.id}">
      <div>
        <div class="set-card-top">
          <h3 class="set-card-title">${escapeHtml(s.title)}</h3>
          <button class="star-btn" data-star-set="${s.id}" title="${t("starred", lang)}">${s.is_starred ? "⭐" : "☆"}</button>
        </div>
        ${s.description ? `<p class="set-card-desc">${escapeHtml(s.description)}</p>` : ""}
      </div>
      <div>
        <div class="set-meta-pills" style="margin-bottom:10px;">
          <span class="pill pill-primary">${s.card_count} ${t("cards_unit", lang)}</span>
          <span class="pill">${escapeHtml(s.subject)}</span>
          ${pct > 0 ? `<span class="pill pill-success">${pct}% ${isVi ? "thuộc" : "mastered"}</span>` : ""}
        </div>
        <div class="set-card-footer">
          <span>👤 ${escapeHtml(s.author)}</span>
          <span>${isVi ? "Học ngay →" : "Study →"}</span>
        </div>
      </div>
    </div>
  `;
}

function bindSetCardEvents(root) {
  root.querySelectorAll("[data-open-set]").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-star-set]")) return;
      window.location.hash = `#/set/${card.dataset.openSet}`;
    });
  });
  root.querySelectorAll("[data-star-set]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const sid = Number(btn.dataset.starSet);
      const res = await api(`/api/sets/${sid}/star`, { method: "PATCH" });
      const target = appState.study_sets.find((s) => s.id === sid);
      if (target) target.is_starred = res.is_starred;
      btn.textContent = res.is_starred ? "⭐" : "☆";
    });
  });
}

function renderHomePage(main) {
  const lang = appState.settings.lang || "vi";
  const isVi = lang === "vi";
  const totalCards = appState.study_sets.reduce((acc, s) => acc + (s.card_count || 0), 0);
  const totalMastered = appState.study_sets.reduce((acc, s) => acc + (s.mastered_count || 0), 0);

  main.innerHTML = `
    <div class="hero-card">
      <div>
        <h1>${t("hero_title", lang)}</h1>
        <p>${t("hero_sub", lang)}</p>
      </div>
      <div class="hero-actions">
        <a href="#/create" class="btn btn-hero-light">${t("hero_create", lang)}</a>
        <a href="#/scan-image" class="btn btn-hero-glass">${t("hero_scan", lang)}</a>
        <a href="#/magic-notes" class="btn btn-hero-glass">${t("hero_magic", lang)}</a>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon">🗂️</div>
        <div>
          <div class="stat-val">${appState.study_sets.length}</div>
          <div class="stat-lbl">${t("stat_sets", lang)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">📇</div>
        <div>
          <div class="stat-val">${totalCards}</div>
          <div class="stat-lbl">${t("stat_cards", lang)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:var(--success-soft);">✅</div>
        <div>
          <div class="stat-val">${totalMastered}</div>
          <div class="stat-lbl">${t("stat_mastered", lang)}</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:var(--warning-soft);">🔥</div>
        <div>
          <div class="stat-val">${appState.today_cards}</div>
          <div class="stat-lbl">${t("stat_today", lang)}</div>
        </div>
      </div>
    </div>

    <div class="section-head">
      <h2 class="section-title">${t("recent_sets", lang)}</h2>
      <a href="#/library" class="btn btn-outline btn-sm">${t("view_all", lang)}</a>
    </div>

    <div class="sets-grid">
      ${appState.study_sets.map((s) => renderSetCardHtml(s, lang)).join("")}
    </div>
  `;
  bindSetCardEvents(main);
}

function renderLibraryPage(main, initialTab = "sets") {
  const lang = appState.settings.lang || "vi";
  const isVi = lang === "vi";
  let tab = initialTab;

  function draw() {
    const sets = tab === "starred" ? appState.study_sets.filter((s) => s.is_starred) : appState.study_sets;

    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">${t("nav_library", lang)}</h1>
          <p class="page-sub">${isVi ? "Quản lý toàn bộ học phần, thư mục và lớp học của bạn." : "Manage all your study sets, folders, and classes."}</p>
        </div>
        <a href="#/create" class="btn btn-primary">+ ${t("study_set", lang)}</a>
      </div>

      <div class="tabs">
        <button class="tab-btn ${tab === "sets" ? "active" : ""}" data-tab="sets">${isVi ? "Học phần" : "Study sets"} (${appState.study_sets.length})</button>
        <button class="tab-btn ${tab === "starred" ? "active" : ""}" data-tab="starred">⭐ ${t("starred", lang)}</button>
        <button class="tab-btn ${tab === "folders" ? "active" : ""}" data-tab="folders">📁 ${t("folders", lang)} (${appState.folders.length})</button>
        <button class="tab-btn ${tab === "classes" ? "active" : ""}" data-tab="classes">🎓 ${t("classes", lang)} (${appState.classes.length})</button>
      </div>

      <div id="lib-body"></div>
    `;

    const body = main.querySelector("#lib-body");
    if (tab === "sets" || tab === "starred") {
      body.innerHTML = sets.length
        ? `<div class="sets-grid">${sets.map((s) => renderSetCardHtml(s, lang)).join("")}</div>`
        : `<div class="editor-card">${isVi ? "Chưa có học phần nào ở mục này." : "No study sets here yet."}</div>`;
      bindSetCardEvents(body);
    } else if (tab === "folders") {
      body.innerHTML = `
        <div style="margin-bottom:14px;"><button class="btn btn-outline btn-sm" id="lib-add-folder">+ ${t("folder", lang)}</button></div>
        <div class="sets-grid">
          ${appState.folders
            .map((f) => {
              const count = appState.study_sets.filter((s) => s.folder_id === f.id).length;
              return `
              <div class="set-card" onclick="location.hash='#/folder/${f.id}'">
                <div>
                  <div class="set-card-top">
                    <h3 class="set-card-title">📁 ${escapeHtml(f.name)}</h3>
                    <span class="dot" style="background:${escapeHtml(f.color)}"></span>
                  </div>
                  <p class="set-card-desc">${escapeHtml(f.description || "")}</p>
                </div>
                <div class="set-card-footer">
                  <span>${count} ${isVi ? "học phần" : "sets"}</span>
                  <span>${isVi ? "Mở →" : "Open →"}</span>
                </div>
              </div>`;
            })
            .join("")}
        </div>
      `;
      body.querySelector("#lib-add-folder").addEventListener("click", openCreateFolderModal);
    } else {
      body.innerHTML = `
        <div style="margin-bottom:14px;"><button class="btn btn-outline btn-sm" id="lib-add-class">+ ${t("class_room", lang)}</button></div>
        <div class="sets-grid">
          ${appState.classes
            .map((c) => {
              const count = appState.study_sets.filter((s) => s.class_id === c.id).length;
              return `
              <div class="set-card" onclick="location.hash='#/class/${c.id}'">
                <div>
                  <div class="set-card-top">
                    <h3 class="set-card-title">🎓 ${escapeHtml(c.name)}</h3>
                    <span class="pill pill-primary">${escapeHtml(c.join_code)}</span>
                  </div>
                  <p class="set-card-desc">${escapeHtml(c.description || c.school || "")}</p>
                </div>
                <div class="set-card-footer">
                  <span>${count} ${isVi ? "học phần" : "sets"}</span>
                  <span>${escapeHtml(c.school || "")}</span>
                </div>
              </div>`;
            })
            .join("")}
        </div>
      `;
      body.querySelector("#lib-add-class").addEventListener("click", openCreateClassModal);
    }

    main.querySelectorAll(".tab-btn").forEach((b) => {
      b.addEventListener("click", () => {
        tab = b.dataset.tab;
        draw();
      });
    });
  }
  draw();
}

function renderExplorePage(main) {
  const lang = appState.settings.lang || "vi";
  const isVi = lang === "vi";
  const subjects = ["All", ...new Set(appState.study_sets.map((s) => s.subject))];
  let chosen = "All";

  function draw() {
    const filtered = chosen === "All" ? appState.study_sets : appState.study_sets.filter((s) => s.subject === chosen);
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">🧭 ${t("nav_explore", lang)}</h1>
          <p class="page-sub">${isVi ? "Lọc học phần theo môn học và bắt đầu luyện tập ngay." : "Browse sets by subject and start studying immediately."}</p>
        </div>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:20px;">
        ${subjects
          .map(
            (sub) => `<button class="btn btn-sm ${chosen === sub ? "btn-primary" : "btn-outline"}" data-sub="${escapeHtml(sub)}">${escapeHtml(sub)}</button>`
          )
          .join("")}
      </div>
      <div class="sets-grid">${filtered.map((s) => renderSetCardHtml(s, lang)).join("")}</div>
    `;
    bindSetCardEvents(main);
    main.querySelectorAll("[data-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        chosen = btn.dataset.sub;
        draw();
      });
    });
  }
  draw();
}

function renderFolderView(main, folderId) {
  const lang = appState.settings.lang || "vi";
  const isVi = lang === "vi";
  const folder = appState.folders.find((f) => f.id === folderId);
  if (!folder) {
    main.innerHTML = `<div class="editor-card">Folder not found</div>`;
    return;
  }
  const sets = appState.study_sets.filter((s) => s.folder_id === folderId);
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">📁 ${escapeHtml(folder.name)}</h1>
        <p class="page-sub">${escapeHtml(folder.description || "")}</p>
      </div>
      <div style="display:flex; gap:8px;">
        <a href="#/create" class="btn btn-primary btn-sm">+ ${t("study_set", lang)}</a>
        <button class="btn btn-outline btn-sm" id="del-folder">${t("delete", lang)}</button>
      </div>
    </div>
    ${sets.length ? `<div class="sets-grid">${sets.map((s) => renderSetCardHtml(s, lang)).join("")}</div>` : `<div class="editor-card">${isVi ? "Thư mục này chưa có học phần nào. Khi tạo/sửa học phần, hãy chọn thư mục này nhé!" : "No sets in this folder yet."}</div>`}
  `;
  bindSetCardEvents(main);
  main.querySelector("#del-folder").addEventListener("click", async () => {
    if (!confirm(isVi ? "Xóa thư mục này? (Các học phần bên trong vẫn được giữ lại)" : "Delete this folder?")) return;
    await api(`/api/folders/${folderId}`, { method: "DELETE" });
    await bootstrap();
    window.location.hash = "#/library";
  });
}

function renderClassView(main, classId) {
  const lang = appState.settings.lang || "vi";
  const isVi = lang === "vi";
  const cls = appState.classes.find((c) => c.id === classId);
  if (!cls) {
    main.innerHTML = `<div class="editor-card">Class not found</div>`;
    return;
  }
  const sets = appState.study_sets.filter((s) => s.class_id === classId);
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">🎓 ${escapeHtml(cls.name)}</h1>
        <p class="page-sub">${escapeHtml(cls.school || "")} • ${isVi ? "Mã tham gia:" : "Join code:"} <span class="pill pill-primary">${escapeHtml(cls.join_code)}</span></p>
      </div>
      <div style="display:flex; gap:8px;">
        <a href="#/create" class="btn btn-primary btn-sm">+ ${t("study_set", lang)}</a>
        <button class="btn btn-outline btn-sm" id="del-class">${t("delete", lang)}</button>
      </div>
    </div>
    ${sets.length ? `<div class="sets-grid">${sets.map((s) => renderSetCardHtml(s, lang)).join("")}</div>` : `<div class="editor-card">${isVi ? "Lớp học chưa có học phần nào." : "No study sets in this class yet."}</div>`}
  `;
  bindSetCardEvents(main);
  main.querySelector("#del-class").addEventListener("click", async () => {
    if (!confirm(isVi ? "Xóa lớp học này?" : "Delete this class?")) return;
    await api(`/api/classes/${classId}`, { method: "DELETE" });
    await bootstrap();
    window.location.hash = "#/library";
  });
}

async function renderSearchPage(main, query) {
  const lang = appState.settings.lang || "vi";
  const isVi = lang === "vi";
  const res = await api(`/api/search?q=${encodeURIComponent(query)}`);
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">🔍 ${isVi ? "Kết quả tìm kiếm:" : "Search results:"} "${escapeHtml(query)}"</h1>
        <p class="page-sub">${res.sets.length} ${isVi ? "học phần phù hợp" : "matching sets"}</p>
      </div>
    </div>
    ${res.sets.length ? `<div class="sets-grid">${res.sets.map((s) => renderSetCardHtml(s, lang)).join("")}</div>` : `<div class="editor-card">${isVi ? "Không tìm thấy kết quả phù hợp." : "No matching sets found."}</div>`}
  `;
  bindSetCardEvents(main);
}

/* ==========================================================================
   Set Detail Page (Mode selector + Inline preview + Term list)
   ========================================================================== */

function renderSetDetailPage(main, setData) {
  const lang = appState.settings.lang || "vi";
  const isVi = lang === "vi";
  let previewIdx = 0;
  let previewFlipped = false;
  let filterMode = "all"; // 'all' | 'starred'
  let searchFilter = "";

  function draw() {
    const cards = setData.cards || [];
    const mastered = cards.filter((c) => c.mastery_level === 3).length;
    const learning = cards.filter((c) => c.mastery_level === 1 || c.mastery_level === 2).length;
    const notStudied = cards.length - mastered - learning;

    const previewCard = cards[previewIdx];
    const filteredCards = cards.filter((c) => {
      if (filterMode === "starred" && !c.is_starred) return false;
      if (searchFilter) {
        const q = searchFilter.toLowerCase();
        return c.term.toLowerCase().includes(q) || c.definition.toLowerCase().includes(q);
      }
      return true;
    });

    main.innerHTML = `
      <div class="set-header-box">
        <div class="set-header-top">
          <div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
              <span class="pill pill-primary">${escapeHtml(setData.subject)}</span>
              <span class="pill">${cards.length} ${t("cards_unit", lang)}</span>
              <span class="pill">👤 ${escapeHtml(setData.author)}</span>
            </div>
            <h1 class="page-title">${escapeHtml(setData.title)}</h1>
            ${setData.description ? `<p class="page-sub">${escapeHtml(setData.description)}</p>` : ""}
          </div>

          <div class="set-actions-bar no-print">
            <button class="icon-btn" id="sd-star" title="Gắn sao">${setData.is_starred ? "⭐" : "☆"}</button>
            <a href="#/edit/${setData.id}" class="btn btn-outline btn-sm">✏️ ${t("edit", lang)}</a>
            <button class="btn btn-outline btn-sm" id="sd-dup">📋 ${t("duplicate", lang)}</button>
            <button class="btn btn-outline btn-sm" id="sd-export">⬇ ${t("export_set", lang)}</button>
            <button class="btn btn-outline btn-sm" onclick="window.print()">🖨 ${t("print", lang)}</button>
            <button class="btn btn-outline btn-sm" id="sd-reset">↺ ${t("reset_progress", lang)}</button>
            <button class="btn btn-outline btn-sm" id="sd-del" style="color:var(--danger);">🗑 ${t("delete", lang)}</button>
          </div>
        </div>

        <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:16px;">
          <span class="pill pill-success">✓ ${t("mastered", lang)}: ${mastered}</span>
          <span class="pill pill-warning">◔ ${t("learning", lang)}: ${learning}</span>
          <span class="pill">○ ${t("new_cards", lang)}: ${notStudied}</span>
        </div>
      </div>

      <div class="modes-grid no-print">
        <a href="#/set/${setData.id}/flashcards" class="mode-tile">
          <span class="mode-tile-icon">🗂️</span>
          <div><div>${t("mode_flashcards", lang)}</div><div class="mode-tile-sub">${t("mode_flashcards_sub", lang)}</div></div>
        </a>
        <a href="#/set/${setData.id}/learn" class="mode-tile">
          <span class="mode-tile-icon">🧠</span>
          <div><div>${t("mode_learn", lang)}</div><div class="mode-tile-sub">${t("mode_learn_sub", lang)}</div></div>
        </a>
        <a href="#/set/${setData.id}/test" class="mode-tile">
          <span class="mode-tile-icon">📝</span>
          <div><div>${t("mode_test", lang)}</div><div class="mode-tile-sub">${t("mode_test_sub", lang)}</div></div>
        </a>
        <a href="#/set/${setData.id}/match" class="mode-tile">
          <span class="mode-tile-icon">🧩</span>
          <div><div>${t("mode_match", lang)}</div><div class="mode-tile-sub">${t("mode_match_sub", lang)}</div></div>
        </a>
        <a href="#/set/${setData.id}/blast" class="mode-tile">
          <span class="mode-tile-icon">☄️</span>
          <div><div>${t("mode_blast", lang)}</div><div class="mode-tile-sub">${t("mode_blast_sub", lang)}</div></div>
        </a>
        <a href="#/set/${setData.id}/qtutor" class="mode-tile">
          <span class="mode-tile-icon">🤖</span>
          <div><div>${t("mode_qtutor", lang)}</div><div class="mode-tile-sub">${t("mode_qtutor_sub", lang)}</div></div>
        </a>
      </div>

      ${
        previewCard
          ? `<div class="no-print" style="margin-bottom:28px;">
              <div class="flashcard-stage">
                <div class="flashcard-3d ${previewFlipped ? "is-flipped" : ""}" id="sd-preview-card" style="min-height:280px;">
                  <div class="flashcard-face flashcard-front">
                    <div class="fc-face-top">
                      <span>${t("term", lang).toUpperCase()}</span>
                      <button class="icon-btn sd-prev-speak" data-side="term">🔊</button>
                    </div>
                    <div class="fc-face-body"><div class="fc-main-text">${escapeHtml(previewCard.term)}</div></div>
                    <div class="fc-hint">${isVi ? "Nhấn để lật thẻ" : "Click to flip"}</div>
                  </div>
                  <div class="flashcard-face flashcard-back">
                    <div class="fc-face-top">
                      <span>${t("definition", lang).toUpperCase()}</span>
                      <button class="icon-btn sd-prev-speak" data-side="def">🔊</button>
                    </div>
                    <div class="fc-face-body"><div class="fc-main-text">${escapeHtml(previewCard.definition)}</div></div>
                    <div class="fc-hint">${isVi ? "Nhấn để lật lại" : "Click to flip back"}</div>
                  </div>
                </div>
              </div>
              <div class="fc-controls" style="justify-content:center;">
                <button class="btn btn-outline btn-sm" id="sd-prev">←</button>
                <span class="fc-counter">${previewIdx + 1} / ${cards.length}</span>
                <button class="btn btn-outline btn-sm" id="sd-next">→</button>
              </div>
            </div>`
          : ""
      }

      <div class="section-head">
        <h2 class="section-title">${t("terms_in_set", lang)} (${cards.length})</h2>
        <div style="display:flex; gap:8px; flex-wrap:wrap;" class="no-print">
          <input class="input" id="sd-filter-input" style="width:200px; padding:6px 10px;" placeholder="${isVi ? "Lọc thuật ngữ..." : "Filter terms..."}" value="${escapeHtml(searchFilter)}" />
          <button class="btn btn-sm ${filterMode === "all" ? "btn-primary" : "btn-outline"}" id="sd-f-all">${t("all_terms", lang)}</button>
          <button class="btn btn-sm ${filterMode === "starred" ? "btn-primary" : "btn-outline"}" id="sd-f-star">★ ${t("starred_only", lang)}</button>
        </div>
      </div>

      <div class="term-list">
        ${filteredCards
          .map(
            (c) => `
          <div class="term-row">
            <div class="term-row-term">${escapeHtml(c.term)}</div>
            <div class="term-row-def">${escapeHtml(c.definition)}</div>
            <div class="term-row-actions no-print">
              <button class="icon-btn row-speak" data-id="${c.id}" title="Phát âm">🔊</button>
              <button class="icon-btn row-star" data-id="${c.id}" title="Gắn sao">${c.is_starred ? "⭐" : "☆"}</button>
            </div>
          </div>`
          )
          .join("")}
      </div>
    `;

    main.querySelector("#sd-star").addEventListener("click", async () => {
      const res = await api(`/api/sets/${setData.id}/star`, { method: "PATCH" });
      setData.is_starred = res.is_starred;
      const inStore = appState.study_sets.find((s) => s.id === setData.id);
      if (inStore) inStore.is_starred = res.is_starred;
      draw();
    });

    main.querySelector("#sd-dup").addEventListener("click", async () => {
      const cloned = await api(`/api/sets/${setData.id}/duplicate`, { method: "POST" });
      await bootstrap();
      showToast(isVi ? "Đã nhân bản học phần!" : "Study set duplicated!");
      window.location.hash = `#/set/${cloned.id}`;
    });

    main.querySelector("#sd-export").addEventListener("click", () => {
      const txt = cards.map((c) => `${c.term}\t${c.definition}`).join("\n");
      const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${setData.title.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    });

    main.querySelector("#sd-reset").addEventListener("click", async () => {
      await api(`/api/sets/${setData.id}/reset-progress`, { method: "POST" });
      cards.forEach((c) => (c.mastery_level = 0));
      showToast(isVi ? "Đã đặt lại tiến độ học!" : "Progress reset!");
      draw();
    });

    main.querySelector("#sd-del").addEventListener("click", async () => {
      if (!confirm(isVi ? "Bạn chắc chắn muốn xóa học phần này?" : "Delete this study set?")) return;
      await api(`/api/sets/${setData.id}`, { method: "DELETE" });
      await bootstrap();
      showToast(isVi ? "Đã xóa học phần." : "Deleted study set.");
      window.location.hash = "#/library";
    });

    main.querySelector("#sd-preview-card")?.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      previewFlipped = !previewFlipped;
      draw();
    });
    main.querySelectorAll(".sd-prev-speak").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const isTerm = b.dataset.side === "term";
        speak(isTerm ? previewCard.term : previewCard.definition, isTerm ? setData.term_lang : setData.def_lang, appState.settings.tts_rate);
      });
    });
    main.querySelector("#sd-prev")?.addEventListener("click", () => {
      previewIdx = (previewIdx - 1 + cards.length) % cards.length;
      previewFlipped = false;
      draw();
    });
    main.querySelector("#sd-next")?.addEventListener("click", () => {
      previewIdx = (previewIdx + 1) % cards.length;
      previewFlipped = false;
      draw();
    });

    main.querySelector("#sd-f-all").addEventListener("click", () => {
      filterMode = "all";
      draw();
    });
    main.querySelector("#sd-f-star").addEventListener("click", () => {
      filterMode = "starred";
      draw();
    });
    const fInp = main.querySelector("#sd-filter-input");
    fInp.addEventListener("input", () => {
      searchFilter = fInp.value;
      draw();
      const nf = main.querySelector("#sd-filter-input");
      nf.focus();
      nf.setSelectionRange(nf.value.length, nf.value.length);
    });

    main.querySelectorAll(".row-speak").forEach((b) => {
      b.addEventListener("click", () => {
        const c = cards.find((x) => x.id === Number(b.dataset.id));
        if (c) speak(c.term, setData.term_lang, appState.settings.tts_rate);
      });
    });
    main.querySelectorAll(".row-star").forEach((b) => {
      b.addEventListener("click", async () => {
        const c = cards.find((x) => x.id === Number(b.dataset.id));
        if (!c) return;
        const res = await api(`/api/cards/${c.id}/star`, { method: "PATCH" });
        c.is_starred = res.is_starred;
        draw();
      });
    });
  }

  draw();
}

/* ==========================================================================
   Create / Edit Study Set Page + Bulk Import
   ========================================================================== */

function renderSetEditorPage(main, existingSet) {
  const lang = appState.settings.lang || "vi";
  const isVi = lang === "vi";
  const isEdit = Boolean(existingSet);

  const formState = {
    title: existingSet?.title || "",
    description: existingSet?.description || "",
    subject: existingSet?.subject || "General",
    term_lang: existingSet?.term_lang || "en-US",
    def_lang: existingSet?.def_lang || "vi-VN",
    folder_id: existingSet?.folder_id || "",
    class_id: existingSet?.class_id || "",
    cards: existingSet?.cards?.length
      ? existingSet.cards.map((c) => ({ ...c }))
      : [
          { term: "", definition: "", image_url: "" },
          { term: "", definition: "", image_url: "" },
          { term: "", definition: "", image_url: "" },
        ],
  };

  function draw() {
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">${isEdit ? (isVi ? "Chỉnh sửa học phần" : "Edit study set") : (isVi ? "Tạo học phần mới" : "Create a new study set")}</h1>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button class="btn btn-outline" id="ed-scan-img">📷 ${isVi ? "Nhập từ ảnh (AI)" : "Import from image"}</button>
          <button class="btn btn-outline" id="ed-import">📥 ${isVi ? "Nhập dữ liệu hàng loạt" : "Import data"}</button>
          <button class="btn btn-primary" id="ed-save">${isEdit ? t("save", lang) : (isVi ? "Tạo học phần" : "Create set")}</button>
        </div>
      </div>

      <div class="editor-card">
        <div class="form-group">
          <label>${isVi ? "Tiêu đề học phần" : "Title"}</label>
          <input class="input" id="ed-title" placeholder="${isVi ? 'Ví dụ: Từ vựng IELTS chủ đề Môi trường' : 'e.g. Biology Chapter 4'}" value="${escapeHtml(formState.title)}" />
        </div>
        <div class="form-group">
          <label>${isVi ? "Mô tả" : "Description"}</label>
          <textarea class="textarea" id="ed-desc" rows="2" placeholder="${isVi ? "Thêm mô tả ngắn..." : "Add a description..."}">${escapeHtml(formState.description)}</textarea>
        </div>

        <div class="form-grid-2">
          <div class="form-group">
            <label>${isVi ? "Môn học / Chủ đề" : "Subject"}</label>
            <select class="select" id="ed-subject">
              ${SUBJECT_OPTIONS.map((s) => `<option value="${s}" ${formState.subject === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>${isVi ? "Thư mục" : "Folder"}</label>
            <select class="select" id="ed-folder">
              <option value="">-- ${isVi ? "Không chọn" : "None"} --</option>
              ${appState.folders.map((f) => `<option value="${f.id}" ${String(formState.folder_id) === String(f.id) ? "selected" : ""}>${escapeHtml(f.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>${isVi ? "Ngôn ngữ Thuật ngữ (để đọc âm thanh)" : "Term language (TTS)"}</label>
            <select class="select" id="ed-tlang">
              ${LANG_OPTIONS.map((l) => `<option value="${l.code}" ${formState.term_lang === l.code ? "selected" : ""}>${l.label}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>${isVi ? "Ngôn ngữ Định nghĩa" : "Definition language (TTS)"}</label>
            <select class="select" id="ed-dlang">
              ${LANG_OPTIONS.map((l) => `<option value="${l.code}" ${formState.def_lang === l.code ? "selected" : ""}>${l.label}</option>`).join("")}
            </select>
          </div>
        </div>
      </div>

      <div class="section-head">
        <h2 class="section-title">${isVi ? "Danh sách thẻ" : "Cards"} (${formState.cards.length})</h2>
        <button class="btn btn-outline btn-sm" id="ed-flip-all">⇄ ${isVi ? "Đảo Thuật ngữ ↔ Định nghĩa" : "Flip Terms ↔ Definitions"}</button>
      </div>

      <div id="ed-rows">
        ${formState.cards
          .map(
            (c, i) => `
          <div class="editor-row" data-idx="${i}">
            <div class="editor-row-head">
              <span>#${i + 1}</span>
              <div style="display:flex; gap:6px;">
                <button class="btn btn-outline btn-sm ed-up" data-idx="${i}" ${i === 0 ? "disabled" : ""}>↑</button>
                <button class="btn btn-outline btn-sm ed-down" data-idx="${i}" ${i === formState.cards.length - 1 ? "disabled" : ""}>↓</button>
                <button class="btn btn-outline btn-sm ed-del" data-idx="${i}" style="color:var(--danger);">✕</button>
              </div>
            </div>
            <div class="editor-row-inputs">
              <div class="form-group" style="margin:0;">
                <label>${t("term", lang)}</label>
                <input class="input ed-term" data-idx="${i}" value="${escapeHtml(c.term)}" placeholder="${isVi ? "Nhập thuật ngữ..." : "Enter term..."}" />
              </div>
              <div class="form-group" style="margin:0;">
                <label>${t("definition", lang)}</label>
                <input class="input ed-def" data-idx="${i}" value="${escapeHtml(c.definition)}" placeholder="${isVi ? "Nhập định nghĩa..." : "Enter definition..."}" />
              </div>
            </div>
          </div>`
          )
          .join("")}
      </div>

      <button class="btn btn-outline" style="width:100%; padding:14px; border-style:dashed;" id="ed-add-card">+ ${isVi ? "Thêm thẻ mới" : "Add card"}</button>
    `;

    function syncMeta() {
      formState.title = main.querySelector("#ed-title").value;
      formState.description = main.querySelector("#ed-desc").value;
      formState.subject = main.querySelector("#ed-subject").value;
      formState.folder_id = main.querySelector("#ed-folder").value;
      formState.term_lang = main.querySelector("#ed-tlang").value;
      formState.def_lang = main.querySelector("#ed-dlang").value;
    }

    main.querySelectorAll(".ed-term").forEach((inp) => {
      inp.addEventListener("input", () => (formState.cards[Number(inp.dataset.idx)].term = inp.value));
    });
    main.querySelectorAll(".ed-def").forEach((inp) => {
      inp.addEventListener("input", () => (formState.cards[Number(inp.dataset.idx)].definition = inp.value));
    });

    main.querySelectorAll(".ed-up").forEach((b) =>
      b.addEventListener("click", () => {
        syncMeta();
        const i = Number(b.dataset.idx);
        [formState.cards[i - 1], formState.cards[i]] = [formState.cards[i], formState.cards[i - 1]];
        draw();
      })
    );
    main.querySelectorAll(".ed-down").forEach((b) =>
      b.addEventListener("click", () => {
        syncMeta();
        const i = Number(b.dataset.idx);
        [formState.cards[i + 1], formState.cards[i]] = [formState.cards[i], formState.cards[i + 1]];
        draw();
      })
    );
    main.querySelectorAll(".ed-del").forEach((b) =>
      b.addEventListener("click", () => {
        syncMeta();
        if (formState.cards.length <= 1) return;
        formState.cards.splice(Number(b.dataset.idx), 1);
        draw();
      })
    );

    main.querySelector("#ed-add-card").addEventListener("click", () => {
      syncMeta();
      formState.cards.push({ term: "", definition: "", image_url: "" });
      draw();
    });

    main.querySelector("#ed-flip-all").addEventListener("click", () => {
      syncMeta();
      formState.cards.forEach((c) => {
        [c.term, c.definition] = [c.definition, c.term];
      });
      draw();
    });

    main.querySelector("#ed-scan-img").addEventListener("click", () => {
      syncMeta();
      openImageImportModal((importedCards) => {
        const cleaned = formState.cards.filter((c) => c.term.trim() || c.definition.trim());
        formState.cards = [...cleaned, ...importedCards];
        draw();
      });
    });

    main.querySelector("#ed-import").addEventListener("click", () => {
      syncMeta();
      openImportModal((importedCards) => {
        const cleaned = formState.cards.filter((c) => c.term.trim() || c.definition.trim());
        formState.cards = [...cleaned, ...importedCards];
        draw();
      });
    });

    main.querySelector("#ed-save").addEventListener("click", async () => {
      syncMeta();
      const validCards = formState.cards.filter((c) => c.term.trim() || c.definition.trim());
      if (!formState.title.trim()) {
        showToast(isVi ? "Vui lòng nhập tiêu đề học phần!" : "Please enter a title!");
        return;
      }
      if (!validCards.length) {
        showToast(isVi ? "Cần ít nhất 1 thẻ có nội dung!" : "Add at least 1 card!");
        return;
      }

      const payload = {
        ...formState,
        folder_id: formState.folder_id ? Number(formState.folder_id) : null,
        class_id: formState.class_id ? Number(formState.class_id) : null,
        cards: validCards,
      };

      const saved = isEdit
        ? await api(`/api/sets/${existingSet.id}`, { method: "PUT", body: JSON.stringify(payload) })
        : await api("/api/sets", { method: "POST", body: JSON.stringify(payload) });

      await bootstrap();
      showToast(isVi ? "Đã lưu học phần!" : "Study set saved!");
      window.location.hash = `#/set/${saved.id}`;
    });
  }

  draw();
}

/* ==========================================================================
   Magic Notes & AI Image-to-Study-Set Page
   ========================================================================== */

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Cannot read image file"));
    reader.readAsDataURL(file);
  });
}

function renderMagicNotesPage(main, initialTab = "text") {
  const lang = appState.settings.lang || "vi";
  const isVi = lang === "vi";
  let activeTab = initialTab; // 'text' | 'image'
  let parsedText = null;

  let imgDataUrl = "";
  let imgName = "";
  let termLang = "en-US";
  let defLang = "vi-VN";
  let hintText = "";
  let apiKeyInput = appState.settings.ai_api_key || "";
  let saveKeyChecked = false;
  let scanning = false;
  let imageResult = null; // { engine, title, subject, summary, cards, raw_text }

  function handlePaste(e) {
    if (activeTab !== "image") return;
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          readFileAsDataUrl(file).then((url) => {
            imgDataUrl = url;
            imgName = file.name || "pasted-image.png";
            imageResult = null;
            draw();
          });
          break;
        }
      }
    }
  }
  window.addEventListener("paste", handlePaste);

  function draw() {
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">✨ Magic Notes & 📷 AI Scan</h1>
          <p class="page-sub">${isVi ? "Tạo học phần tự động từ ghi chú văn bản hoặc hình ảnh chụp từ vựng, sách giáo khoa, bảng viết." : "Automatically create study sets from lecture notes or photos of vocabulary lists & pages."}</p>
        </div>
      </div>

      <div class="tabs">
        <button class="tab-btn ${activeTab === "text" ? "active" : ""}" id="mn-tab-text">📝 ${isVi ? "Từ văn bản / Ghi chú" : "From Text / Notes"}</button>
        <button class="tab-btn ${activeTab === "image" ? "active" : ""}" id="mn-tab-image">📷 ${isVi ? "Từ hình ảnh (AI)" : "From Image (AI)"}</button>
      </div>

      ${
        activeTab === "text"
          ? `
        <div class="editor-card">
          <div class="form-group">
            <label>${isVi ? "Dán ghi chú của bạn vào đây (hỗ trợ dạng Thuật ngữ: Định nghĩa, gạch đầu dòng, hoặc câu văn)" : "Paste your notes here"}</label>
            <textarea class="textarea" id="mn-input" rows="8" placeholder="Ví dụ:
Photosynthesis: Quá trình thực vật chuyển hóa ánh sáng thành năng lượng hóa học
Mitosis - Phân bào nguyên nhiễm tạo 2 tế bào con giống hệt nhau
DNA là phân tử mang thông tin di truyền của sinh vật"></textarea>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
            <button class="btn btn-outline btn-sm" id="mn-sample">${isVi ? "Điền ví dụ mẫu" : "Load sample notes"}</button>
            <button class="btn btn-primary" id="mn-generate">✨ ${isVi ? "Tạo thẻ tự động" : "Generate flashcards"}</button>
          </div>
        </div>

        ${
          parsedText
            ? `<div class="editor-card">
                <h3>📋 ${isVi ? "Tóm tắt ý chính" : "Key Summary"}</h3>
                <ul>${parsedText.summary.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>
                <h3 style="margin-top:18px;">🗂️ ${isVi ? "Thẻ ghi nhớ được tạo" : "Extracted Flashcards"} (${parsedText.cards.length})</h3>
                <div class="term-list" style="margin:12px 0 18px;">
                  ${parsedText.cards.map((c) => `<div class="term-row"><div class="term-row-term">${escapeHtml(c.term)}</div><div class="term-row-def">${escapeHtml(c.definition)}</div></div>`).join("")}
                </div>
                <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
                  <input class="input" id="mn-title" style="flex:1;" placeholder="${isVi ? "Đặt tên cho học phần mới..." : "Name your new study set..."}" value="Magic Notes — ${new Date().toLocaleDateString()}" />
                  <button class="btn btn-success" id="mn-save-set">${isVi ? "Lưu thành Học phần mới →" : "Save as Study Set →"}</button>
                </div>
              </div>`
            : ""
        }`
          : `
        <div class="editor-card">
          <div class="image-dropzone" id="img-dropzone">
            <input type="file" id="img-file-input" accept="image/*" class="hidden" />
            ${
              imgDataUrl
                ? `<div class="image-preview-wrap">
                    <img src="${imgDataUrl}" class="image-preview-img" alt="Preview" />
                    <div style="font-size:0.86rem; color:var(--text-muted);">${escapeHtml(imgName)}</div>
                    <div style="display:flex; gap:8px;">
                      <button type="button" class="btn btn-outline btn-sm" id="img-change">${isVi ? "Chọn ảnh khác" : "Change image"}</button>
                      <button type="button" class="btn btn-outline btn-sm" id="img-clear" style="color:var(--danger);">${isVi ? "Xóa ảnh" : "Remove"}</button>
                    </div>
                  </div>`
                : `<div>
                    <div style="font-size:2.4rem; margin-bottom:8px;">📷</div>
                    <div style="font-weight:700; font-size:1.05rem; margin-bottom:4px;">${isVi ? "Kéo thả ảnh, bấm để chọn tệp, hoặc dán ảnh (Ctrl+V)" : "Drag & drop an image, click to browse, or paste (Ctrl+V)"}</div>
                    <div style="font-size:0.86rem; color:var(--text-muted);">${isVi ? "Hỗ trợ ảnh chụp sách, vở ghi chép, bảng từ vựng hoặc đồ vật thực tế (PNG, JPG, WEBP)" : "Supports textbook pages, vocabulary lists, handwritten notes, or real-world scenes"}</div>
                  </div>`
            }
          </div>

          <div class="form-grid-2" style="margin-top:16px;">
            <div class="form-group">
              <label>${isVi ? "Ngôn ngữ từ vựng trong ảnh" : "Vocabulary language"}</label>
              <select class="select" id="img-tlang">
                ${LANG_OPTIONS.map((l) => `<option value="${l.code}" ${termLang === l.code ? "selected" : ""}>${l.label}</option>`).join("")}
              </select>
            </div>
            <div class="form-group">
              <label>${isVi ? "Ngôn ngữ giải thích / dịch nghĩa" : "Definition language"}</label>
              <select class="select" id="img-dlang">
                ${LANG_OPTIONS.map((l) => `<option value="${l.code}" ${defLang === l.code ? "selected" : ""}>${l.label}</option>`).join("")}
              </select>
            </div>
          </div>

          <div class="form-group">
            <label>${isVi ? "Gợi ý thêm cho AI (tùy chọn)" : "Extra prompt / hint for AI (optional)"}</label>
            <input class="input" id="img-hint" value="${escapeHtml(hintText)}" placeholder="${isVi ? 'Ví dụ: Chỉ lấy từ vựng loại động từ, hoặc dịch nghĩa ngắn gọn theo ngữ cảnh IELTS...' : 'e.g. Focus on verbs, or keep definitions concise...'}" />
          </div>

          <div class="form-group">
            <label>${isVi ? "Gemini API Key (để AI Vision xem hiểu ảnh & tự dịch — để trống sẽ dùng nhận diện chữ ngoại tuyến)" : "Gemini API Key (optional — leave blank for offline Windows OCR)"}</label>
            <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
              <input class="input" type="password" id="img-apikey" style="flex:1;" value="${escapeHtml(apiKeyInput)}" placeholder="AIza..." />
              <label style="font-size:0.84rem; display:flex; align-items:center; gap:6px; white-space:nowrap;">
                <input type="checkbox" id="img-save-key" ${saveKeyChecked ? "checked" : ""} />
                ${isVi ? "Lưu key" : "Save key"}
              </label>
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:10px;">
            <button class="btn btn-primary btn-lg" id="img-analyze" ${!imgDataUrl || scanning ? "disabled" : ""}>
              ${scanning ? (isVi ? "⏳ Đang phân tích ảnh..." : "⏳ Analyzing image...") : `✨ ${isVi ? "Quét ảnh & Tạo học phần" : "Scan image & Create set"}`}
            </button>
          </div>
        </div>

        ${
          imageResult
            ? `<div class="editor-card">
                <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:14px;">
                  <h3 style="margin:0;">🗂️ ${isVi ? "Xem lại & chỉnh sửa học phần từ ảnh" : "Review & edit generated study set"}</h3>
                  <span class="pill ${imageResult.engine === "gemini" ? "pill-success" : "pill-primary"}">
                    ${imageResult.engine === "gemini" ? "✨ Gemini Vision AI" : "🔎 Windows OCR Offline"}
                  </span>
                </div>

                ${
                  imageResult.engine === "ocr"
                    ? `<div style="padding:10px 14px; border-radius:10px; background:var(--warning-soft); color:var(--text); font-size:0.86rem; margin-bottom:14px;">
                        ${isVi ? "💡 Đang trích xuất chữ ngoại tuyến bằng Windows OCR. Bạn có thể sửa nhanh nghĩa bên dưới hoặc nhập <b>Gemini API Key</b> ở trên để AI tự hiểu ngữ cảnh và dịch toàn bộ từ vựng!" : "💡 Extracted offline via Windows OCR. Edit meanings below or add a Gemini API Key above for full AI vision & auto-translation."}
                      </div>`
                    : ""
                }

                <div class="form-grid-2">
                  <div class="form-group">
                    <label>${isVi ? "Tiêu đề học phần" : "Study set title"}</label>
                    <input class="input" id="ir-title" value="${escapeHtml(imageResult.title)}" />
                  </div>
                  <div class="form-group">
                    <label>${isVi ? "Môn học / Chủ đề" : "Subject"}</label>
                    <select class="select" id="ir-subject">
                      ${SUBJECT_OPTIONS.map((s) => `<option value="${s}" ${imageResult.subject === s ? "selected" : ""}>${s}</option>`).join("")}
                    </select>
                  </div>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; margin:10px 0;">
                  <strong>${isVi ? "Danh sách từ vựng" : "Vocabulary cards"} (${imageResult.cards.length})</strong>
                  <button class="btn btn-outline btn-sm" id="ir-add-row">+ ${isVi ? "Thêm thẻ" : "Add card"}</button>
                </div>

                <div id="ir-cards">
                  ${imageResult.cards
                    .map(
                      (c, i) => `
                    <div class="editor-row" style="padding:10px 12px; margin-bottom:8px;">
                      <div style="display:grid; grid-template-columns:1fr 1.3fr auto; gap:10px; align-items:center;">
                        <input class="input ir-term" data-idx="${i}" value="${escapeHtml(c.term)}" placeholder="${t("term", lang)}" />
                        <input class="input ir-def" data-idx="${i}" value="${escapeHtml(c.definition)}" placeholder="${t("definition", lang)}" />
                        <button class="btn btn-outline btn-sm ir-del" data-idx="${i}" style="color:var(--danger);">✕</button>
                      </div>
                    </div>`
                    )
                    .join("")}
                </div>

                <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:16px;">
                  <button class="btn btn-success btn-lg" id="ir-save-set">${isVi ? "Lưu thành Học phần mới & Học ngay →" : "Save & Study Set →"}</button>
                </div>
              </div>`
            : ""
        }`
      }
    `;

    main.querySelector("#mn-tab-text").onclick = () => {
      activeTab = "text";
      draw();
    };
    main.querySelector("#mn-tab-image").onclick = () => {
      activeTab = "image";
      draw();
    };

    if (activeTab === "text") {
      main.querySelector("#mn-sample").addEventListener("click", () => {
        main.querySelector("#mn-input").value = `Algorithm: Tập hợp các bước hữu hạn để giải quyết một bài toán
Big-O Notation - Ký hiệu đánh giá độ phức tạp thời gian hoặc không gian của thuật toán
Binary Search: Thuật toán tìm kiếm nhị phân trên mảng đã sắp xếp với độ phức tạp O(log n)
Recursion là kỹ thuật hàm tự gọi lại chính nó để giải bài toán con nhỏ hơn
Stack - Cấu trúc dữ liệu hoạt động theo nguyên tắc LIFO (Vào sau ra trước)`;
      });

      main.querySelector("#mn-generate").addEventListener("click", async () => {
        const text = main.querySelector("#mn-input").value;
        if (!text.trim()) return;
        parsedText = await api("/api/magic-notes", { method: "POST", body: JSON.stringify({ text }) });
        draw();
      });

      main.querySelector("#mn-save-set")?.addEventListener("click", async () => {
        if (!parsedText || !parsedText.cards.length) {
          showToast(isVi ? "Không trích xuất được thẻ nào!" : "No cards extracted!");
          return;
        }
        const title = main.querySelector("#mn-title").value.trim() || "Magic Notes Set";
        const created = await api("/api/sets", {
          method: "POST",
          body: JSON.stringify({ title, description: "Tạo từ Magic Notes", subject: "General", cards: parsedText.cards }),
        });
        await bootstrap();
        showToast(isVi ? "Đã tạo học phần từ Magic Notes!" : "Study set created!");
        window.location.hash = `#/set/${created.id}`;
      });
    } else {
      const dz = main.querySelector("#img-dropzone");
      const fileInput = main.querySelector("#img-file-input");
      const loadImgFile = async (file) => {
        if (!file || !file.type.startsWith("image/")) {
          showToast(isVi ? "Vui lòng chọn tệp hình ảnh hợp lệ!" : "Please choose an image file!");
          return;
        }
        imgDataUrl = await readFileAsDataUrl(file);
        imgName = file.name;
        imageResult = null;
        draw();
      };

      dz.addEventListener("click", (e) => {
        if (e.target.closest("#img-clear")) return;
        fileInput.click();
      });
      dz.addEventListener("dragover", (e) => {
        e.preventDefault();
        dz.classList.add("dragover");
      });
      dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
      dz.addEventListener("drop", (e) => {
        e.preventDefault();
        dz.classList.remove("dragover");
        if (e.dataTransfer.files?.[0]) loadImgFile(e.dataTransfer.files[0]);
      });
      fileInput.addEventListener("change", () => {
        if (fileInput.files?.[0]) loadImgFile(fileInput.files[0]);
      });

      main.querySelector("#img-clear")?.addEventListener("click", (e) => {
        e.stopPropagation();
        imgDataUrl = "";
        imgName = "";
        imageResult = null;
        draw();
      });

      main.querySelector("#img-tlang").onchange = (e) => (termLang = e.target.value);
      main.querySelector("#img-dlang").onchange = (e) => (defLang = e.target.value);
      main.querySelector("#img-hint").oninput = (e) => (hintText = e.target.value);
      main.querySelector("#img-apikey").oninput = (e) => (apiKeyInput = e.target.value);
      main.querySelector("#img-save-key").onchange = (e) => (saveKeyChecked = e.target.checked);

      main.querySelector("#img-analyze").addEventListener("click", async () => {
        if (!imgDataUrl || scanning) return;
        scanning = true;
        draw();
        try {
          const res = await api("/api/magic-image", {
            method: "POST",
            body: JSON.stringify({
              image_base64: imgDataUrl,
              term_lang: termLang,
              def_lang: defLang,
              hint: hintText,
              api_key: apiKeyInput.trim(),
              save_key: saveKeyChecked,
            }),
          });
          if (saveKeyChecked && apiKeyInput.trim()) {
            appState.settings.ai_api_key = apiKeyInput.trim();
          }
          imageResult = res;
          if (!imageResult.cards.length) {
            imageResult.cards = [{ term: "", definition: "" }];
            showToast(isVi ? "Không thấy từ vựng rõ ràng trong ảnh — bạn có thể thêm thẻ thủ công." : "No clear text found — add cards manually.");
          }
        } catch (err) {
          showToast(err.message);
        } finally {
          scanning = false;
          draw();
        }
      });

      if (imageResult) {
        main.querySelector("#ir-title").oninput = (e) => (imageResult.title = e.target.value);
        main.querySelector("#ir-subject").onchange = (e) => (imageResult.subject = e.target.value);
        main.querySelectorAll(".ir-term").forEach((inp) => {
          inp.oninput = () => (imageResult.cards[Number(inp.dataset.idx)].term = inp.value);
        });
        main.querySelectorAll(".ir-def").forEach((inp) => {
          inp.oninput = () => (imageResult.cards[Number(inp.dataset.idx)].definition = inp.value);
        });
        main.querySelectorAll(".ir-del").forEach((btn) => {
          btn.onclick = () => {
            imageResult.cards.splice(Number(btn.dataset.idx), 1);
            draw();
          };
        });
        main.querySelector("#ir-add-row").onclick = () => {
          imageResult.cards.push({ term: "", definition: "" });
          draw();
        };
        main.querySelector("#ir-save-set").onclick = async () => {
          const valid = imageResult.cards.filter((c) => c.term.trim() || c.definition.trim());
          if (!valid.length) {
            showToast(isVi ? "Cần ít nhất 1 thẻ có nội dung!" : "Add at least 1 card!");
            return;
          }
          const created = await api("/api/sets", {
            method: "POST",
            body: JSON.stringify({
              title: (imageResult.title || "").trim() || "Học phần từ ảnh",
              description: isVi ? "Tạo tự động từ hình ảnh" : "Generated from image",
              subject: imageResult.subject || "General",
              term_lang: termLang,
              def_lang: defLang,
              cards: valid,
            }),
          });
          await bootstrap();
          showToast(isVi ? "Đã tạo học phần từ hình ảnh!" : "Study set created from image!");
          window.location.hash = `#/set/${created.id}`;
        };
      }
    }
  }

  draw();
  return () => window.removeEventListener("paste", handlePaste);
}

function openImageImportModal(onConfirm) {
  const isVi = (appState.settings.lang || "vi") === "vi";
  let dataUrl = "";
  openModal(
    `
    <div class="modal-head">
      <h2>📷 ${isVi ? "Nhập từ vựng từ hình ảnh" : "Import vocabulary from image"}</h2>
      <button class="icon-btn" id="m-close">✕</button>
    </div>
    <div class="form-group">
      <input type="file" id="m-img-file" accept="image/*" class="input" />
    </div>
    <div id="m-img-preview" style="text-align:center; margin-bottom:12px;"></div>
    <div class="form-group">
      <label>${isVi ? "Gợi ý cho AI (tùy chọn)" : "Hint for AI (optional)"}</label>
      <input class="input" id="m-img-hint" placeholder="${isVi ? "Ví dụ: Trích xuất từ vựng tiếng Anh & nghĩa tiếng Việt" : "Extract terms & meanings"}" />
    </div>
    <div style="display:flex; justify-content:flex-end; gap:10px;">
      <button class="btn btn-outline" id="m-cancel">${isVi ? "Hủy" : "Cancel"}</button>
      <button class="btn btn-primary" id="m-img-go" disabled>${isVi ? "Quét ảnh & Thêm thẻ" : "Scan & Add cards"}</button>
    </div>
    `,
    (root, close) => {
      root.querySelector("#m-close").onclick = close;
      root.querySelector("#m-cancel").onclick = close;
      const fileInp = root.querySelector("#m-img-file");
      const goBtn = root.querySelector("#m-img-go");
      fileInp.onchange = async () => {
        const f = fileInp.files?.[0];
        if (!f) return;
        dataUrl = await readFileAsDataUrl(f);
        root.querySelector("#m-img-preview").innerHTML = `<img src="${dataUrl}" class="image-preview-img" style="max-height:180px;" />`;
        goBtn.disabled = false;
      };
      goBtn.onclick = async () => {
        if (!dataUrl) return;
        goBtn.disabled = true;
        goBtn.textContent = isVi ? "⏳ Đang quét..." : "⏳ Scanning...";
        try {
          const res = await api("/api/magic-image", {
            method: "POST",
            body: JSON.stringify({
              image_base64: dataUrl,
              hint: root.querySelector("#m-img-hint").value,
            }),
          });
          if (!res.cards?.length) {
            showToast(isVi ? "Không tìm thấy thẻ nào trong ảnh!" : "No cards detected!");
            goBtn.disabled = false;
            goBtn.textContent = isVi ? "Quét ảnh & Thêm thẻ" : "Scan & Add cards";
            return;
          }
          onConfirm(res.cards);
          close();
          showToast(isVi ? `Đã thêm ${res.cards.length} thẻ từ ảnh!` : `Added ${res.cards.length} cards!`);
        } catch (err) {
          showToast(err.message);
          goBtn.disabled = false;
          goBtn.textContent = isVi ? "Quét ảnh & Thêm thẻ" : "Scan & Add cards";
        }
      };
    }
  );
}

/* ==========================================================================
   Modals (Import, Create Folder, Create Class, Settings)
   ========================================================================== */

function openModal(html, onBind) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `<div class="modal-card">${html}</div>`;
  root.classList.remove("hidden");
  const close = () => {
    root.classList.add("hidden");
    root.innerHTML = "";
  };
  root.onclick = (e) => {
    if (e.target === root) close();
  };
  onBind(root, close);
}

function openImportModal(onConfirm) {
  const isVi = (appState.settings.lang || "vi") === "vi";
  openModal(
    `
    <div class="modal-head">
      <h2>📥 ${isVi ? "Nhập dữ liệu hàng loạt" : "Bulk Import"}</h2>
      <button class="icon-btn" id="m-close">✕</button>
    </div>
    <p style="font-size:0.88rem; color:var(--text-muted); margin-top:0;">
      ${isVi ? "Dán dữ liệu từ Word, Excel, Google Docs hoặc Quizlet." : "Paste data from Word, Excel, Google Docs, or Quizlet."}
    </p>
    <textarea class="textarea" id="imp-raw" rows="7" placeholder="Apple\tQuả táo&#10;Banana\tQuả chuối"></textarea>
    <div class="form-grid-2" style="margin-top:12px;">
      <div class="form-group">
        <label>${isVi ? "Ngăn cách Thuật ngữ & Định nghĩa" : "Between Term & Definition"}</label>
        <select class="select" id="imp-tsep">
          <option value="\\t">Tab (Excel / Quizlet)</option>
          <option value=" - ">Dấu gạch ngang ( - )</option>
          <option value=": ">Dấu hai chấm (: )</option>
          <option value=",">Dấu phẩy (,)</option>
        </select>
      </div>
      <div class="form-group">
        <label>${isVi ? "Ngăn cách giữa các thẻ" : "Between Cards"}</label>
        <select class="select" id="imp-csep">
          <option value="\\n">${isVi ? "Xuống dòng" : "New line"}</option>
          <option value=";">Dấu chấm phẩy (;)</option>
        </select>
      </div>
    </div>
    <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:12px;">
      <button class="btn btn-outline" id="m-cancel">${isVi ? "Hủy" : "Cancel"}</button>
      <button class="btn btn-primary" id="imp-ok">${isVi ? "Nhập thẻ" : "Import cards"}</button>
    </div>
    `,
    (root, close) => {
      root.querySelector("#m-close").onclick = close;
      root.querySelector("#m-cancel").onclick = close;
      root.querySelector("#imp-ok").onclick = () => {
        const raw = root.querySelector("#imp-raw").value;
        const tSep = root.querySelector("#imp-tsep").value;
        const cSep = root.querySelector("#imp-csep").value;
        const cards = parseBulkText(raw, tSep, cSep);
        if (!cards.length) {
          showToast(isVi ? "Không tìm thấy thẻ hợp lệ!" : "No valid cards found!");
          return;
        }
        onConfirm(cards);
        close();
      };
    }
  );
}

function openCreateFolderModal() {
  const isVi = (appState.settings.lang || "vi") === "vi";
  openModal(
    `
    <div class="modal-head"><h2>📁 ${isVi ? "Tạo thư mục mới" : "Create folder"}</h2><button class="icon-btn" id="m-close">✕</button></div>
    <div class="form-group"><label>${isVi ? "Tên thư mục" : "Folder name"}</label><input class="input" id="f-name" /></div>
    <div class="form-group"><label>${isVi ? "Mô tả" : "Description"}</label><input class="input" id="f-desc" /></div>
    <div class="form-group"><label>${isVi ? "Màu sắc" : "Color"}</label><input type="color" id="f-color" value="#4255FF" /></div>
    <div style="display:flex; justify-content:flex-end; gap:10px;">
      <button class="btn btn-outline" id="m-cancel">${isVi ? "Hủy" : "Cancel"}</button>
      <button class="btn btn-primary" id="f-save">${isVi ? "Tạo thư mục" : "Create"}</button>
    </div>
    `,
    (root, close) => {
      root.querySelector("#m-close").onclick = close;
      root.querySelector("#m-cancel").onclick = close;
      root.querySelector("#f-save").onclick = async () => {
        const name = root.querySelector("#f-name").value.trim();
        if (!name) return;
        const created = await api("/api/folders", {
          method: "POST",
          body: JSON.stringify({ name, description: root.querySelector("#f-desc").value, color: root.querySelector("#f-color").value }),
        });
        await bootstrap();
        close();
        window.location.hash = `#/folder/${created.id}`;
      };
    }
  );
}

function openCreateClassModal() {
  const isVi = (appState.settings.lang || "vi") === "vi";
  openModal(
    `
    <div class="modal-head"><h2>🎓 ${isVi ? "Tạo lớp học mới" : "Create class"}</h2><button class="icon-btn" id="m-close">✕</button></div>
    <div class="form-group"><label>${isVi ? "Tên lớp học" : "Class name"}</label><input class="input" id="c-name" /></div>
    <div class="form-group"><label>${isVi ? "Trường / Tổ chức" : "School"}</label><input class="input" id="c-school" value="Quiz Academy" /></div>
    <div class="form-group"><label>${isVi ? "Mô tả" : "Description"}</label><input class="input" id="c-desc" /></div>
    <div style="display:flex; justify-content:flex-end; gap:10px;">
      <button class="btn btn-outline" id="m-cancel">${isVi ? "Hủy" : "Cancel"}</button>
      <button class="btn btn-primary" id="c-save">${isVi ? "Tạo lớp" : "Create"}</button>
    </div>
    `,
    (root, close) => {
      root.querySelector("#m-close").onclick = close;
      root.querySelector("#m-cancel").onclick = close;
      root.querySelector("#c-save").onclick = async () => {
        const name = root.querySelector("#c-name").value.trim();
        if (!name) return;
        const created = await api("/api/classes", {
          method: "POST",
          body: JSON.stringify({ name, school: root.querySelector("#c-school").value, description: root.querySelector("#c-desc").value }),
        });
        await bootstrap();
        close();
        window.location.hash = `#/class/${created.id}`;
      };
    }
  );
}

function openSettingsModal() {
  const s = appState.settings;
  const isVi = (s.lang || "vi") === "vi";
  openModal(
    `
    <div class="modal-head"><h2>⚙ ${t("settings", s.lang)}</h2><button class="icon-btn" id="m-close">✕</button></div>
    <div class="form-group"><label>${isVi ? "Tên hiển thị của bạn" : "Display name"}</label><input class="input" id="st-name" value="${escapeHtml(s.user_name || "Bạn")}" /></div>
    <div class="form-grid-2">
      <div class="form-group">
        <label>${isVi ? "Ngôn ngữ giao diện" : "Interface language"}</label>
        <select class="select" id="st-lang">
          <option value="vi" ${s.lang === "vi" ? "selected" : ""}>Tiếng Việt</option>
          <option value="en" ${s.lang === "en" ? "selected" : ""}>English</option>
        </select>
      </div>
      <div class="form-group">
        <label>${isVi ? "Mục tiêu thẻ mỗi ngày" : "Daily card goal"}</label>
        <input class="input" type="number" id="st-goal" min="5" max="200" value="${escapeHtml(s.daily_goal || "20")}" />
      </div>
    </div>
    <div class="form-group">
      <label>${isVi ? "Tốc độ đọc âm thanh (TTS)" : "Speech speed"}: <span id="st-rate-lbl">${s.tts_rate || "1.0"}x</span></label>
      <input type="range" id="st-rate" min="0.6" max="1.5" step="0.1" value="${s.tts_rate || "1.0"}" />
    </div>
    <div class="form-group">
      <label>${isVi ? "Gemini API Key (Tùy chọn cho Q-Tutor AI & Quét ảnh)" : "Gemini API Key (Optional for Q-Tutor & Image Scan)"}</label>
      <input class="input" type="password" id="st-key" value="${escapeHtml(s.ai_api_key || "")}" placeholder="AIza..." />
    </div>
    ${
      isBrowserStorageMode()
        ? `<div class="form-group" style="padding:12px; border-radius:10px; background:var(--bg); border:1px solid var(--border);">
            <label style="margin-bottom:6px;">💾 ${isVi ? "Sao lưu & Khôi phục dữ liệu trình duyệt" : "Browser Data Backup & Restore"}</label>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-sm" id="st-export-db">⬇ ${isVi ? "Tải bản sao lưu (.json)" : "Download backup (.json)"}</button>
              <button type="button" class="btn btn-outline btn-sm" id="st-import-db">⬆ ${isVi ? "Khôi phục từ tệp" : "Restore from file"}</button>
              <input type="file" id="st-import-file" accept=".json,application/json" class="hidden" />
            </div>
          </div>`
        : ""
    }
    <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:14px;">
      <button class="btn btn-outline" id="m-cancel">${t("cancel", s.lang)}</button>
      <button class="btn btn-primary" id="st-save">${t("save", s.lang)}</button>
    </div>
    `,
    (root, close) => {
      root.querySelector("#m-close").onclick = close;
      root.querySelector("#m-cancel").onclick = close;
      const rInp = root.querySelector("#st-rate");
      rInp.oninput = () => (root.querySelector("#st-rate-lbl").textContent = `${rInp.value}x`);
      root.querySelector("#st-export-db")?.addEventListener("click", () => {
        const blob = new Blob([exportFullBackup()], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `quiz-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      });
      const impFile = root.querySelector("#st-import-file");
      root.querySelector("#st-import-db")?.addEventListener("click", () => impFile?.click());
      impFile?.addEventListener("change", async () => {
        const f = impFile.files?.[0];
        if (!f) return;
        try {
          const text = await f.text();
          importFullBackup(text);
          await bootstrap();
          close();
          showToast(isVi ? "Đã khôi phục dữ liệu thành công!" : "Backup restored!");
        } catch (err) {
          showToast(err.message);
        }
      });
      root.querySelector("#st-save").onclick = async () => {
        const updated = await api("/api/settings", {
          method: "PUT",
          body: JSON.stringify({
            user_name: root.querySelector("#st-name").value.trim() || "Bạn",
            lang: root.querySelector("#st-lang").value,
            daily_goal: root.querySelector("#st-goal").value,
            tts_rate: rInp.value,
            ai_api_key: root.querySelector("#st-key").value.trim(),
          }),
        });
        appState.settings = updated;
        applyThemeAndLang();
        updateGlobalHud();
        close();
        route();
        showToast(updated.lang === "vi" ? "Đã lưu cài đặt!" : "Settings saved!");
      };
    }
  );
}

/* ==========================================================================
   Global Event Wiring
   ========================================================================== */

function initGlobalListeners() {
  window.addEventListener("hashchange", route);

  // Mobile sidebar
  document.getElementById("btn-toggle-sidebar")?.addEventListener("click", () => {
    document.getElementById("sidebar")?.classList.toggle("open");
  });

  // Create dropdown
  const btnCreate = document.getElementById("btn-create-menu");
  const dd = document.getElementById("create-dropdown");
  btnCreate?.addEventListener("click", (e) => {
    e.stopPropagation();
    dd.classList.toggle("hidden");
  });
  document.addEventListener("click", () => dd?.classList.add("hidden"));
  dd?.querySelectorAll(".dropdown-item").forEach((item) => {
    item.addEventListener("click", () => {
      dd.classList.add("hidden");
      const act = item.dataset.action;
      if (act === "new-set") window.location.hash = "#/create";
      else if (act === "magic-notes") window.location.hash = "#/magic-notes";
      else if (act === "scan-image") window.location.hash = "#/scan-image";
      else if (act === "new-folder") openCreateFolderModal();
      else if (act === "new-class") openCreateClassModal();
    });
  });

  document.getElementById("sidebar-add-folder")?.addEventListener("click", openCreateFolderModal);
  document.getElementById("sidebar-add-class")?.addEventListener("click", openCreateClassModal);
  document.getElementById("btn-open-settings")?.addEventListener("click", openSettingsModal);

  // Theme toggle
  document.getElementById("btn-theme-toggle")?.addEventListener("click", async () => {
    const next = appState.settings.theme === "dark" ? "light" : "dark";
    appState.settings = await api("/api/settings", { method: "PUT", body: JSON.stringify({ theme: next }) });
    applyThemeAndLang();
  });

  // Language toggle
  document.getElementById("btn-lang-toggle")?.addEventListener("click", async () => {
    const next = appState.settings.lang === "vi" ? "en" : "vi";
    appState.settings = await api("/api/settings", { method: "PUT", body: JSON.stringify({ lang: next }) });
    applyThemeAndLang();
    route();
  });

  // Global search
  const searchInp = document.getElementById("global-search-input");
  searchInp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && searchInp.value.trim()) {
      window.location.hash = `#/search?q=${encodeURIComponent(searchInp.value.trim())}`;
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "/" && e.target.tagName !== "INPUT" && e.target.tagName !== "TEXTAREA") {
      e.preventDefault();
      searchInp?.focus();
    }
  });
}

initGlobalListeners();
bootstrap().catch((err) => {
  document.getElementById("main-content").innerHTML = `<div class="editor-card">Failed to load Quiz: ${escapeHtml(err.message)}</div>`;
});
