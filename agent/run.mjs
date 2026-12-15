const apiBase = "https://api.github.com";
const repo = process.env.GITHUB_REPOSITORY;
const token = process.env.GITHUB_TOKEN;
const baseBranch = process.env.BASE_BRANCH || "main";
const geminiKey = process.env.GEMINI_API_KEY;
const openaiKey = process.env.OPENAI_API_KEY;

if (!repo || !token) throw new Error("Missing GitHub Actions repository context.");
if (!geminiKey && !openaiKey) throw new Error("Configure GEMINI_API_KEY or OPENAI_API_KEY in repository Actions secrets.");

const [owner, name] = repo.split("/");
if (!owner || !name) throw new Error("Invalid GITHUB_REPOSITORY value.");

async function github(path, options = {}) {
  const response = await fetch(apiBase + path, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const text = await response.text();
  if (!response.ok) throw new Error("GitHub API request failed (HTTP " + response.status + ")");
  return text ? JSON.parse(text) : {};
}

async function readFile(path, ref) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const data = await github("/repos/" + owner + "/" + name + "/contents/" + encodedPath + "?ref=" + encodeURIComponent(ref));
  if (data.encoding !== "base64" || typeof data.content !== "string") throw new Error("Cannot read text file: " + path);
  return Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
}

async function askGemini(prompt) {
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(geminiKey);
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 12000 },
    }),
  });
  if (!response.ok) throw new Error("Gemini request failed (HTTP " + response.status + ")");
  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("");
  if (!text) throw new Error("Gemini returned no usable response.");
  return text;
}

async function askOpenAI(prompt) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + openaiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You are a cautious senior frontend engineer. Return only valid JSON." },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!response.ok) throw new Error("OpenAI request failed (HTTP " + response.status + ")");
  const data = await response.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("OpenAI returned no usable response.");
  return text;
}

function parseAndValidate(raw) {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const value = JSON.parse(cleaned);
  if (!value || typeof value !== "object" || !Array.isArray(value.changes)) throw new Error("AI response has no changes array.");
  if (value.changes.length > 3) throw new Error("AI proposed too many files in one run.");
  const changes = value.changes.map((item) => {
    if (!item || typeof item.path !== "string" || typeof item.content !== "string") throw new Error("Malformed file change.");
    const path = item.path;
    if (!path.startsWith("app/") || path.includes("..") || path.startsWith("/") || path.includes("\\")) {
      throw new Error("Blocked path outside the app allowlist: " + path);
    }
    if (Buffer.byteLength(item.content, "utf8") > 30000) throw new Error("File too large: " + path);
    if (/(sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|sb_secret_[A-Za-z0-9_-]+)/.test(item.content)) {
      throw new Error("Potential API secret detected in proposed source; change rejected.");
    }
    return { path, content: item.content };
  });
  return { summary: String(value.summary || "Incremental software improvement").slice(0, 500), changes };
}

async function main() {
  const openPulls = await github("/repos/" + owner + "/" + name + "/pulls?state=open&per_page=100");
  const existing = openPulls.find((pr) => pr.head?.ref?.startsWith("ai/dev-"));
  if (existing) {
    console.log("An AI development PR is already awaiting review: #" + existing.number + ". No new run will be created.");
    return;
  }

  const ref = await github("/repos/" + owner + "/" + name + "/git/ref/heads/" + encodeURIComponent(baseBranch));
  const baseSha = ref.object.sha;
  const baseCommit = await github("/repos/" + owner + "/" + name + "/git/commits/" + baseSha);
  const tree = await github("/repos/" + owner + "/" + name + "/git/trees/" + baseCommit.tree.sha + "?recursive=1");
  const paths = (tree.tree || [])
    .filter((entry) => entry.type === "blob" && (entry.path === "project/BRIEF.md" || entry.path === "project/ROADMAP.md" || (entry.path.startsWith("app/") && entry.path.length < 180)))
    .slice(0, 12)
    .map((entry) => entry.path);

  const context = [];
  for (const path of paths) {
    const content = await readFile(path, baseBranch);
    if (Buffer.byteLength(content, "utf8") <= 30000) context.push("--- FILE: " + path + " ---\n" + content);
  }
  const prompt = [
    "You are one member of a cautious AI software development team.",
    "Read the product brief and current app files. Propose at most one small, coherent, user-visible improvement that follows the brief.",
    "The owner has not yet described the product beyond a blank starter screen. If there is not enough product direction for a meaningful feature, return an empty changes array and explain what the owner must specify.",
    "Only create or update files inside app/. Never modify workflows, agent scripts, project instructions, secrets, environment files, or repository settings.",
    "Keep the app responsive, accessible, lightweight, and dependency-free unless the brief explicitly permits otherwise.",
    "Do not add fake backend functionality, pretend API integrations, payment handling, authentication, analytics, or external services.",
    "Return JSON exactly in this shape: { \"summary\": \"short explanation\", \"changes\": [{ \"path\": \"app/relative-file\", \"content\": \"complete UTF-8 file content\" }] }.",
    "Do not use markdown fences. Do not include secrets. An empty changes array is valid.",
    ...context,
  ].join("\n\n");

  const raw = geminiKey ? await askGemini(prompt) : await askOpenAI(prompt);
  const result = parseAndValidate(raw);
  if (result.changes.length === 0) {
    console.log("No safe feature change proposed: " + result.summary);
    return;
  }

  const entries = [];
  for (const change of result.changes) {
    const blob = await github("/repos/" + owner + "/" + name + "/git/blobs", {
      method: "POST",
      body: JSON.stringify({ content: change.content, encoding: "utf-8" }),
    });
    entries.push({ path: change.path, mode: "100644", type: "blob", sha: blob.sha });
  }

  const newTree = await github("/repos/" + owner + "/" + name + "/git/trees", {
    method: "POST",
    body: JSON.stringify({ base_tree: baseCommit.tree.sha, tree: entries }),
  });
  const commit = await github("/repos/" + owner + "/" + name + "/git/commits", {
    method: "POST",
    body: JSON.stringify({ message: "ai: " + result.summary, tree: newTree.sha, parents: [baseSha] }),
  });

  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  const branch = "ai/dev-" + stamp + "-" + (process.env.GITHUB_RUN_ID || "manual");
  await github("/repos/" + owner + "/" + name + "/git/refs", {
    method: "POST",
    body: JSON.stringify({ ref: "refs/heads/" + branch, sha: commit.sha }),
  });
  const pr = await github("/repos/" + owner + "/" + name + "/pulls", {
    method: "POST",
    body: JSON.stringify({
      title: ("AI development: " + result.summary).slice(0, 250),
      head: branch,
      base: baseBranch,
      body: [
        "## AI-proposed incremental change",
        result.summary,
        "",
        "## Review checklist",
        "- [ ] Inspect every changed file.",
        "- [ ] Confirm the change follows project/BRIEF.md.",
        "- [ ] Test the preview and relevant behavior.",
        "- [ ] Merge only if you approve.",
        "",
        "This PR was generated by the scheduled AI developer. It has **not** been merged automatically.",
      ].join("\n"),
    }),
  });
  console.log("Created review PR #" + pr.number + ": " + pr.html_url);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "AI developer run failed.");
  process.exitCode = 1;
});
