/** Uma atualização do site, no que muda para quem usa (frases curtas, sem termo técnico). */
export interface Release {
  /** Sobe 1 a cada atualização: a tela mostra tudo acima do último id visto neste aparelho. */
  id: number;
  novidades?: string[];
  melhorias?: string[];
  correcoes?: string[];
}

/**
 * A mais nova primeiro. Ao publicar algo que a turma vai notar, acrescente uma entrada no topo com id + 1
 * (ou some à do topo, se ela ainda não foi para o ar).
 */
export const CHANGELOG: Release[] = [
  {
    id: 41, // 2026-12-20
    novidades: [
      "Assistir juntos: a engrenagem do player muda a velocidade (para todos) e a legenda (só para você). A qualidade é automática: o YouTube escolhe pela internet de cada um.",
    ],
    correcoes: ["A legenda do Assistir juntos não liga mais sozinha."],
  },
  {
    id: 40, // 2026-12-20
    novidades: [
      "As chamadas nas conversas e nos grupos agora ficam no histórico, como no Discord: quem ligou e quanto durou. Se você não entrou, aparece \"Você perdeu uma chamada\".",
    ],
  },
  {
    id: 39, // 2026-12-15
    novidades: [
      "Jogar junto: o botão de controle na call abre uma sala nova na Sala de Jogos e manda o convite no chat da call. Quem clicar em Entrar cai na mesma sala, e o primeiro a chegar escolhe o jogo.",
    ],
  },
  {
    id: 38, // 2026-12-15
    melhorias: [
      "O Resenha ficou mais leve: as auras e os nicks da Loja ficam parados no chat e nas listas e se mexem quando você passa o mouse ou quando a pessoa fala na call. No cartão de perfil e na Loja continuam se mexendo o tempo todo.",
    ],
  },
  {
    id: 37, // 2026-12-15
    novidades: [
      "Quando alguém começa ou para de transmitir a tela na call, toca um aviso.",
      "Transmitindo, você ouve quando alguém abre ou fecha a sua tela. No topo da transmissão aparecem os rostinhos de quem está assistindo (passe o mouse para ver o nome).",
    ],
  },
  {
    id: 36, // 2026-12-12
    novidades: [
      "Ctrl+K abre o \"Ir para…\": digite o começo do nome de uma roda, sala, conversa ou amigo e aperte Enter. # filtra só salas, @ só pessoas e ! só rodas.",
      "Atalhos de teclado: Alt+↑/↓ troca de sala, Alt+Shift+↑/↓ vai para a próxima com mensagem nova, Ctrl+Shift+M liga e desliga o microfone e Ctrl+Shift+D ensurdece. Ctrl+/ mostra todos.",
      "No celular, as rodas ficam numa gaveta: toque no botão do topo ou arraste da borda esquerda. O menu de baixo ganhou Menções (onde te chamaram) e Você (seu perfil e status).",
    ],
    melhorias: [
      "Salas e conversas abrem mais rápido: as mensagens começam a carregar quando você passa o mouse e, enquanto chegam, aparece o desenho delas no lugar do \"Carregando…\".",
    ],
  },
  {
    id: 35, // 2026-12-12
    novidades: [
      "O Início virou a tela dos Amigos: uma linha por amigo, com busca, e Mensagem, Ligar e mais opções ao passar o mouse. Ao lado, \"Rolando agora\" mostra as calls abertas, quem está jogando e os eventos da semana nas suas rodas.",
      "Nas salas de texto, a lista de quem está na roda fica ao lado da conversa (o botão de pessoas no topo esconde e mostra).",
    ],
    melhorias: [
      "Os avisos do topo (sem conexão, atualização, notificações) aparecem um de cada vez, o mais importante primeiro.",
      "O feedback agora fica no botão \"Mandar feedback\", na coluna Rolando agora do Início.",
    ],
  },
  {
    id: 34, // 2026-12-12
    novidades: [
      "No computador, as suas rodas ficam numa coluna à esquerda, a um clique de qualquer tela, com aviso de mensagem nova, menções e de quem está em call. Arraste uma roda para mudar a ordem.",
      "Cada roda abre direto na última sala que você viu. A página da roda virou a Visão geral, no topo da lista de salas, e o nome da roda abre o menu dela (convidar, apelido, ajustes e sair).",
      "Você fica sempre embaixo da lista: microfone, fone e Configurações a um clique, até antes de entrar numa chamada. Durante a call, o painel da voz aparece ali, com câmera, tela e sair.",
    ],
    melhorias: ["No computador, as conversas ficam na coluna do Início, junto com Amigos e a Loja."],
  },
  {
    id: 33, // 2026-12-12
    melhorias: [
      "Na conversa com um amigo, clicar na foto dele lá em cima abre o perfil.",
      "Na conversa a dois e na tela de Amigos o perfil abre no centro da tela, como o seu; o cartão ao lado da foto ficou só para grupos e rodas.",
    ],
  },
  {
    id: 32, // 2026-12-12
    melhorias: ["Quando chega item novo na Loja, aparece um \"Novo\" nas suas moedas e na aba Loja das Configurações, até você dar uma olhada."],
  },
  {
    id: 31, // 2026-12-12
    correcoes: [
      "Os efeitos novos de nick não passam mais da borda: nome comprido quebra a linha na Loja e no cartão, como os outros, e é cortado com reticências nas listas.",
    ],
  },
  {
    id: 30, // 2026-12-11
    novidades: [
      "Leva nova na Loja: 8 auras animadas para a foto, 6 efeitos de nick e 6 cenários para o cartão. As peças do mesmo tema formam conjuntos que saem 20% mais baratos comprados juntos; se você já tem uma, o desconto vale para o que falta.",
    ],
  },
  {
    id: 29, // 2026-12-11
    novidades: [
      "Mais jeitos de ganhar moedas: o bônus do dia cresce a cada dia seguido (até 50), cada mensagem enviada vale 1 moeda (até 20 por dia) e você ganha 100 quando alguém cria conta pelo seu convite.",
    ],
  },
  {
    id: 28, // 2026-12-11
    melhorias: ["O \"Em voz\" também aparece na lista de conversas, no lugar da última mensagem, enquanto o amigo está na chamada."],
  },
  {
    id: 27, // 2026-12-11
    novidades: [
      "Quando um amigo está numa chamada de roda ou grupo seu, aparece \"Em voz\" na conversa com ele e na lista de amigos. Passe o mouse para ver onde; na conversa, clique para ir até a chamada.",
    ],
    correcoes: ["A foto pequena de quem você responde não fica mais torta com a moldura ou o enfeite da Loja."],
  },
  {
    id: 26, // 2026-12-11
    novidades: [
      "Loja nova com 8 extras: Órbita, Anel de fogo e Anel de ouro para a foto; Nick glitch, Nick em chamas e Nick dourado; Confete e Chuva no cartão.",
    ],
  },
  {
    id: 25, // 2026-12-11
    melhorias: [
      "O que você compra na Loja agora aparece no Perfil dos ajustes, junto com moldura e fonte: dá para trocar ou tirar ali mesmo, vendo na prévia do cartão.",
    ],
  },
  {
    id: 24, // 2026-12-11
    melhorias: [
      "Os cartões de link (Twitch, YouTube, sites) não carregam mais de novo toda vez que você volta a uma conversa: aparecem prontos, já no tamanho certo, como no Discord.",
    ],
  },
  {
    id: 23, // 2026-12-11
    correcoes: [
      "Ao abrir uma conversa sem nada novo, às vezes ela parava no meio em vez de ir até a última mensagem (quando uma foto, vídeo ou link terminava de carregar na hora). Agora vai sempre até o fim.",
    ],
  },
  {
    id: 22, // 2026-12-11
    melhorias: ["No Perfil dos ajustes, o botão “Salvar perfil” fica sempre à vista no pé da janela: não precisa mais rolar até o fim."],
    correcoes: ["Avisos como “Perfil salvo” apareciam atrás da janela de ajustes (e de outras janelas). Agora aparecem na frente."],
  },
  {
    id: 21, // 2026-12-11
    melhorias: [
      "No balão do perfil, como no Discord: adicionar amigo e o “…” com as opções no canto da capa, e o campo “Conversar com @fulano” para mandar mensagem dali mesmo.",
      "Botão direito em alguém no Início ou em “Quem está aqui” abre o menu da pessoa: perfil, mensagem, chamada, convidar para uma roda, amizade e bloquear.",
      "No Início, clicar num amigo online abre a conversa com ele.",
      "O balão do perfil abre do lado com mais espaço (na roda, à esquerda de “Quem está aqui”). O seu próprio perfil voltou a abrir no meio da tela.",
    ],
  },
  {
    id: 20, // 2026-12-11
    melhorias: [
      "Clicar em alguém (na lista de membros, numa mensagem, nos amigos) abre o cartão do perfil num balão ali do lado, como no Discord. Passe o mouse na foto e clique para abrir o perfil no meio da tela.",
    ],
  },
  {
    id: 19, // 2026-12-11
    correcoes: [
      "Com o anel da loja girando no seu avatar lá no topo, uma barra de rolagem ficava aparecendo e sumindo embaixo da tela. Não aparece mais.",
    ],
  },
  {
    id: 18, // 2026-12-11
    melhorias: [
      "Nos ajustes, a aba aberta mostra embaixo dela as partes da página (ex.: Conta > E-mail, Bloqueados), como no Discord. Clicar leva direto até a parte.",
    ],
    correcoes: [
      "O anel comprado na loja agora encosta na foto (ou logo depois da moldura), sem aquele espaço vazio quando você tira a moldura.",
      "Em “Quem está aqui”, a moldura e o anel da loja não ficam mais cortados na linha de quem tem capa.",
    ],
  },
  {
    id: 17, // 2026-12-11
    correcoes: [
      "No app do Windows, o botão “Apelido” da roda (e “Mudar apelido na roda” na chamada) não fazia nada. Agora abre uma janelinha para escrever o apelido.",
    ],
  },
  {
    id: 16, // 2026-12-11
    correcoes: [
      "No app do Windows, o botão “+ Categoria” (ajustes da roda > Salas e emojis) não fazia nada. Agora o nome da categoria vai num campo ao lado do botão.",
      "Nos ajustes da roda, o nome das salas de voz sumia, espremido pelo campo de limite de pessoas.",
    ],
  },
  {
    id: 15, // 2026-12-11
    melhorias: [
      "Os ajustes ficaram mais juntos, com menos tela vazia: na roda, “Salas e emojis” e “Membros e convites” viraram uma página cada; nas suas configurações, “Áudio e legendas” e, no app, “Notificações e Windows”.",
    ],
  },
  {
    id: 14, // 2026-12-11
    melhorias: [
      "Configurações, ajustes da roda e administração agora abrem numa tela grande, com as abas num menu à esquerda (como no Discord), em vez da janelinha apertada.",
    ],
  },
  {
    id: 13, // 2026-12-11
    novidades: [
      "No app do Windows, a tela de alguém pode abrir numa janela só dela: na tela que você está assistindo, clique no botão de abrir em outra janela (ao lado da tela cheia). Dá para pôr em outro monitor e seguir usando o Resenha na janela principal.",
    ],
  },
  {
    id: 12, // 2026-12-11
    correcoes: ["Na chamada, a voz de quem estava com o site atualizado chegava robotizada para os outros, mesmo com a internet boa. Voltou ao normal."],
  },
  {
    id: 11, // 2026-12-10
    correcoes: [
      "O teste do microfone (“Me ouvir”) e a troca da redução de ruído na chamada usavam o microfone padrão do Windows, e não o escolhido em Configurações > Áudio. Com dois microfones (ex.: o do headset e um de mesa), o som saía mudo. Agora usam sempre o escolhido.",
    ],
  },
  {
    id: 10, // 2026-12-09
    correcoes: [
      "“Me ouvir” fora da chamada: com alguns fones a barra ficava parada e não saía som. Agora o teste toca na saída de áudio escolhida em Configurações > Áudio, a mesma da chamada.",
    ],
  },
  {
    id: 9, // 2026-12-09
    melhorias: [
      "“Me ouvir” funciona a qualquer hora, dentro ou fora da chamada: em Configurações > Áudio, marque para escutar a sua voz com a redução de ruído e o corte de barulho que você escolheu.",
    ],
    correcoes: ["Trocar a redução de ruído durante a chamada não derruba mais o microfone (antes era preciso sair e entrar de novo)."],
  },
  {
    id: 8, // 2026-12-09
    melhorias: [
      "Testar o microfone também durante a chamada: em Configurações > Áudio, marque “Me ouvir” para escutar a sua voz como os amigos escutam. Enquanto estiver marcado, a chamada fica muda: você não ouve ninguém e ninguém ouve você.",
    ],
  },
  {
    id: 7, // 2026-12-09
    novidades: [
      "Clique direito no quadradinho de alguém na chamada (no celular, toque longo) abre o menu da pessoa, como no Discord: perfil, silenciar e volume, cargo, mover de sala e, para quem modera, desligar o microfone, tirar o som ou desconectar.",
      "Hierarquia de cargos: em Ajustes da roda > Cargos, as setas sobem e descem cada cargo. Quem está mais acima manda em quem está abaixo: só tira da roda, castiga, modera na chamada ou troca o cargo de quem tem um cargo abaixo do seu.",
      "Novo poder “Criar, ordenar e dar cargos”: o dono pode deixar outro cargo cuidar dos cargos (só dos que estão abaixo dele).",
    ],
    correcoes: ["Início: “Amigos online” mostra só os seus amigos, e não todo mundo do site."],
  },
  {
    id: 6, // 2026-12-05
    melhorias: [
      "App do Windows: quando sai versão nova do app junto com a do site, ele baixa antes e um clique só atualiza os dois. Enquanto atualiza, aparece uma tela avisando, e o app abre sozinho no fim. Vale a partir da próxima versão do app.",
    ],
  },
  {
    id: 5, // 2026-12-05
    novidades: [
      "Moderação na chamada: quem pode expulsar da roda desliga o microfone ou tira o som de alguém, move a pessoa para outra sala ou desconecta da chamada. Fica no botão de volume do quadradinho da pessoa ou no “…” ao lado do nome dela na lateral.",
      "Limite de pessoas na sala de voz: em Ajustes da roda > Salas, o número ao lado da sala. A lateral mostra quantos cabem (ex.: 3/5).",
    ],
  },
  {
    id: 4, // 2026-12-05
    novidades: [
      "Emojis da roda: em Ajustes da roda > Emojis, quem cuida das salas sobe imagens ou GIFs; nas salas, escreva :nome: ou pegue em “Da roda” no botão de emoji. Sozinhos na mensagem, ficam grandes.",
      "Eventos: na página da roda, “+ Marcar” o filme de sexta ou a ranked (dia, hora e sala). Quem disser “Vou” recebe o aviso na hora, até no celular.",
      "Tópicos: no balão de conversa ao passar o mouse numa mensagem, abra uma conversa paralela ao lado da sala. A mensagem mostra quantas respostas tem; só quem abriu o tópico ou foi mencionado recebe aviso.",
      "Encaminhar mensagem (a seta ao passar o mouse) para outra conversa ou sala, com foto, vídeo e áudio. Aparece “Encaminhada” e não diz de onde veio.",
      "Banir da roda: a pessoa sai e não volta nem por convite, até alguém desbanir (Ajustes da roda > Membros).",
      "Castigo: por 5 minutos até 1 semana a pessoa só lê a roda, sem escrever nem entrar na chamada.",
      "Sala só para alguns cargos: em Ajustes da roda > Salas, escolha quem vê cada sala (aparece um cadeado nela).",
      "Apelido por roda: no botão Apelido da página da roda, escolha como você aparece nela (nas mensagens, na lista e na chamada).",
      "Categorias de salas: em Ajustes da roda > Salas, crie categorias e escolha a de cada sala; a lateral agrupa as salas por elas.",
    ],
  },
  {
    id: 3, // 2026-12-05
    novidades: [
      "Enquetes: no botão de gráfico da caixa de mensagem. Até 10 respostas, uma ou várias escolhas, e prazo de 1 hora a 1 semana; passe o mouse numa resposta para ver quem votou.",
    ],
    melhorias: [
      "Linha vermelha “Novas” marcando onde você parou de ler. Se as novas não cabem na tela, a sala já abre nela.",
    ],
  },
  {
    id: 2, // 2026-12-05
    melhorias: ["Fechou esta tela sem ler? Dá para rever em Configurações > Conta > O que mudou."],
  },
  {
    id: 1, // 2026-12-05
    novidades: [
      "Esta tela: depois de cada atualização aparece aqui o que mudou desde a sua última visita.",
      "Prévia de links no chat: título, resumo e imagem do site embaixo da mensagem, e vídeo do YouTube tocando na conversa.",
      "Mensagens fixadas: o alfinete no topo da sala ou da conversa guarda as mensagens importantes (fixa quem modera a roda, e qualquer um nas conversas).",
      "Jogo aberto embaixo do seu nome (🎮 Fortnite), pelo app do Windows. Liga e desliga em Configurações > Windows.",
      "App para Android, com notificação mesmo com o app fechado: botão App no site pelo celular.",
      "Menções: ao digitar @ aparecem as pessoas do grupo ou da roda, e @todos avisa todo mundo.",
      "Áudio no chat: com a caixa vazia, o botão de enviar vira gravar.",
    ],
    melhorias: [
      "As mensagens não lidas das rodas não somem ao recarregar e acompanham do PC para o celular.",
      "Silenciar roda, sala ou conversa por 15 min até 24 h, ou até reativar, valendo em todos os aparelhos.",
      "Assistir juntos: tela cheia, clique no vídeo pausa para todos e o mini player muda de tamanho.",
      "Zoom nas fotos do chat: rodinha, pinça e duplo clique.",
      "Número de mensagens novas no ícone da barra de tarefas (app do Windows).",
    ],
    correcoes: [
      "O áudio do chat saía mudo em alguns PCs: agora grava pelo microfone escolhido nas Configurações.",
      "Clicar na barra de rolagem de uma janela não fecha mais a janela.",
      "Celular: o som da chamada volta sozinho quando o aparelho o pausa, e o seletor de GIF não some com o teclado aberto.",
    ],
  },
];

export const LATEST_RELEASE = CHANGELOG[0]!.id;

/** Tudo o que saiu depois de `seenId`, junto por tipo: quem ficou várias atualizações sem entrar vê todas. */
export function unseenChanges(seenId: number) {
  const fresh = CHANGELOG.filter((r) => r.id > seenId);
  return {
    novidades: fresh.flatMap((r) => r.novidades ?? []),
    melhorias: fresh.flatMap((r) => r.melhorias ?? []),
    correcoes: fresh.flatMap((r) => r.correcoes ?? []),
  };
}
