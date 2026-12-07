// Cálculo do faturamento a partir dos pedidos.
// Conta pedidos PAGOS e ENVIADOS. Reembolsados/estornados ficam de fora.

const FUSO = "America/Sao_Paulo";
const STATUS_QUE_FATURAM = ["pago", "enviado"];

const formatador = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit"
});

// "2026-12-05" (data no horário de Brasília)
function dataLocal(data) {
    return formatador.format(data);
}

function somarDias(dataTexto, dias) {
    const [a, m, d] = dataTexto.split("-").map(Number);
    return dataLocal(new Date(Date.UTC(a, m - 1, d + dias, 12)));
}

function arredondar(valor) {
    return Math.round(valor * 100) / 100;
}

function resumoVazio() {
    return { pedidos: 0, faturamento: 0, produtos: 0, frete: 0 };
}

function somar(resumo, pedido) {
    resumo.pedidos += 1;
    resumo.faturamento = arredondar(resumo.faturamento + pedido.total);
    resumo.produtos = arredondar(resumo.produtos + pedido.subtotal);
    resumo.frete = arredondar(resumo.frete + (pedido.frete ? pedido.frete.valor : 0));
}

function calcularResumo(pedidos, agora = new Date()) {
    const hoje = dataLocal(agora);
    const inicio7 = somarDias(hoje, -6);
    const inicio30 = somarDias(hoje, -29);
    const mesAtual = hoje.slice(0, 7);

    const periodos = {
        hoje: resumoVazio(),
        ultimos7: resumoVazio(),
        ultimos30: resumoVazio(),
        mes: resumoVazio(),
        total: resumoVazio()
    };

    const porDia = new Map();
    const porMes = new Map();
    const vendidos = new Map();
    const porStatus = {};
    let reembolsos = { pedidos: 0, valor: 0 };

    for (const pedido of pedidos) {
        porStatus[pedido.status] = (porStatus[pedido.status] || 0) + 1;

        if (["reembolsado", "estornado"].includes(pedido.status)) {
            reembolsos.pedidos += 1;
            reembolsos.valor = arredondar(reembolsos.valor + pedido.total);
        }

        if (!STATUS_QUE_FATURAM.includes(pedido.status)) {
            continue;
        }

        const quando = new Date(pedido.pago_em || pedido.criado_em);

        if (isNaN(quando)) {
            continue;
        }

        const dia = dataLocal(quando);
        const mes = dia.slice(0, 7);

        somar(periodos.total, pedido);
        if (dia === hoje) somar(periodos.hoje, pedido);
        if (dia >= inicio7 && dia <= hoje) somar(periodos.ultimos7, pedido);
        if (dia >= inicio30 && dia <= hoje) somar(periodos.ultimos30, pedido);
        if (mes === mesAtual) somar(periodos.mes, pedido);

        const d = porDia.get(dia) || resumoVazio();
        somar(d, pedido);
        porDia.set(dia, d);

        const m = porMes.get(mes) || resumoVazio();
        somar(m, pedido);
        porMes.set(mes, m);

        for (const item of pedido.itens) {
            const v = vendidos.get(item.id) || { id: item.id, nome: item.nome, quantidade: 0, faturamento: 0 };
            v.nome = item.nome;
            v.quantidade += item.quantidade;
            v.faturamento = arredondar(v.faturamento + item.subtotal);
            vendidos.set(item.id, v);
        }
    }

    // Últimos 30 dias (com zeros nos dias sem venda)
    const ultimosDias = [];
    for (let i = 29; i >= 0; i--) {
        const dia = somarDias(hoje, -i);
        const dados = porDia.get(dia) || resumoVazio();
        ultimosDias.push({ data: dia, faturamento: dados.faturamento, pedidos: dados.pedidos });
    }

    // Últimos 12 meses
    const ultimosMeses = [];
    let [ano, mesNumero] = mesAtual.split("-").map(Number);
    for (let i = 0; i < 12; i++) {
        const chave = `${ano}-${String(mesNumero).padStart(2, "0")}`;
        const dados = porMes.get(chave) || resumoVazio();
        ultimosMeses.unshift({ mes: chave, faturamento: dados.faturamento, pedidos: dados.pedidos });
        mesNumero -= 1;
        if (mesNumero === 0) { mesNumero = 12; ano -= 1; }
    }

    return {
        periodos: periodos,
        ticket_medio: periodos.total.pedidos
            ? arredondar(periodos.total.faturamento / periodos.total.pedidos)
            : 0,
        por_dia: ultimosDias,
        por_mes: ultimosMeses,
        mais_vendidos: [...vendidos.values()]
            .sort((a, b) => b.quantidade - a.quantidade || b.faturamento - a.faturamento)
            .slice(0, 8),
        a_enviar: porStatus.pago || 0,
        aguardando_pagamento: porStatus.aguardando_pagamento || 0,
        reembolsos: reembolsos
    };
}

module.exports = { calcularResumo, dataLocal };
