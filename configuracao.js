// Dados de contato da loja (WhatsApp, Instagram, e-mail).
// Ficam em dados/loja.json e são editados pelo painel (aba "Contato").

const fs = require("fs");
const path = require("path");
const { ErroValidacao } = require("./catalogo");

const PASTA_DADOS = process.env.KYORA_DADOS || path.join(__dirname, "dados");
const ARQUIVO = path.join(PASTA_DADOS, "loja.json");

const PADRAO = {
    nome: "KYORA",
    whatsapp: "21995032748",
    instagram: "https://www.instagram.com/kyora.ky/",
    email: ""
};

let cache = null;

function carregar() {
    if (cache) {
        return cache;
    }

    try {
        cache = { ...PADRAO, ...JSON.parse(fs.readFileSync(ARQUIVO, "utf-8")) };
    } catch (erro) {
        cache = { ...PADRAO };
    }

    return cache;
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

function atualizar(dados) {
    const nome = String(dados.nome || "").trim();

    if (nome.length < 2 || nome.length > 60) {
        throw new ErroValidacao("O nome da loja deve ter entre 2 e 60 caracteres.");
    }

    const novo = {
        nome: nome.replace(/[\u0000-\u001F]/g, ""),
        whatsapp: normalizarWhatsapp(dados.whatsapp),
        instagram: normalizarInstagram(dados.instagram),
        email: normalizarEmail(dados.email)
    };

    fs.mkdirSync(PASTA_DADOS, { recursive: true });

    const temporario = ARQUIVO + ".tmp";
    fs.writeFileSync(temporario, JSON.stringify(novo, null, 2));
    fs.renameSync(temporario, ARQUIVO);

    cache = novo;

    return publico();
}

function formatarTelefone(digitos) {
    const ddd = digitos.slice(0, 2);
    const numero = digitos.slice(2);

    return numero.length === 9
        ? `(${ddd}) ${numero.slice(0, 5)}-${numero.slice(5)}`
        : `(${ddd}) ${numero.slice(0, 4)}-${numero.slice(4)}`;
}

// O que o site pode mostrar aos clientes.
function publico() {
    const loja = carregar();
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
        email: loja.email
    };
}

module.exports = { publico, atualizar, normalizarInstagram, normalizarWhatsapp };
