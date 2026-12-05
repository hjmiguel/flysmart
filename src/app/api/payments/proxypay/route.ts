import { z } from "zod";
import { currentSession } from "@/lib/access";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";
import { readProxyPayPayment } from "@/modules/payments/proxypay";
import { acceptSandboxPayment, prepareSandboxReference, reconcileSandboxBooking, sandboxConfig } from "@/modules/payments/sandbox-checkout";

const formSchema = z.object({ bookingId: z.string().regex(/^[a-z0-9]{20,36}$/), action: z.enum(["reference", "refresh"]) });

export async function POST(request: Request) {
  const config = sandboxConfig();
  if (!config) return jsonError("Checkout de teste indisponível.", 404);
  if (new URL(request.url).searchParams.get("event") === "payment") {
    let payment;
    try {
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length > 16_384) return jsonError("Notificação demasiado longa.", 413);
      payment = readProxyPayPayment(bytes, request.headers.get("X-Signature"), config.key);
    } catch {
      return jsonError("Notificação ProxyPay inválida.", 400);
    }
    try {
      const result = await acceptSandboxPayment(payment, config);
      if (result === "unknown") return jsonError("Referência de teste desconhecida.", 404);
      if (result === "invalid") return jsonError("O pagamento não corresponde à referência.", 422);
      return new Response(null, { status: 204 });
    } catch (error) {
      console.error("proxypay-sandbox-webhook", error instanceof Error ? error.name : "unknown");
      return jsonError("A notificação ainda não foi processada.", 503);
    }
  }

  const session = await currentSession();
  if (!session) return jsonError("Inicie sessão para continuar.", 401);
  if (session.user.role !== "ADMIN" || request.headers.get("origin") !== new URL(config.origin).origin) {
    return jsonError("Sem permissão para usar o checkout de teste.", 403);
  }

  const form = await request.formData().catch(() => null);
  const parsed = formSchema.safeParse({ bookingId: form?.get("bookingId"), action: form?.get("action") });
  if (!parsed.success) return jsonError("Pedido inválido.");
  const { bookingId, action } = parsed.data;
  const redirectTo = new URL(`/booking/${bookingId}`, config.origin);
  try {
    if (action === "reference") {
      redirectTo.searchParams.set("payment", await prepareSandboxReference(bookingId, session.userId, config));
    } else {
      const ownBooking = await db.booking.findFirst({ where: { id: bookingId, userId: session.userId }, select: { id: true } });
      if (!ownBooking) return jsonError("Reserva indisponível.", 404);
      await reconcileSandboxBooking(bookingId);
    }
  } catch (error) {
    console.error("proxypay-sandbox-checkout", error instanceof Error ? error.name : "unknown");
    redirectTo.searchParams.set("payment", "retry");
  }
  return Response.redirect(redirectTo, 303);
}
