import { buildDeveloperPrompt, validateDeveloperFilePath } from "./developer-agent-core.js";
import { buildEngineeringBrainReport, renderEngineeringBrainContext } from "./engineering-brain-core.js";

(() => {
  'use strict';
  const API = 'https://universe-ai-api.monkkhaisidengdala.workers.dev';
  const goal = document.getElementById('developerAgentGoal');
  const analyze = document.getElementById('developerAgentAnalyze');
  const plan = document.getElementById('developerAgentPlan');
  const output = document.getElementById('developerAgentOutput');
  const status = document.getElementById('developerAgentStatus');
  const pathInput = document.getElementById('workspacePath');
  const editor = document.getElementById('draftEditor');
  if (!goal || !analyze || !plan || !output || !status || !pathInput || !editor) return;

  let busy = false;
  function setStatus(message, kind = 'idle') {
    status.textContent = message;
    status.className = 'status ' + (kind === 'error' ? 'bad' : kind === 'busy' ? 'wait' : kind === 'success' ? 'ok' : 'todo');
  }
  function setBusy(value) {
    busy = value;
    analyze.disabled = value;
    plan.disabled = value;
    if (value) setStatus('AI กำลังวิเคราะห์…', 'busy');
  }
  async function collectEngineeringContext(filePath, source, goalText) {
    const response = await fetch("https://api.github.com/repos/monkkhaisidsengdala-crypto/universe-ai/git/trees/main?recursive=1", { cache: "no-store" });
    if (!response.ok) throw new Error("โหลด repository inventory ไม่สำเร็จ HTTP " + response.status);
    const data = await response.json();
    const files = (data.tree || []).filter(x => x.type === "blob" && /\.(?:mjs|cjs|js)$/.test(x.path)).map(x => x.path).slice(0, 2000);
    const known = new Set(files), dependencies = [];
    const pattern = /(?:\bimport\s+(?:[^"'\n;]*?\s+from\s*)?|\bexport\s+[^"'\n;]*?\s+from\s*|\b(?:require|import)\s*\()(["'])(\.\.?\/[^"'\n]+)\1/g;
    let match;
    while ((match = pattern.exec(source)) && dependencies.length < 8) {
      const parts = filePath.split("/").slice(0, -1);
      for (const part of match[2].split("/")) { if (!part || part === ".") continue; if (part === "..") parts.pop(); else parts.push(part); }
      const base = parts.join("/");
      const candidates = [base, ...[".js", ".mjs", ".cjs"].map(e => base.endsWith(e) ? base : base + e), ...[".js", ".mjs", ".cjs"].map(e => base + "/index" + e)];
      const found = candidates.find(p => known.has(p));
      if (found && found !== filePath && !dependencies.includes(found)) dependencies.push(found);
    }
    const related = await Promise.all(dependencies.map(async path => {
      try {
        const res = await fetch("https://raw.githubusercontent.com/monkkhaisidsengdala-crypto/universe-ai/main/" + path, { cache: "no-store" });
        return res.ok ? { path, content: (await res.text()).slice(0, 6000) } : null;
      } catch { return null; }
    }));
    return buildEngineeringBrainReport({ filePath, source, repositoryFiles: files, relatedSources: related.filter(Boolean), goal: goalText });
  }

  async function post(path, payload) {
    const response = await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store'
    });
    let data;
    try { data = await response.json(); }
    catch { throw new Error('API ส่งข้อมูลกลับมาไม่ถูกต้อง'); }
    if (!response.ok || data.success === false) throw new Error(data.message || data.error || ('HTTP ' + response.status));
    return data;
  }

  analyze.addEventListener('click', async () => {
    if (busy) return;
    let prompt;
    try {
      prompt = buildDeveloperPrompt({ goal: goal.value, filePath: pathInput.value, source: editor.value });
    } catch (error) {
      setStatus(error.message, 'error');
      return;
    }
    setBusy(true);
    output.textContent = 'กำลังส่ง source ที่เลือกให้ AI วิเคราะห์…';
    try {
      let brain = null;
      try {
        brain = await collectEngineeringContext(pathInput.value.trim(), editor.value, goal.value);
      } catch (contextError) {
        brain = { valid: false, warnings: ["Engineering Brain ใช้ไม่ได้ในครั้งนี้: " + String(contextError.message || contextError).slice(0, 180)] };
      }
      const brainContext = renderEngineeringBrainContext(brain);
      const data = await post('/api/chat', { message: prompt + (brainContext ? "\n\n" + brainContext : "\n\nEngineering Brain unavailable; analyze only the selected source and state this limitation."), history: [] });
      const answer = data.answer || data.reply || data.response;
      if (!answer) throw new Error('AI ไม่ได้ส่งผลวิเคราะห์กลับมา');
      output.textContent = answer + '\n\n---\nEngineering Brain: ' + (brain.valid ? 'วิเคราะห์ไฟล์ ' + brain.analyzedFiles.length + ' ไฟล์ · ผลกระทบ ' + brain.impactLevel : 'ไม่พร้อมใช้งาน · ใช้ source หลักไฟล์เดียว') + ' · ไม่ได้รัน tests\nสถานะ: ข้อเสนอจาก AI เท่านั้น · ไม่ได้แก้ไข repository · ไม่ได้รัน tests';
      setStatus('วิเคราะห์เสร็จแล้ว · ยังไม่แก้ไฟล์', 'success');
    } catch (error) {
      output.textContent = 'วิเคราะห์ไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด');
      setStatus('AI วิเคราะห์ไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  });

  plan.addEventListener('click', async () => {
    if (busy) return;
    const task = goal.value.trim();
    if (!task) {
      setStatus('กรุณาระบุเป้าหมายการพัฒนา', 'error');
      return;
    }
    if (task.length > 1000) {
      setStatus('เป้าหมายยาวเกิน 1,000 ตัวอักษร', 'error');
      return;
    }
    setBusy(true);
    output.textContent = 'กำลังสร้างแผนจาก Cognitive Core…';
    try {
      const data = await post('/api/core/plan', { message: task, history: [] });
      const steps = Array.isArray(data.reasoningPlan) ? data.reasoningPlan : [];
      const workflow = data.reasoningWorkflow || {};
      const priorities = Array.isArray(workflow.priorities) ? workflow.priorities : [];
      const items = steps.length ? steps : priorities;
      const lines = items.map((item, index) => (index + 1) + '. ' + (typeof item === 'string' ? item : (item.title || item.description || JSON.stringify(item))));
      output.textContent = [
        'แผนจาก Cognitive Core',
        'ประเภทงาน: ' + (data.taskType || 'ไม่ระบุ'),
        'ความซับซ้อน: ' + (data.complexity || 'ไม่ระบุ'),
        '',
        ...(lines.length ? lines : ['Core ยังไม่ได้ส่งรายการขั้นตอน']),
        '',
        'ข้อจำกัด: แผนนี้เป็นข้อเสนอ ยังไม่มีการแก้โค้ดหรือเริ่มดำเนินงานอัตโนมัติ'
      ].join('\n');
      setStatus('สร้างแผนแล้ว', 'success');
    } catch (error) {
      output.textContent = 'สร้างแผนไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด');
      setStatus('สร้างแผนไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  });

  pathInput.addEventListener('change', () => {
    const result = validateDeveloperFilePath(pathInput.value);
    if (!result.valid) setStatus(result.reason, 'error');
  });
  setStatus('พร้อมวิเคราะห์ source ที่โหลดใน Patch Draft Editor');
})();
