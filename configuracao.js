// Dados de contato da loja (WhatsApp, Instagram, e-mail).
// Ficam no Supabase (tabela "loja") e são editados pelo painel (aba "Contato").

const db = require("./supabase");
const { ErroValidacao } = require("./catalogo");

const PADRAO = {
    nome: "KYORA",
    whatsapp: "21995032748",
    instagram: "https://www.instagram.com/kyora.ky/",
    email: "",
    razao_social: "",
    documento: "",
    endereco: ""
};

const VALIDADE_CACHE_MS = 20000;
let cache = null;

async function carregar() {
    if (cache && cache.expira > Date.now()) {
        return cache.valor;
    }

    const linhas = await db.selecionar("loja", { filtros: { id: "eq.1" }, limite: 1 });
    const linha = linhas[0] || {};

    const valor = {
        nome: linha.nome || PADRAO.nome,
        whatsapp: linha.whatsapp || PADRAO.whatsapp,
        instagram: linha.instagram === undefined ? PADRAO.instagram : linha.instagram,
        email: linha.email === undefined ? PADRAO.email : linha.email,
        razao_social: linha.razao_social || "",
        documento: linha.documento || "",
        endereco: linha.endereco || ""
    };

    cache = { valor, expira: Date.now() + VALIDADE_CACHE_MS };

    return valor;
}

function normalizarWhatsapp(valor) {
    let digitos = String(valor || "").replace(/\D/g, "");

    // aceita com o código do Brasil (+55)
    if (digitos.startsWith("55") && digitos.length >= 12) {
        digitos = digitos.slice(2);
    }

    if (!/^[1-9][0-9][0-9]{8,9}$/.test(digitos)) {
        throw new ErroValidacao("Informe o WhatsApp com DDD, por exemplo (21) 99999-9999.");
    }

    return digitos;
}

// Aceita "@usuario", "usuario" ou o link do perfil (inclusive com
// parâmetros de rastreio do compartilhamento) e guarda só o link limpo.
function normalizarInstagram(valor) {
    let texto = String(valor || "").trim();

    if (!texto) {
        return "";
    }

    let usuario = texto;

    if (/instagram\.com/i.test(texto)) {
        try {
            const url = new URL(/^https?:\/\//i.test(texto) ? texto : "https://" + texto);

            if (!/^(www\.)?instagram\.com$/i.test(url.hostname)) {
                throw new Error("domínio");
            }

            usuario = url.pathname.split("/").filter(Boolean)[0] || "";
        } catch (erro) {
            throw new ErroValidacao("Link do Instagram inválido.");
        }
    }

    usuario = usuario.replace(/^@/, "");

    if (!/^[A-Za-z0-9._]{1,30}$/.test(usuario)) {
        throw new ErroValidacao("Usuário do Instagram inválido. Use, por exemplo, @kyora.ky.");
    }

    return `https://www.instagram.com/${usuario}/`;
}

function normalizarEmail(valor) {
    const email = String(valor || "").trim();

    if (!email) {
        return "";
    }

    if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        throw new ErroValidacao("E-mail inválido.");
    }

    return email;
}

// CPF (11 dígitos) ou CNPJ (14 dígitos), com conferência dos dígitos verificadores.
function cpfValido(d) {
    if (/^(\d)\1{10}$/.test(d)) return false;

    for (const tamanho of [9, 10]) {
        let soma = 0;

        for (let i = 0; i < tamanho; i++) {
            soma += Number(d[i]) * (tamanho + 1 - i);
        }

        if (((soma * 10) % 11) % 10 !== Number(d[tamanho])) return false;
    }

    return true;
}

function cnpjValido(d) {
    if (/^(\d)\1{13}$/.test(d)) return false;

    for (const tamanho of [12, 13]) {
        const pesos = tamanho === 12
            ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
            : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

        let soma = 0;

        for (let i = 0; i < tamanho; i++) {
            soma += Number(d[i]) * pesos[i];
        }

        const resto = soma % 11;

        if ((resto < 2 ? 0 : 11 - resto) !== Number(d[tamanho])) return false;
    }

    return true;
}

function normalizarDocumento(valor) {
    const digitos = String(valor || "").replace(/\D/g, "");

    if (!digitos) {
        return "";
    }

    if (digitos.length === 11 && cpfValido(digitos)) {
        return digitos.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
    }

    if (digitos.length === 14 && cnpjValido(digitos)) {
        return digitos.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
    }

    throw new ErroValidacao("CPF ou CNPJ inválido. Confira os números.");
}

function textoLivre(valor, campo, maximo) {
    const texto = String(valor || "").replace(/[\u0000-\u001F]/g, " ").trim();

    if (texto.length > maximo) {
        throw new ErroValidacao(`"${campo}" pode ter no máximo ${maximo} caracteres.`);
    }

    return texto;
}

function formatarTelefone(digitos) {
    const ddd = digitos.slice(0, 2);
    const numero = digitos.slice(2);

    return numero.length === 9
        ? `(${ddd}) ${numero.slice(0, 5)}-${numero.slice(5)}`
        : `(${ddd}) ${numero.slice(0, 4)}-${numero.slice(4)}`;
}

// O que o site pode mostrar aos clientes.
function apresentar(loja) {
    const usuario = loja.instagram
        ? "@" + loja.instagram.replace(/\/$/, "").split("/").pop()
        : "";

    return {
        nome: loja.nome,
        whatsapp: loja.whatsapp,
        whatsapp_formatado: formatarTelefone(loja.whatsapp),
        whatsapp_link: "https://wa.me/55" + loja.whatsapp,
        instagram: loja.instagram,
        instagram_usuario: usuario,
        email: loja.email,
        razao_social: loja.razao_social,
        documento: loja.documento,
        endereco_fisico: loja.endereco,
        // linha pronta para o rodapé (identificação exigida em lojas online)
        identificacao: [
            loja.razao_social,
            loja.documento ? "CPF/CNPJ: " + loja.documento : "",
            loja.endereco
        ].filter(Boolean).join(" · ")
    };
}

async function publico() {
    return apresentar(await carregar());
}

async function atualizar(dados) {
    const nome = String(dados.nome || "").trim();

    if (nome.length < 2 || nome.length > 60) {
        throw new ErroValidacao("O nome da loja deve ter entre 2 e 60 caracteres.");
    }

    const novo = {
        nome: nome.replace(/[\u0000-\u001F]/g, ""),
        whatsapp: normalizarWhatsapp(dados.whatsapp),
        instagram: normalizarInstagram(dados.instagram),
        email: normalizarEmail(dados.email),
        razao_social: textoLivre(dados.razao_social, "Nome empresarial", 120),
        documento: normalizarDocumento(dados.documento),
        endereco: textoLivre(dados.endereco, "Endereço", 250)
    };

    await db.inserir("loja", { id: 1, ...novo }, { atualizarDuplicados: true, conflito: "id" });

    cache = null;

    return apresentar(novo);
}

module.exports = { publico, atualizar, normalizarInstagram, normalizarWhatsapp };
