// Armazenamento SIMPLES de pedidos em arquivo (dados/pedidos.json).
// Serve para começar. Quando a loja crescer, trocamos por um banco de dados.

const fs = require("fs");
const path = require("path");

const PASTA = process.env.KYORA_DADOS || path.join(__dirname, "dados");
const ARQUIVO = path.join(PASTA, "pedidos.json");

function lerPedidos() {
    try {
        return JSON.parse(fs.readFileSync(ARQUIVO, "utf-8"));
    } catch (erro) {
        return [];
    }
}

function salvarPedido(pedido) {
    fs.mkdirSync(PASTA, { recursive: true });

    const pedidos = lerPedidos();
    pedidos.push(pedido);
    console.log("PEDIDO SALVO:", pedido.referencia);
console.log("ARQUIVO DE PEDIDOS:", ARQUIVO);
console.log("TOTAL DE PEDIDOS:", pedidos.length);

    const temporario = ARQUIVO + ".tmp";
    fs.writeFileSync(temporario, JSON.stringify(pedidos, null, 2));
    fs.renameSync(temporario, ARQUIVO);
}

function gravarTodos(pedidos) {
    fs.mkdirSync(PASTA, { recursive: true });

    const temporario = ARQUIVO + ".tmp";
    fs.writeFileSync(temporario, JSON.stringify(pedidos, null, 2));
    fs.renameSync(temporario, ARQUIVO);
}

function buscarPedido(referencia) {
    return lerPedidos().find(pedido => pedido.referencia === referencia) || null;
}

// Altera campos de um pedido já salvo. Devolve o pedido atualizado
// (ou null se não existir).
function atualizarPedido(referencia, alteracoes) {
    const pedidos = lerPedidos();
    const indice = pedidos.findIndex(pedido => pedido.referencia === referencia);

    if (indice === -1) {
        return null;
    }

    pedidos[indice] = { ...pedidos[indice], ...alteracoes };
    gravarTodos(pedidos);

    return pedidos[indice];
}

module.exports = { lerPedidos, salvarPedido, buscarPedido, atualizarPedido };
