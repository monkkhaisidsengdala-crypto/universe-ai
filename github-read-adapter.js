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
