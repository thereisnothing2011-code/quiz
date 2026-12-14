import { api, escapeHtml, formatMs, shuffle } from "../utils.js";

export function renderMatchMode(container, setData, ctx) {
  const { settings, onActivity, onExit } = ctx;
  const isVi = (settings.lang || "vi") === "vi";

  let tiles = [];
  let selectedTile = null;
  let matchedPairs = 0;
  let totalPairs = 0;
  let penaltyMs = 0;
  let startTime = 0;
  let elapsedMs = 0;
  let timerId = null;
  let finished = false;
  let leaderboard = setData.leaderboard || [];

  function startRound() {
    if (timerId) clearInterval(timerId);
    const chosen = shuffle(setData.cards).slice(0, Math.min(6, setData.cards.length));
    totalPairs = chosen.length;
    matchedPairs = 0;
    penaltyMs = 0;
    selectedTile = null;
    finished = false;

    const rawTiles = [];
    chosen.forEach((c) => {
      rawTiles.push({ uid: `t_${c.id}`, pairId: c.id, text: c.term, kind: "term", matched: false });
      rawTiles.push({ uid: `d_${c.id}`, pairId: c.id, text: c.definition, kind: "def", matched: false });
    });
    tiles = shuffle(rawTiles);
    startTime = performance.now();
    elapsedMs = 0;

    timerId = setInterval(() => {
      elapsedMs = performance.now() - startTime + penaltyMs;
      const el = container.querySelector("#match-timer-val");
      if (el) el.textContent = formatMs(elapsedMs);
    }, 80);

    render();
  }

  async function finishRound() {
    clearInterval(timerId);
    timerId = null;
    elapsedMs = Math.round(performance.now() - startTime + penaltyMs);
    finished = true;

    try {
      const res = await api("/api/match-scores", {
        method: "POST",
        body: JSON.stringify({
          set_id: setData.id,
          player_name: settings.user_name || "Bạn",
          time_ms: elapsedMs,
        }),
      });
      leaderboard = res.leaderboard || leaderboard;
      onActivity("match", totalPairs, 100);
    } catch {
      // ignore
    }
    render();
  }

  function handleTilePick(tile) {
    if (tile.matched || finished) return;
    if (!selectedTile) {
      selectedTile = tile;
      renderTilesState();
      return;
    }
    if (selectedTile.uid === tile.uid) {
      selectedTile = null;
      renderTilesState();
      return;
    }

    if (selectedTile.pairId === tile.pairId && selectedTile.kind !== tile.kind) {
      selectedTile.matched = true;
      tile.matched = true;
      matchedPairs++;
      selectedTile = null;
      renderTilesState();
      if (matchedPairs >= totalPairs) {
        setTimeout(finishRound, 220);
      }
    } else {
      // Penalty +1s and shake
      penaltyMs += 1000;
      const a = container.querySelector(`[data-uid="${selectedTile.uid}"]`);
      const b = container.querySelector(`[data-uid="${tile.uid}"]`);
      a?.classList.add("error");
      b?.classList.add("error");
      selectedTile = null;
      setTimeout(() => {
        a?.classList.remove("error", "selected");
        b?.classList.remove("error", "selected");
      }, 360);
    }
  }

  function renderTilesState() {
    container.querySelectorAll(".match-tile").forEach((el) => {
      const uid = el.dataset.uid;
      const t = tiles.find((x) => x.uid === uid);
      el.classList.toggle("selected", Boolean(selectedTile && selectedTile.uid === uid));
      el.classList.toggle("matched", Boolean(t && t.matched));
    });
  }

  function render() {
    if (finished) {
      container.innerHTML = `
        <div class="study-container">
          <div class="question-card" style="text-align:center; padding:34px 24px;">
            <div style="font-size:3rem;">⚡</div>
            <h2 style="margin:8px 0;">${isVi ? "Tuyệt vời!" : "Great speed!"} ${formatMs(elapsedMs)}</h2>
            <p style="color:var(--text-muted); margin-bottom:20px;">
              ${isVi ? `Đã ghép xong ${totalPairs} cặp thẻ (bao gồm +${(penaltyMs / 1000).toFixed(0)}s phạt lỗi).` : `Cleared ${totalPairs} pairs (including +${(penaltyMs / 1000).toFixed(0)}s penalties).`}
            </p>
            <div style="display:flex; justify-content:center; gap:10px; margin-bottom:24px;">
              <button class="btn btn-primary btn-lg" id="match-again">${isVi ? "Chơi lại để phá kỷ lục" : "Play again"}</button>
              <button class="btn btn-outline btn-lg" id="match-exit">${isVi ? "Quay lại học phần" : "Back to set"}</button>
            </div>

            <div style="max-width:420px; margin:0 auto; text-align:left;">
              <h3 style="margin-bottom:10px;">🏆 ${isVi ? "Bảng xếp hạng tốc độ" : "Fastest times"}</h3>
              ${leaderboard
                .map(
                  (r, i) => `
                <div style="display:flex; justify-content:space-between; padding:8px 12px; border-bottom:1px solid var(--border);">
                  <span><b>#${i + 1}</b> ${escapeHtml(r.player_name)}</span>
                  <strong style="color:var(--primary);">${formatMs(r.time_ms)}</strong>
                </div>`
                )
                .join("")}
            </div>
          </div>
        </div>
      `;
      container.querySelector("#match-again").addEventListener("click", startRound);
      container.querySelector("#match-exit").addEventListener("click", onExit);
      return;
    }

    container.innerHTML = `
      <div class="study-container" style="max-width:920px;">
        <div class="match-hud">
          <button class="btn btn-outline btn-sm" id="match-exit">${isVi ? "← Quay lại" : "← Back"}</button>
          <div>
            <strong>🧩 ${isVi ? "Ghép thẻ" : "Match"}</strong>
            <span style="color:var(--text-muted); margin-left:8px;">${isVi ? "Chọn hoặc kéo 2 thẻ tương ứng" : "Click or drag matching pairs"}</span>
          </div>
          <div style="display:flex; align-items:center; gap:12px;">
            <span class="match-timer" id="match-timer-val">${formatMs(elapsedMs)}</span>
            <button class="btn btn-secondary btn-sm" id="match-restart">↻ ${isVi ? "Chơi lại" : "Restart"}</button>
          </div>
        </div>

        <div class="match-grid">
          ${tiles
            .map(
              (t) => `
            <button class="match-tile ${t.matched ? "matched" : ""}" data-uid="${t.uid}" draggable="true">
              ${escapeHtml(t.text)}
            </button>`
            )
            .join("")}
        </div>
      </div>
    `;

    container.querySelector("#match-exit").addEventListener("click", () => {
      if (timerId) clearInterval(timerId);
      onExit();
    });
    container.querySelector("#match-restart").addEventListener("click", startRound);

    container.querySelectorAll(".match-tile").forEach((el) => {
      const tile = tiles.find((x) => x.uid === el.dataset.uid);
      el.addEventListener("click", () => handleTilePick(tile));
      el.addEventListener("dragstart", () => {
        selectedTile = tile;
        renderTilesState();
      });
      el.addEventListener("dragover", (e) => e.preventDefault());
      el.addEventListener("drop", (e) => {
        e.preventDefault();
        if (selectedTile && selectedTile.uid !== tile.uid) {
          handleTilePick(tile);
        }
      });
    });
  }

  startRound();
  return () => {
    if (timerId) clearInterval(timerId);
  };
}
