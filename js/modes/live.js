import { api, escapeHtml, pickDistractors, shuffle } from "../utils.js";

export async function renderLivePage(container, ctx) {
  const { state, settings, onActivity } = ctx;
  const isVi = (settings.lang || "vi") === "vi";

  let stage = "lobby"; // 'lobby' | 'play' | 'podium'
  let selectedSetId = state.study_sets[0]?.id || null;
  let teamCount = 2; // 1 = solo, 2..4 = teams
  let teamNames = ["Đội Sư Tử 🦁", "Đội Đại Bàng 🦅", "Đội Cá Mập 🦈", "Đội Phượng Hoàng 🔥"];
  let activeSet = null;
  let questions = [];
  let qIndex = 0;
  let currentTeam = 0;
  let scores = [];
  let streaks = [];
  let timerLeft = 15;
  let intervalId = null;

  async function startLive() {
    if (!selectedSetId) return;
    activeSet = await api(`/api/sets/${selectedSetId}`);
    if (!activeSet.cards.length) return;

    const totalQ = Math.min(12, activeSet.cards.length * Math.max(1, teamCount));
    const pool = [];
    while (pool.length < totalQ) {
      pool.push(...shuffle(activeSet.cards));
    }
    questions = pool.slice(0, totalQ).map((c) => {
      const dist = pickDistractors(activeSet.cards, c, "definition", 3);
      return {
        card: c,
        prompt: c.term,
        expected: c.definition,
        options: shuffle([c.definition, ...dist]),
      };
    });

    qIndex = 0;
    currentTeam = 0;
    scores = Array(teamCount).fill(0);
    streaks = Array(teamCount).fill(0);
    stage = "play";
    startQuestionTimer();
    render();
  }

  function startQuestionTimer() {
    if (intervalId) clearInterval(intervalId);
    timerLeft = 15;
    intervalId = setInterval(() => {
      timerLeft--;
      const el = container.querySelector("#live-timer");
      if (el) el.textContent = `${timerLeft}s`;
      if (timerLeft <= 0) {
        answerQuestion(null);
      }
    }, 1000);
  }

  function answerQuestion(chosen) {
    if (intervalId) clearInterval(intervalId);
    const q = questions[qIndex];
    if (chosen && chosen === q.expected) {
      streaks[currentTeam]++;
      scores[currentTeam] += 100 + timerLeft * 10 + streaks[currentTeam] * 25;
    } else {
      streaks[currentTeam] = 0;
    }

    qIndex++;
    if (qIndex >= questions.length) {
      stage = "podium";
      onActivity("live", questions.length, 100);
      render();
      return;
    }
    currentTeam = (currentTeam + 1) % teamCount;
    startQuestionTimer();
    render();
  }

  function render() {
    if (stage === "lobby") {
      container.innerHTML = `
        <div class="study-container">
          <div class="page-header">
            <div>
              <h1 class="page-title">⚡ Quiz Live</h1>
              <p class="page-sub">${isVi ? "Thi đấu tốc độ theo đội hoặc cá nhân trên cùng màn hình!" : "Fast-paced solo or team competition right on your screen!"}</p>
            </div>
          </div>

          <div class="question-card">
            <div class="form-group">
              <label>${isVi ? "Chọn học phần thi đấu" : "Select study set"}</label>
              <select class="select" id="live-set-sel">
                ${state.study_sets
                  .map(
                    (s) =>
                      `<option value="${s.id}" ${s.id === selectedSetId ? "selected" : ""}>${escapeHtml(s.title)} (${s.card_count} ${isVi ? "thẻ" : "cards"})</option>`
                  )
                  .join("")}
              </select>
            </div>

            <div class="form-group">
              <label>${isVi ? "Chế độ chơi" : "Game mode"}</label>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:10px;">
                ${[1, 2, 3, 4]
                  .map(
                    (n) => `
                  <button type="button" class="mc-option ${teamCount === n ? "selected" : ""}" data-teams="${n}">
                    ${n === 1 ? (isVi ? "👤 Chơi đơn" : "👤 Solo") : `👥 ${n} ${isVi ? "Đội" : "Teams"}`}
                  </button>`
                  )
                  .join("")}
              </div>
            </div>

            <div style="margin-top:20px; display:flex; justify-content:flex-end;">
              <button class="btn btn-primary btn-lg" id="live-start">${isVi ? "Bắt đầu Quiz Live ⚡" : "Start Quiz Live ⚡"}</button>
            </div>
          </div>
        </div>
      `;

      container.querySelector("#live-set-sel").addEventListener("change", (e) => {
        selectedSetId = Number(e.target.value);
      });
      container.querySelectorAll("[data-teams]").forEach((btn) => {
        btn.addEventListener("click", () => {
          teamCount = Number(btn.dataset.teams);
          render();
        });
      });
      container.querySelector("#live-start").addEventListener("click", startLive);
      return;
    }

    if (stage === "podium") {
      const ranking = scores
        .map((sc, i) => ({ name: teamCount === 1 ? settings.user_name || "Bạn" : teamNames[i], score: sc }))
        .sort((a, b) => b.score - a.score);

      container.innerHTML = `
        <div class="study-container">
          <div class="question-card" style="text-align:center; padding:36px 24px;">
            <div style="font-size:3.2rem;">🏆</div>
            <h2>${isVi ? "Bảng xếp hạng Quiz Live!" : "Quiz Live Podium!"}</h2>
            <div style="max-width:440px; margin:20px auto; text-align:left;">
              ${ranking
                .map(
                  (r, i) => `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:12px 16px; margin-bottom:8px; border-radius:12px; background:var(--surface-2); font-weight:700;">
                  <span>${i === 0 ? "🥇" : i === 1 ? "🥈" : "🥉"} ${escapeHtml(r.name)}</span>
                  <span style="color:var(--primary);">${r.score} pts</span>
                </div>`
                )
                .join("")}
            </div>
            <button class="btn btn-primary btn-lg" id="live-again">${isVi ? "Chơi ván mới" : "Play again"}</button>
          </div>
        </div>
      `;
      container.querySelector("#live-again").addEventListener("click", () => {
        stage = "lobby";
        render();
      });
      return;
    }

    const q = questions[qIndex];
    const activeName = teamCount === 1 ? settings.user_name || "Bạn" : teamNames[currentTeam];

    container.innerHTML = `
      <div class="study-container">
        <div class="match-hud">
          <div>
            <strong>${isVi ? "Lượt:" : "Turn:"}</strong>
            <span class="pill pill-primary" style="font-size:0.9rem;">${escapeHtml(activeName)}</span>
          </div>
          <div>${isVi ? "Câu" : "Q"} ${qIndex + 1} / ${questions.length}</div>
          <div class="match-timer" id="live-timer">${timerLeft}s</div>
        </div>

        <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:16px;">
          ${scores
            .map(
              (sc, i) => `
            <div class="pill ${i === currentTeam ? "pill-primary" : ""}" style="padding:6px 14px; font-size:0.86rem;">
              ${teamCount === 1 ? escapeHtml(settings.user_name || "Bạn") : teamNames[i]}: <b>${sc}</b>
            </div>`
            )
            .join("")}
        </div>

        <div class="question-card">
          <div class="q-prompt">${escapeHtml(q.prompt)}</div>
          <div class="mc-options">
            ${q.options
              .map(
                (opt, i) => `
              <button class="mc-option live-opt" data-idx="${i}">
                <span class="mc-num">${i + 1}</span>
                <span>${escapeHtml(opt)}</span>
              </button>`
              )
              .join("")}
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll(".live-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        answerQuestion(q.options[Number(btn.dataset.idx)]);
      });
    });
  }

  render();
  return () => {
    if (intervalId) clearInterval(intervalId);
  };
}
