# KYORA — loja virtual

Loja com vitrine, carrinho, frete por região, pagamento pelo Mercado Pago e
painel de controle. Os dados (pedidos, produtos, fotos, contato) ficam no
**Supabase**; o site roda no **Render**.

👉 **Primeira vez? Leia o `GUIA-DE-INSTALACAO.md`.**

## O painel (`/admin`)
- **Resumo:** faturamento por dia e por mês, pedidos a enviar, mais vendidos
- **Pedidos:** dados de entrega e botão "Marcar como enviado"
- **Produtos:** criar, editar, ocultar e excluir categorias e produtos; trocar fotos, preços e descrições
- **Contato:** WhatsApp, Instagram e e-mail que aparecem no site

## Variáveis de ambiente (no Render, em "Environment")
| Variável | Para quê |
|---|---|
| `SUPABASE_URL` | Endereço do projeto no Supabase |
| `SUPABASE_SECRET_KEY` | Chave secreta do Supabase (começa com `sb_secret_`) |
| `MP_ACCESS_TOKEN` | Credencial do Mercado Pago |
| `ADMIN_SENHA` | Senha do painel (mínimo 8 caracteres) |
| `BASE_URL` | *Opcional.* Só depois de ligar o seu domínio, ex.: `https://kyora.com.br` |

## Onde editar o quê
- **Frete por região:** `frete.js` (topo do arquivo)
- **Produtos, fotos, preços, contato:** pelo painel (`/admin`)
- **Textos das páginas e visual:** pasta `public/`
- **Estrutura do banco:** `supabase-setup.sql`

## Status dos pedidos
`aguardando_pagamento` · `pago` (pode enviar) · `enviado` ·
`recusado` / `cancelado` · `reembolsado` / `estornado` ·
`valor_divergente` (o valor pago não bate com o pedido: confira com cuidado)

## Rodar no seu computador
1. `npm install`
2. Copie `.env.example` para `.env` e preencha
3. `npm start` e abra http://localhost:3000

> Atenção: rodando no seu computador você usa o **mesmo banco** do site no ar.
> Para testar sem mexer nos pedidos reais, use outro projeto Supabase.
