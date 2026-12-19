
/*
 * Universe AI - Learning Engine V1
 * Safe knowledge analysis and learning utilities
 * Does not modify the existing Gemini chat system.
 */

const CONFIG = {
  version: "1.0.0",
  maxTextLength: 12000,
  minConfidence: 0.60
};

// 1. วิเคราะห์คำถามและวางแผนการค้นหาความรู้
export function analyzeQuery(message) {
  const query = String(message || "").trim();

  if (!query) {
    return {
      success: false,
      error: "กรุณาป้อนคำถาม"
    };
  }

  return {
    success: true,
    query: query.slice(0, CONFIG.maxTextLength),
    language: /[\u0E00-\u0E7F]/.test(query) ? "th" : "en",
    tasks: [
      "understand_question",
      "find_relevant_knowledge",
      "check_sources",
      "evaluate_answer"
    ],
    engineVersion: CONFIG.version
  };
}

// 2. ตรวจสอบแหล่งข้อมูลที่อนุญาต
export function validateSource(sourceUrl, allowedDomains = []) {
  try {
    const url = new URL(sourceUrl);

    if (url.protocol !== "https:") {
      return { valid: false, reason: "ต้องใช้ HTTPS" };
    }

    const domain = url.hostname.toLowerCase();

    const allowed = allowedDomains.some(item => {
      const host = item.toLowerCase();
      return domain === host || domain.endsWith("." + host);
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

// 3. สร้างรายการความรู้พร้อมแหล่งที่มา
export function createKnowledgeRecord({
  title,
  content,
  source,
  category = "general"
}) {
  const text = String(content || "").trim();

  if (!text || text.length > CONFIG.maxTextLength) {
    return {
      success: false,
      error: "เนื้อหาว่างเปล่าหรือยาวเกินกำหนด"
    };
  }

  return {
    success: true,
    record: {
      id: createId(),
      title: String(title || "Untitled").slice(0, 200),
      content: text,
      source: String(source || "unknown"),
      category: String(category).slice(0, 100),
      createdAt: new Date().toISOString(),
      status: "pending_review",
      version: CONFIG.version
    }
  };
}

// 4. ประเมินคุณภาพความรู้
export function evaluateKnowledge({
  relevance = 0,
  reliability = 0,
  completeness = 0
}) {
  const values = [relevance, reliability, completeness];

  if (values.some(v => !Number.isFinite(v) || v < 0 || v > 1)) {
    return {
      success: false,
      error: "คะแนนต้องอยู่ระหว่าง 0 ถึง 1"
    };
  }

  const score =
    relevance * 0.4 +
    reliability * 0.4 +
    completeness * 0.2;

  return {
    success: true,
    score: Number(score.toFixed(2)),
    recommendedStatus:
      score >= CONFIG.minConfidence
        ? "eligible_for_review"
        : "needs_improvement"
  };
}

// 5. บันทึกความคิดเห็นเพื่อปรับปรุงระบบ
export function recordFeedback({
  question,
  answer,
  rating,
  comment = ""
}) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return {
      success: false,
      error: "คะแนนต้องอยู่ระหว่าง 1 ถึง 5"
    };
  }

  return {
    success: true,
    feedback: {
      id: createId(),
      question: String(question || "").slice(0, 2000),
      answer: String(answer || "").slice(0, 5000),
      rating,
      comment: String(comment).slice(0, 1000),
      createdAt: new Date().toISOString(),
      status: "recorded"
    }
  };
}

// 6. เสนอแนวทางพัฒนาระบบจากคะแนน
export function suggestImprovement(evaluations = []) {
  if (!Array.isArray(evaluations) || evaluations.length === 0) {
    return {
      success: true,
      suggestions: ["รวบรวมผลการประเมินก่อนเริ่มปรับปรุง"]
    };
  }

  const average =
    evaluations.reduce((sum, item) => sum + item.rating, 0) /
    evaluations.length;

  const suggestions = [];

  if (average < 3) {
    suggestions.push("ตรวจสอบความถูกต้องของคำตอบ");
    suggestions.push("ปรับปรุงแหล่งข้อมูลความรู้");
  } else if (average < 4) {
    suggestions.push("เพิ่มความครบถ้วนของข้อมูล");
    suggestions.push("ทดสอบคำถามเพิ่มเติม");
  } else {
    suggestions.push("รักษาคุณภาพคำตอบและติดตามผลต่อเนื่อง");
  }

  return {
    success: true,
    averageRating: Number(average.toFixed(2)),
    suggestions,
    requiresHumanApproval: true
  };
}

// สร้าง ID สำหรับข้อมูลแต่ละรายการ
function createId() {
  return "universe_" +
    Date.now().toString(36) +
    "_" +
    Math.random().toString(36).slice(2, 9);
}
