import { execFileSync } from "node:child_process";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { errorFingerprint, isQuotaOrRateLimitError, nextErrorAttempt, retryDelayMs } from "./core/retry-policy.mjs";

const repo = process.env.GITHUB_REPOSITORY;
const token = process.env.GITHUB_TOKEN;
const geminiKey = process.env.GEMINI_API_KEY;
const taskInput = (process.env.INPUT_TASK_DESCRIPTION || "").trim();
const baseBranch = process.env.BASE_BRANCH || "main";
const api = "https://api.github.com";
const marker = /<!-- AI_TASK_STATE:([A-Za-z0-9+/=]+) -->/;
if (!repo || !token) throw new Error("Missing GitHub Actions repository context/token.");
if (!geminiKey) throw new Error("GEMINI_API_KEY is not configured.");
const [owner, name] = repo.split("/");
if (!owner || !name) throw new Error("Invalid GITHUB_REPOSITORY.");

async function gh(path, options={}) {
  const response = await fetch(api+path,{...options,headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28",...(options.body?{"Content-Type":"application/json"}:{}),...options.headers}});
  const body=await response.text();
  if(!response.ok) { const e=new Error("GitHub API HTTP "+response.status+": "+body.slice(0,500)); e.status=response.status; throw e; }
  return body?JSON.parse(body):{};
}
function stateBlock(state){return "<!-- AI_TASK_STATE:"+Buffer.from(JSON.stringify(state)).toString("base64")+" -->";}
function readState(body){const m=body.match(marker);if(!m)throw new Error("Task issue has no durable state block.");return JSON.parse(Buffer.from(m[1],"base64").toString("utf8"));}
function issueBody(state,extra=""){return [extra,"",stateBlock(state)].filter(Boolean).join("\n");}
async function updateIssue(issue,state,extra=""){await gh("/repos/"+owner+"/"+name+"/issues/"+issue.number,{method:"PATCH",body:JSON.stringify({body:issueBody(state,extra)})});}
async function comment(issue,text){await gh("/repos/"+owner+"/"+name+"/issues/"+issue.number+"/comments",{method:"POST",body:JSON.stringify({body:"@Lidar4 "+text})});}
async function findTasks(){const items=await gh("/repos/"+owner+"/"+name+"/issues?state=open&per_page=100");return items.filter(x=>!x.pull_request&&x.title?.startsWith("[AI Task]")&&marker.test(x.body||""));}
async function createTask(prompt){
  const now=new Date().toISOString(),state={version:1,prompt,status:"queued",createdAt:now,updatedAt:now,step:0,completedSteps:[],checkpoint:"Start by inspecting the software folder and product brief.",errorHistory:{},lastError:null,retryAt:null,branch:null,prUrl:null};
  const issue=await gh("/repos/"+owner+"/"+name+"/issues",{method:"POST",body:JSON.stringify({title:"[AI Task] "+prompt.slice(0,100),body:issueBody(state,"Owner instruction:\n\n"+prompt)})});
  return issue;
}
async function walk(dir){
  const out=[]; let entries=[]; try{entries=await readdir(dir,{withFileTypes:true});}catch{return out;}
  for(const entry of entries){const p=join(dir,entry.name);if(entry.isDirectory())out.push(...await walk(p));else if(entry.isFile())out.push(p);}
  return out;
}
async function readProjectFiles(){
  const files=[];
  for(const p of ["project/BRIEF.md","developer-ai/agents/PLANNER.md","developer-ai/agents/CODER.md","developer-ai/agents/DEBUGGER.md","developer-ai/agents/TESTER.md","developer-ai/agents/REVIEWER.md"]){
    try{files.push("--- "+p+" ---\n"+(await readFile(p,"utf8")).slice(0,16000));}catch{}
  }
  for(const p of (await walk("software")).slice(0,20)){
    const body=await readFile(p,"utf8");if(Buffer.byteLength(body,"utf8")<=30000)files.push("--- "+p+" ---\n"+body);
  }
  return files;
}
function run(command,args){return execFileSync(command,args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8"}});}
async function prepareBranch(branch){
  try{run("git",["fetch","origin",branch]);run("git",["checkout","-B",branch,"FETCH_HEAD"]);}
  catch{run("git",["fetch","origin",baseBranch]);run("git",["checkout","-B",branch,"origin/"+baseBranch]);}
}
async function askGemini(prompt){
  const model=process.env.GEMINI_MODEL||"gemini-2.5-flash";
  const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent?key="+encodeURIComponent(geminiKey),{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json",temperature:0.2,maxOutputTokens:12000}})
  });
  const raw=await response.text();
  if(!response.ok){const e=new Error("Gemini HTTP "+response.status+": "+raw.slice(0,1200));e.status=response.status;e.retryAfter=response.headers.get("retry-after")||undefined;throw e;}
  const data=JSON.parse(raw),text=data.candidates?.[0]?.content?.parts?.map(x=>x.text||"").join("");
  if(!text)throw new Error("Gemini returned no usable response.");
  return text;
}
function parseProposal(raw){
  const clean=raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,"");
  const value=JSON.parse(clean);
  if(!value||typeof value!=="object"||!Array.isArray(value.changes))throw new Error("AI response must contain a changes array.");
  if(value.changes.length>5)throw new Error("AI proposed more than five files in one step.");
  const changes=value.changes.map(x=>{
    if(!x||typeof x.path!=="string"||typeof x.content!=="string")throw new Error("Malformed file change.");
    const p=x.path;
    if(!p.startsWith("software/")||p.includes("..")||p.startsWith("/")||p.includes("\\"))throw new Error("Blocked write outside software/: "+p);
    if(Buffer.byteLength(x.content,"utf8")>50000)throw new Error("Proposed file exceeds 50KB: "+p);
    if(/(sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|sb_secret_[A-Za-z0-9_-]+)/.test(x.content))throw new Error("Potential secret detected in proposed source.");
    return {path:p,content:x.content};
  });
  return {summary:String(value.summary||"Incremental software step").slice(0,500),done:value.done===true,nextStep:String(value.nextStep||"Continue from the saved checkpoint.").slice(0,2000),changes};
}
function validateChangedFiles(changes){
  run("git",["diff","--check"]);
  for(const f of changes){if(/\.(mjs|cjs|js)$/.test(f.path))run("node",["--check",f.path]);if(f.path.endsWith(".html")){const s=run("node",["-e","const fs=require('fs');process.stdout.write(fs.readFileSync(process.argv[1],'utf8'))",f.path]);if(!/<!doctype html>/i.test(s))throw new Error("HTML file is missing a doctype: "+f.path);}}
}
async function processTask(issue){
  let state=readState(issue.body||"");
  if(["blocked","awaiting_review","completed","cancelled"].includes(state.status))return;
  if(state.retryAt&&Date.parse(state.retryAt)>Date.now()){console.log("Task #"+issue.number+" paused until "+state.retryAt);return;}
  const branch=state.branch||"ai/task-"+issue.number;
  await prepareBranch(branch);
  state={...state,status:"running",branch,retryAt:null,updatedAt:new Date().toISOString()};
  await updateIssue(issue,state,"Owner instruction:\n\n"+state.prompt);
  const context=await readProjectFiles();
  const promptBase=[
    "You are a single-provider AI software development team operating through Planner, Coder, Debugger, Tester and Reviewer role contracts.",
    "Implement exactly one small, useful, independently verifiable step from the owner's instruction. Read the product brief and current files.",
    "Write changes only under software/. Never edit developer-ai/, project/, workflows, secrets or repository settings.",
    "Do not invent missing product requirements. If the instruction is too vague, return done:false with no changes and explain the missing detail.",
    "Never include secrets, credentials, fake API integrations, or unsupported test claims. Keep dependencies minimal.",
    "Return JSON only: {summary:string,done:boolean,nextStep:string,changes:[{path:string,content:string}]}. Complete file contents only. Maximum five files.",
    "Owner task: "+state.prompt,
    "Saved checkpoint: "+JSON.stringify(state.checkpoint||""),
    "Completed steps: "+JSON.stringify(state.completedSteps||[]),
    ...context
  ].join("\n\n");
  let proposal,lastError;
  for(let attempt=1;attempt<=3;attempt++){
    try{
      const raw=await askGemini(promptBase+(lastError?"\n\nPrevious attempt failed. Diagnose and choose a different strategy. Exact error: "+lastError:""));
      proposal=parseProposal(raw);
      if(!proposal.changes.length&&!proposal.done)throw new Error("AI returned no changes and did not mark the task complete: "+proposal.summary);
      break;
    }catch(error){
      if(isQuotaOrRateLimitError(error)){
        const delay=retryDelayMs(error,state.quotaWaits||0,error.retryAfter);
        state={...state,status:"paused_quota",retryAt:new Date(Date.now()+delay).toISOString(),quotaWaits:(state.quotaWaits||0)+1,lastError:String(error.message).slice(0,1500),updatedAt:new Date().toISOString()};
        await updateIssue(issue,state,"Owner instruction:\n\n"+state.prompt);
        await comment(issue,"Task paused because the model provider reported a quota/rate limit. It will be checked again after "+state.retryAt+". No repeated rapid calls were made.");
        console.log("Quota pause recorded for task #"+issue.number);return;
      }
      lastError=error instanceof Error?error.message:String(error);
      const next=nextErrorAttempt(state.errorHistory,error);
      state={...state,errorHistory:next.history,lastError:lastError.slice(0,1500),lastErrorFingerprint:next.fingerprint};
      if(next.exhausted){
        state={...state,status:"blocked",retryAt:null,updatedAt:new Date().toISOString()};
        await updateIssue(issue,state,"Owner instruction:\n\n"+state.prompt);
        await comment(issue,"Task stopped after three attempts of the same error (fingerprint "+next.fingerprint+"). Last error: "+lastError.slice(0,1000)+". Checkpoint is preserved; no infinite retry will occur.");
        console.log("Task #"+issue.number+" blocked after repeated error.");return;
      }
    }
  }
  if(!proposal)throw new Error("No proposal produced after bounded retries.");
  for(const change of proposal.changes){const path=change.path;await mkdir(join(path,".."),{recursive:true});await writeFile(path,change.content,"utf8");}
  if(proposal.changes.length){
    validateChangedFiles(proposal.changes);
    run("git",["add","--",...proposal.changes.map(x=>x.path)]);
    const status=run("git",["status","--porcelain"]).trim();
    if(!status)throw new Error("AI proposal produced no actual repository diff.");
    run("git",["config","user.name","github-actions[bot]"]);run("git",["config","user.email","41898282+github-actions[bot]@users.noreply.github.com"]);
    run("git",["commit","-m","ai: "+proposal.summary.slice(0,65)]);
    run("git",["push","origin",branch]);
  }
  const step=state.step+1,completed=[...(state.completedSteps||[]),{step,summary:proposal.summary,at:new Date().toISOString()}].slice(-50);
  state={...state,status:proposal.done?"awaiting_review":"running",step,completedSteps:completed,checkpoint:proposal.nextStep,lastError:null,lastErrorFingerprint:null,updatedAt:new Date().toISOString()};
  if(step>=25&&!proposal.done){state.status="blocked";state.lastError="Safety stop: maximum 25 development steps reached for one task.";}
  await updateIssue(issue,state,"Owner instruction:\n\n"+state.prompt+"\n\nLatest step: "+proposal.summary);
  if(state.status==="blocked"){await comment(issue,"Task stopped at the 25-step safety limit. Review the saved checkpoint before starting another task.");return;}
  if(proposal.done){
    const pr=await gh("/repos/"+owner+"/"+name+"/pulls",{method:"POST",body:JSON.stringify({title:"AI software task: "+proposal.summary.slice(0,180),head:branch,base:baseBranch,body:"Completed owner task from issue #"+issue.number+".\n\n"+proposal.summary+"\n\nCloses #"+issue.number+"\n\nReview the changed files and validation before merging."})});
    state={...state,prUrl:pr.html_url,updatedAt:new Date().toISOString()};
    await updateIssue(issue,state,"Owner instruction:\n\n"+state.prompt+"\n\nPR: "+pr.html_url);
    await comment(issue,"Development step sequence finished and a Pull Request is ready: "+pr.html_url);
    console.log("Created "+pr.html_url);
  }else{
    await comment(issue,"Step "+step+" saved. Next checkpoint: "+proposal.nextStep+" A later scheduled run will continue this task.");
    console.log("Saved step "+step+" for task #"+issue.number);
  }
}
async function main(){
  let tasks=await findTasks();
  if(taskInput){const created=await createTask(taskInput);tasks=[created,...tasks];}
  const task=tasks.find(x=>{try{const s=readState(x.body||"");return ["queued","running","paused_quota"].includes(s.status)&&(!s.retryAt||Date.parse(s.retryAt)<=Date.now());}catch{return false;}});
  if(!task){console.log("No due AI development tasks.");return;}
  await processTask(task);
}
main().catch(error=>{console.error(error instanceof Error?error.stack:String(error));process.exitCode=1;});
