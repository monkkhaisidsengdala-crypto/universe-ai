(() => {
  'use strict';

  const API = 'https://universe-ai-api.monkkhaisidengdala.workers.dev';
  const byId = id => document.getElementById(id);
  const composer = byId('aiCommandInput');
  const transcript = byId('aiCommandTranscript');
  const status = byId('aiCommandStatus');
  const planPanel = byId('aiCommandPlan');
  const sendButton = byId('aiCommandSend');
  const planButton = byId('aiCommandPlanButton');
  const voiceButton = byId('aiCommandVoice');
  const voiceLanguage = byId('aiCommandVoiceLanguage');
  if (!composer || !transcript || !status || !sendButton || !planButton) return;

  const history = [];
  let busy = false;
  let recognition = null;
  let listening = false;

  function setStatus(message, kind = 'idle') {
    status.textContent = message;
    status.className = 'status ' + (kind === 'error' ? 'bad' : kind === 'busy' ? 'wait' : kind === 'success' ? 'ok' : 'todo');
  }

  function appendMessage(role, message, meta = '') {
    const article = document.createElement('article');
    article.className = 'ai-command-message ' + (role === 'user' ? 'user' : 'assistant');
    const heading = document.createElement('div');
    heading.className = 'ai-command-message-head';
    heading.textContent = role === 'user' ? 'คุณ' : 'Universe AI';
    const body = document.createElement('div');
    body.className = 'ai-command-message-body';
    body.textContent = message;
    article.append(heading, body);
    if (meta) {
      const foot = document.createElement('div');
      foot.className = 'ai-command-message-meta';
      foot.textContent = meta;
      article.append(foot);
    }
    transcript.append(article);
    transcript.scrollTop = transcript.scrollHeight;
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
    catch { throw new Error('เซิร์ฟเวอร์ส่งข้อมูลกลับมาไม่ถูกต้อง'); }
    if (!response.ok || data.success === false) {
      throw new Error(data.message || data.error || ('HTTP ' + response.status));
    }
    return data;
  }

  function setBusy(value) {
    busy = value;
    sendButton.disabled = value;
    planButton.disabled = value;
    if (voiceButton) voiceButton.disabled = value || !recognition;
    if (value) setStatus('กำลังประมวลผลคำสั่ง…', 'busy');
  }

  async function makePlan(message) {
    const data = await post('/api/core/plan', { message, history: history.slice(-8) });
    const steps = Array.isArray(data.reasoningPlan) ? data.reasoningPlan : [];
    const workflow = data.reasoningWorkflow || {};
    const priorities = Array.isArray(workflow.priorities) ? workflow.priorities : [];
    const checklist = Array.isArray(data.qualityChecklist) ? data.qualityChecklist : [];
    const items = steps.length ? steps : priorities.map(item => typeof item === 'string' ? item : (item.title || item.description || JSON.stringify(item)));
    planPanel.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = 'แผนจาก Cognitive Core';
    planPanel.append(title);
    const list = document.createElement('ol');
    items.slice(0, 10).forEach(step => {
      const li = document.createElement('li');
      li.textContent = typeof step === 'string' ? step : (step.title || step.description || JSON.stringify(step));
      list.append(li);
    });
    if (items.length) planPanel.append(list);
    if (checklist.length) {
      const note = document.createElement('p');
      note.textContent = 'ตรวจคุณภาพ: ' + checklist.map(item => typeof item === 'string' ? item : (item.label || item.name || '')).filter(Boolean).join(' · ');
      planPanel.append(note);
    }
    const meta = document.createElement('p');
    meta.className = 'ai-command-message-meta';
    meta.textContent = 'ประเภทงาน: ' + (data.taskType || 'ไม่ระบุ') + ' · ความซับซ้อน: ' + (data.complexity || 'ไม่ระบุ') + ' · แผนนี้เป็นข้อเสนอ ยังไม่ได้ลงมือแก้ระบบ';
    planPanel.append(meta);
    planPanel.hidden = false;
    window.dispatchEvent(new CustomEvent('universe:plan-ready', { detail: { message, steps: items.slice(0, 10).map(step => typeof step === 'string' ? step : (step.title || step.description || JSON.stringify(step))) } }));
    setStatus('วิเคราะห์และสร้างแผนแล้ว', 'success');
  }

  async function sendMessage() {
    const message = composer.value.trim();
    if (!message || busy) return;
    if (message.length > 12000) {
      setStatus('คำสั่งยาวเกิน 12,000 ตัวอักษร', 'error');
      return;
    }
    const priorHistory = history.slice(-8);
    composer.value = '';
    appendMessage('user', message);
    history.push({ role: 'user', content: message });
    setBusy(true);
    try {
      const data = await post('/api/chat', { message, history: priorHistory });
      const answer = data.answer || data.reply || data.response;
      if (!answer) throw new Error('AI ไม่ได้ส่งคำตอบกลับมา');
      appendMessage('assistant', answer, [
        data.model || 'Universe AI',
        data.taskType || '',
        data.performanceMetrics && Number.isFinite(Number(data.performanceMetrics.totalMs)) ? Math.round(data.performanceMetrics.totalMs) + ' ms' : ''
      ].filter(Boolean).join(' · '));
      history.push({ role: 'assistant', content: answer });
      if (history.length > 8) history.splice(0, history.length - 8);
      setStatus('ตอบกลับสำเร็จ', 'success');
    } catch (error) {
      appendMessage('assistant', 'ยังดำเนินการไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด'));
      setStatus('เกิดข้อผิดพลาดในการประมวลผล', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function planMessage() {
    const message = composer.value.trim();
    if (!message || busy) return;
    setBusy(true);
    try {
      await makePlan(message);
    } catch (error) {
      setStatus('สร้างแผนไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด'), 'error');
    } finally {
      setBusy(false);
    }
  }

  sendButton.addEventListener('click', sendMessage);
  planButton.addEventListener('click', planMessage);
  composer.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition && voiceButton) {
    recognition = new SpeechRecognition();
    recognition.lang = voiceLanguage?.value || 'th-TH';
    voiceLanguage?.addEventListener('change', () => {
      if (!listening) recognition.lang = voiceLanguage.value;
    });
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onstart = () => {
      listening = true;
      voiceButton.textContent = 'หยุดฟัง';
      setStatus('กำลังฟังเสียง…', 'busy');
    };
    recognition.onresult = event => {
      let finalText = '';
      let interimText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const transcriptText = event.results[index][0].transcript;
        if (event.results[index].isFinal) finalText += transcriptText;
        else interimText += transcriptText;
      }
      if (finalText) composer.value = (composer.value.trim() + ' ' + finalText).trim();
      if (interimText) setStatus('กำลังถอดเสียง: ' + interimText, 'busy');
    };
    recognition.onerror = event => {
      setStatus('ไม่สามารถใช้ไมโครโฟนได้: ' + event.error, 'error');
    };
    recognition.onend = () => {
      listening = false;
      voiceButton.textContent = 'พูดคำสั่ง';
      if (!busy) setStatus('พร้อมรับคำสั่ง', 'idle');
    };
    voiceButton.addEventListener('click', () => {
      if (listening) recognition.stop();
      else {
        try { recognition.start(); }
        catch { setStatus('เริ่มไมโครโฟนไม่ได้ กรุณาลองอีกครั้ง', 'error'); }
      }
    });
  } else if (voiceButton) {
    voiceButton.disabled = true;
    voiceButton.title = 'เบราว์เซอร์นี้ไม่รองรับ Speech Recognition';
    voiceButton.textContent = 'ไม่รองรับเสียง';
  }

  byId('aiCommandClear')?.addEventListener('click', () => {
    transcript.replaceChildren();
    history.length = 0;
    planPanel.replaceChildren();
    planPanel.hidden = true;
    setStatus('ล้างประวัติในหน้านี้แล้ว', 'success');
  });

  document.querySelectorAll('[data-ai-command-prompt]').forEach(button => {
    button.addEventListener('click', () => {
      composer.value = button.dataset.aiCommandPrompt || '';
      composer.focus();
    });
  });

  setStatus('พร้อมรับคำสั่ง', 'idle');
})();
