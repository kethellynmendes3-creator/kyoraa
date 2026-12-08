// =====================================================
//  CLIENTES: cadastro, login e "Minha conta"
//  Senhas guardadas com scrypt (nunca em texto puro).
//  Quem está conectado é identificado por uma sessão
//  (cookie HttpOnly) guardada no banco.
// =====================================================

const crypto = require("crypto");
const { promisify } = require("util");

const db = require("./supabase");
const { ErroValidacao } = require("./catalogo");
const { estadoValido } = require("./frete");

const scrypt = promisify(crypto.scrypt);

const NOME_COOKIE = "kyora_sessao";
const VALIDADE_SESSAO_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

const CUSTO = { N: 16384, r: 8, p: 1 };
const TAMANHO_HASH = 64;

// -----------------------------------------------------
//  Senhas
// -----------------------------------------------------

async function hashSenha(senha) {
    const sal = crypto.randomBytes(16);
    const hash = await scrypt(senha, sal, TAMANHO_HASH, CUSTO);

    return [
        "scrypt", CUSTO.N, CUSTO.r, CUSTO.p,
        sal.toString("base64"), hash.toString("base64")
    ].join("$");
}

async function conferirSenha(senha, armazenado) {
    const [algoritmo, N, r, p, sal, hash] = String(armazenado || "").split("$");

    if (algoritmo !== "scrypt" || !sal || !hash) {
        return false;
    }

    const esperado = Buffer.from(hash, "base64");

    const calculado = await scrypt(
        String(senha), Buffer.from(sal, "base64"), esperado.length,
        { N: Number(N), r: Number(r), p: Number(p) }
    );

    return crypto.timingSafeEqual(calculado, esperado);
}

// Usado quando o e-mail não existe, para o tempo de resposta ser o mesmo.
let hashFalso = null;

async function gastarTempoDeSenha(senha) {
    hashFalso = hashFalso || await hashSenha("senha-falsa-para-igualar-o-tempo");
    await conferirSenha(senha, hashFalso);
}

function validarSenha(senha, campo = "A senha") {
    if (typeof senha !== "string" || senha.length < 8) {
        throw new ErroValidacao(`${campo} deve ter pelo menos 8 caracteres.`);
    }

    if (senha.length > 128) {
        throw new ErroValidacao(`${campo} é longa demais (máximo 128 caracteres).`);
    }

    return senha;
}

// -----------------------------------------------------
//  Validações
// -----------------------------------------------------

function normalizarEmail(valor) {
    const email = String(valor || "").trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) {
        throw new ErroValidacao("E-mail inválido.");
    }

    return email;
}

function normalizarNome(valor) {
    const nome = String(valor || "").replace(/[\u0000-\u001F]/g, "").trim();

    if (nome.length < 2 || nome.length > 80) {
        throw new ErroValidacao("Informe seu nome (entre 2 e 80 caracteres).");
    }

    return nome;
}

// O telefone é opcional na conta.
function normalizarTelefone(valor) {
    const digitos = String(valor || "").replace(/\D/g, "");

    if (digitos === "") {
        return "";
    }

    if (digitos.length < 10 || digitos.length > 11) {
        throw new ErroValidacao("Telefone inválido. Informe o DDD + número.");
    }

    return digitos;
}

function normalizarEndereco(e) {
    if (!e || typeof e !== "object") {
        throw new ErroValidacao("Endereço inválido.");
    }

    const campo = (nome, rotulo, obrigatorio = true) => {
        const texto = String(e[nome] === undefined || e[nome] === null ? "" : e[nome])
            .replace(/[\u0000-\u001F]/g, "")
            .trim();

        if (obrigatorio && !texto) {
            throw new ErroValidacao(`Preencha o campo "${rotulo}" do endereço.`);
        }

        if (texto.length > 150) {
            throw new ErroValidacao(`O campo "${rotulo}" do endereço é longo demais.`);
        }

        return texto;
    };

    const cep = String(e.cep || "").replace(/\D/g, "");

    if (cep.length !== 8) {
        throw new ErroValidacao("CEP inválido.");
    }

    const estado = campo("estado", "Estado").toUpperCase();

    if (!estadoValido(estado)) {
        throw new ErroValidacao("Estado inválido. Use a sigla, por exemplo: RJ.");
    }

    return {
        cep,
        endereco: campo("endereco", "Endereço"),
        numero: campo("numero", "Número"),
        complemento: campo("complemento", "Complemento", false),
        bairro: campo("bairro", "Bairro"),
        cidade: campo("cidade", "Cidade"),
        estado
    };
}

function paraPublico(linha) {
    return {
        id: linha.id,
        nome: linha.nome,
        email: linha.email,
        telefone: linha.telefone || "",
        endereco: linha.endereco || null,
        criado_em: linha.criado_em
    };
}

// -----------------------------------------------------
//  Contas
// -----------------------------------------------------

async function buscarPorEmail(email) {
    const linhas = await db.selecionar("clientes", {
        filtros: { email: db.filtro.eq(email) }, limite: 1
    });

    return linhas[0] || null;
}

async function buscarPorId(id) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) {
        return null;
    }

    const linhas = await db.selecionar("clientes", {
        filtros: { id: db.filtro.eq(id) }, limite: 1
    });

    return linhas[0] || null;
}

async function cadastrar(dados) {
    const nome = normalizarNome(dados.nome);
    const email = normalizarEmail(dados.email);
    const senha = validarSenha(dados.senha);
    const telefone = normalizarTelefone(dados.telefone);

    if (await buscarPorEmail(email)) {
        throw new ErroValidacao("Já existe uma conta com este e-mail. Entre na sua conta ou use outro e-mail.");
    }

    try {
        const [criado] = await db.inserir("clientes", {
            nome, email, telefone, senha_hash: await hashSenha(senha)
        });

        return paraPublico(criado);

    } catch (erro) {
        // dois cadastros ao mesmo tempo com o mesmo e-mail
        if (erro.status === 409) {
            throw new ErroValidacao("Já existe uma conta com este e-mail. Entre na sua conta ou use outro e-mail.");
        }

        throw erro;
    }
}

// Devolve o cliente se e-mail e senha conferem; senão, null.
async function entrar(emailDigitado, senha) {
    let email;

    try {
        email = normalizarEmail(emailDigitado);
    } catch (erro) {
        await gastarTempoDeSenha(String(senha || ""));
        return null;
    }

    const linha = await buscarPorEmail(email);

    if (!linha) {
        await gastarTempoDeSenha(String(senha || ""));
        return null;
    }

    if (!(await conferirSenha(String(senha || ""), linha.senha_hash))) {
        return null;
    }

    db.atualizar("clientes", { id: db.filtro.eq(linha.id) }, { ultimo_acesso: new Date().toISOString() })
        .catch(() => {});

    return paraPublico(linha);
}

async function atualizarDados(id, dados) {
    const mudancas = {};

    if (dados.nome !== undefined) mudancas.nome = normalizarNome(dados.nome);
    if (dados.telefone !== undefined) mudancas.telefone = normalizarTelefone(dados.telefone);

    if (dados.endereco !== undefined) {
        mudancas.endereco = dados.endereco === null ? null : normalizarEndereco(dados.endereco);
    }

    if (Object.keys(mudancas).length === 0) {
        throw new ErroValidacao("Nada para atualizar.");
    }

    const [linha] = await db.atualizar("clientes", { id: db.filtro.eq(id) }, mudancas);

    if (!linha) {
        throw new ErroValidacao("Conta não encontrada.");
    }

    return paraPublico(linha);
}

async function alterarSenha(id, senhaAtual, senhaNova, tokenAtual) {
    const linha = await buscarPorId(id);

    if (!linha || !(await conferirSenha(String(senhaAtual || ""), linha.senha_hash))) {
        throw new ErroValidacao("A senha atual está incorreta.");
    }

    validarSenha(senhaNova, "A nova senha");

    await db.atualizar("clientes", { id: db.filtro.eq(id) }, { senha_hash: await hashSenha(senhaNova) });

    // Desconecta todos os outros aparelhos, mantém este.
    const filtros = { cliente_id: db.filtro.eq(id) };

    if (tokenAtual) {
        filtros.token_hash = db.filtro.diferente(hashDoToken(tokenAtual));
    }

    await db.excluir("sessoes", filtros);
}

async function excluirConta(id, senha) {
    const linha = await buscarPorId(id);

    if (!linha || !(await conferirSenha(String(senha || ""), linha.senha_hash))) {
        throw new ErroValidacao("A senha está incorreta.");
    }

    // As sessões somem junto; os pedidos ficam (para registro de vendas),
    // mas deixam de estar ligados a esta conta.
    await db.excluir("clientes", { id: db.filtro.eq(id) });
}

// -----------------------------------------------------
//  Sessões
// -----------------------------------------------------

function hashDoToken(token) {
    return crypto.createHash("sha256").update(String(token)).digest("hex");
}

async function criarSessao(clienteId) {
    const token = crypto.randomBytes(32).toString("base64url");

    await db.inserir("sessoes", {
        token_hash: hashDoToken(token),
        cliente_id: clienteId,
        expira_em: new Date(Date.now() + VALIDADE_SESSAO_MS).toISOString()
    });

    // faxina de sessões vencidas (sem atrasar a resposta)
    db.excluir("sessoes", { expira_em: `lt.${new Date().toISOString()}` }).catch(() => {});

    return token;
}

async function encerrarSessao(token) {
    if (!token) return;

    await db.excluir("sessoes", { token_hash: db.filtro.eq(hashDoToken(token)) });
}

function lerCookie(req, nome) {
    const cabecalho = req.headers.cookie || "";

    for (const parte of cabecalho.split(";")) {
        const posicao = parte.indexOf("=");

        if (posicao > 0 && parte.slice(0, posicao).trim() === nome) {
            return parte.slice(posicao + 1).trim();
        }
    }

    return null;
}

function tokenDaRequisicao(req) {
    const token = lerCookie(req, NOME_COOKIE);

    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

// Quem está conectado nesta requisição (ou null). Consulta o banco uma
// vez por requisição.
async function clienteDaRequisicao(req) {
    if (req._clienteCarregado) {
        return req._cliente;
    }

    req._clienteCarregado = true;
    req._cliente = null;

    const token = tokenDaRequisicao(req);

    if (!token) {
        return null;
    }

    const sessoes = await db.selecionar("sessoes", {
        filtros: {
            token_hash: db.filtro.eq(hashDoToken(token)),
            expira_em: `gt.${new Date().toISOString()}`
        },
        limite: 1
    });

    if (!sessoes[0]) {
        return null;
    }

    const linha = await buscarPorId(sessoes[0].cliente_id);

    req._cliente = linha ? paraPublico(linha) : null;

    return req._cliente;
}

// -----------------------------------------------------
//  Pedidos da conta
// -----------------------------------------------------

async function meusPedidos(clienteId) {
    return db.selecionarTudo("pedidos", {
        colunas: "referencia,criado_em,status,itens,subtotal,frete,total,pago_em,enviado_em",
        filtros: { cliente_id: db.filtro.eq(clienteId) },
        ordem: "criado_em.desc"
    });
}

// -----------------------------------------------------
//  Para o painel da loja
// -----------------------------------------------------

async function listarParaPainel(pedidos) {
    const linhas = await db.selecionarTudo("clientes", {
        colunas: "id,nome,email,telefone,criado_em,ultimo_acesso",
        ordem: "criado_em.desc"
    });

    const resumo = new Map();

    for (const p of pedidos) {
        if (!p.cliente_id) continue;

        const r = resumo.get(p.cliente_id) || { pedidos: 0, comprado: 0 };
        r.pedidos++;

        if (["pago", "enviado"].includes(p.status)) {
            r.comprado = Math.round((r.comprado + Number(p.total)) * 100) / 100;
        }

        resumo.set(p.cliente_id, r);
    }

    return linhas.map(c => ({
        ...c,
        pedidos: (resumo.get(c.id) || { pedidos: 0 }).pedidos,
        comprado: (resumo.get(c.id) || { comprado: 0 }).comprado
    }));
}

// Como não há envio de e-mail, "esqueci a senha" é resolvido pela loja:
// gera uma senha provisória, que o cliente troca ao entrar.
async function gerarSenhaProvisoria(id) {
    const linha = await buscarPorId(id);

    if (!linha) {
        throw new ErroValidacao("Cliente não encontrado.");
    }

    const alfabeto = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let senha = "";

    for (const byte of crypto.randomBytes(10)) {
        senha += alfabeto[byte % alfabeto.length];
    }

    await db.atualizar("clientes", { id: db.filtro.eq(id) }, { senha_hash: await hashSenha(senha) });
    await db.excluir("sessoes", { cliente_id: db.filtro.eq(id) });

    return senha;
}

async function excluirPeloPainel(id) {
    if (!(await buscarPorId(id))) {
        throw new ErroValidacao("Cliente não encontrado.");
    }

    await db.excluir("clientes", { id: db.filtro.eq(id) });
}

module.exports = {
    NOME_COOKIE,
    VALIDADE_SESSAO_MS,
    hashSenha,
    conferirSenha,
    cadastrar,
    entrar,
    atualizarDados,
    alterarSenha,
    excluirConta,
    criarSessao,
    encerrarSessao,
    tokenDaRequisicao,
    clienteDaRequisicao,
    normalizarEndereco,
    meusPedidos,
    listarParaPainel,
    gerarSenhaProvisoria,
    excluirPeloPainel
};
