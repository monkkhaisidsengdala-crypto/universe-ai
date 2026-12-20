import { prepareCognition, reviewResponse } from "./cognitive-core.js";
import { analyzeQuery, recordFeedback } from "./learning-engine.js";

const MODEL = "gemini-3.5-flash-lite";
const VERSION = "3.1.0";
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
  "Content-Type": "application/json; charset=utf-8"
};

function json(data, status = 200, requestId = crypto.randomUUID()) {
  return new Response(JSON.stringify({ requestId, ...data }), {
    status,
    headers: HEADERS
  });
}
function text(value, max = 12000) {
  return String(value ?? "").trim().slice(0, max);
}
function safeError(error) {
  return error instanceof Error ? error.message.slice(0, 500) : "Unknown error";
}

async function retrieveKnowledge(db, message) {
  const analysis = analyzeQuery(message);
  if (!analysis.success) return [];
  const terms = analysis.searchTerms.slice(0, 12);
  if (!terms.length) return [];
  const where = terms.map(() => "(title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\')").join(" OR ");
  const params = [];
  for (const term of terms) {
    const escaped = term.replace(/[\\%_]/g, "\\$&");
    params.push("%" + escaped + "%", "%" + escaped + "%");
  }
  const result = await db.prepare(
    "SELECT id,title,content,source,category,confidence FROM knowledge " +
    "WHERE status='approved' AND (" + where + ") " +
    "ORDER BY confidence DESC LIMIT 8"
  ).bind(...params).all();
  return result.results || [];
}

async function handleChat(request, env, requestId) {
  if (!env.GEMINI_API_KEY) return json({ success:false, error:"CONFIG_MISSING", message:"GEMINI_API_KEY is not configured" }, 500, requestId);
  let body;
  try { body = await request.json(); }
  catch { return json({ success:false, error:"INVALID_JSON", message:"Request body must be valid JSON" }, 400, requestId); }

  const message = text(body.message);
  if (!message) return json({ success:false, error:"EMPTY_MESSAGE", message:"Message is required" }, 400, requestId);
  if (message.length > 12000) return json({ success:false, error:"MESSAGE_TOO_LONG", message:"Message exceeds 12000 characters" }, 413, requestId);

  const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
  let memories = [];
  if (env.DB) {
    try { memories = await retrieveKnowledge(env.DB, message); }
    catch (error) { console.error("knowledge_retrieval_failed", requestId, safeError(error)); }
  }

  const cognition = prepareCognition({ message, memories, history });
  if (!cognition.success) return json({ success:false, error:"COGNITION_INPUT_INVALID", message:cognition.error }, 400, requestId);

  const skillInstructions = cognition.skillContext.instructions.join("\n");
  const memoryBlock = memories.length
    ? "\n\nความรู้จากฐานข้อมูลที่ผ่านการอนุมัติ (ใช้เมื่อเกี่ยวข้องเท่านั้น):\n" +
      memories.map(k => "หัวข้อ: " + text(k.title,200) + "\nเนื้อหา: " + text(k.content,1500) + "\nที่มา: " + text(k.source,200)).join("\n\n")
    : "\n\nไม่พบความรู้ที่ตรงในฐานข้อมูลถาวร ห้ามอ้างว่าค้นพบข้อมูลจากฐานความรู้";

  const contents = [];
  for (const item of cognition.history) {
    const role = item.role === "assistant" ? "model" : "user";
    if (contents.length && contents[contents.length - 1].role === role) {
      contents[contents.length - 1].parts[0].text += "\n" + item.content;
    } else {
      contents.push({ role, parts: [{ text: item.content }] });
    }
  }
  // Gemini conversation history must begin with a user turn.
  while (contents.length && contents[0].role !== "user") contents.shift();
  while (contents.length && contents[contents.length - 1].role === "model") contents.pop();

  const prompt = [
    "คำถามปัจจุบันของผู้ใช้:\n" + message,
    memoryBlock,
    "\nประเภทงาน: " + cognition.taskType,
    "\nแผนตรวจสอบ: " + cognition.plan.join(" → "),
    skillInstructions ? "\nแนวทางทักษะที่เกี่ยวข้อง:\n" + skillInstructions : "",
    "\nข้อกำหนด: แนะนำตัวว่า Universe AI ไม่ใช่ Google AI; ห้ามอ้างความสามารถหรือฐานข้อมูลที่ไม่มีจริง; ระบุข้อจำกัดเมื่อไม่แน่ใจ; ตอบภาษาที่ผู้ใช้ใช้; แยกข้อเท็จจริงกับข้อสันนิษฐาน; ไม่เปิดเผย secrets."
  ].join("\n");

  contents.push({ role:"user", parts:[{ text:prompt }] });
  let upstream;
  try {
    upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + MODEL + ":generateContent", {
      method:"POST",
      headers:{ "Content-Type":"application/json", "x-goog-api-key":env.GEMINI_API_KEY },
      body:JSON.stringify({
        systemInstruction:{ parts:[{ text:"คุณคือ Universe AI ผู้ช่วย AI อิสระที่ใช้โมเดล Gemini เป็นเครื่องมือภาษา ไม่ใช่ผลิตภัณฑ์ของ Google โดยตรง ตอบอย่างสุภาพ รอบคอบ และซื่อสัตย์ต่อข้อจำกัด" }] },
        contents,
        generationConfig:{ temperature:0.5, maxOutputTokens:2048 }
      }),
      signal: AbortSignal.timeout(25000)
    });
  } catch (error) {
    console.error("gemini_fetch_failed", requestId, safeError(error));
    return json({ success:false, error:"UPSTREAM_UNREACHABLE", message:"เชื่อมต่อบริการโมเดลไม่สำเร็จ กรุณาลองใหม่", detail:safeError(error) }, 502, requestId);
  }

  let data;
  try { data = await upstream.json(); }
  catch { return json({ success:false, error:"UPSTREAM_INVALID_JSON", message:"โมเดลส่งข้อมูลกลับมาไม่ถูกต้อง", upstreamStatus:upstream.status }, 502, requestId); }

  if (!upstream.ok) {
    const providerMessage = text(data?.error?.message || "Gemini request failed", 500);
    console.error("gemini_api_error", requestId, upstream.status, providerMessage);
    return json({
      success:false, error:"GEMINI_API_ERROR", message:providerMessage,
      upstreamStatus:upstream.status
    }, 502, requestId);
  }

  const answer = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim();
  if (!answer) {
    const reason = data.promptFeedback?.blockReason || data.candidates?.[0]?.finishReason || "EMPTY_RESPONSE";
    return json({ success:false, error:"EMPTY_MODEL_RESPONSE", message:"โมเดลไม่ส่งข้อความคำตอบ", reason }, 502, requestId);
  }
  const review = reviewResponse({ answer, message });
  return json({
    success:true, answer, reply:answer, response:answer,
    model:MODEL, version:VERSION, knowledgeUsed:memories.length,
    taskType:cognition.taskType, skillsUsed:cognition.skillContext.selected.map(s => s.id),
    review
  }, 200, requestId);
}

async function handleLearn(request, env, requestId) {
  if (!env.DB) return json({ success:false,error:"DATABASE_UNAVAILABLE",message:"D1 binding DB is missing" },500,requestId);
  let body;
  try { body = await request.json(); } catch { return json({success:false,error:"INVALID_JSON"},400,requestId); }
  const title = text(body.title,200);
  const content = text(body.content);
  if (!title || !content) return json({success:false,error:"TITLE_AND_CONTENT_REQUIRED"},400,requestId);
  if (content.length > 12000) return json({success:false,error:"CONTENT_TOO_LONG"},413,requestId);
  const id = crypto.randomUUID();
  try {
    await env.DB.prepare("INSERT INTO knowledge (id,title,content,source,category,confidence,status) VALUES (?,?,?,?,?,?,?)")
      .bind(id,title,content,text(body.source || "user-submission",200),text(body.category || "general",100),0.5,"pending_review").run();
    return json({success:true,id,status:"pending_review",message:"ส่งความรู้เข้าคิวรอตรวจสอบแล้ว"},200,requestId);
  } catch(error) {
    console.error("knowledge_insert_failed",requestId,safeError(error));
    return json({success:false,error:"DATABASE_WRITE_FAILED",message:safeError(error)},500,requestId);
  }
}

async function handleKnowledge(request, env, requestId) {
  if (!env.DB) return json({success:false,error:"DATABASE_UNAVAILABLE"},500,requestId);
  const url = new URL(request.url);
  const q = text(url.searchParams.get("q"),500);
  try {
    if (q) {
      const results = await retrieveKnowledge(env.DB,q);
      return json({success:true,count:results.length,results},200,requestId);
    }
    const result = await env.DB.prepare("SELECT id,title,content,source,category,confidence,status,created_at FROM knowledge ORDER BY created_at DESC LIMIT 50").all();
    return json({success:true,count:result.results?.length || 0,results:result.results || []},200,requestId);
  } catch(error) {
    console.error("knowledge_read_failed",requestId,safeError(error));
    return json({success:false,error:"DATABASE_READ_FAILED",message:safeError(error)},500,requestId);
  }
}

async function handleFeedback(request, env, requestId) {
  if (!env.DB) return json({success:false,error:"DATABASE_UNAVAILABLE"},500,requestId);
  let body;
  try { body = await request.json(); } catch { return json({success:false,error:"INVALID_JSON"},400,requestId); }
  const parsed = recordFeedback({
    question:text(body.question,2000), answer:text(body.answer,5000),
    rating:Number(body.rating), comment:text(body.comment,1000)
  });
  if (!parsed.success) return json({success:false,error:"INVALID_FEEDBACK",message:parsed.error},400,requestId);
  const f = parsed.feedback;
  try {
    await env.DB.prepare("INSERT INTO feedback (id,question,answer,rating,comment) VALUES (?,?,?,?,?)")
      .bind(f.id,f.question,f.answer,f.rating,f.comment).run();
    return json({success:true,message:"บันทึกความคิดเห็นแล้ว"},200,requestId);
  } catch(error) {
    console.error("feedback_insert_failed",requestId,safeError(error));
    return json({success:false,error:"FEEDBACK_WRITE_FAILED",message:safeError(error)},500,requestId);
  }
}

async function health(env, requestId) {
  let database = "not_configured";
  if (env.DB) {
    try { await env.DB.prepare("SELECT 1").first(); database = "connected"; }
    catch(error) { database = "error"; console.error("health_db_failed",requestId,safeError(error)); }
  }
  return json({
    success:true,name:"Universe AI API",status:"online",version:VERSION,model:MODEL,database,
    features:["Gemini Chat","Cognitive Core","Skill Selection","D1 Knowledge Retrieval","Human-reviewed Learning","Feedback Storage","Structured Diagnostics"]
  },200,requestId);
}

export default {
  async fetch(request, env) {
    const requestId = crypto.randomUUID();
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers:HEADERS});
    try {
      if (url.pathname === "/" && request.method === "GET") return health(env,requestId);
      if (url.pathname === "/api/chat" && request.method === "POST") return handleChat(request,env,requestId);
      if ((url.pathname === "/api/learn" || url.pathname === "/api/knowledge") && request.method === "POST") return handleLearn(request,env,requestId);
      if (url.pathname === "/api/knowledge" && request.method === "GET") return handleKnowledge(request,env,requestId);
      if (url.pathname === "/api/feedback" && request.method === "POST") return handleFeedback(request,env,requestId);
      return json({success:false,error:"NOT_FOUND",message:"Endpoint not found"},404,requestId);
    } catch(error) {
      console.error("worker_unhandled_error",requestId,safeError(error));
      return json({success:false,error:"INTERNAL_ERROR",message:"เกิดข้อผิดพลาดภายในระบบ",detail:safeError(error)},500,requestId);
    }
  }
};
