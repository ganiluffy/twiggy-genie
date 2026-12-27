// The restaurant bill. One set of facts, two looks: plain text for any assistant, HTML for the website and for the card
// that Claude and other MCP apps show (lib/order-view.html). An order from orderOut() already has every field.

export type Bill = {
  restaurant_name: string; restaurant_city: string; customer_name?: string | null; order_id?: string; placed_at?: string;
  items: { name: string; qty: number; price: number }[]; total: number; tip: number; deliver_to: string;
  payment_label: string; payment_status: "not_ordered" | "to_pay" | "paid" | "cancelled"; eta_minutes?: number | null;
};

const rs = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const STAMP = { not_ordered: "NOT ORDERED YET", to_pay: "PAY ON DELIVERY", paid: "PAID", cancelled: "CANCELLED, NOTHING TO PAY" };
const NOTE = "Order bill for a demo restaurant. Not a GST tax invoice.";
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim();
  const [size, name] = n >= 1e7 ? [1e7, "crore"] : n >= 1e5 ? [1e5, "lakh"] : n >= 1000 ? [1000, "thousand"] : [100, "hundred"];
  return `${words(Math.floor(n / size))} ${name} ${words(n % size)}`.trim();
}
// 1270 -> "Rupees one thousand two hundred seventy only", as Indian bills write it.
export const amountInWords = (n: number) => `Rupees ${n === 0 ? "zero" : words(n)} only`;

export function billText(b: Bill): string {
  const width = 40, line = "-".repeat(width);
  const row = (left: string, right: string) => left + right.padStart(Math.max(1, width - left.length) );
  const centre = (s: string) => " ".repeat(Math.max(0, Math.floor((width - s.length) / 2))) + s;
  return [
    centre(b.restaurant_name.toUpperCase()), centre(b.restaurant_city), centre(b.order_id ? "RESTAURANT BILL" : "BILL (not ordered yet)"), line,
    b.order_id && `Bill no: ${b.order_id}`,
    b.placed_at && `Date: ${when(b.placed_at)}`,
    b.customer_name && `Customer: ${b.customer_name}`,
    `Deliver to: ${b.deliver_to}`, line,
    ...b.items.flatMap((i, n) => [`${n + 1}. ${i.name}`, row(`   ${i.qty} × ${rs(i.price)}`, rs(i.qty * i.price))]), line,
    row("Food total", rs(b.total)), row("Delivery fee and tax", rs(0)), row("Rider tip", rs(b.tip)), line,
    row("TO PAY", rs(b.payment_status === "cancelled" ? 0 : b.total + b.tip)),
    b.payment_status !== "cancelled" && amountInWords(b.total + b.tip), line,
    `Payment: ${b.payment_label}`, `Status: ${STAMP[b.payment_status]}`,
    b.payment_status === "not_ordered" && b.eta_minutes != null && `Arrives in about ${b.eta_minutes} min`,
    "Ordered through Twiggy. Thank you!", NOTE,
  ].filter(Boolean).join("\n");
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Styles are inline so the same bill looks right on the website, inside Claude, printed, and as a saved file.
export function billHtml(b: Bill): string {
  const rule = "border:0;border-top:1px dashed #8a8177;margin:12px 0";
  const cell = "padding:4px 0;vertical-align:top", num = `${cell};text-align:right;white-space:nowrap;padding-left:10px`;
  const info = (k: string, v: string) => `<tr><td style="${cell};color:#5f574d;white-space:nowrap;padding-right:12px">${k}</td><td style="${cell};text-align:right;overflow-wrap:anywhere">${esc(v)}</td></tr>`;
  const sum = (k: string, v: number) => `<tr><td style="${cell}">${k}</td><td style="${num}">${rs(v)}</td></tr>`;
  const table = 'style="width:100%;border-collapse:collapse;font-size:13px"';
  const off = b.payment_status === "cancelled", toPay = off ? 0 : b.total + b.tip;
  const ink = b.payment_status === "paid" ? "#1d6b3f" : off ? "#a3281c" : "#8a4b00";
  return `<div style="box-sizing:border-box;width:100%;max-width:420px;margin:0 auto;padding:22px 20px;background:#fff;color:#1c1a17;border:1px solid #ddd5c8;font:14px/1.45 system-ui,sans-serif">
<div style="text-align:center"><div style="font:700 21px/1.2 Georgia,serif">${esc(b.restaurant_name)}</div><div style="color:#5f574d">${esc(b.restaurant_city)}</div>
<div style="margin-top:8px;font-size:12px;font-weight:700;letter-spacing:.12em">RESTAURANT BILL</div></div><hr style="${rule}">
<table ${table}>${b.order_id ? info("Bill no.", b.order_id) : ""}${b.placed_at ? info("Date", when(b.placed_at)) : ""}${b.customer_name ? info("Customer", b.customer_name) : ""}${info("Deliver to", b.deliver_to)}</table><hr style="${rule}">
<table ${table}><thead><tr><th style="${cell};text-align:left">Item</th><th style="${num}">Qty</th><th style="${num}">Rate</th><th style="${num}">Amount</th></tr></thead>
<tbody>${b.items.map((i) => `<tr><td style="${cell};overflow-wrap:anywhere">${esc(i.name)}</td><td style="${num}">${i.qty}</td><td style="${num}">${rs(i.price)}</td><td style="${num}">${rs(i.qty * i.price)}</td></tr>`).join("")}</tbody></table><hr style="${rule}">
<table ${table}>${sum("Food total", b.total)}${sum("Delivery fee and tax", 0)}${sum("Rider tip", b.tip)}
<tr style="font-size:18px;font-weight:700"><td style="${cell};padding-top:10px">To pay</td><td style="${num};padding-top:10px">${rs(toPay)}</td></tr></table>
${off ? "" : `<div style="font-size:12px;color:#5f574d">${amountInWords(toPay)}</div>`}<hr style="${rule}">
<div style="font-size:13px">${esc(b.payment_label)}</div>
<div style="display:inline-block;margin-top:10px;padding:4px 10px;border:2px solid ${ink};color:${ink};font-size:12px;font-weight:700;letter-spacing:.06em">${STAMP[b.payment_status]}</div>
<div style="margin-top:14px;text-align:center;font-size:12px;color:#5f574d">Ordered through Twiggy. Thank you!<br>${NOTE}</div></div>`;
}
