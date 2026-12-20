/*
 * Universe AI - Learning Engine 2.0.0
 * Safe knowledge preparation, evaluation and feedback utilities.
 * This module is separate from the live Cloudflare Worker until imported there.
 */

const CONFIG = Object.freeze({
  version: "2.0.0",
  maxTextLength: 12000,
  minConfidence: 0.60,
  maxTerms: 20
});

const TERM_GROUPS = [
  ["จักรวาล", "universe"],
  ["ความจำ", "ความทรงจำ", "memory", "จำได้"],
  ["ฐานข้อมูล", "database", "d1"],
  ["คลาวด์แฟลร์", "cloudflare"],
  ["เรียนรู้", "learning", "การเรียนรู้"],
  ["เอไอ", "ai", "ปัญญาประดิษฐ์"],
  ["ระบบ", "system"],
  ["ประวัติ", "history", "บทสนทนา"],
  ["คำตอบ", "answer", "ตอบกลับ"],
  ["ความคิดเห็น", "feedback", "คะแนน"]
];

function cleanText(value, max = CONFIG.maxTextLength) {
  return String(value ?? "").trim().slice(0, max);
}

function createId() {
  return "universe_" + crypto.randomUUID();
}

// Normalize text while preserving Thai and other Unicode letters.
export function normalizeQuery(message) {
  return cleanText(message)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Expand common Thai/English concepts into searchable terms.
export function expandQuery(message) {
  const query = normalizeQuery(message);
  if (!query) return [];

  const terms = new Set([query]);
  for (const group of TERM_GROUPS) {
    if (group.some(term => query.includes(normalizeQuery(term)))) {
      for (const term of group) terms.add(normalizeQuery(term));
    }
  }

  for (const word of query.split(" ")) {
    if (word.length >= 2) terms.add(word);
  }
  return [...terms].filter(Boolean).slice(0, CONFIG.maxTerms);
}

// Analyze an incoming question and provide a safe retrieval plan.
export function analyzeQuery(message) {
  const query = cleanText(message);
  if (!query) return { success: false, error: "กรุณาป้อนคำถาม" };

  return {
    success: true,
    query,
    normalizedQuery: normalizeQuery(query),
    searchTerms: expandQuery(query),
    language: /[\u0E00-\u0E7F]/.test(query) ? "th" : "en",
    tasks: [
      "understand_question",
      "expand_search_terms",
      "find_relevant_knowledge",
      "check_sources",
      "evaluate_answer"
    ],
    engineVersion: CONFIG.version
  };
}

// Validate HTTPS sources against an explicit allowlist.
export function validateSource(sourceUrl, allowedDomains = []) {
  try {
    const url = new URL(sourceUrl);
    if (url.protocol !== "https:") {
      return { valid: false, reason: "ต้องใช้ HTTPS" };
    }

    const domain = url.hostname.toLowerCase();
    const allowed = Array.isArray(allowedDomains) && allowedDomains.some(item => {
      const host = String(item).toLowerCase().replace(/^\.+|\.+$/g, "");
      return host && (domain === host || domain.endsWith("." + host));
    });

    return {
      valid: allowed,
      domain,
      reason: allowed ? "แหล่งข้อมูลได้รับอนุญาต" : "ไม่อยู่ในรายการที่อนุญาต"
    };
  } catch {
    return { valid: false, reason: "URL ไม่ถูกต้อง" };
  }
}

// Create knowledge in pending state; this function never auto-approves it.
export function createKnowledgeRecord({
  title,
  content,
  source,
  category = "general"
} = {}) {
  const text = cleanText(content);
  if (!text) return { success: false, error: "เนื้อหาว่างเปล่า" };
  if (String(content).length > CONFIG.maxTextLength) {
    return { success: false, error: "เนื้อหายาวเกินกำหนด" };
  }

  return {
    success: true,
    record: {
      id: createId(),
      title: cleanText(title || "Untitled", 200),
      content: text,
      source: cleanText(source || "unknown", 500),
      category: cleanText(category || "general", 100),
      createdAt: new Date().toISOString(),
      status: "pending_review",
      version: CONFIG.version
    }
  };
}

// Score evidence quality. A high score only makes a record eligible for review.
export function evaluateKnowledge({
  relevance = 0,
  reliability = 0,
  completeness = 0
} = {}) {
  const values = [relevance, reliability, completeness];
  if (values.some(v => !Number.isFinite(v) || v < 0 || v > 1)) {
    return { success: false, error: "คะแนนต้องอยู่ระหว่าง 0 ถึง 1" };
  }

  const score = relevance * 0.4 + reliability * 0.4 + completeness * 0.2;
  return {
    success: true,
    score: Number(score.toFixed(2)),
    recommendedStatus: score >= CONFIG.minConfidence
      ? "eligible_for_review"
      : "needs_improvement",
    requiresHumanApproval: true
  };
}

// Validate and normalize feedback before it is stored by the API.
export function recordFeedback({
  question,
  answer,
  rating,
  comment = ""
} = {}) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { success: false, error: "คะแนนต้องอยู่ระหว่าง 1 ถึง 5" };
  }

  return {
    success: true,
    feedback: {
      id: createId(),
      question: cleanText(question, 2000),
      answer: cleanText(answer, 5000),
      rating,
      comment: cleanText(comment, 1000),
      createdAt: new Date().toISOString(),
      status: "recorded"
    }
  };
}

// Summarize feedback and recommend human-reviewed improvements.
export function suggestImprovement(evaluations = []) {
  if (!Array.isArray(evaluations) || evaluations.length === 0) {
    return {
      success: true,
      sampleSize: 0,
      suggestions: ["รวบรวมผลการประเมินก่อนเริ่มปรับปรุง"],
      requiresHumanApproval: true
    };
  }

  const valid = evaluations
    .map(item => Number(item?.rating))
    .filter(rating => Number.isInteger(rating) && rating >= 1 && rating <= 5);

  if (!valid.length) {
    return { success: false, error: "ไม่พบคะแนนที่ถูกต้อง" };
  }

  const average = valid.reduce((sum, rating) => sum + rating, 0) / valid.length;
  const suggestions = [];

  if (average < 3) {
    suggestions.push("ตรวจสอบความถูกต้องของคำตอบ", "ปรับปรุงแหล่งข้อมูลความรู้");
  } else if (average < 4) {
    suggestions.push("เพิ่มความครบถ้วนของข้อมูล", "ทดสอบคำถามเพิ่มเติม");
  } else {
    suggestions.push("รักษาคุณภาพคำตอบและติดตามผลต่อเนื่อง");
  }

  return {
    success: true,
    sampleSize: valid.length,
    averageRating: Number(average.toFixed(2)),
    suggestions,
    requiresHumanApproval: true
  };
}

export const learningEngineVersion = CONFIG.version;
