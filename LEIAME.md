# KYORA — como rodar

1. Instale as dependências (uma vez): `npm install`
2. Crie o arquivo `.env` (copie o `.env.example`) e preencha:
   - `MP_ACCESS_TOKEN` — credencial do Mercado Pago
   - `ADMIN_SENHA` — senha do painel (mínimo 8 caracteres)
3. Inicie: `npm start`
4. Loja: http://localhost:3000 — Painel: http://localhost:3000/admin

## O painel (/admin)
- **Resumo:** faturamento por dia/mês, pedidos a enviar, produtos mais vendidos
- **Pedidos:** dados de entrega e botão "Marcar como enviado"
- **Produtos:** criar/editar/ocultar/excluir categorias e produtos, trocar fotos, preços e descrições

## Onde ficam as coisas
- **Valores de frete por região:** `frete.js` (topo do arquivo)
- **Pedidos recebidos:** `dados/pedidos.json`
- **Produtos e categorias:** `dados/catalogo.json` (cópia de segurança automática em `catalogo.json.bak`)
- **Fotos enviadas pelo painel:** `dados/fotos/`
- **Páginas e fotos originais do site:** pasta `public/`

> A pasta `dados/` é o coração da loja: pedidos, produtos e fotos. Faça cópia dela de vez em quando.

## Status dos pedidos
- `aguardando_pagamento` · `pago` (pode enviar) · `enviado`
- `recusado` / `cancelado` · `reembolsado` / `estornado`
- `valor_divergente`: o valor pago não bate com o pedido (confira com cuidado)

## Webhook
O Mercado Pago avisa o servidor em `/pagamentos/webhook`. Só funciona com o site
publicado em https (ou com um túnel, como o ngrok).
