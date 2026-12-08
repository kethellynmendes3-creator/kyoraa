// Regras de atualização do pedido a partir do pagamento confirmado
// pelo Mercado Pago.

const { buscarPedido, atualizarPedido } = require("./armazenamento");

// Status do Mercado Pago -> status do pedido na KYORA
const STATUS_DO_PEDIDO = {
    approved: "pago",
    authorized: "aguardando_pagamento",
    pending: "aguardando_pagamento",
    in_process: "aguardando_pagamento",
    in_mediation: "aguardando_pagamento",
    rejected: "recusado",
    cancelled: "cancelado",
    refunded: "reembolsado",
    charged_back: "estornado"
};

const STATUS_FINAIS_DE_PERDA = ["reembolsado", "estornado"];

// Pedidos nesses status já tiveram o pagamento confirmado.
const STATUS_JA_PAGOS = ["pago", "enviado"];

// Recebe o pagamento (já consultado no Mercado Pago) e atualiza o pedido.
// Devolve { atualizado: true/false, motivo }.
async function aplicarPagamento(pagamento, tentativa = 1) {
    const referencia = pagamento.external_reference;

    if (!referencia) {
        return { atualizado: false, motivo: "pagamento sem referência" };
    }

    const pedido = await buscarPedido(referencia);

    if (!pedido) {
        return { atualizado: false, motivo: "pedido não encontrado" };
    }

    const novoStatus = STATUS_DO_PEDIDO[pagamento.status];

    if (!novoStatus) {
        return { atualizado: false, motivo: `status desconhecido: ${pagamento.status}` };
    }

    const agora = new Date().toISOString();
    const condicao = { status: `eq.${pedido.status}` };

    // Segurança: o valor pago precisa ser o valor do pedido.
    if (
        novoStatus === "pago" &&
        Math.abs(Number(pagamento.transaction_amount) - Number(pedido.total)) > 0.01
    ) {
        await atualizarPedido(referencia, {
            status: "valor_divergente",
            pagamento_id: String(pagamento.id),
            atualizado_em: agora
        }, condicao);

        return { atualizado: false, motivo: "valor pago diferente do valor do pedido" };
    }

    // Avisos podem chegar fora de ordem: um pedido já pago não volta
    // para "aguardando" ou "recusado" por causa de um aviso atrasado.
    if (
        STATUS_JA_PAGOS.includes(pedido.status) &&
        !STATUS_FINAIS_DE_PERDA.includes(novoStatus)
    ) {
        return { atualizado: false, motivo: "pedido já estava pago" };
    }

    if (pedido.status === novoStatus) {
        return { atualizado: false, motivo: "sem mudança" };
    }

    const alteracoes = {
        status: novoStatus,
        pagamento_id: String(pagamento.id),
        atualizado_em: agora
    };

    if (novoStatus === "pago") {
        alteracoes.pago_em = agora;
        alteracoes.forma_pagamento = pagamento.payment_type_id || null;
    }

    // Só vale se o pedido ainda estiver como o lemos (evita atropelos).
    const atualizado = await atualizarPedido(referencia, alteracoes, condicao);

    if (!atualizado) {
        if (tentativa < 3) {
            return aplicarPagamento(pagamento, tentativa + 1);
        }

        return { atualizado: false, motivo: "pedido mudou durante a atualização" };
    }

    return { atualizado: true, motivo: `${pedido.status} -> ${novoStatus}` };
}

module.exports = { aplicarPagamento };
