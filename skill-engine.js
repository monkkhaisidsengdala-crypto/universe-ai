/*
 * Universe AI Skill Engine 1.0.0
 * Portable, allowlisted Agent Skills registry.
 *
 * Skills provide task instructions and workflows; they do not execute code,
 * modify model weights, or bypass human approval. Third-party skill scripts
 * are never evaluated by this module.
 */

const SKILLS = Object.freeze([
  {
    id: "thai-english",
    name: "Thai and English communication",
    description: "Respond clearly in Thai or English, preserve user intent, and explain technical steps simply.",
    triggers: ["ภาษาไทย", "thai", "english", "แปล", "translate", "อธิบาย", "explain"],
    instruction: "ตอบด้วยภาษาที่ผู้ใช้ใช้เป็นหลัก รักษาความหมายเดิม ใช้ภาษาง่ายและแบ่งขั้นตอนเมื่อเป็นงานเทคนิค หากไม่แน่ใจให้ถามเฉพาะประเด็นสำคัญ"
  },
  {
    id: "research-and-sources",
    name: "Research and source evaluation",
    description: "Research questions, compare sources, distinguish evidence from assumptions, and cite reliable sources.",
    triggers: ["ค้นคว้า", "research", "แหล่งข้อมูล", "source", "อ้างอิง", "latest", "ล่าสุด", "เปรียบเทียบ"],
    instruction: "แยกข้อเท็จจริง ความเห็น และข้อสันนิษฐาน ตรวจวันที่และความน่าเชื่อถือของแหล่งข้อมูล ใช้แหล่งปฐมภูมิเมื่อเป็นไปได้ และระบุสิ่งที่ยังยืนยันไม่ได้"
  },
  {
    id: "knowledge-curation",
    name: "Knowledge curation and RAG",
    description: "Prepare useful knowledge records, retrieve relevant context, and require review before approval.",
    triggers: ["ฐานความรู้", "knowledge", "memory", "ความจำ", "บันทึกความรู้", "rag", "เรียนรู้"],
    instruction: "ใช้เฉพาะความรู้ที่เกี่ยวข้องกับคำถาม แสดงที่มาของข้อมูลเมื่อมี ห้ามสร้างหลักฐานหรือแหล่งอ้างอิงเท็จ ข้อมูลใหม่ต้องอยู่สถานะ pending_review จนกว่าผู้ดูแลอนุมัติ"
  },
  {
    id: "feedback-analysis",
    name: "Feedback analysis and quality improvement",
    description: "Summarize answer ratings, identify recurring failure patterns, and propose testable improvements.",
    triggers: ["feedback", "คะแนน", "ความคิดเห็น", "ปรับปรุง", "คุณภาพคำตอบ", "คำตอบผิด"],
    instruction: "วิเคราะห์คะแนนเป็นสัญญาณคุณภาพ ไม่ถือว่าคะแนนต่ำระบุสาเหตุได้เอง จัดกลุ่มตัวอย่าง ตรวจคำถามและคำตอบที่เกี่ยวข้อง เสนอการทดสอบและให้มนุษย์อนุมัติการเปลี่ยนแปลง"
  },
  {
    id: "software-engineering",
    name: "Software engineering and secure changes",
    description: "Plan small verifiable code changes, preserve secrets, validate inputs, and add tests.",
    triggers: ["โค้ด", "code", "program", "debug", "บั๊ก", "api", "cloudflare", "github", "deploy"],
    instruction: "ตรวจโครงสร้างและข้อจำกัดก่อนแก้ไข ทำการเปลี่ยนแปลงขนาดเล็กที่ตรวจสอบได้ อย่าเปิดเผย secrets ตรวจ input และ error paths เพิ่มการทดสอบ และอย่าอ้างว่า deploy แล้วหากยังไม่ได้ยืนยัน"
  }
]);

const normalize = value => String(value ?? "")
  .toLowerCase()
  .normalize("NFKC")
  .replace(/[^\p{L}\p{N}\s-]/gu, " ")
  .replace(/\s+/g, " ")
  .trim();

export function listSkills() {
  return SKILLS.map(({ id, name, description }) => ({ id, name, description }));
}

export function selectSkills(task, limit = 3) {
  const query = normalize(task);
  if (!query) return [];
  const safeLimit = Math.max(1, Math.min(Number(limit) || 3, 5));

  return SKILLS.map(skill => {
    const score = skill.triggers.reduce((total, trigger) => {
      const term = normalize(trigger);
      return total + (term && query.includes(term) ? 1 : 0);
    }, 0);
    return { skill, score };
  })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || a.skill.id.localeCompare(b.skill.id))
    .slice(0, safeLimit)
    .map(({ skill }) => ({
      id: skill.id,
      name: skill.name,
      description: skill.description,
      instruction: skill.instruction
    }));
}

export function buildSkillContext(task, limit = 3) {
  const selected = selectSkills(task, limit);
  return {
    version: "1.0.0",
    selected: selected.map(({ id, name, description }) => ({ id, name, description })),
    instructions: selected.map(skill => skill.instruction),
    requiresHumanApproval: true,
    executableCodeLoaded: false
  };
}

export const skillEngineVersion = "1.0.0";
