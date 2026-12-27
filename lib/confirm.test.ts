import { test } from "node:test";
import assert from "node:assert/strict";
import { agreedBill, confirmationGate, differsFromBill, isAffirmative, overLimit, priceLimit } from "./confirm.ts";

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

test("a yes with another payment method or tip needs a new bill", () => {
  const cash = { method: "cash", tip: 0 }, upi20 = { method: "upi", tip: 20 };
  for (const t of ["yes", "yes, cash", "yes no tip", "haan chalega", "cash and no tip"]) assert.equal(differsFromBill(t, cash), null, t);
  for (const t of ["yes by UPI", "ok gpay", "yes add 20 tip", "yes, tip ₹50", "yes and add a tip"]) assert.ok(differsFromBill(t, cash), t);
  for (const t of ["yes", "yes upi with 20 tip", "yes with the tip"]) assert.equal(differsFromBill(t, upi20), null, t);
  for (const t of ["yes, cash", "yes, no tip", "yes 50 rs tip"]) assert.ok(differsFromBill(t, upi20), t);
  for (const t of ["yes, no tip", "no tip, yes", "ok without tip"]) assert.ok(isAffirmative(t), t);
  for (const t of ["no", "no tip", "no tip, wait"]) assert.ok(!isAffirmative(t), t);
  // Real MCP output carries the bill twice: as escaped text and as structured data.
  const data = { confirmation_id: "cnf_A", payment_method: "cash", tip: 0 };
  const bill = { role: "assistant", parts: [{ type: "dynamic-tool", toolName: "preview_order", state: "output-available", output: { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data } }] };
  assert.match(confirmationGate([bill, user("yes, UPI")], { confirmation_id: "cnf_A" }, false)!, /upi, but the bill says cash/);
  assert.equal(confirmationGate([bill, user("yes, no tip")], { confirmation_id: "cnf_A" }, false), null);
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

test("a yes is not thrown away by making the same bill again", () => {
  const data = { confirmation_id: "cnf_A", payment_method: "cash", tip: 0 };
  const bill = { role: "assistant", parts: [{ type: "dynamic-tool", toolName: "preview_order", state: "output-available", output: { structuredContent: data } }] };
  const place = (errorText?: string) => ({ role: "assistant", parts: [{ type: "dynamic-tool", toolName: "place_order", state: errorText ? "output-error" : "output-available", errorText }] });
  const again = place("Blocked by Genie: this order needs a second explicit yes for the amount.");
  assert.equal(agreedBill([bill, user("yes")], {}), "cnf_A");
  assert.equal(agreedBill([bill, user("yes")], { payment_method: "cash", tip: 0 }), "cnf_A");
  assert.equal(agreedBill([bill, user("yes"), again, user("yes")], {}), "cnf_A");
  const server = { role: "assistant", parts: [{ type: "dynamic-tool", toolName: "place_order", state: "output-available", output: { isError: true, content: [{ type: "text", text: "Needs a second confirmation (above budget)." }] } }] };
  assert.equal(agreedBill([bill, user("yes"), server, user("yes")], {}), "cnf_A");
  // A new bill is right when anything changed.
  assert.equal(agreedBill([bill, user("yes, UPI")], { payment_method: "upi" }), null);
  assert.equal(agreedBill([bill, user("make it two")], {}), null);
  assert.equal(agreedBill([bill, user("yes"), place("This confirmation has expired"), user("yes")], {}), null);
  assert.equal(agreedBill([bill, user("yes"), place(), user("yes")], {}), null);
  assert.equal(agreedBill([bill, { role: "assistant", parts: [{ type: "dynamic-tool", toolName: "add_to_cart", state: "output-available" }] }, user("yes")], {}), null);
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
  // "make it two" goes over: only a real yes raises the limit, and only to the amount Genie asked about.
  const blocked = { role: "assistant", parts: [{ type: "dynamic-tool", toolName: "preview_order", state: "output-error", errorText: overLimit(544, 300) }] };
  assert.equal(priceLimit([user("under 300"), user("make it two"), blocked, user("yes")]), 544);
  assert.equal(priceLimit([user("under 300"), user("make it two"), blocked, user("yes"), user("make it three")]), 544);
  assert.equal(priceLimit([user("under 300"), user("make it two"), blocked, user("You choose the best option for me.")]), 300);
  assert.equal(priceLimit([user("under 300"), user("make it two"), blocked, user("no, keep one")]), 300);
  // Nothing under 150: a yes to the closest dish's price counts only if Genie told the user that price.
  const found = { type: "dynamic-tool", toolName: "search_restaurants", state: "output-available", output: { structuredContent: { closest_option: { price: 184 } } } };
  const offer = (text: string) => ({ role: "assistant", parts: [found, { type: "text", text }] });
  assert.equal(priceLimit([user("a dessert under 150"), offer("The cheapest is ₹184. Is ₹184 OK?"), user("yes")]), 184);
  assert.equal(priceLimit([user("a dessert under 150"), offer("Shall I look for something else?"), user("yes")]), 150);
  assert.equal(priceLimit([user("a dessert under 150"), offer("The cheapest is ₹184. Is ₹184 OK?"), user("You choose the best option for me.")]), 150);
  assert.equal(priceLimit([user("under 150"), user("ok raise it")]), null);
  const placed = { role: "assistant", parts: [{ type: "dynamic-tool", toolName: "place_order", state: "output-available", output: {} }] };
  assert.equal(priceLimit([user("under 150"), placed, user("my usual please")]), null);
});
