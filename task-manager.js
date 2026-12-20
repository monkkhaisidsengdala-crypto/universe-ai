import { transitionProgressTask, rollbackProgressTask } from './task-progress-core.js';
import { summarizeTaskProgress, auditTaskDependencies } from './task-orchestrator-bridge-core.js';
import { exportTaskBackup, importTaskBackup, mergeTaskBackup, MAX_TASK_BACKUP_BYTES } from './task-backup-core.js';
import { archiveTasks, restoreArchivedTask, purgeArchivedTask } from './task-history-core.js';
import { planNextTasks } from './task-priority-planner-core.js';
import { validateGoalPlan } from './goal-plan-validator-core.js';
import { analyzeAdaptivePlan } from './adaptive-plan-core.js';

(() => {
  'use strict';
  const KEY = 'universe-ai-command-tasks-v1';
  const ARCHIVE_KEY = 'universe-ai-command-task-archive-v1';
  const list = document.getElementById('taskManagerList');
  const form = document.getElementById('taskManagerForm');
  const input = document.getElementById('taskManagerInput');
  const status = document.getElementById('taskManagerStatus');
  const filter = document.getElementById('taskManagerFilter');
  const summary = document.getElementById('taskManagerSummary');
  const createFromPlan = document.getElementById('taskManagerCreatePlan');
  const exportButton = document.getElementById('taskManagerExport');
  const importButton = document.getElementById('taskManagerImport');
  const importFile = document.getElementById('taskManagerImportFile');
  if (!list || !form || !input || !status || !filter || !summary || !createFromPlan) return;

  const allowed = new Set(['todo', 'in_progress', 'blocked', 'done']);
  const labels = { todo: 'รอทำ', in_progress: 'กำลังทำ', blocked: 'ติดขัด', done: 'เสร็จแล้ว' };
  let tasks = load();
  let archive = loadArchive();
  let latestPlan = null;
  let recommendationPanel = document.getElementById('taskManagerRecommendations');
  if (!recommendationPanel) {
    recommendationPanel = document.createElement('section');
    recommendationPanel.id = 'taskManagerRecommendations';
    recommendationPanel.className = 'task-manager-recommendations';
    recommendationPanel.setAttribute('aria-live', 'polite');
    summary.insertAdjacentElement('afterend', recommendationPanel);
  }

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string' && allowed.has(item.status)).slice(0, 200).map(item => ({ ...item, dependsOn: Array.isArray(item.dependsOn) ? item.dependsOn : [], evidence: Array.isArray(item.evidence) ? item.evidence : [], history: Array.isArray(item.history) ? item.history : [] }));
    } catch { return []; }
  }

  function loadArchive() { try { const value = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]'); return Array.isArray(value) ? value.filter(e => e?.task?.id && e?.task?.title).slice(-100) : []; } catch { return []; } }

  function publishProgress() {
    window.dispatchEvent(new CustomEvent('universe:task-progress', { detail: { summary: summarizeTaskProgress(tasks) } }));
  }

  function save() {
    try {
      localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive.slice(-100)));
      localStorage.setItem(KEY, JSON.stringify(tasks.slice(0, 200)));
      publishProgress();
      status.textContent = 'บันทึกในเบราว์เซอร์นี้แล้ว';
      status.className = 'status ok';
    } catch {
      status.textContent = 'บันทึกไม่ได้: พื้นที่จัดเก็บอาจเต็มหรือถูกปิด';
      status.className = 'status bad';
    }
  }

  function add(title, source = 'manual') {
    const clean = String(title || '').trim().slice(0, 500);
    if (!clean || tasks.length >= 200) return false;
    tasks.unshift({ id: crypto.randomUUID(), title: clean, status: 'todo', source, priority: 'medium', dependsOn: [], evidence: [], history: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    return true;
  }

  function renderArchive() {
    const target = document.getElementById('taskManagerArchiveList');
    if (!target) return;
    target.replaceChildren();
    if (!archive.length) { const p=document.createElement('p'); p.className='small muted'; p.textContent='ไม่มีงานที่ถูกลบ'; target.append(p); return; }
    archive.slice().reverse().forEach(entry => {
      const row=document.createElement('div'); row.className='task-manager-item';
      const info=document.createElement('div'); info.className='task-manager-content';
      const title=document.createElement('strong'); title.textContent=entry.task.title;
      const meta=document.createElement('div'); meta.className='small muted'; meta.textContent='ลบเมื่อ '+new Date(entry.deletedAt).toLocaleString()+' · '+entry.reason;
      info.append(title,meta);
      const actions=document.createElement('div'); actions.className='task-manager-controls';
      const restore=document.createElement('button'); restore.type='button'; restore.className='btn'; restore.textContent='กู้คืน';
      restore.addEventListener('click',()=>{ const result=restoreArchivedTask(tasks,archive,entry.task.id); if(!result.valid){status.textContent=result.reason;status.className='status wait';return;} tasks=result.tasks;archive=result.archive;save();render();renderArchive();status.textContent='กู้คืนแล้ว '+result.restored+' งาน (รวม dependency ที่จำเป็น)';status.className='status ok'; });
      const purge=document.createElement('button'); purge.type='button'; purge.className='btn task-manager-remove'; purge.textContent='ลบถาวร';
      purge.addEventListener('click',()=>{ if(!window.confirm('ลบรายการนี้ออกจากถังงานอย่างถาวรหรือไม่?')) return; archive=purgeArchivedTask(archive,entry.task.id);save();renderArchive(); });
      actions.append(restore,purge);row.append(info,actions);target.append(row);
    });
  }


  function renderRecommendations() {
    const plan = planNextTasks(tasks, { limit: 3 });
    recommendationPanel.replaceChildren();
    const heading=document.createElement('h3');
    heading.textContent='งานถัดไปที่สมองกลางแนะนำ';
    recommendationPanel.append(heading);
    if (!plan.valid) {
      const warning=document.createElement('p'); warning.className='small muted';
      warning.textContent=plan.reason+' · ตรวจ dependency ด้านบนก่อน';
      recommendationPanel.append(warning); return;
    }
    if (!plan.recommendations.length) {
      const empty=document.createElement('p'); empty.className='small muted';
      empty.textContent='ยังไม่มีงานที่พร้อมเริ่ม · งานติดขัด '+plan.blockedTaskIds.length+' · รอ dependency '+plan.waitingTaskIds.length;
      recommendationPanel.append(empty); return;
    }
    const intro=document.createElement('p'); intro.className='small muted';
    intro.textContent='จัดอันดับจากระดับความสำคัญและอายุงาน โดยเลือกเฉพาะงานที่ dependency ครบแล้ว · ไม่เปลี่ยนสถานะอัตโนมัติ';
    recommendationPanel.append(intro);
    if (plan.executionWaves.length) {
      const waveHeading=document.createElement('h4');
      waveHeading.textContent='แผนดำเนินงานแบบขนาน';
      recommendationPanel.append(waveHeading);
      plan.executionWaves.forEach(wave => {
        const group=document.createElement('div');
        group.className='task-manager-item';
        const info=document.createElement('div');
        info.className='task-manager-content';
        const title=document.createElement('strong');
        const waveTasks = wave.taskIds.map(id => tasks.find(task => task.id === id)).filter(Boolean);
        title.textContent='ชุดที่ '+wave.wave+' · ทำพร้อมกันได้ '+waveTasks.length+' งาน';
        const names=document.createElement('div');
        names.className='small muted';
        names.textContent=waveTasks.map(item=>item.title).join(' · ');
        info.append(title,names); group.append(info); recommendationPanel.append(group);
      });
      if (plan.unschedulableTaskIds.length) {
        const waiting=document.createElement('p');
        waiting.className='small muted';
        waiting.textContent='ยังจัดชุดไม่ได้ '+plan.unschedulableTaskIds.length+' งาน · อาจรอ dependency ที่กำลังทำหรือติดขัด';
        recommendationPanel.append(waiting);
      }
    }
    const priorityHeading=document.createElement('h4');
    priorityHeading.textContent='ลำดับความสำคัญ';
    recommendationPanel.append(priorityHeading);
    plan.recommendations.forEach(item => {
      const row=document.createElement('div'); row.className='task-manager-item';
      const info=document.createElement('div'); info.className='task-manager-content';
      const title=document.createElement('strong'); title.textContent=item.rank+'. '+item.title;
      const reason=document.createElement('div'); reason.className='small muted'; reason.textContent=item.reason+' · คะแนน '+item.score;
      info.append(title,reason); row.append(info); recommendationPanel.append(row);
    });
  }

  function renderAdaptiveAnalysis(task, row) {
    const details = document.createElement('details');
    details.className = 'task-manager-adaptive';
    const summary = document.createElement('summary');
    summary.textContent = 'วิเคราะห์แผนเมื่อพบงานล้มเหลว';
    details.append(summary);
    const note = document.createElement('p');
    note.className = 'small muted';
    note.textContent = 'ระบุประเภทปัญหาและรายละเอียดเพื่อประเมินผลกระทบเท่านั้น ระบบจะไม่เปลี่ยนสถานะหรือ dependency';
    const category = document.createElement('select');
    category.setAttribute('aria-label', 'ประเภทความล้มเหลว');
    [['unknown','ยังไม่ทราบสาเหตุ'],['transient','ปัญหาชั่วคราว'],['dependency','ปัญหา dependency'],['configuration','การตั้งค่า']].forEach(([value,label]) => {
      const option=document.createElement('option'); option.value=value; option.textContent=label; category.append(option);
    });
    const reason = document.createElement('textarea');
    reason.rows = 2;
    reason.maxLength = 240;
    reason.placeholder = 'รายละเอียดหรือข้อความผิดพลาด (ไม่เกิน 240 ตัวอักษร)';
    reason.setAttribute('aria-label', 'รายละเอียดความล้มเหลว');
    const analyze = document.createElement('button');
    analyze.type = 'button'; analyze.className = 'btn'; analyze.textContent = 'วิเคราะห์ผลกระทบ';
    const output = document.createElement('div');
    output.className = 'small';
    analyze.addEventListener('click', () => {
      const result = analyzeAdaptivePlan({ tasks, failedTaskId: task.id, failureCategory: category.value, reason: reason.value });
      output.replaceChildren();
      if (!result.valid) {
        const error=document.createElement('p'); error.className='status wait'; error.textContent=result.reason; output.append(error); return;
      }
      const makeGroup = (heading, ids) => {
        const section=document.createElement('section');
        const title=document.createElement('strong'); title.textContent=heading+' ('+ids.length+')'; section.append(title);
        if (ids.length) {
          const ul=document.createElement('ul');
          ids.forEach(id => { const item=tasks.find(entry=>entry.id===id); if(!item)return; const li=document.createElement('li'); li.textContent=item.title; ul.append(li); });
          section.append(ul);
        } else {
          const empty=document.createElement('p'); empty.className='muted'; empty.textContent='ไม่มี'; section.append(empty);
        }
        output.append(section);
      };
      const heading=document.createElement('p');
      heading.textContent='ผลวิเคราะห์: '+(result.retryRecommended?'พิจารณาตรวจสอบแล้วลองใหม่':'ควรวิเคราะห์สาเหตุก่อนลองใหม่')+' · ต้องได้รับการอนุมัติก่อนดำเนินการ';
      output.append(heading);
      makeGroup('งานที่ได้รับผลกระทบโดยตรง', result.directImpactTaskIds);
      makeGroup('งานที่ได้รับผลกระทบต่อเนื่อง', result.indirectImpactTaskIds);
      makeGroup('งานอิสระที่ยังพิจารณาทำต่อได้', result.independentReadyTaskIds);
      window.dispatchEvent(new CustomEvent('universe:adaptive-plan', { detail: result }));
    });
    details.append(note, category, reason, analyze, output);
    row.append(details);
  }

  function render() {
    const done = tasks.filter(task => task.status === 'done').length;
    const active = tasks.filter(task => task.status === 'in_progress').length;
    const blocked = tasks.filter(task => task.status === 'blocked').length;
    const dependencyAudit = auditTaskDependencies(tasks);
    const taskSummary = summarizeTaskProgress(tasks);
    const dependencyLabel = dependencyAudit.valid
      ? ' · พร้อมเริ่ม ' + taskSummary.readyTaskIds.length + ' · รอ dependency ' + taskSummary.waitingTaskIds.length
      : ' · dependency ผิดปกติ: ขาด ' + dependencyAudit.missing.length + ' / วนซ้ำ ' + dependencyAudit.cycles.length + ' / ID ซ้ำ ' + dependencyAudit.duplicateIds.length;
    summary.textContent = tasks.length + ' งาน · เสร็จ ' + done + ' · กำลังทำ ' + active + ' · ติดขัด ' + blocked + ' · รอทำ ' + (tasks.length - done - active - blocked) + dependencyLabel;
    renderRecommendations();
    list.replaceChildren();
    const visible = tasks.filter(task => filter.value === 'all' || task.status === filter.value);
    if (!visible.length) {
      const empty = document.createElement('p');
      empty.className = 'muted small';
      empty.textContent = tasks.length ? 'ไม่มีงานในตัวกรองนี้' : 'ยังไม่มีงาน เพิ่มงานด้วยตนเองหรือสร้างจากแผน AI';
      list.append(empty);
      return;
    }
    visible.forEach(task => {
      const row = document.createElement('article');
      row.className = 'task-manager-item';
      const content = document.createElement('div');
      content.className = 'task-manager-content';
      const title = document.createElement('strong');
      title.textContent = task.title;
      const meta = document.createElement('div');
      meta.className = 'small muted';
      meta.textContent = (task.source === 'ai-plan' ? 'จากแผน AI' : 'เพิ่มเอง') + ' · ' + new Date(task.createdAt).toLocaleString() + (task.dependsOn?.length ? ' · รอ ' + task.dependsOn.length + ' งานก่อนหน้า' : '') + (task.evidence?.length ? ' · มีหลักฐาน ' + task.evidence.length + ' รายการ' : '') + (task.blocker ? ' · เหตุผล: ' + task.blocker : '');
      content.append(title, meta);
      const actions = document.createElement('div');
      actions.className = 'task-manager-controls';
      const priority = document.createElement('select');
      priority.setAttribute('aria-label', 'ระดับความสำคัญ: ' + task.title);
      [['critical','เร่งด่วน'],['high','สูง'],['medium','ปานกลาง'],['low','ต่ำ']].forEach(([value,label]) => {
        const option=document.createElement('option'); option.value=value; option.textContent='สำคัญ: '+label; option.selected=(task.priority || 'medium')===value; priority.append(option);
      });
      priority.addEventListener('change', () => { task.priority=priority.value; task.updatedAt=new Date().toISOString(); save(); render(); });
      const select = document.createElement('select');
      select.setAttribute('aria-label', 'สถานะงาน: ' + task.title);
      Object.entries(labels).forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        option.selected = task.status === value;
        select.append(option);
      });
      select.addEventListener('change', () => {
        const nextStatus = select.value;
        let evidence = '';
        let reason = '';
        if (nextStatus === 'done') {
          evidence = window.prompt('ระบุหลักฐานการเสร็จงาน เช่น ผลทดสอบหรือ Commit URL') || '';
        } else if (nextStatus === 'blocked') {
          reason = window.prompt('ระบุสาเหตุที่งานติดขัด') || '';
        }
        const result = transitionProgressTask(tasks, task.id, nextStatus, { evidence, reason });
        if (!result.valid) {
          status.textContent = result.reason;
          status.className = 'status wait';
          render();
          return;
        }
        tasks = result.tasks;
        save();
        render();
      });
      const rollback = document.createElement('button');
      rollback.type = 'button';
      rollback.className = 'btn';
      rollback.textContent = 'ย้อนสถานะ';
      rollback.disabled = !Array.isArray(task.history) || !task.history.length;
      rollback.setAttribute('aria-label', 'ย้อนสถานะงาน: ' + task.title);
      rollback.addEventListener('click', () => {
        if (!window.confirm('ย้อนสถานะล่าสุดของงานนี้หรือไม่?')) return;
        const reason = window.prompt('ระบุเหตุผลการย้อนสถานะ') || '';
        const result = rollbackProgressTask(tasks, task.id, { confirm: true, reason });
        if (!result.valid) {
          status.textContent = result.reason;
          status.className = 'status wait';
          return;
        }
        tasks = result.tasks;
        save();
        render();
        status.textContent = 'ย้อนสถานะกลับเป็น: ' + labels[result.restoredStatus];
        status.className = 'status ok';
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn task-manager-remove';
      remove.textContent = 'ลบ';
      remove.setAttribute('aria-label', 'ลบงาน: ' + task.title);
      remove.addEventListener('click', () => {
        const archived = archiveTasks(tasks, archive, [task.id], { reason: 'deleted' });
        tasks = archived.tasks; archive = archived.archive;
        save();
        render(); renderArchive();
      });
      actions.append(priority, select, rollback, remove);
      row.append(content, actions);
      renderAdaptiveAnalysis(task, row);
      list.append(row);
    });
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!add(input.value)) {
      status.textContent = tasks.length >= 200 ? 'ถึงขีดจำกัด 200 งานแล้ว' : 'กรุณาใส่ชื่องาน';
      status.className = 'status bad';
      return;
    }
    input.value = '';
    save();
    render();
  });

  exportButton?.addEventListener('click', () => {
    const backup = exportTaskBackup(tasks);
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'universe-ai-task-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'สำรองงานแล้ว ' + backup.tasks.length + ' รายการ';
    status.className = 'status ok';
  });
  importButton?.addEventListener('click', () => importFile?.click());
  importFile?.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_TASK_BACKUP_BYTES) throw new Error('ไฟล์ใหญ่เกิน 1 MB');
      const parsed = JSON.parse(await file.text());
      const checked = importTaskBackup(parsed);
      if (!checked.valid) throw new Error(checked.reason);
      const merge = window.confirm('พบ ' + checked.tasks.length + ' งานในไฟล์\nกด OK เพื่อผสานกับงานปัจจุบัน (เก็บงานเดิมเมื่อ ID ซ้ำ)\nกด Cancel เพื่อยกเลิก');
      if (!merge) return;
      const merged = mergeTaskBackup(checked.tasks, tasks, { conflict: 'keep-existing' });
      if (!merged.valid) throw new Error(merged.reason);
      tasks = merged.tasks;
      save(); render();
      status.textContent = 'ผสานสำเร็จ · เพิ่ม ' + merged.added + ' · คงเดิม ' + merged.kept + ' · แทนที่ ' + merged.replaced;
      status.className = 'status ok';
    } catch (error) {
      status.textContent = 'นำเข้าไม่สำเร็จ: ' + String(error.message || 'ไฟล์ไม่ถูกต้อง').slice(0, 180);
      status.className = 'status bad';
    } finally { importFile.value = ''; }
  });

  filter.addEventListener('change', render);
  window.addEventListener('universe:plan-ready', event => {
    const detail = event.detail || {};
    const checked = validateGoalPlan({ steps: detail.steps }, { existingTaskCount: tasks.length });
    if (!checked.valid) {
      latestPlan = null;
      createFromPlan.disabled = true;
      status.textContent = 'แผนไม่ผ่านการตรวจ: ' + checked.errors.slice(0, 3).join(' · ');
      status.className = 'status bad';
      return;
    }
    latestPlan = { message: String(detail.message || ''), steps: checked.steps };
    createFromPlan.disabled = false;
    createFromPlan.textContent = 'ตรวจแล้ว · เพิ่ม ' + latestPlan.steps.length + ' งาน';
    status.textContent = 'แผนผ่านการตรวจโครงสร้าง · ตรวจรายการและยืนยันก่อนเพิ่มงาน';
    status.className = 'status wait';
  });

  createFromPlan.addEventListener('click', () => {
    if (!latestPlan) return;
    const checked = validateGoalPlan({ steps: latestPlan.steps }, { existingTaskCount: tasks.length });
    if (!checked.valid) {
      status.textContent = 'เพิ่มงานไม่ได้: ' + checked.errors.slice(0, 3).join(' · ');
      status.className = 'status bad';
      latestPlan = null;
      createFromPlan.disabled = true;
      return;
    }
    const preview = checked.steps.map((step, index) => (index + 1) + '. ' + step.title + (step.dependsOn.length ? ' (รอ ' + step.dependsOn.join(', ') + ')' : '')).join('\n');
    if (!window.confirm('ยืนยันเพิ่มงานจากแผนที่ผ่านการตรวจ ' + checked.steps.length + ' งาน?\n\n' + preview.slice(0, 1800))) return;
    const before = tasks.length;
    const idMap = new Map(checked.steps.map(step => [step.id, crypto.randomUUID()]));
    const createdAt = new Date().toISOString();
    checked.steps.forEach(step => {
      tasks.unshift({ id: idMap.get(step.id), title: step.title, status: 'todo', source: 'ai-plan', priority: 'medium', dependsOn: step.dependsOn.map(id => idMap.get(id)), evidence: [], history: [], createdAt, updatedAt: createdAt });
    });
    const added = tasks.length - before;
    latestPlan = null;
    createFromPlan.disabled = true;
    createFromPlan.textContent = 'เพิ่มงานจากแผน AI';
    save();
    status.textContent = 'เพิ่มงานจากแผนแล้ว ' + added + ' รายการ · เก็บ dependency ตามโครงสร้างแผน';
    render();
  });

  document.getElementById('taskManagerClearDone')?.addEventListener('click', () => {
    const ids = tasks.filter(task => task.status === 'done').map(task => task.id);
    const archived = archiveTasks(tasks, archive, ids, { reason: 'clear-done' });
    tasks = archived.tasks; archive = archived.archive;
    save();
    status.textContent = 'ย้ายงานที่เสร็จแล้วไปถังงาน ' + archived.archived + ' รายการ';
    render(); renderArchive();
  });

  render();
  renderArchive();
  status.textContent = 'โหลดรายการงานแล้ว · จัดเก็บเฉพาะเบราว์เซอร์นี้';
})();
