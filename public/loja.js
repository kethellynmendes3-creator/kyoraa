// Preenche telefone, Instagram e e-mail nas páginas, a partir do que foi
// cadastrado no painel. Elementos marcados com data-loja="..." são preenchidos.
(function () {
    function preencher(loja) {
        const textos = {
            "nome": loja.nome,
            "whatsapp-texto": loja.whatsapp_formatado,
            "instagram-texto": loja.instagram_usuario,
            "email-texto": loja.email
        };

        const links = {
            "whatsapp-link": loja.whatsapp_link,
            "instagram-link": loja.instagram,
            "email-link": loja.email ? "mailto:" + loja.email : ""
        };

        document.querySelectorAll("[data-loja]").forEach(function (elemento) {
            const tipo = elemento.getAttribute("data-loja");

            if (tipo in textos) {
                elemento.textContent = textos[tipo];
            }

            if (tipo in links) {
                if (links[tipo]) {
                    elemento.setAttribute("href", links[tipo]);
                    elemento.setAttribute("target", "_blank");
                    elemento.setAttribute("rel", "noopener");
                }
            }
        });

        // Esconde o que não foi cadastrado (por exemplo, o e-mail).
        const existe = {
            whatsapp: !!loja.whatsapp,
            instagram: !!loja.instagram,
            email: !!loja.email
        };

        document.querySelectorAll("[data-loja-mostrar]").forEach(function (elemento) {
            const canal = elemento.getAttribute("data-loja-mostrar");
            elemento.style.display = existe[canal] ? "" : "none";
        });
    }

    fetch("/api/loja")
        .then(function (resposta) { return resposta.json(); })
        .then(function (dados) { if (dados.loja) preencher(dados.loja); })
        .catch(function () { /* sem conexão: fica o texto padrão da página */ });
})();
