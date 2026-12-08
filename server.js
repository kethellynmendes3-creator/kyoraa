require("dotenv").config({ path: require("path").join(__dirname, ".env"), quiet: true });

const path = require("path");
const express = require("express");
const { randomUUID, timingSafeEqual } = require("crypto");
const { MercadoPagoConfig, Preference, Payment } = require("mercadopago");

const { calcularPedido } = require("./pedidos");
const { estadoValido } = require("./frete");
const { salvarPedido } = require("./armazenamento");
const catalogo = require("./catalogo");
const adminApi = require("./adminApi");
const configuracao = require("./configuracao");
const contaApi = require("./contaApi");
const clientes = require("./clientes");
const banco = require("./supabase");
const { aplicarPagamento } = require("./webhook");

const PORT = process.env.PORT || 3000;

// Endereço público do site. No Render ele é descoberto sozinho; depois que
// você ligar o seu domínio, defina BASE_URL com ele (ex.: https://kyora.com.br).
const BASE_URL = (
    process.env.BASE_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    `http://localhost:${PORT}`
).replace(/\/$/, "");

const PASTA_PUBLICA = path.join(__dirname, "public");

if (!process.env.ADMIN_SENHA || process.env.ADMIN_SENHA.length < 8) {
    console.warn("⚠️  ADMIN_SENHA ausente (ou com menos de 8 caracteres) — o painel em /admin ficará desativado.");
}

if (!process.env.MP_ACCESS_TOKEN) {
    console.warn("⚠️  MP_ACCESS_TOKEN não encontrado — o pagamento não vai funcionar.");
}

if (!banco.configurado()) {
    console.warn("⚠️  SUPABASE_URL / SUPABASE_SECRET_KEY não encontrados — a loja não vai funcionar.");
}

const app = express();

app.disable("x-powered-by");

// Em hospedagens como o Render o servidor fica atrás de um proxy: sem isto,
// todos os visitantes pareceriam ter o mesmo endereço (e o bloqueio de
// tentativas de senha pegaria todo mundo junto).
if (process.env.RENDER || process.env.TRUST_PROXY) {
    app.set("trust proxy", 1);
}

app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("X-Frame-Options", "SAMEORIGIN");
    next();
});

// A senha do painel é exigida ANTES de qualquer leitura de dados enviados.
app.use("/admin", exigirSenha);

// Envio de fotos: aceita corpo maior (a foto já chega reduzida pelo painel).
app.use("/admin/api/fotos", express.json({ limit: "9mb" }));

app.use(express.json({ limit: "20kb" }));

// Endereços antigos das páginas de produtos continuam funcionando.
app.get("/cortadores-tematicos.html", (req, res) => res.redirect(301, "/categoria.html?c=cortadores-tematicos"));
app.get("/carimbo-brigadeiro.html", (req, res) => res.redirect(301, "/categoria.html?c=carimbos"));

// Só a pasta "public" fica acessível pelo navegador.
// (server.js, .env e os dados dos pedidos ficam protegidos.)
app.use(express.static(PASTA_PUBLICA));

// -----------------------------------------------------
//  Painel da loja (protegido por senha)
// -----------------------------------------------------

const tentativasErradas = new Map(); // ip -> { quantidade, bloqueadoAte }

function senhaConfere(informada) {
    const esperada = Buffer.from(process.env.ADMIN_SENHA || "");
    const recebida = Buffer.from(String(informada));

    return esperada.length === recebida.length && timingSafeEqual(esperada, recebida);
}

function exigirSenha(req, res, next) {
    const senha = process.env.ADMIN_SENHA;

    if (!senha || senha.length < 8) {
        return res.status(503).send(
            "Painel desativado: defina ADMIN_SENHA nas variáveis do servidor (mínimo 8 caracteres)."
        );
    }

    const ip = req.ip;
    const registro = tentativasErradas.get(ip) || { quantidade: 0, bloqueadoAte: 0 };

    if (registro.bloqueadoAte > Date.now()) {
        return res.status(429).send("Muitas tentativas. Aguarde alguns minutos.");
    }

    const cabecalho = req.headers.authorization || "";
    let informada = "";

    if (cabecalho.startsWith("Basic ")) {
        const decodificado = Buffer.from(cabecalho.slice(6), "base64").toString("utf-8");
        informada = decodificado.slice(decodificado.indexOf(":") + 1);
    }

    if (informada && senhaConfere(informada)) {
        tentativasErradas.delete(ip);
        return next();
    }

    if (cabecalho) {
        registro.quantidade++;

        if (registro.quantidade >= 5) {
            registro.quantidade = 0;
            registro.bloqueadoAte = Date.now() + 15 * 60 * 1000;
        }

        tentativasErradas.set(ip, registro);
    }

    res.set("WWW-Authenticate", 'Basic realm="KYORA - Painel", charset="UTF-8"');
    res.status(401).send("Acesso restrito.");
}

// -----------------------------------------------------
//  Funções auxiliares
// -----------------------------------------------------

function clienteMercadoPago() {
    return new MercadoPagoConfig({
        accessToken: process.env.MP_ACCESS_TOKEN
    });
}

function apenasDigitos(texto) {
    return String(texto || "").replace(/\D/g, "");
}

function validarCliente(cliente) {
    if (!cliente || typeof cliente !== "object") {
        return "Dados do cliente não encontrados.";
    }

    const obrigatorios = [
        "nome", "email", "telefone", "cep",
        "endereco", "numero", "bairro", "cidade", "estado"
    ];

    for (const campo of obrigatorios) {
        if (typeof cliente[campo] !== "string" || !cliente[campo].trim()) {
            return "Preencha corretamente todos os campos obrigatórios.";
        }

        if (cliente[campo].length > 150) {
            return "Um dos campos está longo demais.";
        }
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cliente.email.trim())) {
        return "E-mail inválido.";
    }

    const telefone = apenasDigitos(cliente.telefone);
    if (telefone.length < 10 || telefone.length > 11) {
        return "Telefone inválido. Informe o DDD + número.";
    }

    if (apenasDigitos(cliente.cep).length !== 8) {
        return "CEP inválido.";
    }

    if (!estadoValido(cliente.estado)) {
        return "Estado inválido. Use a sigla, por exemplo: RJ.";
    }

    return null;
}

// Consulta o CEP no servidor, para o frete não depender só do
// que o navegador do cliente informou.
async function consultarCep(cep) {
    const controle = new AbortController();
    const limite = setTimeout(() => controle.abort(), 4000);

    try {
        const resposta = await fetch(
            `https://viacep.com.br/ws/${cep}/json/`,
            { signal: controle.signal }
        );
        const dados = await resposta.json();

        if (dados.erro) {
            return { encontrado: false };
        }

        return { encontrado: true, uf: dados.uf };

    } catch (erro) {
        return { indisponivel: true };

    } finally {
        clearTimeout(limite);
    }
}

// -----------------------------------------------------
//  Rotas
// -----------------------------------------------------

// Também serve para manter o banco "acordado" (o Supabase grátis pausa
// projetos parados): quem consultar este endereço de tempos em tempos
// (por exemplo, um monitor gratuito) mantém tudo ativo.
let ultimoStatusBanco = { quando: 0, problemas: [] };

async function statusDoBanco() {
    // resultado bom vale por 1 minuto; um problema só por 5 segundos
    const validade = ultimoStatusBanco.problemas.length === 0 ? 60000 : 5000;

    if (Date.now() - ultimoStatusBanco.quando < validade) {
        return ultimoStatusBanco.problemas;
    }

    const problemas = await banco.diagnostico();
    ultimoStatusBanco = { quando: Date.now(), problemas };

    return problemas;
}

app.get("/status", async (req, res) => {
    let problemas;

    try {
        problemas = await statusDoBanco();
    } catch (erro) {
        problemas = [erro.message];
    }

    res.json({
        funcionando: true,
        banco: problemas.length === 0 ? "ok" : "erro",
        problemas: problemas
    });
});

// Calcula o pedido. Se "estado" for enviado, inclui o frete da região.
app.post("/pedidos/calcular", async (req, res) => {
    try {
        const { carrinho, estado } = req.body;

        const pedido = await calcularPedido(carrinho, estado || undefined);

        res.json({ sucesso: true, pedido: pedido });

    } catch (erro) {
        if (erro instanceof banco.ErroSupabase) {
            console.error("Erro no banco ao calcular pedido:", erro.message);
            return res.status(503).json({
                sucesso: false,
                mensagem: "A loja está indisponível no momento. Tente novamente em instantes.",
                ids_invalidos: []
            });
        }

        res.status(400).json({
            sucesso: false,
            mensagem: erro.message,
            ids_invalidos: erro.idsInvalidos || []
        });
    }
});

app.post("/pagamentos/criar", async (req, res) => {
    try {
        const { cliente, carrinho } = req.body;

        // Quem está conectado (opcional: comprar sem conta continua valendo).
        const contaDoCliente = await clientes.clienteDaRequisicao(req).catch(() => null);

        const erroCliente = validarCliente(cliente);
        if (erroCliente) {
            return res.status(400).json({ sucesso: false, mensagem: erroCliente });
        }

        if (!process.env.MP_ACCESS_TOKEN) {
            console.error("MP_ACCESS_TOKEN ausente nas variáveis do servidor");
            return res.status(500).json({
                sucesso: false,
                mensagem: "Pagamento indisponível no momento."
            });
        }

        // O estado usado no frete vem do CEP (consultado aqui no servidor).
        const cep = apenasDigitos(cliente.cep);
        const consulta = await consultarCep(cep);

        if (consulta.encontrado === false) {
            return res.status(400).json({ sucesso: false, mensagem: "CEP não encontrado." });
        }

        const estadoFrete = consulta.encontrado
            ? consulta.uf
            : cliente.estado; // ViaCEP fora do ar: usa o estado informado

        const pedido = await calcularPedido(carrinho, estadoFrete);
        const referencia = randomUUID();

        const itens = pedido.itens.map(item => ({
            id: item.id,
            title: item.nome,
            quantity: item.quantidade,
            unit_price: item.preco,
            currency_id: "BRL"
        }));

        if (pedido.frete.valor > 0) {
            itens.push({
                id: "frete",
                title: `Frete — região ${pedido.frete.regiao_nome}`,
                quantity: 1,
                unit_price: pedido.frete.valor,
                currency_id: "BRL"
            });
        }

        const body = {
            items: itens,
            payer: {
                name: cliente.nome.trim(),
                email: cliente.email.trim()
            },
            external_reference: referencia,
            statement_descriptor: "KYORA",
            back_urls: {
                success: `${BASE_URL}/pagamento/sucesso`,
                pending: `${BASE_URL}/pagamento/pendente`,
                failure: `${BASE_URL}/pagamento/falha`
            }
        };

        // O retorno automático só é aceito pelo Mercado Pago com site em HTTPS.
        if (BASE_URL.startsWith("https://")) {
            body.auto_return = "approved";
        }

        // O Mercado Pago só consegue avisar endereços públicos (https).
        if (BASE_URL.startsWith("https://")) {
            body.notification_url = `${BASE_URL}/pagamentos/webhook`;
        }

        const resultado = await new Preference(clienteMercadoPago()).create({
            body,
            requestOptions: { idempotencyKey: randomUUID() }
        });

        if (!resultado.init_point) {
            throw new Error("O Mercado Pago não devolveu o link de pagamento.");
        }

        // Guarda o pedido ANTES de mandar o cliente pagar: se a gravação
        // falhar, o cliente nem chega a pagar (e nada se perde).
        await salvarPedido({
            referencia: referencia,
            preferencia_id: resultado.id,
            criado_em: new Date().toISOString(),
            status: "aguardando_pagamento",
            cliente: {
                nome: cliente.nome.trim(),
                email: cliente.email.trim(),
                telefone: cliente.telefone.trim(),
                cep: cep,
                endereco: cliente.endereco.trim(),
                numero: cliente.numero.trim(),
                complemento: (cliente.complemento || "").trim(),
                bairro: cliente.bairro.trim(),
                cidade: cliente.cidade.trim(),
                estado: pedido.frete.estado
            },
            itens: pedido.itens,
            subtotal: pedido.subtotal,
            frete: pedido.frete,
            total: pedido.total,
            cliente_id: contaDoCliente ? contaDoCliente.id : null
        });

        // Se pediu, guarda estes dados na conta (não atrapalha o pagamento se falhar).
        if (contaDoCliente && req.body.salvar_dados === true) {
            clientes.atualizarDados(contaDoCliente.id, {
                telefone: cliente.telefone,
                endereco: {
                    cep, endereco: cliente.endereco, numero: cliente.numero,
                    complemento: cliente.complemento || "", bairro: cliente.bairro,
                    cidade: cliente.cidade, estado: pedido.frete.estado
                }
            }).catch(erro => console.warn("Não foi possível salvar os dados na conta:", erro.message));
        }

        res.json({
            sucesso: true,
            checkout_url: resultado.init_point,
            pedido_id: referencia
        });

    } catch (erro) {
        console.error("Erro ao criar pagamento:", erro);

        const erroDeValidacao =
            !(erro instanceof banco.ErroSupabase) &&
            /carrinho|Produto|produtos|Quantidade|Estado|Carrinho/.test(erro.message);

        res.status(erroDeValidacao ? 400 : 500).json({
            sucesso: false,
            mensagem: erroDeValidacao
                ? erro.message
                : "Não foi possível iniciar o pagamento."
        });
    }
});


// Catálogo que a vitrine mostra (só o que está visível).
app.get("/api/catalogo", async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
        res.json({ sucesso: true, categorias: await catalogo.catalogoPublico() });
    } catch (erro) {
        console.error("Erro ao carregar o catálogo:", erro.message);
        res.status(503).json({ sucesso: false, mensagem: "Produtos indisponíveis no momento." });
    }
});

// Conta do cliente (cadastro, entrar, meus pedidos...).
app.use("/api/conta", contaApi);

// Contato da loja (WhatsApp, Instagram, e-mail) para as páginas do site.
app.get("/api/loja", async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
        res.json({ sucesso: true, loja: await configuracao.publico() });
    } catch (erro) {
        console.error("Erro ao carregar o contato da loja:", erro.message);
        res.status(503).json({ sucesso: false, mensagem: "Contato indisponível no momento." });
    }
});

// O Mercado Pago avisa aqui quando algo acontece com um pagamento.
// O aviso só traz o número do pagamento: quem confirma o que
// aconteceu de verdade é o Mercado Pago, consultado por nós.
app.post("/pagamentos/webhook", async (req, res) => {
    const tipo = (req.body && req.body.type) || req.query.type || req.query.topic;
    const id = (req.body && req.body.data && req.body.data.id)
        || req.query["data.id"]
        || req.query.id;

    // Outros tipos de aviso não nos interessam.
    if (tipo !== "payment" || !/^\d{1,20}$/.test(String(id || ""))) {
        return res.sendStatus(200);
    }

    try {
        const pagamento = await new Payment(clienteMercadoPago()).get({ id: String(id) });
        const resultado = await aplicarPagamento(pagamento);

        console.log(
            `Webhook: pagamento ${id} (${pagamento.status}) —`,
            resultado.motivo
        );

        res.sendStatus(200);

    } catch (erro) {
        const naoExiste = erro && (erro.status === 404 || erro.statusCode === 404);

        if (naoExiste) {
            console.warn(`Webhook: pagamento ${id} não encontrado no Mercado Pago.`);
            return res.sendStatus(200);
        }

        // Qualquer outro erro: responde 500 para o Mercado Pago tentar de novo.
        console.error("Erro no webhook:", erro);
        res.sendStatus(500);
    }
});


// Páginas para onde o Mercado Pago devolve o cliente depois de pagar.
for (const resultado of ["sucesso", "pendente", "falha"]) {
    app.get(`/pagamento/${resultado}`, (req, res) => {
        res.sendFile(path.join(PASTA_PUBLICA, "pagamento-retorno.html"));
    });
}

// -----------------------------------------------------
//  Painel (a senha já foi exigida lá em cima)
// -----------------------------------------------------

app.get("/admin", (req, res) => res.redirect("/admin/resumo.html"));
app.use("/admin", express.static(path.join(__dirname, "admin"), { index: false }));
app.use("/admin/api", adminApi);

// Erros de leitura do corpo da requisição (JSON quebrado, arquivo grande demais...)
app.use((erro, req, res, next) => {
    if (erro && erro.type === "entity.too.large") {
        return res.status(413).json({ sucesso: false, mensagem: "Arquivo grande demais." });
    }

    if (erro && erro.type === "entity.parse.failed") {
        return res.status(400).json({ sucesso: false, mensagem: "Dados inválidos." });
    }

    console.error("Erro:", erro);
    res.status(500).json({ sucesso: false, mensagem: "Erro inesperado no servidor." });
});

// -----------------------------------------------------
//  Inicialização
// -----------------------------------------------------

// Confere o banco e coloca os produtos iniciais na primeira vez.
// Se o banco ainda não estiver pronto, avisa o que falta e tenta de novo.
const REPETIR_EM_MS = Number(process.env.KYORA_REPETIR_MS) || 30000;

async function prepararBanco() {
    try {
        const problemas = await banco.diagnostico();

        if (problemas.length > 0) {
            console.error("⚠️  Banco de dados ainda não está pronto:");
            problemas.forEach(p => console.error("   - " + p));
            setTimeout(prepararBanco, REPETIR_EM_MS);
            return;
        }

        await banco.garantirBucket(catalogo.BUCKET);

        if (await catalogo.garantirDadosIniciais()) {
            console.log("Produtos iniciais cadastrados no banco.");
        }

        ultimoStatusBanco = { quando: 0, problemas: [] };
        console.log("Banco de dados conectado.");

    } catch (erro) {
        console.error("⚠️  Falha ao preparar o banco:", erro.message);
        setTimeout(prepararBanco, REPETIR_EM_MS);
    }
}

app.listen(PORT, () => {
    console.log(`KYORA rodando na porta ${PORT} (${BASE_URL})`);
    prepararBanco();

    // A cada 6 horas faz uma consulta leve, para o banco nunca ficar "parado".
    setInterval(() => {
        banco.selecionar("loja", { colunas: "id", limite: 1 }).catch(() => {});
    }, 6 * 60 * 60 * 1000).unref();
});
