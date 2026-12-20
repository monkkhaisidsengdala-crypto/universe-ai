import test from "node:test";
import assert from "node:assert/strict";
import { buildAutonomousDecision, buildInternalBrainReply } from "../worker-standalone.js";

test("composes Thai internal response without external model", () => {
 const message="ช่วยวางแผนพัฒนา Universe AI";
 const result=buildInternalBrainReply({message,decision:buildAutonomousDecision({message})});
 assert.equal(result.success,true); assert.match(result.answer,/สมองภายใน/);
 assert.match(result.answer,/แนวทางดำเนินงาน/); assert.equal(result.requiresModelCall,false);
 assert.equal(result.externalActionExecuted,false);
});
test("composes English internal response", () => {
 const message="Plan a software project";
 const result=buildInternalBrainReply({message,decision:buildAutonomousDecision({message})});
 assert.match(result.answer,/internal brain/); assert.match(result.answer,/Proposed plan/);
});
test("discloses evidence gaps instead of inventing sources", () => {
 const message="ค้นคว้าข้อมูลและแหล่งอ้างอิง";
 const result=buildInternalBrainReply({message,decision:buildAutonomousDecision({message})});
 assert.match(result.answer,/ยังไม่มีหลักฐาน/); assert.equal(result.readiness,"needs_evidence");
});
test("shows approved knowledge titles", () => {
 const message="ค้นฐานความรู้";
 const decision=buildAutonomousDecision({message,knowledgeCount:1});
 const result=buildInternalBrainReply({message,decision,memories:[{title:"Approved handbook",source:"internal-review"}]});
 assert.match(result.answer,/Approved handbook/);
});
test("requires human approval for risky requests", () => {
 const message="deploy production";
 const result=buildInternalBrainReply({message,decision:buildAutonomousDecision({message})});
 assert.match(result.answer,/human approval/); assert.equal(result.externalActionExecuted,false);
});
test("rejects invalid composition inputs", () => {
 assert.equal(buildInternalBrainReply({message:"",decision:{success:true}}).success,false);
 assert.equal(buildInternalBrainReply({message:"test"}).success,false);
});
