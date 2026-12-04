# Base de dados e migrations

O schema MySQL está em `schema.prisma`. A primeira aplicação da base deve ser feita numa base nova de staging, nunca diretamente na base de produção existente.

1. Criar uma base MySQL exclusiva para staging.
2. Definir `DATABASE_URL` no ambiente seguro do Hostinger/CI.
3. Criar e rever a migration: `npx prisma migrate dev --name initial` (apenas local/staging).
4. Executar testes de registo, pesquisa e reserva.
5. Em produção, aplicar apenas migrations já revistas: `npm run db:migrate:deploy`.

Não colocar `DATABASE_URL` real em ficheiros versionados.
