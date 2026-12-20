export const GITHUB_READ_ADAPTER_VERSION = "1.0.0";
export const GITHUB_READ_REPOSITORY = "monkkhaisidsengdala-crypto/universe-ai";
const SHA_PATTERN = /^[a-f0-9]{40}$/i;

export async function fetchGitHubReadSnapshot(commitSha, { fetchImpl = fetch, token = "" } = {}) {
  const sha = String(commitSha ?? "").trim().toLowerCase();
  if (!SHA_PATTERN.test(sha)) return { success:false, error:"INVALID_COMMIT_SHA" };
  const headers = {
    Accept:"application/vnd.github+json",
    "X-GitHub-Api-Version":"2022-11-28",
    "User-Agent":"Universe-AI-Read-Adapter"
  };
  if (token) headers.Authorization = "Bearer " + token;
  const base = "https://api.github.com/repos/" + GITHUB_READ_REPOSITORY;
  try {
    const signal = AbortSignal.timeout(8000);
    const [commitResponse, runsResponse] = await Promise.all([
      fetchImpl(base + "/commits/" + sha, {headers,signal}),
      fetchImpl(base + "/actions/runs?head_sha=" + sha + "&per_page=20", {headers,signal})
    ]);
    if (!commitResponse.ok || !runsResponse.ok) {
      const status = !commitResponse.ok ? commitResponse.status : runsResponse.status;
      return {success:false,error:status===404?"GITHUB_RESOURCE_NOT_FOUND":status===403||status===429?"GITHUB_RATE_LIMIT_OR_ACCESS":"GITHUB_API_REJECTED",status};
    }
    const [commit, runsPayload] = await Promise.all([commitResponse.json(),runsResponse.json()]);
    if (commit.sha !== sha) return {success:false,error:"COMMIT_SHA_MISMATCH"};
    const runs = (Array.isArray(runsPayload.workflow_runs)?runsPayload.workflow_runs:[])
      .filter(run=>run && run.head_sha===sha)
      .slice(0,20)
      .map(run=>({id:Number.isSafeInteger(run.id)?run.id:null,name:String(run.name||"").slice(0,160),event:String(run.event||"").slice(0,40),status:String(run.status||"").slice(0,40),conclusion:run.conclusion?String(run.conclusion).slice(0,40):null,url:typeof run.html_url==="string"&&run.html_url.startsWith("https://github.com/")?run.html_url:null}));
    return {success:true,version:GITHUB_READ_ADAPTER_VERSION,repository:GITHUB_READ_REPOSITORY,commit:{sha, message:String(commit.commit?.message||"").slice(0,500),author:commit.author?.login||null,url:typeof commit.html_url==="string"?commit.html_url:null},workflowRuns:runs,readOnly:true,mutationsPerformed:false};
  } catch {
    return {success:false,error:"GITHUB_API_REQUEST_FAILED"};
  }
}


export const GITHUB_COMPARE_MAX_FILES = 100;
export async function compareGitHubCommits(baseSha, headSha, { fetchImpl = fetch, token = "" } = {}) {
  const base = String(baseSha ?? "").trim().toLowerCase();
  const head = String(headSha ?? "").trim().toLowerCase();
  if (!SHA_PATTERN.test(base) || !SHA_PATTERN.test(head)) {
    return { success:false, error:"INVALID_COMMIT_SHA" };
  }
  if (base === head) return { success:true, repository:GITHUB_READ_REPOSITORY, comparison:{
    baseSha:base, headSha:head, status:"identical", aheadBy:0, behindBy:0, totalCommits:0, changedFiles:[], totalChangedFiles:0, filesTruncated:false
  }, readOnly:true, mutationsPerformed:false };
  const headers = {
    Accept:"application/vnd.github+json",
    "X-GitHub-Api-Version":"2022-11-28",
    "User-Agent":"Universe-AI-Read-Adapter"
  };
  if (token) headers.Authorization = "Bearer " + token;
  const url = "https://api.github.com/repos/" + GITHUB_READ_REPOSITORY + "/compare/" + base + "..." + head;
  try {
    const response = await fetchImpl(url,{headers,signal:AbortSignal.timeout(8000)});
    if (!response.ok) return {success:false,error:response.status===404?"GITHUB_RESOURCE_NOT_FOUND":response.status===403||response.status===429?"GITHUB_RATE_LIMIT_OR_ACCESS":"GITHUB_API_REJECTED",status:response.status};
    const payload = await response.json();
    if (String(payload.base_commit?.sha || "").toLowerCase() !== base ||
        String(payload.merge_base_commit?.sha || "").toLowerCase() !== base ||
        String(payload.commits?.at(-1)?.sha || "").toLowerCase() !== head) {
      return {success:false,error:"COMMIT_SHA_MISMATCH"};
    }
    const rawFiles = Array.isArray(payload.files) ? payload.files : [];
    const changedFiles = rawFiles.slice(0,GITHUB_COMPARE_MAX_FILES).map(file=>({
      filename:String(file.filename || "").slice(0,500),
      status:String(file.status || "unknown").slice(0,30),
      additions:Number.isSafeInteger(file.additions)?file.additions:0,
      deletions:Number.isSafeInteger(file.deletions)?file.deletions:0,
      changes:Number.isSafeInteger(file.changes)?file.changes:0,
      patchAvailable:typeof file.patch==="string"
    }));
    return {success:true,version:GITHUB_READ_ADAPTER_VERSION,repository:GITHUB_READ_REPOSITORY,
      comparison:{baseSha:base,headSha:head,status:String(payload.status || "unknown").slice(0,30),
        aheadBy:Number.isSafeInteger(payload.ahead_by)?payload.ahead_by:0,
        behindBy:Number.isSafeInteger(payload.behind_by)?payload.behind_by:0,
        totalCommits:Number.isSafeInteger(payload.total_commits)?payload.total_commits:0,
        totalChangedFiles:rawFiles.length,changedFiles,filesTruncated:rawFiles.length>changedFiles.length},
      readOnly:true,mutationsPerformed:false};
  } catch {
    return {success:false,error:"GITHUB_API_REQUEST_FAILED"};
  }
}


export async function verifyGitHubBranchBase(branch, baseCommitSha, { fetchImpl = fetch, token = "" } = {}) {
  const name = String(branch ?? "").trim();
  const sha = String(baseCommitSha ?? "").trim().toLowerCase();
  if (!name || name.length > 200 || !SHA_PATTERN.test(sha)) return { success:false, error:"INVALID_BRANCH_BASE" };
  const headers = {Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"Universe-AI-Approval-Gateway"};
  if (token) headers.Authorization = "Bearer " + token;
  const url = "https://api.github.com/repos/" + GITHUB_READ_REPOSITORY + "/branches/" + encodeURIComponent(name);
  try {
    const response = await fetchImpl(url,{headers,signal:AbortSignal.timeout(8000)});
    if (!response.ok) return {success:false,error:response.status===404?"GITHUB_BRANCH_NOT_FOUND":response.status===403||response.status===429?"GITHUB_RATE_LIMIT_OR_ACCESS":"GITHUB_API_REJECTED",status:response.status};
    const payload = await response.json();
    const actualBranch = String(payload.name || ""), actualSha = String(payload.commit?.sha || "").toLowerCase();
    if (actualBranch !== name || actualSha !== sha) return {success:false,error:"GITHUB_BRANCH_BASE_MISMATCH"};
    return {success:true,repository:GITHUB_READ_REPOSITORY,branch:actualBranch,baseCommitSha:actualSha,readOnly:true,mutationsPerformed:false};
  } catch { return {success:false,error:"GITHUB_API_REQUEST_FAILED"}; }
}
