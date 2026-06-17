import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  CalendarCheck, Scissors, Users, DollarSign, Sparkles, Check, ArrowRight,
  UserCog, Globe, BarChart3, Brain, Store,
  Notebook, UserX, Percent, LineChart, CalendarX, MessageSquareWarning,
  Zap, Star, Clock, Menu,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { getPublicPlans } from "@/lib/plans.functions";
import { brandLogo } from "@/lib/brand";
import { buildPageMeta, SITE_NAME, SITE_TAGLINE, SALES_WHATSAPP } from "@/lib/site-meta";
import { buildPlanFeatureLines, normalizeAppPlan, type AppPlan } from "@/lib/plans.shared";
import { WhatsAppFloat } from "@/components/whatsapp-float";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: buildPageMeta({
      title: `${SITE_NAME} — ${SITE_TAGLINE}`,
      description: `${SITE_NAME}: o único sistema para barbearias com IA que identifica clientes inativos e ajuda você a faturar mais. Agenda, WhatsApp, financeiro e comissões. 15 dias grátis.`,
      path: "/",
    }),
  }),
  loader: async () => {
    const plans = await getPublicPlans();
    return { plans };
  },
  component: LandingPage,
});

type Plan = AppPlan & { featureLines: string[] };

const BRAND = "#1B3A4B";

const MODULES = [
  { icon: CalendarCheck, title: "Agenda online", desc: "Calendário semanal visual com agendamentos coloridos por profissional. Reagende com drag-and-drop." },
  { icon: UserCog, title: "Profissionais", desc: "Cadastre barbeiros com foto, especialidade, horários e veja a agenda individual de cada um." },
  { icon: Percent, title: "Comissões automáticas", desc: "Comissão fixa ou percentual por serviço. Calcule tudo no fim do mês sem planilha." },
  { icon: Users, title: "Clientes recorrentes", desc: "Histórico completo, tags VIP/recorrente/novo e timeline de atendimentos." },
  { icon: Store, title: "Vitrine de serviços", desc: "Catálogo organizado por categoria com preços, duração e destaques." },
  { icon: DollarSign, title: "Financeiro integrado", desc: "Entradas e saídas conectadas aos atendimentos. Faturamento em tempo real." },
  { icon: BarChart3, title: "Relatórios", desc: "Faturamento, ocupação, ticket médio, ranking de profissionais e serviços." },
  { icon: Brain, title: "AI Growth", desc: "IA identifica clientes inativos, horários vazios e oportunidades de receita." },
  { icon: Globe, title: "Booking público", desc: "Link único da barbearia. Cliente agenda 24/7 sem precisar baixar nada." },
];

const PAINS = [
  { icon: Notebook, title: "Agenda em caderninho", desc: "Cliente liga e você não acha o horário. Rabiscos e cancelamentos perdidos." },
  { icon: UserX, title: "Cliente que não volta", desc: "Sem histórico, você esquece de chamar quem está sumido há 60 dias." },
  { icon: Percent, title: "Comissão confusa", desc: "Fim de mês vira planilha cheia de erro pra calcular o que pagar pra cada barbeiro." },
  { icon: LineChart, title: "Sem dados de desempenho", desc: "Você não sabe qual serviço dá mais lucro nem qual profissional fatura mais." },
  { icon: CalendarX, title: "Sem agendamento online", desc: "Cliente quer marcar de noite, você só atende de dia. Perde a venda." },
  { icon: MessageSquareWarning, title: "WhatsApp lotado", desc: "Cliente confirmando, perguntando preço, marcando, cancelando — tudo manual." },
];

const STATS = [
  { value: "2.400+", label: "Barbearias ativas" },
  { value: "180k+", label: "Agendamentos/mês" },
  { value: "98%", label: "Taxa de retenção" },
  { value: "4.9★", label: "Avaliação média" },
];

const STEPS = [
  { n: "01", title: "Cadastre sua barbearia", desc: "Configure nome, logo, serviços e profissionais em minutos." },
  { n: "02", title: "Personalize seu link", desc: "Seu link público em /agendar/suabarbearia para divulgar." },
  { n: "03", title: "Clientes agendam online", desc: "Sem ligação, sem app. Cliente acessa, escolhe e agenda." },
  { n: "04", title: "Gerencie e cresça", desc: "Painel completo com IA orientando próximos passos." },
];


const AI_CHECKS = [
  "Detecção de clientes inativos",
  "Análise de horários fracos",
  "Mensagens prontas para reativação",
  "Insights de serviços com baixa demanda",
];

const FALLBACK_PLANS: Plan[] = [
  { id: "starter", nome: "Starter", descricao: "Para barbearias que estão começando", valor_mensal: 97, valor_anual: 970, checkout_url_mensal: "", checkout_url_anual: "", recursos: "Agenda online\nLink público\nGestão de clientes\nFinanceiro básico", max_profissionais: 2, max_servicos: 10, max_usuarios_equipe: 2, features: { ai_growth: false, whatsapp: false, relatorios_avancados: false, multi_unidade: false, white_label: false } },
  { id: "pro", nome: "Pro", descricao: "Para barbearias em crescimento", valor_mensal: 197, valor_anual: 1970, checkout_url_mensal: "", checkout_url_anual: "", recursos: "Tudo do Starter\nAI Growth Engine\nRelatórios avançados\nSuporte prioritário", max_profissionais: 8, max_servicos: 50, max_usuarios_equipe: 5, features: { ai_growth: false, whatsapp: true, relatorios_avancados: true, multi_unidade: false, white_label: false } },
  { id: "enterprise", nome: "Enterprise", descricao: "Para redes e estúdios premium", valor_mensal: 397, valor_anual: 3970, checkout_url_mensal: "", checkout_url_anual: "", recursos: "Tudo do Pro\nWhite-label total\nMulti-unidade\nOnboarding dedicado", max_profissionais: 0, max_servicos: 0, max_usuarios_equipe: 0, features: { ai_growth: true, whatsapp: true, relatorios_avancados: true, multi_unidade: true, white_label: true } },
].map((p) => ({ ...p, featureLines: buildPlanFeatureLines(p) }));

function LandingPage() {
  const loaderData = Route.useLoaderData();
  const dbPlans = loaderData.plans;
  const plans: Plan[] = dbPlans && dbPlans.length > 0
    ? dbPlans.map((p: unknown) => {
        const plan = normalizeAppPlan(p);
        return { ...plan, featureLines: buildPlanFeatureLines(plan) };
      })
    : FALLBACK_PLANS;
  const [billing, setBilling] = useState<"mensal" | "anual">("mensal");
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="min-h-screen bg-[#F8F7F3] text-[#1B1C1E]">
      <header className="border-b border-black/5 bg-white/90 backdrop-blur sticky top-0 z-10 safe-area-top">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center min-w-0 shrink">
            <img src={brandLogo} alt="Barb Zap" className="h-10 sm:h-11 w-auto max-w-[180px] object-contain" />
          </Link>
          <nav className="hidden md:flex items-center gap-2">
            <Link to="/demo/dashboard"><Button variant="ghost" size="sm">Ver demo</Button></Link>
            <Link to="/entrar"><Button variant="ghost" size="sm">Entrar</Button></Link>
            <Link to="/entrar" search={{ tab: "signup" }}>
              <Button size="sm" className="text-white" style={{ backgroundColor: BRAND }}>Começar grátis</Button>
            </Link>
          </nav>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="md:hidden shrink-0"
            onClick={() => setMenuOpen(true)}
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
          </Button>
        </div>
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="right" className="w-[min(100vw,20rem)]">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <nav className="mt-8 flex flex-col gap-2">
              <Link to="/demo/dashboard" onClick={() => setMenuOpen(false)}>
                <Button variant="outline" className="w-full justify-start">Ver demo</Button>
              </Link>
              <Link to="/entrar" onClick={() => setMenuOpen(false)}>
                <Button variant="outline" className="w-full justify-start">Entrar</Button>
              </Link>
              <Link to="/entrar" search={{ tab: "signup" }} onClick={() => setMenuOpen(false)}>
                <Button className="w-full text-white" style={{ backgroundColor: BRAND }}>Começar grátis</Button>
              </Link>
            </nav>
          </SheetContent>
        </Sheet>
      </header>

      {/* HERO */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 text-center">
        <img
          src={brandLogo}
          alt="Barb Zap"
          className="h-24 sm:h-32 w-auto mx-auto mb-8 object-contain"
        />
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium mb-6" style={{ backgroundColor: BRAND + "1A", color: BRAND }}>
          <Sparkles className="w-3 h-3" /> 15 dias grátis, sem cartão de crédito
        </div>
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight max-w-4xl mx-auto leading-tight" style={{ color: BRAND }}>
          O único sistema para barbearias com IA que identifica clientes inativos e ajuda você a faturar mais.
        </h1>
        <p className="mt-4 sm:mt-6 text-base sm:text-lg text-black/60 max-w-2xl mx-auto">
          Agenda online, comissões automáticas, financeiro claro e o <strong className="text-black/80 font-semibold">AI Growth</strong> trabalhando para trazer seus clientes de volta.
        </p>
        <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 justify-center">
          <Link to="/entrar" search={{ tab: "signup" }} className="w-full sm:w-auto">
            <Button size="lg" className="w-full sm:w-auto text-white" style={{ backgroundColor: BRAND }}>
              Começar Grátis <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </Link>
          <Link to="/demo/dashboard" className="w-full sm:w-auto">
            <Button size="lg" variant="outline" className="w-full sm:w-auto">Explorar a demo</Button>
          </Link>
          <a href="/agendar/barbearia-excellence" target="_blank" rel="noreferrer" className="w-full sm:w-auto">
            <Button size="lg" variant="secondary" className="w-full sm:w-auto">Agendar como cliente →</Button>
          </a>
        </div>
      </section>

      {/* AI GROWTH — destaque no topo */}
      <section className="py-12 sm:py-16 px-4 sm:px-6 border-y border-black/5 bg-white">
        <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-8 sm:gap-12 items-center">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold mb-4" style={{ backgroundColor: BRAND + "1A", color: BRAND }}>
              <Zap className="w-3 h-3" /> AI GROWTH ENGINE
            </div>
            <h2 className="text-2xl sm:text-4xl font-black leading-tight" style={{ color: BRAND }}>
              IA que trabalha enquanto você corta.
            </h2>
            <p className="mt-4 text-black/60">
              Enquanto você cuida do cliente na cadeira, nossa IA analisa seus dados e te avisa exatamente onde tem receita escondida — clientes inativos, horários vazios e oportunidades de faturamento.
            </p>
            <ul className="mt-6 space-y-3">
              {AI_CHECKS.map((c) => (
                <li key={c} className="flex items-center gap-2">
                  <Check className="w-5 h-5 shrink-0" style={{ color: BRAND }} /> <span>{c}</span>
                </li>
              ))}
            </ul>
            <Link to="/demo/aigrowth">
              <Button size="lg" className="mt-8 text-white" style={{ backgroundColor: BRAND }}>
                Ver AI Growth na Demo <ArrowRight className="w-4 h-4 ml-1" />
              </Button>
            </Link>
          </div>
          <div className="space-y-3">
            <div className="bg-[#F8F7F3] rounded-2xl border border-black/5 p-5 flex items-start gap-3 shadow-sm">
              <div className="w-10 h-10 rounded-lg bg-orange-100 flex items-center justify-center shrink-0">
                <UserX className="w-5 h-5 text-orange-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-sm">12 clientes inativos detectados</p>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-semibold shrink-0">Reativar</span>
                </div>
                <p className="text-xs text-black/60 mt-1">Última visita há +30 dias. Mensagem pronta para disparar.</p>
              </div>
            </div>
            <div className="bg-[#F8F7F3] rounded-2xl border border-black/5 p-5 flex items-start gap-3 shadow-sm">
              <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-blue-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-sm">Segunda-feira às 14h está vazia</p>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold shrink-0">Oportunidade</span>
                </div>
                <p className="text-xs text-black/60 mt-1">Horário com 0 agendamentos nas últimas 4 semanas.</p>
              </div>
            </div>
            <div className="bg-[#F8F7F3] rounded-2xl border border-black/5 p-5 flex items-start gap-3 shadow-sm">
              <div className="w-10 h-10 rounded-lg bg-yellow-100 flex items-center justify-center shrink-0">
                <Star className="w-5 h-5 text-yellow-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-sm">8 clientes VIP sem retorno</p>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 font-semibold shrink-0">VIP</span>
                </div>
                <p className="text-xs text-black/60 mt-1">Clientes que gastaram +R$500 não voltam há 21 dias.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* STATS BANNER */}
      <section className="py-12 sm:py-16 px-4 sm:px-6" style={{ backgroundColor: BRAND }}>
        <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-6 sm:gap-8 text-center">
          {STATS.map((s) => (
            <div key={s.label}>
              <div className="text-2xl sm:text-3xl md:text-4xl font-black text-white">{s.value}</div>
              <div className="text-sm text-white/60 mt-1">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* PAIN POINTS */}
      <section className="bg-white border-y border-black/5 py-12 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-8 sm:mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold" style={{ color: BRAND }}>Você se reconhece nisso?</h2>
            <p className="text-black/60 mt-2">Os 6 problemas mais comuns que a gente resolve.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {PAINS.map((p) => (
              <div key={p.title} className="p-5 rounded-xl border border-black/5 bg-[#F8F7F3]">
                <div className="w-10 h-10 rounded-lg bg-red-50 flex items-center justify-center mb-3">
                  <p.icon className="w-5 h-5 text-red-500" />
                </div>
                <h3 className="font-semibold">{p.title}</h3>
                <p className="text-sm text-black/60 mt-1">{p.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MODULES */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-20">
        <div className="text-center mb-8 sm:mb-12">
          <h2 className="text-2xl sm:text-3xl font-bold" style={{ color: BRAND }}>9 módulos. Um sistema.</h2>
          <p className="text-black/60 mt-2">Tudo o que sua barbearia precisa, integrado de verdade.</p>
        </div>
        <div className="grid md:grid-cols-3 gap-4">
          {MODULES.map((m) => (
            <div key={m.title} className="p-6 rounded-xl bg-white border border-black/5 hover:shadow-md transition">
              <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-3" style={{ backgroundColor: BRAND + "1A" }}>
                <m.icon className="w-5 h-5" style={{ color: BRAND }} />
              </div>
              <h3 className="font-semibold">{m.title}</h3>
              <p className="text-sm text-black/60 mt-1">{m.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="bg-white border-y border-black/5 py-12 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-8 sm:mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold" style={{ color: BRAND }}>Como funciona</h2>
            <p className="text-black/60 mt-2">Em minutos sua barbearia está operando.</p>
          </div>
          <div className="grid md:grid-cols-4 gap-6">
            {STEPS.map((s) => (
              <div key={s.n} className="text-center">
                <div className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center text-white text-2xl font-black" style={{ backgroundColor: BRAND }}>
                  {s.n}
                </div>
                <h3 className="font-bold mt-4">{s.title}</h3>
                <p className="text-sm text-black/60 mt-1">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section id="planos" className="bg-white py-12 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-8 sm:mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold" style={{ color: BRAND }}>Planos simples e claros</h2>
            <p className="text-black/60 mt-2">Comece grátis. Cresça com o plano certo.</p>

            <div className="inline-flex items-center gap-1 mt-6 p-1 rounded-full border border-black/10 bg-[#F8F7F3]">
              <button
                type="button"
                onClick={() => setBilling("mensal")}
                className={`px-4 py-1.5 text-sm font-semibold rounded-full transition ${billing === "mensal" ? "text-white shadow-sm" : "text-black/60"}`}
                style={billing === "mensal" ? { backgroundColor: BRAND } : {}}
              >
                Mensal
              </button>
              <button
                type="button"
                onClick={() => setBilling("anual")}
                className={`px-4 py-1.5 text-sm font-semibold rounded-full transition flex items-center gap-2 ${billing === "anual" ? "text-white shadow-sm" : "text-black/60"}`}
                style={billing === "anual" ? { backgroundColor: BRAND } : {}}
              >
                Anual
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${billing === "anual" ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-700"}`}>
                  -2 meses
                </span>
              </button>
            </div>
          </div>
          <div className="grid md:grid-cols-3 gap-4 max-w-5xl mx-auto">
            {plans.map((p, idx) => {
              const highlighted = idx === 1;
              const isAnual = billing === "anual";
              const price = isAnual ? p.valor_anual : p.valor_mensal;
              const priceMonthly = isAnual && p.valor_anual ? Math.round((p.valor_anual / 12) * 100) / 100 : p.valor_mensal;
              const checkoutUrl = isAnual ? p.checkout_url_anual : p.checkout_url_mensal;
              const hasCheckout = checkoutUrl && checkoutUrl.trim().length > 0;
              const btn = (
                <Button
                  className={`w-full mt-6 ${highlighted ? "bg-white hover:bg-white/90" : "text-white"}`}
                  style={highlighted ? { color: BRAND } : { backgroundColor: BRAND }}
                >
                  Começar agora
                </Button>
              );
              return (
                <div
                  key={p.id ?? idx}
                  className={`p-6 rounded-2xl border ${highlighted ? "text-white" : "bg-[#F8F7F3] border-black/5"}`}
                  style={highlighted ? { backgroundColor: BRAND, borderColor: BRAND } : {}}
                >
                  {highlighted && <div className="text-xs font-bold mb-2 opacity-80">MAIS POPULAR</div>}
                  <h3 className="text-xl font-bold">{p.nome}</h3>
                  <p className={`text-sm mt-1 ${highlighted ? "text-white/70" : "text-black/60"}`}>{p.descricao}</p>
                  <div className="mt-4">
                    {isAnual ? (
                      <>
                        <div className="flex items-baseline gap-1">
                          <span className="text-3xl sm:text-4xl font-black">R${priceMonthly}</span>
                          <span className={highlighted ? "text-white/70" : "text-black/60"}>/mês</span>
                        </div>
                        <div className={`text-xs mt-1 ${highlighted ? "text-white/70" : "text-black/50"}`}>
                          R${price} cobrado anualmente
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="text-3xl sm:text-4xl font-black">R${price}</span>
                        <span className={highlighted ? "text-white/70" : "text-black/60"}>/mês</span>
                      </>
                    )}
                  </div>
                  <ul className="mt-6 space-y-2">
                    {p.featureLines.map((f: string) => (
                      <li key={f} className="flex items-start gap-2 text-sm">
                        <Check className={`w-4 h-4 mt-0.5 shrink-0 ${highlighted ? "text-white" : "text-emerald-600"}`} /> {f}
                      </li>
                    ))}
                  </ul>
                  {hasCheckout ? (
                    <a href={checkoutUrl} target="_blank" rel="noreferrer" className="block">
                      {btn}
                    </a>
                  ) : (
                    <Link to="/entrar" search={{ tab: "signup" }}>
                      {btn}
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="py-12 sm:py-20 px-4 sm:px-6" style={{ backgroundColor: BRAND }}>
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-2xl sm:text-4xl md:text-5xl font-black text-white leading-tight">
            Pronto para transformar sua barbearia?
          </h2>
          <p className="text-white/70 mt-4 text-lg">
            Explore a demo completa, sem cadastro.
          </p>
          <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 justify-center">
            <Link to="/demo/dashboard" className="w-full sm:w-auto">
              <Button size="lg" className="w-full sm:w-auto bg-white hover:bg-white/90" style={{ color: BRAND }}>
                Ver Demo Gratuita <ArrowRight className="w-4 h-4 ml-1" />
              </Button>
            </Link>
            <Link to="/entrar" search={{ tab: "signup" }} className="w-full sm:w-auto">
              <Button size="lg" variant="outline" className="w-full sm:w-auto border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white">
                Criar conta grátis
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <footer className="py-8 sm:py-10 px-4 sm:px-6 safe-area-bottom" style={{ backgroundColor: "#111418" }}>
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <img src={brandLogo} alt="Barb Zap" className="h-12 w-auto object-contain" loading="lazy" />
          <div className="text-sm text-white/40">© {new Date().getFullYear()} KodWork Sistemas. Todos os direitos reservados.</div>
        </div>
      </footer>

      <WhatsAppFloat phone={SALES_WHATSAPP} />
    </div>
  );
}
