/**
 * Browser-native API & localStorage database adapter for static hosting (GitHub Pages, Netlify, Vercel).
 * Mirrors the exact REST endpoints of server.py so the app works identically without any backend.
 */

const STORAGE_KEY = "quiz_app_db_v1";

function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nowIso() {
  return new Date().toISOString().slice(0, 19);
}

function createInitialDb() {
  const today = new Date();
  const dayOffset = (n) => {
    const d = new Date(today);
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  };

  const db = {
    nextId: 100,
    settings: {
      lang: "vi",
      theme: "light",
      daily_goal: "20",
      tts_rate: "1.0",
      user_name: "Bạn",
      ai_api_key: "",
      ai_model: "gemini-2.5-flash",
    },
    folders: [
      { id: 1, name: "Ngoại ngữ & IELTS", description: "Tổng hợp từ vựng tiếng Anh và tiếng Nhật", color: "#4255FF", created_at: nowIso() },
      { id: 2, name: "Khoa học & Công nghệ", description: "Lập trình, Sinh học và Kiến thức nền tảng", color: "#10B981", created_at: nowIso() },
    ],
    classes: [
      { id: 1, name: "Lớp Ôn Thi Học Kỳ 2026", description: "Nhóm học tập chia sẻ học phần trọng tâm", school: "Quiz Academy", join_code: "QZ-2026", created_at: nowIso() },
    ],
    study_sets: [],
    cards: [],
    match_scores: [
      { id: 1, set_id: 1, player_name: "Minh Anh", time_ms: 14200, created_at: nowIso() },
      { id: 2, set_id: 1, player_name: "Quiz Bot", time_ms: 18900, created_at: nowIso() },
    ],
    study_activity: [
      { id: 1, date_str: dayOffset(2), set_id: 1, mode: "flashcards", cards_studied: 8, score_pct: 90, created_at: nowIso() },
      { id: 2, date_str: dayOffset(1), set_id: 1, mode: "flashcards", cards_studied: 10, score_pct: 92, created_at: nowIso() },
      { id: 3, date_str: dayOffset(0), set_id: 1, mode: "flashcards", cards_studied: 8, score_pct: 95, created_at: nowIso() },
    ],
  };

  const samples = [
    {
      id: 1,
      title: "IELTS Academic Vocabulary — Essential 12",
      description: "Các từ vựng học thuật xuất hiện nhiều nhất trong IELTS Reading & Writing.",
      subject: "English",
      term_lang: "en-US",
      def_lang: "vi-VN",
      folder_id: 1,
      class_id: 1,
      author: "Quiz Official",
      is_starred: true,
      cards: [
        ["Ubiquitous", "Có mặt ở khắp mọi nơi, phổ biến rộng rãi"],
        ["Mitigate", "Làm dịu bớt, giảm nhẹ tác động xấu"],
        ["Exacerbate", "Làm trầm trọng thêm, khiến tình hình tệ hơn"],
        ["Pragmatic", "Thực tế, chú trọng tính hiệu quả hơn lý thuyết"],
        ["Ambiguous", "Mơ hồ, có thể hiểu theo nhiều nghĩa khác nhau"],
        ["Resilient", "Kiên cường, nhanh chóng phục hồi sau khó khăn"],
        ["Discrepancy", "Sự khác biệt, sự không nhất quán giữa hai số liệu"],
        ["Proliferate", "Sinh sôi nảy nở, gia tăng nhanh chóng về số lượng"],
        ["Substantiate", "Chứng minh, đưa ra bằng chứng xác thực"],
        ["Ephemeral", "Ngắn ngủi, chóng tàn, chỉ tồn tại trong thời gian ngắn"],
        ["Alleviate", "Làm giảm bớt (nỗi đau, gánh nặng, khó khăn)"],
        ["Unprecedented", "Chưa từng có tiền lệ trước đây"],
      ],
    },
    {
      id: 2,
      title: "Python & Web Development Core",
      description: "Khái niệm cốt lõi về lập trình Python, HTTP, API và cấu trúc dữ liệu.",
      subject: "Computer Science",
      term_lang: "en-US",
      def_lang: "vi-VN",
      folder_id: 2,
      class_id: 1,
      author: "Quiz Official",
      is_starred: false,
      cards: [
        ["REST API", "Kiến trúc giao tiếp client-server dùng các phương thức HTTP chuẩn như GET, POST, PUT, DELETE"],
        ["Idempotent", "Tính chất gọi một thao tác nhiều lần vẫn cho kết quả trạng thái như gọi một lần"],
        ["Closure", "Hàm ghi nhớ và truy cập được biến từ phạm vi cha ngay cả khi hàm cha đã kết thúc"],
        ["SQLite", "Hệ quản trị cơ sở dữ liệu quan hệ gọn nhẹ lưu trữ toàn bộ dữ liệu trong một tệp"],
        ["Asynchronous I/O", "Cơ chế xử lý tác vụ nhập/xuất không chặn luồng chính trong khi chờ phản hồi"],
        ["Hash Table", "Cấu trúc dữ liệu ánh xạ khóa-giá trị cho phép tra cứu trung bình O(1)"],
        ["CORS", "Cơ chế trình duyệt kiểm soát quyền truy cập tài nguyên từ nguồn (origin) khác"],
        ["WebSocket", "Giao thức truyền thông hai chiều liên tục giữa trình duyệt và máy chủ trên một kết nối TCP"],
      ],
    },
    {
      id: 3,
      title: "Tiếng Nhật N5 — Giao tiếp hàng ngày",
      description: "Mẫu câu và từ vựng sơ cấp JLPT N5 kèm phát âm chuẩn.",
      subject: "Japanese",
      term_lang: "ja-JP",
      def_lang: "vi-VN",
      folder_id: 1,
      class_id: null,
      author: "Sakura Sensei",
      is_starred: true,
      cards: [
        ["おはようございます", "Chào buổi sáng (lịch sự)"],
        ["ありがとうございます", "Xin cảm ơn rất nhiều"],
        ["すみません", "Xin lỗi / Làm phiền một chút"],
        ["わかりました", "Tôi đã hiểu rồi"],
        ["いくらですか", "Cái này giá bao nhiêu tiền?"],
        ["お名前は何ですか", "Tên của bạn là gì?"],
        ["おいしいです", "Ngon quá / Món này rất ngon"],
        ["がんばってください", "Hãy cố gắng lên nhé!"],
      ],
    },
    {
      id: 4,
      title: "Sinh học Tế bào & Di truyền học",
      description: "Ôn tập bào quan, cơ chế nhân đôi ADN và phân bào nguyên nhiễm/giảm nhiễm.",
      subject: "Biology",
      term_lang: "vi-VN",
      def_lang: "vi-VN",
      folder_id: 2,
      class_id: null,
      author: "Quiz Science",
      is_starred: false,
      cards: [
        ["Ti thể (Mitochondria)", "Bào quan tạo năng lượng ATP chính cho tế bào thông qua hô hấp tế bào"],
        ["Ribosome", "Bào quan không có màng, nơi tổng hợp chuỗi polypeptide (protein) từ mRNA"],
        ["Lục lạp (Chloroplast)", "Bào quan ở thực vật chứa diệp lục thực hiện quá trình quang hợp"],
        ["ADN Polymerase", "Enzyme xúc tác tổng hợp mạch ADN mới theo chiều 5' -> 3'"],
        ["Phiên mã (Transcription)", "Quá trình tổng hợp phân tử ARN dựa trên mạch khuôn của gen ADN"],
        ["Dịch mã (Translation)", "Quá trình giải mã trình tự codon trên mRNA thành chuỗi axit amin"],
        ["Nguyên phân (Mitosis)", "Hình thức phân bào tạo ra 2 tế bào con có bộ NST giống hệt tế bào mẹ"],
        ["Lưới nội chất hạt", "Hệ thống màng có đính ribosome chuyên tổng hợp protein tiết và protein màng"],
      ],
    },
  ];

  let cardSeq = 1;
  for (const s of samples) {
    db.study_sets.push({
      id: s.id,
      title: s.title,
      description: s.description,
      subject: s.subject,
      term_lang: s.term_lang,
      def_lang: s.def_lang,
      folder_id: s.folder_id,
      class_id: s.class_id,
      author: s.author,
      is_starred: s.is_starred,
      is_public: true,
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    s.cards.forEach(([term, definition], idx) => {
      db.cards.push({
        id: cardSeq++,
        set_id: s.id,
        term,
        definition,
        image_url: "",
        position: idx,
        is_starred: idx === 0,
        mastery_level: idx < 2 ? 3 : idx < 4 ? 1 : 0,
        correct_count: 0,
        wrong_count: 0,
        last_studied_at: null,
      });
    });
  }
  return db;
}

function loadDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  const fresh = createInitialDb();
  saveDb(fresh);
  return fresh;
}

function saveDb(db) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

export function exportFullBackup() {
  return JSON.stringify(loadDb(), null, 2);
}

export function importFullBackup(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || !Array.isArray(parsed.study_sets) || !Array.isArray(parsed.cards)) {
    throw new Error("Tệp sao lưu không hợp lệ");
  }
  saveDb(parsed);
}

function computeStreak(db) {
  const dates = new Set(db.study_activity.map((a) => a.date_str));
  if (!dates.size) return 0;
  const cursor = new Date();
  if (!dates.has(cursor.toISOString().slice(0, 10))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let streak = 0;
  while (dates.has(cursor.toISOString().slice(0, 10))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function serializeSet(s, db) {
  const setCards = db.cards
    .filter((c) => c.set_id === s.id)
    .sort((a, b) => a.position - b.position || a.id - b.id);
  return {
    ...s,
    is_starred: Boolean(s.is_starred),
    is_public: Boolean(s.is_public),
    card_count: setCards.length,
    mastered_count: setCards.filter((c) => c.mastery_level === 3).length,
    learning_count: setCards.filter((c) => c.mastery_level === 1 || c.mastery_level === 2).length,
    starred_count: setCards.filter((c) => c.is_starred).length,
    preview_cards: setCards.slice(0, 3).map((c) => ({ id: c.id, term: c.term, definition: c.definition })),
  };
}

function parseMagicNotesClient(rawText) {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const cards = [];
  const bullets = [];

  for (const ln of lines) {
    const cleaned = ln.replace(/^[-*•\d.)\s]+/, "").trim();
    if (!cleaned) continue;

    const m = cleaned.match(/^(.{2,80}?)\s*(?:\t|::|->|—|–|:|\s-\s|=)\s*(.{2,})$/);
    if (m) {
      const term = m[1].replace(/^[*`"'\s]+|[*`"'\s]+$/g, "");
      const definition = m[2].trim();
      if (term && definition && term.toLowerCase() !== definition.toLowerCase()) {
        cards.push({ term, definition });
        bullets.push(`${term}: ${definition}`);
        continue;
      }
    }

    const viM = cleaned.match(/^([A-ZÀ-Ỹa-zà-ỹ0-9\s()]{2,55}?)\s+(?:là|gồm|nghĩa là|được định nghĩa là)\s+(.{6,})$/);
    if (viM) {
      cards.push({ term: viM[1].trim(), definition: viM[2].trim() });
      bullets.push(cleaned);
      continue;
    }

    const enM = cleaned.match(/^([A-Za-z0-9\s()_-]{2,55}?)\s+(?:is|are|means|refers to)\s+(.{6,})$/);
    if (enM) {
      cards.push({ term: enM[1].trim(), definition: enM[2].trim() });
      bullets.push(cleaned);
      continue;
    }

    bullets.push(cleaned);
  }

  if (!cards.length && bullets.length >= 2) {
    bullets.slice(0, 12).forEach((item, i) => {
      const words = item.split(/\s+/);
      if (words.length > 6) {
        cards.push({ term: `Ý chính #${i + 1}: ${words.slice(0, 4).join(" ")}...`, definition: item });
      }
    });
  }

  return { cards: cards.slice(0, 50), summary: bullets.slice(0, 8) };
}

async function callGeminiVisionBrowser(rawB64, mimeType, apiKey, model, termLang, defLang, hint) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const extra = hint ? `\nGhi chú thêm từ người dùng: ${hint}` : "";
  const prompt =
    "Bạn là trợ lý học tập thông minh cho ứng dụng Quiz. Hãy quan sát kỹ hình ảnh được cung cấp.\n" +
    `- Nếu ảnh chụp danh sách từ vựng, trang sách, bảng viết tay, slide hoặc ghi chú: hãy trích xuất toàn bộ các từ vựng/thuật ngữ (ngôn ngữ ${termLang}) và định nghĩa/nghĩa tiếng ${defLang} thật chính xác.\n` +
    `- Nếu ảnh chụp đồ vật, cảnh vật, sơ đồ hoặc biển hiệu thực tế: hãy nhận diện các sự vật/khái niệm/từ vựng nổi bật trong ảnh (bằng ${termLang}) kèm nghĩa/giải thích dễ hiểu (bằng ${defLang}).\n` +
    `${extra}\n` +
    "Trả về DUY NHẤT một JSON object hợp lệ với cấu trúc:\n" +
    '{"title": "Tiêu đề ngắn gọn cho học phần", "subject": "English hoặc General/Biology/Computer Science/Japanese...", "summary": ["Ý tóm tắt 1"], "cards": [{"term": "...", "definition": "..."}]}';

  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: rawB64 } }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
    }),
  });
  if (!resp.ok) {
    const errTxt = await resp.text();
    throw new Error(`Gemini API HTTP ${resp.status}: ${errTxt.slice(0, 200)}`);
  }
  const data = await resp.json();
  let txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  txt = txt.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  const parsed = JSON.parse(txt);
  const cards = (parsed.cards || [])
    .map((c) => ({ term: String(c.term || "").trim(), definition: String(c.definition || "").trim() }))
    .filter((c) => c.term);

  return {
    engine: "gemini",
    title: String(parsed.title || "Học phần từ hình ảnh").trim(),
    subject: String(parsed.subject || "General").trim(),
    summary: (parsed.summary || []).map(String).slice(0, 6),
    cards: cards.slice(0, 60),
    raw_text: "",
  };
}

let tesseractLoadingPromise = null;
function loadTesseractCdn() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractLoadingPromise) {
    tesseractLoadingPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => reject(new Error("Không thể tải thư viện OCR trình duyệt (Tesseract.js). Hãy kiểm tra mạng hoặc nhập Gemini API Key."));
      document.head.appendChild(s);
    });
  }
  return tesseractLoadingPromise;
}

async function runBrowserOcr(dataUrl, termLang) {
  const Tesseract = await loadTesseractCdn();
  const tessLang = termLang.startsWith("vi") ? "vie+eng" : termLang.startsWith("ja") ? "jpn+eng" : "eng";
  const res = await Tesseract.recognize(dataUrl, tessLang);
  const rawText = (res?.data?.text || "").trim();
  const parsed = parseMagicNotesClient(rawText);
  let cards = parsed.cards;
  if (!cards.length && rawText) {
    cards = rawText
      .split(/\r?\n/)
      .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
      .filter((l) => l.length >= 2)
      .slice(0, 30)
      .map((l) => ({ term: l, definition: "" }));
  }
  return {
    engine: "ocr",
    title: `Từ vựng từ ảnh (${todayStr()})`,
    subject: termLang.startsWith("en") ? "English" : "General",
    summary: parsed.summary.length ? parsed.summary : rawText.split(/\r?\n/).filter(Boolean).slice(0, 6),
    cards: cards.slice(0, 50),
    raw_text: rawText,
  };
}

export async function localApiHandler(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};
  const [path, queryStr] = url.split("?");
  const db = loadDb();

  if (method === "GET" && path === "/api/bootstrap") {
    const today = todayStr();
    const todayCards = db.study_activity
      .filter((a) => a.date_str === today)
      .reduce((acc, a) => acc + (a.cards_studied || 0), 0);
    const sets = [...db.study_sets]
      .sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || "") || b.id - a.id)
      .map((s) => serializeSet(s, db));
    return {
      settings: db.settings,
      folders: [...db.folders].sort((a, b) => b.id - a.id),
      classes: [...db.classes].sort((a, b) => b.id - a.id),
      study_sets: sets,
      streak: computeStreak(db),
      today_cards: todayCards,
      recent_activity: [...db.study_activity].slice(-12).reverse(),
    };
  }

  let m = path.match(/^\/api\/sets\/(\d+)$/);
  if (m && method === "GET") {
    const sid = Number(m[1]);
    const row = db.study_sets.find((s) => s.id === sid);
    if (!row) throw new Error("Study set not found");
    const cards = db.cards.filter((c) => c.set_id === sid).sort((a, b) => a.position - b.position || a.id - b.id);
    const leaderboard = db.match_scores.filter((r) => r.set_id === sid).sort((a, b) => a.time_ms - b.time_ms).slice(0, 10);
    return { ...serializeSet(row, db), cards, leaderboard };
  }

  if (method === "GET" && path === "/api/search") {
    const q = (new URLSearchParams(queryStr || "").get("q") || "").trim().toLowerCase();
    if (!q) return { sets: [], cards: [] };
    const matchedIds = new Set(
      db.cards.filter((c) => c.term.toLowerCase().includes(q) || c.definition.toLowerCase().includes(q)).map((c) => c.set_id)
    );
    const sets = db.study_sets
      .filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          (s.description || "").toLowerCase().includes(q) ||
          (s.subject || "").toLowerCase().includes(q) ||
          matchedIds.has(s.id)
      )
      .map((s) => serializeSet(s, db));
    return { sets };
  }

  if (method === "POST" && path === "/api/sets") {
    const title = (body.title || "").trim() || "Học phần chưa đặt tên";
    const cardsIn = body.cards || [];
    if (!cardsIn.length) throw new Error("Cần ít nhất 1 thẻ ghi nhớ");
    const sid = ++db.nextId;
    const newSet = {
      id: sid,
      title,
      description: (body.description || "").trim(),
      subject: (body.subject || "General").trim(),
      term_lang: body.term_lang || "en-US",
      def_lang: body.def_lang || "vi-VN",
      folder_id: body.folder_id || null,
      class_id: body.class_id || null,
      author: body.author || db.settings.user_name || "Bạn",
      is_starred: false,
      is_public: true,
      created_at: nowIso(),
      updated_at: nowIso(),
    };
    db.study_sets.push(newSet);
    cardsIn.forEach((c, idx) => {
      const term = (c.term || "").trim();
      const definition = (c.definition || "").trim();
      if (!term && !definition) return;
      db.cards.push({
        id: ++db.nextId,
        set_id: sid,
        term: term || "...",
        definition: definition || "...",
        image_url: (c.image_url || "").trim(),
        position: idx,
        is_starred: Boolean(c.is_starred),
        mastery_level: 0,
        correct_count: 0,
        wrong_count: 0,
        last_studied_at: null,
      });
    });
    saveDb(db);
    return serializeSet(newSet, db);
  }

  if (m && method === "PUT") {
    const sid = Number(m[1]);
    const existing = db.study_sets.find((s) => s.id === sid);
    if (!existing) throw new Error("Not found");
    existing.title = (body.title || existing.title).trim();
    if ("description" in body) existing.description = (body.description || "").trim();
    existing.subject = (body.subject || existing.subject).trim();
    existing.term_lang = body.term_lang || existing.term_lang;
    existing.def_lang = body.def_lang || existing.def_lang;
    if ("folder_id" in body) existing.folder_id = body.folder_id;
    if ("class_id" in body) existing.class_id = body.class_id;
    existing.updated_at = nowIso();

    if (Array.isArray(body.cards)) {
      const oldMap = new Map(db.cards.filter((c) => c.set_id === sid).map((c) => [c.id, c]));
      db.cards = db.cards.filter((c) => c.set_id !== sid);
      body.cards.forEach((c, idx) => {
        const term = (c.term || "").trim();
        const definition = (c.definition || "").trim();
        if (!term && !definition) return;
        const old = c.id ? oldMap.get(Number(c.id)) : null;
        db.cards.push({
          id: old ? old.id : ++db.nextId,
          set_id: sid,
          term: term || "...",
          definition: definition || "...",
          image_url: (c.image_url || "").trim(),
          position: idx,
          is_starred: Boolean(c.is_starred),
          mastery_level: old ? old.mastery_level : 0,
          correct_count: old ? old.correct_count : 0,
          wrong_count: old ? old.wrong_count : 0,
          last_studied_at: old ? old.last_studied_at : null,
        });
      });
    }
    saveDb(db);
    return serializeSet(existing, db);
  }

  if (m && method === "DELETE") {
    const sid = Number(m[1]);
    db.study_sets = db.study_sets.filter((s) => s.id !== sid);
    db.cards = db.cards.filter((c) => c.set_id !== sid);
    db.match_scores = db.match_scores.filter((r) => r.set_id !== sid);
    saveDb(db);
    return { ok: true };
  }

  m = path.match(/^\/api\/sets\/(\d+)\/duplicate$/);
  if (m && method === "POST") {
    const sid = Number(m[1]);
    const orig = db.study_sets.find((s) => s.id === sid);
    if (!orig) throw new Error("Not found");
    const newId = ++db.nextId;
    const clone = { ...orig, id: newId, title: `${orig.title} (Bản sao)`, author: db.settings.user_name || "Bạn", created_at: nowIso(), updated_at: nowIso() };
    db.study_sets.push(clone);
    db.cards
      .filter((c) => c.set_id === sid)
      .forEach((c) => {
        db.cards.push({ ...c, id: ++db.nextId, set_id: newId, mastery_level: 0, correct_count: 0, wrong_count: 0 });
      });
    saveDb(db);
    return serializeSet(clone, db);
  }

  m = path.match(/^\/api\/sets\/(\d+)\/reset-progress$/);
  if (m && method === "POST") {
    const sid = Number(m[1]);
    db.cards.filter((c) => c.set_id === sid).forEach((c) => {
      c.mastery_level = 0;
      c.correct_count = 0;
      c.wrong_count = 0;
    });
    saveDb(db);
    return { ok: true };
  }

  m = path.match(/^\/api\/sets\/(\d+)\/star$/);
  if (m && method === "PATCH") {
    const s = db.study_sets.find((x) => x.id === Number(m[1]));
    if (!s) throw new Error("Not found");
    s.is_starred = !s.is_starred;
    saveDb(db);
    return { is_starred: s.is_starred };
  }

  m = path.match(/^\/api\/cards\/(\d+)\/star$/);
  if (m && method === "PATCH") {
    const c = db.cards.find((x) => x.id === Number(m[1]));
    if (!c) throw new Error("Not found");
    c.is_starred = !c.is_starred;
    saveDb(db);
    return { is_starred: c.is_starred };
  }

  if (method === "POST" && path === "/api/cards/progress") {
    for (const u of body.updates || []) {
      const c = db.cards.find((x) => x.id === Number(u.card_id));
      if (!c) continue;
      if ("mastery_level" in u) {
        c.mastery_level = Math.max(0, Math.min(3, Number(u.mastery_level)));
      } else {
        c.mastery_level = u.correct ? Math.min(3, c.mastery_level + 1) : Math.max(0, c.mastery_level - 1);
      }
      if (u.correct) c.correct_count++;
      if (u.correct === false) c.wrong_count++;
      c.last_studied_at = nowIso();
    }
    saveDb(db);
    return { ok: true };
  }

  if (method === "POST" && path === "/api/match-scores") {
    const sid = Number(body.set_id);
    db.match_scores.push({
      id: ++db.nextId,
      set_id: sid,
      player_name: (body.player_name || "Bạn").trim() || "Bạn",
      time_ms: Number(body.time_ms),
      created_at: nowIso(),
    });
    saveDb(db);
    const leaderboard = db.match_scores.filter((r) => r.set_id === sid).sort((a, b) => a.time_ms - b.time_ms).slice(0, 10);
    return { leaderboard };
  }

  if (method === "POST" && path === "/api/activity") {
    const today = todayStr();
    db.study_activity.push({
      id: ++db.nextId,
      date_str: today,
      set_id: body.set_id || null,
      mode: body.mode || "flashcards",
      cards_studied: Number(body.cards_studied || 0),
      score_pct: Number(body.score_pct || 100),
      created_at: nowIso(),
    });
    saveDb(db);
    const today_cards = db.study_activity.filter((a) => a.date_str === today).reduce((acc, a) => acc + (a.cards_studied || 0), 0);
    return { streak: computeStreak(db), today_cards };
  }

  if (method === "POST" && path === "/api/folders") {
    const name = (body.name || "").trim();
    if (!name) throw new Error("Folder name required");
    const folder = { id: ++db.nextId, name, description: (body.description || "").trim(), color: body.color || "#4255FF", created_at: nowIso() };
    db.folders.push(folder);
    saveDb(db);
    return folder;
  }

  m = path.match(/^\/api\/folders\/(\d+)$/);
  if (m && method === "DELETE") {
    const fid = Number(m[1]);
    db.folders = db.folders.filter((f) => f.id !== fid);
    db.study_sets.forEach((s) => { if (s.folder_id === fid) s.folder_id = null; });
    saveDb(db);
    return { ok: true };
  }

  if (method === "POST" && path === "/api/classes") {
    const name = (body.name || "").trim();
    if (!name) throw new Error("Class name required");
    const code = (body.join_code || "").trim() || `QZ-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const cls = { id: ++db.nextId, name, description: (body.description || "").trim(), school: (body.school || "Quiz Academy").trim(), join_code: code, created_at: nowIso() };
    db.classes.push(cls);
    saveDb(db);
    return cls;
  }

  m = path.match(/^\/api\/classes\/(\d+)$/);
  if (m && method === "DELETE") {
    const cid = Number(m[1]);
    db.classes = db.classes.filter((c) => c.id !== cid);
    db.study_sets.forEach((s) => { if (s.class_id === cid) s.class_id = null; });
    saveDb(db);
    return { ok: true };
  }

  if (method === "PUT" && path === "/api/settings") {
    Object.assign(db.settings, body);
    saveDb(db);
    return db.settings;
  }

  if (method === "POST" && path === "/api/magic-notes") {
    return parseMagicNotesClient(body.text || "");
  }

  if (method === "POST" && path === "/api/magic-image") {
    const dataUrl = (body.image_base64 || "").trim();
    if (!dataUrl) throw new Error("Vui lòng chọn hoặc dán một hình ảnh");
    let rawB64 = dataUrl;
    let mimeType = body.mime_type || "image/jpeg";
    if (dataUrl.startsWith("data:") && dataUrl.includes(",")) {
      const [hdr, b64] = dataUrl.split(",", 2);
      rawB64 = b64;
      const mm = hdr.match(/data:([^;]+);/);
      if (mm) mimeType = mm[1];
    }
    const termLang = body.term_lang || "en-US";
    const defLang = body.def_lang || "vi-VN";
    const hint = (body.hint || "").trim();
    const apiKey = (body.api_key || "").trim() || (db.settings.ai_api_key || "").trim();
    const model = db.settings.ai_model || "gemini-2.5-flash";

    if (body.save_key && (body.api_key || "").trim()) {
      db.settings.ai_api_key = body.api_key.trim();
      saveDb(db);
    }

    if (apiKey) {
      try {
        return await callGeminiVisionBrowser(rawB64, mimeType, apiKey, model, termLang, defLang, hint);
      } catch (err) {
        // Fall back to Tesseract.js if Gemini fails
        console.warn("Gemini browser fallback:", err);
      }
    }
    const fullUrl = dataUrl.startsWith("data:") ? dataUrl : `data:${mimeType};base64,${rawB64}`;
    return await runBrowserOcr(fullUrl, termLang);
  }

  throw new Error(`Unsupported local endpoint: ${method} ${path}`);
}
