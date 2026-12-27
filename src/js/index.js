import { checkAnswer } from "./answer.mjs";
import { allSolutions, solve } from "./solver.mjs";

const form = document.querySelector("#solver");
const inputs = [...document.querySelectorAll(".digit-input")];
const panel = document.querySelector(".result-panel");
const status = document.querySelector("#result-status");
const expression = document.querySelector("#expression");
const answer = document.querySelector("#answer");
const note = document.querySelector("#result-note");
const announcement = document.querySelector("#announcement");
const operatorBoxes = [...form.querySelectorAll('[name="operator"]')];
const parenthesesBox = document.querySelector("#parentheses");
const copyButton = document.querySelector("#copy-link");
const hideBox = document.querySelector("#hide-answer");
const puzzleActions = document.querySelector("#puzzle-actions");
const hintButton = document.querySelector("#hint");
const revealButton = document.querySelector("#reveal");
const attemptBox = document.querySelector("#attempt");
const attemptInput = document.querySelector("#attempt-input");
const attemptMessage = document.querySelector("#attempt-message");
const digitKeys = [...document.querySelectorAll(".digit-key")];
const solutionsBox = document.querySelector("#all-solutions");
const solutionsSummary = solutionsBox.querySelector("summary");
const solutionsList = solutionsBox.querySelector("ol");
// Short letters keep shared links readable; "+" would turn into a space in a query string.
const operatorCodes = { "+": "a", "-": "s", "*": "m", "/": "d" };
const formatter = new Intl.NumberFormat("en", { maximumSignificantDigits: 10 });
const spokenSymbols = { "+": "plus", "−": "minus", "×": "times", "÷": "divided by", "(": "open bracket", ")": "close bracket" };
let settleTimer;
// With "Hide the answer" on, each new puzzle starts hidden until a hint or reveal is asked for.
let hinted = false;
let revealed = false;
// The visitor's own correct solution to the current puzzle, as returned by checkAnswer().
let solved = null;

function spoken(text) {
  return text.replace(/[+−×÷()]/g, symbol => ` ${spokenSymbols[symbol]} `).replace(/\s+/g, " ").trim();
}

function currentPuzzle() {
  return [inputs.map(input => Number(input.value)), operatorBoxes.filter(box => box.checked).map(box => box.value),
    parenthesesBox.checked];
}

function showSolution() {
  inputs.forEach(input => input.setAttribute("aria-invalid", String(!input.validity.valid)));
  const operators = operatorBoxes.filter(box => box.checked).map(box => box.value);
  const valid = inputs.every(input => input.validity.valid);
  const result = valid ? solve(...currentPuzzle()) : null;
  // Listing every solution would give away a hidden answer, so remove it, not just hide it.
  solutionsBox.hidden = !result?.exact || (hideBox.checked && !revealed && !solved);
  if (solutionsBox.hidden) clearSolutions();
  attemptBox.hidden = !result || !hideBox.checked || revealed;
  if (!result) {
    panel.dataset.state = "invalid";
    status.textContent = "Check your inputs";
    expression.textContent = !valid ? "Choose four digits from 0 to 9."
      : !operators.length ? "Enable at least one operation." : "No defined result.";
    answer.textContent = "—";
    note.textContent = valid && operators.length
      ? "Every expression with these settings divides by zero. Try another operation."
      : "Change your settings and we’ll try again.";
    puzzleActions.hidden = true;
    return `Check your inputs. ${expression.textContent} ${note.textContent}`;
  }
  puzzleActions.hidden = !hideBox.checked;
  digitKeys.forEach((key, index) => { key.textContent = inputs[index].value; });
  attemptBox.querySelectorAll("[data-operator]").forEach(key => { key.disabled = !operators.includes(key.dataset.operator); });
  attemptBox.querySelectorAll(".parenthesis-key").forEach(key => { key.disabled = !parenthesesBox.checked; });
  hintButton.hidden = hinted || revealed || solved !== null;
  revealButton.textContent = revealed ? "Hide the answer" : "Reveal the answer";
  if (hideBox.checked && !revealed && !solved) {
    const digits = inputs.map(input => input.value);
    const task = `Make 10 with ${digits.slice(0, 3).join(", ")} and ${digits[3]}.`;
    const hint = result.exact ? `Start with ${result.firstStep}.`
      : "Ten isn’t reachable with these settings. Get as close as you can.";
    panel.dataset.state = "hidden";
    status.textContent = hinted ? "Hint" : "Your turn";
    expression.textContent = hinted ? hint : task;
    answer.textContent = "?";
    note.textContent = hinted ? `${task} Use each digit exactly once.`
      : "Use each digit exactly once. Ask for a hint or reveal the answer.";
    return hinted ? `Hint: ${spoken(hint)}` : `Your turn. ${task}`;
  }
  // Show the visitor's own solution, unless they asked for ours.
  const shown = hideBox.checked && !revealed ? solved : result;
  const title = shown === solved ? "Solved" : result.exact ? "Exact match" : "Closest result";
  panel.dataset.state = result.exact ? "exact" : "closest";
  status.textContent = title;
  expression.textContent = shown.expression;
  answer.textContent = result.exact ? "10" : formatter.format(shown.value);
  if (result.exact) {
    const dot = document.createElement("span");
    dot.className = "answer-dot";
    dot.textContent = ".";
    dot.setAttribute("aria-hidden", "true");
    answer.append(dot);
  }
  const distance = formatter.format(Math.abs(10 - shown.value));
  note.textContent = result.exact ? "All four digits. Every one used exactly once."
    : `No exact ten with these settings. Off by ${distance}.`;
  return result.exact ? `${title}: ${spoken(shown.expression)} equals 10.`
    : `${title}: ${spoken(shown.expression)} equals ${formatter.format(shown.value)}, off by ${distance}.`;
}

// The puzzle lives in the address fragment, e.g. #digits=1158&ops=asmd&parens=on,
// so it never reaches the server and the address bar can always be shared.
const defaultPuzzle = { digits: "5555", ops: "asmd" };
let sharedHash = null;

/** The current puzzle as a fragment, or null while a digit is missing. */
function puzzleHash() {
  if (!inputs.every(input => input.validity.valid)) return null;
  const params = new URLSearchParams({
    digits: inputs.map(input => input.value).join(""),
    ops: operatorBoxes.filter(box => box.checked).map(box => operatorCodes[box.value]).join(""),
    parens: parenthesesBox.checked ? "on" : "off",
  });
  if (hideBox.checked) params.set("mode", "puzzle");
  return `#${params}`;
}

// While a digit is being fixed, the address keeps the last complete puzzle (the one the
// page opened with, if nothing was saved since), but always with the current mode, so it
// never shares an answer that is meant to stay hidden.
function saveHash() {
  let hash = puzzleHash();
  const lastComplete = sharedHash ?? openingHash;
  if (!hash && lastComplete) {
    const params = new URLSearchParams(lastComplete.slice(1));
    if (hideBox.checked) params.set("mode", "puzzle");
    else params.delete("mode");
    hash = `#${params}`;
  }
  if (!hash) return;
  sharedHash = hash;
  history.replaceState(null, "", hash);
}

/** Apply a shared puzzle from an address fragment. Returns false for other fragments, such as #solver. */
function applyHash(fragment = location.hash) {
  const params = new URLSearchParams(fragment.slice(1));
  if (!["digits", "ops", "parens", "mode"].some(key => params.has(key))) return false;
  // A link describes a whole puzzle: missing or malformed parts use the defaults,
  // never whatever was on screen before.
  const digits = params.get("digits");
  const ops = params.get("ops");
  const validDigits = digits !== null && /^[0-9]{4}$/.test(digits) ? digits : defaultPuzzle.digits;
  const validOps = ops !== null && /^[asmd]*$/.test(ops) ? ops : defaultPuzzle.ops;
  inputs.forEach((input, index) => { input.value = validDigits[index]; });
  operatorBoxes.forEach(box => { box.checked = validOps.includes(operatorCodes[box.value]); });
  parenthesesBox.checked = params.get("parens") !== "off";
  hideBox.checked = params.get("mode") === "puzzle";
  sharedHash = puzzleHash();
  return true;
}

// Once the digits stop changing, read one short summary instead of every step of a drag
// and save the puzzle in the address (browsers limit how often it may be rewritten).
function update() {
  const summary = showSolution();
  // A spoken answer must not stay readable once the answer is hidden or no longer shown.
  const spokenAnswer = /^(Exact match|Closest result|Solved):/.test(announcement.textContent);
  if (spokenAnswer && ["hidden", "invalid"].includes(panel.dataset.state)) announcement.textContent = "";
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    announcement.textContent = summary;
    saveHash();
  }, 600);
}

function clearSolutions() {
  solutionsBox.open = false;
  solutionsSummary.textContent = "Show all solutions";
  solutionsList.replaceChildren();
}

function showAttemptMessage(message, wrong = false) {
  attemptMessage.style.minHeight = "";
  attemptMessage.textContent = message;
  attemptInput.setAttribute("aria-invalid", String(wrong));
}

// An edited solution is no longer the one the message is about. Keep the space it took:
// if the keys moved up, a second tap on "Delete" could land on "Reveal the answer".
function clearAttemptMessage() {
  const height = attemptMessage.offsetHeight;
  if (announcement.textContent === spoken(attemptMessage.textContent)) announcement.textContent = "";
  showAttemptMessage("");
  attemptMessage.style.minHeight = `${height}px`;
}

// A new puzzle or new settings: hide the answer again if the visitor asked for that.
function changed() {
  hinted = false;
  revealed = false;
  solved = null;
  attemptInput.value = "";
  showAttemptMessage("");
  clearSolutions();
  update();
}

function setDigit(input, value) {
  input.value = String(((value % 10) + 10) % 10);
}

/** Four random digits. A hidden puzzle asks the visitor to make ten, so it gets digits that
 * can, unless none can with these settings. */
function randomDigits() {
  const start = Math.floor(Math.random() * 10000);
  const digitsOf = number => [...String(number).padStart(4, "0")].map(Number);
  if (!hideBox.checked) return digitsOf(start);
  const [, ...rules] = currentPuzzle();
  const tried = new Set();
  // Steps of a prime visit every number once, in a scattered order. Order does not matter to
  // the solver, so at most 715 of them need solving.
  for (let i = 0; i < 10000; i++) {
    const digits = digitsOf((start + i * 7919) % 10000);
    const key = [...digits].sort().join("");
    if (tried.has(key)) continue;
    tried.add(key);
    if (solve(digits, ...rules)?.exact) return digits;
  }
  return digitsOf(start);
}

inputs.forEach(input => {
  const card = input.closest(".digit-card");
  card.querySelectorAll(".digit-step").forEach(button => {
    button.addEventListener("click", () => {
      setDigit(input, (Number(input.value) || 0) + Number(button.dataset.step));
      changed();
    });
  });
  input.addEventListener("focus", () => input.select());
  // Focusing selects the digit, and moving the pointer over selected text would start the
  // browser's own text drag, which cancels ours. There is nothing to drag out of the field.
  input.addEventListener("dragstart", event => event.preventDefault());
  input.addEventListener("input", changed);
  input.addEventListener("keydown", event => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    setDigit(input, (Number(input.value) || 0) + (event.key === "ArrowUp" ? 1 : -1));
    changed();
  });
  let drag = null;
  input.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, y: event.clientY, value: Number(input.value) || 0 };
    input.setPointerCapture(event.pointerId);
  });
  input.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.id) return;
    const steps = Math.trunc((drag.y - event.clientY) / 28);
    if (steps === 0 && !card.classList.contains("dragging")) return;
    card.classList.add("dragging");
    event.preventDefault();
    const previous = input.value;
    setDigit(input, drag.value + steps);
    if (input.value !== previous) changed();
  });
  const endDrag = () => {
    drag = null;
    card.classList.remove("dragging");
  };
  input.addEventListener("pointerup", endDrag);
  input.addEventListener("pointercancel", endDrag);
  input.addEventListener("lostpointercapture", endDrag);
});

form.addEventListener("submit", event => {
  event.preventDefault();
  // "Find a solution" shows the answer, even when it is hidden.
  revealed = true;
  update();
});
hintButton.addEventListener("click", () => {
  hinted = true;
  update();
  // The hint button disappears; move on to the hint. Not to Reveal, which a held Enter key
  // would then press as well.
  expression.focus();
});
revealButton.addEventListener("click", () => {
  revealed = !revealed;
  update();
});
document.querySelector("#attempt-form").addEventListener("submit", event => {
  event.preventDefault();
  const check = checkAnswer(attemptInput.value, ...currentPuzzle());
  showAttemptMessage(check.message, !check.correct);
  if (check.correct) solved = check;
  update();
  if (check.correct) return;
  // Say what is wrong instead of repeating the task. Emptying first repeats an unchanged message.
  announcement.textContent = "";
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    announcement.textContent = spoken(attemptMessage.textContent);
    saveHash();
  }, 100);
});
attemptInput.addEventListener("input", clearAttemptMessage);
// The keys save phones from switching between keyboard layouts. They leave the focus alone,
// so tapping one does not open the phone's keyboard.
document.querySelector("#keys").addEventListener("click", event => {
  const key = event.target.closest("button");
  if (!key) return;
  const { selectionStart: start, selectionEnd: end } = attemptInput;
  if (key.id !== "delete-key") attemptInput.setRangeText(key.textContent, start, end, "end");
  else attemptInput.setRangeText("", start === end ? Math.max(0, start - 1) : start, end, "end");
  clearAttemptMessage();
});
form.querySelectorAll('input[type="checkbox"]').forEach(input => {
  input.addEventListener("change", changed);
});
// Save the mode right away: an address copied in the next 600 ms must not reveal the answer.
hideBox.addEventListener("change", saveHash);
document.querySelector("#randomize").addEventListener("click", () => {
  const digits = randomDigits();
  inputs.forEach((input, index) => setDigit(input, digits[index]));
  changed();
});
let copyReset;
copyButton.addEventListener("click", async () => {
  // Settle now, so the address matches the link and the copy feedback is not replaced
  // by a pending result summary.
  clearTimeout(settleTimer);
  saveHash();
  const hash = puzzleHash();
  let copied = false;
  if (hash) {
    try {
      await navigator.clipboard.writeText(new URL(hash, location.href).href);
      copied = true;
    } catch {
      // Clipboard access needs a secure context and permission; the address bar holds the same link.
    }
  }
  copyButton.textContent = !hash ? "Check the digits" : copied ? "Link copied" : "Copy failed";
  announcement.textContent = !hash ? "Choose four digits from 0 to 9 before copying a link."
    : copied ? "Link to this puzzle copied." : "Copying failed. Copy the address from the address bar instead.";
  clearTimeout(copyReset);
  copyReset = setTimeout(() => { copyButton.textContent = "Copy link"; }, 2000);
});
// Finding every solution takes longer than finding one, so it waits until someone asks.
solutionsBox.addEventListener("toggle", () => {
  if (!solutionsBox.open || solutionsBox.hidden || solutionsList.children.length) return;
  const solutions = allSolutions(...currentPuzzle());
  solutionsSummary.textContent = `${solutions.length} distinct ${solutions.length === 1 ? "solution" : "solutions"}`;
  solutionsList.replaceChildren(...solutions.map(text => {
    const item = document.createElement("li");
    item.textContent = text;
    return item;
  }));
});
// The address may have been saved again before this event arrives, so read the event's own URL.
addEventListener("hashchange", event => {
  const opened = applyHash(new URL(event.newURL).hash);
  // Show the current puzzle and mode in the address at once. In-page links such as #solver
  // have already scrolled.
  if (sharedHash) history.replaceState(null, "", sharedHash);
  if (opened) changed();
});
// The first result is visible on load; announce only changes the visitor makes.
// If an in-page link replaced a shared puzzle while the page was loading, use the
// latest puzzle fragment seen before startup (see opening.js) and put it back.
if (!applyHash() && applyHash(document.documentElement.dataset.puzzleFragment ?? "")) {
  history.replaceState(null, "", sharedHash);
} else if (!sharedHash && location.hash && !("opening" in document.documentElement.dataset)) {
  // Without opening.js, an in-page link may have replaced a puzzle that was meant to stay
  // hidden. Its digits are lost, but neither the page nor its address may show an answer.
  hideBox.checked = true;
  sharedHash = puzzleHash();
  history.replaceState(null, "", sharedHash);
}
const openingHash = puzzleHash();
showSolution();
// The controls stay inert until here, so nothing can change before puzzle mode protects it.
// The result panel stays readable meanwhile and says "Loading…".
form.querySelectorAll("[inert]").forEach(element => { element.inert = false; });
