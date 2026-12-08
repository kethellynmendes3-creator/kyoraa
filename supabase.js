// =====================================================
//  Conexão com o Supabase (banco de dados + fotos)
//  Fala direto com a API do Supabase, sem biblioteca extra.
//
//  Variáveis (configuradas no Render):
//    SUPABASE_URL          endereço do projeto (https://xxxx.supabase.co)
//    SUPABASE_SECRET_KEY   chave secreta ("Secret key", sb_secret_...)
//                          (também aceita SUPABASE_SERVICE_ROLE_KEY)
// =====================================================

class ErroSupabase extends Error {
    constructor(mensagem, detalhes = {}) {
        super(mensagem);
        this.status = detalhes.status || 0;
        this.codigo = detalhes.codigo || "";
        this.detalhes = detalhes.detalhes || "";
    }
}

function configuracao() {
    const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
    const chave = (
        process.env.SUPABASE_SECRET_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SUPABASE_SERVICE_KEY ||
        ""
    ).trim();

    return { url, chave };
}

function configurado() {
    const { url, chave } = configuracao();
    return Boolean(url && chave);
}

function urlBase() {
    return configuracao().url;
}

function cabecalhos(extra) {
    const { chave } = configuracao();
    const cabecalho = { apikey: chave, ...extra };

    // As chaves novas (sb_secret_...) NÃO são JWT: vão só em "apikey".
    // As chaves antigas (service_role) são JWT e também vão em Authorization.
    if (chave.startsWith("eyJ")) {
        cabecalho.Authorization = "Bearer " + chave;
    }

    return cabecalho;
}

function traduzirErro(status, corpo, caminho) {
    const mensagem = (corpo && (corpo.message || corpo.error || corpo.msg)) || "";
    const codigo = (corpo && (corpo.code || corpo.statusCode)) || "";
    const texto = String(mensagem);

    if (status === 401 || status === 403 || /invalid api key|invalid jwt|apikey/i.test(texto)) {
        return "O Supabase recusou a chave (verifique SUPABASE_URL e SUPABASE_SECRET_KEY).";
    }

    if (
        codigo === "PGRST205" || codigo === "42P01" || codigo === "PGRST204" ||
        /could not find the table|does not exist|schema cache/i.test(texto)
    ) {
        return "As tabelas do banco ainda não foram criadas. Rode o arquivo supabase-setup.sql no Supabase (SQL Editor).";
    }

    return texto || `Erro ${status} ao falar com o Supabase (${caminho}).`;
}

async function chamar(metodo, caminho, opcoes = {}) {
    const { url } = configuracao();

    if (!configurado()) {
        throw new ErroSupabase(
            "Supabase não configurado: defina SUPABASE_URL e SUPABASE_SECRET_KEY."
        );
    }

    const consulta = opcoes.consulta && opcoes.consulta.length
        ? "?" + new URLSearchParams(opcoes.consulta).toString()
        : "";

    const tentativas = metodo === "GET" ? 3 : 1;
    let ultimoErro;

    for (let tentativa = 1; tentativa <= tentativas; tentativa++) {
        const controle = new AbortController();
        const limite = setTimeout(() => controle.abort(), opcoes.limiteMs || 15000);

        try {
            const resposta = await fetch(url + caminho + consulta, {
                method: metodo,
                headers: cabecalhos(opcoes.cabecalhos),
                body: opcoes.corpo,
                signal: controle.signal
            });

            const texto = await resposta.text();
            let dados = null;

            if (texto) {
                try { dados = JSON.parse(texto); } catch (erro) { dados = null; }
            }

            if (!resposta.ok) {
                // falhas temporárias do servidor: tenta de novo (só leitura)
                if ([502, 503, 504].includes(resposta.status) && tentativa < tentativas) {
                    await new Promise(r => setTimeout(r, 400 * tentativa));
                    continue;
                }

                throw new ErroSupabase(traduzirErro(resposta.status, dados, caminho), {
                    status: resposta.status,
                    codigo: (dados && dados.code) || "",
                    detalhes: (dados && (dados.details || dados.hint)) || ""
                });
            }

            return dados;

        } catch (erro) {
            if (erro instanceof ErroSupabase) {
                throw erro;
            }

            ultimoErro = new ErroSupabase(
                erro.name === "AbortError"
                    ? "O Supabase demorou demais para responder."
                    : "Não foi possível conectar ao Supabase (verifique SUPABASE_URL)."
            );

            if (tentativa < tentativas) {
                await new Promise(r => setTimeout(r, 400 * tentativa));
            }

        } finally {
            clearTimeout(limite);
        }
    }

    throw ultimoErro;
}

// -----------------------------------------------------
//  Banco de dados (API REST / PostgREST)
// -----------------------------------------------------

// Filtros: { coluna: "eq.valor" }. Use os ajudantes abaixo.
const filtro = {
    eq: (valor) => `eq.${valor}`,
    diferente: (valor) => `neq.${valor}`,
    em: (lista) => `in.(${lista.join(",")})`,
    contem: (valor) => `cs.${JSON.stringify(valor)}`
};

function montarFiltros(filtros) {
    return Object.entries(filtros || {}).map(([coluna, valor]) => [coluna, valor]);
}

async function selecionar(tabela, opcoes = {}) {
    const consulta = [["select", opcoes.colunas || "*"], ...montarFiltros(opcoes.filtros)];

    if (opcoes.ordem) consulta.push(["order", opcoes.ordem]);
    if (opcoes.limite !== undefined) consulta.push(["limit", String(opcoes.limite)]);
    if (opcoes.deslocamento) consulta.push(["offset", String(opcoes.deslocamento)]);

    return (await chamar("GET", `/rest/v1/${tabela}`, { consulta })) || [];
}

// Busca todas as linhas, em páginas (o Supabase devolve no máximo 1000 por vez).
async function selecionarTudo(tabela, opcoes = {}) {
    const pagina = 1000;
    const linhas = [];

    for (let deslocamento = 0; ; deslocamento += pagina) {
        const parte = await selecionar(tabela, { ...opcoes, limite: pagina, deslocamento });
        linhas.push(...parte);

        if (parte.length < pagina) {
            return linhas;
        }
    }
}

// opcoes: { ignorarDuplicados, atualizarDuplicados, conflito }
async function inserir(tabela, linhas, opcoes = {}) {
    const preferencias = ["return=representation"];
    const consulta = [];

    if (opcoes.atualizarDuplicados) preferencias.push("resolution=merge-duplicates");
    if (opcoes.ignorarDuplicados) preferencias.push("resolution=ignore-duplicates");
    if (opcoes.conflito) consulta.push(["on_conflict", opcoes.conflito]);

    return (await chamar("POST", `/rest/v1/${tabela}`, {
        consulta,
        cabecalhos: { "Content-Type": "application/json", Prefer: preferencias.join(",") },
        corpo: JSON.stringify(linhas)
    })) || [];
}

async function atualizar(tabela, filtros, mudancas) {
    return (await chamar("PATCH", `/rest/v1/${tabela}`, {
        consulta: montarFiltros(filtros),
        cabecalhos: { "Content-Type": "application/json", Prefer: "return=representation" },
        corpo: JSON.stringify(mudancas)
    })) || [];
}

async function excluir(tabela, filtros) {
    return (await chamar("DELETE", `/rest/v1/${tabela}`, {
        consulta: montarFiltros(filtros),
        cabecalhos: { Prefer: "return=representation" }
    })) || [];
}

// -----------------------------------------------------
//  Fotos (Supabase Storage)
// -----------------------------------------------------

function urlPublica(bucket, nome) {
    return `${urlBase()}/storage/v1/object/public/${bucket}/${nome}`;
}

async function enviarArquivo(bucket, nome, conteudo, tipo) {
    await chamar("POST", `/storage/v1/object/${bucket}/${nome}`, {
        cabecalhos: {
            "Content-Type": tipo,
            "Cache-Control": "max-age=31536000",
            "x-upsert": "false"
        },
        corpo: conteudo,
        limiteMs: 30000
    });

    return urlPublica(bucket, nome);
}

async function removerArquivos(bucket, nomes) {
    if (!nomes.length) {
        return;
    }

    await chamar("DELETE", `/storage/v1/object/${bucket}`, {
        cabecalhos: { "Content-Type": "application/json" },
        corpo: JSON.stringify({ prefixes: nomes })
    });
}

// Cria a pasta de fotos se ainda não existir (o SQL também cria).
async function garantirBucket(bucket) {
    try {
        await chamar("GET", `/storage/v1/bucket/${bucket}`);
        return true;
    } catch (erro) {
        // não existe (ou não temos como consultar): tenta criar
    }

    try {
        await chamar("POST", "/storage/v1/bucket", {
            cabecalhos: { "Content-Type": "application/json" },
            corpo: JSON.stringify({
                id: bucket,
                name: bucket,
                public: true,
                file_size_limit: 6291456,
                allowed_mime_types: ["image/jpeg", "image/png", "image/webp"]
            })
        });
        return true;
    } catch (erro) {
        return /already exists|duplicate/i.test(erro.message) || erro.status === 409;
    }
}

// Confere se tudo está pronto. Devolve uma lista de problemas (vazia = tudo certo).
async function diagnostico() {
    const problemas = [];

    if (!configurado()) {
        return ["Defina SUPABASE_URL e SUPABASE_SECRET_KEY nas variáveis do servidor."];
    }

    for (const tabela of ["categorias", "produtos", "pedidos", "loja", "clientes", "sessoes"]) {
        try {
            await selecionar(tabela, { colunas: "*", limite: 1 });
        } catch (erro) {
            problemas.push(`Tabela "${tabela}": ${erro.message}`);

            // se a chave ou a conexão estão erradas, não adianta testar as outras
            if (/chave|conectar|demorou/i.test(erro.message)) {
                break;
            }
        }
    }

    return problemas;
}

module.exports = {
    ErroSupabase,
    configurado,
    urlBase,
    filtro,
    selecionar,
    selecionarTudo,
    inserir,
    atualizar,
    excluir,
    urlPublica,
    enviarArquivo,
    removerArquivos,
    garantirBucket,
    diagnostico
};
