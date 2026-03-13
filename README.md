# AudioBook Library

Monorepo simples com:

- `frontend`: React + Vite + Tailwind + componentes no estilo `shadcn/ui`
- `backend`: NestJS + SQLite + JWT + leitura dos audiolivros no filesystem

## Estrutura

- `frontend/`
- `backend/`

## Regras da biblioteca

- A raiz dos audiolivros eh `/home/brunobraz/Músicas/`
- Cada diretório de primeiro nivel com arquivos de audio passa a ser um audiolivro
- Subpastas sao tratadas como secoes/partes desse audiolivro
- O backend grava progresso por faixa, conclusao do livro e classificacao por usuario no SQLite

## Rodando

Backend:

```bash
cd backend
npm install
npm run start:dev
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

## Enderecos padrao

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3200/api`

## Configuracao opcional do backend

- `AUDIOBOOKS_ROOT`
- `DATABASE_PATH`
- `JWT_SECRET`

## Configuracao opcional do frontend

- `VITE_API_URL` com padrao `http://localhost:3200/api`
