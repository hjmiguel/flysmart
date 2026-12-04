# Módulos de domínio

O código de negócio será separado por domínio, sem dependências diretas entre a interface e fornecedores externos.

- `auth`: contas, sessões, funções e permissões.
- `flights`: pesquisa, normalização de ofertas e integração Duffel apenas no servidor.
- `bookings`: dados do viajante, estado de reserva e emissão.
- `payments`: intenções, webhooks, reconciliação e idempotência.
- `crm`: contactos, funil comercial, tarefas e auditoria.
- `notifications`: outbox, WhatsApp, email e reenvios seguros.
