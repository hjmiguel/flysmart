import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { matchesProxyPayReference, readProxyPayPayment } from "../src/modules/payments/proxypay.ts";

const key = "sandbox-test-key";

function signedPayload(payload) {
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  const signature = createHmac("sha256", key).update(raw).digest("hex");
  return { raw, signature };
}

test("aceita webhook ProxyPay com assinatura válida", () => {
  const { raw, signature } = signedPayload({ id: 123, entity_id: 30037, reference_id: 987654, amount: "223.6", datetime: "2026-12-05T10:00:00+00:00" });
  const payment = readProxyPayPayment(raw, signature, key);
  assert.equal(payment.amount, "223.60");
  assert.equal(payment.referenceId, 987654);
});

test("rejeita assinatura ProxyPay inválida", () => {
  const { raw } = signedPayload({ id: 123, entity_id: 30037, reference_id: 987654, amount: "223.60", datetime: "2026-12-05T10:00:00+00:00" });
  assert.throws(() => readProxyPayPayment(raw, "0".repeat(64), key), /Assinatura ProxyPay inválida/);
});

test("exige entidade, referência, montante e prazo corretos", () => {
  const { raw, signature } = signedPayload({ id: 123, entity_id: 30037, reference_id: 987654, amount: "223.60", datetime: "2026-12-05T10:00:00+00:00" });
  const payment = readProxyPayPayment(raw, signature, key);
  const reference = { entity: 30037, referenceId: 987654, amount: "223.6", expiresAt: new Date("2026-12-05T10:05:00+00:00") };
  assert.equal(matchesProxyPayReference(payment, reference), true);
  assert.equal(matchesProxyPayReference(payment, { ...reference, amount: "224.00" }), false);
  assert.equal(matchesProxyPayReference(payment, { ...reference, expiresAt: new Date("2026-12-05T09:59:00+00:00") }), false);
});
