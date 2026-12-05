import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { getOrder, paySandboxOrder, type DuffelOrder } from "@/modules/flights/duffel";
import { createProxyPaySandboxClient, matchesProxyPayReference, type ProxyPayPayment } from "./proxypay";

export const proxySandbox = "PROXYPAY_SANDBOX";
export const duffelSandbox = "DUFFEL_SANDBOX";
const cutoffMs = 5 * 60_000;
const configSchema = z.object({
  key: z.string().min(1),
  entity: z.coerce.number().int().min(1).max(99_999),
  eurRate: z.string().regex(/^\d{1,6}(?:\.\d{1,6})?$/).refine((value) => Number(value) > 0),
  origin: z.url(),
});

export function sandboxConfig() {
  if (!env.DUFFEL_ACCESS_TOKEN?.startsWith("duffel_test_") || process.env.PROXYPAY_SANDBOX_ENABLED !== "true") return null;
  const config = configSchema.safeParse({
    key: process.env.PROXYPAY_SANDBOX_API_KEY,
    entity: process.env.PROXYPAY_SANDBOX_ENTITY,
    eurRate: process.env.PROXYPAY_SANDBOX_KZ_PER_EUR,
    origin: env.NEXT_PUBLIC_APP_URL,
  });
  return config.success ? config.data : null;
}

type SandboxConfig = NonNullable<ReturnType<typeof sandboxConfig>>;

export function referenceDeadline(orderDeadline: Date | null) {
  return orderDeadline ? new Date(orderDeadline.getTime() - cutoffMs) : null;
}

async function holdFor(bookingId: string) {
  return db.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
}

function canPay(order: DuffelOrder, now: number) {
  return order.live_mode === false && !order.cancelled_at && order.payment_status?.awaiting_payment === true
    && Date.parse(order.payment_status.payment_required_by ?? "") > now;
}

export async function prepareSandboxReference(bookingId: string, userId: string, config: SandboxConfig) {
  const booking = await holdFor(bookingId);
  if (!booking || booking.userId !== userId || booking.status !== "PENDING_PAYMENT" || !booking.providerOrderRef) return "unavailable";
  const expiry = referenceDeadline(booking.expiresAt);
  if (!expiry || expiry.getTime() <= Date.now()) return "expired";

  const order = await getOrder(booking.providerOrderRef);
  if (!canPay(order, expiry.getTime())) return "unavailable";
  if (order.total_currency !== "EUR" && order.total_currency !== "AOA") return "currency";

  const supplierAmount = new Prisma.Decimal(order.total_amount);
  const amount = order.total_currency === "EUR" ? supplierAmount.mul(config.eurRate).toDecimalPlaces(2) : supplierAmount;
  if (amount.lt("0.01") || amount.gt("99999999.99")) return "unavailable";

  const supplier = await db.payment.upsert({
    where: { idempotencyKey: `duffel:sandbox:${booking.id}` },
    create: { idempotencyKey: `duffel:sandbox:${booking.id}`, bookingId, provider: duffelSandbox, amount: supplierAmount, currency: order.total_currency },
    update: {},
  });
  if (!supplier.amount.eq(supplierAmount) || supplier.currency !== order.total_currency) return "price";
  const charge = await db.payment.upsert({
    where: { idempotencyKey: `proxypay:sandbox:${booking.id}` },
    create: { idempotencyKey: `proxypay:sandbox:${booking.id}`, bookingId, provider: proxySandbox, amount, currency: "AOA" },
    update: {},
  });
  if (charge.status !== "PENDING") return "unavailable";

  const client = createProxyPaySandboxClient(config.key);
  let referenceId = charge.providerRef;
  if (!referenceId) {
    const candidate = String(await client.allocateReference());
    await db.payment.updateMany({ where: { id: charge.id, providerRef: null }, data: { providerRef: candidate } });
    referenceId = (await db.payment.findUniqueOrThrow({ where: { id: charge.id }, select: { providerRef: true } })).providerRef;
  }
  if (!referenceId) throw new Error("Referência de teste indisponível.");
  const registered = await db.auditLog.findFirst({
    where: { entity: "Payment", entityId: charge.id, action: "PROXYPAY_SANDBOX_REFERENCE_CREATED" },
    select: { id: true },
  });
  if (registered) return "ready";
  const callbackUrl = new URL("/api/payments/proxypay?event=payment", config.origin).href;
  await client.registerReference({
    referenceId: Number(referenceId), bookingReference: booking.reference, amount: charge.amount.toFixed(2), expiresAt: expiry, callbackUrl,
  });

  await db.auditLog.create({ data: { userId, action: "PROXYPAY_SANDBOX_REFERENCE_CREATED", entity: "Payment", entityId: charge.id } });
  return "ready";
}

export async function acceptSandboxPayment(payment: ProxyPayPayment, config: SandboxConfig) {
  if (payment.entity !== config.entity) return "invalid";
  const charge = await db.payment.findUnique({
    where: { providerRef: String(payment.referenceId) },
    include: { booking: true },
  });
  if (!charge || charge.provider !== proxySandbox || charge.currency !== "AOA") return "unknown";
  if (!charge.amount.eq(payment.amount)) return "invalid";
  const expiresAt = referenceDeadline(charge.booking.expiresAt);
  if (!expiresAt) return "invalid";
  const inTime = matchesProxyPayReference(payment, { entity: config.entity, referenceId: payment.referenceId, amount: charge.amount.toFixed(2), expiresAt });

  const recorded = await db.$transaction(async (tx) => {
    const update = await tx.payment.updateMany({ where: { id: charge.id, status: "PENDING" }, data: { status: "PAID" } });
    if (!update.count) return false;
    if (inTime) {
      await tx.booking.updateMany({ where: { id: charge.bookingId, status: "PENDING_PAYMENT" }, data: { status: "PAID" } });
    }
    await tx.auditLog.create({ data: {
      action: inTime ? "PROXYPAY_SANDBOX_PAYMENT_RECEIVED" : "PROXYPAY_SANDBOX_PAYMENT_LATE",
      entity: "Payment", entityId: charge.id,
      metadata: { providerPaymentId: payment.id, paidAt: payment.paidAt.toISOString() },
    } });
    return true;
  });

  if (!recorded) {
    const receipt = (await db.auditLog.findFirst({
      where: { entity: "Payment", entityId: charge.id, action: { in: ["PROXYPAY_SANDBOX_PAYMENT_RECEIVED", "PROXYPAY_SANDBOX_PAYMENT_LATE"] } },
      select: { metadata: true },
    }))?.metadata;
    if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) || receipt.providerPaymentId !== payment.id) return "invalid";
  }
  if (inTime) await reconcileSandboxBooking(charge.bookingId);
  return "accepted";
}

export async function reconcileSandboxBooking(bookingId: string) {
  const booking = await holdFor(bookingId);
  if (!booking?.providerOrderRef || !["PAID", "ISSUING"].includes(booking.status)) return;
  const charge = booking.payments.find((payment) => payment.provider === proxySandbox);
  const supplier = booking.payments.find((payment) => payment.provider === duffelSandbox);
  if (charge?.status !== "PAID" || !supplier) return;
  const order = await getOrder(booking.providerOrderRef);
  if (order.live_mode !== false || order.cancelled_at) return;
  if (order.documents?.some((document) => document.type === "electronic_ticket")) {
    await db.$transaction([
      db.payment.update({ where: { id: supplier.id }, data: { status: "PAID" } }),
      db.booking.updateMany({ where: { id: booking.id, status: { in: ["PAID", "ISSUING"] } }, data: { status: "ISSUED" } }),
    ]);
    return;
  }
  if (booking.status !== "PAID" || !canPay(order, Date.now()) || !supplier.amount.eq(order.total_amount) || supplier.currency !== order.total_currency) return;

  const claimed = await db.booking.updateMany({ where: { id: booking.id, status: "PAID" }, data: { status: "ISSUING" } });
  if (!claimed.count) return;
  try {
    const payment = await paySandboxOrder(order);
    await db.payment.update({ where: { id: supplier.id }, data: {
      providerRef: payment.id,
      status: payment.status === "succeeded" ? "PAID" : payment.status === "pending" ? "PENDING" : "FAILED",
    } });
    if (payment.status === "succeeded") await reconcileSandboxBooking(bookingId);
  } catch (error) {
    // A timeout may mean the debit succeeded. Refresh only reads the order.
    console.error("duffel-sandbox-payment", booking.reference, error instanceof Error ? error.name : "unknown");
  }
}
