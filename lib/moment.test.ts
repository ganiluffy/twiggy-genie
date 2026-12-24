import { test } from "node:test";
import assert from "node:assert/strict";
import { describeWeather, mealOfDay } from "./moment.ts";

test("meal of the day", () => {
  assert.equal(mealOfDay(8), "breakfast time");
  assert.equal(mealOfDay(13), "lunch time");
  assert.equal(mealOfDay(17), "evening snack time");
  assert.equal(mealOfDay(21), "dinner time");
  assert.equal(mealOfDay(2), "late night");
});

test("weather description", () => {
  assert.equal(describeWeather(24.4, 63, 2.1), "24°C, raining, pleasant");
  assert.equal(describeWeather(36, 0, 0), "36°C, clear, hot");
  assert.equal(describeWeather(12, 3, 0), "12°C, cloudy, cool");
});
