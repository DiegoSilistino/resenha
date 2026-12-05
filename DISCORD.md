# O que o Discord tem e o Resenha não

Lista para escolher o que fazer a seguir. Saiu de uma comparação com o Discord feita procurando cada recurso no código (dezembro de 2026). Marque `[x]` quando ficar pronto.

Já existe no Resenha e ficou de fora da lista: privado, grupos, amigos, cargos, @todos, respostas, reações, GIFs, figurinhas, áudio gravado, busca, compartilhar a tela, mesa de sons, assistir juntos, criptografia, legendas, silenciar por sala e loja.

## Primeiro (mais uso para um grupo de amigos)

- [x] **Notificação no celular com o app fechado.** Feito no Android com o app (pasta `android/`, push pelo Firebase). No iPhone continua sendo o site, sem aviso com ele fechado.
- [x] **Não lidas das rodas guardadas no servidor.** Não somem ao recarregar e acompanham do PC para o celular, com as menções. Ler em um aparelho apaga nos outros na hora (nas conversas também).
- [x] **Prévia de links.** Título, resumo e imagem do site embaixo da mensagem (a imagem passa pelo servidor), e o YouTube toca dentro da conversa.
- [x] **Fixar mensagens** numa sala ou conversa: alfinete no topo mostra as fixadas (até 50). Na roda fixa quem modera (expulsar) ou cuida das salas.
- [x] **Enquetes** ("que dia a gente joga?"): botão de gráfico na caixa de mensagem, até 10 respostas, uma ou várias escolhas, prazo de 1 hora a 1 semana.

## Chat

- [x] Tópicos (conversa paralela a partir de uma mensagem): painel ao lado da sala, só nas salas de texto das rodas; a mensagem de origem mostra quantas respostas tem
- [x] Encaminhar mensagem para outra sala ou conversa, com os anexos; aparece "Encaminhada" sem dizer de onde veio
- [x] Emojis próprios da roda (`:caramelo:` no meio do texto): Ajustes da roda > Emojis, até 50; seção "Da roda" no seletor. Ainda não servem para reagir
- [x] Eventos marcados ("sexta 21h, filme") com aviso na hora para quem disse "Vou" (site, Windows e push no Android), na página da roda
- [x] Linha "novas mensagens" marcando onde você parou de ler; se ela fica acima da tela, a sala abre nela

## Rodas e moderação

- [x] **Banir.** Sai e não volta por roda aberta, convite nem pedido; lista de banidos com desbanir (Ajustes > Membros)
- [x] Castigo temporário: de 5 minutos a 1 semana a pessoa só lê (sem escrever nem entrar na chamada)
- [x] Sala visível só para um cargo (Ajustes > Salas > Quem vê; o dono e quem cuida das salas sempre veem)
- [x] Categorias para agrupar as salas (Ajustes > Salas; a lateral e a página da roda agrupam por elas)
- [x] Apelido diferente em cada roda (botão Apelido na página da roda)

## Voz

- [x] Moderador mutar ou ensurdecer alguém na chamada, mover a pessoa para outra sala ou tirar ela de lá: quem pode expulsar da roda, no painel de volume do quadradinho ou no "…" da pessoa na lateral. O microfone travado vale na roda toda até liberarem (o LiveKit recusa); o som travado é o app que corta. Fica na memória do servidor: reiniciar libera
- [x] Limite de pessoas por sala (Ajustes > Salas, número ao lado da sala de voz; quem modera entra mesmo cheia)
- [ ] Desfoque ou fundo virtual na câmera
- [x] "Jogando X" automático pelo app do Windows: "🎮 Fortnite" embaixo do nome (Configurações → Windows liga e desliga). Jogo fora da lista em `web/src/lib/games.ts` só aparece se for aberto pela Steam

## Não vale a pena para a turma

Bots e webhooks, modo lento, canais de anúncio, sobreposição dentro do jogo, gravar clipes, palco e descoberta de servidores.
