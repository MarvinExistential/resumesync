const $ = (id) => document.getElementById(id);
const drop = $("drop"), input = $("file"), button = $("upload"), status = $("status");
let selected = null;

function pick(file) {
  selected = null;
  button.disabled = true;
  $("name").textContent = "Drop your resume here";
  if (!file) return;
  if (!/\.(pdf|docx?)$/i.test(file.name)) return (status.textContent = "Choose a PDF or Word file.");
  if (file.size > 5 * 1024 * 1024) return (status.textContent = "That file is over 5 MB. Choose a smaller one.");
  selected = file;
  $("name").textContent = file.name;
  status.textContent = "";
  button.disabled = false;
}

input.addEventListener("change", () => pick(input.files[0]));

// Stop Chrome from opening files dropped outside the box
["dragover", "drop"].forEach((e) => window.addEventListener(e, (ev) => ev.preventDefault()));
drop.addEventListener("dragover", () => drop.classList.add("over"));
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  drop.classList.remove("over");
  pick(e.dataTransfer.files[0]);
});

button.addEventListener("click", async () => {
  const body = new FormData();
  body.append("resume", selected);
  button.disabled = true;
  status.textContent = "Uploading…";
  try {
    const res = await fetch("http://127.0.0.1:5000/upload", { method: "POST", body });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    status.textContent = `Uploaded. Saved as ${data.saved_as}.`;
  } catch (err) {
    status.textContent = err instanceof TypeError
      ? "Can't reach the server. Run server.py, then try again."
      : `Upload failed. ${err.message}`;
  }
  button.disabled = false;
});
