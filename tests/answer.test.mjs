import assert from "node:assert/strict";
import test from "node:test";
import { checkAnswer } from "../src/js/answer.mjs";
import { allSolutions, solve } from "../src/js/solver.mjs";

const all = ["+", "-", "*", "/"];
const check = (text, digits = [1, 1, 5, 8], operators = all, parentheses = true) => checkAnswer(text, digits, operators, parentheses);

test("accepts correct solutions however they are typed", () => {
  for (const text of ["8/(1-1/5)", "8 ÷ (1 − 1 ÷ 5)", "8:(1-1:5)", "8:(1–1:5)", " 8 / ( 1 - 1 / 5 ) = 10 "]) {
    assert.deepEqual(check(text), { correct: true, exact: true, value: 10, expression: "8 ÷ (1 − 1 ÷ 5)",
      message: "Correct! That makes 10." }, text);
  }
  for (const text of ["2x5+0x9", "2X5+0·9", "2×5+0*9", "((2*5))+(0*9)"]) assert.equal(check(text, [0, 2, 5, 9]).correct, true, text);
});

test("accepts every listed solution of all 715 combinations", () => {
  for (let a = 0; a <= 9; a++) for (let b = a; b <= 9; b++) for (let c = b; c <= 9; c++) for (let d = c; d <= 9; d++) {
    for (const expression of allSolutions([a, b, c, d])) {
      const result = check(expression, [a, b, c, d]);
      assert.ok(result.correct && result.exact, expression);
      assert.equal(result.expression, expression);
    }
  }
});

test("says what is wrong with the digits, the result or the expression", () => {
  const messages = {
    "": "Enter your solution first.",
    "= 10": "Enter your solution first.",
    "8+a": "“a” doesn’t belong here. Use digits, + − × ÷ and parentheses.",
    "1,5+8": "“,” doesn’t belong here. Use digits, + − × ÷ and parentheses.",
    "15-8+1": "Put an operation between 1 and 5.",
    "8(1+1)-5": "Put an operation between 8 and (.",
    "(1+1)5+8": "Put an operation between ) and 5.",
    "-1+1+5+8": "A digit is missing before −.",
    "8+*5": "A digit is missing before ×.",
    "8+()": "A digit is missing before ).",
    "8+5-1-": "A digit is missing after −.",
    "(": "A digit is missing after (.",
    "(8+5-1-1": "A closing ) is missing.",
    "8+5)-1-1": "There is a ) without its (.",
    "8+1+1": "Use 1, 1, 5 and 8 exactly once each. Missing: 5.",
    "8+5+1+1+1": "Use 1, 1, 5 and 8 exactly once each. Too many: 1.",
    "8+5-3+1": "Use 1, 1, 5 and 8 exactly once each. Missing: 1. Too many: 3.",
    "5+5": "Use 1, 1, 5 and 8 exactly once each. Missing: 1, 1 and 8. Too many: 5.",
    "8+5-1-1": "That makes 11, not 10.",
    "8/5+1+1": "That makes 3.6, not 10.",
    "8-5/1*1": "That makes 3, not 10.",
    "8+5/(1-1)": "That divides by zero.",
  };
  for (const [text, message] of Object.entries(messages)) assert.deepEqual(check(text), { correct: false, message }, text);
});

test("respects the rules that are switched off", () => {
  assert.equal(check("8/(1-1/5)", undefined, ["+", "-", "*"]).message, "÷ is switched off for this puzzle.");
  assert.equal(check("8/(1-1/5)", undefined, all, false).message, "Parentheses are switched off for this puzzle.");
});

test("accepts the closest result only when ten is out of reach", () => {
  const ones = [1, 1, 1, 1];
  assert.equal(solve(ones).value, 4);
  assert.deepEqual(check("1+1+1+1", ones), { correct: true, exact: false, value: 4, expression: "1 + 1 + 1 + 1",
    message: "Well done! Ten isn’t reachable, and 4 is as close as it gets." });
  assert.equal(check("1+1+1*1", ones).message, "That makes 3, not 10.");
  assert.equal(check("1+1+1+1 = 4", ones).correct, true);
  assert.equal(check("1+1+1+1 = 10", ones).message, "That makes 4, not 10.");
});

test("a written decimal must be a truncation or a rounding at the given precision", () => {
  // With the zero and both nines used, 9 + 3/9 is the closest possible result.
  const thirds = claim => check("0 + 3 ÷ 9 + 9 = " + claim, [0, 3, 9, 9]);
  assert.equal(thirds("9.3").correct, true);
  assert.equal(thirds("9.4").correct, false);
  assert.equal(thirds("9,34").correct, false);
  assert.equal(thirds("9").correct, false);
  // Keep all the written digits even when the last one is below Number precision.
  assert.equal(thirds("9.33333333333333333").correct, true);
  assert.equal(thirds("9.33333333333333334").correct, false);
  // 9.875 can be cut off or rounded up. A plain integer still has to be exact.
  const eighths = claim => check("0 + 7 ÷ 8 + 9 = " + claim, [0, 7, 8, 9], ["+", "/"]);
  assert.equal(eighths("9.87").correct, true);
  assert.equal(eighths("9.88").correct, true);
  assert.equal(eighths("10").correct, false);
});

test("checks a result the visitor wrote", () => {
  assert.equal(check("8/(1-1/5)=9").message, "That makes 10, not 9.");
  assert.equal(check("8/(1-1/5)=10,01").message, "That makes 10, not 10,01.");
  assert.equal(check("9-9-9-9 = -18", [9, 9, 9, 9], ["-"], false).correct, true);
  // The closest these can get is 9 + 2/3; the result may be cut off or rounded.
  const closest = text => check(text, [1, 2, 3, 9], ["+", "*", "/"], false);
  for (const text of ["2/3+9*1 = 9.66", "2/3+9*1 = 9,67"]) assert.equal(closest(text).correct, true, text);
  assert.equal(closest("2/3+9*1 = 9.5").correct, false);
  assert.equal(check("8/5+1+1=3,6").message, "That makes 3.6, not 10.");
});
