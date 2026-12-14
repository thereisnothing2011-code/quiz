import { escapeHtml, isAnswerCorrect, shuffle } from "../utils.js";

export function renderQTutorMode(container, setData, ctx) {
  const { settings, onActivity, onExit } = ctx;
  const isVi = (settings.lang || "vi") === "vi";

  let messages = [
    {
      role: "bot",
      text: isVi
        ? `Chào ${settings.user_name || "bạn"}! Mình là **Q-Tutor**, gia sư riêng cho học phần "${setData.title}". Bạn muốn mình đố vui, giải thích mẹo nhớ, hay luyện điền từ?`
        : `Hi ${settings.user_name || "there"}! I'm **Q-Tutor**, your study coach for "${setData.title}". Want me to quiz you, share memory tricks, or practice fill-in-the-blank?`,
    },
  ];

  let activeCard = null;
  let askedCount = 0;
  let rightCount = 0;
  let queue = shuffle(setData.cards);

  function pickNextCard() {
    if (queue.length === 0) queue = shuffle(setData.cards);
    return queue.pop();
  }

  function startQuizQuestion() {
    activeCard = pickNextCard();
    askedCount++;
    messages.push({
      role: "bot",
      text: isVi
        ? `🎯 Câu #${askedCount}: Thuật ngữ nào có nghĩa là: "${activeCard.definition}"? (Bạn có thể gõ "gợi ý" hoặc "bỏ qua")`
        : `🎯 Question #${askedCount}: Which term means: "${activeCard.definition}"? (Type "hint" or "skip" anytime)`,
    });
  }

  function giveMnemonic() {
    const c = activeCard || pickNextCard();
    const first = c.term.slice(0, 1).toUpperCase();
    const len = c.term.length;
    messages.push({
      role: "bot",
      text: isVi
        ? `💡 Mẹo ghi nhớ cho **${c.term}** (${len} ký tự, bắt đầu bằng "${first}"): Hãy liên kết từ "${c.term}" với hình ảnh thực tế của "${c.definition.split(",")[0]}". Thử tự đặt một câu ngắn có chứa "${c.term}" nhé!`
        : `💡 Memory tip for **${c.term}** (${len} chars, starts with "${first}"): Link "${c.term}" to a vivid image of "${c.definition.split(",")[0]}". Try making a quick example sentence with it!`,
    });
  }

  function fillBlankChallenge() {
    const c = pickNextCard();
    activeCard = c;
    askedCount++;
    const masked = c.term
      .split(" ")
      .map((w) => (w.length <= 2 ? w : w[0] + "_".repeat(Math.min(6, w.length - 1))))
      .join(" ");
    messages.push({
      role: "bot",
      text: isVi
        ? `🧩 Điền vào chỗ trống: **${masked}** — Gợi ý nghĩa: "${c.definition}"`
        : `🧩 Fill in the blank: **${masked}** — Clue: "${c.definition}"`,
    });
  }

  async function askExternalGeminiIfConfigured(userText) {
    const key = (settings.ai_api_key || "").trim();
    if (!key) return null;
    const model = settings.ai_model || "gemini-2.5-flash";
    const contextLines = setData.cards
      .slice(0, 25)
      .map((c) => `- ${c.term}: ${c.definition}`)
      .join("\n");
    const systemPrompt = `You are Q-Tutor, a friendly Quizlet-style Socratic tutor. Language: ${isVi ? "Vietnamese" : "English"}. Study set "${setData.title}":\n${contextLines}\nKeep responses concise, encouraging, and focused on helping the student learn.`;

    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: `${systemPrompt}\n\nStudent says: ${userText}` }] }],
          }),
        }
      );
      if (!resp.ok) return null;
      const json = await resp.json();
      return json?.candidates?.[0]?.content?.parts?.[0]?.text || null;
    } catch {
      return null;
    }
  }

  async function handleUserInput(raw) {
    const text = raw.trim();
    if (!text) return;
    messages.push({ role: "user", text });
    const low = text.toLowerCase();

    if (activeCard) {
      if (low === "gợi ý" || low === "goi y" || low === "hint") {
        const hint = activeCard.term.slice(0, Math.max(1, Math.ceil(activeCard.term.length / 3)));
        messages.push({
          role: "bot",
          text: isVi
            ? `🔎 Gợi ý: Thuật ngữ bắt đầu bằng **"${hint}..."** (${activeCard.term.length} ký tự).`
            : `🔎 Hint: It starts with **"${hint}..."** (${activeCard.term.length} characters).`,
        });
        render();
        return;
      }
      if (low === "bỏ qua" || low === "bo qua" || low === "skip") {
        messages.push({
          role: "bot",
          text: isVi
            ? `⏭ Đáp án là **${activeCard.term}** (${activeCard.definition}). Sang câu tiếp theo nhé!`
            : `⏭ The answer was **${activeCard.term}** (${activeCard.definition}). Here's the next one!`,
        });
        startQuizQuestion();
        render();
        return;
      }

      if (isAnswerCorrect(text, activeCard.term)) {
        rightCount++;
        messages.push({
          role: "bot",
          text: isVi
            ? `✅ Chuẩn luôn! **${activeCard.term}** = ${activeCard.definition}. (Đúng ${rightCount}/${askedCount})`
            : `✅ Spot on! **${activeCard.term}** = ${activeCard.definition}. (Score ${rightCount}/${askedCount})`,
        });
        onActivity("qtutor", 1, 100);
        startQuizQuestion();
        render();
        return;
      } else {
        messages.push({
          role: "bot",
          text: isVi
            ? `🤔 Gần đúng rồi! Nghĩa cần tìm là "${activeCard.definition}". Thử lại hoặc gõ "gợi ý" / "bỏ qua" nhé.`
            : `🤔 Not quite! The clue is "${activeCard.definition}". Try again or type "hint" / "skip".`,
        });
        render();
        return;
      }
    }

    // Conversational fallback or optional Gemini
    const aiReply = await askExternalGeminiIfConfigured(text);
    if (aiReply) {
      messages.push({ role: "bot", text: aiReply });
    } else if (low.includes("đố") || low.includes("quiz") || low.includes("hỏi")) {
      startQuizQuestion();
    } else if (low.includes("mẹo") || low.includes("tip") || low.includes("nhớ")) {
      giveMnemonic();
    } else {
      const matched = setData.cards.find(
        (c) => c.term.toLowerCase().includes(low) || c.definition.toLowerCase().includes(low)
      );
      if (matched) {
        messages.push({
          role: "bot",
          text: `📘 **${matched.term}**: ${matched.definition}.`,
        });
      } else {
        messages.push({
          role: "bot",
          text: isVi
            ? `Mình hiểu rồi! Bạn có thể bấm các nút gợi ý bên dưới như **"Đố mình 1 câu"** hoặc **"Cho mẹo nhớ"** để bắt đầu ngay.`
            : `Got it! Click one of the quick prompts below like **"Quiz me"** or **"Memory trick"** to jump right in.`,
        });
      }
    }
    render();
  }

  function render() {
    const formatMsg = (txt) =>
      escapeHtml(txt).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

    container.innerHTML = `
      <div class="study-container">
        <div class="study-topbar">
          <button class="btn btn-outline btn-sm" id="qt-exit">${isVi ? "← Quay lại" : "← Back"}</button>
          <div><strong>🤖 Q-Tutor</strong> • ${escapeHtml(setData.title)}</div>
          <span class="pill pill-primary">${settings.ai_api_key ? "Gemini Connected" : isVi ? "Chế độ Ngoại tuyến Thông minh" : "Smart Offline Mode"}</span>
        </div>

        <div class="chat-box">
          <div class="chat-messages" id="qt-msgs">
            ${messages
              .map((m) => `<div class="chat-msg ${m.role}">${formatMsg(m.text)}</div>`)
              .join("")}
          </div>

          <div class="chat-chips">
            <button class="chip-btn" id="chip-quiz">🎯 ${isVi ? "Đố mình 1 câu" : "Quiz me"}</button>
            <button class="chip-btn" id="chip-blank">🧩 ${isVi ? "Điền chỗ trống" : "Fill in blank"}</button>
            <button class="chip-btn" id="chip-tip">💡 ${isVi ? "Mẹo ghi nhớ" : "Memory trick"}</button>
            <button class="chip-btn" id="chip-summary">📋 ${isVi ? "Tóm tắt bộ thẻ" : "Summarize set"}</button>
          </div>

          <form class="chat-input-row" id="qt-form">
            <input class="input" id="qt-input" autocomplete="off"
              placeholder="${isVi ? "Nhập câu trả lời hoặc hỏi Q-Tutor..." : "Type your answer or ask Q-Tutor..."}" />
            <button type="submit" class="btn btn-primary">${isVi ? "Gửi" : "Send"}</button>
          </form>
        </div>
      </div>
    `;

    const msgBox = container.querySelector("#qt-msgs");
    msgBox.scrollTop = msgBox.scrollHeight;

    container.querySelector("#qt-exit").addEventListener("click", onExit);
    container.querySelector("#chip-quiz").addEventListener("click", () => {
      startQuizQuestion();
      render();
    });
    container.querySelector("#chip-blank").addEventListener("click", () => {
      fillBlankChallenge();
      render();
    });
    container.querySelector("#chip-tip").addEventListener("click", () => {
      giveMnemonic();
      render();
    });
    container.querySelector("#chip-summary").addEventListener("click", () => {
      const preview = setData.cards
        .slice(0, 5)
        .map((c) => `**${c.term}** (${c.definition})`)
        .join(" • ");
      messages.push({
        role: "bot",
        text: isVi
          ? `📚 Học phần này có ${setData.cards.length} thẻ. Tiêu biểu: ${preview}`
          : `📚 This set has ${setData.cards.length} cards. Highlights: ${preview}`,
      });
      render();
    });

    const inp = container.querySelector("#qt-input");
    inp.focus();
    container.querySelector("#qt-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const val = inp.value;
      inp.value = "";
      handleUserInput(val);
    });
  }

  render();
  return () => {};
}
