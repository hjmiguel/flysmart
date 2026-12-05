import assert from "node:assert/strict";
import test from "node:test";
import { ageMatchesSearch, ageOnDate } from "../src/modules/bookings/validation.mjs";

test("calcula idade antes do aniversário na data da viagem", () => {
  assert.equal(ageOnDate("2000-12-20", "2026-12-19"), 25);
  assert.equal(ageOnDate("2000-12-20", "2026-12-20"), 26);
});

test("aceita adulto pesquisado sem idade fixa", () => {
  assert.equal(ageMatchesSearch("1990-06-10", "2026-12-20", null), true);
  assert.equal(ageMatchesSearch("2010-06-10", "2026-12-20", null), false);
});

test("exige que menor e bebé mantenham a idade pesquisada", () => {
  assert.equal(ageMatchesSearch("2019-12-21", "2026-12-20", 6), true);
  assert.equal(ageMatchesSearch("2019-12-20", "2026-12-20", 6), false);
  assert.equal(ageMatchesSearch("2025-12-21", "2026-12-20", 0), true);
});

test("rejeita data de nascimento posterior à viagem", () => {
  assert.equal(ageMatchesSearch("2027-01-01", "2026-12-20", null), false);
});
