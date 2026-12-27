import { test } from "node:test";
import assert from "node:assert/strict";
import { amountInWords, billHtml, billText, type Bill } from "./bill.ts";

const bill: Bill = {
  restaurant_name: "Dosa Co 25", restaurant_city: "Pune", items: [{ name: "Dosa", qty: 2, price: 620 }], total: 1240, tip: 30,
  deliver_to: "Pune", payment_label: "Cash on delivery", payment_status: "not_ordered",
};

test("bill adds up food and tip", () => {
  const b = billText(bill);
  assert.match(b, /2 × ₹620 +₹1,240/);
  assert.match(b, /Rider tip +₹30\n/);
  assert.match(b, /TO PAY +₹1,270\nRupees one thousand two hundred seventy only/);
  assert.match(b, /not ordered yet/);
  assert.match(billHtml(bill), /₹1,270/);
});

test("a cancelled order has nothing to pay, and only a confirmed payment says PAID", () => {
  const order = { ...bill, order_id: "ORD-1", placed_at: "2026-12-27T10:00:00Z" };
  assert.match(billText({ ...order, payment_status: "cancelled" }), /TO PAY +₹0\n/);
  assert.match(billText({ ...order, payment_status: "to_pay" }), /Status: PAY ON DELIVERY/);
  assert.match(billText({ ...order, payment_status: "paid" }), /Status: PAID/);
});

test("names can't put HTML into the bill", () => {
  const html = billHtml({ ...bill, restaurant_name: "<img src=x onerror=alert(1)>", customer_name: "<b>A</b>", deliver_to: "\"><script>", items: [{ name: "<i>D</i>", qty: 1, price: 1 }] });
  assert.doesNotMatch(html, /<img|<script|<b>|<i>/);
});

test("amounts in words", () => {
  assert.equal(amountInWords(0), "Rupees zero only");
  assert.equal(amountInWords(272), "Rupees two hundred seventy two only");
  assert.equal(amountInWords(100000), "Rupees one lakh only");
  assert.equal(amountInWords(1213019), "Rupees twelve lakh thirteen thousand nineteen only");
});
