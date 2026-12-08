"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDownLeft, ArrowUpRight, Bell, BrainCircuit, CalendarDays,
  ChevronDown, CircleHelp, CreditCard, LayoutDashboard, Menu, Plus, RefreshCw,
  Settings, Sparkles, Target, TrendingUp, Wallet, X, MessageCircle, Send
} from "lucide-react";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

type Transaction = {
  id: number;
  description: string;
  amount: string;
  transaction_type: "income" | "expense";
  category: string;
  transaction_date: string;
};

type Dashboard = {
  month: string;
  income_total: string;
  expense_total: string;
  balance: string;
  transaction_count: number;
};

const money = (value: string | number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value));

const todayMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" })
    .format(new Date(`${value}T12:00:00`));

export default function Home() {
  const [month, setMonth] = useState(todayMonth());
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [token, setToken] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [userName, setUserName] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMessage, setAiMessage] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiMessages, setAiMessages] = useState<{ role: "assistant" | "user"; content: string }[]>([{ role: "assistant", content: "Olá! Sou o NEXO. Posso analisar suas receitas, despesas e movimentações para ajudar você a entender melhor seu dinheiro. O que gostaria de saber?" }]);
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [form, setForm] = useState({
    description: "", amount: "", transaction_type: "expense",
    category: "Alimentação", transaction_date: new Date().toISOString().slice(0, 10)
  });

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setTheme(media.matches ? "dark" : "light");
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const savedToken = window.localStorage.getItem("nexo_access_token") || "";
    setToken(savedToken);
    setAuthReady(true);
  }, []);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const [dashboardResponse, transactionsResponse] = await Promise.all([
        fetch(`${API}/api/dashboard?month=${month}`, { cache: "no-store", headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API}/api/transactions?month=${month}&limit=100`, { cache: "no-store", headers: { Authorization: `Bearer ${token}` } })
      ]);
      if (dashboardResponse.status === 401 || transactionsResponse.status === 401) {
        logout();
        throw new Error("Sua sessão expirou. Entre novamente.");
      }
      if (!dashboardResponse.ok || !transactionsResponse.ok) {
        throw new Error("Não foi possível carregar os dados financeiros.");
      }
      setDashboard(await dashboardResponse.json());
      setTransactions(await transactionsResponse.json());
    } catch {
      setError("Não foi possível conectar à API. Verifique se o backend e o banco estão ativos.");
    } finally {
      setLoading(false);
    }
  }, [month, token]);

  useEffect(() => { if (authReady && token) void loadData(); }, [authReady, token, loadData]);

  const monthName = useMemo(() => {
    const [year, m] = month.split("-").map(Number);
    return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" })
      .format(new Date(year, m - 1, 1));
  }, [month]);

  async function sendAiMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = aiMessage.trim();
    if (!message || aiBusy) return;
    setAiMessage("");
    setAiError("");
    setAiMessages(current => [...current, { role: "user", content: message }]);
    setAiBusy(true);
    try {
      const response = await fetch(`${API}/api/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message, history: aiMessages.slice(-10) }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.detail || "Não foi possível conversar com o NEXO agora.");
      setAiMessages(current => [...current, { role: "assistant", content: body.answer }]);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Erro ao conectar com o assistente.");
    } finally {
      setAiBusy(false);
    }
  }

  async function submitTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch(`${API}/api/transactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, amount: form.amount.replace(",", ".") })
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.detail?.[0]?.msg || body?.detail || "Confira os dados informados.");
      }
      setShowForm(false);
      setForm({ description: "", amount: "", transaction_type: "expense", category: "Alimentação", transaction_date: new Date().toISOString().slice(0, 10) });
      await loadData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar movimentação.");
    }
  }

  function logout() {
    window.localStorage.removeItem("nexo_access_token");
    setToken("");
    setUserName("");
    setDashboard(null);
    setTransactions([]);
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    try {
      const endpoint = authMode === "register" ? "register" : "login";
      const payload = authMode === "register"
        ? authForm
        : { email: authForm.email, password: authForm.password };
      const response = await fetch(`${API}/api/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = body?.detail;
        throw new Error(Array.isArray(detail) ? detail.map((item: { msg?: string }) => item.msg).join(" ") : detail || "Não foi possível autenticar.");
      }
      window.localStorage.setItem("nexo_access_token", body.access_token);
      setToken(body.access_token);
      setUserName(body.user.name);
      setAuthForm({ name: "", email: "", password: "" });
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Erro ao conectar com o servidor.");
    } finally {
      setAuthBusy(false);
    }
  }

  useEffect(() => {
    if (!token || userName) return;
    fetch(`${API}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async response => {
        if (!response.ok) throw new Error("Sessão expirada");
        const user = await response.json();
        setUserName(user.name);
      })
      .catch(() => logout());
  }, [token, userName]);

  const navItems = [
    { label: "Visão geral", icon: LayoutDashboard, active: true },
    { label: "Movimentações", icon: Activity },
    { label: "Contas", icon: Wallet },
    { label: "Cartões", icon: CreditCard },
    { label: "Planejamento", icon: TrendingUp },
    { label: "Metas", icon: Target },
    { label: "Calendário", icon: CalendarDays },
    { label: "Meu agente IA", icon: BrainCircuit },
  ];

  if (!authReady) return <main className="auth-shell"><div className="auth-card">Carregando NEXO...</div></main>;

  if (!token) return (
    <main className="auth-shell" data-theme={theme}>
      <form className="auth-card" onSubmit={submitAuth}>
        <div className="auth-brand"><div className="brand-mark"><BrainCircuit size={24}/></div><div><strong>NEXO</strong><span>FINANCE AI</span></div></div>
        <span className="eyebrow">SEU CENTRO FINANCEIRO</span>
        <h1>{authMode === "login" ? "Bem-vindo de volta" : "Crie sua conta"}</h1>
        <p>{authMode === "login" ? "Entre para acessar seu espaço financeiro seguro." : "Comece a organizar sua vida financeira em um só lugar."}</p>
        {authMode === "register" && <><label className="field-label" htmlFor="auth-name">Nome</label><input id="auth-name" autoComplete="name" required minLength={2} maxLength={100} value={authForm.name} onChange={e => setAuthForm({...authForm, name: e.target.value})} placeholder="Seu nome"/></>}
        <label className="field-label" htmlFor="auth-email">E-mail</label>
        <input id="auth-email" type="email" autoComplete="email" required value={authForm.email} onChange={e => setAuthForm({...authForm, email: e.target.value})} placeholder="voce@exemplo.com"/>
        <label className="field-label" htmlFor="auth-password">Senha</label>
        <input id="auth-password" type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} required minLength={authMode === "register" ? 4 : 1} maxLength={128} value={authForm.password} onChange={e => setAuthForm({...authForm, password: e.target.value})} placeholder={authMode === "register" ? "Mínimo de 4 caracteres" : "Sua senha"}/>
        {authError && <div className="error-banner" role="alert">{authError}</div>}
        <button className="primary-button auth-submit" type="submit" disabled={authBusy}>{authBusy ? "Aguarde..." : authMode === "login" ? "Entrar" : "Criar minha conta"}</button>
        <button className="auth-toggle" type="button" onClick={() => {setAuthMode(authMode === "login" ? "register" : "login"); setAuthError("");}}>{authMode === "login" ? "Ainda não tem conta? Criar cadastro" : "Já tem uma conta? Fazer login"}</button>
        <small className="auth-note">Sua senha é armazenada com hash seguro. Nunca compartilhe sua senha.</small>
      </form>
    </main>
  );

  return (
    <main className="app-shell" data-theme={theme}>
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><BrainCircuit size={23} /></div>
          <div><strong>NEXO</strong><span>FINANCE AI</span></div>
          <button className="icon-button mobile-close" onClick={() => setMobileMenu(false)} aria-label="Fechar menu"><X size={19}/></button>
        </div>
        <div className="workspace-label">MENU PRINCIPAL</div>
        <nav className="nav-list">
          {navItems.map(({ label, icon: Icon, active }) => (
            <button key={label} className={`nav-item ${active ? "active" : ""}`} onClick={() => { if (label === "Meu agente IA") setAiOpen(true); else if (label !== "Visão geral") setError(`${label}: módulo previsto para uma próxima etapa.`); }}>
              <Icon size={18}/><span>{label}</span>{label === "Meu agente IA" && <span className="nav-new">IA</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><CircleHelp size={18}/><div><strong>Precisa de ajuda?</strong><span>Central de suporte</span></div></div>
          <button className="nav-item"><Settings size={18}/><span>Configurações</span></button>
          <div className="profile"><div className="avatar">{(userName || "N").slice(0,1).toUpperCase()}</div><div><strong>{userName || "Minha conta"}</strong><span>Conta pessoal</span></div><button className="logout-button" onClick={logout}>Sair</button></div>
        </div>
      </aside>

      {mobileMenu && <button className="scrim" aria-label="Fechar menu" onClick={() => setMobileMenu(false)} />}

      <section className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu-button" onClick={() => setMobileMenu(true)} aria-label="Abrir menu"><Menu/></button>
          <div className="breadcrumb">NEXO <span>/</span> Visão geral</div>
          <div className="top-actions">
            <span className="status"><i/> Sistema operacional</span>
            <button className="icon-button" aria-label="Notificações"><Bell size={19}/></button>
            <div className="top-avatar">{(userName || "N").slice(0,1).toUpperCase()}</div>
          </div>
        </header>

        <div className="content">
          <div className="welcome-row">
            <div><div className="eyebrow">SEU CENTRO FINANCEIRO</div><h1>Visão geral</h1><p>Acompanhe sua vida financeira em um só lugar.</p></div>
            <div className="header-buttons">
              <label className="month-picker"><CalendarDays size={16}/><input type="month" value={month} onChange={e => setMonth(e.target.value)} aria-label="Selecionar mês"/></label>
              <button className="primary-button" onClick={() => setShowForm(true)}><Plus size={17}/> Nova movimentação</button>
            </div>
          </div>

          {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError("")}>Fechar</button></div>}

          <div className="section-heading"><div><h2>Resumo financeiro</h2><span>Visão de {monthName}</span></div><button className="subtle-button" onClick={() => void loadData()}><RefreshCw size={15}/> Atualizar</button></div>

          <div className="stats-grid">
            <article className="stat-card balance-card"><div className="stat-top"><span>Saldo do mês</span><div className="stat-icon green"><Wallet size={19}/></div></div><strong>{loading ? "Carregando..." : money(dashboard?.balance || 0)}</strong><small>Receitas menos despesas</small><div className="card-decoration"><TrendingUp size={74}/></div></article>
            <article className="stat-card"><div className="stat-top"><span>Receitas</span><div className="stat-icon mint"><ArrowDownLeft size={19}/></div></div><strong>{loading ? "—" : money(dashboard?.income_total || 0)}</strong><small>Entradas no período</small></article>
            <article className="stat-card"><div className="stat-top"><span>Despesas</span><div className="stat-icon rose"><ArrowUpRight size={19}/></div></div><strong>{loading ? "—" : money(dashboard?.expense_total || 0)}</strong><small>Saídas no período</small></article>
            <article className="stat-card"><div className="stat-top"><span>Movimentações</span><div className="stat-icon blue"><Activity size={19}/></div></div><strong>{loading ? "—" : dashboard?.transaction_count ?? 0}</strong><small>Registros no período</small></article>
          </div>

          <div className="section-heading transaction-heading"><div><h2>Movimentações recentes</h2><span>Entradas e saídas do período selecionado</span></div><span className="count-pill">{transactions.length} registros</span></div>
          <section className="table-card">
            <div className="table-header"><div>DESCRIÇÃO</div><div>CATEGORIA</div><div>DATA</div><div>VALOR</div></div>
            {loading ? <div className="empty-state">Carregando movimentações...</div> : transactions.length === 0 ? (
              <div className="empty-state"><div className="empty-icon"><Wallet size={25}/></div><strong>Nenhuma movimentação ainda</strong><span>Adicione sua primeira receita ou despesa para começar.</span><button className="primary-button" onClick={() => setShowForm(true)}><Plus size={16}/> Adicionar movimentação</button></div>
            ) : transactions.map(t => (
              <div className="transaction-row" key={t.id}>
                <div className="transaction-description"><div className={`transaction-icon ${t.transaction_type}`} >{t.transaction_type === "income" ? <ArrowDownLeft size={17}/> : <ArrowUpRight size={17}/>}</div><strong>{t.description}</strong></div>
                <div><span className="category-pill">{t.category}</span></div>
                <div className="date-cell">{dateLabel(t.transaction_date)}</div>
                <div className={`amount-cell ${t.transaction_type}`}>{t.transaction_type === "income" ? "+" : "−"} {money(t.amount)}</div>
              </div>
            ))}
          </section>

          <section className="ai-insight">
            <div className="ai-orb"><Sparkles size={21}/></div>
            <div><span className="insight-label">NEXO INTELLIGENCE</span><h3>Seu assistente financeiro está disponível.</h3><p>Converse com o NEXO para analisar suas movimentações, entender seus gastos e planejar oportunidades de economia.</p></div>
            <button className="ai-launch" onClick={() => setAiOpen(true)}>Conversar com o NEXO <MessageCircle size={15}/></button>
          </section>
          <footer>© {new Date().getFullYear()} NEXO FINANCE AI <span>•</span> Sua vida financeira, em perspectiva.</footer>
        </div>
      </section>

      {aiOpen && <div className="ai-chat-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setAiOpen(false); }}>
        <section className="ai-chat" role="dialog" aria-modal="true" aria-label="Assistente financeiro NEXO">
          <header className="ai-chat-header"><div className="ai-orb"><BrainCircuit size={20}/></div><div><strong>NEXO AI</strong><span>Assistente financeiro • somente leitura</span></div><button className="icon-button" onClick={() => setAiOpen(false)} aria-label="Fechar assistente"><X/></button></header>
          <div className="ai-chat-messages">
            {aiMessages.map((item, index) => <div key={index} className={`ai-bubble ${item.role}`}>{item.content}</div>)}
            {aiBusy && <div className="ai-bubble assistant typing">Analisando seus dados...</div>}
          </div>
          {aiError && <div className="ai-chat-error" role="alert">{aiError}</div>}
          <form className="ai-chat-form" onSubmit={sendAiMessage}><input value={aiMessage} onChange={e => setAiMessage(e.target.value)} maxLength={3000} placeholder="Ex.: Quanto gastei com alimentação?" aria-label="Sua pergunta"/><button className="primary-button" type="submit" disabled={aiBusy || !aiMessage.trim()} aria-label="Enviar pergunta"><Send size={17}/></button></form>
          <p className="ai-chat-note">O NEXO usa somente seus dados financeiros para responder. Não executa pagamentos ou movimentações.</p>
        </section>
      </div>}

      {showForm && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowForm(false); }}>
        <form className="modal" onSubmit={submitTransaction}>
          <div className="modal-title"><div><span className="eyebrow">GESTÃO FINANCEIRA</span><h2>Nova movimentação</h2></div><button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Fechar"><X/></button></div>
          <label className="field-label">Tipo de movimentação</label>
          <div className="type-switch"><button type="button" className={form.transaction_type === "income" ? "selected income-select" : ""} onClick={() => setForm({...form, transaction_type: "income"})}>Receita</button><button type="button" className={form.transaction_type === "expense" ? "selected expense-select" : ""} onClick={() => setForm({...form, transaction_type: "expense"})}>Despesa</button></div>
          <label className="field-label" htmlFor="description">Descrição</label><input id="description" required maxLength={180} placeholder="Ex.: Salário, mercado..." value={form.description} onChange={e => setForm({...form, description: e.target.value})}/>
          <label className="field-label" htmlFor="amount">Valor (R$)</label><input id="amount" required inputMode="decimal" placeholder="0,00" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})}/>
          <div className="form-grid"><div><label className="field-label" htmlFor="category">Categoria</label><select id="category" value={form.category} onChange={e => setForm({...form, category: e.target.value})}>{(form.transaction_type === "income" ? ["Salário","Freelance","Investimentos","Vendas","Outros"] : ["Alimentação","Moradia","Transporte","Saúde","Educação","Lazer","Assinaturas","Contas","Outros"]).map(c => <option key={c}>{c}</option>)}</select></div><div><label className="field-label" htmlFor="date">Data</label><input id="date" type="date" required value={form.transaction_date} onChange={e => setForm({...form, transaction_date: e.target.value})}/></div></div>
          <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancelar</button><button className="primary-button" type="submit">Salvar movimentação</button></div>
        </form>
      </div>}
    </main>
  );
}
