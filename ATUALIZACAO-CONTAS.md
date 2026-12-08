# Atualização: contas de clientes e identificação da loja

Faça nesta ordem (a ordem importa):

## 1. Atualizar o banco (1 minuto)
1. No Supabase, abra **SQL Editor → New query**.
2. Abra o arquivo `supabase-setup.sql`, copie **tudo** e cole.
3. Clique em **Run**. Pode rodar de novo sem medo: não apaga nada que já existe.

## 2. Enviar o código novo ao GitHub
Igual da última vez: no GitHub, **Add file → Upload files**, arraste o conteúdo da
pasta `KYORA` e clique em **Commit changes**. O Render publica sozinho.

## 3. Preencher a identificação da loja
No painel, aba **Contato**, preencha **Nome empresarial**, **CPF ou CNPJ** e
**Endereço físico**. O site é obrigado por lei a mostrar isso (Decreto 7.962/2013).

## 4. Conferir
- `https://SEU-SITE/status` deve mostrar `"banco":"ok"`.
- No site, clique em **Entrar → Criar conta** e crie uma conta de teste.
