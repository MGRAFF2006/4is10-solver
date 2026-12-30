import { combine, solve, symbols } from "./solver.mjs";

// What people type on a German or English keyboard, or paste, for each symbol.
const typed = { "−": "-", "–": "-", "—": "-", "×": "*", "x": "*", "X": "*", "·": "*", "÷": "/", ":": "/" };
const formatter = new Intl.NumberFormat("en", { maximumSignificantDigits: 10 });
const list = digits => digits.length < 2 ? digits.join("") : `${digits.slice(0, -1).join(", ")} and ${digits.at(-1)}`;
const show = token => symbols[token] ?? token;

/** The first thing wrong with how the tokens follow each other, or null. */
function syntaxProblem(tokens) {
  let depth = 0;
  let previous = null;
  for (const token of tokens) {
    const afterValue = previous !== null && /[0-9)]/.test(previous);
    if (/[0-9(]/.test(token)) {
      if (afterValue) return `Put an operation between ${show(previous)} and ${show(token)}.`;
    } else if (!afterValue) {
      return `A digit is missing before ${show(token)}.`;
    }
    if (token === "(") depth++;
    if (token === ")" && --depth < 0) return "There is a ) without its (.";
    previous = token;
  }
  if (!/[0-9)]/.test(previous)) return `A digit is missing after ${show(previous)}.`;
  return depth ? "A closing ) is missing." : null;
}

/** Work out tokens that passed syntaxProblem(). Returns an exact fraction, or null after dividing by zero. */
function evaluate(tokens) {
  let position = 0;
  const value = () => {
    const token = tokens[position++];
    if (token !== "(") return { n: Number(token), d: 1 };
    const inner = chain("+-", product);
    position++;
    return inner;
  };
  // A run of equally strong operations, worked out from left to right.
  const chain = (operators, next) => {
    let left = next();
    while (position < tokens.length && operators.includes(tokens[position])) {
      const operator = tokens[position++];
      const right = next();
      left = left && right && combine(left, right, operator);
    }
    return left;
  };
  const product = () => chain("*/", value);
  return chain("+-", product);
}

// Work in units of the last written decimal place. For 9 + 1/3 both
// truncating and rounding give 9.3, even though 9.4 is less than 0.1 away.
function matchesClaim(claim, result) {
  const places = claim[2]?.length ?? 0;
  const written = BigInt(claim[1].replace(/[−–]/, "-").replace(/[\s.,]/g, ""));
  const n = BigInt(result.n) * 10n ** BigInt(places);
  const d = BigInt(result.d);
  if (!places) return written * d === n; // An integer claim must be exact.
  const error = 2n * (written * d - n);
  return written === n / d || (error >= -d && error <= d);
}

/** Check a visitor's own solution. `message` says what is wrong, or that it is right.
 * A correct one also has the tidied `expression` and its `value`. If ten is out of
 * reach, getting as close as possible is correct, and `exact` is false. */
export function checkAnswer(text, digits, operators, parentheses) {
  const wrong = message => ({ correct: false, message });
  // "= 10" at the end is a natural way to finish.
  const claim = /=\s*([-−–]?\s*\d+(?:[.,](\d+))?)\s*$/.exec(text);
  const tokens = [...text.slice(0, claim?.index).replace(/\s+/g, "")].map(character => typed[character] ?? character);
  if (!tokens.length) return wrong("Enter your solution first.");
  const unknown = tokens.find(token => !/[0-9()+*/-]/.test(token));
  if (unknown) return wrong(`“${unknown}” doesn’t belong here. Use digits, + − × ÷ and parentheses.`);
  const problem = syntaxProblem(tokens);
  if (problem) return wrong(problem);

  const missing = [...digits];
  const extra = [];
  for (const digit of tokens.filter(token => /[0-9]/.test(token)).map(Number)) {
    const index = missing.indexOf(digit);
    if (index < 0) extra.push(digit);
    else missing.splice(index, 1);
  }
  if (missing.length || extra.length) {
    return wrong([`Use ${list(digits)} exactly once each.`, missing.length && `Missing: ${list(missing)}.`,
      extra.length && `Too many: ${list(extra)}.`].filter(Boolean).join(" "));
  }
  const off = tokens.find(token => token in symbols && !operators.includes(token));
  if (off) return wrong(`${show(off)} is switched off for this puzzle.`);
  if (!parentheses && tokens.includes("(")) return wrong("Parentheses are switched off for this puzzle.");

  const result = evaluate(tokens);
  if (!result) return wrong("That divides by zero.");
  const value = result.n / result.d;
  // A written result may be cut off or rounded after its last decimal, such as 9.33.
  if (claim && !matchesClaim(claim, result)) {
    return wrong(`That makes ${formatter.format(value)}, not ${claim[1]}.`);
  }
  const exact = result.n === 10 * result.d;
  const best = exact ? null : solve(digits, operators, parentheses);
  // Equal distances on both sides of ten can differ in the last decimals.
  if (!exact && Math.abs(value - 10) > Math.abs(best.value - 10) + 1e-9) {
    return wrong(`That makes ${formatter.format(value)}, not 10.`);
  }
  const expression = tokens.map(token => token in symbols ? ` ${show(token)} ` : token).join("");
  return { correct: true, exact, value, expression,
    message: exact ? "Correct! That makes 10."
      : `Well done! Ten isn’t reachable, and ${formatter.format(value)} is as close as it gets.` };
}
