-- =====================================================
--  KYORA — estrutura do banco de dados (Supabase)
--
--  Como usar (uma única vez):
--    1. No Supabase, abra "SQL Editor" no menu da esquerda
--    2. Clique em "New query"
--    3. Cole TODO este arquivo
--    4. Clique em "Run"
--
--  Pode rodar de novo sem medo: não apaga nada que já existe.
-- =====================================================

-- ---------- Categorias da vitrine ----------
create table if not exists public.categorias (
    id          text primary key,
    slug        text not null unique,
    nome        text not null,
    descricao   text not null default '',
    imagem      text not null default '',
    ativa       boolean not null default true,
    ordem       integer not null default 0
);

-- ---------- Produtos ----------
create table if not exists public.produtos (
    id           text primary key,
    categoria_id text not null references public.categorias (id) on delete restrict,
    nome         text not null,
    descricao    text not null default '',
    preco        numeric(10, 2) not null check (preco > 0),
    fotos        jsonb not null default '[]'::jsonb,
    ativo        boolean not null default true,
    ordem        integer not null default 0,
    criado_em    timestamptz not null default now()
);

create index if not exists produtos_categoria_idx
    on public.produtos (categoria_id, ordem);

-- ---------- Pedidos ----------
create table if not exists public.pedidos (
    referencia      text primary key,
    preferencia_id  text,
    status          text not null default 'aguardando_pagamento',
    pagamento_id    text,
    forma_pagamento text,
    cliente         jsonb not null,
    itens           jsonb not null,
    subtotal        numeric(10, 2) not null,
    frete           jsonb,
    total           numeric(10, 2) not null,
    criado_em       timestamptz not null default now(),
    atualizado_em   timestamptz,
    pago_em         timestamptz,
    enviado_em      timestamptz
);

create index if not exists pedidos_status_idx on public.pedidos (status);
create index if not exists pedidos_criado_idx on public.pedidos (criado_em desc);

-- ---------- Contato da loja (sempre 1 linha) ----------
create table if not exists public.loja (
    id                integer primary key default 1 check (id = 1),
    nome              text not null default 'KYORA',
    whatsapp          text not null default '21995032748',
    instagram         text not null default 'https://www.instagram.com/kyora.ky/',
    email             text not null default '',
    catalogo_iniciado boolean not null default false
);

insert into public.loja (id) values (1) on conflict (id) do nothing;

-- ---------- Segurança ----------
-- Só o servidor da loja (com a chave secreta) acessa estes dados.
-- Com a segurança ligada e sem regras públicas, ninguém consegue ler os
-- pedidos pelo navegador, mesmo conhecendo o endereço do projeto.
alter table public.categorias enable row level security;
alter table public.produtos   enable row level security;
alter table public.pedidos    enable row level security;
alter table public.loja       enable row level security;

revoke all on public.categorias, public.produtos, public.pedidos, public.loja
    from anon, authenticated;

grant usage on schema public to service_role;
grant all on public.categorias, public.produtos, public.pedidos, public.loja
    to service_role;

-- ---------- Pasta de fotos dos produtos ----------
-- Pública para leitura (as fotos aparecem na loja); só o servidor envia.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 6291456, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- =====================================================
--  ATUALIZAÇÃO 2: contas de clientes e dados legais da loja
--  (também seguro de rodar de novo)
-- =====================================================

-- ---------- Clientes (contas criadas no site) ----------
create table if not exists public.clientes (
    id             uuid primary key default gen_random_uuid(),
    nome           text not null,
    email          text not null unique,
    telefone       text not null default '',
    senha_hash     text not null,
    endereco       jsonb,
    criado_em      timestamptz not null default now(),
    ultimo_acesso  timestamptz
);

-- ---------- Sessões (clientes conectados) ----------
create table if not exists public.sessoes (
    token_hash  text primary key,
    cliente_id  uuid not null references public.clientes (id) on delete cascade,
    criado_em   timestamptz not null default now(),
    expira_em   timestamptz not null
);

create index if not exists sessoes_cliente_idx on public.sessoes (cliente_id);

-- ---------- Pedidos feitos por clientes com conta ----------
alter table public.pedidos
    add column if not exists cliente_id uuid references public.clientes (id) on delete set null;

create index if not exists pedidos_cliente_idx on public.pedidos (cliente_id);

-- ---------- Identificação da loja (exigida por lei em lojas online) ----------
alter table public.loja add column if not exists razao_social text not null default '';
alter table public.loja add column if not exists documento    text not null default '';
alter table public.loja add column if not exists endereco     text not null default '';

-- ---------- Segurança das tabelas novas ----------
alter table public.clientes enable row level security;
alter table public.sessoes  enable row level security;

revoke all on public.clientes, public.sessoes from anon, authenticated;
grant all on public.clientes, public.sessoes to service_role;
