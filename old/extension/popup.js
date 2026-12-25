const save = document.getElementById("save");
const status = document.getElementById("status");

document.getElementById("resume").addEventListener("click", () => {
  chrome.tabs.create({
    url: chrome.runtime.getURL("extension/app.html")
  });
});

// Runs inside the job page: copy it without scripts
function capturePage() {
  const page = document.documentElement.cloneNode(true);
  page.querySelectorAll('script, noscript, iframe, object, embed, base, meta[http-equiv], meta[charset]')
    .forEach((el) => el.remove());

  const head = page.querySelector("head") || page.insertBefore(document.createElement("head"), page.firstChild);
  const charset = document.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "script-src 'none'";
  const base = document.createElement("base"); // keeps relative styles and images working
  base.href = document.baseURI;
  head.prepend(charset, policy, base);

  const source = `<!-- Saved from ${encodeURI(location.href).replace(/--/g, "%2D%2D")} -->`;
  return { title: document.title, html: `<!DOCTYPE html>\n${source}\n${page.outerHTML}` };
}

save.addEventListener("click", async () => {
  save.disabled = true;
  status.textContent = "Saving…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: capturePage });
    const res = await fetch("http://127.0.0.1:5000/posting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(result),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    status.textContent = `Saved to postings/${data.saved_as}`;
  } catch (err) {
    status.textContent = err.message === "Failed to fetch"
      ? "Can't reach the server. Run server.py, then try again."
      : `Couldn't save this page. ${err.message}`;
  }
  save.disabled = false;
});
