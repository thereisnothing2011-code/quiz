import { api, escapeHtml, isAnswerCorrect, pickDistractors, shuffle, speak, showToast } from "../utils.js";

export function renderLearnMode(container, setData, ctx) {
  const { settings, onActivity, onExit } = ctx;
  const isVi = (settings.lang || "vi") === "vi";

  let answerWith = "definition"; // 'definition' | 'term'
  let enableMC = true;
  let enableWritten = true;
  let starredOnly = false;
  let showOptions = false;

  // Working mastery state cloned from cards
  let pool = [];
  let roundQueue = [];
  let roundSize = 7;
  let roundIndex = 0;
  let currentQ = null;
  let feedback = null; // null | { correct, userVal, expected, card }
  let roundStats = { correct: 0, wrong: 0 };
  let stage = "study"; // 'study' | 'checkpoint' | 'complete'

  function initPool() {
    let base = starredOnly ? setData.cards.filter((c) => c.is_starred) : [...setData.cards];
    if (!base.length) base = [...setData.cards];
    pool = base.map((c) => ({ ...c, sessionMastery: c.mastery_level || 0 }));
    startNextRound();
  }

  function startNextRound() {
    const remaining = pool.filter((c) => c.sessionMastery < 3);
    if (remaining.length === 0) {
      stage = "complete";
      onActivity("learn", pool.length, 100);
      render();
      return;
    }
    // Prioritize lowest mastery first
    remaining.sort((a, b) => a.sessionMastery - b.sessionMastery);
    roundQueue = shuffle(remaining.slice(0, roundSize));
    roundIndex = 0;
    roundStats = { correct: 0, wrong: 0 };
    stage = "study";
    buildQuestion();
    render();
  }

  function buildQuestion() {
    feedback = null;
    const card = roundQueue[roundIndex];
    if (!card) {
      stage = "checkpoint";
      const total = roundStats.correct + roundStats.wrong;
      onActivity("learn", total, total ? Math.round((roundStats.correct / total) * 100) : 100);
      render();
      return;
    }

    const promptField = answerWith === "definition" ? "term" : "definition";
    const answerField = answerWith;

    // Adaptive type: level 0 -> MC (if enabled), level 1+ -> Written (if enabled) or MC
    let qType = "mc";
    if (enableWritten && (!enableMC || card.sessionMastery >= 1)) {
      qType = "written";
    }
    if (qType === "mc" && setData.cards.length < 2) {
      qType = "written";
    }

    if (qType === "mc") {
      const distractors = pickDistractors(setData.cards, card, answerField, 3);
      const options = shuffle([card[answerField], ...distractors]);
      currentQ = { type: "mc", card, prompt: card[promptField], expected: card[answerField], options };
    } else {
      currentQ = { type: "written", card, prompt: card[promptField], expected: card[answerField] };
    }
  }

  async function submitAnswer(userVal) {
    if (feedback) return;
    const correct =
      currentQ.type === "mc"
        ? userVal === currentQ.expected
        : isAnswerCorrect(userVal, currentQ.expected);

    const card = currentQ.card;
    if (correct) {
      roundStats.correct++;
      // Jump 2 levels if written, +1 if MC (so user reaches mastery smoothly)
      card.sessionMastery = Math.min(3, card.sessionMastery + (currentQ.type === "written" ? 2 : 1));
    } else {
      roundStats.wrong++;
      card.sessionMastery = Math.max(0, card.sessionMastery - 1);
      // Re-queue missed card later in this round
      roundQueue.push(card);
    }

    feedback = { correct, userVal, expected: currentQ.expected, card };

    api("/api/cards/progress", {
      method: "POST",
      body: JSON.stringify({
        updates: [{ card_id: card.id, mastery_level: card.sessionMastery, correct }],
      }),
    }).catch(() => {});

    render();
  }

  function overrideCorrect() {
    if (!feedback || feedback.correct) return;
    const card = feedback.card;
    roundStats.wrong = Math.max(0, roundStats.wrong - 1);
    roundStats.correct++;
    card.sessionMastery = Math.min(3, card.sessionMastery + 2);
    feedback.correct = true;
    api("/api/cards/progress", {
      method: "POST",
      body: JSON.stringify({
        updates: [{ card_id: card.id, mastery_level: card.sessionMastery, correct: true }],
      }),
    }).catch(() => {});
    render();
  }

  function nextQuestion() {
    roundIndex++;
    buildQuestion();
    render();
  }

  function render() {
    const masteredCount = pool.filter((c) => c.sessionMastery >= 3).length;
    const pct = Math.round((masteredCount / pool.length) * 100);

    if (stage === "complete") {
      container.innerHTML = `
        <div class="study-container">
          <div class="question-card" style="text-align:center; padding:38px 24px;">
            <div style="font-size:3.2rem; margin-bottom:10px;">🏆</div>
            <h2>${isVi ? "Xuất sắc! Bạn đã thông thạo toàn bộ học phần!" : "Amazing! You mastered every term!"}</h2>
            <p style="color:var(--text-muted); margin-bottom:24px;">
              ${pool.length} / ${pool.length} ${isVi ? "thẻ đã đạt cấp độ Thành thạo." : "cards reached Mastered status."}
            </p>
            <div style="display:flex; justify-content:center; gap:12px; flex-wrap:wrap;">
              <button class="btn btn-primary btn-lg" id="learn-reset-all">${isVi ? "Đặt lại & học lại" : "Reset & study again"}</button>
              <button class="btn btn-outline btn-lg" id="learn-exit">${isVi ? "Quay lại học phần" : "Back to set"}</button>
            </div>
          </div>
        </div>
      `;
      container.querySelector("#learn-reset-all").addEventListener("click", async () => {
        await api(`/api/sets/${setData.id}/reset-progress`, { method: "POST" });
        setData.cards.forEach((c) => (c.mastery_level = 0));
        initPool();
      });
      container.querySelector("#learn-exit").addEventListener("click", onExit);
      return;
    }

    if (stage === "checkpoint") {
      container.innerHTML = `
        <div class="study-container">
          <div class="question-card" style="text-align:center; padding:34px 24px;">
            <div style="font-size:2.6rem; margin-bottom:8px;">🎯</div>
            <h2>${isVi ? "Hoàn thành vòng học!" : "Round complete!"}</h2>
            <p style="color:var(--text-muted); margin-bottom:16px;">
              ${isVi ? `Đúng: <b>${roundStats.correct}</b> • Sai: <b>${roundStats.wrong}</b>` : `Correct: <b>${roundStats.correct}</b> • Missed: <b>${roundStats.wrong}</b>`}
            </p>
            <div class="progress-track" style="max-width:420px; margin:0 auto 10px;">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
            <div style="font-size:0.9rem; color:var(--text-muted); margin-bottom:24px;">
              ${masteredCount} / ${pool.length} ${isVi ? "thuật ngữ đã thành thạo" : "terms mastered"} (${pct}%)
            </div>
            <button class="btn btn-primary btn-lg" id="learn-next-round">${isVi ? "Tiếp tục vòng mới →" : "Continue to next round →"}</button>
          </div>
        </div>
      `;
      container.querySelector("#learn-next-round").addEventListener("click", startNextRound);
      return;
    }

    const promptLang = answerWith === "definition" ? setData.term_lang : setData.def_lang;

    container.innerHTML = `
      <div class="study-container">
        <div class="study-topbar">
          <button class="btn btn-outline btn-sm" id="learn-exit">${isVi ? "← Quay lại" : "← Back"}</button>
          <div style="font-weight:700;">
            🧠 ${isVi ? "Chế độ Học" : "Learn"} • ${masteredCount}/${pool.length} ${isVi ? "thành thạo" : "mastered"}
          </div>
          <button class="btn btn-outline btn-sm" id="learn-opts-btn">⚙ ${isVi ? "Tùy chọn" : "Options"}</button>
        </div>

        ${
          showOptions
            ? `<div class="editor-card" style="margin-bottom:16px;">
                <div class="form-grid-2">
                  <div class="form-group">
                    <label>${isVi ? "Trả lời bằng" : "Answer with"}</label>
                    <select class="select" id="opt-answer-with">
                      <option value="definition" ${answerWith === "definition" ? "selected" : ""}>${isVi ? "Định nghĩa" : "Definition"}</option>
                      <option value="term" ${answerWith === "term" ? "selected" : ""}>${isVi ? "Thuật ngữ" : "Term"}</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label>${isVi ? "Dạng câu hỏi" : "Question types"}</label>
                    <div style="display:flex; gap:14px; padding-top:8px;">
                      <label><input type="checkbox" id="opt-mc" ${enableMC ? "checked" : ""}/> ${isVi ? "Trắc nghiệm" : "Multiple choice"}</label>
                      <label><input type="checkbox" id="opt-wr" ${enableWritten ? "checked" : ""}/> ${isVi ? "Tự luận" : "Written"}</label>
                    </div>
                  </div>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <label><input type="checkbox" id="opt-star" ${starredOnly ? "checked" : ""}/> ★ ${isVi ? "Chỉ học thẻ gắn sao" : "Starred cards only"}</label>
                  <button class="btn btn-primary btn-sm" id="opt-apply">${isVi ? "Áp dụng" : "Apply"}</button>
                </div>
              </div>`
            : ""
        }

        <div class="progress-track" style="margin-bottom:18px;">
          <div class="progress-fill" style="width:${Math.round(((roundIndex + (feedback ? 1 : 0)) / Math.max(1, roundQueue.length)) * 100)}%"></div>
        </div>

        <div class="question-card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <span class="q-label" style="margin:0;">
              ${currentQ.type === "mc" ? (isVi ? "Chọn đáp án đúng" : "Choose matching term") : (isVi ? "Nhập câu trả lời" : "Type your answer")}
            </span>
            <button class="icon-btn" id="learn-speak" title="Phát âm">🔊</button>
          </div>
          <div class="q-prompt">${escapeHtml(currentQ.prompt)}</div>

          ${
            currentQ.type === "mc"
              ? `<div class="mc-options">
                  ${currentQ.options
                    .map((opt, idx) => {
                      let cls = "mc-option";
                      if (feedback) {
                        if (opt === currentQ.expected) cls += " correct";
                        else if (opt === feedback.userVal) cls += " wrong";
                      }
                      return `<button class="${cls}" data-opt="${idx}" ${feedback ? "disabled" : ""}>
                        <span class="mc-num">${idx + 1}</span>
                        <span>${escapeHtml(opt)}</span>
                      </button>`;
                    })
                    .join("")}
                </div>`
              : `<form id="learn-written-form" style="display:flex; gap:10px; flex-wrap:wrap;">
                  <input class="input" id="learn-written-input" autocomplete="off"
                    placeholder="${isVi ? "Nhập câu trả lời của bạn..." : "Type your answer..."}"
                    value="${feedback ? escapeHtml(feedback.userVal) : ""}" ${feedback ? "disabled" : ""} />
                  ${
                    !feedback
                      ? `<button type="submit" class="btn btn-primary">${isVi ? "Kiểm tra" : "Check"}</button>
                         <button type="button" class="btn btn-outline" id="learn-dont-know">${isVi ? "Không biết" : "Don't know"}</button>`
                      : ""
                  }
                </form>`
          }

          ${
            feedback
              ? `<div class="feedback-banner ${feedback.correct ? "ok" : "bad"}">
                  <div>
                    <strong>${feedback.correct ? (isVi ? "✓ Chính xác!" : "✓ Correct!") : (isVi ? "✕ Chưa đúng" : "✕ Not quite")}</strong>
                    ${!feedback.correct ? `<div style="margin-top:4px;">${isVi ? "Đáp án đúng:" : "Correct answer:"} <b>${escapeHtml(feedback.expected)}</b></div>` : ""}
                  </div>
                  <div style="display:flex; gap:8px;">
                    ${!feedback.correct ? `<button class="btn btn-outline btn-sm" id="learn-override">${isVi ? "Tôi đã trả lời đúng" : "Override: I was right"}</button>` : ""}
                    <button class="btn btn-primary btn-sm" id="learn-continue">${isVi ? "Tiếp tục →" : "Continue →"}</button>
                  </div>
                </div>`
              : ""
          }
        </div>
      </div>
    `;

    container.querySelector("#learn-exit").addEventListener("click", onExit);
    container.querySelector("#learn-speak").addEventListener("click", () => speak(currentQ.prompt, promptLang, settings.tts_rate));
    container.querySelector("#learn-opts-btn").addEventListener("click", () => {
      showOptions = !showOptions;
      render();
    });

    if (showOptions) {
      container.querySelector("#opt-apply").addEventListener("click", () => {
        answerWith = container.querySelector("#opt-answer-with").value;
        enableMC = container.querySelector("#opt-mc").checked;
        enableWritten = container.querySelector("#opt-wr").checked;
        if (!enableMC && !enableWritten) enableMC = true;
        const wantStar = container.querySelector("#opt-star").checked;
        if (wantStar && !setData.cards.some((c) => c.is_starred)) {
          showToast(isVi ? "Không có thẻ gắn sao nào!" : "No starred cards!");
          starredOnly = false;
        } else {
          starredOnly = wantStar;
        }
        showOptions = false;
        initPool();
      });
    }

    container.querySelectorAll(".mc-option").forEach((btn) => {
      btn.addEventListener("click", () => submitAnswer(currentQ.options[Number(btn.dataset.opt)]));
    });

    const form = container.querySelector("#learn-written-form");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        submitAnswer(container.querySelector("#learn-written-input").value);
      });
      container.querySelector("#learn-dont-know")?.addEventListener("click", () => submitAnswer(""));
      if (!feedback) container.querySelector("#learn-written-input")?.focus();
    }

    container.querySelector("#learn-override")?.addEventListener("click", overrideCorrect);
    container.querySelector("#learn-continue")?.addEventListener("click", nextQuestion);
  }

  initPool();
  return () => {};
}
