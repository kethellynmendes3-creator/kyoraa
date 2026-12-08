// Rotas da conta do cliente (/api/conta/...)

const express = require("express");

const clientes = require("./clientes");
const limitador = require("./limitador");
const { ErroValidacao } = require("./catalogo");
const { ErroSupabase } = require("./supabase");

const router = express.Router();

const UMA_HORA = 60 * 60 * 1000;
const QUINZE_MINUTOS = 15 * 60 * 1000;

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");

    // Ações que alteram algo só são aceitas como JSON. Outros sites não
    // conseguem enviar JSON ao nosso endereço (o navegador bloqueia), o que
    // impede que uma página alheia faça o cliente "clicar" sem querer.
    if (["POST", "PUT", "DELETE"].includes(req.method) && !req.is("application/json")) {
        return res.status(415).json({ sucesso: false, mensagem: "Requisição inválida." });
    }

    next();
});

function rota(funcao) {
    return async (req, res) => {
        try {
            const resultado = await funcao(req, res);

            if (resultado !== undefined) {
                res.json({ sucesso: true, ...resultado });
            }

        } catch (erro) {
            if (erro instanceof ErroValidacao) {
                return res.status(400).json({ sucesso: false, mensagem: erro.message });
            }

            console.error("Erro na conta do cliente:", erro.message);

            res.status(erro instanceof ErroSupabase ? 503 : 500).json({
                sucesso: false,
                mensagem: "Não foi possível concluir agora. Tente novamente em instantes."
            });
        }
    };
}

function iniciarSessao(req, res, token) {
    res.cookie(clientes.NOME_COOKIE, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: Boolean(req.secure),
        path: "/",
        maxAge: clientes.VALIDADE_SESSAO_MS
    });
}

async function exigirLogin(req) {
    const cliente = await clientes.clienteDaRequisicao(req);

    if (!cliente) {
        const erro = new ErroValidacao("Entre na sua conta para continuar.");
        erro.naoLogado = true;
        throw erro;
    }

    return cliente;
}

function comLogin(funcao) {
    return async (req, res) => {
        try {
            const cliente = await exigirLogin(req);
            const resultado = await funcao(req, res, cliente);

            if (resultado !== undefined) {
                res.json({ sucesso: true, ...resultado });
            }

        } catch (erro) {
            if (erro && erro.naoLogado) {
                return res.status(401).json({ sucesso: false, mensagem: erro.message });
            }

            if (erro instanceof ErroValidacao) {
                return res.status(400).json({ sucesso: false, mensagem: erro.message });
            }

            console.error("Erro na conta do cliente:", erro.message);

            res.status(erro instanceof ErroSupabase ? 503 : 500).json({
                sucesso: false,
                mensagem: "Não foi possível concluir agora. Tente novamente em instantes."
            });
        }
    };
}

// ---------- quem sou eu ----------

router.get("/eu", rota(async (req) => {
    const cliente = await clientes.clienteDaRequisicao(req);

    return cliente ? { logado: true, cliente } : { logado: false };
}));

// ---------- criar conta ----------

router.post("/cadastro", rota(async (req, res) => {
    if (!limitador.contar("cadastro:" + req.ip, 10, UMA_HORA)) {
        res.status(429).json({ sucesso: false, mensagem: "Muitas tentativas. Aguarde um pouco e tente de novo." });
        return;
    }

    const cliente = await clientes.cadastrar(req.body || {});
    iniciarSessao(req, res, await clientes.criarSessao(cliente.id));

    return { cliente };
}));

// ---------- entrar ----------

router.post("/entrar", rota(async (req, res) => {
    const corpo = req.body || {};
    const email = String(corpo.email || "").trim().toLowerCase().slice(0, 120);

    const chaveIp = "login-ip:" + req.ip;
    const chaveEmail = "login-email:" + email;

    if (limitador.estourou(chaveIp, 20) || limitador.estourou(chaveEmail, 8)) {
        res.status(429).json({ sucesso: false, mensagem: "Muitas tentativas. Aguarde alguns minutos e tente de novo." });
        return;
    }

    const cliente = await clientes.entrar(email, corpo.senha);

    if (!cliente) {
        limitador.contar(chaveIp, 20, QUINZE_MINUTOS);
        limitador.contar(chaveEmail, 8, QUINZE_MINUTOS);

        res.status(401).json({ sucesso: false, mensagem: "E-mail ou senha incorretos." });
        return;
    }

    limitador.zerar(chaveEmail);
    iniciarSessao(req, res, await clientes.criarSessao(cliente.id));

    return { cliente };
}));

// ---------- sair ----------

router.post("/sair", rota(async (req, res) => {
    await clientes.encerrarSessao(clientes.tokenDaRequisicao(req));
    res.clearCookie(clientes.NOME_COOKIE, { path: "/" });

    return {};
}));

// ---------- meus pedidos ----------

router.get("/pedidos", comLogin(async (req, res, cliente) => ({
    pedidos: await clientes.meusPedidos(cliente.id)
})));

// ---------- meus dados ----------

router.put("/dados", comLogin(async (req, res, cliente) => ({
    cliente: await clientes.atualizarDados(cliente.id, req.body || {})
})));

router.put("/senha", comLogin(async (req, res, cliente) => {
    const corpo = req.body || {};

    if (!limitador.contar("senha:" + cliente.id, 10, QUINZE_MINUTOS)) {
        res.status(429).json({ sucesso: false, mensagem: "Muitas tentativas. Aguarde alguns minutos." });
        return;
    }

    await clientes.alterarSenha(
        cliente.id, corpo.senhaAtual, corpo.senhaNova,
        clientes.tokenDaRequisicao(req)
    );

    return {};
}));

// ---------- excluir minha conta ----------

router.delete("/", comLogin(async (req, res, cliente) => {
    if (!limitador.contar("excluir:" + cliente.id, 5, QUINZE_MINUTOS)) {
        res.status(429).json({ sucesso: false, mensagem: "Muitas tentativas. Aguarde alguns minutos." });
        return;
    }

    await clientes.excluirConta(cliente.id, (req.body || {}).senha);
    res.clearCookie(clientes.NOME_COOKIE, { path: "/" });

    return {};
}));

module.exports = router;
