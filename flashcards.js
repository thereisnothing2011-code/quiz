import { api, escapeHtml, shuffle, speak, showToast } from "../utils.js";

export function renderFlashcardsMode(container, setData, ctx) {
  const { settings, onActivity, onExit } = ctx;
  const lang = settings.lang || "vi";
  const isVi = lang === "vi";

  let trackProgress = true;
  let starredOnly = false;
  let frontSide = "term"; // 'term' | 'definition'
  let shuffled = false;
  let autoplay = false;
  let autoplayTimer = null;
  let fullscreen = false;

  let deck = [...setData.cards];
  let index = 0;
  let flipped = false;
  let history = [];
  let knownIds = new Set();
  let learningIds = new Set();
  let done = false;

  function buildDeck() {
    let base = starredOnly ? setData.cards.filter((c) => c.is_starred) : [...setData.cards];
    if (base.length === 0) base = [...setData.cards];
    deck = shuffled ? shuffle(base) : base;
    index = 0;
    flipped = false;
    history = [];
    knownIds.clear();
    learningIds.clear();
    done = false;
  }

  function stopAutoplay() {
    autoplay = false;
    if (autoplayTimer) {
      clearInterval(autoplayTimer);
      autoplayTimer = null;
    }
  }

  function toggleAutoplay() {
    if (autoplay) {
      stopAutoplay();
      render();
      return;
    }
    autoplay = true;
    autoplayTimer = setInterval(() => {
      if (done) {
        stopAutoplay();
        render();
        return;
      }
      if (!flipped) {
        flipped = true;
        render();
      } else {
        advance(1);
      }
    }, 2400);
    render();
  }

  function advance(dir) {
    flipped = false;
    if (dir > 0) {
      if (index + 1 >= deck.length) {
        if (trackProgress) {
          finishSession();
          return;
        }
        index = 0;
      } else {
        index++;
      }
    } else {
      index = Math.max(0, index - 1);
    }
    render();
  }

  async function sortCard(know) {
    const card = deck[index];
    if (!card) return;
    history.push({ index, cardId: card.id, prevKnown: knownIds.has(card.id), prevLearn: learningIds.has(card.id) });
    if (know) {
      knownIds.add(card.id);
      learningIds.delete(card.id);
    } else {
      learningIds.add(card.id);
      knownIds.delete(card.id);
    }
    api("/api/cards/progress", {
      method: "POST",
      body: JSON.stringify({
        updates: [{ card_id: card.id, mastery_level: know ? 3 : 1, correct: know }],
      }),
    }).catch(() => {});

    if (index + 1 >= deck.length) {
      finishSession();
    } else {
      index++;
      flipped = false;
      render();
    }
  }

  function undoSort() {
    const last = history.pop();
    if (!last) return;
    knownIds.delete(last.cardId);
    learningIds.delete(last.cardId);
    if (last.prevKnown) knownIds.add(last.cardId);
    if (last.prevLearn) learningIds.add(last.cardId);
    index = last.index;
    flipped = false;
    done = false;
    render();
  }

  function finishSession() {
    stopAutoplay();
    done = true;
    const total = deck.length;
    const pct = total ? Math.round((knownIds.size / total) * 100) : 100;
    onActivity("flashcards", total, pct);
    render();
  }

  function onKeyDown(e) {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    if (done) return;
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "ArrowDown") {
      e.preventDefault();
      flipped = !flipped;
      render();
    } else if (e.code === "ArrowRight") {
      e.preventDefault();
      trackProgress ? sortCard(true) : advance(1);
    } else if (e.code === "ArrowLeft") {
      e.preventDefault();
      trackProgress ? sortCard(false) : advance(-1);
    } else if (e.key.toLowerCase() === "a") {
      const card = deck[index];
      if (card) {
        const text = flipped ? card[frontSide === "term" ? "definition" : "term"] : card[frontSide];
        const l = flipped ? (frontSide === "term" ? setData.def_lang : setData.term_lang) : (frontSide === "term" ? setData.term_lang : setData.def_lang);
        speak(text, l, settings.tts_rate);
      }
    }
  }

  window.addEventListener("keydown", onKeyDown);

  function cleanup() {
    stopAutoplay();
    window.removeEventListener("keydown", onKeyDown);
  }

  function render() {
    const host = fullscreen ? document.getElementById("fullscreen-fc-host") || container : container;
    if (fullscreen && !document.getElementById("fullscreen-fc-host")) {
      const div = document.createElement("div");
      div.id = "fullscreen-fc-host";
      div.className = "fullscreen-stage";
      document.body.appendChild(div);
    }
    if (!fullscreen && document.getElementById("fullscreen-fc-host")) {
      document.getElementById("fullscreen-fc-host").remove();
    }
    const target = fullscreen ? document.getElementById("fullscreen-fc-host") : container;

    if (done) {
      const knowCount = knownIds.size;
      const learnCount = learningIds.size;
      target.innerHTML = `
        <div class="study-container">
          <div class="question-card" style="text-align:center; padding: 36px 24px;">
            <div style="font-size:3rem; margin-bottom:10px;">🎉</div>
            <h2 style="margin:0 0 8px;">${isVi ? "Hoàn thành lượt thẻ ghi nhớ!" : "Flashcards round complete!"}</h2>
            <p style="color:var(--text-muted); margin-bottom:22px;">
              ${isVi ? `Bạn đã biết <b>${knowCount}</b> thẻ và cần ôn thêm <b>${learnCount}</b> thẻ.` : `You knew <b>${knowCount}</b> cards and are still learning <b>${learnCount}</b>.`}
            </p>
            <div style="display:flex; justify-content:center; gap:12px; flex-wrap:wrap;">
              ${
                learnCount > 0
                  ? `<button class="btn btn-warning btn-lg" id="fc-study-missed">${isVi ? `Ôn lại ${learnCount} thẻ chưa thuộc` : `Study ${learnCount} missed cards`}</button>`
                  : ""
              }
              <button class="btn btn-primary btn-lg" id="fc-restart">${isVi ? "Học lại từ đầu" : "Restart deck"}</button>
              <button class="btn btn-outline btn-lg" id="fc-back">${isVi ? "Quay lại học phần" : "Back to set"}</button>
            </div>
          </div>
        </div>
      `;
      target.querySelector("#fc-restart")?.addEventListener("click", () => {
        buildDeck();
        render();
      });
      target.querySelector("#fc-study-missed")?.addEventListener("click", () => {
        deck = deck.filter((c) => learningIds.has(c.id));
        index = 0;
        flipped = false;
        history = [];
        knownIds.clear();
        learningIds.clear();
        done = false;
        render();
      });
      target.querySelector("#fc-back")?.addEventListener("click", () => {
        fullscreen = false;
        document.getElementById("fullscreen-fc-host")?.remove();
        cleanup();
        onExit();
      });
      return;
    }

    const card = deck[index];
    const frontKey = frontSide;
    const backKey = frontSide === "term" ? "definition" : "term";
    const frontLang = frontSide === "term" ? setData.term_lang : setData.def_lang;
    const backLang = frontSide === "term" ? setData.def_lang : setData.term_lang;
    const pct = Math.round(((index + 1) / deck.length) * 100);

    target.innerHTML = `
      <div class="study-container">
        <div class="study-topbar">
          <button class="btn btn-outline btn-sm" id="fc-exit">${isVi ? "← Quay lại" : "← Back"}</button>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <label class="btn btn-outline btn-sm" style="gap:6px;">
              <input type="checkbox" id="fc-track" ${trackProgress ? "checked" : ""} />
              ${isVi ? "Theo dõi tiến độ" : "Track progress"}
            </label>
            <button class="btn btn-outline btn-sm" id="fc-swap">⇄ ${frontSide === "term" ? (isVi ? "Mặt trước: Thuật ngữ" : "Front: Term") : (isVi ? "Mặt trước: Định nghĩa" : "Front: Definition")}</button>
            <button class="btn btn-outline btn-sm ${starredOnly ? "btn-primary" : ""}" id="fc-starred">★ ${isVi ? "Gắn sao" : "Starred"}</button>
            <button class="icon-btn" id="fc-fullscreen" title="Fullscreen">⛶</button>
          </div>
        </div>

        <div class="progress-track" style="margin-bottom:16px;">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>

        <div class="flashcard-stage">
          <div class="flashcard-3d ${flipped ? "is-flipped" : ""}" id="fc-card">
            <div class="flashcard-face flashcard-front">
              <div class="fc-face-top">
                <span>${frontSide === "term" ? (isVi ? "THUẬT NGỮ" : "TERM") : (isVi ? "ĐỊNH NGHĨA" : "DEFINITION")}</span>
                <div style="display:flex; gap:6px;">
                  <button class="icon-btn fc-audio" data-side="front" title="Phát âm (A)">🔊</button>
                  <button class="icon-btn fc-star" title="Gắn sao">${card.is_starred ? "⭐" : "☆"}</button>
                </div>
              </div>
              <div class="fc-face-body">
                ${card.image_url ? `<img class="fc-img" src="${escapeHtml(card.image_url)}" alt="" />` : ""}
                <div class="fc-main-text">${escapeHtml(card[frontKey])}</div>
              </div>
              <div class="fc-hint">${isVi ? "Nhấn hoặc bấm Space để lật thẻ" : "Click or press Space to flip"}</div>
            </div>

            <div class="flashcard-face flashcard-back">
              <div class="fc-face-top">
                <span>${backKey === "definition" ? (isVi ? "ĐỊNH NGHĨA" : "DEFINITION") : (isVi ? "THUẬT NGỮ" : "TERM")}</span>
                <div style="display:flex; gap:6px;">
                  <button class="icon-btn fc-audio" data-side="back" title="Phát âm (A)">🔊</button>
                  <button class="icon-btn fc-star" title="Gắn sao">${card.is_starred ? "⭐" : "☆"}</button>
                </div>
              </div>
              <div class="fc-face-body">
                <div class="fc-main-text">${escapeHtml(card[backKey])}</div>
              </div>
              <div class="fc-hint">${isVi ? "← Chưa thuộc • Đã biết →" : "← Still learning • Know →"}</div>
            </div>
          </div>
        </div>

        ${
          trackProgress
            ? `<div class="fc-sort-actions">
                <button class="sort-btn-learn" id="fc-btn-learn">✕ ${isVi ? "Đang học" : "Still learning"} (${learningIds.size})</button>
                <button class="sort-btn-know" id="fc-btn-know">✓ ${isVi ? "Đã biết" : "Know"} (${knownIds.size})</button>
              </div>`
            : ""
        }

        <div class="fc-controls">
          <div style="display:flex; gap:8px;">
            <button class="icon-btn ${autoplay ? "active" : ""}" id="fc-autoplay" title="Autoplay">▶</button>
            <button class="icon-btn ${shuffled ? "active" : ""}" id="fc-shuffle" title="Shuffle">🔀</button>
            <button class="icon-btn" id="fc-undo" title="Undo" ${history.length ? "" : "disabled"}>↩</button>
          </div>
          <div class="fc-nav-group">
            <button class="btn btn-outline" id="fc-prev">←</button>
            <span class="fc-counter">${index + 1} / ${deck.length}</span>
            <button class="btn btn-outline" id="fc-next">→</button>
          </div>
          <div style="font-size:0.8rem; color:var(--text-muted);">
            Space: ${isVi ? "Lật" : "Flip"} • A: ${isVi ? "Đọc" : "Audio"}
          </div>
        </div>
      </div>
    `;

    target.querySelector("#fc-exit").addEventListener("click", () => {
      fullscreen = false;
      document.getElementById("fullscreen-fc-host")?.remove();
      cleanup();
      onExit();
    });

    target.querySelector("#fc-track").addEventListener("change", (e) => {
      trackProgress = e.target.checked;
      render();
    });

    target.querySelector("#fc-swap").addEventListener("click", () => {
      frontSide = frontSide === "term" ? "definition" : "term";
      flipped = false;
      render();
    });

    target.querySelector("#fc-starred").addEventListener("click", () => {
      const hasStar = setData.cards.some((c) => c.is_starred);
      if (!starredOnly && !hasStar) {
        showToast(isVi ? "Chưa có thẻ nào được gắn sao!" : "No starred cards yet!");
        return;
      }
      starredOnly = !starredOnly;
      buildDeck();
      render();
    });

    target.querySelector("#fc-fullscreen").addEventListener("click", () => {
      fullscreen = !fullscreen;
      render();
    });

    target.querySelector("#fc-card").addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      flipped = !flipped;
      render();
    });

    target.querySelectorAll(".fc-audio").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const isFront = btn.dataset.side === "front";
        speak(isFront ? card[frontKey] : card[backKey], isFront ? frontLang : backLang, settings.tts_rate);
      });
    });

    target.querySelectorAll(".fc-star").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const res = await api(`/api/cards/${card.id}/star`, { method: "PATCH" });
        card.is_starred = res.is_starred;
        render();
      });
    });

    target.querySelector("#fc-btn-learn")?.addEventListener("click", () => sortCard(false));
    target.querySelector("#fc-btn-know")?.addEventListener("click", () => sortCard(true));
    target.querySelector("#fc-autoplay").addEventListener("click", toggleAutoplay);
    target.querySelector("#fc-shuffle").addEventListener("click", () => {
      shuffled = !shuffled;
      buildDeck();
      render();
    });
    target.querySelector("#fc-undo").addEventListener("click", undoSort);
    target.querySelector("#fc-prev").addEventListener("click", () => advance(-1));
    target.querySelector("#fc-next").addEventListener("click", () => advance(1));
  }

  render();
  return cleanup;
}
