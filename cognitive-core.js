/*
 * Universe AI Cognitive Core 1.0.0
 * Orchestrates the model, memory, skills, planning and review.
 * This is a control layer around an LLM, not a conscious mind.
 */
import { buildSkillContext } from "./skill-engine.js";
import { analyzeQuery } from "./learning-engine.js";

const VERSION = "1.0.0";
const clean = (value, max = 4000) => String(value ?? "").trim().slice(0, max);

export function classifyTask(message) {
  const q = clean(message).toLowerCase();
  if (!q) return "general";
  if (/(โค้ด|code|debug|api|cloudflare|github|deploy|โปรแกรม)/i.test(q)) return "engineering";
  if (/(ค้นหา|ค้นคว้า|ล่าสุด|ข่าว|อ้างอิง|research|source)/i.test(q)) return "research";
  if (/(จำ|ความจำ|ฐานความรู้|knowledge|memory|เรียนรู้)/i.test(q)) return "knowledge";
  if (/(วางแผน|แผนงาน|ขั้นตอน|plan|roadmap)/i.test(q)) return "planning";
  if (/(วิเคราะห์|เปรียบเทียบ|ประเมิน|analy[sz]e|compare)/i.test(q)) return "analysis";
  return "general";
}

export function prepareCognition({ message, memories = [], history = [], skillLimit = 3 } = {}) {
  const task = clean(message, 12000);
  if (!task) return { success: false, error: "กรุณาป้อนข้อความ" };
  const analysis = analyzeQuery(task);
  const skills = buildSkillContext(task, skillLimit);
  const safeMemories = Array.isArray(memories)
    ? memories.slice(0, 8).map(item => ({
        title: clean(item?.title, 160),
        content: clean(item?.content, 1200),
        source: clean(item?.source, 200)
      })).filter(item => item.title || item.content)
    : [];
  const safeHistory = Array.isArray(history)
    ? history.slice(-8).map(item => ({
        role: item?.role === "assistant" ? "assistant" : "user",
        content: clean(item?.content ?? item?.message, 2000)
      })).filter(item => item.content)
    : [];
  const plan = [
    "ทำความเข้าใจเป้าหมายและข้อจำกัดของผู้ใช้",
    "เลือกทักษะและความทรงจำที่เกี่ยวข้อง",
    "วิเคราะห์ข้อมูลและแยกข้อเท็จจริงจากข้อสันนิษฐาน",
    "สร้างคำตอบหรือแผนปฏิบัติที่ตรวจสอบได้",
    "ตรวจความถูกต้อง ความปลอดภัย และความครบถ้วนก่อนตอบ"
  ];
  return {
    success: true, coreVersion: VERSION, taskType: classifyTask(task),
    task: analysis, plan, skillContext: skills, memories: safeMemories, history: safeHistory,
    policy: {
      doNotInventSources: true, doNotExposeSecrets: true,
      externalActionsRequireAuthorization: true, knowledgeRequiresReview: true,
      modelWeightsAreNotModified: true
    }
  };
}

export function reviewResponse({ answer, message } = {}) {
  const response = clean(answer, 12000);
  const question = clean(message, 12000);
  if (!response) return { success: false, error: "ไม่มีคำตอบให้ตรวจสอบ" };
  const checks = {
    hasAnswer: response.length > 0,
    addressesQuestion: Boolean(question) && response.length > 20,
    uncertaintyDisclosed: /(ไม่แน่ใจ|ยังยืนยันไม่ได้|อาจ|ข้อจำกัด|cannot verify|uncertain)/i.test(response),
    sourceClaimsNeedCitation: /(จากการวิจัย|งานวิจัยระบุ|according to|แหล่งข่าว|รายงานว่า)/i.test(response),
    reviewNeeded: true
  };
  const warnings = [];
  if (!checks.addressesQuestion) warnings.push("ตรวจว่าคำตอบตอบตรงคำถามหรือไม่");
  if (checks.sourceClaimsNeedCitation) warnings.push("ตรวจแหล่งอ้างอิงของข้อกล่าวอ้าง");
  if (response.length < 40) warnings.push("คำตอบอาจสั้นเกินไป");
  return { success: true, checks, warnings, verdict: "needs_external_or_human_validation" };
}

export function createReflection({ message, answer, rating, correction = "" } = {}) {
  if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5))
    return { success: false, error: "คะแนนต้องอยู่ระหว่าง 1 ถึง 5" };
  const question = clean(message, 2000);
  const response = clean(answer, 5000);
  if (!question || !response) return { success: false, error: "ต้องมีทั้งคำถามและคำตอบ" };
  return {
    success: true,
    event: {
      type: "interaction_reflection", taskType: classifyTask(question),
      question, answer: response, rating: rating ?? null,
      correction: clean(correction, 2000), status: "pending_review",
      createdAt: new Date().toISOString(), coreVersion: VERSION
    },
    requiresHumanApproval: true
  };
}
export const cognitiveCoreVersion = VERSION;
