// Verify that approval metadata describes a structurally valid unified diff.
function safePatchPath(path) {
  return typeof path==="string"&&path.length>0&&path.length<=240&&
    !path.startsWith("/")&&!path.includes("\\")&&!/[\u0000-\u001f]/.test(path)&&
    !path.split("/").some(part=>!part||part==="."||part==="..");
}

function validateUnifiedDiff(patch) {
  const lines=patch.split("\n");
  const files=[];
  const seenPaths=new Set();
  let current=null;
  let inHunk=false;
  let oldRemaining=0,newRemaining=0;
  let hunkCount=0;
  const finishHunk=()=>{
    if(inHunk&&(oldRemaining!==0||newRemaining!==0))return false;
    inHunk=false;
    return true;
  };
  for(let lineIndex=0;lineIndex<lines.length;lineIndex++) {
    const line=lines[lineIndex].endsWith("\r")?lines[lineIndex].slice(0,-1):lines[lineIndex];
    if(line===""&&lineIndex===lines.length-1)continue;
    if(line.startsWith("diff --git ")) {
      if(!finishHunk())return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      if(current&&!current.hasHunk)return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      const match=line.match(/^diff --git a\/(.+) b\/(.+)$/);
      if(!match||match[1]!==match[2]||!safePatchPath(match[1]))
        return {success:false,error:"APPROVAL_PATCH_PATH_INVALID"};
      if(seenPaths.has(match[1]))return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      seenPaths.add(match[1]);
      current={path:match[1],oldHeader:false,newHeader:false,hasHunk:false};
      files.push(current);
      continue;
    }
    if(!current) {
      if(line.trim())return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      continue;
    }
    if(line==="GIT binary patch"||line.startsWith("Binary files ")||line.startsWith("@@@"))
      return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
    if(line.startsWith("--- ")) {
      if(inHunk||current.oldHeader||line!=="--- a/"+current.path)
        return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      current.oldHeader=true;
      continue;
    }
    if(line.startsWith("+++ ")) {
      if(inHunk||!current.oldHeader||current.newHeader||line!=="+++ b/"+current.path)
        return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      current.newHeader=true;
      continue;
    }
    const hunk=line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: .*)?$/);
    if(hunk) {
      if(!finishHunk()||!current.oldHeader||!current.newHeader)
        return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      oldRemaining=hunk[2]===undefined?1:Number(hunk[2]);
      newRemaining=hunk[4]===undefined?1:Number(hunk[4]);
      if(!Number.isSafeInteger(Number(hunk[1]))||!Number.isSafeInteger(Number(hunk[3]))||
         !Number.isSafeInteger(oldRemaining)||!Number.isSafeInteger(newRemaining))
        return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      inHunk=true;
      current.hasHunk=true;
      hunkCount++;
      continue;
    }
    if(inHunk) {
      if(line==="\\ No newline at end of file")continue;
      if(line.startsWith("\\ No newline at end of file"))return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      if(line.startsWith(" ")) {oldRemaining--;newRemaining--;}
      else if(line.startsWith("-"))oldRemaining--;
      else if(line.startsWith("+"))newRemaining--;
      else return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      if(oldRemaining<0||newRemaining<0)return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
      continue;
    }
    // Reject file-mode, rename, and index metadata: this parser does not model those semantics.
    if(/^(?:index |old mode |new mode |new file mode |deleted file mode |similarity index |dissimilarity index |rename from |rename to )/.test(line))
      return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
    if(line.trim())return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
  }
  if(!finishHunk()||!current||!current.hasHunk||!hunkCount||
     files.some(file=>!file.oldHeader||!file.newHeader||!file.hasHunk))
    return {success:false,error:"APPROVAL_PATCH_FORMAT_INVALID"};
  return {success:true,files:files.map(file=>file.path).sort()};
}

export async function verifyApprovalPatchBinding({patch,patchSha256,files}={}) {
  if(typeof patch!=="string"||!patch.trim()||patch.length>24000)
    return {success:false,error:"APPROVAL_PATCH_REQUIRED"};
  const digestBytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(patch));
  const actualDigest=Array.from(new Uint8Array(digestBytes),byte=>byte.toString(16).padStart(2,"0")).join("");
  if(typeof patchSha256!=="string"||patchSha256.toLowerCase()!==actualDigest)
    return {success:false,error:"APPROVAL_PATCH_DIGEST_MISMATCH"};
  const parsed=validateUnifiedDiff(patch);
  if(!parsed.success)return parsed;
  const supplied=Array.isArray(files)?[...new Set(files.map(value=>String(value)))].sort():[];
  if(!parsed.files.length||JSON.stringify(parsed.files)!==JSON.stringify(supplied))
    return {success:false,error:"APPROVAL_PATCH_FILES_MISMATCH"};
  return {success:true,patchSha256:actualDigest,files:parsed.files};
}
