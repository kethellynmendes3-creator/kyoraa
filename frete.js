// =====================================================
//  FRETE POR REGIÃO — KYORA
//
//  >>> EDITE OS VALORES ABAIXO <<<
//  Os valores atuais são EXEMPLOS. Troque pelos valores reais
//  que você pretende cobrar em cada região.
// =====================================================

const TABELA_FRETE = {
    "sudeste":      { nome: "Sudeste",      valor: 15.00 },
    "sul":          { nome: "Sul",          valor: 20.00 },
    "centro-oeste": { nome: "Centro-Oeste", valor: 25.00 },
    "nordeste":     { nome: "Nordeste",     valor: 25.00 },
    "norte":        { nome: "Norte",        valor: 35.00 }
};

// Frete grátis para pedidos a partir deste valor (em reais).
// Deixe como null para nunca dar frete grátis.
const FRETE_GRATIS_A_PARTIR_DE = null;

// -----------------------------------------------------
//  A partir daqui não precisa mexer
// -----------------------------------------------------

const REGIAO_POR_UF = {
    AC: "norte", AP: "norte", AM: "norte", PA: "norte",
    RO: "norte", RR: "norte", TO: "norte",

    AL: "nordeste", BA: "nordeste", CE: "nordeste", MA: "nordeste",
    PB: "nordeste", PE: "nordeste", PI: "nordeste", RN: "nordeste",
    SE: "nordeste",

    DF: "centro-oeste", GO: "centro-oeste",
    MT: "centro-oeste", MS: "centro-oeste",

    ES: "sudeste", MG: "sudeste", RJ: "sudeste", SP: "sudeste",

    PR: "sul", RS: "sul", SC: "sul"
};

function estadoValido(uf) {
    return typeof uf === "string" && uf.trim().toUpperCase() in REGIAO_POR_UF;
}

function calcularFrete(uf, subtotal) {
    if (!estadoValido(uf)) {
        throw new Error("Estado inválido para cálculo de frete.");
    }

    const estado = uf.trim().toUpperCase();
    const regiao = REGIAO_POR_UF[estado];
    const dados = TABELA_FRETE[regiao];

    const gratis =
        FRETE_GRATIS_A_PARTIR_DE !== null &&
        subtotal >= FRETE_GRATIS_A_PARTIR_DE;

    return {
        estado: estado,
        regiao: regiao,
        regiao_nome: dados.nome,
        valor: gratis ? 0 : dados.valor,
        gratis: gratis
    };
}

module.exports = { calcularFrete, estadoValido };
