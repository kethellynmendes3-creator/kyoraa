// Limitador simples de tentativas (em memória), para frear robôs que
// tentam adivinhar senhas ou criar contas em massa.

const registros = new Map(); // chave -> { quantidade, expira }

function agora() {
    return Date.now();
}

function limpar() {
    for (const [chave, r] of registros) {
        if (r.expira <= agora()) {
            registros.delete(chave);
        }
    }
}

// Conta uma ocorrência. Devolve true enquanto estiver dentro do limite.
function contar(chave, maximo, janelaMs) {
    let r = registros.get(chave);

    if (!r || r.expira <= agora()) {
        r = { quantidade: 0, expira: agora() + janelaMs };
        registros.set(chave, r);
    }

    r.quantidade++;

    if (registros.size > 5000) {
        limpar();
    }

    return r.quantidade <= maximo;
}

// Só consulta, sem contar.
function estourou(chave, maximo) {
    const r = registros.get(chave);

    return Boolean(r && r.expira > agora() && r.quantidade >= maximo);
}

function zerar(chave) {
    registros.delete(chave);
}

module.exports = { contar, estourou, zerar };
