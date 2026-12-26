import { test } from "node:test";
import assert from "node:assert/strict";
import { pickVoice, speakable } from "./speech.ts";

const v = (name: string, lang: string, localService = true) => ({ name, lang, localService });

test("picks the most natural voice for the language", () => {
  const windows = [v("Microsoft David - English (United States)", "en-US"), v("Microsoft Zira - English (United States)", "en-US")];
  const chrome = [...windows, v("Google US English", "en-US", false), v("Google हिन्दी", "hi-IN", false)];
  const edge = [...chrome, v("Microsoft Neerja Online (Natural) - English (India)", "en-IN", false), v("Microsoft Aria Online (Natural) - English (United States)", "en-US", false)];
  assert.match(pickVoice(windows, "en-IN")!.name, /Zira/);
  assert.match(pickVoice(chrome, "en-IN")!.name, /Google US/);
  assert.match(pickVoice(edge, "en-IN")!.name, /Neerja/);
  assert.match(pickVoice(chrome, "hi-IN")!.name, /हिन्दी/);
  assert.equal(pickVoice(chrome, "ta-IN"), undefined);
});

test("reads replies like a person would", () => {
  assert.deepEqual(speakable("✓ veg ✓ no peanuts ✓ ₹1,240 ✓ 25 min\n\n**Shall I place it?** 🎉"), ["veg no peanuts 1240 rupees 25 minutes", "Shall I place it?"]);
  assert.deepEqual(speakable("Order placed! 🎉\n- **Order ID:** ORD-69C861F894\n- **ETA:** 36 min"), ["Order placed!", "ETA: 36 minutes"]);
  assert.deepEqual(speakable("2 × Masala Dosa is on its way."), ["2 Masala Dosa is on its way."]);
  assert.deepEqual(speakable("कुल ₹272 है। मँगवा दूँ?", "hi-IN"), ["कुल 272 रुपये है।", "मँगवा दूँ?"]);
  assert.deepEqual(speakable("Tip ₹20, ₹30 or ₹1,000?"), ["Tip 20 rupees, 30 rupees or 1000 rupees?"]);
  assert.deepEqual(speakable("🎉 ✓"), []);
});
