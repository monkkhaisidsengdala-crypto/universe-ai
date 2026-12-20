import test from "node:test";
import assert from "node:assert/strict";
import { buildSemanticUnderstanding } from "../worker-standalone.js";
test("recognizes Thai continuation and context reference",()=>{const r=buildSemanticUnderstanding("ต่อ");assert.equal(r.intent,"continue");assert.equal(r.signals.referencesPreviousContext,true);assert.equal(r.language,"th");});
test("extracts software entities from mixed Thai-English",()=>{const r=buildSemanticUnderstanding("ช่วยตรวจ GitHub API และ Cloudflare Worker");assert.equal(r.taskType,"engineering");assert.ok(r.entities.some(x=>x.value==="github"));assert.ok(r.entities.some(x=>x.value==="api"));assert.ok(r.entities.some(x=>x.value==="cloudflare"));});
test("detects negation and model independence constraint",()=>{const r=buildSemanticUnderstanding("พัฒนาโดยไม่พึ่ง AI ภายนอก");assert.equal(r.signals.negation,true);assert.ok(r.constraints.includes("avoid_external_dependency"));});
test("detects urgency question and action request",()=>{const r=buildSemanticUnderstanding("ด่วน ช่วยวิเคราะห์ระบบนี้ได้ไหม?");assert.equal(r.signals.urgency,"high");assert.equal(r.signals.asksQuestion,true);assert.equal(r.signals.asksForAction,true);});
test("extracts quoted terms and bounds entities",()=>{const r=buildSemanticUnderstanding('ค้นหา "Cognitive Core" และ "Memory Engine"');assert.ok(r.entities.some(x=>x.value==="Cognitive Core"));assert.ok(r.entities.some(x=>x.value==="Memory Engine"));assert.ok(r.entities.length<=12);});
test("recognizes Hindi and English",()=>{assert.equal(buildSemanticUnderstanding("नमस्ते").language,"hi");assert.equal(buildSemanticUnderstanding("Build an API").language,"en");});
test("reports heuristic confidence and limitations",()=>{const r=buildSemanticUnderstanding("ช่วยวางแผนระบบ");assert.equal(r.confidence.isCalibrated,false);assert.ok(r.limitations.length>=3);});
test("rejects empty and oversized messages",()=>{assert.equal(buildSemanticUnderstanding("").error,"EMPTY_MESSAGE");assert.equal(buildSemanticUnderstanding("x".repeat(12001)).error,"MESSAGE_TOO_LONG");});

test("inherits the previous user task type for a short continuation",()=>{
  const history=[{role:"user",content:"ช่วยพัฒนา GitHub Actions API และ Worker"},{role:"assistant",content:"วางแผนการเชื่อมต่อแล้ว"}];
  const r=buildSemanticUnderstanding("ต่อ",history);
  assert.equal(r.intent,"continue");
  assert.equal(r.taskType,"engineering");
  assert.equal(r.context.taskTypeInherited,true);
  assert.equal(r.context.previousUserTaskType,"engineering");
});
test("does not override an explicit new task with previous context",()=>{
  const history=[{role:"user",content:"ช่วยพัฒนา API"},{role:"assistant",content:"ได้ครับ"}];
  const r=buildSemanticUnderstanding("อธิบายความหมายของระบบนี้",history);
  assert.equal(r.taskType,"general");
  assert.equal(r.context.taskTypeInherited,false);
});
test("does not infer a task type when prior user context is general",()=>{
  const r=buildSemanticUnderstanding("ต่อ",[{role:"user",content:"สวัสดีครับ"}]);
  assert.equal(r.taskType,"general");
  assert.equal(r.context.taskTypeInherited,false);
});

test("tracks the active goal across repeated short continuation turns",()=>{
  const history=[
    {role:"user",content:"ช่วยพัฒนา GitHub Actions API และ Worker ให้ Universe AI ตรวจผล CI ได้"},
    {role:"assistant",content:"เพิ่ม semantic engine แล้ว"},
    {role:"user",content:"ต่อ"},
    {role:"assistant",content:"แก้ตัวจำแนกคำปฏิเสธแล้ว"}
  ];
  const r=buildSemanticUnderstanding("ต่อ",history);
  assert.equal(r.taskType,"engineering");
  assert.equal(r.context.goalInherited,true);
  assert.match(r.context.activeGoal,/GitHub Actions API/);
  assert.equal(r.context.previousUserTaskType,"engineering");
});
test("does not expose or inherit an active goal for a new explicit task",()=>{
  const history=[{role:"user",content:"พัฒนา API สำหรับระบบทดสอบ"},{role:"assistant",content:"ได้ครับ"}];
  const r=buildSemanticUnderstanding("อธิบายความหมายของคำว่า latency",history);
  assert.equal(r.context.goalInherited,false);
  assert.equal(r.context.activeGoal,null);
});


test("builds a structured semantic frame for action, target and output",()=>{
  const r=buildSemanticUnderstanding("ช่วยพัฒนาเว็บไซต์และ API พร้อมทดสอบ CI");
  assert.equal(r.version,"1.2.0");
  assert.ok(r.semanticFrame.actions.includes("create"));
  assert.ok(r.semanticFrame.targets.includes("website"));
  assert.ok(r.semanticFrame.targets.includes("api"));
  assert.ok(r.semanticFrame.targets.includes("tests"));
  assert.ok(r.semanticFrame.desiredOutputs.includes("test_evidence"));
  assert.equal(r.signals.asksForEvidence,true);
});
test("extracts dependency constraints and semantic relations",()=>{
  const r=buildSemanticUnderstanding("พัฒนาสมองกลางโดยไม่พึ่ง AI ภายนอกและใช้ความจำ");
  assert.ok(r.constraints.includes("avoid_external_dependency"));
  assert.ok(r.semanticFrame.targets.includes("ai_system"));
  assert.ok(r.semanticFrame.targets.includes("memory"));
  assert.ok(r.semanticFrame.relations.some(x=>x.type==="avoid_dependency"));
  assert.ok(r.semanticFrame.relations.some(x=>x.type==="uses"));
});
test("marks compound requests as ambiguous and retains secondary actions",()=>{
  const r=buildSemanticUnderstanding("วิเคราะห์และปรับปรุง API แล้วสร้างรายงานผลทดสอบ");
  assert.ok(r.semanticFrame.actions.includes("analyze"));
  assert.ok(r.semanticFrame.actions.includes("modify"));
  assert.ok(r.semanticFrame.actions.includes("create"));
  assert.equal(r.semanticFrame.ambiguous,true);
  assert.equal(r.signals.asksComparison,false);
  assert.equal(r.signals.asksForEvidence,true);
});
test("bounds semantic frame and reports a missing target slot",()=>{
  const r=buildSemanticUnderstanding("ช่วยอธิบาย");
  assert.ok(r.semanticFrame.actions.length<=5);
  assert.ok(r.semanticFrame.targets.length<=8);
  assert.deepEqual(r.semanticFrame.unresolvedSlots,["target"]);
});


import { buildAutonomousDecision } from "../worker-standalone.js";

test("uses semantic targets and relations to add focused internal planning steps", () => {
  const message = "เชื่อม Worker กับ API ใน GitHub repository และทดสอบ CI";
  const decision = buildAutonomousDecision({ message });
  assert.equal(decision.success, true);
  assert.ok(decision.workflow.semanticContext.targets.includes("api"));
  assert.ok(decision.workflow.semanticContext.targets.includes("worker"));
  assert.ok(decision.workflow.semanticContext.targets.includes("repository"));
  assert.ok(decision.workflow.semanticContext.targets.includes("tests"));
  assert.ok(decision.workflow.steps.some(step => step.id === "focus_worker_api_contract"));
  assert.ok(decision.workflow.steps.some(step => step.id === "focus_repository_ci_evidence"));
  assert.equal(decision.workflow.validation.valid, true);
  assert.equal(decision.workflow.executionMode, "plan_only");
  assert.equal(decision.risk.externalActionExecuted, false);
});

test("adds internal memory-cycle focus without treating heuristic targets as verified facts", () => {
  const message = "พัฒนาสมองกลางและความจำของ AI";
  const decision = buildAutonomousDecision({ message });
  assert.ok(decision.workflow.steps.some(step => step.id === "focus_brain_memory_cycle"));
  assert.ok(decision.workflow.semanticContext.relations.some(relation => relation.type === "uses"));
  assert.equal(decision.workflow.planReview.verified, false);
});


import { evaluateReasoningPlan } from "../worker-standalone.js";

test("self-evaluation reports target and output coverage without claiming verification", () => {
  const decision = buildAutonomousDecision({ message: "เชื่อม Worker กับ API ใน GitHub repository และทดสอบ CI" });
  const evaluation = decision.workflow.selfEvaluation;
  assert.equal(evaluation.version, "1.0.0");
  assert.ok(evaluation.coverage.targetCoverage > 0);
  assert.equal(evaluation.verified, false);
  assert.equal(evaluation.humanApprovalRequired, true);
  assert.equal(evaluation.automaticActions, 0);
  assert.equal(evaluation.status, "review_required");
});

test("self-evaluation flags unresolved targets and missing plan coverage", () => {
  const evaluation = evaluateReasoningPlan({
    semanticContext: { targets: ["database", "mobile"], desiredOutputs: ["report"], unresolvedSlots: ["target"] },
    steps: [{ id: "understand", action: "ตีความคำถาม", dependsOn: [] }],
    validation: { valid: true }
  });
  assert.equal(evaluation.status, "needs_attention");
  assert.ok(evaluation.issues.includes("semantic_targets_not_explicitly_covered"));
  assert.ok(evaluation.issues.includes("desired_outputs_not_explicitly_covered"));
  assert.ok(evaluation.warnings.includes("request_has_unresolved_slots"));
  assert.ok(evaluation.recommendations.length > 0);
  assert.equal(evaluation.verified, false);
});

test("self-evaluation flags an evidence request when the plan lacks verification", () => {
  const evaluation = evaluateReasoningPlan({
    semanticContext: { targets: [], desiredOutputs: ["test_evidence"], unresolvedSlots: [] },
    steps: [{ id: "prepare", action: "เตรียมคำตอบ", dependsOn: [] }],
    validation: { valid: true }
  });
  assert.ok(evaluation.warnings.includes("evidence_requested_but_no_verification_step"));
});

test("self-evaluation flags invalid dependencies and handles empty plans", () => {
  const evaluation = evaluateReasoningPlan({
    semanticContext: null,
    steps: [],
    validation: { valid: false }
  });
  assert.equal(evaluation.status, "needs_attention");
  assert.ok(evaluation.issues.includes("workflow_dependencies_invalid"));
  assert.ok(evaluation.issues.includes("plan_has_no_steps"));
});


import { formatSelfEvaluationSummary } from "../worker-standalone.js";
test("formats bounded self-evaluation feedback for Thai chat responses", () => {
  const summary = formatSelfEvaluationSummary({
    status:"needs_attention", coverage:{targetCoverage:0.5,outputCoverage:1},
    issues:["missing_target"], warnings:["unresolved_slot"], recommendations:["เพิ่มขั้นตอนตรวจฐานข้อมูล"]
  }, "th");
  assert.match(summary,/ความครอบคลุมเป้าหมาย: 50%/);
  assert.match(summary,/ความครอบคลุมผลลัพธ์: 100%/);
  assert.match(summary,/เพิ่มขั้นตอนตรวจฐานข้อมูล/);
  assert.match(summary,/ไม่ใช่การยืนยันว่าทำงานสำเร็จ/);
});
test("formats English self-evaluation and unavailable coverage", () => {
  const summary = formatSelfEvaluationSummary({
    status:"review_required", coverage:{targetCoverage:null,outputCoverage:0.75},
    issues:[],warnings:[],recommendations:[]
  }, "en");
  assert.match(summary,/Target coverage: n\/a/);
  assert.match(summary,/Output coverage: 75%/);
  assert.match(summary,/does not verify task completion/);
});


import { assessCommitCiEvidence } from "../worker-standalone.js";
const passingCiEvidence = {
  evidenceType:"universe-ai-github-actions-ci",
  repository:"monkkhaisidsengdala-crypto/universe-ai",
  headSha:"a".repeat(40), event:"push", runStatus:"completed", runConclusion:"success",
  workflowRunId:123456, runUrl:"https://github.com/monkkhaisidsengdala-crypto/universe-ai/actions/runs/123456",
  expectedNodeVersions:[22,24],
  matrixJobs:[22,24].map(version=>({
    name:"Node.js "+version+" quality and regression",status:"completed",conclusion:"success"
  }))
};
test("accepts complete successful CI evidence only for the exact repository and commit",()=>{
  const result=assessCommitCiEvidence(passingCiEvidence,{
    repository:"monkkhaisidsengdala-crypto/universe-ai",commitSha:"a".repeat(40)
  });
  assert.equal(result.status,"passed");
  assert.equal(result.passed,true);
  assert.equal(result.verified,false);
});
test("rejects CI evidence for another commit",()=>{
  const result=assessCommitCiEvidence(passingCiEvidence,{
    repository:"monkkhaisidsengdala-crypto/universe-ai",commitSha:"b".repeat(40)
  });
  assert.equal(result.status,"rejected");
  assert.ok(result.reasons.includes("commit_sha_mismatch"));
});
test("rejects incomplete or failed Node matrix evidence",()=>{
  const evidence={...passingCiEvidence,matrixJobs:passingCiEvidence.matrixJobs.map(job=>
    job.name.includes("22")?{...job,conclusion:"failure"}:job)};
  const result=assessCommitCiEvidence(evidence,{
    repository:"monkkhaisidsengdala-crypto/universe-ai",commitSha:"a".repeat(40)
  });
  assert.equal(result.passed,false);
  assert.ok(result.reasons.includes("matrix_job_not_successful_22"));
});
test("accepts finalized test-matrix evidence while the evidence job keeps the workflow running",()=>{
  const evidence={...passingCiEvidence,runStatus:"in_progress",runConclusion:null,
    testMatrixStatus:"completed",testMatrixConclusion:"success"};
  const result=assessCommitCiEvidence(evidence,{
    repository:"monkkhaisidsengdala-crypto/universe-ai",commitSha:"a".repeat(40)
  });
  assert.equal(result.status,"passed");
  assert.equal(result.passed,true);
});
test("rejects a failed test matrix even when the workflow evidence job runs successfully",()=>{
  const evidence={...passingCiEvidence,runStatus:"in_progress",runConclusion:null,
    testMatrixStatus:"completed",testMatrixConclusion:"failure"};
  const result=assessCommitCiEvidence(evidence,{
    repository:"monkkhaisidsengdala-crypto/universe-ai",commitSha:"a".repeat(40)
  });
  assert.equal(result.passed,false);
  assert.ok(result.reasons.includes("test_matrix_not_successful"));
});
test("does not treat missing CI evidence as a pass",()=>{
  assert.equal(assessCommitCiEvidence(null,{repository:"repo",commitSha:"a".repeat(40)}).status,"unavailable");
});

import { fetchCommitCiEvidence } from "../worker-standalone.js";
test("fetches live GitHub Actions evidence for an exact commit and both Node matrix jobs",async()=>{
  const sha="c".repeat(40);
  const calls=[];
  const fetchImpl=async(url,options)=>{
    calls.push({url,options});
    if(url.includes("/actions/runs?")) return new Response(JSON.stringify({workflow_runs:[{
      id:987,run_number:12,path:".github/workflows/test.yml",event:"push",head_sha:sha,
      status:"completed",conclusion:"success",html_url:"https://github.com/monkkhaisidsengdala-crypto/universe-ai/actions/runs/987"
    }]}),{status:200});
    return new Response(JSON.stringify({jobs:[22,24].map(version=>({
      name:"Node.js "+version+" quality and regression",status:"completed",conclusion:"success"
    }))}),{status:200});
  };
  const result=await fetchCommitCiEvidence(sha,{fetchImpl});
  assert.equal(result.success,true);
  assert.equal(result.assessment.status,"passed");
  assert.equal(result.assessment.verified,false);
  assert.equal(calls.length,2);
  assert.ok(calls.every(call=>call.url.startsWith("https://api.github.com/repos/monkkhaisidsengdala-crypto/universe-ai/")));
});
test("rejects malformed commit SHA before making a GitHub request",async()=>{
  let called=false;
  const result=await fetchCommitCiEvidence("not-a-sha",{fetchImpl:async()=>{called=true;}});
  assert.equal(result.error,"INVALID_COMMIT_SHA");
  assert.equal(called,false);
});
test("reports unavailable evidence when GitHub has no matching push run",async()=>{
  const result=await fetchCommitCiEvidence("d".repeat(40),{
    fetchImpl:async()=>new Response(JSON.stringify({workflow_runs:[]}),{status:200})
  });
  assert.equal(result.success,true);
  assert.equal(result.assessment.status,"unavailable");
  assert.equal(result.assessment.passed,false);
});
