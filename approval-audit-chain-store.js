import {calculateApprovalAuditHash,verifyApprovalAuditChain,APPROVAL_AUDIT_CHAIN_GENESIS} from "./approval-audit-chain-core.js";

const HASH_PATTERN=/^[a-f0-9]{64}$/;
const EVENTS=new Set(["requested","approved","rejected"]);

function validateAuditRecord(record) {
  if(!record||typeof record!=="object"||Array.isArray(record))throw new TypeError("INVALID_AUDIT_RECORD");
  const {id,requestId,event,actor,detailsJson,createdAt}=record;
  if(typeof id!=="string"||!id||typeof requestId!=="string"||!requestId)throw new TypeError("INVALID_AUDIT_IDENTITY");
  if(!EVENTS.has(event)||typeof actor!=="string"||!actor||typeof createdAt!=="string"||!createdAt)throw new TypeError("INVALID_AUDIT_FIELDS");
  if(typeof detailsJson!=="string")throw new TypeError("INVALID_AUDIT_DETAILS");
  let details;
  try{details=JSON.parse(detailsJson);}catch{throw new TypeError("INVALID_AUDIT_DETAILS");}
  if(!details||typeof details!=="object"||Array.isArray(details))throw new TypeError("INVALID_AUDIT_DETAILS");
}

export async function prepareApprovalAuditChainAppend(db,record) {
  if(!db||typeof db.prepare!=="function")throw new TypeError("DATABASE_UNAVAILABLE");
  validateAuditRecord(record);
  const head=await db.prepare("SELECT sequence, head_hash FROM approval_audit_chain_head WHERE id='global'").first();
  if(!head)throw new Error("APPROVAL_AUDIT_CHAIN_HEAD_MISSING");
  const sequence=Number(head.sequence);
  const previousHash=head.head_hash;
  if(!Number.isSafeInteger(sequence)||sequence<0)throw new Error("APPROVAL_AUDIT_CHAIN_SEQUENCE_INVALID");
  if(typeof previousHash!=="string"||!HASH_PATTERN.test(previousHash))throw new Error("APPROVAL_AUDIT_CHAIN_HEAD_INVALID");
  if(sequence===0&&previousHash!==APPROVAL_AUDIT_CHAIN_GENESIS)throw new Error("APPROVAL_AUDIT_CHAIN_GENESIS_INVALID");
  const entry={sequence:sequence+1,previousHash,...record};
  const entryHash=await calculateApprovalAuditHash(entry);
  const canonicalJson=JSON.stringify(entry);
  const statement=db.prepare("INSERT INTO approval_audit_chain_entries (sequence,audit_id,previous_hash,entry_hash,canonical_json,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM approval_audit_log WHERE id=?)")
    .bind(entry.sequence,entry.id,entry.previousHash,entryHash,canonicalJson,entry.createdAt,entry.id);
  return {statement,entry:{...entry,entryHash,canonicalJson}};
}

export async function verifyApprovalAuditChainRows(rows,head) {
  if(!Array.isArray(rows)||!head)return {success:false,valid:false,error:"APPROVAL_AUDIT_CHAIN_STORAGE_INVALID",checked:0};
  const entries=[];
  for(const row of rows) {
    try {
      if(!row||typeof row.canonical_json!=="string")throw new Error("INVALID_CANONICAL_JSON");
      const entry=JSON.parse(row.canonical_json);
      if(!entry||typeof entry!=="object"||Array.isArray(entry)||entry.id!==row.audit_id||
         entry.sequence!==Number(row.sequence)||entry.previousHash!==row.previous_hash||
         entry.createdAt!==row.created_at)throw new Error("AUDIT_CHAIN_ROW_MISMATCH");
      if(row.linked_audit_id!==entry.id||row.linked_request_id!==entry.requestId||
         row.linked_event!==entry.event||row.linked_actor!==entry.actor||
         row.linked_details_json!==entry.detailsJson||row.linked_created_at!==entry.createdAt)
        throw new Error("AUDIT_CHAIN_LEGACY_LOG_MISMATCH");
      entries.push({...entry,entryHash:row.entry_hash});
    } catch(error) {
      return {success:false,valid:false,error:error instanceof Error?error.message:"AUDIT_CHAIN_ROW_INVALID",checked:entries.length};
    }
  }
  return verifyApprovalAuditChain(entries,{expectedHead:head.head_hash,expectedSequence:Number(head.sequence)});
}
