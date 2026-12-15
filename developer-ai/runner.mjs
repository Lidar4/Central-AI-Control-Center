import { execFileSync } from "node:child_process";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { nextErrorAttempt, isQuotaOrRateLimitError, retryDelayMs } from "./core/retry-policy.mjs";

const repo=process.env.GITHUB_REPOSITORY, token=process.env.GITHUB_TOKEN, geminiKey=process.env.GEMINI_API_KEY;
const supabaseUrl=(process.env.SUPABASE_URL||"").replace(/\/$/,""), supabaseKey=process.env.SUPABASE_SECRET_KEY||"";
const taskInput=(process.env.INPUT_TASK_DESCRIPTION||"").trim(), baseBranch=process.env.BASE_BRANCH||"main";
const api="https://api.github.com", table="ai_development_tasks";
if(!repo||!token)throw new Error("Missing GitHub Actions repository context/token.");
if(!geminiKey)throw new Error("GEMINI_API_KEY is not configured.");
if(taskInput.length>20000)throw new Error("Task description exceeds 20,000 characters.");
if(!supabaseUrl||!supabaseKey)throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are required for private durable task storage.");
const [owner,name]=repo.split("/");
if(!owner||!name)throw new Error("Invalid GITHUB_REPOSITORY.");

async function request(url,options={},headers={}){
 const r=await fetch(url,{...options,headers:{...headers,...(options.body?{"Content-Type":"application/json"}:{})}});
 const body=await r.text();if(!r.ok){const e=new Error("HTTP "+r.status+": "+body.slice(0,1200));e.status=r.status;e.retryAfter=r.headers.get("retry-after")||undefined;throw e;}return body?JSON.parse(body):{};
}
const gh=(path,options={})=>request(api+path,options,{Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"});
const db=(path,options={})=>request(supabaseUrl+"/rest/v1/"+path,options,{apikey:supabaseKey,Authorization:"Bearer "+supabaseKey,Prefer:"return=representation"});
async function createTask(prompt){
 const now=new Date().toISOString(),id=randomUUID();
 try{
  const rows=await db(table,{method:"POST",body:JSON.stringify({id,prompt,status:"queued",created_at:now,updated_at:now,step:0,completed_steps:[],checkpoint:"Inspect the software folder and product brief before planning.",error_history:{},quota_waits:0})});
  return rows[0];
 }catch(error){if(error.status===404)throw new Error("Supabase task table is missing. Apply developer-ai/migrations/202612160001_create_ai_development_tasks.sql in Supabase SQL Editor, then retry.");throw error;}
}
async function updateTask(task,patch){
 const rows=await db(table+"?id=eq."+encodeURIComponent(task.id),{method:"PATCH",body:JSON.stringify({...patch,updated_at:new Date().toISOString()})});
 return rows[0]||{...task,...patch};
}
async function findDueTask(){
 try{
  const rows=await db(table+"?status=in.(queued,running,paused_quota)&order=updated_at.asc&limit=20");
  return rows.find(t=>!t.retry_at||Date.parse(t.retry_at)<=Date.now());
 }catch(error){
  if(error.status===404&&/ai_development_tasks|schema cache|relation/i.test(error.message)){
   console.log("Supabase task table is not ready. Apply developer-ai/migrations/202612160001_create_ai_development_tasks.sql; scheduled worker will check again later.");
   return undefined;
  }
  throw error;
 }
}
async function notifyBlocked(task){
 if(task.notification_issue)return;
 const attempts=task.last_error_fingerprint?(task.error_history?.[task.last_error_fingerprint]||0):0;
 const safeError=String(task.last_error||"Owner input or a safety condition is required.").replace(/(sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|sb_secret_[A-Za-z0-9_-]+)/g,"[REDACTED]");
 const body="@Lidar4\n\nAn AI development task has stopped and needs owner attention.\n\n- Task ID: "+task.id+"\n- Error fingerprint: "+(task.last_error_fingerprint||"not applicable")+"\n- Attempts for this identical error: "+attempts+"\n- Reason: "+safeError.slice(0,700)+"\n\nThe task checkpoint remains stored privately in Supabase. No automatic retry will occur until the owner reviews the reason.";
 const issue=await gh("/repos/"+owner+"/"+name+"/issues",{method:"POST",body:JSON.stringify({title:"[AI Team Alert] Development task stopped",body})});
 await updateTask(task,{notification_issue:issue.number});
}
async function walk(dir){let out=[],entries=[];try{entries=await readdir(dir,{withFileTypes:true});}catch{return out;}for(const e of entries){const p=join(dir,e.name);if(e.isDirectory())out.push(...await walk(p));else if(e.isFile())out.push(p);}return out;}
async function readContext(){
 const out=[];for(const p of ["project/BRIEF.md","developer-ai/agents/PLANNER.md","developer-ai/agents/CODER.md","developer-ai/agents/DEBUGGER.md","developer-ai/agents/TESTER.md","developer-ai/agents/REVIEWER.md"]){try{out.push("--- "+p+" ---\n"+(await readFile(p,"utf8")).slice(0,16000));}catch{}}
 for(const p of (await walk("software")).slice(0,20)){const s=await readFile(p,"utf8");if(Buffer.byteLength(s,"utf8")<=30000)out.push("--- "+p+" ---\n"+s);}
 return out;
}
function run(command,args){return execFileSync(command,args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8"}});}
async function prepareBranch(branch){try{run("git",["fetch","origin",branch]);run("git",["checkout","-B",branch,"FETCH_HEAD"]);}catch{run("git",["fetch","origin",baseBranch]);run("git",["checkout","-B",branch,"origin/"+baseBranch]);}}
async function askGemini(prompt){
 const model=process.env.GEMINI_MODEL||"gemini-2.5-flash";
 const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent?key="+encodeURIComponent(geminiKey),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json",temperature:0.2,maxOutputTokens:12000}})});
 const raw=await response.text();if(!response.ok){const e=new Error("Gemini HTTP "+response.status+": "+raw.slice(0,1200));e.status=response.status;e.retryAfter=response.headers.get("retry-after")||undefined;throw e;}
 const data=JSON.parse(raw),text=data.candidates?.[0]?.content?.parts?.map(x=>x.text||"").join("");if(!text)throw new Error("Gemini returned no usable response.");return text;
}
function parseProposal(raw){
 const clean=raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""),v=JSON.parse(clean);
 if(!v||typeof v!=="object"||!Array.isArray(v.changes))throw new Error("AI response must contain a changes array.");
 if(v.changes.length>5)throw new Error("AI proposed more than five files in one step.");
 const changes=v.changes.map(x=>{if(!x||typeof x.path!=="string"||typeof x.content!=="string")throw new Error("Malformed file change.");const p=x.path;if(!p.startsWith("software/")||p.includes("..")||p.startsWith("/")||p.includes("\\"))throw new Error("Blocked write outside software/: "+p);if(Buffer.byteLength(x.content,"utf8")>50000)throw new Error("Proposed file exceeds 50KB: "+p);if(/(sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|sb_secret_[A-Za-z0-9_-]+)/.test(x.content))throw new Error("Potential secret detected in proposed source.");return{path:p,content:x.content};});
 return{summary:String(v.summary||"Incremental software step").slice(0,500),done:v.done===true,nextStep:String(v.nextStep||"Continue from the saved checkpoint.").slice(0,2000),changes};
}
function parsePlan(raw){
 const clean=raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""),v=JSON.parse(clean);
 if(!v||typeof v!=="object"||!Array.isArray(v.steps))throw new Error("Planner response must contain a steps array.");
 if(v.steps.length>15)throw new Error("Planner proposed more than 15 steps.");
 const steps=v.steps.map(x=>{if(!x||typeof x.title!=="string"||typeof x.description!=="string"||!Array.isArray(x.validation))throw new Error("Planner returned a malformed step.");return{title:x.title.slice(0,180),description:x.description.slice(0,1500),validation:x.validation.filter(y=>typeof y==="string").slice(0,8).map(y=>y.slice(0,300))};});
 return{summary:String(v.summary||"Incremental development plan").slice(0,1000),needsOwnerInput:v.needsOwnerInput===true,question:String(v.question||"").slice(0,1000),steps};
}
function validate(changes){run("git",["diff","--check"]);for(const f of changes){if(/\.(mjs|cjs|js)$/.test(f.path))run("node",["--check",f.path]);if(f.path.endsWith(".html")){const s=run("node",["-e","const fs=require('fs');process.stdout.write(fs.readFileSync(process.argv[1],'utf8'))",f.path]);if(!/<!doctype html>/i.test(s))throw new Error("HTML file is missing doctype: "+f.path);}}}
async function processTask(task){
 const branch=task.branch||"ai/task-"+task.id.slice(0,12);
 await prepareBranch(branch);
 await updateTask(task,{status:"running",branch,retry_at:null});
 const context=await readContext();
 if(!task.plan){
  const planningPrompt=[
   "Act as the Planner Agent. Turn the owner's instruction into a clear incremental plan for the separate software product.",
   "Return JSON only: {summary:string,needsOwnerInput:boolean,question:string,steps:[{title:string,description:string,validation:string[]}]}. Use 1-15 small steps.",
   "Do not invent a product domain. If the instruction and brief do not specify enough to proceed safely, set needsOwnerInput true and ask one concise question.",
   "Never propose writes outside software/, secret exposure, destructive actions or public deployment.",
   "Owner task: "+task.prompt,
   ...context
  ].join("\n\n");
  const plan=parsePlan(await askGemini(planningPrompt));
  if(plan.needsOwnerInput||!plan.steps.length){
   const blocked=await updateTask(task,{status:"blocked",last_error:"Planner needs owner input: "+(plan.question||"The task has no actionable steps."),checkpoint:"Planning stopped before any product files were changed."});
   await notifyBlocked(blocked);console.log("Planner paused task for missing owner requirements.");return;
  }
  task=await updateTask(task,{plan,checkpoint:"Plan: "+plan.summary+"\nNext: "+plan.steps[0].title+" — "+plan.steps[0].description,status:"running"});
 }
 const basePrompt=[
 "You are a cautious AI software development team with Planner, Coder, Debugger, Tester and Reviewer roles.",
 "Implement exactly one small, independently verifiable step from the owner's instruction. Read the product brief and current files.",
 "Write only under software/. Never edit developer-ai/, project/, workflows, secrets or repository settings.",
 "Do not invent requirements. If the owner's instruction is too vague, return done:false with no changes and explain what detail is missing.",
 "Never include secrets, credentials, fake integrations or unsupported test claims. Keep dependencies minimal.",
 "Return JSON only: {summary:string,done:boolean,nextStep:string,changes:[{path:string,content:string}]}. Complete file contents, maximum five files.",
 "Owner task: "+task.prompt,"Saved plan: "+JSON.stringify(task.plan||{}),"Current plan step: "+JSON.stringify(task.plan?.steps?.[task.step||0]||{}),"Saved checkpoint: "+JSON.stringify(task.checkpoint||""),"Previous validation/execution error: "+String(task.last_error||"none"),"Completed steps: "+JSON.stringify(task.completed_steps||[]),...context
 ].join("\n\n");
 let proposal,lastError;
 for(let attempt=1;attempt<=3;attempt++){
  try{proposal=parseProposal(await askGemini(basePrompt+(lastError?"\n\nPrevious attempt failed. Diagnose it and choose a materially different fix. Exact error: "+lastError:"")));if(!proposal.changes.length&&!proposal.done)throw new Error("AI returned no changes and did not finish: "+proposal.summary);break;}
  catch(error){
   if(isQuotaOrRateLimitError(error)){
    const delay=retryDelayMs(error,task.quota_waits||0,error.retryAfter),retryAt=new Date(Date.now()+delay).toISOString();
    await updateTask(task,{status:"paused_quota",retry_at:retryAt,quota_waits:(task.quota_waits||0)+1,last_error:String(error.message).slice(0,1500)});
    console.log("Task "+task.id+" paused for provider quota until "+retryAt);return;
   }
   lastError=error instanceof Error?error.message:String(error);
   const next=nextErrorAttempt(task.error_history,error);
   task={...task,error_history:next.history,last_error:lastError.slice(0,1500),last_error_fingerprint:next.fingerprint};
   await updateTask(task,{error_history:task.error_history,last_error:task.last_error,last_error_fingerprint:task.last_error_fingerprint});
   if(next.exhausted){
    const blocked=await updateTask(task,{status:"blocked",retry_at:null});
    await notifyBlocked(blocked);
    console.log("Task "+task.id+" blocked after three identical errors.");return;
   }
  }
 }
 if(!proposal)throw new Error("No proposal after bounded retries.");
 for(const c of proposal.changes){await mkdir(join(c.path,".."),{recursive:true});await writeFile(c.path,c.content,"utf8");}
 if(proposal.changes.length){
  validate(proposal.changes);run("git",["add","--",...proposal.changes.map(x=>x.path)]);
  if(!run("git",["status","--porcelain"]).trim())throw new Error("AI proposal produced no repository diff.");
  run("git",["config","user.name","github-actions[bot]"]);run("git",["config","user.email","41898282+github-actions[bot]@users.noreply.github.com"]);
  run("git",["commit","-m","ai: "+proposal.summary.slice(0,65)]);run("git",["push","origin",branch]);
 }
 const step=(task.step||0)+1,completed=[...(task.completed_steps||[]),{step,summary:proposal.summary,at:new Date().toISOString()}].slice(-50);
 const nextState=await updateTask(task,{status:proposal.done?"awaiting_review":"running",step,completed_steps:completed,checkpoint:proposal.nextStep,last_error:null,last_error_fingerprint:null});
 if(step>=25&&!proposal.done){const blocked=await updateTask(nextState,{status:"blocked",last_error:"Safety stop: 25 development steps reached.",retry_at:null});await notifyBlocked(blocked);return;}
 if(proposal.done){
  run("git",["fetch","origin",baseBranch]);
  const changed=run("git",["diff","--name-only","origin/"+baseBranch+"...HEAD"]).trim();
  if(!changed){await updateTask(nextState,{status:"completed"});console.log("Task completed without a source diff; no empty PR created.");return;}
  const paths=changed.split("\n").filter(Boolean);
  if(paths.some(p=>!p.startsWith("software/")))throw new Error("Final review blocked: task branch contains a path outside software/.");
  const diff=run("git",["diff","--no-ext-diff","origin/"+baseBranch+"...HEAD"]).slice(0,30000);
  const reviewRaw=await askGemini([
   "Act as the final skeptical Reviewer Agent. Review the actual proposed diff against the owner's task.",
   "Return JSON only: {approved:boolean,findings:string[]}. Reject secret exposure, unsafe behavior, broken paths, unrelated changes, fake integrations, missing requirements, or unsupported claims.",
   "Approve only if the change is safe, coherent and matches the task. Do not approve just because another AI wrote it.",
   "Owner task: "+task.prompt,
   "Diff:\n"+diff
  ].join("\n\n"));
  const review=JSON.parse(reviewRaw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""));
  if(review.approved!==true){
   const findings=(Array.isArray(review.findings)?review.findings:[]).map(String).slice(0,8);
   const rejected=nextErrorAttempt(task.error_history,new Error("AI reviewer rejected final diff"));
   if(rejected.exhausted){
    const blocked=await updateTask(nextState,{status:"blocked",error_history:rejected.history,last_error:"Reviewer rejected the final diff three times: "+findings.join("; "),last_error_fingerprint:rejected.fingerprint,retry_at:null});
    await notifyBlocked(blocked);console.log("Task blocked after three reviewer rejections.");return;
   }
   await updateTask(nextState,{status:"running",error_history:rejected.history,last_error:"Reviewer findings: "+findings.join("; "),last_error_fingerprint:rejected.fingerprint,checkpoint:"Revise the current implementation to address these reviewer findings: "+findings.join("; ")});
   console.log("Reviewer requested a correction; task checkpoint saved.");return;
  }
  const pr=await gh("/repos/"+owner+"/"+name+"/pulls",{method:"POST",body:JSON.stringify({title:"AI software task: "+proposal.summary.slice(0,180),head:branch,base:baseBranch,body:"Completed owner-requested development task.\n\n"+proposal.summary+"\n\nTask ID: "+task.id+"\n\nThe worker ran its bounded local checks and final AI review before attempting automatic merge. No public deployment is performed."})});
  try{
   const merged=await gh("/repos/"+owner+"/"+name+"/pulls/"+pr.number+"/merge",{method:"PUT",body:JSON.stringify({merge_method:"squash"})});
   if(merged.merged!==true)throw new Error(merged.message||"GitHub did not confirm the merge.");
   await updateTask(nextState,{status:"completed",pr_url:pr.html_url,last_error:null,last_error_fingerprint:null});
   console.log("AI task completed and merged: "+pr.html_url);
  }catch(error){
   await updateTask(nextState,{status:"awaiting_review",pr_url:pr.html_url,last_error:"Automatic merge was blocked: "+String(error.message).slice(0,500)});
   await gh("/repos/"+owner+"/"+name+"/issues",{method:"POST",body:JSON.stringify({title:"[AI Team Alert] Manual merge needed",body:"@Lidar4\n\nThe AI team completed task "+task.id+" and passed its local checks/reviewer, but GitHub did not allow automatic merge. Please inspect: "+pr.html_url+"\n\nNo deployment was performed."})});
   console.log("PR ready; GitHub blocked automatic merge: "+pr.html_url);
  }
 }else{console.log("Saved step "+step+"; next checkpoint: "+proposal.nextStep);}
}
async function main(){
 let task=taskInput?await createTask(taskInput):await findDueTask();
 if(!task){console.log("No due development tasks.");return;}
 if(task.status==="blocked"||task.status==="awaiting_review"||task.status==="completed")return;
 if(task.retry_at&&Date.parse(task.retry_at)>Date.now()){console.log("Task is not due for retry.");return;}
 try{await processTask(task);}catch(error){
  const message=error instanceof Error?error.message:String(error);
  if(isQuotaOrRateLimitError(error)){
   const delay=retryDelayMs(error,task.quota_waits||0,error.retryAfter),retryAt=new Date(Date.now()+delay).toISOString();
   await updateTask(task,{status:"paused_quota",retry_at:retryAt,quota_waits:(task.quota_waits||0)+1,last_error:message.slice(0,1500)});
   console.log("Provider quota pause saved until "+retryAt);return;
  }
  const next=nextErrorAttempt(task.error_history,error);
  const updated=await updateTask(task,{error_history:next.history,last_error:message.slice(0,1500),last_error_fingerprint:next.fingerprint,status:next.exhausted?"blocked":"running"});
  if(next.exhausted){await notifyBlocked(updated);console.error("Task stopped after repeated execution error.");return;}
  console.error("Task execution failed; bounded retry history saved: "+message);
  process.exitCode=1;
 }
}
main().catch(error=>{console.error(error instanceof Error?error.stack:String(error));process.exitCode=1;});
