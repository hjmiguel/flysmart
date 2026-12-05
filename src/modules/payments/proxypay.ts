import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const sandboxUrl = "https://api.sandbox.proxypay.co.ao";
const version = "application/vnd.proxypay.v2+json";
const referenceIdSchema = z.number().int().positive().max(999_999_999);
const entitySchema = z.number().int().positive().max(99_999);

const amountSchema = z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0);
const paymentSchema = z.object({
  id: z.number().int().positive().max(999_999_999_999),
  entity_id: entitySchema,
  reference_id: referenceIdSchema,
  amount: amountSchema,
  datetime: z.iso.datetime({ offset: true }),
});

export type ProxyPayPayment = {
  id: string;
  entity: number;
  referenceId: number;
  amount: string;
  paidAt: Date;
};

export class ProxyPayError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`A ProxyPay respondeu com HTTP ${status}.`);
    this.status = status;
  }
}

/**
 * Reserve a reference ID, persist it, then register it with a fixed amount.
 * A retry can subsequently repeat PUT using the same reference ID.
 */
export function createProxyPaySandboxClient(apiKey: string, request: typeof fetch = fetch) {
  if (!apiKey.trim()) throw new Error("A chave da ProxyPay Sandbox é obrigatória.");

  async function send(path: string, method: "POST" | "PUT", body?: object) {
    const response = await request(`${sandboxUrl}${path}`, {
      method,
      headers: {
        Accept: version,
        Authorization: `Token ${apiKey}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new ProxyPayError(response.status);
    return response;
  }

  return {
    async allocateReference() {
      const response = await send("/reference_ids", "POST");
      const result = referenceIdSchema.safeParse(await response.json());
      if (!result.success) throw new Error("A ProxyPay devolveu uma referência inválida.");
      return result.data;
    },

    async registerReference(input: { referenceId: number; bookingReference: string; amount: string; expiresAt: Date; callbackUrl?: string }) {
      const referenceId = referenceIdSchema.parse(input.referenceId);
      const amount = amountSchema.parse(input.amount);
      if (!(input.expiresAt.getTime() > Date.now())) throw new Error("O prazo da referência já terminou.");
      const response = await send(`/references/${referenceId}`, "PUT", {
        amount: formatAmount(amount),
        end_datetime: input.expiresAt.toISOString(),
        custom_fields: {
          flysmart_reference: input.bookingReference,
          ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
        },
      });
      if (response.status !== 204) throw new Error("A ProxyPay não confirmou o registo da referência.");
    },
  };
}

export function readProxyPayPayment(rawBody: Uint8Array, signature: string | null, apiKey: string): ProxyPayPayment {
  if (!apiKey.trim() || !signature || !/^[0-9a-f]{64}$/.test(signature)) throw new Error("Assinatura ProxyPay inválida.");
  const expected = createHmac("sha256", apiKey).update(rawBody).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) throw new Error("Assinatura ProxyPay inválida.");
  const payment = paymentSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(rawBody)));
  return {
    id: String(payment.id),
    entity: payment.entity_id,
    referenceId: payment.reference_id,
    amount: formatAmount(payment.amount),
    paidAt: new Date(payment.datetime),
  };
}

export function matchesProxyPayReference(
  payment: ProxyPayPayment,
  reference: { entity: number; referenceId: number; amount: string; expiresAt: Date },
) {
  return payment.entity === reference.entity
    && payment.referenceId === reference.referenceId
    && payment.amount === formatAmount(amountSchema.parse(reference.amount))
    && payment.paidAt.getTime() <= reference.expiresAt.getTime();
}

function formatAmount(amount: string) {
  const [whole, fraction = ""] = amount.split(".");
  return `${BigInt(whole)}.${fraction.padEnd(2, "0")}`;
}
