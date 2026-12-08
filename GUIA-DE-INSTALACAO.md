# Guia de instalação (uma única vez)

Depois disto, **tudo** (produtos, fotos, preços, pedidos, contato) é feito pelo
painel do site. Você só volta aqui se mudar de hospedagem.

## 1. Criar o banco no Supabase
1. Entre em **supabase.com**, crie uma conta e clique em **New project**.
2. Dê um nome (ex.: `kyora`), crie uma senha forte para o banco (guarde-a) e
   escolha a região **South America (São Paulo)**.
3. Espere o projeto ficar pronto (1 a 2 minutos).

## 2. Criar as tabelas
1. No menu da esquerda, abra **SQL Editor** e clique em **New query**.
2. Abra o arquivo `supabase-setup.sql`, copie **tudo** e cole ali.
3. Clique em **Run**. Deve aparecer "Success".

## 3. Copiar duas informações do Supabase
1. **Project Settings → API**.
2. Copie o **Project URL** (algo como `https://abcd1234.supabase.co`).
3. Em **API Keys**, copie a **Secret key** (começa com `sb_secret_`).
   - Se o seu projeto só mostrar as chaves antigas, use a `service_role`
     (aba "Legacy API Keys").
   - Essa chave é secreta: nunca coloque em páginas, GitHub ou conversas.

## 4. Configurar o Render
No seu serviço do Render, abra **Environment** e crie estas variáveis:

| Nome | Valor |
|---|---|
| `SUPABASE_URL` | o Project URL |
| `SUPABASE_SECRET_KEY` | a Secret key |
| `MP_ACCESS_TOKEN` | sua credencial do Mercado Pago |
| `ADMIN_SENHA` | uma senha nova para o painel (mínimo 8 caracteres) |

Salve. O Render reinicia o site sozinho.

## 5. Enviar o código novo para o GitHub
Copie os arquivos deste projeto para a pasta do seu projeto (substituindo) e,
no VS Code, em **Source Control**, faça **Commit** e **Sync/Push**. O Render
publica a nova versão automaticamente.

## 6. Conferir
Abra `https://SEU-SITE/status`. Deve aparecer `"banco":"ok"`.
Se aparecer `"banco":"erro"`, o texto ao lado diz exatamente o que falta.
Depois entre em `https://SEU-SITE/admin` com a sua senha.

## Mais tarde: domínio próprio
Quando ligar o domínio, crie no Render a variável `BASE_URL` com o endereço
completo (ex.: `https://kyora.com.br`).

## Bom saber
- **Plano grátis do Supabase:** projetos com pouquíssimo uso por uma semana
  são pausados (você recebe um aviso por e-mail e reativa com um clique).
  Uma loja com visitas dificilmente chega a isso.
- **Plano grátis do Render:** o site "dorme" depois de uns 15 minutos sem
  visitas e a primeira pessoa espera cerca de um minuto para ele acordar.
  Um monitor gratuito (como o UptimeRobot) chamando `/status` a cada 5
  minutos evita isso e ainda mantém o banco ativo.
- **Vendas de verdade:** troque a credencial de teste do Mercado Pago pela de
  produção em `MP_ACCESS_TOKEN`.
