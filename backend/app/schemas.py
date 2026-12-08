from datetime import date, datetime
from decimal import Decimal
from typing import Literal
import re
from pydantic import BaseModel, ConfigDict, Field, field_validator


class RegisterCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=4, max_length=128)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Informe seu nome.")
        return value

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("Informe um e-mail válido.")
        return value


class LoginCreate(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def clean_email(cls, value: str) -> str:
        return value.strip().lower()


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: str


class AuthRead(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserRead


class TransactionCreate(BaseModel):
    description: str = Field(min_length=1, max_length=180)
    amount: Decimal = Field(gt=0, max_digits=18, decimal_places=2)
    transaction_type: Literal["income", "expense"]
    category: str = Field(default="Outros", min_length=1, max_length=80)
    transaction_date: date
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("description", "category")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Este campo não pode ficar vazio.")
        return cleaned


class TransactionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    description: str
    amount: Decimal
    transaction_type: str
    category: str
    transaction_date: date
    notes: str | None
    created_at: datetime


class DashboardRead(BaseModel):
    month: str
    income_total: Decimal
    expense_total: Decimal
    balance: Decimal
    transaction_count: int
