# Site da ECOA: como pôr online

Este é o código do site da **ECOA · Encontros Criativos com Arte**. É um site estático, sem base de dados e sem passo de compilação, com um painel de edição em `/admin` para quem não sabe programar.

```
index.html            página do site
assets/style.css      aspeto (cores, letras, layout)
assets/app.js         lê os conteúdos e desenha as secções
content/*.json        TODOS os textos, datas, espetáculos e contactos (editados pelo painel)
images/uploads/       fotos e PDFs carregados pelo painel
admin/                painel de edição (Decap CMS)
netlify.toml          configuração do alojamento
GUIA-EDICAO.md        guia para a equipa que vai gerir o site
```

## 1. Pôr o código no GitHub (uma vez)

1. Criar uma conta GitHub da associação (ex.: `ecoa-associacao`) em https://github.com/signup.
2. Criar um repositório novo chamado `ecoa-site` (pode ser privado).
3. Carregar todos os ficheiros desta pasta (no site do GitHub: **Add file → Upload files**, arrastar a pasta inteira).
4. Abrir `admin/config.yml` e trocar `NOME-DA-CONTA/ecoa-site` pelo nome real, ex.: `ecoa-associacao/ecoa-site`.

## 2. Publicar no Netlify (grátis)

1. Criar conta em https://app.netlify.com com o login do GitHub.
2. **Add new site → Import an existing project → GitHub →** escolher `ecoa-site`.
3. Não é preciso mudar nada nas definições de build. Carregar em **Deploy**.
4. O site fica em `https://algum-nome.netlify.app`. Em **Site configuration → Change site name** pode passar a `ecoa.netlify.app` (se estiver livre).

## 3. Ligar o painel de edição (login com email e palavra-passe)

O painel usa o **Netlify Identity**: cada pessoa entra com o seu email e uma palavra-passe, sem precisar de conta GitHub.

1. No Netlify: **Site configuration → Identity → Enable Identity**.
2. Em **Identity → Registration preferences**, escolher **Invite only** (só entra quem for convidado).
3. Em **Identity → Services → Git Gateway**, carregar em **Enable Git Gateway**.
4. Em **Identity → Invite users**, escrever o email de cada pessoa da equipa.

5. Em **Site configuration → Environment variables**, criar `ADMIN_EMAIL` com o email da conta partilhada da associação (a que foi convidada). Voltar a publicar (**Deploys → Trigger deploy**).

Cada pessoa recebe um email de convite, carrega no link, escolhe a sua palavra-passe e fica logo dentro do painel. Daí em diante entra em `https://o-vosso-site/admin` com o utilizador `admin` (a conta de `ADMIN_EMAIL`) ou com o seu email, e a palavra-passe. Escolham uma palavra-passe forte: o endereço do painel é público. Se se esquecer da palavra-passe, há a opção **Forgot password?** no ecrã de entrada.

**Dar acesso a outra pessoa:** convidá-la em **Identity → Invite users**. **Tirar o acesso:** em **Identity**, abrir a pessoa e **Delete user**.

## 4. Receber os pedidos de reserva por email

O formulário usa o **Netlify Forms** (grátis até 100 pedidos por mês).
No Netlify: **Forms →** ativar a deteção de formulários e voltar a publicar uma vez (**Deploys → Trigger deploy**). Depois, em **Forms → Form notifications → Add notification → Email notification**, colocar o email da associação.

### Painel "Pedidos recebidos"

No painel de edição há um botão **Pedidos recebidos** (canto inferior direito) que abre `/admin/pedidos.html`. Aí vêem-se todos os pedidos do formulário, com estado (Novo, Em contacto, Confirmado, Recusado), uma nota interna, pesquisa, filtro e exportação para CSV.

Para funcionar, no Netlify, em **Site configuration → Environment variables**, criar uma variável:

- `NETLIFY_API_TOKEN`: um token pessoal do Netlify. Criar em **User settings → Applications → Personal access tokens → New access token**.

Depois voltar a publicar (**Deploys → Trigger deploy**). Só quem tem conta no painel (convidado no Netlify Identity) vê os pedidos, com o mesmo email e palavra-passe.

Este painel **só funciona no site publicado**, não no computador.

**Testes no computador:** quando o site corre em `localhost`, o formulário envia o pedido por email através do Web3Forms. Para isso, a chave de teste tem de estar em `WEB3FORMS_KEY`, no início da parte do formulário em `assets/app.js`. No site publicado continua a usar o Netlify Forms.

## 5. Domínio próprio (opcional)

Comprar o domínio (ex.: `ecoa.pt` num registador como a PTisp, Amen ou DNS.pt) e no Netlify ir a **Domain management → Add a domain**. O Netlify indica o que configurar e trata do certificado HTTPS automaticamente.

## Alterações ao design

Cores e letras estão no início de `assets/style.css` (variáveis `--t`, `--y`, `--v`, `--r`). Para experimentar no próprio computador: abrir um terminal nesta pasta e correr `python -m http.server`, depois ir a http://localhost:8000. (Abrir o `index.html` com duplo clique não mostra os conteúdos, porque o navegador bloqueia a leitura dos ficheiros JSON.)
