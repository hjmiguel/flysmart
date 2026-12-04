# FlySmart

Reconstrução limpa da plataforma FlySmart para pesquisa, reserva, pagamento e emissão de voos.

## Base tecnológica

- Next.js 16, React 19 e TypeScript estrito
- Tailwind CSS
- Zod para validação
- MySQL e Prisma nas próximas etapas
- Duffel, pagamentos e WhatsApp apenas através do servidor

## Desenvolvimento local

1. Copiar `.env.example` para `.env.local`.
2. Preencher apenas as variáveis necessárias para o módulo em desenvolvimento. Nunca colocar segredos no Git.
3. Executar `npm install` e `npm run dev`.

Verificações disponíveis:

- `npm run lint`
- `npx tsc --noEmit`
- `npm run build`

O endpoint de monitorização inicial está em `GET /api/health`.

## Organização

Os módulos de negócio serão separados em `src/modules`. Consulte `src/modules/README.md` e os documentos de acompanhamento na pasta pai `/root/flysmart`.
