// Pedidos da loja, guardados no Supabase (tabela "pedidos").

const db = require("./supabase");

async function lerPedidos() {
    return db.selecionarTudo("pedidos", { ordem: "criado_em.desc" });
}

async function salvarPedido(pedido) {
    const [linha] = await db.inserir("pedidos", {
        referencia: pedido.referencia,
        preferencia_id: pedido.preferencia_id || null,
        criado_em: pedido.criado_em || new Date().toISOString(),
        status: pedido.status || "aguardando_pagamento",
        cliente: pedido.cliente,
        itens: pedido.itens,
        subtotal: pedido.subtotal,
        frete: pedido.frete,
        total: pedido.total,
        // só enviamos esta coluna quando há conta (compra sem conta segue
        // funcionando mesmo antes da atualização do banco)
        ...(pedido.cliente_id ? { cliente_id: pedido.cliente_id } : {})
    });

    return linha;
}

async function buscarPedido(referencia) {
    const linhas = await db.selecionar("pedidos", {
        filtros: { referencia: db.filtro.eq(referencia) },
        limite: 1
    });

    return linhas[0] || null;
}

// Altera campos de um pedido. "condicoes" (opcional) faz a alteração valer
// somente se o pedido ainda estiver como esperado, por exemplo
// { status: "eq.pago" }. Assim dois avisos ao mesmo tempo não se atropelam.
// Devolve o pedido atualizado, ou null se não existir (ou se mudou antes).
async function atualizarPedido(referencia, alteracoes, condicoes = {}) {
    const linhas = await db.atualizar(
        "pedidos",
        { referencia: db.filtro.eq(referencia), ...condicoes },
        alteracoes
    );

    return linhas[0] || null;
}

module.exports = { lerPedidos, salvarPedido, buscarPedido, atualizarPedido };
