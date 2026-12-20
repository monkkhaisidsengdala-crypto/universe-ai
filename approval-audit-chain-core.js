const HASH_PATTERN=/^[a-f0-9]{64}$/;
const ZERO_HASH="0".repeat(64);
export const MAX_APPROVAL_AUDIT_CHAIN_VERIFY_ENTRIES=10000;
const EVENTS=new Set(["requested","approved","rejected"]);

function canonicalAuditPayload(entry) {
  if(!entry||typeof entry!=="object"||Array.isArray(entry))throw new TypeError("INVALID_AUDIT_ENTRY");
  const {sequence,previousHash,id,requestId,event,actor,detailsJson,createdAt}=entry;
  if(!Number.isSafeInteger(sequence)||sequence<1)throw new TypeError("INVALID_AUDIT_SEQUENCE");
  if(typeof previousHash!=="string"||!HASH_PATTERN.test(previousHash))throw new TypeError("INVALID_AUDIT_PREVIOUS_HASH");
  if(typeof id!=="string"||!id||typeof requestId!=="string"||!requestId)throw new TypeError("INVALID_AUDIT_IDENTITY");
  if(!EVENTS.has(event)||typeof actor!=="string"||!actor||typeof createdAt!=="string"||!createdAt)throw new TypeError("INVALID_AUDIT_FIELDS");
  if(typeof detailsJson!=="string")throw new TypeError("INVALID_AUDIT_DETAILS");
  let details;
  try{details=JSON.parse(detailsJson);}catch{throw new TypeError("INVALID_AUDIT_DETAILS");}
  if(!details||typeof details!=="object"||Array.isArray(details))throw new TypeError("INVALID_AUDIT_DETAILS");
  return JSON.stringify({sequence,previousHash,id,requestId,event,actor,detailsJson,createdAt});
}

async function sha256Hex(value) {
  if(!globalThis.crypto?.subtle)throw new Error("WEB_CRYPTO_UNAVAILABLE");
  const bytes=new TextEncoder().encode(value);
  const digest=await globalThis.crypto.subtle.digest("SHA-256",bytes);
  return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
}

export async function calculateApprovalAuditHash(entry) {
  return sha256Hex(canonicalAuditPayload(entry));
}

export async function verifyApprovalAuditChain(entries,{expectedHead=null,expectedSequence=null}={}) {
  if(!Array.isArray(entries))return {success:false,valid:false,error:"INVALID_AUDIT_ENTRIES",checked:0};
  if(entries.length>MAX_APPROVAL_AUDIT_CHAIN_VERIFY_ENTRIES)
    return {success:false,valid:false,error:"AUDIT_CHAIN_VERIFY_LIMIT_EXCEEDED",checked:0,limit:MAX_APPROVAL_AUDIT_CHAIN_VERIFY_ENTRIES};
  let previousHash=ZERO_HASH,sequence=0;
  for(const entry of entries) {
    try {
      if(!entry||entry.sequence!==sequence+1||entry.previousHash!==previousHash)
        return {success:false,valid:false,error:"AUDIT_CHAIN_LINK_MISMATCH",checked:sequence,failedSequence:entry?.sequence??null};
      const actualHash=await calculateApprovalAuditHash(entry);
      if(typeof entry.entryHash!=="string"||!HASH_PATTERN.test(entry.entryHash)||actualHash!==entry.entryHash)
        return {success:false,valid:false,error:"AUDIT_ENTRY_HASH_MISMATCH",checked:sequence,failedSequence:entry.sequence};
      previousHash=actualHash;
      sequence=entry.sequence;
    } catch(error) {
      return {success:false,valid:false,error:error instanceof Error?error.message:"INVALID_AUDIT_ENTRY",checked:sequence,failedSequence:entry?.sequence??null};
    }
  }
  if(expectedSequence!==null&&expectedSequence!==sequence)
    return {success:false,valid:false,error:"AUDIT_CHAIN_SEQUENCE_MISMATCH",checked:sequence};
  if(expectedHead!==null&&expectedHead!==previousHash)
    return {success:false,valid:false,error:"AUDIT_CHAIN_HEAD_MISMATCH",checked:sequence};
  return {success:true,valid:true,checked:sequence,headHash:previousHash};
}

export const APPROVAL_AUDIT_CHAIN_GENESIS=ZERO_HASH;
