// Funções comuns das telas do painel.

const Admin = (() => {

    // Cria um elemento. O texto entra como TEXTO (nunca como HTML),
    // porque nomes e endereços vêm do que os clientes digitaram.
    function el(tag, classe, texto) {
        const e = document.createElement(tag);
        if (classe) e.className = classe;
        if (texto !== undefined) e.textContent = texto;
        return e;
    }

    function dinheiro(valor) {
        return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    }

    function dataHora(iso) {
        const data = new Date(iso);
        if (isNaN(data)) return "";
        return data.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    }

    async function api(url, opcoes = {}) {
        const config = { method: opcoes.method || "GET", headers: {} };

        if (opcoes.corpo !== undefined) {
            config.headers["Content-Type"] = "application/json";
            config.body = JSON.stringify(opcoes.corpo);
        }

        let resposta;

        try {
            resposta = await fetch(url, config);
        } catch (erro) {
            throw new Error("Sem conexão com o servidor.");
        }

        let dados = {};

        try {
            dados = await resposta.json();
        } catch (erro) { /* resposta sem JSON */ }

        if (!resposta.ok || dados.sucesso === false) {
            throw new Error(dados.mensagem || "Não foi possível concluir. Tente novamente.");
        }

        return dados;
    }

    function menu(ativa) {
        const topo = el("header", "topo");

        const logo = el("div", "logo", "KYORA");
        logo.appendChild(el("small", null, "PAINEL"));
        topo.appendChild(logo);

        const nav = el("nav", "menu");

        [
            ["resumo", "Resumo", "/admin/resumo.html"],
            ["pedidos", "Pedidos", "/admin/pedidos.html"],
            ["produtos", "Produtos", "/admin/produtos.html"],
            ["clientes", "Clientes", "/admin/clientes.html"],
            ["loja", "Contato", "/admin/loja.html"]
        ].forEach(([id, nome, link]) => {
            const a = el("a", id === ativa ? "ativo" : "", nome);
            a.href = link;
            nav.appendChild(a);
        });

        const loja = el("a", "externo", "Ver loja ↗");
        loja.href = "/";
        loja.target = "_blank";
        nav.appendChild(loja);

        topo.appendChild(nav);
        document.body.prepend(topo);
    }

    let temporizadorAviso = null;

    function aviso(texto, erro) {
        let caixa = document.getElementById("aviso-toast");

        if (!caixa) {
            caixa = el("div", "aviso-toast");
            caixa.id = "aviso-toast";
            document.body.appendChild(caixa);
        }

        caixa.className = "aviso-toast" + (erro ? " erro" : "");
        caixa.textContent = texto;
        caixa.style.display = "block";

        clearTimeout(temporizadorAviso);
        temporizadorAviso = setTimeout(() => { caixa.style.display = "none"; }, 3500);
    }

    return { el, dinheiro, dataHora, api, menu, aviso };
})();
