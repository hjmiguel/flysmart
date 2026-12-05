import assert from "node:assert/strict";
import test from "node:test";
import { ageMatchesSearch, ageOnDate, canHoldOffer, passportForHold } from "../src/modules/bookings/validation.mjs";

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


test("só permite pré-reserva com documentos se a oferta aceitar passaporte", () => {
  const hold = { payment_requirements: { requires_instant_payment: false } };
  assert.equal(canHoldOffer(hold), true);
  assert.equal(canHoldOffer({ ...hold, passenger_identity_documents_required: true, supported_passenger_identity_document_types: ["passport"] }), true);
  assert.equal(canHoldOffer({ ...hold, passenger_identity_documents_required: true, supported_passenger_identity_document_types: ["tax_id"] }), false);
  assert.equal(canHoldOffer({ ...hold, payment_requirements: { requires_instant_payment: true } }), false);
});

test("só envia passaporte quando exigido e válido no último voo", () => {
  const passport = { number: "TEST1234", issuingCountry: "AO", expiresOn: "2027-02-12" };
  assert.equal(passportForHold(false, passport, "2027-02-12"), undefined);
  assert.equal(passportForHold(true, passport, "2027-02-13"), undefined);
  assert.equal(passportForHold(true, undefined, "2027-02-12"), undefined);
  assert.deepEqual(passportForHold(true, passport, "2027-02-12"), {
    type: "passport",
    unique_identifier: "TEST1234",
    issuing_country_code: "AO",
    expires_on: "2027-02-12",
  });
});
