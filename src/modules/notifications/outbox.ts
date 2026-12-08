import "server-only";
import { db } from "@/lib/db";

export async function queueWelcomeMessages(input: { email: string; phone?: string | null; firstName: string }) {
  const messages: Array<{ channel: "EMAIL" | "WHATSAPP"; recipient: string; template: string; payload: { firstName: string } }> = [{ channel: "EMAIL", recipient: input.email, template: "welcome", payload: { firstName: input.firstName } }];
  if (input.phone) messages.push({ channel: "WHATSAPP" as const, recipient: input.phone, template: "welcome", payload: { firstName: input.firstName } });
  await db.outboxMessage.createMany({ data: messages });
}

export async function queueBookingMessage(input: { email: string; phone: string; reference: string; paymentMethod?: string }) {
  const paymentMethod = input.paymentMethod === "MULTICAIXA_EXPRESS" ? "Multicaixa Express" : "Viaja Já, Pague Já, Depois";
  const template = input.paymentMethod === "MULTICAIXA_EXPRESS" ? "multicaixa_reference_pending" : "viaja_ja_review";
  await db.outboxMessage.createMany({ data: [
    { channel: "EMAIL", recipient: input.email, template, payload: { reference: input.reference, paymentMethod } },
    { channel: "WHATSAPP", recipient: input.phone, template, payload: { reference: input.reference, paymentMethod } },
  ] });
}
