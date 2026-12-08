import os
from datetime import date, timedelta
from decimal import Decimal

import jwt
from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select, text, update
from openai import OpenAI
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import Base, engine, get_db
from .models import Transaction, User
from .schemas import (
    AuthRead, DashboardRead, LoginCreate, RegisterCreate, TransactionCreate,
    TransactionRead, UserRead,
)
from .security import create_access_token, decode_access_token, hash_password, verify_password

Base.metadata.create_all(bind=engine)
# Compatibilidade com o banco criado na versão 1: preserva as movimentações antigas,
# mas não as associa automaticamente a um novo usuário.
with engine.begin() as connection:
    connection.execute(text(
        "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id)"
    ))
    connection.execute(text(
        "CREATE INDEX IF NOT EXISTS ix_transactions_user_id ON transactions (user_id)"
    ))

app = FastAPI(
    title="NEXO FINANCE AI API",
    description="API de gestão financeira pessoal com autenticação.",
    version="0.2.0",
)

origins = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in origins],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

bearer = HTTPBearer(auto_error=False)


def current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Faça login para continuar.")
    try:
        user_id = decode_access_token(credentials.credentials)
    except (jwt.InvalidTokenError, ValueError, RuntimeError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sessão inválida ou expirada.")
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Usuário não encontrado.")
    return user


def month_bounds(month: str):
    try:
        year, month_number = map(int, month.split("-"))
        start = date(year, month_number, 1)
        end = date(year + (month_number == 12), 1 if month_number == 12 else month_number + 1, 1)
        return start, end
    except (ValueError, TypeError):
        raise HTTPException(status_code=422, detail="Informe o mês no formato AAAA-MM.")


@app.get("/health")
def health():
    return {"status": "ok", "service": "nexo-backend"}


@app.post("/api/auth/register", response_model=AuthRead, status_code=201)
def register(payload: RegisterCreate, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == payload.email)):
        raise HTTPException(status_code=409, detail="Este e-mail já está cadastrado.")
    is_first_user = db.scalar(select(func.count(User.id))) == 0
    user = User(name=payload.name, email=payload.email, password_hash=hash_password(payload.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Este e-mail já está cadastrado.")
    db.refresh(user)
    if is_first_user:
        # A primeira conta assume os lançamentos da versão local sem login.
        db.execute(update(Transaction).where(Transaction.user_id.is_(None)).values(user_id=user.id))
        db.commit()
    return AuthRead(access_token=create_access_token(user.id), user=UserRead.model_validate(user))


@app.post("/api/auth/login", response_model=AuthRead)
def login(payload: LoginCreate, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="E-mail ou senha incorretos.")
    return AuthRead(access_token=create_access_token(user.id), user=UserRead.model_validate(user))


@app.get("/api/auth/me", response_model=UserRead)
def me(user: User = Depends(current_user)):
    return user


@app.post("/api/transactions", response_model=TransactionRead, status_code=201)
def create_transaction(
    payload: TransactionCreate,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    transaction = Transaction(**payload.model_dump(), user_id=user.id)
    db.add(transaction)
    db.commit()
    db.refresh(transaction)
    return transaction


@app.get("/api/transactions", response_model=list[TransactionRead])
def list_transactions(
    month: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    query = select(Transaction).where(Transaction.user_id == user.id).order_by(
        Transaction.transaction_date.desc(), Transaction.id.desc()
    ).limit(limit)
    if month:
        start, end = month_bounds(month)
        query = query.where(Transaction.transaction_date >= start, Transaction.transaction_date < end)
    return db.scalars(query).all()


@app.get("/api/dashboard", response_model=DashboardRead)
def dashboard(
    month: str = Query(pattern=r"^\d{4}-\d{2}$"),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    start, end = month_bounds(month)
    rows = db.execute(
        select(
            Transaction.transaction_type,
            func.coalesce(func.sum(Transaction.amount), 0),
            func.count(Transaction.id),
        )
        .where(
            Transaction.user_id == user.id,
            Transaction.transaction_date >= start,
            Transaction.transaction_date < end,
        )
        .group_by(Transaction.transaction_type)
    ).all()

    income = Decimal("0.00")
    expense = Decimal("0.00")
    count = 0
    for transaction_type, total, row_count in rows:
        count += row_count
        if transaction_type == "income":
            income = Decimal(total)
        elif transaction_type == "expense":
            expense = Decimal(total)

    return DashboardRead(
        month=month,
        income_total=income,
        expense_total=expense,
        balance=income - expense,
        transaction_count=count,
    )


@app.post("/api/ai/chat")
def ai_chat(
    payload: dict,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Assistente somente de leitura: responde usando dados do usuário autenticado."""
    question = payload.get("message") if isinstance(payload, dict) else None
    if not isinstance(question, str) or not question.strip():
        raise HTTPException(status_code=422, detail="Escreva uma pergunta para o NEXO.")
    question = question.strip()
    if len(question) > 3000:
        raise HTTPException(status_code=422, detail="A pergunta deve ter até 3.000 caracteres.")

    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="A integração de IA ainda não foi configurada. Adicione OPENAI_API_KEY no arquivo .env e reinicie o Docker.",
        )

    since = date.today() - timedelta(days=365)
    category_rows = db.execute(
        select(Transaction.transaction_type, Transaction.category, func.sum(Transaction.amount), func.count(Transaction.id))
        .where(Transaction.user_id == user.id, Transaction.transaction_date >= since)
        .group_by(Transaction.transaction_type, Transaction.category)
        .order_by(func.sum(Transaction.amount).desc())
    ).all()
    recent_rows = db.scalars(
        select(Transaction).where(Transaction.user_id == user.id)
        .order_by(Transaction.transaction_date.desc(), Transaction.id.desc()).limit(20)
    ).all()
    income = sum((Decimal(str(total)) for kind, _, total, _ in category_rows if kind == "income"), Decimal("0.00"))
    expense = sum((Decimal(str(total)) for kind, _, total, _ in category_rows if kind == "expense"), Decimal("0.00"))
    category_summary = [
        {"tipo": "receita" if kind == "income" else "despesa", "categoria": category,
         "total_brl": str(Decimal(str(total)).quantize(Decimal("0.01"))), "quantidade": count}
        for kind, category, total, count in category_rows
    ]
    recent_summary = [
        {"data": item.transaction_date.isoformat(), "descricao": item.description,
         "tipo": "receita" if item.transaction_type == "income" else "despesa",
         "categoria": item.category, "valor_brl": str(item.amount)}
        for item in recent_rows
    ]
    context = {
        "periodo_agregado": f"últimos 365 dias a partir de {since.isoformat()}",
        "receitas_total_brl": str(income.quantize(Decimal("0.01"))),
        "despesas_total_brl": str(expense.quantize(Decimal("0.01"))),
        "saldo_periodo_brl": str((income - expense).quantize(Decimal("0.01"))),
        "totais_por_categoria": category_summary,
        "ultimas_20_movimentacoes": recent_summary,
    }
    system_prompt = (
        "Você é o NEXO, assistente de educação e organização financeira pessoal. "
        "Responda sempre em português brasileiro, de forma clara, acolhedora e objetiva. "
        "Use apenas os dados financeiros fornecidos no contexto; não invente valores nem suponha informações ausentes. "
        "Os totais por categoria cobrem os últimos 365 dias; as movimentações são apenas as 20 mais recentes. "
        "Explique limitações temporais quando relevantes. Dê sugestões prudentes, sem prometer retornos ou tratar-se como consultor financeiro. "
        "Nunca solicite senha, código de autenticação ou dados completos de cartão. "
        "Você é somente leitura: não cadastre, altere, exclua, transfira ou pague nada. "
        "Se perguntarem por uma ação, explique que ela precisa ser feita pelo próprio usuário no aplicativo."
    )
    history = payload.get("history", []) if isinstance(payload, dict) else []
    if not isinstance(history, list):
        history = []
    safe_history = []
    for item in history[-10:]:
        if (
            isinstance(item, dict)
            and item.get("role") in ("user", "assistant")
            and isinstance(item.get("content"), str)
        ):
            safe_history.append({"role": item["role"], "content": item["content"][:3000]})

    try:
        client = OpenAI(api_key=api_key)
        completion = client.chat.completions.create(
            model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "system", "content": "Dados financeiros autorizados deste usuário (JSON): " + __import__("json").dumps(context, ensure_ascii=False)},
                *safe_history,
                {"role": "user", "content": question},
            ],
            temperature=0.3,
            max_tokens=700,
        )
        answer = completion.choices[0].message.content
        if not answer:
            raise RuntimeError("A IA retornou uma resposta vazia.")
        return {"answer": answer}
    except Exception as exc:
        # Não expõe detalhes internos, chaves ou mensagens do provedor ao navegador.
        print(f"NEXO AI provider error: {type(exc).__name__}")
        raise HTTPException(status_code=502, detail="Não foi possível obter uma resposta da IA agora. Verifique a chave da API e tente novamente.")
