// Verify that approval metadata describes the exact unified diff being reviewed.
export async function verifyApprovalPatchBinding({patch,patchSha256,files}={}) {
  if(typeof patch!=="string"||!patch.trim()||patch.length>24000)
    return {success:false,error:"APPROVAL_PATCH_REQUIRED"};
  const digestBytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(patch));
  const actualDigest=Array.from(new Uint8Array(digestBytes),byte=>byte.toString(16).padStart(2,"0")).join("");
  if(typeof patchSha256!=="string"||patchSha256.toLowerCase()!==actualDigest)
    return {success:false,error:"APPROVAL_PATCH_DIGEST_MISMATCH"};
  const actualFiles=[];
  for(const line of patch.split("\n")) {
    if(!line.startsWith("diff --git "))continue;
    const match=line.match(/^diff --git a\/(.+) b\/(.+)$/);
    if(!match||match[1]!==match[2])return {success:false,error:"APPROVAL_PATCH_PATH_INVALID"};
    const path=match[2];
    if(path.length>240||path.startsWith("/")||path.includes("\\")||/[\u0000-\u001f]/.test(path)||path.split("/").some(part=>!part||part==="."||part===".."))
      return {success:false,error:"APPROVAL_PATCH_PATH_INVALID"};
    actualFiles.push(path);
  }
  const normalized=[...new Set(actualFiles)].sort();
  const supplied=Array.isArray(files)?[...new Set(files.map(value=>String(value)))].sort():[];
  if(!normalized.length||JSON.stringify(normalized)!==JSON.stringify(supplied))
    return {success:false,error:"APPROVAL_PATCH_FILES_MISMATCH"};
  return {success:true,patchSha256:actualDigest,files:normalized};
}
