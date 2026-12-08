# Guia rápido: editar o site da ECOA

Não é preciso saber programar. Tudo se faz no painel.

## Entrar

1. Abrir **o endereço do site + `/admin`** (ex.: `https://associacaoecoa.netlify.app/admin`).
2. Em **Utilizador** escrever `admin` e em **Palavra-passe** a palavra-passe da conta da ECOA. Carregar em **Entrar**.

O utilizador `admin` corresponde à conta partilhada da associação (o email dessa conta está guardado no Netlify, na variável `ADMIN_EMAIL`). A palavra-passe é a que foi escolhida ao aceitar o convite do Netlify Identity. O Chrome pode guardá-la, para não ter de a escrever sempre.

Quem tiver sido convidado com o seu próprio email também pode entrar escrevendo esse email em **Utilizador**. Se se esquecerem da palavra-passe, usem **Esqueci-me da palavra-passe** no ecrã de entrada.

Do lado esquerdo aparecem as secções: **Agenda**, **Espetáculos**, **Percurso**, **Parceiros** e **Textos e contactos**.

## Acrescentar uma data à agenda

1. **Agenda → Agenda de datas**.
2. Em baixo, **Adicionar Data**.
3. Preencher dia, hora, título, local e uma descrição curta. Escolher uma cor.
4. Carregar em **Publicar → Publicar agora** (canto superior direito).
5. Em 1 a 2 minutos a data aparece no site.

As datas que já passaram passam a aparecer sozinhas como "Realizado". Só as 3 mais recentes ficam visíveis, por isso não é preciso apagá-las.

## Acrescentar ou mudar um espetáculo

1. **Espetáculos → Lista de espetáculos**.
2. Abrir um existente (clicar no título) ou **Adicionar Espetáculo**.
3. **Foto:** carregar em *Escolher uma imagem* e arrastar a foto. Usar fotos **horizontais**, de preferência com menos de 1 MB.
4. **Dossier:** podem anexar o PDF do espetáculo. Aparece um botão "Dossier (PDF)".
5. **Ficha técnica e requisitos:** lotação, espaço necessário e ficha artística aparecem num separador que o visitante abre.
6. Para esconder um espetáculo fora de época (ex.: os de Natal em março), basta desligar **Mostrar no site**. Não é preciso apagar.
7. **Publicar → Publicar agora**.

## Mudar textos, email ou telefone

**Textos e contactos → Textos gerais e contactos.** O email e o telefone só aparecem no site depois de preenchidos. Num texto longo, para começar um novo parágrafo, deixar uma linha em branco.

## Mudar a ordem

Em qualquer lista, arrastar os itens pelos pontinhos à esquerda do título.

## Fotos: cuidados

- Pedir sempre autorização às pessoas fotografadas e, no caso de crianças, aos pais.
- Creditar o fotógrafo (há um campo para isso nos textos gerais).

## Pedidos de reserva

Os pedidos feitos no formulário do site chegam por email ao endereço configurado. Também ficam guardados no Netlify, em **Forms**.

## Correu mal?

Todas as alterações ficam guardadas no histórico. Quem gere o site (no GitHub) pode repor qualquer versão anterior, por isso não há como perder o site.
