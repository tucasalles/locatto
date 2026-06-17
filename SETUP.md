# Locatto — Guia de configuração

Plataforma de agendamento para áreas de lazer, casas de temporada, salões de festas, chácaras e sítios.

**Domínio:** https://locatto.app.br

---

## 1. Git

```bash
cd /Users/macbookair/Projetos/locatto
git init
git add .
git commit -m "chore: projeto inicial Locatto"
```

Crie um repositório vazio no GitHub (ex.: `seu-usuario/locatto`) e conecte:

```bash
git branch -M main
git remote add origin git@github.com:SEU_USUARIO/locatto.git
git push -u origin main
```

---

## 2. Supabase (projeto novo — não usar o Barb Zap)

### 2.1 Criar projeto

1. Acesse https://supabase.com/dashboard
2. **New project** → nome: `Locatto`
3. Escolha região (recomendado: South America)
4. Anote o **Project ref** (ex.: `abcdefghijklmnop`)

### 2.2 Login CLI e link

```bash
npx supabase login
npx supabase link --project-ref SEU_PROJECT_REF
```

Atualize `supabase/config.toml`:

```toml
project_id = "SEU_PROJECT_REF"
```

### 2.3 Aplicar migrations

```bash
npx supabase db push
```

### 2.4 Edge function de email

```bash
npx supabase functions deploy enviar-email --no-verify-jwt
```

### 2.5 Variáveis locais

```bash
cp .env.example .env
```

Preencha em **Project Settings → API**:

| Variável | Onde pegar |
|----------|------------|
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role (secret) |
| `PUBLIC_BASE_URL` | `https://locatto.app.br` |

### 2.6 Auth — URLs permitidas

Em **Authentication → URL Configuration**:

- Site URL: `https://locatto.app.br`
- Redirect URLs:
  - `https://locatto.app.br/**`
  - `http://localhost:5173/**` (dev)

---

## 3. Cloudflare Workers

### 3.1 Login

```bash
npx wrangler login
```

### 3.2 Variáveis de ambiente no Worker

Após o primeiro deploy, configure em **Workers & Pages → locatto → Settings → Variables**:

| Nome | Valor |
|------|-------|
| `SUPABASE_URL` | URL do Supabase |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role |
| `PUBLIC_BASE_URL` | `https://locatto.app.br` |

Marque `SUPABASE_SERVICE_ROLE_KEY` como **Encrypted**.

### 3.3 Deploy

```bash
npm run deploy
```

O worker será publicado como `locatto` (não `tanstack-start-app`).

### 3.4 Domínio customizado `locatto.app.br`

1. **Cloudflare Dashboard** → Workers & Pages → **locatto** → **Settings** → **Domains & Routes**
2. **Add Custom Domain** → `locatto.app.br`
3. Se o domínio já está na mesma conta Cloudflare, o DNS é configurado automaticamente.
4. Opcional: adicione `www.locatto.app.br` com redirect para o apex.

Registro DNS esperado (se manual):

| Tipo | Nome | Conteúdo |
|------|------|----------|
| AAAA | `@` | proxy Cloudflare (Workers) |
| CNAME | `www` | `locatto.app.br` |

---

## 4. Desenvolvimento local

```bash
npm install
cp .env.example .env   # preencher
npm run dev
```

Abra http://localhost:5173

---

## 5. Primeiro acesso (super admin)

Após criar o projeto Supabase, insira seu e-mail em `app_config.super_admin_emails` via SQL Editor:

```sql
UPDATE app_config
SET super_admin_emails = ARRAY['seu@email.com']::text[]
WHERE id = (SELECT id FROM app_config LIMIT 1);
```

Ou crie a primeira barbearia/empresa pelo painel master em `/master/novaBarbearia` (será adaptado para Locatto nas próximas etapas).

---

## Checklist rápido

- [ ] Repositório Git criado e push feito
- [ ] Projeto Supabase **Locatto** criado (separado do Barb Zap)
- [ ] `supabase db push` executado
- [ ] `.env` preenchido
- [ ] `wrangler login` + variáveis no Worker
- [ ] `npm run deploy`
- [ ] Domínio `locatto.app.br` apontando para o Worker
- [ ] Auth URLs configuradas no Supabase
