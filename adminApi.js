// Rotas do painel da loja (/admin/api/...).
// A senha já foi exigida em server.js antes de chegar aqui.

const express = require("express");

const catalogo = require("./catalogo");
const { lerPedidos, buscarPedido, atualizarPedido } = require("./armazenamento");
const { calcularResumo } = require("./dashboard");
const configuracao = require("./configuracao");
const clientes = require("./clientes");
const { ErroSupabase } = require("./supabase");

const router = express.Router();

// Executa a rota e transforma erros em respostas JSON.
function rota(funcao) {
    return async (req, res) => {
        try {
            const resultado = await funcao(req, res);

            if (resultado !== undefined) {
                res.json({ sucesso: true, ...resultado });
            }

        } catch (erro) {
            if (erro instanceof catalogo.ErroValidacao) {
                return res.status(400).json({ sucesso: false, mensagem: erro.message });
            }

            console.error("Erro no painel:", erro.message);

            res.status(500).json({
                sucesso: false,
                mensagem: erro instanceof ErroSupabase
                    ? "Não foi possível falar com o banco de dados: " + erro.message
                    : "Erro inesperado no servidor."
            });
        }
    };
}

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

// ---------- Resumo / faturamento ----------

router.get("/resumo", rota(async () => ({
    resumo: calcularResumo(await lerPedidos())
})));

// ---------- Pedidos ----------

router.get("/pedidos", rota(async () => ({
    pedidos: await lerPedidos()
})));

// Marca como enviado (ou desfaz). Só vale para pedidos já pagos.
router.post("/pedidos/:referencia/enviado", rota(async (req, res) => {
    const pedido = await buscarPedido(req.params.referencia);

    if (!pedido) {
        res.status(404).json({ sucesso: false, mensagem: "Pedido não encontrado." });
        return;
    }

    const enviado = req.body && req.body.enviado === true;

    if (enviado && pedido.status !== "pago") {
        throw new catalogo.ErroValidacao("Só é possível marcar como enviado um pedido pago.");
    }

    if (!enviado && pedido.status !== "enviado") {
        throw new catalogo.ErroValidacao("Este pedido não está marcado como enviado.");
    }

    // A alteração só vale se o pedido ainda estiver como o lemos.
    const atualizado = await atualizarPedido(
        pedido.referencia,
        {
            status: enviado ? "enviado" : "pago",
            enviado_em: enviado ? new Date().toISOString() : null,
            atualizado_em: new Date().toISOString()
        },
        { status: `eq.${pedido.status}` }
    );

    if (!atualizado) {
        throw new catalogo.ErroValidacao("O pedido mudou enquanto você mexia. Atualize a página.");
    }

    return { pedido: atualizado };
}));

// ---------- Clientes (contas criadas no site) ----------

router.get("/clientes", rota(async () => ({
    clientes: await clientes.listarParaPainel(await lerPedidos())
})));

// Sem envio de e-mail, quem esqueceu a senha pede à loja uma provisória.
router.post("/clientes/:id/senha-provisoria", rota(async (req) => ({
    senha: await clientes.gerarSenhaProvisoria(req.params.id)
})));

router.delete("/clientes/:id", rota(async (req) => {
    await clientes.excluirPeloPainel(req.params.id);
    return {};
}));

// ---------- Contato da loja ----------

router.get("/loja", rota(async () => ({ loja: await configuracao.publico() })));

router.put("/loja", rota(async (req) => ({
    loja: await configuracao.atualizar(req.body || {})
})));

// ---------- Catálogo ----------

router.get("/catalogo", rota(async () => ({ catalogo: await catalogo.catalogoCompleto() })));

router.post("/fotos", rota(async (req) => ({
    url: await catalogo.salvarFoto(req.body && req.body.imagem)
})));

router.post("/categorias", rota(async (req) => ({
    categoria: await catalogo.criarCategoria(req.body || {})
})));

router.put("/categorias/:id", rota(async (req) => ({
    categoria: await catalogo.atualizarCategoria(req.params.id, req.body || {})
})));

router.delete("/categorias/:id", rota(async (req) => {
    await catalogo.excluirCategoria(req.params.id);
    return {};
}));

router.post("/categorias/:id/mover", rota(async (req) => {
    await catalogo.moverCategoria(req.params.id, Number(req.body && req.body.direcao));
    return {};
}));

router.post("/produtos", rota(async (req) => ({
    produto: await catalogo.criarProduto(req.body || {})
})));

router.put("/produtos/:id", rota(async (req) => ({
    produto: await catalogo.atualizarProduto(req.params.id, req.body || {})
})));

router.delete("/produtos/:id", rota(async (req) => {
    await catalogo.excluirProduto(req.params.id);
    return {};
}));

router.post("/produtos/:id/mover", rota(async (req) => {
    await catalogo.moverProduto(req.params.id, Number(req.body && req.body.direcao));
    return {};
}));

module.exports = router;
