import { api, escapeHtml, isAnswerCorrect, pickDistractors, shuffle } from "../utils.js";

export function renderTestMode(container, setData, ctx) {
  const { settings, onActivity, onExit } = ctx;
  const isVi = (settings.lang || "vi") === "vi";

  let config = {
    count: Math.min(20, setData.cards.length),
    tf: true,
    mc: true,
    match: setData.cards.length >= 3,
    written: true,
    answerWith: "definition",
  };

  let stage = "config"; // 'config' | 'exam' | 'results'
  let questions = [];
  let userAnswers = {};
  let graded = [];

  function generateExam(sourceCards) {
    const cards = shuffle(sourceCards).slice(0, Math.max(1, Math.min(config.count, sourceCards.length)));
    const enabledTypes = [];
    if (config.tf) enabledTypes.push("tf");
    if (config.mc) enabledTypes.push("mc");
    if (config.written) enabledTypes.push("written");
    if (enabledTypes.length === 0) enabledTypes.push("mc");

    const promptField = config.answerWith === "definition" ? "term" : "definition";
    const ansField = config.answerWith;
    const built = [];

    // Optional matching block using up to 4 cards
    let remaining = [...cards];
    if (config.match && remaining.length >= 3) {
      const matchCards = remaining.splice(0, Math.min(4, remaining.length));
      built.push({
        id: "q_match",
        type: "match",
        cards: matchCards,
        prompts: matchCards.map((c) => ({ id: c.id, text: c[promptField] })),
        choices: shuffle(matchCards.map((c) => c[ansField])),
        expectedMap: Object.fromEntries(matchCards.map((c) => [c.id, c[ansField]])),
      });
    }

    remaining.forEach((card, idx) => {
      const qType = enabledTypes[idx % enabledTypes.length];
      if (qType === "tf" && setData.cards.length >= 2) {
        const isTrue = Math.random() >= 0.45;
        const shown = isTrue
          ? card[ansField]
          : pickDistractors(setData.cards, card, ansField, 1)[0] || card[ansField];
        built.push({
          id: `q_${card.id}_${idx}`,
          type: "tf",
          card,
          prompt: card[promptField],
          shownAnswer: shown,
          expected: shown === card[ansField] ? "true" : "false",
        });
      } else if (qType === "mc" && setData.cards.length >= 2) {
        const dist = pickDistractors(setData.cards, card, ansField, 3);
        built.push({
          id: `q_${card.id}_${idx}`,
          type: "mc",
          card,
          prompt: card[promptField],
          expected: card[ansField],
          options: shuffle([card[ansField], ...dist]),
        });
      } else {
        built.push({
          id: `q_${card.id}_${idx}`,
          type: "written",
          card,
          prompt: card[promptField],
          expected: card[ansField],
        });
      }
    });

    questions = built;
    userAnswers = {};
    graded = [];
    stage = "exam";
    render();
  }

  function submitExam() {
    graded = [];
    let totalPoints = 0;
    let earned = 0;
    const progressUpdates = [];

    questions.forEach((q) => {
      if (q.type === "match") {
        const ansObj = userAnswers[q.id] || {};
        q.cards.forEach((c) => {
          totalPoints++;
          const uVal = ansObj[c.id] || "";
          const ok = uVal === q.expectedMap[c.id];
          if (ok) earned++;
          progressUpdates.push({ card_id: c.id, correct: ok });
          graded.push({
            label: `${c[config.answerWith === "definition" ? "term" : "definition"]}`,
            userVal: uVal || (isVi ? "(Chưa chọn)" : "(Blank)"),
            expected: q.expectedMap[c.id],
            ok,
            card: c,
          });
        });
      } else {
        totalPoints++;
        const uVal = userAnswers[q.id] ?? "";
        const ok =
          q.type === "written" ? isAnswerCorrect(uVal, q.expected) : String(uVal) === String(q.expected);
        if (ok) earned++;
        progressUpdates.push({ card_id: q.card.id, correct: ok });
        graded.push({
          label: q.type === "tf" ? `${q.prompt} — ${q.shownAnswer}` : q.prompt,
          userVal:
            q.type === "tf"
              ? uVal === "true"
                ? isVi ? "Đúng" : "True"
                : uVal === "false"
                  ? isVi ? "Sai" : "False"
                  : isVi ? "(Bỏ trống)" : "(Blank)"
              : uVal || (isVi ? "(Bỏ trống)" : "(Blank)"),
          expected:
            q.type === "tf"
              ? q.expected === "true"
                ? isVi ? "Đúng" : "True"
                : isVi ? "Sai" : "False"
              : q.expected,
          ok,
          card: q.card,
        });
      }
    });

    const pct = totalPoints ? Math.round((earned / totalPoints) * 100) : 100;
    api("/api/cards/progress", {
      method: "POST",
      body: JSON.stringify({ updates: progressUpdates }),
    }).catch(() => {});
    onActivity("test", totalPoints, pct);

    stage = "results";
    render();
  }

  function render() {
    if (stage === "config") {
      container.innerHTML = `
        <div class="study-container">
          <div class="study-topbar">
            <button class="btn btn-outline btn-sm" id="test-exit">${isVi ? "← Quay lại" : "← Back"}</button>
            <h2 style="margin:0;">📝 ${isVi ? "Thiết lập bài kiểm tra" : "Configure your test"}</h2>
            <span></span>
          </div>

          <div class="question-card">
            <div class="form-grid-2">
              <div class="form-group">
                <label>${isVi ? `Số câu hỏi (tối đa ${setData.cards.length})` : `Question count (max ${setData.cards.length})`}</label>
                <input class="input" type="number" id="cfg-count" min="1" max="${setData.cards.length}" value="${config.count}" />
              </div>
              <div class="form-group">
                <label>${isVi ? "Trả lời bằng" : "Answer with"}</label>
                <select class="select" id="cfg-ans">
                  <option value="definition" ${config.answerWith === "definition" ? "selected" : ""}>${isVi ? "Định nghĩa" : "Definition"}</option>
                  <option value="term" ${config.answerWith === "term" ? "selected" : ""}>${isVi ? "Thuật ngữ" : "Term"}</option>
                </select>
              </div>
            </div>

            <div class="form-group" style="margin-top:8px;">
              <label>${isVi ? "Các dạng câu hỏi" : "Question formats"}</label>
              <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:10px; margin-top:6px;">
                <label class="mc-option"><input type="checkbox" id="cfg-tf" ${config.tf ? "checked" : ""}/> ${isVi ? "Đúng / Sai" : "True / False"}</label>
                <label class="mc-option"><input type="checkbox" id="cfg-mc" ${config.mc ? "checked" : ""}/> ${isVi ? "Trắc nghiệm" : "Multiple Choice"}</label>
                <label class="mc-option"><input type="checkbox" id="cfg-match" ${config.match ? "checked" : ""}/> ${isVi ? "Ghép nối" : "Matching"}</label>
                <label class="mc-option"><input type="checkbox" id="cfg-written" ${config.written ? "checked" : ""}/> ${isVi ? "Tự luận" : "Written"}</label>
              </div>
            </div>

            <div style="margin-top:20px; display:flex; justify-content:flex-end;">
              <button class="btn btn-primary btn-lg" id="cfg-start">${isVi ? "Bắt đầu kiểm tra →" : "Start test →"}</button>
            </div>
          </div>
        </div>
      `;
      container.querySelector("#test-exit").addEventListener("click", onExit);
      container.querySelector("#cfg-start").addEventListener("click", () => {
        config.count = Number(container.querySelector("#cfg-count").value) || setData.cards.length;
        config.answerWith = container.querySelector("#cfg-ans").value;
        config.tf = container.querySelector("#cfg-tf").checked;
        config.mc = container.querySelector("#cfg-mc").checked;
        config.match = container.querySelector("#cfg-match").checked;
        config.written = container.querySelector("#cfg-written").checked;
        generateExam(setData.cards);
      });
      return;
    }

    if (stage === "results") {
      const okCount = graded.filter((g) => g.ok).length;
      const pct = graded.length ? Math.round((okCount / graded.length) * 100) : 100;
      const missedCards = [...new Map(graded.filter((g) => !g.ok).map((g) => [g.card.id, g.card])).values()];

      container.innerHTML = `
        <div class="study-container">
          <div class="study-topbar">
            <button class="btn btn-outline btn-sm" id="res-exit">${isVi ? "← Quay lại" : "← Back"}</button>
            <button class="btn btn-outline btn-sm" onclick="window.print()">🖨 ${isVi ? "In kết quả" : "Print"}</button>
          </div>

          <div class="question-card" style="text-align:center;">
            <div style="font-size:2.6rem;">${pct >= 80 ? "🎉" : pct >= 50 ? "👍" : "💪"}</div>
            <h2 style="margin:8px 0;">${isVi ? "Kết quả bài kiểm tra:" : "Your test score:"} ${pct}%</h2>
            <p style="color:var(--text-muted);">${okCount} / ${graded.length} ${isVi ? "câu trả lời chính xác" : "correct answers"}</p>
            <div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; margin-top:16px;">
              ${missedCards.length ? `<button class="btn btn-warning" id="res-retake-missed">${isVi ? `Làm lại ${missedCards.length} câu sai` : `Retake ${missedCards.length} missed`}</button>` : ""}
              <button class="btn btn-primary" id="res-new">${isVi ? "Tạo đề mới" : "New test"}</button>
            </div>
          </div>

          <div class="term-list">
            ${graded
              .map(
                (g, i) => `
              <div class="question-card" style="margin-bottom:10px; border-color:${g.ok ? "var(--success)" : "var(--danger)"};">
                <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
                  <strong>#${i + 1} ${escapeHtml(g.label)}</strong>
                  <span class="pill ${g.ok ? "pill-success" : ""}" style="${!g.ok ? "background:var(--danger-soft); color:var(--danger);" : ""}">
                    ${g.ok ? (isVi ? "✓ Đúng" : "✓ Correct") : (isVi ? "✕ Sai" : "✕ Incorrect")}
                  </span>
                </div>
                <div style="font-size:0.9rem; color:var(--text-muted);">
                  ${isVi ? "Bạn trả lời:" : "Your answer:"} <b>${escapeHtml(g.userVal)}</b>
                  ${!g.ok ? ` • ${isVi ? "Đáp án đúng:" : "Correct:"} <b style="color:var(--success);">${escapeHtml(g.expected)}</b>` : ""}
                </div>
              </div>`
              )
              .join("")}
          </div>
        </div>
      `;
      container.querySelector("#res-exit").addEventListener("click", onExit);
      container.querySelector("#res-new").addEventListener("click", () => {
        stage = "config";
        render();
      });
      container.querySelector("#res-retake-missed")?.addEventListener("click", () => {
        generateExam(missedCards);
      });
      return;
    }

    // Exam view
    container.innerHTML = `
      <div class="study-container">
        <div class="study-topbar">
          <button class="btn btn-outline btn-sm" id="exam-exit">${isVi ? "← Quay lại" : "← Back"}</button>
          <div style="font-weight:700;">📝 ${escapeHtml(setData.title)}</div>
          <button class="btn btn-outline btn-sm" onclick="window.print()">🖨 ${isVi ? "In đề" : "Print test"}</button>
        </div>

        <div id="exam-questions">
          ${questions
            .map((q, idx) => {
              if (q.type === "tf") {
                const val = userAnswers[q.id];
                return `
                  <div class="question-card">
                    <div class="q-label">${isVi ? `Câu ${idx + 1} • Đúng / Sai` : `Question ${idx + 1} • True / False`}</div>
                    <div class="form-grid-2" style="margin-bottom:16px;">
                      <div><small style="color:var(--text-muted);">${isVi ? "Đề bài" : "Prompt"}</small><div style="font-weight:700; font-size:1.1rem;">${escapeHtml(q.prompt)}</div></div>
                      <div><small style="color:var(--text-muted);">${isVi ? "Đáp án gợi ý" : "Matching answer"}</small><div style="font-weight:700; font-size:1.1rem;">${escapeHtml(q.shownAnswer)}</div></div>
                    </div>
                    <div class="mc-options">
                      <button type="button" class="mc-option ${val === "true" ? "selected" : ""}" data-qid="${q.id}" data-val="true">✓ ${isVi ? "Đúng" : "True"}</button>
                      <button type="button" class="mc-option ${val === "false" ? "selected" : ""}" data-qid="${q.id}" data-val="false">✕ ${isVi ? "Sai" : "False"}</button>
                    </div>
                  </div>
                `;
              }
              if (q.type === "mc") {
                const val = userAnswers[q.id];
                return `
                  <div class="question-card">
                    <div class="q-label">${isVi ? `Câu ${idx + 1} • Trắc nghiệm` : `Question ${idx + 1} • Multiple Choice`}</div>
                    <div class="q-prompt">${escapeHtml(q.prompt)}</div>
                    <div class="mc-options">
                      ${q.options
                        .map(
                          (opt, i) => `
                        <button type="button" class="mc-option ${val === opt ? "selected" : ""}" data-qid="${q.id}" data-opt-idx="${i}">
                          <span class="mc-num">${i + 1}</span>
                          <span>${escapeHtml(opt)}</span>
                        </button>`
                        )
                        .join("")}
                    </div>
                  </div>
                `;
              }
              if (q.type === "match") {
                const ansMap = userAnswers[q.id] || {};
                return `
                  <div class="question-card">
                    <div class="q-label">${isVi ? `Câu ${idx + 1} • Ghép nối` : `Question ${idx + 1} • Matching`}</div>
                    ${q.prompts
                      .map(
                        (p) => `
                      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; align-items:center; margin-bottom:10px;">
                        <div style="font-weight:700;">${escapeHtml(p.text)}</div>
                        <select class="select match-select" data-qid="${q.id}" data-cid="${p.id}">
                          <option value="">-- ${isVi ? "Chọn đáp án" : "Select match"} --</option>
                          ${q.choices
                            .map((ch) => `<option value="${escapeHtml(ch)}" ${ansMap[p.id] === ch ? "selected" : ""}>${escapeHtml(ch)}</option>`)
                            .join("")}
                        </select>
                      </div>`
                      )
                      .join("")}
                  </div>
                `;
              }
              return `
                <div class="question-card">
                  <div class="q-label">${isVi ? `Câu ${idx + 1} • Tự luận` : `Question ${idx + 1} • Written`}</div>
                  <div class="q-prompt">${escapeHtml(q.prompt)}</div>
                  <input class="input written-ans" data-qid="${q.id}" placeholder="${isVi ? "Nhập câu trả lời..." : "Type your answer..."}" value="${escapeHtml(userAnswers[q.id] || "")}" />
                </div>
              `;
            })
            .join("")}
        </div>

        <div style="display:flex; justify-content:center; margin-top:24px;">
          <button class="btn btn-primary btn-lg" id="exam-submit">${isVi ? "Nộp bài & Chấm điểm ✓" : "Submit test ✓"}</button>
        </div>
      </div>
    `;

    container.querySelector("#exam-exit").addEventListener("click", onExit);

    container.querySelectorAll(".mc-option[data-qid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qid = btn.dataset.qid;
        const q = questions.find((x) => x.id === qid);
        if (!q) return;
        if (q.type === "tf") {
          userAnswers[qid] = btn.dataset.val;
        } else {
          userAnswers[qid] = q.options[Number(btn.dataset.optIdx)];
        }
        render();
      });
    });

    container.querySelectorAll(".match-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        const qid = sel.dataset.qid;
        const cid = sel.dataset.cid;
        userAnswers[qid] = userAnswers[qid] || {};
        userAnswers[qid][cid] = sel.value;
      });
    });

    container.querySelectorAll(".written-ans").forEach((inp) => {
      inp.addEventListener("input", () => {
        userAnswers[inp.dataset.qid] = inp.value;
      });
    });

    container.querySelector("#exam-submit").addEventListener("click", submitExam);
  }

  render();
  return () => {};
}
