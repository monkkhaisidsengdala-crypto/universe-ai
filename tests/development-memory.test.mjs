import test from "node:test";
import assert from "node:assert/strict";
import {createDevelopmentMemory,proposeDevelopmentLesson,reviewDevelopmentLesson,searchApprovedDevelopmentLessons,summarizeDevelopmentMemory,MAX_DEVELOPMENT_LESSONS} from "../development-memory-core.js";
test("lessons remain pending until approved",()=>{const r=proposeDevelopmentLesson(null,{id:"a1",title:"CI network failure",lesson:"Check endpoint and service availability before retrying.",tags:["ci","network"]});assert.equal(r.entry.status,"pending");assert.equal(searchApprovedDevelopmentLessons(r.memory,"CI network").length,0);});
test("only approved lessons are reusable",()=>{const a=proposeDevelopmentLesson(null,{id:"a2",title:"Patch validation",lesson:"Verify unified diff hunk counts before code review."});const rejected=reviewDevelopmentLesson(a.memory,"a2","reject");assert.equal(searchApprovedDevelopmentLessons(rejected.memory,"patch validation").length,0);const b=proposeDevelopmentLesson(null,{id:"a3",title:"Patch validation",lesson:"Verify unified diff hunk counts before code review."});const ok=reviewDevelopmentLesson(b.memory,"a3","approve");assert.equal(searchApprovedDevelopmentLessons(ok.memory,"patch validation").length,1);});
test("rejects short and duplicate lessons",()=>{const a=proposeDevelopmentLesson(null,{id:"a4",title:"Useful lesson",lesson:"A sufficiently detailed lesson for testing."});assert.equal(proposeDevelopmentLesson(a.memory,{id:"a5",title:"Useful lesson",lesson:"A sufficiently detailed lesson for testing."}).valid,false);assert.equal(proposeDevelopmentLesson(null,{id:"a6",title:"bad",lesson:"short"}).valid,false);});
test("bounds history and summarizes review counts",()=>{let m=createDevelopmentMemory();for(let i=0;i<MAX_DEVELOPMENT_LESSONS+2;i++){m=proposeDevelopmentLesson(m,{id:"id"+i,title:"Lesson "+i,lesson:"Detailed development lesson number "+i+"."}).memory;}assert.equal(m.lessons.length,50);assert.deepEqual(summarizeDevelopmentMemory(m),{total:50,pending:50,approved:0,rejected:0});});
test("rejects unknown IDs and invalid review actions",()=>{assert.equal(reviewDevelopmentLesson(null,"missing","approve").valid,false);assert.equal(reviewDevelopmentLesson(null,"missing","x").valid,false);});


import { createDevelopmentLessonFromRecovery, searchApprovedDevelopmentLessons } from "../development-memory-core.js";

test("recovery assessments create pending lessons only after both human reviews", () => {
  const memory = createDevelopmentMemory();
  const failure = {
    failedTaskTitle: "Worker regression",
    failureCategory: "configuration",
    reviewStatus: "approved",
    recoveryAssessment: {
      outcome: "recovered",
      evidence: "Follow-up CI run passed on the referenced commit",
      commitSha: "b".repeat(40),
      reviewStatus: "pending"
    }
  };
  assert.equal(createDevelopmentLessonFromRecovery(memory, failure).valid, false);
  const approved = {
    ...failure,
    recoveryAssessment: { ...failure.recoveryAssessment, reviewStatus: "approved" }
  };
  const proposed = createDevelopmentLessonFromRecovery(memory, approved, {
    id: "recovery-lesson-1", createdAt: "2026-12-20T15:00:00Z"
  });
  assert.equal(proposed.valid, true);
  assert.equal(proposed.entry.status, "pending");
  assert.equal(searchApprovedDevelopmentLessons(proposed.memory, "Worker regression").length, 0);
  const reviewed = reviewDevelopmentLesson(proposed.memory, "recovery-lesson-1", "approve", "2026-12-20T15:01:00Z");
  assert.equal(reviewed.valid, true);
  assert.equal(searchApprovedDevelopmentLessons(reviewed.memory, "Worker regression").length, 1);
});

test("recovery lesson creation rejects missing evidence and preserves review boundaries", () => {
  const failure = {
    failedTaskTitle: "API test",
    failureCategory: "dependency",
    reviewStatus: "approved",
    recoveryAssessment: { outcome: "uncertain", evidence: "short", reviewStatus: "approved" }
  };
  assert.equal(createDevelopmentLessonFromRecovery(createDevelopmentMemory(), failure).valid, false);
  assert.equal(createDevelopmentLessonFromRecovery(createDevelopmentMemory(), {
    ...failure, reviewStatus: "pending"
  }).valid, false);
});
