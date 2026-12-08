// =====================================================
//  CATÁLOGO DA KYORA (categorias e produtos)
//  Guardado no Supabase. As fotos enviadas pelo painel
//  ficam no Supabase Storage (pasta "fotos").
// =====================================================

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const db = require("./supabase");

const BUCKET = "fotos";
const PASTA_PUBLICA = path.join(__dirname, "public");

class ErroValidacao extends Error {}

// -----------------------------------------------------
//  Dados iniciais (os produtos que já existiam na loja)
// -----------------------------------------------------

function caminho(p) {
    return "/" + p.split("/").map(encodeURIComponent).join("/");
}

function dadosIniciais() {
    const cortador = (id, nome, descricao, fotos, ordem) => ({
        id, categoria_id: "cortadores-tematicos", nome, descricao, preco: 10,
        fotos: fotos.map(caminho), ativo: true, ordem
    });

    const carimbo = (id, nome, descricao, fotos, ordem) => ({
        id, categoria_id: "carimbos", nome, descricao, preco: 10,
        fotos: fotos.map(caminho), ativo: true, ordem
    });

    return {
        categorias: [
            {
                id: "carimbos",
                slug: "carimbos",
                nome: "Carimbos para brigadeiros",
                descricao: "Personalize seus doces com desenhos delicados.",
                imagem: caminho("produtos/carimbo fofo.webp"),
                ativa: true,
                ordem: 1
            },
            {
                id: "cortadores-tematicos",
                slug: "cortadores-tematicos",
                nome: "Cortadores temáticos",
                descricao: "Formatos criativos para suas produções.",
                imagem: caminho("cortadores/cortador biscoito de outono/produto cortador de biscoito de outono.webp"),
                ativa: true,
                ordem: 2
            }
        ],
        produtos: [
            cortador("outono", "Cortador de Biscoito de Outono",
                "Cortador temático para criar biscoitos decorados.",
                ["cortadores/cortador biscoito de outono/produto cortador de biscoito de outono.webp",
                 "cortadores/cortador biscoito de outono/produto cortador de biscoito outono 01.webp"], 1),
            cortador("toy-story", "Cortador Toy Story",
                "Cortador temático inspirado em Toy Story para criar biscoitos decorados.",
                ["cortadores/toy story/produto toy story.webp"], 2),
            cortador("dinossauro", "Cortador de Dinossauro",
                "Cortador temático de dinossauro para criar biscoitos decorados.",
                ["cortadores/dinossauro/dinossauro 01.webp",
                 "cortadores/dinossauro/dinossauro 02.webp"], 3),
            cortador("fazendinha", "Cortador de Fazendinha",
                "Cortador temático de fazendinha para criar biscoitos decorados.",
                ["cortadores/fazendinha/produto fazendinha.webp"], 4),
            cortador("hello-kitty", "Cortador Hello Kitty",
                "Cortador temático da Hello Kitty para criar biscoitos decorados.",
                ["cortadores/hello kitty/produto hello kitty 01.webp",
                 "cortadores/hello kitty/produto hello kitty 02.webp"], 5),
            cortador("stitch", "Cortador Stitch",
                "Cortador temático do Stitch para criar biscoitos decorados.",
                ["cortadores/stitch/produto stitch 01.webp",
                 "cortadores/stitch/produto stitch 02.webp",
                 "cortadores/stitch/produto stitch 03.webp"], 6),

            carimbo("carimbo-fofo", "Carimbo Fofo",
                "Carimbo decorativo para personalizar brigadeiros.",
                ["produtos/carimbo fofo.webp", "produtos/carimbo fofo 02.webp"], 1),
            carimbo("carimbo-frutinhas", "Carimbo Frutinhas",
                "Carimbo decorativo de frutinhas para personalizar doces.",
                ["carimbos/carimbo frutinhas 01.webp",
                 "carimbos/carimbo frutinha 02.webp",
                 "carimbos/carimbo frutinha 03.webp"], 2),
            carimbo("carimbo-letreiro", "Carimbo Letreiro",
                "Carimbo decorativo com letreiro para personalizar doces.",
                ["carimbos/carimbo letreiro 01.webp"], 3),
            carimbo("carimbo-toy-story", "Carimbo Toy Story",
                "Carimbo temático inspirado em Toy Story.",
                ["carimbos/carimbo toy story.webp"], 4)
        ]
    };
}

// Na primeira vez que o servidor liga, coloca os produtos iniciais no banco.
// Depois disso nunca mais mexe (assim, o que você apagar não volta sozinho).
async function garantirDadosIniciais() {
    const linhas = await db.selecionar("loja", { filtros: { id: "eq.1" } });

    if (linhas[0] && linhas[0].catalogo_iniciado) {
        return false;
    }

    const iniciais = dadosIniciais();

    await db.inserir("categorias", iniciais.categorias, { ignorarDuplicados: true, conflito: "id" });
    await db.inserir("produtos", iniciais.produtos, { ignorarDuplicados: true, conflito: "id" });
    await db.inserir("loja", { id: 1, catalogo_iniciado: true }, { atualizarDuplicados: true, conflito: "id" });

    invalidarCache();
    return true;
}

// -----------------------------------------------------
//  Conversão entre o banco e o formato usado pelo site
// -----------------------------------------------------

function paraCategoria(linha) {
    return {
        id: linha.id,
        slug: linha.slug,
        nome: linha.nome,
        descricao: linha.descricao,
        imagem: linha.imagem || "",
        ativa: linha.ativa,
        ordem: linha.ordem
    };
}

function paraProduto(linha) {
    return {
        id: linha.id,
        categoriaId: linha.categoria_id,
        nome: linha.nome,
        descricao: linha.descricao,
        preco: Number(linha.preco),
        fotos: Array.isArray(linha.fotos) ? linha.fotos : [],
        ativo: linha.ativo,
        ordem: linha.ordem,
        criado_em: linha.criado_em
    };
}

// -----------------------------------------------------
//  Cache curto da vitrine (a loja é lida muito mais do que editada)
// -----------------------------------------------------

const VALIDADE_CACHE_MS = 15000;
let cachePublico = null;

function invalidarCache() {
    cachePublico = null;
}

// -----------------------------------------------------
//  Validações
// -----------------------------------------------------

function limparTexto(valor, campo, { minimo = 0, maximo, multilinha = false }) {
    let texto = String(valor === undefined || valor === null ? "" : valor)
        .replace(/\r\n/g, "\n")
        .trim();

    // remove caracteres de controle (mantém quebra de linha quando permitido)
    texto = texto.replace(multilinha ? /[\u0000-\u0009\u000B-\u001F]/g : /[\u0000-\u001F]/g, "");

    if (texto.length < minimo) {
        throw new ErroValidacao(
            minimo === 1 ? `Preencha o campo "${campo}".` : `"${campo}" é curto demais.`
        );
    }

    if (texto.length > maximo) {
        throw new ErroValidacao(`"${campo}" pode ter no máximo ${maximo} caracteres.`);
    }

    return texto;
}

function validarPreco(valor) {
    const preco = Math.round(Number(valor) * 100) / 100;

    if (!Number.isFinite(preco) || preco <= 0 || preco > 100000) {
        throw new ErroValidacao("Informe um preço válido, maior que zero.");
    }

    return preco;
}

function prefixoFotos() {
    return `${db.urlBase()}/storage/v1/object/public/${BUCKET}/`;
}

function fotoValida(caminhoFoto) {
    if (typeof caminhoFoto !== "string" || caminhoFoto.length > 400) {
        return false;
    }

    // Foto enviada pelo painel (guardada no Supabase)
    if (db.urlBase() && caminhoFoto.startsWith(prefixoFotos())) {
        return /^[a-f0-9]{24}\.(jpg|png|webp)$/.test(caminhoFoto.slice(prefixoFotos().length));
    }

    // Foto que já faz parte do site (pasta public)
    if (!caminhoFoto.startsWith("/")) {
        return false;
    }

    let decodificado;
    try {
        decodificado = decodeURIComponent(caminhoFoto);
    } catch (erro) {
        return false;
    }

    if (decodificado.includes("..") || decodificado.includes("\\")) {
        return false;
    }

    if (!/\.(webp|jpe?g|png|gif)$/i.test(decodificado)) {
        return false;
    }

    const completo = path.join(PASTA_PUBLICA, decodificado);

    return completo.startsWith(PASTA_PUBLICA + path.sep) && fs.existsSync(completo);
}

function validarFotos(fotos) {
    if (!Array.isArray(fotos)) {
        throw new ErroValidacao("Lista de fotos inválida.");
    }

    if (fotos.length > 10) {
        throw new ErroValidacao("Cada produto pode ter no máximo 10 fotos.");
    }

    const unicas = [...new Set(fotos)];

    for (const foto of unicas) {
        if (!fotoValida(foto)) {
            throw new ErroValidacao("Uma das fotos não foi aceita. Envie a foto novamente.");
        }
    }

    return unicas;
}

// -----------------------------------------------------
//  Fotos enviadas pelo painel
// -----------------------------------------------------

const TAMANHO_MAXIMO_FOTO = 6 * 1024 * 1024;

const TIPOS = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

async function salvarFoto(dataUrl) {
    const prefixo = "base64,";
    const posicao = typeof dataUrl === "string" ? dataUrl.indexOf(prefixo) : -1;

    if (posicao === -1 || posicao > 60 || !dataUrl.startsWith("data:image/")) {
        throw new ErroValidacao("Arquivo de imagem inválido.");
    }

    const buffer = Buffer.from(dataUrl.slice(posicao + prefixo.length), "base64");

    if (buffer.length === 0 || buffer.length > TAMANHO_MAXIMO_FOTO) {
        throw new ErroValidacao("A imagem é grande demais (máximo 6 MB).");
    }

    // O tipo é descoberto pelo conteúdo do arquivo, não pelo que foi informado.
    let extensao = null;

    if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
        extensao = "jpg";
    } else if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) {
        extensao = "png";
    } else if (
        buffer.subarray(0, 4).toString("latin1") === "RIFF" &&
        buffer.subarray(8, 12).toString("latin1") === "WEBP"
    ) {
        extensao = "webp";
    }

    if (!extensao) {
        throw new ErroValidacao("Formato não aceito. Use JPG, PNG ou WebP.");
    }

    const nome = crypto.randomBytes(12).toString("hex") + "." + extensao;

    return db.enviarArquivo(BUCKET, nome, buffer, TIPOS[extensao]);
}

// Apaga do Supabase uma foto enviada pelo painel que ninguém mais usa.
// (Fotos que já faziam parte do site nunca são apagadas.)
async function limparFotosOrfas(urls) {
    const prefixo = prefixoFotos();
    const candidatas = [...new Set(urls)].filter(
        url => typeof url === "string" && url.startsWith(prefixo)
    );

    const apagar = [];

    for (const url of candidatas) {
        const emProduto = await db.selecionar("produtos", {
            colunas: "id", filtros: { fotos: db.filtro.contem([url]) }, limite: 1
        });

        const emCategoria = await db.selecionar("categorias", {
            colunas: "id", filtros: { imagem: db.filtro.eq(url) }, limite: 1
        });

        if (emProduto.length === 0 && emCategoria.length === 0) {
            apagar.push(url.slice(prefixo.length));
        }
    }

    try {
        await db.removerArquivos(BUCKET, apagar);
    } catch (erro) {
        // Foto sobrando no Supabase não atrapalha a loja: só registra.
        console.warn("Não foi possível apagar fotos antigas:", erro.message);
    }
}

// -----------------------------------------------------
//  Utilidades
// -----------------------------------------------------

function slugDe(texto) {
    const slug = texto
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40);

    return slug || "item";
}

function proximaOrdem(lista) {
    return lista.reduce((maior, item) => Math.max(maior, item.ordem || 0), 0) + 1;
}

function porOrdem(a, b) {
    return (a.ordem || 0) - (b.ordem || 0);
}

// Troca de lugar com o vizinho e devolve só o que mudou de posição.
function reordenar(lista, id, direcao) {
    const ordenada = [...lista].sort(porOrdem);
    const posicao = ordenada.findIndex(item => item.id === id);
    const destino = posicao + (direcao < 0 ? -1 : 1);

    if (posicao === -1 || destino < 0 || destino >= ordenada.length) {
        return [];
    }

    [ordenada[posicao], ordenada[destino]] = [ordenada[destino], ordenada[posicao]];

    const alterados = [];

    ordenada.forEach((item, indice) => {
        if (item.ordem !== indice + 1) {
            item.ordem = indice + 1;
            alterados.push(item);
        }
    });

    return alterados;
}

// -----------------------------------------------------
//  Consultas
// -----------------------------------------------------

// O que a vitrine pode mostrar: só o que está visível.
async function catalogoPublico() {
    if (cachePublico && cachePublico.expira > Date.now()) {
        return cachePublico.valor;
    }

    const [categorias, produtos] = await Promise.all([
        db.selecionarTudo("categorias", { filtros: { ativa: db.filtro.eq("true") }, ordem: "ordem.asc" }),
        db.selecionarTudo("produtos", { filtros: { ativo: db.filtro.eq("true") }, ordem: "ordem.asc" })
    ]);

    const valor = categorias
        .map(paraCategoria)
        .sort(porOrdem)
        .map(categoria => {
            const itens = produtos
                .filter(p => p.categoria_id === categoria.id)
                .map(paraProduto)
                .sort(porOrdem)
                .map(p => ({
                    id: p.id,
                    nome: p.nome,
                    descricao: p.descricao,
                    preco: p.preco,
                    fotos: p.fotos
                }));

            return {
                slug: categoria.slug,
                nome: categoria.nome,
                descricao: categoria.descricao,
                imagem: categoria.imagem || (itens[0] && itens[0].fotos[0]) || null,
                produtos: itens
            };
        })
        .filter(categoria => categoria.produtos.length > 0);

    cachePublico = { valor, expira: Date.now() + VALIDADE_CACHE_MS };

    return valor;
}

// Tudo (inclusive o que está oculto), para o painel.
async function catalogoCompleto() {
    const [categorias, produtos] = await Promise.all([
        db.selecionarTudo("categorias", { ordem: "ordem.asc" }),
        db.selecionarTudo("produtos", { ordem: "ordem.asc" })
    ]);

    return {
        categorias: categorias.map(paraCategoria).sort(porOrdem),
        produtos: produtos.map(paraProduto).sort(porOrdem)
    };
}

// Produtos que podem ser vendidos agora (visíveis e em categoria visível).
// Devolve um Map: id -> produto. Ids desconhecidos simplesmente não aparecem.
async function obterProdutosVendaveis(ids) {
    // só ids no formato que a loja gera (evita qualquer truque na consulta)
    const validos = [...new Set(ids)].filter(id => /^[a-z0-9-]{1,80}$/.test(String(id)));
    const resultado = new Map();

    if (validos.length === 0) {
        return resultado;
    }

    const produtos = await db.selecionar("produtos", {
        filtros: { id: db.filtro.em(validos), ativo: db.filtro.eq("true") }
    });

    if (produtos.length === 0) {
        return resultado;
    }

    const idsCategorias = [...new Set(produtos.map(p => p.categoria_id))];

    const categorias = await db.selecionar("categorias", {
        colunas: "id",
        filtros: { id: db.filtro.em(idsCategorias), ativa: db.filtro.eq("true") }
    });

    const categoriasAtivas = new Set(categorias.map(c => c.id));

    produtos
        .filter(p => categoriasAtivas.has(p.categoria_id))
        .forEach(p => resultado.set(p.id, paraProduto(p)));

    return resultado;
}

// -----------------------------------------------------
//  Categorias
// -----------------------------------------------------

function validarImagemCategoria(imagem) {
    if (imagem === undefined || imagem === null || imagem === "") {
        return "";
    }

    if (!fotoValida(imagem)) {
        throw new ErroValidacao("A imagem da categoria não foi aceita. Envie novamente.");
    }

    return imagem;
}

async function buscarCategoria(id) {
    const linhas = await db.selecionar("categorias", { filtros: { id: db.filtro.eq(id) }, limite: 1 });

    if (!linhas[0]) {
        throw new ErroValidacao("Categoria não encontrada.");
    }

    return linhas[0];
}

async function criarCategoria(dados) {
    const nome = limparTexto(dados.nome, "Nome", { minimo: 2, maximo: 60 });
    const existentes = await db.selecionarTudo("categorias", { colunas: "id,slug,nome,ordem" });

    if (existentes.some(c => c.nome.toLowerCase() === nome.toLowerCase())) {
        throw new ErroValidacao("Já existe uma categoria com esse nome.");
    }

    let slug = slugDe(nome);
    const base = slug;
    let contador = 2;

    while (existentes.some(c => c.slug === slug || c.id === slug)) {
        slug = `${base}-${contador++}`;
    }

    const categoria = {
        id: slug,
        slug: slug,
        nome: nome,
        descricao: limparTexto(dados.descricao, "Descrição", { maximo: 300 }),
        imagem: validarImagemCategoria(dados.imagem),
        ativa: dados.ativa !== false,
        ordem: proximaOrdem(existentes)
    };

    const [criada] = await db.inserir("categorias", categoria);
    invalidarCache();

    return paraCategoria(criada);
}

async function atualizarCategoria(id, dados) {
    const atual = await buscarCategoria(id);
    const mudancas = {};

    if (dados.nome !== undefined) {
        const nome = limparTexto(dados.nome, "Nome", { minimo: 2, maximo: 60 });
        const outras = await db.selecionarTudo("categorias", { colunas: "id,nome" });

        if (outras.some(c => c.id !== id && c.nome.toLowerCase() === nome.toLowerCase())) {
            throw new ErroValidacao("Já existe uma categoria com esse nome.");
        }

        mudancas.nome = nome; // o endereço (slug) não muda, para os links não quebrarem
    }

    if (dados.descricao !== undefined) {
        mudancas.descricao = limparTexto(dados.descricao, "Descrição", { maximo: 300 });
    }

    if (dados.imagem !== undefined) {
        mudancas.imagem = validarImagemCategoria(dados.imagem);
    }

    if (dados.ativa !== undefined) {
        mudancas.ativa = dados.ativa === true;
    }

    let categoria = atual;

    if (Object.keys(mudancas).length > 0) {
        [categoria] = await db.atualizar("categorias", { id: db.filtro.eq(id) }, mudancas);
    }

    invalidarCache();

    if (mudancas.imagem !== undefined) {
        await limparFotosOrfas([atual.imagem]);
    }

    return paraCategoria(categoria);
}

async function excluirCategoria(id) {
    const categoria = await buscarCategoria(id);

    const produtos = await db.selecionar("produtos", {
        colunas: "id", filtros: { categoria_id: db.filtro.eq(id) }, limite: 1
    });

    if (produtos.length > 0) {
        throw new ErroValidacao(
            "Esta categoria ainda tem produtos. Mova ou exclua os produtos antes " +
            "(ou use \"Ocultar\" para tirá-la da loja)."
        );
    }

    await db.excluir("categorias", { id: db.filtro.eq(id) });
    invalidarCache();
    await limparFotosOrfas([categoria.imagem]);
}

async function moverCategoria(id, direcao) {
    const categorias = await db.selecionarTudo("categorias", { colunas: "id,ordem" });

    for (const alterada of reordenar(categorias, id, direcao)) {
        await db.atualizar("categorias", { id: db.filtro.eq(alterada.id) }, { ordem: alterada.ordem });
    }

    invalidarCache();
}

// -----------------------------------------------------
//  Produtos
// -----------------------------------------------------

async function buscarProduto(id) {
    const linhas = await db.selecionar("produtos", { filtros: { id: db.filtro.eq(id) }, limite: 1 });

    if (!linhas[0]) {
        throw new ErroValidacao("Produto não encontrado.");
    }

    return linhas[0];
}

async function ordemSeguinteDoProduto(categoriaId, ignorarId) {
    const irmaos = await db.selecionarTudo("produtos", {
        colunas: "id,ordem", filtros: { categoria_id: db.filtro.eq(categoriaId) }
    });

    return proximaOrdem(irmaos.filter(p => p.id !== ignorarId));
}

async function criarProduto(dados) {
    const categorias = await db.selecionar("categorias", {
        colunas: "id", filtros: { id: db.filtro.eq(String(dados.categoriaId || "")) }, limite: 1
    });

    if (!categorias[0]) {
        throw new ErroValidacao("Escolha uma categoria.");
    }

    const nome = limparTexto(dados.nome, "Nome", { minimo: 2, maximo: 80 });

    const produto = {
        id: `${slugDe(nome)}-${crypto.randomBytes(2).toString("hex")}`,
        categoria_id: categorias[0].id,
        nome: nome,
        descricao: limparTexto(dados.descricao, "Descrição", { maximo: 1500, multilinha: true }),
        preco: validarPreco(dados.preco),
        fotos: validarFotos(dados.fotos === undefined ? [] : dados.fotos),
        ativo: dados.ativo !== false,
        ordem: await ordemSeguinteDoProduto(categorias[0].id)
    };

    const [criado] = await db.inserir("produtos", produto);
    invalidarCache();

    return paraProduto(criado);
}

async function atualizarProduto(id, dados) {
    const atual = await buscarProduto(id);
    const mudancas = {};

    if (dados.nome !== undefined) {
        mudancas.nome = limparTexto(dados.nome, "Nome", { minimo: 2, maximo: 80 });
    }

    if (dados.descricao !== undefined) {
        mudancas.descricao = limparTexto(dados.descricao, "Descrição", { maximo: 1500, multilinha: true });
    }

    if (dados.preco !== undefined) {
        mudancas.preco = validarPreco(dados.preco);
    }

    if (dados.fotos !== undefined) {
        mudancas.fotos = validarFotos(dados.fotos);
    }

    if (dados.ativo !== undefined) {
        mudancas.ativo = dados.ativo === true;
    }

    if (dados.categoriaId !== undefined && dados.categoriaId !== atual.categoria_id) {
        const destino = await db.selecionar("categorias", {
            colunas: "id", filtros: { id: db.filtro.eq(String(dados.categoriaId)) }, limite: 1
        });

        if (!destino[0]) {
            throw new ErroValidacao("Categoria não encontrada.");
        }

        mudancas.categoria_id = destino[0].id;
        mudancas.ordem = await ordemSeguinteDoProduto(destino[0].id, id);
    }

    let produto = atual;

    if (Object.keys(mudancas).length > 0) {
        [produto] = await db.atualizar("produtos", { id: db.filtro.eq(id) }, mudancas);
    }

    invalidarCache();

    if (mudancas.fotos !== undefined) {
        await limparFotosOrfas(atual.fotos);
    }

    return paraProduto(produto);
}

async function excluirProduto(id) {
    const produto = await buscarProduto(id);

    await db.excluir("produtos", { id: db.filtro.eq(id) });
    invalidarCache();
    await limparFotosOrfas(produto.fotos);
}

async function moverProduto(id, direcao) {
    const produto = await buscarProduto(id);

    const irmaos = await db.selecionarTudo("produtos", {
        colunas: "id,ordem", filtros: { categoria_id: db.filtro.eq(produto.categoria_id) }
    });

    for (const alterado of reordenar(irmaos, id, direcao)) {
        await db.atualizar("produtos", { id: db.filtro.eq(alterado.id) }, { ordem: alterado.ordem });
    }

    invalidarCache();
}

module.exports = {
    ErroValidacao,
    garantirDadosIniciais,
    invalidarCache,
    catalogoPublico,
    catalogoCompleto,
    obterProdutosVendaveis,
    criarCategoria,
    atualizarCategoria,
    excluirCategoria,
    moverCategoria,
    criarProduto,
    atualizarProduto,
    excluirProduto,
    moverProduto,
    salvarFoto,
    BUCKET
};
