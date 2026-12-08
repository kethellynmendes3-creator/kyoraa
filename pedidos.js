// Cálculo do pedido. Os preços vêm sempre do catálogo (banco de dados),
// nunca do que o navegador do cliente informa.

const { calcularFrete } = require("./frete");
const { obterProdutosVendaveis } = require("./catalogo");

// Se "estado" (UF) for informado, o frete da região é somado ao total.
async function calcularPedido(carrinho, estado) {
    if (!Array.isArray(carrinho) || carrinho.length === 0) {
        throw new Error("O carrinho está vazio.");
    }

    if (carrinho.length > 50) {
        throw new Error("Carrinho com itens demais.");
    }

    const vendaveis = await obterProdutosVendaveis(carrinho.map(item => item && item.id));

    const itens = [];
    const indisponiveis = [];
    let total = 0;

    for (const item of carrinho) {
        const produto = vendaveis.get(item && item.id);

        if (!produto) {
            indisponiveis.push(String(item && item.id).slice(0, 80));
            continue;
        }

        const quantidade = Number(item.quantidade);

        if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 100) {
            throw new Error("Quantidade inválida.");
        }

        const subtotal = Math.round(produto.preco * quantidade * 100) / 100;

        itens.push({
            id: produto.id,
            nome: produto.nome,
            preco: produto.preco,
            quantidade: quantidade,
            subtotal: subtotal,
            imagem: produto.fotos[0] || null
        });

        total += subtotal;
    }

    if (indisponiveis.length > 0) {
        const erro = new Error(
            "Alguns produtos não estão mais disponíveis e foram removidos do carrinho."
        );
        erro.idsInvalidos = indisponiveis;
        throw erro;
    }

    total = Math.round(total * 100) / 100;

    let frete = null;
    let totalComFrete = total;

    if (estado) {
        frete = calcularFrete(estado, total);
        totalComFrete = Math.round((total + frete.valor) * 100) / 100;
    }

    return {
        itens: itens,
        subtotal: total,
        frete: frete,
        total: totalComFrete
    };
}

module.exports = { calcularPedido };
