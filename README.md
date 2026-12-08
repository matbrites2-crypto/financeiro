# NEXO FINANCE AI

Fundação web-first do NEXO FINANCE AI: Next.js + TypeScript, FastAPI, SQLAlchemy e PostgreSQL.

## O que já funciona

- Dashboard financeiro mensal.
- Cadastro e listagem de receitas e despesas.
- Categorias.
- Cálculo de receitas, despesas e saldo a partir das movimentações.
- Interface responsiva com tema claro/escuro do sistema.
- API documentada automaticamente pelo FastAPI.

## Requisitos

- Docker Desktop com Docker Compose, ou:
  - Python 3.11+
  - Node.js 20+
  - PostgreSQL 16+

## Executar com Docker

Na pasta raiz do projeto:

```bash
docker compose up --build
```

Acesse:
- Frontend: http://localhost:3000
- API: http://localhost:8000
- Documentação interativa: http://localhost:8000/docs
- Health check: http://localhost:8000/health

Para parar:

```bash
docker compose down
```

Para apagar também o banco local de desenvolvimento:

```bash
docker compose down -v
```

**Atenção:** o comando acima apaga os dados locais do PostgreSQL.

## Executar sem Docker

### Backend

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
```

Configure `DATABASE_URL` para apontar para seu PostgreSQL. Exemplo:

```bash
# Windows PowerShell
$env:DATABASE_URL="postgresql+psycopg://nexo:nexo_dev_password@localhost:5432/nexo"
$env:CORS_ORIGINS="http://localhost:3000"
uvicorn app.main:app --reload
```

### Frontend

Em outro terminal:

```bash
cd frontend
npm install
```

Crie `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Execute:

```bash
npm run dev
```

## API inicial

- `GET /health`
- `GET /api/dashboard?month=2026-12`
- `GET /api/transactions?month=2026-12`
- `POST /api/transactions`

Exemplo de movimentação:

```json
{
  "description": "Salário",
  "amount": "5200.00",
  "transaction_type": "income",
  "category": "Salário",
  "transaction_date": "2026-12-05"
}
```

Valores são enviados como strings decimais para evitar perda de precisão no transporte JSON.

## Estrutura

```text
nexo-finance-ai/
├── backend/
│   ├── app/
│   │   ├── database.py
│   │   ├── main.py
│   │   ├── models.py
│   │   └── schemas.py
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── app/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── Dockerfile
│   └── package.json
└── docker-compose.yml
```

## Próximas etapas técnicas

1. Autenticação, usuários e isolamento de dados por usuário.
2. Contas financeiras e conciliação.
3. Cartões, faturas, dívidas e parcelamentos.
4. Orçamentos, metas e calendário.
5. Camada de IA com ferramentas restritas e trilha de auditoria.
6. Importação OFX/CSV e integrações autorizadas.

## Segurança e escopo

Este é um scaffold de desenvolvimento local, não uma aplicação pronta para produção. Ainda não possui autenticação, isolamento multiusuário, migrações Alembic, gestão de segredos de produção, backups ou integração bancária. Não use dados bancários reais nem exponha os serviços publicamente antes de implementar essas proteções.

A IA não deve receber acesso direto ao banco nem permissão irrestrita para movimentar dinheiro. Ações externas devem passar por validação de regras, autorização explícita e auditoria.


## Módulo 2 — cadastro, login e isolamento de dados

A versão 2 adiciona cadastro e login com senha armazenada em hash Argon2, tokens JWT com validade de 8 horas e separação das movimentações por usuário. A primeira conta criada no banco local recebe os lançamentos sem proprietário da versão 1, para preservar os dados de demonstração já cadastrados. Contas seguintes veem somente os próprios lançamentos.

### Atualizar uma instalação existente

1. Faça uma cópia de segurança antes de atualizar.
2. Substitua os arquivos pela versão 2 deste pacote, mantendo o volume Docker do PostgreSQL.
3. Na pasta do projeto, execute `docker compose down` e depois `docker compose up --build`. Não use `docker compose down -v`, pois isso apaga o banco local.
4. Abra `http://localhost:3000` e crie sua conta.

O backend cria a tabela de usuários e adiciona a coluna `user_id` às movimentações existentes. A senha nunca é armazenada em texto puro. O token fica no armazenamento local do navegador e é enviado no cabeçalho Authorization.

### Segurança antes de publicar

Este pacote é para desenvolvimento local. Antes de disponibilizar na internet: configure um `JWT_SECRET` longo, aleatório e privado no ambiente; use HTTPS; implemente recuperação de senha por e-mail, limitação de tentativas de login, política de privacidade, backups e migrações versionadas (Alembic); avalie armazenamento de sessão em cookie HttpOnly/Secure/SameSite. Não use a chave de desenvolvimento incluída no Compose em produção.


**Cadastro:** a senha deve ter no mínimo 4 caracteres (máximo de 128). Senhas curtas são menos seguras; prefira uma senha longa e exclusiva sempre que possível.

## Módulo 3 — assistente financeiro com IA

O módulo 3 adiciona o chat NEXO AI. O endpoint `POST /api/ai/chat` exige o JWT do usuário autenticado e consulta somente as movimentações pertencentes àquele usuário. O assistente recebe totais agregados por categoria dos últimos 365 dias e até 20 movimentações recentes. Ele é somente de leitura: não cadastra, altera, exclui, transfere nem paga valores.

### Configurar a API da OpenAI

1. Na pasta raiz do projeto, copie `.env.example` para `.env`.
2. Abra `.env` e substitua `coloque_sua_chave_aqui` pela sua chave da API da OpenAI.
3. Opcionalmente, altere `OPENAI_MODEL` para um modelo disponível na sua conta.
4. Salve o arquivo e execute `docker compose up --build`.
5. No NEXO, clique em **Meu agente IA** ou **Conversar com o NEXO**.

A chave fica no backend e não é enviada ao navegador. O uso da API pode gerar custos conforme a conta e o modelo escolhidos. Não publique o arquivo `.env`, não coloque a chave em `NEXT_PUBLIC_*` e não envie segredos em capturas de tela.

Sem `OPENAI_API_KEY`, o chat mostra uma mensagem explicando que falta configurar a integração. O restante do aplicativo continua funcionando normalmente.

O contexto enviado ao provedor contém dados financeiros necessários à pergunta, agregados e movimentações recentes da conta autenticada. Não envie informações que não deseja processar por um serviço externo. Antes de disponibilizar a aplicação a terceiros, implemente também limites de uso por conta, monitoramento de custos, política de privacidade e controles de retenção.
"# financeiro" 
