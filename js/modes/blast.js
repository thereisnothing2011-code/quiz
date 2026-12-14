import { escapeHtml, isAnswerCorrect, shuffle } from "../utils.js";

export function renderBlastMode(container, setData, ctx) {
  const { settings, onActivity, onExit } = ctx;
  const isVi = (settings.lang || "vi") === "vi";

  let score = 0;
  let lives = 3;
  let level = 1;
  let streak = 0;
  let asteroids = [];
  let deck = [];
  let deckIdx = 0;
  let loopId = null;
  let spawnCounter = 0;
  let gameOver = false;
  let uidSeq = 1;

  function startGame() {
    if (loopId) cancelAnimationFrame(loopId);
    score = 0;
    lives = 3;
    level = 1;
    streak = 0;
    asteroids = [];
    deck = shuffle(setData.cards);
    deckIdx = 0;
    spawnCounter = 0;
    gameOver = false;

    renderShell();
    spawnAsteroid();
    let lastTs = performance.now();

    function tick(now) {
      if (gameOver) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      spawnCounter += dt;

      const spawnInterval = Math.max(1.8, 3.6 - level * 0.25);
      if (spawnCounter >= spawnInterval && asteroids.length < 4) {
        spawnCounter = 0;
        spawnAsteroid();
      }

      const speed = 26 + level * 7; // px per second
      let missedAny = false;
      asteroids.forEach((a) => {
        a.y += speed * dt;
        if (a.y >= 365) {
          a.dead = true;
          missedAny = true;
        }
      });

      if (missedAny) {
        asteroids = asteroids.filter((a) => !a.dead);
        lives--;
        streak = 0;
        updateHud();
        if (lives <= 0) {
          endGame();
          return;
        }
      }

      renderArena();
      loopId = requestAnimationFrame(tick);
    }

    loopId = requestAnimationFrame(tick);
  }

  function spawnAsteroid() {
    if (deckIdx >= deck.length) {
      deck = shuffle(setData.cards);
      deckIdx = 0;
    }
    const card = deck[deckIdx++];
    const xPct = 8 + Math.random() * 62;
    asteroids.push({
      uid: uidSeq++,
      card,
      y: 10,
      xPct,
    });
  }

  function endGame() {
    gameOver = true;
    if (loopId) cancelAnimationFrame(loopId);
    onActivity("blast", Math.max(1, Math.floor(score / 100)), Math.min(100, 60 + level * 10));
    renderShell();
  }

  function fireAnswer(text) {
    if (gameOver || !text.trim()) return;
    // Check lowest (most urgent) matching asteroid first
    const sorted = [...asteroids].sort((a, b) => b.y - a.y);
    const hit = sorted.find((a) => isAnswerCorrect(text, a.card.term));
    if (hit) {
      asteroids = asteroids.filter((a) => a.uid !== hit.uid);
      streak++;
      score += 100 + streak * 20;
      level = 1 + Math.floor(score / 600);
      if (asteroids.length === 0) spawnAsteroid();
      updateHud();
      renderArena();
      return true;
    }
    streak = 0;
    updateHud();
    return false;
  }

  function updateHud() {
    const sc = container.querySelector("#blast-score");
    const lv = container.querySelector("#blast-level");
    const lf = container.querySelector("#blast-lives");
    if (sc) sc.textContent = score;
    if (lv) lv.textContent = level;
    if (lf) lf.textContent = "❤️".repeat(Math.max(0, lives)) + "🖤".repeat(Math.max(0, 3 - lives));
  }

  function renderArena() {
    const arena = container.querySelector("#blast-arena");
    if (!arena) return;
    const lowestUid = asteroids.length ? [...asteroids].sort((a, b) => b.y - a.y)[0].uid : -1;
    arena.innerHTML = asteroids
      .map(
        (a) => `
      <div class="blast-asteroid ${a.uid === lowestUid ? "target" : ""}" style="top:${a.y}px; left:${a.xPct}%;">
        ${escapeHtml(a.card.definition)}
      </div>`
      )
      .join("");
  }

  function renderShell() {
    if (gameOver) {
      container.innerHTML = `
        <div class="study-container">
          <div class="question-card" style="text-align:center; padding:36px 24px;">
            <div style="font-size:3rem;">☄️</div>
            <h2>${isVi ? "Kết thúc lượt Bắn thiên thạch!" : "Blast Game Over!"}</h2>
            <p style="font-size:1.25rem; font-weight:800; color:var(--primary); margin:10px 0;">
              ${isVi ? "Điểm số:" : "Final Score:"} ${score} • Level ${level}
            </p>
            <div style="display:flex; justify-content:center; gap:12px; margin-top:20px;">
              <button class="btn btn-primary btn-lg" id="blast-retry">${isVi ? "Chơi lại" : "Play again"}</button>
              <button class="btn btn-outline btn-lg" id="blast-exit">${isVi ? "Quay lại học phần" : "Back to set"}</button>
            </div>
          </div>
        </div>
      `;
      container.querySelector("#blast-retry").addEventListener("click", startGame);
      container.querySelector("#blast-exit").addEventListener("click", onExit);
      return;
    }

    container.innerHTML = `
      <div class="study-container" style="max-width:900px;">
        <div class="match-hud">
          <button class="btn btn-outline btn-sm" id="blast-exit">${isVi ? "← Quay lại" : "← Back"}</button>
          <div><strong>☄️ ${isVi ? "Thiên thạch (Blast)" : "Blast"}</strong></div>
          <div style="display:flex; gap:16px; align-items:center; font-weight:700;">
            <span>Lv.<span id="blast-level">${level}</span></span>
            <span>🏆 <span id="blast-score">${score}</span></span>
            <span id="blast-lives">❤️❤️❤️</span>
          </div>
        </div>

        <div class="blast-arena" id="blast-arena"></div>

        <form id="blast-form" style="display:flex; gap:10px;">
          <input class="input" id="blast-input" autocomplete="off"
            placeholder="${isVi ? "Gõ THUẬT NGỮ tương ứng với thiên thạch đang rơi và nhấn Enter..." : "Type the matching TERM for the falling asteroid and press Enter..."}" />
          <button type="submit" class="btn btn-primary">${isVi ? "Bắn! 🚀" : "Fire! 🚀"}</button>
        </form>
      </div>
    `;

    container.querySelector("#blast-exit").addEventListener("click", () => {
      if (loopId) cancelAnimationFrame(loopId);
      onExit();
    });

    const inp = container.querySelector("#blast-input");
    inp.focus();
    container.querySelector("#blast-form").addEventListener("submit", (e) => {
      e.preventDefault();
      if (fireAnswer(inp.value)) {
        inp.value = "";
      } else {
        inp.select();
      }
    });
  }

  startGame();
  return () => {
    if (loopId) cancelAnimationFrame(loopId);
  };
}
