# Colocar o Resenha no ar

O servidor fica ligado 24 h numa VPS (um computador alugado na nuvem). Seus amigos só abrem o link no Chrome ou no Edge, sem instalar nada.

Tempo total: cerca de 30 minutos. Você faz tudo pelo navegador e pelo PowerShell do Windows.

## Onde hospedar

| Opção | Custo (out/2026) | Para quem |
|---|---|---|
| **Hostinger VPS KVM 1, São Paulo** (recomendado) | R$ 29,99/mês na promoção, pago de uma vez pelo período contratado; renova a R$ 59,99/mês | 1 vCPU, 4 GB de RAM, 4 TB de tráfego. Sobra para 10 pessoas, inclusive com tela compartilhada. |
| Hostinger KVM 2, São Paulo | R$ 42,99/mês na promoção; renova a R$ 77,99/mês | Se quiser folga para crescer. |
| Oracle Cloud "Always Free", São Paulo | R$ 0 | ARM com 2 núcleos e 12 GB (limite reduzido em jun/2026). Exige cartão, costuma faltar capacidade para criar a máquina e tem firewall em dois lugares. Só vale se você quiser gastar zero e topar mais configuração. |

**Sobre o tráfego:** uma tela no perfil "Jogos" (1080p a 60 fps, ~9 Mbps) para 9 pessoas consome ~36 GB por hora. Os 4 TB do KVM 1 dão para mais de 100 horas de transmissão por mês.

**Escolha São Paulo**, seja qual for o provedor. A latência da voz depende da distância até o servidor.

Os preços mudam, então confira na hora da compra. O preço promocional costuma exigir pagar o período inteiro adiantado.

## Passo a passo (Hostinger + DuckDNS)

### 1. Contrate a VPS

1. Na Hostinger, escolha **VPS → KVM 1**.
2. Na configuração:
   - **Localização:** Brasil (São Paulo).
   - **Sistema:** Ubuntu 24.04, o modelo puro ou o "com Docker"; os dois servem.
   - **Senha de root:** uma senha forte. Guarde-a.
3. Quando a máquina estiver pronta, **anote o IP** que aparece no painel (algo como `191.x.x.x`).

Se você ativar o **firewall do painel da Hostinger**, libere estas portas:
- `22/tcp` (SSH);
- `80/tcp` e `443/tcp` (site);
- `443/udp` (HTTP/3);
- `7881/tcp` e `7882/udp` (voz).

### 2. Crie o endereço grátis no DuckDNS

1. Entre em [duckdns.org](https://www.duckdns.org) com sua conta Google ou GitHub.
2. Crie um subdomínio, por exemplo `minharesenha`. O endereço fica `minharesenha.duckdns.org`.
3. Em **current ip**, cole o IP da VPS e clique em **update ip**.

Prefere um domínio próprio (ex.: `.com.br` no registro.br)? Crie um registro **A** apontando para o IP da VPS e use esse domínio no passo 5.

### 3. Conecte na VPS pelo Windows

No PowerShell normal, sem "Executar como administrador":

```powershell
ssh root@SEU_IP
```

Na primeira vez, ele pergunta se confia no servidor: digite `yes`. Depois, digite a senha de root. A senha não aparece enquanto você digita; isso é normal.

Daqui em diante, os comandos são digitados **dentro da VPS**.

### 4. Dê à VPS acesso de leitura ao repositório

O repositório é privado, então a VPS precisa de uma chave própria, que só pode **ler** o código.

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/resenha_deploy -C "vps-resenha"
cat ~/.ssh/resenha_deploy.pub
```

1. Copie a linha que começa com `ssh-ed25519`.
2. No GitHub, abra o repositório e vá em **Settings → Deploy keys → Add deploy key**.
3. Título: `VPS`. Cole a chave e **deixe desmarcado** "Allow write access". Salve.

Em seguida, baixe o projeto:

```bash
apt-get update && apt-get install -y git
GIT_SSH_COMMAND="ssh -i ~/.ssh/resenha_deploy -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new" \
  git clone git@github.com:DiegoSilistino/resenha.git /opt/resenha
cd /opt/resenha
git config core.sshCommand "ssh -i ~/.ssh/resenha_deploy -o IdentitiesOnly=yes"
```

### 5. Rode o instalador

```bash
bash deploy/setup-vps.sh minharesenha.duckdns.org
```

O script faz tudo sozinho:
- instala o Docker;
- cria o arquivo de configuração com um segredo aleatório;
- avisa se o DuckDNS ainda não aponta para esta VPS;
- sobe o app, o servidor de voz e o HTTPS automático.

No fim, mostra o **link de convite do administrador**. Na primeira vez leva uns 5 minutos.

### 6. Entre e convide a turma

1. Abra o link de convite e crie sua conta de administrador.
2. Mande o endereço do site para a turma: qualquer pessoa cria conta em **Criar conta**, na tela de entrada. Para alguém já cair dentro de uma roda privada, gere um convite em **Ajustes da roda → Convites**.

O primeiro acesso pode demorar até 1 minuto enquanto o certificado HTTPS é emitido.

## Ativar os GIFs (opcional)

Desde 30/06/2026 o Google desligou a API do Tenor, então os GIFs vêm do GIPHY.

1. Crie uma conta em [developers.giphy.com](https://developers.giphy.com) e clique em **Create an API Key** (tipo **API**).
2. Copie a chave e, na VPS:
   ```bash
   cd /opt/resenha && echo "GIPHY_API_KEY=COLE_A_CHAVE_AQUI" >> .env && bash deploy/setup-vps.sh
   ```

A chave grátis permite 100 buscas por hora para o grupo todo. O servidor guarda as buscas repetidas e os "em alta" em cache, então isso costuma sobrar. A chave fica só no servidor; os navegadores nunca a veem.

## Ligar o "Jogar junto" (opcional)

Com o endereço da Sala de Jogos, a call ganha um botão de controle: ele abre uma sala nova lá e manda o link no chat da call, que aparece como cartão com **Entrar**. Quem chega primeiro cria a sala e escolhe o jogo no lobby. Na VPS:

```bash
cd /opt/resenha && echo "SALA_DE_JOGOS_URL=https://jogos.seudominio.com" >> .env && bash deploy/setup-vps.sh
```

A Sala de Jogos precisa estar numa versão que aceite o link `?criar=1`.

## Ativar o e-mail (opcional): recuperar a senha

Com e-mail ligado, cada pessoa pode cadastrar um endereço (no cadastro ou em **Configurações → Conta**) e usar **Esqueci minha senha** na tela de entrada. Sem ele, tudo funciona igual, e quem esquecer a senha depende de um administrador.

O servidor manda os códigos por SMTP. Um jeito grátis é o **Brevo** (300 e-mails por dia):

1. Crie uma conta em [brevo.com](https://www.brevo.com). Em **Senders, domains & dedicated IPs → Senders**, cadastre e confirme o e-mail que vai aparecer como remetente.
2. Em **SMTP & API → SMTP**, clique em **Generate a new SMTP key**. A página mostra o servidor, a porta, o login e a chave.
3. Na VPS, abra o `.env` com `cd /opt/resenha && nano .env`, cole no fim (trocando pelos seus dados) e salve com Ctrl+O, Enter, Ctrl+X:
   ```
   SMTP_HOST=smtp-relay.brevo.com
   SMTP_PORT=587
   SMTP_USER=o-login-que-o-brevo-mostrou
   SMTP_PASS=a-chave-smtp
   MAIL_FROM=Resenha <o-email-que-voce-confirmou>
   ```
4. Rode `bash deploy/setup-vps.sh`.

Para testar, cadastre o seu e-mail em **Configurações → Conta**: o código deve chegar em até um minuto (olhe também o spam).

Dá para usar qualquer outro serviço com SMTP. Com um Gmail, por exemplo: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, o seu Gmail em `SMTP_USER` e uma [senha de app](https://myaccount.google.com/apppasswords) em `SMTP_PASS` (exige a verificação em duas etapas da conta Google ligada). A chave fica só no `.env` da VPS: não a mande para ninguém.

**Alguém perdeu o celular da verificação em duas etapas e os códigos de reserva?** Em **Administrar o site → Membros**, o botão **Desligar 2 etapas** deixa a pessoa entrar só com a senha.

## App Android

O app do Android abre o mesmo site (as novidades chegam sem reinstalar) e soma o que o navegador não dá: notificação com o app fechado e a chamada continuando com a tela bloqueada. O GitHub Actions (`.github/workflows/android.yml`) monta o `Resenha.apk` a cada mudança na pasta `android/` e publica na release **android**. O botão **App** do site, no Android, baixa dali. No iPhone continua sendo o site na Tela de Início.

### 1. A chave que assina o app (uma vez)

O Android só instala uma versão nova por cima se ela vier assinada com a mesma chave. Ela fica fora do repositório, numa pasta com `resenha.p12`, a senha e o certificado (ex.: `Documentos\resenha-android-chave`). **Guarde uma cópia dessa pasta**: sem ela, a turma teria que desinstalar e instalar o app de novo.

No GitHub, em **Settings → Secrets and variables → Actions → New repository secret**, crie:

- `ANDROID_KEYSTORE_BASE64`: o conteúdo de `ANDROID_KEYSTORE_BASE64.txt`;
- `ANDROID_KEYSTORE_PASSWORD`: o conteúdo de `ANDROID_KEYSTORE_PASSWORD.txt`.

O site que o app abre vem da variável `RESENHA_URL`, a mesma do app de Windows.

### 2. Notificação com o app fechado (Firebase, grátis)

1. Em [console.firebase.google.com](https://console.firebase.google.com), crie um projeto (o Google Analytics pode ficar desligado).
2. Adicione um app **Android** com o pacote `br.resenha.app` e baixe o `google-services.json`. No GitHub, crie o segredo `GOOGLE_SERVICES_JSON` com o conteúdo desse arquivo.
3. Em **Configurações do projeto → Contas de serviço**, clique em **Gerar nova chave privada**. Na VPS, cole o conteúdo do arquivo baixado em `nano /opt/resenha/chave.json` e rode:
   ```bash
   cd /opt/resenha && echo "FCM_SERVICE_ACCOUNT=$(base64 -w0 chave.json)" >> .env && rm chave.json && bash deploy/setup-vps.sh
   ```

Sem o segredo do passo 2, o app sai sem push. Sem a chave do passo 3, o servidor não manda nada. Com os dois, dentro do app, **Configurações → Notificações** mostra "Ativadas neste celular".

O push vai para quem não está com o Resenha na frente em nenhum aparelho (PC ou celular). Conversa privada e chamada avisam sempre. Nas rodas vale o **Avisar sobre** das Configurações do app, a não ser que a pessoa tenha escolhido outro aviso para a roda ou a sala.

### 3. Registrar o app no Google (exigência no Brasil)

Desde 30/09/2026, celulares Android no Brasil só instalam apps de fora da Play Store se o pacote estiver registrado no [Android Developer Console](https://developer.android.com/developer-verification/guides/limited-distribution). Para uma turma serve a conta de **distribuição limitada**: é grátis, vale para um grupo pequeno de aparelhos e não pede documento. Registre o pacote `br.resenha.app` com o certificado de assinatura (`certificado.pem`; o SHA-256 está em `certificado-sha256.txt`).

Sem o registro, cada pessoa precisa ligar, nas opções do desenvolvedor do celular, **Permitir apps de desenvolvedores não verificados** e esperar 24 horas uma vez.

### 4. Montar

Com os segredos criados, abra **Actions → App Android → Run workflow**. O app sai em `https://github.com/DiegoSilistino/resenha/releases/download/android/Resenha.apk`, e quem já tem instalado atualiza baixando e abrindo de novo.

## Atualizar depois de mudanças no código

```bash
ssh root@200.141.28.74
cd /opt/resenha && git pull && bash deploy/setup-vps.sh
```

Contas, mensagens e arquivos ficam guardados: a atualização só troca o programa. Quem estiver com o Resenha aberto durante a atualização não precisa fazer nada: a página recarrega sozinha na versão nova quando precisar. Se ela mudar a estrutura do banco, o servidor guarda antes uma cópia em `backups/resenha-antes-da-vN-….db`.

## Backup e restauração

- **Automático, no servidor:** uma cópia do banco por dia (as últimas 7).
- **Para guardar fora da VPS:** no app, Administrar o site → Backup → **Baixar backup completo**. Faça isso toda semana e guarde o arquivo no PC ou no Google Drive.

Para restaurar, conecte na VPS e rode de dentro de `/opt/resenha`:

| O que aconteceu | Comando |
|---|---|
| Alguém apagou algo sem querer | `bash deploy/restore.sh` lista as cópias; depois `bash deploy/restore.sh resenha-AAAA-MM-DD.db` |
| A VPS se perdeu e você criou outra | Instale normalmente (passos 1 a 5), mande o backup do PC com `scp resenha-backup-AAAA-MM-DD.tar root@NOVO_IP:/root/` e rode `bash deploy/restore.sh /root/resenha-backup-AAAA-MM-DD.tar` |

O script pede confirmação e guarda os dados atuais antes de substituir (dá para desfazer).

## Quando algo dá errado

| Sintoma | Verifique |
|---|---|
| O site não abre ou o navegador avisa "não seguro" | O IP no DuckDNS é o da VPS? As portas 80 e 443 estão liberadas? Veja o log com `docker compose logs caddy`. |
| A voz não conecta | Entre no app e abra `https://SEU_DOMINIO/api/voice/health`. Confira as portas `7881/tcp` e `7882/udp` e veja o log com `docker compose logs livekit`. |
| Um amigo diz que "deu erro" | Abra Administrar o site → **Erros**: lá aparece o que falhou no navegador dele (chamada, microfone, tela, redução de ruído), quando, qual navegador e os detalhes técnicos. Um aviso aparece na lateral quando chega erro novo (o painel abre clicando no seu perfil → Administrar o site). |
| Alguém esqueceu a senha | `docker compose exec app node dist/cli.js reset-password USUARIO` |
| Gerar um convite pelo terminal | `docker compose exec app node dist/cli.js invite` |
| Ver se tudo está rodando | `docker compose ps` |
| Disco enchendo | Veja o espaço em Administrar o site → Backup. Os logs já têm limite; o que cresce são os anexos (os sons da mesa são pequenos: até 60 sons de ~0,4 MB). |

Para backup, veja a seção **Manutenção** do [README](README.md).
