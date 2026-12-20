const MAX_PLAN_STEPS = 200;
const MAX_TITLE_LENGTH = 500;
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/;

function cleanTitle(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function validateGoalPlan(plan, { existingTaskCount = 0, maxTasks = 200 } = {}) {
  const errors = [];
  const warnings = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return { valid: false, errors: ["รูปแบบแผนไม่ถูกต้อง"], warnings, steps: [], totalTasks: 0 };
  }
  const source = plan.steps;
  if (!Array.isArray(source) || source.length === 0) {
    return { valid: false, errors: ["แผนต้องมีขั้นตอนอย่างน้อย 1 งาน"], warnings, steps: [], totalTasks: 0 };
  }
  if (source.length > MAX_PLAN_STEPS) errors.push("แผนมีงานเกินขีดจำกัด 200 งาน");
  const existing = Number.isInteger(existingTaskCount) && existingTaskCount >= 0 ? existingTaskCount : 0;
  const limit = Number.isInteger(maxTasks) && maxTasks > 0 ? Math.min(maxTasks, MAX_PLAN_STEPS) : MAX_PLAN_STEPS;
  if (existing + source.length > limit) errors.push("จำนวนงานรวมจะเกินขีดจำกัด " + limit + " งาน");

  const steps = source.slice(0, MAX_PLAN_STEPS).map((item, index) => {
    const object = typeof item === "string" ? { title: item } : item && typeof item === "object" && !Array.isArray(item) ? item : {};
    const id = typeof object.id === "string" && object.id.trim() ? object.id.trim() : "step-" + (index + 1);
    const title = cleanTitle(object.title ?? object.text ?? (typeof item === "string" ? item : ""));
    const dependsOn = Array.isArray(object.dependsOn) ? object.dependsOn : typeof item === "string" && index > 0 ? ["step-" + index] : [];
    return { id, title, dependsOn: dependsOn.filter(value => typeof value === "string").map(value => value.trim()) };
  });

  const ids = new Set();
  for (const step of steps) {
    if (!ID_PATTERN.test(step.id)) errors.push("รหัสงานไม่ถูกต้อง: " + step.id.slice(0, 80));
    if (ids.has(step.id)) errors.push("พบรหัสงานซ้ำ: " + step.id);
    ids.add(step.id);
    if (!step.title) errors.push("งานลำดับ " + (steps.indexOf(step) + 1) + " ไม่มีชื่อ");
    else if (step.title.length > MAX_TITLE_LENGTH) errors.push("ชื่องานยาวเกิน 500 ตัวอักษร: " + step.id);
  }

  const titleKeys = new Set();
  for (const step of steps) {
    const key = step.title.toLocaleLowerCase();
    if (key && titleKeys.has(key)) errors.push("พบชื่องานซ้ำ: " + step.title.slice(0, 80));
    if (key) titleKeys.add(key);
    const dependencySet = new Set();
    for (const dependency of step.dependsOn) {
      if (!dependency) errors.push("พบ dependency ว่างในงาน: " + step.id);
      else if (dependency === step.id) errors.push("งานไม่สามารถพึ่งพาตัวเองได้: " + step.id);
      else if (dependencySet.has(dependency)) errors.push("พบ dependency ซ้ำในงาน: " + step.id);
      else if (!ids.has(dependency) && !source.some((candidate, index) => {
        const candidateId = candidate && typeof candidate === "object" && !Array.isArray(candidate) && typeof candidate.id === "string" && candidate.id.trim() ? candidate.id.trim() : "step-" + (index + 1);
        return candidateId === dependency;
      })) errors.push("ไม่พบงานที่เป็น dependency: " + dependency);
      dependencySet.add(dependency);
    }
  }

  const byId = new Map(steps.map(step => [step.id, step]));
  const visiting = new Set();
  const visited = new Set();
  const cycleNodes = new Set();
  function visit(id, path = []) {
    if (visiting.has(id)) {
      const start = path.indexOf(id);
      path.slice(start < 0 ? 0 : start).forEach(node => cycleNodes.add(node));
      cycleNodes.add(id);
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    const step = byId.get(id);
    for (const dependency of step?.dependsOn || []) if (byId.has(dependency)) visit(dependency, [...path, id]);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of byId.keys()) visit(id);
  if (cycleNodes.size) errors.push("พบวงจร dependency: " + [...cycleNodes].slice(0, 5).join(", "));
  if (steps.every(step => step.dependsOn.length === 0) && steps.length > 1) warnings.push("ทุกงานเริ่มได้อิสระ ไม่มี dependency เชื่อมโยง");

  return {
    valid: errors.length === 0,
    errors: [...new Set(errors)].slice(0, 20),
    warnings,
    steps,
    totalTasks: existing + steps.length,
    independentSteps: steps.filter(step => step.dependsOn.length === 0).length
  };
}
