const token = location.hash.slice(1);
const form = document.getElementById("support-intake");
const intro = document.getElementById("support-intro");
const status = document.getElementById("support-status");
const error = document.getElementById("support-error");
const send = form.querySelector("button");

if (/^[a-f0-9]{64}$/.test(token)) {
  form.hidden = false;
  intro.hidden = false;
} else {
  status.textContent = "Open the full support link provided by the team.";
}

form.onsubmit = async event => {
  event.preventDefault();
  if (send.disabled) return;
  send.disabled = true;
  error.hidden = true;
  send.textContent = "Sending…";
  const fields = Object.fromEntries(new FormData(form));
  try {
    const response = await fetch("/api/support-intake/submit", {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...fields, token })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !/^[A-F0-9]{8}$/.test(result.reference ?? "")) {
      throw new Error(result.error || "Your request could not be sent. Try again.");
    }
    status.dataset.state = "success";
    status.textContent = `Request sent. Keep reference #${result.reference} for your records.`;
    form.reset();
    form.hidden = true;
    intro.hidden = true;
  } catch (problem) {
    error.textContent = problem.message;
    error.hidden = false;
  } finally {
    send.disabled = false;
    send.textContent = "Send request";
  }
};
