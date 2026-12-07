// Rotas do painel da loja (/admin/api/...).
// A senha já foi exigida em server.js antes de chegar aqui.

const express = require("express");

const catalogo = require("./catalogo");
const { lerPedidos, buscarPedido, atualizarPedido } = require("./armazenamento");
const { calcularResumo } = require("./dashboard");
const configuracao = require("./configuracao");

const router = express.Router();

// Executa a rota e transforma erros em respostas JSON.
function rota(funcao) {
    return (req, res) => {
        try {
            const resultado = funcao(req, res);

            if (resultado !== undefined) {
                res.json({ sucesso: true, ...resultado });
            }

        } catch (erro) {
            if (erro instanceof catalogo.ErroValidacao) {
                return res.status(400).json({ sucesso: false, mensagem: erro.message });
            }

            console.error("Erro no painel:", erro);
            res.status(500).json({ sucesso: false, mensagem: "Erro inesperado no servidor." });
        }
    };
}

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// ---------- Resumo / faturamento ----------

router.get("/resumo", rota(() => ({
    resumo: calcularResumo(lerPedidos())
})));

// ---------- Pedidos ----------

router.get("/pedidos", rota(() => ({
    pedidos: lerPedidos().sort(
        (a, b) => String(b.criado_em).localeCompare(String(a.criado_em))
    )
})));

// Marca como enviado (ou desfaz). Só vale para pedidos já pagos.
router.post("/pedidos/:referencia/enviado", (req, res) => {
    const pedido = buscarPedido(req.params.referencia);

    if (!pedido) {
        return res.status(404).json({ sucesso: false, mensagem: "Pedido não encontrado." });
    }

    const enviado = req.body && req.body.enviado === true;

    if (enviado && pedido.status !== "pago") {
        return res.status(400).json({
            sucesso: false,
            mensagem: "Só é possível marcar como enviado um pedido pago."
        });
    }

    if (!enviado && pedido.status !== "enviado") {
        return res.status(400).json({
            sucesso: false,
            mensagem: "Este pedido não está marcado como enviado."
        });
    }

    const atualizado = atualizarPedido(pedido.referencia, {
        status: enviado ? "enviado" : "pago",
        enviado_em: enviado ? new Date().toISOString() : null
    });

    res.json({ sucesso: true, pedido: atualizado });
});

// ---------- Contato da loja ----------

router.get("/loja", rota(() => ({ loja: configuracao.publico() })));

router.put("/loja", rota((req) => ({
    loja: configuracao.atualizar(req.body || {})
})));

// ---------- Catálogo ----------

router.get("/catalogo", rota(() => ({ catalogo: catalogo.catalogoCompleto() })));

router.post("/fotos", rota((req) => ({
    url: catalogo.salvarFoto(req.body && req.body.imagem)
})));

router.post("/categorias", rota((req) => ({
    categoria: catalogo.criarCategoria(req.body || {})
})));

router.put("/categorias/:id", rota((req) => ({
    categoria: catalogo.atualizarCategoria(req.params.id, req.body || {})
})));

router.delete("/categorias/:id", rota((req) => {
    catalogo.excluirCategoria(req.params.id);
    return {};
}));

router.post("/categorias/:id/mover", rota((req) => {
    catalogo.moverCategoria(req.params.id, Number(req.body && req.body.direcao));
    return {};
}));

router.post("/produtos", rota((req) => ({
    produto: catalogo.criarProduto(req.body || {})
})));

router.put("/produtos/:id", rota((req) => ({
    produto: catalogo.atualizarProduto(req.params.id, req.body || {})
})));

router.delete("/produtos/:id", rota((req) => {
    catalogo.excluirProduto(req.params.id);
    return {};
}));

router.post("/produtos/:id/mover", rota((req) => {
    catalogo.moverProduto(req.params.id, Number(req.body && req.body.direcao));
    return {};
}));

module.exports = router;
