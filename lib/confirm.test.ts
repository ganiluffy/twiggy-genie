import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmationGate, isAffirmative, priceLimit } from "./confirm.ts";

const user = (text: string) => ({ role: "user", parts: [{ type: "text", text }] });
const preview = (id: string) => ({
  role: "assistant",
  parts: [{ type: "dynamic-tool", toolName: "preview_order", state: "output-available", output: { structuredContent: { confirmation_id: id } } }],
});

test("affirmative detection", () => {
  for (const t of ["yes", "Yes, place the order", "ok go ahead", "haan kar do", "theek hai"]) assert.ok(isAffirmative(t), t);
  for (const t of ["no", "yes but change the drink", "wait", "make it two", "what's in it?"]) assert.ok(!isAffirmative(t), t);
});

test("blocks ordering without a yes to the latest preview", () => {
  const history = [user("spicy veg under 300"), preview("cnf_A")];
  assert.match(confirmationGate(history, { confirmation_id: "cnf_A" }, false)!, /not said yes/);
});

test("allows ordering after a yes to that exact preview", () => {
  const history = [user("spicy veg under 300"), preview("cnf_A"), user("yes")];
  assert.equal(confirmationGate(history, { confirmation_id: "cnf_A" }, false), null);
});

test("an old yes does not carry over to a new preview", () => {
  const history = [preview("cnf_A"), user("yes"), preview("cnf_B")];
  assert.match(confirmationGate(history, { confirmation_id: "cnf_B" }, false)!, /not said yes/);
  assert.match(confirmationGate(history, { confirmation_id: "cnf_A" }, false)!, /not the confirmation_id/);
});

test("preview and order in the same turn is blocked", () => {
  assert.match(confirmationGate([preview("cnf_A"), user("yes")], { confirmation_id: "cnf_A" }, true)!, /just created/);
});

test("high-value orders need two yeses", () => {
  const once = [preview("cnf_A"), user("yes")];
  assert.match(confirmationGate(once, { confirmation_id: "cnf_A", extra_confirmation: true }, false)!, /second explicit yes/);
  const twice = [...once, { role: "assistant", parts: [{ type: "text", text: "That's ₹2,400, above ₹2,000. Sure?" }] }, user("yes, confirm")];
  assert.equal(confirmationGate(twice, { confirmation_id: "cnf_A", extra_confirmation: true }, false), null);
});

test("Hinglish yes and no", () => {
  for (const t of ["haan ji", "chalega", "bilkul", "pakka, order karo", "thik hai bhai"]) assert.ok(isAffirmative(t), t);
  for (const t of ["nahin", "haan par abhi nahi", "ruko, badlo"]) assert.ok(!isAffirmative(t), t);
});

test("price limit comes from the user's latest stated limit", () => {
  assert.equal(priceLimit([user("a dessert under 150"), user("You choose the best option for me.")]), 150);
  assert.equal(priceLimit([user("spicy under ₹300 in 30 minutes")]), 300);
  assert.equal(priceLimit([user("kuch teekha, 300 ke andar")]), 300);
  assert.equal(priceLimit([user("under 150"), user("ok raise it, under 300")]), 300);
  assert.equal(priceLimit([user("under 150"), user("no limit, just get me something")]), null);
  assert.equal(priceLimit([user("biryani in under 30 minutes")]), null);
  assert.equal(priceLimit([user("make it two")]), null);
  assert.equal(priceLimit([user("under 150"), user("ok raise it")]), null);
  const placed = { role: "assistant", parts: [{ type: "dynamic-tool", toolName: "place_order", state: "output-available", output: {} }] };
  assert.equal(priceLimit([user("under 150"), placed, user("my usual please")]), null);
});
