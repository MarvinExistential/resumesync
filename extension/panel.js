const SERVER = "http://127.0.0.1:5000";
const main = document.querySelector("main");
let apps = [], resumes = [], extra = "", tailored = null, mode = "best", job = null, screen = "summary", selected = null;
// seen = what the last check read, shown = the posting on screen, summaries = AI results by posting
let seen = "", shown = "", reading = false;
const summaries = new Map();

const say = (text = "") => (document.getElementById("status").textContent = text);
const persist = () => chrome.storage.local.set({ apps, resumes, extra, tailored, mode }).catch(() => say("Couldn't save your changes."));

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const card = (title, ...body) => el("div", { className: "card" }, el("strong", { textContent: title }), ...body.map((b) => (typeof b === "string" ? el("div", { textContent: b }) : b)));
const stretch = (title, ...body) => { const c = card(title, ...body); c.classList.add("stretch"); return c; };
const list = (items, empty) => (items.length ? el("ul", {}, ...items.map((t) => el("li", { textContent: t }))) : empty);
const action = (text, onclick, primary) => el("button", { className: "action" + (primary ? " primary" : ""), textContent: text, onclick });

// Runs inside the web page
function readPage(withHtml) {
  const first = (...selectors) => selectors.map((s) => document.querySelector(s)).find((n) => n?.textContent.trim());
  // Indeed's search page shows one job in a side pane, and its h1 is the search heading, not the job title
  const description = first('[data-testid="viewjob-job-content"] .react-native-html-content', "#jobDescriptionText");
  let title = document.querySelector("h1")?.innerText.trim() || document.title;
  let company = document.querySelector('meta[property="og:site_name"]')?.content || location.hostname;
  let structured = "";
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const found = [JSON.parse(s.textContent)].flat().find((d) => d["@type"] === "JobPosting");
      if (!found) continue;
      title = found.title || title;
      company = found.hiringOrganization?.name || company;
      const spaced = String(found.description || "").replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/gi, "$&\n");
      structured = new DOMParser().parseFromString(spaced, "text/html").body.textContent.trim();
    } catch {}
  }
  // textContent, not innerText: Indeed hides this header once you scroll down, and innerText is then empty
  title = first('[data-testid="vj-job-title"]', '[data-testid="jobsearch-JobInfoHeader-title"]')?.textContent.replace(/\s*- job post\s*$/, "").trim() || title;
  company = first('[data-testid="company-info-metadata"] a', '[data-testid="inlineHeader-companyName"]', '[data-testid="company-info-metadata"]')?.textContent.split(/[·•]/)[0].trim() || company;
  const indeed = /(^|\.)indeed\./.test(location.hostname);
  const page = {
    title, company, url: location.href,
    // True when we know this is a job description, so it is safe to summarize automatically
    posting: Boolean(description || structured),
    // On Indeed, never fall back to the whole page: it is mostly other jobs
    text: (description?.innerText.trim() || structured || (indeed ? "" : document.body.innerText)).slice(0, 30000),
  };
  if (withHtml) {
    const copy = document.documentElement.cloneNode(true);
    copy.querySelectorAll("script,noscript,iframe,object,embed,base,meta[http-equiv],meta[charset]").forEach((n) => n.remove());
    const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'"><base href="${document.baseURI.replace(/"/g, "%22")}">`;
    page.html = "<!DOCTYPE html>\n" + copy.outerHTML.replace(/<head[^>]*>/i, (m) => m + head);
  }
  return page;
}

async function readTab(withHtml = false) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage, args: [withHtml] });
    return { ...result, windowId: tab.windowId };
  } catch { return null; }
}

const renderSummary = () => { if (screen === "summary") main.replaceChildren(...views.summary()); };

async function summarize(key, posting) {
  summaries.set(key, { loading: true });
  renderSummary();
  try {
    const res = await fetch(SERVER + "/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: posting.title, company: posting.company, text: posting.text }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    summaries.set(key, { tasks: data.tasks, reqs: data.requirements });
  } catch (error) {
    const offline = error instanceof TypeError || error instanceof SyntaxError;
    summaries.set(key, { error: offline ? "Couldn't summarize. Check that server.py is running." : error.message });
  }
  // You may have clicked another job while Gemini was working
  if (key !== shown) return;
  const { tasks, reqs } = summaries.get(key);
  job = { ...job, tasks, reqs };
  renderSummary();
}

async function send(path, options) {
  const res = await fetch(SERVER + path, { method: "POST", ...options });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data.saved_as;
}

async function tailor() {
  if (!resumes.length || !job) return say("Choose a resume and open a job posting.");
  const posting = job; // stays the same even if you click another job while this runs
  say("Tailoring your resume with Gemini…");
  const generate = document.querySelector(".primary");
  if (generate) generate.disabled = true;
  try {
    const res = await fetch(SERVER + "/tailor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resumes: (mode === "base" ? resumes.slice(0, 1) : resumes).map((r) => r.file), job: posting, extra }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Tailoring failed.");
    tailored = { resume: data.tailored_resume, changes: data.key_changes, source: resumes.find((r) => r.file === data.chosen)?.name || data.chosen, reason: data.reason, job: `${posting.title} · ${posting.company}` };
    await persist();
    show("result");
    say("Resume tailored.");
  } catch (error) {
    say(error.message || "Tailoring failed. Check that server.py is running.");
  } finally {
    if (screen === "resume" && generate) generate.disabled = false;
  }
}

async function track(resume) {
  say("Saving…");
  const page = await readTab(true);
  if (!page) return say("This page can't be saved. Open a job posting first.");
  let entry = apps.find((a) => a.url === page.url);
  if (!entry) {
    entry = { id: Date.now(), title: page.title, company: page.company, url: page.url, date: "", status: "Saved", contact: "", extras: [], resume: "", file: "", shot: "" };
    apps.unshift(entry);
  }
  if (resume) entry.resume = resume;
  try { entry.shot = await chrome.tabs.captureVisibleTab(page.windowId, { format: "jpeg", quality: 50 }); } catch {}
  let note = "Saved to tracker.";
  try {
    entry.file = await send("/posting", { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: page.title, html: page.html }) });
  } catch { note = "Added to tracker, but the HTML copy wasn't saved. Check that server.py is running."; }
  await persist();
  selected = entry.id;
  show("tracker");
  say(note);
}

// Adds resumes already in the server's uploads folder to the vault. The first one is the base.
let loaded = false, synced = false, syncing = false;
async function syncVault() {
  if (!loaded || synced || syncing) return;
  syncing = true;
  try {
    const res = await fetch(SERVER + "/resumes", { method: "POST" });
    if (!res.ok) return;
    const { resumes: files } = await res.json();
    synced = true;
    const missing = files.filter((file) => !resumes.some((r) => r.file === file));
    if (!missing.length) return;
    // Appended, so a base you already chose stays the base
    resumes.push(...missing.map((file) => ({ file, name: file.replace(/\.[^.]+$/, "") })));
    await persist();
    // Don't redraw the page while you're typing in it
    if (screen === "resume" && !document.activeElement?.matches("input, textarea")) main.replaceChildren(...views.resume());
    say(`Loaded ${missing.length} saved resume${missing.length === 1 ? "" : "s"} into your vault.`);
  } catch {
    // server.py isn't running yet; the next check tries again
  } finally {
    syncing = false;
  }
}

async function upload(files) {
  let added = 0;
  for (const file of files) {
    if (!/\.(pdf|docx)$/i.test(file.name) || file.size > 5 * 1024 * 1024) { say(`Skipped ${file.name}: use a PDF or DOCX up to 5 MB.`); continue; }
    say(`Uploading ${file.name}…`);
    const body = new FormData();
    body.append("resume", file);
    try {
      const saved = await send("/upload", { body });
      const name = file.name.replace(/\.[^.]+$/, "");
      const existing = resumes.find((r) => r.file === saved); // the folder sync may have added it already
      if (existing) existing.name = name;
      else resumes.push({ file: saved, name });
      added++;
    } catch { say("Upload failed. Check that server.py is running."); }
  }
  if (!added) return;
  await persist();
  show("resume");
  say(added === 1 ? "Resume added to your vault." : `${added} resumes added to your vault.`);
}

async function remove(resume) {
  try {
    await send("/delete", { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resume: resume.file }) });
  } catch { return say("Couldn't delete. Check that server.py is running."); }
  resumes = resumes.filter((r) => r !== resume);
  await persist();
  show("resume");
  say(`Deleted ${resume.name}.`);
}

function vaultItem(resume, i) {
  const name = el("input", { value: resume.name, ariaLabel: "Resume name", maxLength: 60,
    onchange: (e) => { resume.name = e.target.value.trim() || resume.file; e.target.value = resume.name; persist(); } });
  const base = el("button", { className: "action small", textContent: i ? "Set as base" : "Current base", disabled: !i,
    onclick: () => { [resumes[0], resumes[i]] = [resumes[i], resumes[0]]; persist(); show("resume"); } });
  const trash = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5"/></svg>';
  const del = el("button", { className: "action small", innerHTML: trash, title: "Delete resume", ariaLabel: `Delete ${resume.name}`,
    onclick: () => {
      if (!del.dataset.confirm) { del.dataset.confirm = "yes"; del.textContent = "Delete?"; return; }
      del.disabled = true;
      remove(resume);
    },
    onblur: () => { delete del.dataset.confirm; del.innerHTML = trash; } });
  return card(i ? `Resume ${i + 1}` : "Base resume", name, el("div", { textContent: `File: ${resume.file}` }), el("div", { className: "row" }, base, del));
}

function field(label, value, onchange, type = "text") {
  return card(label, el("input", { type, value, ariaLabel: label, onchange: (e) => { onchange(e.target.value); persist(); } }));
}

async function saveAs(format) {
  say("Preparing download…");
  try {
    const res = await fetch(SERVER + "/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: tailored.resume, format }),
    });
    if (!res.ok) throw new Error();
    const url = URL.createObjectURL(await res.blob());
    // Keep the file available while the Save As window is open
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    await chrome.downloads.download({ url, filename: `tailored-resume.${format}`, saveAs: true });
    say();
  } catch (error) {
    say(/cancell?ed/i.test(error.message) ? "Download cancelled." : "Download failed. Check that server.py is running.");
  }
}

const views = {
  summary: () => {
    const summary = summaries.get(shown);
    const waiting = !job ? "Click a job posting to summarize it." : summary?.loading ? "Reading the whole posting…" : summary?.error || "Not summarized yet.";
    const section = (title, items) => card(title, items ? list(items, "None listed in this posting.") : waiting);
    return [
      el("h1", { textContent: job ? `${job.title} · ${job.company}` : "Open a job posting" }),
      section("On-duty tasks", summary?.tasks),
      section("Requirements / qualifications", summary?.reqs),
      ...(job && (!summary || summary.error) ? [action(summary ? "Try again" : "Summarize this page", () => summarize(shown, job))] : []),
      stretch("Stretch: gap check", "Not connected yet."),
      action("Tailor my resume", () => show("resume"), true),
      action("Save to tracker", () => track()),
    ];
  },
  resume: () => {
    const drop = card("Add resumes to your vault", "Drop PDF or DOCX files here",
      el("input", { type: "file", accept: ".pdf,.docx", multiple: true, ariaLabel: "Add resumes", onchange: (e) => upload([...e.target.files]) }));
    drop.ondrop = (e) => upload([...e.dataTransfer.files]);
    const choice = el("select", { ariaLabel: "Resume to tailor", onchange: (e) => { mode = e.target.value; persist(); } },
      new Option("Best fit for this posting (automatic)", "best", false, mode === "best"),
      new Option("Always use my base resume", "base", false, mode === "base"));
    const generate = action("Generate tailored resume", tailor, true);
    generate.disabled = !resumes.length;
    return [
      el("h1", { textContent: "Tailor for this posting" }), drop,
      card("Extra experiences, skills, projects (optional)", el("textarea", { rows: 4, value: extra, placeholder: "Paste any text, formatted or not", onchange: (e) => { extra = e.target.value; persist(); } })),
      el("h1", { textContent: `Resume vault (${resumes.length})` }),
      ...resumes.map(vaultItem),
      card("Resume to tailor", choice),
      generate,
    ];
  },
  result: () => {
    const format = el("select", { ariaLabel: "Download format" },
      new Option("Word (.docx)", "docx"), new Option("PDF (.pdf)", "pdf"), new Option("Markdown (.md)", "md"));
    const download = action("Download tailored resume", () => saveAs(format.value), true);
    download.disabled = format.disabled = !tailored;
    return [
      el("h1", { textContent: "Your tailored resume" }),
      card("For", tailored?.job || "No tailored resume yet"),
      card("Based on", tailored?.source || "Not available", tailored?.reason || ""),
      card("Preview", el("pre", { className: "resume-preview", textContent: tailored?.resume || "Generate a resume to preview it here." })),
      card("Key changes", list(tailored?.changes || [], "No change summary available.")),
      card("Download format", format),
      download,
      action("Use and track application", () => track(tailored?.source), true),
      action("Back to edit inputs", () => show("resume")),
    ];
  },
  tracker: () => {
    const open = action("Open application", () => show("detail"), true);
    open.disabled = !apps.some((a) => a.id === selected);
    return [
      el("h1", { textContent: "My applications" }),
      ...(apps.length ? apps.map((a) => el("button", { className: "card" + (a.id === selected ? " selected" : ""), onclick: () => { selected = a.id; show("tracker"); } },
        el("strong", { textContent: `${a.title} · ${a.company}` }),
        el("div", { textContent: `${a.date ? "Applied " + a.date : "Not applied yet"} · Status: ${a.status}` }))) : [card("No applications yet", "Add the posting you're viewing.")]),
      open,
      action("+ Add current posting", () => track()),
    ];
  },
  detail: () => {
    const a = apps.find((x) => x.id === selected);
    const status = el("select", { ariaLabel: "Status", onchange: (e) => { a.status = e.target.value; persist(); } },
      ...["Saved", "Applied", "Interview", "Offer", "Rejected"].map((s) => new Option(s, s, false, s === a.status)));
    const date = el("input", { type: "date", ariaLabel: "Date applied", value: a.date, onchange: (e) => { a.date = e.target.value; persist(); } });
    const shot = a.shot
      ? el("div", {}, el("img", { src: a.shot, alt: "Posting screenshot" }),
          el("button", { className: "action", textContent: "Delete screenshot", onclick: () => { a.shot = ""; persist(); show("detail"); } }))
      : "No screenshot.";
    return [
      el("h1", { textContent: `${a.title} · ${a.company}` }),
      field("Job title", a.title, (v) => (a.title = v)),
      field("Company", a.company, (v) => (a.company = v)),
      card("Posting link", el("a", { href: a.url, target: "_blank", textContent: a.url })),
      card("Resume used", a.resume || "None yet"),
      card("Date applied · Status (you set)", date, status),
      field("Hiring manager / contact", a.contact, (v) => (a.contact = v)),
      card("Posting screenshot", shot),
      card("Extra details",
        ...a.extras.map((x) => field(x.name, x.value, (v) => (x.value = v))),
        el("input", { placeholder: "+ Add your own field (type a name, press Enter)", onkeydown: (e) => {
          const name = e.target.value.trim();
          if (e.key === "Enter" && name) { a.extras.push({ name, value: "" }); persist(); show("detail"); }
        } })),
      action("← Back to tracker", () => show("tracker")),
    ];
  },
};

function show(name) {
  screen = name;
  say();
  const tab = { result: "resume", detail: "tracker" }[name] || name;
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  main.replaceChildren(...views[name]());
}

async function refresh() {
  if (reading) return;
  reading = true;
  try {
    const page = await readTab();
    const key = !page?.text ? "" : page.posting ? [page.title, page.company, page.text].join("\n") : page.url;
    // Wait until two checks in a row match, so a half-loaded job isn't sent to Gemini
    if (key !== seen) { seen = key; return; }
    const changed = key !== shown;
    shown = key;
    if (changed && summaries.get(key)?.error) summaries.delete(key);
    const summary = summaries.get(key);
    job = key ? { ...page, tasks: summary?.tasks, reqs: summary?.reqs } : null;
    if (!changed) return;
    if (page?.posting && !summary) summarize(key, job);
    else renderSummary();
  } finally {
    reading = false;
  }
}

document.querySelectorAll("nav button").forEach((b) => (b.onclick = () => show(b.dataset.tab)));
["dragover", "drop"].forEach((t) => window.addEventListener(t, (e) => e.preventDefault()));
// Indeed swaps jobs without reloading the page, so keep checking what is on screen.
// Gemini is only called when the posting actually changes.
setInterval(refresh, 800);
// Keeps trying until server.py answers once, in case it starts after the panel opens
setInterval(syncVault, 3000);

chrome.storage.local.get(["apps", "resumes", "extra", "tailored", "mode"]).then((data) => {
  ({ apps = [], resumes = [], extra = "", tailored = null, mode = "best" } = data);
  // Older versions stored plain file names
  resumes = resumes.map((r) => (typeof r === "string" ? { file: r, name: r.replace(/\.[^.]+$/, "") } : r));
  show("summary");
  loaded = true;
  syncVault();
});
