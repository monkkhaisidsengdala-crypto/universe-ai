const MAX_ITEMS = 30;

const FIX_GUIDANCE = {
  assertion: {
    title: "ตรวจเงื่อนไขและผลลัพธ์ที่คาดหวัง",
    actions: ["เปรียบเทียบ expected/actual จาก assertion ที่ล้มเหลว", "ตรวจ contract ของฟังก์ชันและ regression ที่เกี่ยวข้อง"],
    tests: ["ทำซ้ำกรณีที่ assertion ล้มเหลว", "เพิ่มกรณี boundary และ invalid input"]
  },
  "type-or-null-reference": {
    title: "ตรวจการตรวจสอบชนิดและค่า null",
    actions: ["ตรวจ schema และ guard ก่อนอ่าน property", "ตรวจ input ที่ขาด field หรือมีชนิดผิด"],
    tests: ["ทดสอบ null และ undefined", "ทดสอบ field ที่หายไปและชนิดข้อมูลผิด"]
  },
  syntax: {
    title: "ตรวจ syntax และโครงสร้างโมดูล",
    actions: ["ตรวจบรรทัดที่ parser ระบุและ import/export ที่เกี่ยวข้อง", "รัน quality check หลังแก้"],
    tests: ["รัน syntax/quality check", "รันทดสอบโมดูลที่ได้รับผลกระทบ"]
  },
  timeout: {
    title: "ตรวจ lifecycle ของ asynchronous operation",
    actions: ["ตรวจ await, cancellation และ cleanup", "ตรวจ timeout budget และจุดที่อาจรอไม่สิ้นสุด"],
    tests: ["ทดสอบ completion ปกติ", "ทดสอบ timeout และ cancellation"]
  },
  "network-or-service": {
    title: "ตรวจการพึ่งพา service และการจัดการ network",
    actions: ["ตรวจ URL, service availability และ mock setup", "จัดการ retry/timeout/error response อย่างจำกัด"],
    tests: ["ทดสอบ success response", "ทดสอบ network failure และ malformed response"]
  },
  permission: {
    title: "ตรวจ authorization และ permission boundary",
    actions: ["ตรวจทั้งกรณีอนุญาตและปฏิเสธ", "ตรวจ least privilege และไม่ใส่ credential ใน test/log"],
    tests: ["ทดสอบผู้ใช้ที่มีสิทธิ์", "ทดสอบผู้ใช้ที่ไม่มีสิทธิ์และ input ที่ไม่ผ่าน"]
  },
  unclassified: {
    title: "เก็บหลักฐานเพิ่มเติมก่อนเสนอการแก้",
    actions: ["ตรวจ full CI log และ stack trace", "ระบุ test case และ assertion ที่ล้มเหลวก่อนแก้"],
    tests: ["สร้าง minimal reproduction", "เพิ่ม regression test หลังยืนยันสาเหตุ"]
  }
};

function boundedPaths(values) {
  return Array.isArray(values)
    ? [...new Set(values.map(value => String(value)).filter(value => value.length > 0 && value.length <= 240))].slice(0, MAX_ITEMS)
    : [];
}

export function buildFixProposal({ rootCause = {}, changedFiles = [], impactedDependents = [], selectedTests = [] } = {}) {
  const hasFailureEvidence = rootCause.status === "failure-evidence-analyzed";
  const classes = hasFailureEvidence && Array.isArray(rootCause.likelyClasses)
    ? [...new Set(rootCause.likelyClasses.map(String))].filter(value => value !== "unclassified" && Object.hasOwn(FIX_GUIDANCE, value)).slice(0, 10)
    : [];
  const files = boundedPaths([...(Array.isArray(rootCause.relatedFiles) ? rootCause.relatedFiles : []), ...changedFiles, ...impactedDependents]);
  const tests = boundedPaths(selectedTests);
  const proposals = classes.map((category, index) => {
    const guide = FIX_GUIDANCE[category];
    return {
      id: "fix-" + (index + 1),
      category,
      title: guide.title,
      evidence: (Array.isArray(rootCause.failures) ? rootCause.failures : [])
        .filter(item => item.classification === category)
        .slice(0, 3)
        .map(item => ({ stage: String(item.stage || "unknown"), classification: category, excerpts: Array.isArray(item.excerpts) ? item.excerpts.slice(0, 3).map(value => String(value).slice(0, 500)) : [] })),
      candidateFiles: files.slice(0, 20),
      actions: guide.actions,
      regressionCases: guide.tests,
      acceptanceCriteria: ["เพิ่มหรือปรับ regression test ให้ทำซ้ำปัญหาได้", "ชุดทดสอบที่เกี่ยวข้องและ full suite ต้องผ่าน", "ให้ผู้ตรวจทานยืนยัน diff และผลกระทบก่อน merge"]
    };
  });
  const hasFailure = hasFailureEvidence && classes.length > 0;
  return {
    schemaVersion: 1,
    status: hasFailure ? "proposal-ready-for-human-review" : "insufficient-failure-evidence",
    proposals,
    candidateFiles: files,
    existingRegressionTests: tests,
    suggestedTestCases: [...new Set(proposals.flatMap(item => item.regressionCases))].slice(0, 20),
    limitations: [
      "ข้อเสนอนี้สร้างจากรูปแบบ log และ path metadata ไม่ใช่การยืนยัน root cause",
      "ไม่ได้สร้างหรือแก้ source code และไม่ได้รัน test เพิ่ม",
      "ต้องตรวจหลักฐานและอนุมัติโดยมนุษย์ก่อนนำแนวทางไปใช้"
    ]
  };
}
