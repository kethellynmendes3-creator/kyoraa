// =====================================================
//  CATÁLOGO DA KYORA
//  Categorias e produtos ficam em dados/catalogo.json
//  (editados pelo painel). Fotos novas ficam em dados/fotos/.
// =====================================================

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PASTA_DADOS = process.env.KYORA_DADOS || path.join(__dirname, "dados");
const ARQUIVO = path.join(PASTA_DADOS, "catalogo.json");
const PASTA_FOTOS = path.join(PASTA_DADOS, "fotos");
const PASTA_PUBLICA = path.join(__dirname, "public");

class ErroValidacao extends Error {}

// -----------------------------------------------------
//  Dados iniciais (os produtos que já existiam na loja)
// -----------------------------------------------------

function caminho(p) {
    return "/" + p.split("/").map(encodeURIComponent).join("/");
}

function dadosIniciais() {
    const agora = new Date().toISOString();

    const cortador = (id, nome, descricao, fotos, ordem) => ({
        id, categoriaId: "cortadores-tematicos", nome, descricao, preco: 10,
        fotos: fotos.map(caminho), ativo: true, ordem, criado_em: agora
    });

    const carimbo = (id, nome, descricao, fotos, ordem) => ({
        id, categoriaId: "carimbos", nome, descricao, preco: 10,
        fotos: fotos.map(caminho), ativo: true, ordem, criado_em: agora
    });

    return {
        versao: 1,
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

// -----------------------------------------------------
//  Leitura e gravação
// -----------------------------------------------------

let cache = null;

function carregar() {
    if (cache) {
        return cache;
    }

    try {
        cache = JSON.parse(fs.readFileSync(ARQUIVO, "utf-8"));
    } catch (erro) {
        if (erro.code !== "ENOENT") {
            // Arquivo existe mas está ilegível: não sobrescrevemos em silêncio.
            throw new Error(
                "Não foi possível ler dados/catalogo.json. " +
                "Existe uma cópia de segurança em dados/catalogo.json.bak."
            );
        }

        cache = dadosIniciais();
        gravar(cache);
    }

    return cache;
}

function gravar(catalogo) {
    fs.mkdirSync(PASTA_DADOS, { recursive: true });

    // Guarda a versão anterior como cópia de segurança.
    if (fs.existsSync(ARQUIVO)) {
        fs.copyFileSync(ARQUIVO, ARQUIVO + ".bak");
    }

    const temporario = ARQUIVO + ".tmp";
    fs.writeFileSync(temporario, JSON.stringify(catalogo, null, 2));
    fs.renameSync(temporario, ARQUIVO);

    cache = catalogo;
}

function copiaProfunda(valor) {
    return JSON.parse(JSON.stringify(valor));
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

function fotoValida(caminhoFoto) {
    if (typeof caminhoFoto !== "string" || caminhoFoto.length > 300) {
        return false;
    }

    // Foto enviada pelo painel
    if (/^\/fotos\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(caminhoFoto)) {
        return fs.existsSync(path.join(PASTA_FOTOS, caminhoFoto.slice("/fotos/".length)));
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
            throw new ErroValidacao("Uma das fotos não foi encontrada. Envie a foto novamente.");
        }
    }

    return unicas;
}

// -----------------------------------------------------
//  Fotos enviadas
// -----------------------------------------------------

const TAMANHO_MAXIMO_FOTO = 6 * 1024 * 1024;

function salvarFoto(dataUrl) {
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

    fs.mkdirSync(PASTA_FOTOS, { recursive: true });

    const nome = crypto.randomBytes(12).toString("hex") + "." + extensao;
    fs.writeFileSync(path.join(PASTA_FOTOS, nome), buffer);

    return "/fotos/" + nome;
}

function fotoEmUso(url, catalogo) {
    return (
        catalogo.produtos.some(p => p.fotos.includes(url)) ||
        catalogo.categorias.some(c => c.imagem === url)
    );
}

// Apaga do disco uma foto enviada pelo painel que ninguém mais usa.
// (Fotos que já faziam parte do site nunca são apagadas.)
function limparFotosOrfas(urls, catalogo) {
    for (const url of urls) {
        if (/^\/fotos\/[a-f0-9]{24}\.(jpg|png|webp)$/.test(url) && !fotoEmUso(url, catalogo)) {
            try {
                fs.unlinkSync(path.join(PASTA_FOTOS, url.slice("/fotos/".length)));
            } catch (erro) { /* já não existia */ }
        }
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

function reordenar(lista, id, direcao) {
    const ordenada = [...lista].sort(porOrdem);
    const posicao = ordenada.findIndex(item => item.id === id);
    const destino = posicao + (direcao < 0 ? -1 : 1);

    if (posicao === -1 || destino < 0 || destino >= ordenada.length) {
        return;
    }

    [ordenada[posicao], ordenada[destino]] = [ordenada[destino], ordenada[posicao]];
    ordenada.forEach((item, indice) => { item.ordem = indice + 1; });
}

// -----------------------------------------------------
//  Consultas
// -----------------------------------------------------

// O que a vitrine pode mostrar: só o que está visível.
function catalogoPublico() {
    const catalogo = carregar();

    return catalogo.categorias
        .filter(c => c.ativa)
        .sort(porOrdem)
        .map(c => {
            const produtos = catalogo.produtos
                .filter(p => p.categoriaId === c.id && p.ativo)
                .sort(porOrdem)
                .map(p => ({
                    id: p.id,
                    nome: p.nome,
                    descricao: p.descricao,
                    preco: p.preco,
                    fotos: p.fotos
                }));

            return {
                slug: c.slug,
                nome: c.nome,
                descricao: c.descricao,
                imagem: c.imagem || (produtos[0] && produtos[0].fotos[0]) || null,
                produtos: produtos
            };
        })
        .filter(c => c.produtos.length > 0);
}

// Tudo (inclusive o que está oculto), para o painel.
function catalogoCompleto() {
    const catalogo = copiaProfunda(carregar());
    catalogo.categorias.sort(porOrdem);
    catalogo.produtos.sort(porOrdem);
    return catalogo;
}

// Produto que pode ser vendido agora (visível e em categoria visível).
function obterProdutoVendavel(id) {
    const catalogo = carregar();
    const produto = catalogo.produtos.find(p => p.id === id);

    if (!produto || !produto.ativo) {
        return null;
    }

    const categoria = catalogo.categorias.find(c => c.id === produto.categoriaId);

    if (!categoria || !categoria.ativa) {
        return null;
    }

    return produto;
}

// -----------------------------------------------------
//  Categorias
// -----------------------------------------------------

function validarImagemCategoria(imagem) {
    if (imagem === undefined || imagem === null || imagem === "") {
        return "";
    }

    if (!fotoValida(imagem)) {
        throw new ErroValidacao("A imagem da categoria não foi encontrada. Envie novamente.");
    }

    return imagem;
}

function criarCategoria(dados) {
    const catalogo = copiaProfunda(carregar());

    const nome = limparTexto(dados.nome, "Nome", { minimo: 2, maximo: 60 });

    if (catalogo.categorias.some(c => c.nome.toLowerCase() === nome.toLowerCase())) {
        throw new ErroValidacao("Já existe uma categoria com esse nome.");
    }

    let slug = slugDe(nome);
    const base = slug;
    let contador = 2;

    while (catalogo.categorias.some(c => c.slug === slug || c.id === slug)) {
        slug = `${base}-${contador++}`;
    }

    const categoria = {
        id: slug,
        slug: slug,
        nome: nome,
        descricao: limparTexto(dados.descricao, "Descrição", { maximo: 300 }),
        imagem: validarImagemCategoria(dados.imagem),
        ativa: dados.ativa !== false,
        ordem: proximaOrdem(catalogo.categorias)
    };

    catalogo.categorias.push(categoria);
    gravar(catalogo);

    return categoria;
}

function atualizarCategoria(id, dados) {
    const catalogo = copiaProfunda(carregar());
    const categoria = catalogo.categorias.find(c => c.id === id);

    if (!categoria) {
        throw new ErroValidacao("Categoria não encontrada.");
    }

    const fotoAntiga = categoria.imagem;

    if (dados.nome !== undefined) {
        const nome = limparTexto(dados.nome, "Nome", { minimo: 2, maximo: 60 });

        if (catalogo.categorias.some(c => c.id !== id && c.nome.toLowerCase() === nome.toLowerCase())) {
            throw new ErroValidacao("Já existe uma categoria com esse nome.");
        }

        categoria.nome = nome; // o endereço (slug) não muda, para os links não quebrarem
    }

    if (dados.descricao !== undefined) {
        categoria.descricao = limparTexto(dados.descricao, "Descrição", { maximo: 300 });
    }

    if (dados.imagem !== undefined) {
        categoria.imagem = validarImagemCategoria(dados.imagem);
    }

    if (dados.ativa !== undefined) {
        categoria.ativa = dados.ativa === true;
    }

    gravar(catalogo);
    limparFotosOrfas([fotoAntiga], catalogo);

    return categoria;
}

function excluirCategoria(id) {
    const catalogo = copiaProfunda(carregar());
    const categoria = catalogo.categorias.find(c => c.id === id);

    if (!categoria) {
        throw new ErroValidacao("Categoria não encontrada.");
    }

    if (catalogo.produtos.some(p => p.categoriaId === id)) {
        throw new ErroValidacao(
            "Esta categoria ainda tem produtos. Mova ou exclua os produtos antes " +
            "(ou use \"Ocultar\" para tirá-la da loja)."
        );
    }

    catalogo.categorias = catalogo.categorias.filter(c => c.id !== id);
    gravar(catalogo);
    limparFotosOrfas([categoria.imagem], catalogo);
}

function moverCategoria(id, direcao) {
    const catalogo = copiaProfunda(carregar());
    reordenar(catalogo.categorias, id, direcao);
    gravar(catalogo);
}

// -----------------------------------------------------
//  Produtos
// -----------------------------------------------------

function criarProduto(dados) {
    const catalogo = copiaProfunda(carregar());

    const categoria = catalogo.categorias.find(c => c.id === dados.categoriaId);

    if (!categoria) {
        throw new ErroValidacao("Escolha uma categoria.");
    }

    const nome = limparTexto(dados.nome, "Nome", { minimo: 2, maximo: 80 });

    const produto = {
        id: `${slugDe(nome)}-${crypto.randomBytes(2).toString("hex")}`,
        categoriaId: categoria.id,
        nome: nome,
        descricao: limparTexto(dados.descricao, "Descrição", { maximo: 1500, multilinha: true }),
        preco: validarPreco(dados.preco),
        fotos: validarFotos(dados.fotos === undefined ? [] : dados.fotos),
        ativo: dados.ativo !== false,
        ordem: proximaOrdem(catalogo.produtos.filter(p => p.categoriaId === categoria.id)),
        criado_em: new Date().toISOString()
    };

    catalogo.produtos.push(produto);
    gravar(catalogo);

    return produto;
}

function atualizarProduto(id, dados) {
    const catalogo = copiaProfunda(carregar());
    const produto = catalogo.produtos.find(p => p.id === id);

    if (!produto) {
        throw new ErroValidacao("Produto não encontrado.");
    }

    const fotosAntigas = [...produto.fotos];

    if (dados.nome !== undefined) {
        produto.nome = limparTexto(dados.nome, "Nome", { minimo: 2, maximo: 80 });
    }

    if (dados.descricao !== undefined) {
        produto.descricao = limparTexto(dados.descricao, "Descrição", { maximo: 1500, multilinha: true });
    }

    if (dados.preco !== undefined) {
        produto.preco = validarPreco(dados.preco);
    }

    if (dados.fotos !== undefined) {
        produto.fotos = validarFotos(dados.fotos);
    }

    if (dados.ativo !== undefined) {
        produto.ativo = dados.ativo === true;
    }

    if (dados.categoriaId !== undefined && dados.categoriaId !== produto.categoriaId) {
        if (!catalogo.categorias.some(c => c.id === dados.categoriaId)) {
            throw new ErroValidacao("Categoria não encontrada.");
        }

        produto.categoriaId = dados.categoriaId;
        produto.ordem = proximaOrdem(
            catalogo.produtos.filter(p => p.categoriaId === dados.categoriaId && p.id !== id)
        );
    }

    gravar(catalogo);
    limparFotosOrfas(fotosAntigas, catalogo);

    return produto;
}

function excluirProduto(id) {
    const catalogo = copiaProfunda(carregar());
    const produto = catalogo.produtos.find(p => p.id === id);

    if (!produto) {
        throw new ErroValidacao("Produto não encontrado.");
    }

    catalogo.produtos = catalogo.produtos.filter(p => p.id !== id);
    gravar(catalogo);
    limparFotosOrfas(produto.fotos, catalogo);
}

function moverProduto(id, direcao) {
    const catalogo = copiaProfunda(carregar());
    const produto = catalogo.produtos.find(p => p.id === id);

    if (!produto) {
        throw new ErroValidacao("Produto não encontrado.");
    }

    reordenar(
        catalogo.produtos.filter(p => p.categoriaId === produto.categoriaId),
        id,
        direcao
    );

    // "reordenar" altera os mesmos objetos da lista filtrada, então já vale no catálogo.
    gravar(catalogo);
}

module.exports = {
    ErroValidacao,
    PASTA_FOTOS,
    catalogoPublico,
    catalogoCompleto,
    obterProdutoVendavel,
    criarCategoria,
    atualizarCategoria,
    excluirCategoria,
    moverCategoria,
    criarProduto,
    atualizarProduto,
    excluirProduto,
    moverProduto,
    salvarFoto
};
