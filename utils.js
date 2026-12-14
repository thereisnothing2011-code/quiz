import { localApiHandler } from "./local_api.js";

let backendMode = null; // null | 'server' | 'browser'

async function detectBackendMode() {
  if (backendMode) return backendMode;
  const params = new URLSearchParams(window.location.search);
  const isLocalHost = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  if (params.get("static") === "1" || !isLocalHost || location.protocol === "file:") {
    backendMode = "browser";
    return backendMode;
  }
  try {
    const probe = await fetch("./api/bootstrap", { headers: { Accept: "application/json" } });
    const ct = probe.headers.get("content-type") || "";
    if (probe.ok && ct.includes("application/json")) {
      backendMode = "server";
      return backendMode;
    }
  } catch {
    // Fall back to browser-native storage
  }
  backendMode = "browser";
  return backendMode;
}

export function isBrowserStorageMode() {
  return backendMode === "browser";
}

export async function api(url, options = {}) {
  const mode = await detectBackendMode();
  if (mode === "browser") {
    return await localApiHandler(url, options);
  }
  const relUrl = url.startsWith("/") ? `.${url}` : url;
  const res = await fetch(relUrl, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function speak(text, lang = "en-US", rate = 1.0) {
  if (!("speechSynthesis" in window) || !text) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang || "en-US";
    utter.rate = Number(rate) || 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors on restricted browsers
  }
}

export function formatMs(ms) {
  return `${(ms / 1000).toFixed(1)}s`;
}

export function showToast(msg) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

export function normalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, "") // ignore optional parenthetical notes
    .replace(/[.,!?;:"'""''`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

/**
 * Quizlet-style smart grading:
 * - Exact match after normalization
 * - Or matches one of comma/semicolon/slash-separated synonyms
 * - Or within 1-2 typos for longer terms
 */
export function isAnswerCorrect(userInput, expected) {
  const u = normalizeText(userInput);
  if (!u) return false;
  const full = normalizeText(expected);
  if (u === full) return true;

  const variants = String(expected || "")
    .split(/[,;/]/)
    .map((v) => normalizeText(v))
    .filter(Boolean);

  for (const v of variants) {
    if (u === v) return true;
    if (v.length >= 6 && levenshtein(u, v) <= 1) return true;
    if (v.length >= 11 && levenshtein(u, v) <= 2) return true;
  }
  if (full.length >= 6 && levenshtein(u, full) <= 1) return true;
  return false;
}

export function parseBulkText(raw, termSep = "\t", cardSep = "\n") {
  const sepT = termSep === "\\t" ? "\t" : termSep;
  const sepC = cardSep === "\\n" ? "\n" : cardSep;
  return String(raw || "")
    .split(sepC)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf(sepT);
      if (idx === -1) return { term: line, definition: "" };
      return {
        term: line.slice(0, idx).trim(),
        definition: line.slice(idx + sepT.length).trim(),
      };
    })
    .filter((c) => c.term || c.definition);
}

export function pickDistractors(cards, targetCard, field = "definition", count = 3) {
  const pool = shuffle(
    cards.filter((c) => c.id !== targetCard.id && normalizeText(c[field]) !== normalizeText(targetCard[field]))
  );
  const picked = [];
  const seen = new Set([normalizeText(targetCard[field])]);
  for (const item of pool) {
    const norm = normalizeText(item[field]);
    if (!seen.has(norm)) {
      seen.add(norm);
      picked.push(item[field]);
    }
    if (picked.length >= count) break;
  }
  return picked;
}
