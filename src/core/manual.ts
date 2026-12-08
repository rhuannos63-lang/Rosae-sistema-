// Manual do sistema: capítulos com passo a passo detalhado, na ordem em que o trabalho acontece.
export type Passo = { titulo: string; texto: string };
export type Capitulo = {
  id: string;
  titulo: string;
  icone: string;
  resumo: string;
  link?: { para: string; rotulo: string };
  passos: Passo[];
  dicas?: string[];
  atencao?: string[];
};

export const MANUAL: Capitulo[] = [
  {
    id: 'primeiros-passos', titulo: 'Primeiros passos', icone: 'inicio',
    resumo: 'Entrar no sistema, instalar no celular e conhecer a tela principal.',
    passos: [
      { titulo: 'Entre com seu e-mail e senha', texto: 'Abra o endereço do sistema no navegador. Na primeira vez, ou se esquecer a senha, toque em “Primeiro acesso ou esqueci a senha” na tela de entrada e siga o link que chega por e-mail.' },
      { titulo: 'Instale como aplicativo no celular', texto: 'No Android (Chrome): abra o sistema, toque nos três pontos e em “Instalar aplicativo” ou “Adicionar à tela inicial”. No iPhone (Safari): toque em Compartilhar e em “Adicionar à Tela de Início”. O ícone da ROSAE aparece junto dos outros aplicativos e abre em tela cheia.' },
      { titulo: 'Conheça os departamentos', texto: 'O sistema é organizado como uma empresa, em quatro departamentos: Comercial e Orçamentos, Gestão de Obras, Financeiro e Empresa e Sistema. Cada um é uma pasta: ao entrar, você vê os números do setor, as subpastas e o que precisa de atenção. Telas parecidas ficam juntas numa subpasta só, com abas no topo (por exemplo, Preços e modelos). No computador, toque na setinha ao lado da pasta no menu para abrir as subpastas. No celular, os departamentos ficam na barra de baixo e tudo aparece em “Mais”.' },
      { titulo: 'Siga a trilha no topo', texto: 'Em cada tela, a linha no alto mostra onde você está (por exemplo, Financeiro › Notas fiscais) e as outras subpastas do mesmo departamento, para trocar com um toque.' },
      { titulo: 'Use a busca rápida', texto: 'Aperte Ctrl + K (no Mac, ⌘ + K) ou toque na lupa para ir direto a qualquer tela, obra, cliente ou proposta digitando o nome.' },
      { titulo: 'Deixe com a sua cara', texto: 'Em Empresa e Sistema → Aparência você escolhe uma das 14 paletas (Verdes, Azuis, Neutros e Quentes). O sistema inteiro muda em harmonia: botões, menu, cartões de destaque e as cores dos gráficos. Também dá para escolher o estilo do menu, o fundo, os cantos e o tamanho do texto.' },
      { titulo: 'Toque em “Como funciona”', texto: 'Toda página e todo departamento têm o botão “Como funciona”, no alto. Ele explica para que serve a tela, mostra o passo a passo e, em “Mostrar na tela”, acende cada botão explicado, um de cada vez.' },
    ],
    dicas: ['Os pontos de interrogação ao lado dos campos explicam cada número e cada regra.', 'Cada número do Início é clicável e abre os registros que o explicam.'],
  },
  {
    id: 'inicio', titulo: 'Início (painel de indicadores)', icone: 'grafico', link: { para: '/', rotulo: 'Abrir o Início' },
    resumo: 'A situação da empresa num relance: vendas, recebimentos, contas, caixa e pendências.',
    passos: [
      { titulo: 'Escolha o período', texto: 'No alto, troque entre Mês, Semestre e Ano e use as setas ‹ › para voltar ou avançar. Todos os indicadores e gráficos acompanham o período escolhido.' },
      { titulo: 'Leia os indicadores principais', texto: 'Aceito pelos clientes (orçamentos aceitos), A receber (o que foi aceito e ainda não entrou), Recebido (aparece quando entra dinheiro), A pagar e Resultado de caixa. O que está só orçado fica no Comercial, não no Início. A seta verde ou vermelha compara com o período anterior.' },
      { titulo: 'Explore os gráficos', texto: 'Passe o mouse (ou o dedo) sobre as barras para ver os valores. Clique num mês do fluxo de caixa para ver o detalhe e os atalhos para os lançamentos. Na legenda, toque numa série para escondê-la ou mostrá-la.' },
      { titulo: 'Veja como tabela', texto: 'Nos gráficos com o botão “Tabela”, os mesmos números aparecem em linhas e colunas, bons para conferir ou copiar.' },
      { titulo: 'Acompanhe as metas', texto: 'As barras de meta aparecem quando há meta definida em Configurações → Metas.' },
    ],
    atencao: ['Aceito não é dinheiro em caixa, e resultado de caixa não é lucro contábil: são números diferentes e aparecem separados de propósito.'],
  },
  {
    id: 'comercial', titulo: 'Funil: do contato à obra', icone: 'comercial', link: { para: '/comercial', rotulo: 'Abrir o funil' },
    resumo: 'Todos os negócios numa tela só, do primeiro contato à obra entregue, cada um com o próximo passo.',
    passos: [
      { titulo: 'Os números de cima', texto: 'Em negociação (contatos, orçamentos e propostas enviadas), Com o cliente (propostas aguardando aceite), Fechado no mês (aceites do mês e a conversão dos últimos 90 dias) e Precisam de você (próxima ação atrasada, ou aceite e contrato parados há 3 dias ou mais). Tocar em “Precisam de você” mostra só esses.' },
      { titulo: 'As fases', texto: 'Contato (sem proposta), Orçamento (proposta em preparação), Enviada (com o cliente), Aceita (falta o contrato), Contrato (emitido, aguardando assinatura) e Em execução (contrato assinado). O negócio muda de fase sozinho: quando você emite a proposta, quando o cliente aceita, quando o contrato é emitido e quando é assinado.' },
      { titulo: 'Um botão por cartão', texto: 'Cada cartão mostra o cliente, o valor, os avisos (abriu o link 3 vezes, vence em 2 dias, parado há 5 dias) e um botão com o próximo passo. Em “Aceita”, o botão “Gerar contrato” cria a obra com serviços, etapas e recebimentos e abre o contrato.' },
      { titulo: 'Cobrar retorno', texto: 'Na fase Enviada, “Cobrar retorno” abre o WhatsApp do cliente com a mensagem pronta e anota no histórico.' },
      { titulo: 'Novo contato ou orçamento', texto: 'O botão “Novo” tem as duas opções. O contato pede a pessoa, o serviço, a origem e a próxima ação com data.' },
      { titulo: 'Dentro do negócio', texto: 'Mostra o caminho inteiro com a fase atual, o próximo passo, os dados do cliente, as propostas e o histórico. Editar, proposta em branco, arquivar e excluir ficam no botão ⋯. A etapa da conversa (aguardando informações, visita, negociação, perdida) é escolhida numa lista.' },
      { titulo: 'Aceita ou não aceita', texto: 'Na proposta, o quadro “O cliente respondeu?” tem dois botões. “Cliente aceitou” registra o aceite feito por WhatsApp, telefone ou pessoalmente (o valor vai para A receber e o trabalho para a agenda). “Não aceita” pede o motivo e arquiva a proposta: nada é excluído, o link do cliente é desativado e param os lembretes, a reserva na agenda e as pendências. Elas ficam em Propostas › Não aceitas e no funil em Não aceitos. “Reabrir” traz de volta.' },
      { titulo: 'Quando o sistema lembra', texto: 'Proposta emitida e não enviada aparece em Pendências como “falta enviar”. Depois de enviada, ela só volta a pedir ação depois de 3 dias sem resposta, se o cliente pedir ajuste ou se a validade vencer, até você marcar aceita ou não aceita. Mandou o PDF por outro caminho? Toque em “Já enviei por outro caminho”.' },
      { titulo: 'Nome das propostas', texto: 'No sistema, cada proposta aparece como número · serviço · cliente · bairro (ex.: PROP-2026-0015 · Resp. Técnica · Ana Paula · Maracanã). O título que o cliente lê no documento continua o mesmo.' },
    ],
    dicas: ['O botão ⋯ do funil guarda a lista de propostas e o formulário pronto para o site da ROSAE: cada envio vira contato aqui sozinho.'],
  },
  {
    id: 'orcamento', titulo: 'Novo orçamento automático', icone: 'varinha', link: { para: '/orcamento', rotulo: 'Fazer um orçamento' },
    resumo: 'Responder poucas perguntas e receber o orçamento calculado, com três pacotes e a apresentação pronta.',
    passos: [
      { titulo: 'Escolha um ou mais serviços', texto: 'Projeto estrutural, projeto arquitetônico, reforço, reforma, construção, regularização de imóveis, laudo ou perícia. Cada tipo tem perguntas próprias. Para juntar serviços na mesma proposta (por exemplo arquitetônico + estrutural + regularização), toque em todos eles: o primeiro marcado é o principal e um toque no marcado tira da proposta.' },
      { titulo: 'Proposta com vários serviços', texto: 'Cada serviço vira um grupo do escopo, com as suas perguntas. Os pacotes somam o mesmo pacote de cada serviço (Essencial com Essencial, e assim por diante), as etapas seguem em sequência e o pagamento é calculado sobre o total. Prazo, deslocamento e pagamento são respondidos uma vez só, para a proposta inteira.' },
      { titulo: 'Informe o cliente', texto: 'Escolha “Já cadastrado” ou “Novo cliente”. Se vier de uma oportunidade do Comercial, o cliente já vem preenchido.' },
      { titulo: 'Responda as perguntas', texto: 'Área, complexidade, número de pavimentos, prazo desejado e o que o cliente pediu. O valor é recalculado na hora a cada resposta.' },
      { titulo: 'Compare os pacotes', texto: 'O sistema monta três opções (Essencial, Recomendado e Exclusivo) com o que cada uma inclui e não inclui. Confira a margem estimada antes de seguir.' },
      { titulo: 'Defina o seu preço', texto: 'Não concordou com o valor calculado? Toque em “Definir meu preço”, ao lado dos pacotes, e digite quanto quer cobrar. A diferença é repartida entre os itens do pacote, o pagamento acompanha e o valor pela tabela continua visível para comparar. “Voltar ao preço da tabela” desfaz.' },
      { titulo: 'Gere a proposta', texto: 'Toque em “Gerar proposta”. Ela é criada como rascunho, com escopo, exclusões, responsabilidades e pagamento. Revise a apresentação e emita quando estiver pronta.' },
      { titulo: 'Ajuste a sua tabela de preços', texto: 'Em Comercial e Orçamentos → Tabela de preços (ou no link “Ajustar tabela de preços” do orçamento), revise valores por m², mínimos, hora técnica, BDI e taxa de ART de cada tipo de serviço. O exemplo ao lado mostra o efeito na hora. Os próximos orçamentos usam a tabela nova; os já emitidos não mudam.' },
    ],
    atencao: ['Os preços que vieram de fábrica são referências iniciais. Revise a tabela com os seus valores antes de enviar orçamentos reais.'],
  },
  {
    id: 'composicoes', titulo: 'Insumos, composições e lista de compras', icone: 'financeiro', link: { para: '/orcamento/composicoes', rotulo: 'Abrir insumos e composições' },
    resumo: 'Custo de material e mão de obra de cada serviço, em três padrões de acabamento, e a lista de compras da obra aprovada.',
    passos: [
      { titulo: 'Conheça a base', texto: 'Em Comercial e Orçamentos → Insumos e composições ficam os insumos (materiais, mão de obra própria e dos profissionais, equipamentos) e as composições: quanto de cada insumo vai em 1 m², 1 m³ ou 1 unidade de serviço, com a metodologia de execução. A base veio com valores de referência do Rio de Janeiro no formato da SINAPI.' },
      { titulo: 'Três padrões de acabamento', texto: 'Cada insumo tem três preços: básico, médio e premium. Material de acabamento (piso, revestimento, louça, tinta, elétrica) muda bastante entre os padrões; cimento, aço e areia não mudam. A mão de obra de acabamento também muda, porque o acabamento premium exige profissional mais caro e mais tempo. Estrutura, fundação e projeto não variam.' },
      { titulo: 'Edite os preços', texto: 'Na aba Insumos e preços, clique no valor de cada padrão e digite o seu. O que você mudar passa a valer nos próximos cálculos. A sua hora e a dos parceiros também ficam aqui.' },
      { titulo: 'Ajuste ou crie composições', texto: 'Abra uma composição para mudar os coeficientes, a metodologia e os fatores de tempo da mão de obra nos padrões básico e premium. “Duplicar” cria uma variação sua a partir de outra.' },
      { titulo: 'Use na proposta', texto: 'Na proposta, aba Custos internos, escolha o padrão de acabamento da obra (Básico, Médio ou Premium) e ligue cada item do escopo às composições. O sistema sugere as mais prováveis. Você vê material, mão de obra e o preço com BDI de cada item e pode tocar em “Usar R$ X no item” para levar o valor à proposta. Uma composição pode ter padrão diferente do geral (por exemplo piso premium numa obra média).' },
      { titulo: 'Condições da obra e logística', texto: 'Na aba Condições da obra ficam as situações que dão trabalho a mais: apartamento com ou sem elevador, material pela escada, casa em terreno em aclive, rua sem acesso para caminhão, comunidade, condomínio com horário reduzido, trabalho à noite, imóvel ocupado, proteção de móveis, ambiente apertado, sem água ou luz, trabalho em altura, entulho ensacado, demolição manual, chuva, fora da Região Metropolitana e área de risco. Cada uma soma um percentual na mão de obra e outro no material, que você edita. Casa térrea de acesso fácil não precisa marcar nada.' },
      { titulo: 'Marque as condições no orçamento', texto: 'No Novo orçamento de reforço, reforma ou construção aparece o cartão “Condições do local e logística”. Marque as que valem: o preço ganha a linha “Logística e condições do local” e a proposta explica ao cliente o que foi considerado. Na proposta, aba Custos internos, as mesmas condições aumentam a mão de obra e o material das composições (a quantidade de material para comprar não muda). A divisão entre mão de obra e material do orçamento automático fica na Tabela de preços, em “Parte de mão de obra no preço da execução”.' },
      { titulo: 'Lista de compras', texto: 'Quando o cliente aceita e você converte em obra, o sistema soma os materiais de todas as composições, com a perda, e cria a lista de compras na aba Materiais da obra, já na embalagem de compra (sacos, galões, barras). Material de acabamento sai com o padrão no nome. Se a obra já existia, use “Lista de compras da proposta” na aba Materiais.' },
    ],
    atencao: ['Os preços da base são estimativas de referência para o Rio de Janeiro. Confira com os seus fornecedores e parceiros antes de usar em orçamentos reais.', 'A lista de compras não aparece para o cliente. Confira as quantidades antes de comprar.'],
  },
  {
    id: 'propostas', titulo: 'Propostas: editar, emitir e enviar', icone: 'documento', link: { para: '/propostas', rotulo: 'Abrir as propostas' },
    resumo: 'Transformar o orçamento numa apresentação de alto padrão e mandar ao cliente com aceite pelo link.',
    passos: [
      { titulo: 'Edite direto na página', texto: 'Abra “Editar na página e emitir”: a proposta aparece como o cliente vai receber, folha por folha. Clique em qualquer texto ou valor para mudar; Enter confirma e Esc desfaz. Nas listas (incluso, não incluso, premissas, destaques dos pacotes), passe o mouse para tirar uma linha no × ou use “+ Adicionar”. Mudou o valor de uma linha ou o total? As parcelas e o pacote acompanham. Tudo salva sozinho.' },
      { titulo: 'Tire as páginas que não quer', texto: 'Em cima de cada folha aparece “Tirar esta página”. Dá para tirar resumo, entendimento, entregáveis, responsabilidades, método, cronograma, escolha do pacote, “Por que a ROSAE” e perguntas frequentes. Capa, escopo, incluso, investimento, pagamento, condições e aceite são obrigatórias. “Mostrar de novo” devolve a página.' },
      { titulo: 'Confira a força da proposta', texto: 'Acima da folha, “Força da proposta” dá uma nota de 0 a 10 e lista os gatilhos de decisão que faltam: resumo do resultado, três pacotes com um recomendado, parcelamento junto do preço, compromissos (preço fechado, ART, prazo), depoimentos de clientes, perguntas frequentes e validade curta. Cada item tem a dica do que fazer.' },
      { titulo: 'Escolha a cor da proposta', texto: 'Logo abaixo da nota, “Cor desta proposta” mostra as paletas. Toque numa cor e a capa, os cartões do resumo, os pacotes e o cronograma mudam juntos. O papel continua branco e a mesma cor vale para a página que o cliente abre e para o PDF.' },
      { titulo: 'Use os gatilhos que já vêm prontos', texto: 'Os pacotes mostram o valor por m² e “em até N parcelas”. A página “Nossos compromissos” vem sugerida pelo tipo de serviço (edite à vontade). Na página “Quem já confiou”, adicione depoimentos no formato “texto” — Nome, cidade; sem depoimento, ela não aparece para o cliente. O aceite mostra a validade e, no link do cliente, quantos dias faltam.' },
      { titulo: 'Tudo dentro da folha', texto: 'Se uma folha tiver muito texto, a letra diminui um pouco sozinha para caber, inclusive no PDF. Se mesmo assim não couber, a folha mostra o aviso “Texto demais para esta folha”: encurte o texto. Quando há muitas parcelas, o pagamento ganha uma página própria.' },
      { titulo: 'Use os formulários quando preferir', texto: 'As abas em “Ajustes por formulário” continuam: apresentação, escopo por ambiente e serviço, incluso, responsabilidades, prazo, pagamento, premissas e custos internos (que nunca aparecem para o cliente).' },
      { titulo: 'Mude valores e insira itens', texto: 'Na aba “Escopo e valores”, mude quantidade e preço de cada item, insira um serviço da biblioteca ou um item livre, ou toque em “Mudar o valor total” para digitar o novo total: a diferença é repartida entre os itens. As parcelas, o pacote na comparação e o valor à vista acompanham sozinhos.' },
      { titulo: 'Confira como o cliente vê', texto: 'Troque para “Como o cliente vê” no alto da página para ver o documento sem as marcas de edição. No celular do cliente, a proposta vira páginas verticais com letra grande; no PDF continua no formato de apresentação. Na página do cliente, ele escolhe o pacote tocando no cartão da folha “Escolha o seu pacote”.' },
      { titulo: 'Emita a versão', texto: 'Toque em “Emitir versão”. Ela fica congelada com código de verificação, que prova ao cliente que o documento não mudou depois de enviado.' },
      { titulo: 'Edite um orçamento já pronto', texto: 'Na proposta emitida, toque em “Editar orçamento”. O sistema cria a versão seguinte com tudo copiado e abre direto em “Escopo e valores”. Mude o que precisar, emita e envie o link novo. A versão anterior fica guardada e dá para comparar o que mudou. Depois de aprovada, use “Adicionar aditivo”, no alto do orçamento aceito: o aditivo tem itens e valor próprios, o cliente aceita pelo link e o total consolidado (original + aditivos) aparece no orçamento e na obra.' },
      { titulo: 'Envie por e-mail', texto: 'Toque em “Enviar por e-mail”, confira o destinatário, o assunto e a mensagem na prévia e toque em Enviar. O e-mail sai do endereço da ROSAE com o botão do link seguro. No histórico da versão aparece a situação: enviado ao provedor, entregue, voltou ou falhou (com “Tentar de novo”, que nunca manda em dobro). Entregue não é aceite: o aceite aparece em Respostas do cliente.' },
      { titulo: 'Ou envie o PDF pelo WhatsApp', texto: 'Toque em “Enviar PDF pelo WhatsApp”. O sistema monta o PDF deitado, como uma apresentação, com o botão “Aceitar esta proposta” clicável dentro. No celular, escolha o WhatsApp e a conversa do cliente e o arquivo vai anexado. No computador, o arquivo é salvo e o WhatsApp abre para você anexar.' },
      { titulo: 'Acompanhe o aceite', texto: 'O cliente abre no celular, lê e toca em Aceitar ou pede ajuste. O aceite fica registrado com nome, data e a versão exata, e a proposta passa a Aprovada.' },
      { titulo: 'Acrescente um aditivo', texto: 'Abra o orçamento aceito e toque em “Adicionar aditivo”, no alto da página (também está no alto da obra). Diga o que entra, o valor, os dias a mais e a forma de pagamento e toque em “Criar e enviar por e-mail”: o aditivo sai pronto e a janela do e-mail já abre. O cliente aceita pelo botão do e-mail, o que formaliza a mudança, e o valor passa a somar no fechado do contrato. Para montar com vários itens, use “Detalhar itens antes”.' },
      { titulo: 'Converta em obra', texto: 'Quando o cliente aceita, o sistema já cria a obra/serviço com as etapas e lança o valor em A receber, sem precisar de contrato. Se não aparecer, use “Converter em obra” na proposta aprovada (não duplica).' },
    ],
    dicas: ['“Duplicar” cria uma proposta nova a partir de outra parecida.', '“Baixar PDF” salva o arquivo deitado (16:9) que ocupa a folha inteira, do celular ou do computador.'],
  },
  {
    id: 'obras', titulo: 'Obras: do contrato à entrega', icone: 'obras', link: { para: '/obras', rotulo: 'Abrir as obras' },
    resumo: 'Contrato, cronograma, materiais, diário com fotos, fichas de campo e financeiro de cada obra.',
    passos: [
      { titulo: 'Inicie com um toque', texto: 'No alto da obra fica o caminho: Aguardando início, Em andamento, Entregue e Encerrada. Quando começar, toque em “Iniciar” e escolha Hoje, Ontem ou outra data. A primeira etapa já fica em andamento e as etapas sem data entram no cronograma a partir desse dia.' },
      { titulo: 'Coloque as etapas de uma vez', texto: 'Na aba Cronograma, toque em “Adicionar etapas” e escreva uma por linha (a duração é opcional: “Fundação 10 dias”). As sugestões do tipo de serviço entram com um toque. As datas já saem encadeadas. Na lista, cada etapa tem o botão “Iniciar” ou “Concluir”.' },
      { titulo: 'Entregue e encerre', texto: 'Terminou? Toque em “Entregar”, mesmo sem ter iniciado ou registrado andamento: escolha a data e o sistema conclui as etapas que faltam. Se não falta nada a receber, já encerra. Se falta, fica “Entregue” e se encerra sozinho quando você registra o último valor. “Reabrir” fica em “Mais passos”.' },
      { titulo: 'Projeto, laudo e regularização', texto: 'Trabalho de escritório não tem etapas de obra, fotos, medições nem portal. Toque em “Entregar projeto” (ou laudo), suba os arquivos (PDF, DWG, ZIP) e envie por e-mail e WhatsApp com a mensagem e as orientações prontas; o cliente baixa por um link. Se o sistema classificou errado, troque em “Mais passos”.' },
      { titulo: 'Envie os documentos pelo sistema', texto: 'Em projeto, laudo e regularização, toque em “Enviar documentos”: escolha os arquivos (PDF, DWG, ZIP, até 50 MB cada), a mensagem já vem pronta com as orientações do serviço, e envie por e-mail (com os arquivos anexados quando cabem) e pelo WhatsApp, com um link para o cliente baixar. A entrega fica também no portal do cliente. Na Visão geral você vê se o cliente abriu e baixou.' },
      { titulo: 'Gere o contrato (opcional)', texto: 'Na aba Contrato, confira os dados que faltam (documento, endereço), revise as cláusulas e emita. Depois toque em “Liberar obra”.' },
      { titulo: 'Colha a assinatura pelo link', texto: 'Com o contrato emitido, toque em “Gerar link de assinatura” e envie pelo WhatsApp. O cliente lê no celular e assina com nome completo e CPF/CNPJ. O contrato passa sozinho a “Assinado”, com data, hora e código da versão. Se ele assinar fora (papel ou gov.br), use “Registrar assinatura”.' },
      { titulo: 'Monte o cronograma', texto: 'Na aba Cronograma, ajuste etapas, pesos e durações, use “Programar datas” e, quando combinar com o cliente, “Guardar linha de base”. A Curva S compara o previsto com o realizado.' },
      { titulo: 'Controle os materiais', texto: 'Na aba Materiais, cadastre o que é necessário e registre compra, entrega na obra, devolução ou cancelamento. O sistema mostra o que falta comprar e entregar.' },
      { titulo: 'Registre o dia a dia', texto: 'No Diário e fotos, toque em Registrar, escolha o tipo (execução, visita, ocorrência, condição existente) e anexe fotos de antes, durante e depois.' },
      { titulo: 'Use as fichas de campo', texto: 'Na aba Fichas, gere a ficha do serviço para a equipe ou parceiro usar no canteiro, com o que fazer e o que conferir.' },
      { titulo: 'Faça as medições', texto: 'Na aba Medições, atualize antes o percentual das etapas no Cronograma e toque em “Gerar medição” com a data de corte. Confira o rascunho e toque em “Enviar ao cliente”: ele aprova ou contesta pelo portal, sem ver valores. Aprovada, toque em “Lançar cobrança” (ou ligue a uma parcela existente).' },
      { titulo: 'Registre o que recebeu', texto: 'Toque em “Registrar recebimento” no alto da obra (ou em “Recebi um pagamento” no Início): coloque o valor (com atalhos para tudo o que falta ou a metade) e toque em Hoje, Ontem ou escolha a data.' },
      { titulo: 'Acompanhe o financeiro da obra', texto: 'Na aba Financeiro, veja o vendido, recebido, gasto e o resultado por serviço. Lance contas a pagar e a receber da obra direto daqui.' },
      { titulo: 'Gere os relatórios', texto: 'No topo da obra, toque em Relatório para abrir o relatório administrativo (uso interno) e use “Imprimir ou salvar PDF”. O relatório do cliente, sem valores, também fica disponível no portal.' },
    ],
    atencao: ['O percentual da obra só sobe com execução registrada, nunca com compra ou pagamento.', 'Medição contestada não se edita: converse com o cliente, ajuste o cronograma, cancele a medição e gere outra.'],
  },
  {
    id: 'portal', titulo: 'Portal do cliente', icone: 'olho', link: { para: '/obras', rotulo: 'Escolher uma obra' },
    resumo: 'Um link pessoal para o cliente acompanhar a obra sem ver valores internos.',
    passos: [
      { titulo: 'Gere o link de acesso', texto: 'Na obra, aba Portal do cliente, gere um link para cada pessoa (por exemplo marido e esposa, cada um com o seu). Você pode desativar quando quiser.' },
      { titulo: 'Publique o que o cliente deve ver', texto: 'Em “Publicar no portal”, escolha os registros, fotos e etapas e toque em Publicar. Só aparece o que você publicar.' },
      { titulo: 'Jornada do serviço', texto: 'O início do portal mostra a jornada do tipo de serviço da obra, com um desenho que cresce junto com ela: a casa que sobe na construção, os cômodos que enchem na reforma, as camadas do reforço, a prancha que ganha pilares e vigas no projeto e a vistoria virando laudo. As fases saem do tipo de serviço da obra (Editar obra) e as etapas do cronograma entram sozinhas na fase certa pelo nome (por exemplo “Fundação”, “Pintura”, “Cálculo”). Para o desenho andar, atualize o percentual das etapas no Cronograma.' },
      { titulo: 'Confira como cliente', texto: 'Use “Ver como cliente” para ver exatamente a tela dele antes de avisar.' },
      { titulo: 'Responda e colha ciência', texto: 'O cliente pode mandar mensagens e dar ciência nas decisões. Tudo fica registrado com data.' },
      { titulo: 'Medições para aprovar', texto: 'Quando você envia uma medição, ela aparece em destaque no início do portal e numa aba própria. O cliente vê etapa por etapa, aprova ou diz o que não confere. A resposta aparece na aba Medições da obra e na central de pendências.' },
    ],
  },
  {
    id: 'financeiro', titulo: 'Financeiro: contas a pagar e a receber', icone: 'financeiro', link: { para: '/financeiro', rotulo: 'Abrir o financeiro' },
    resumo: 'Lançar o que entra e o que sai, dar baixa nos pagamentos e manter o caixa em dia.',
    passos: [
      { titulo: 'Veja fechado × recebido', texto: 'Em Financeiro → Contratos e recebimentos, cada orçamento aceito aparece com três números: quanto você fechou (orçamento + aditivos aceitos), quanto de fato entrou e quanto falta. O aceite do cliente não conta como recebido: ele só cria a previsão com as parcelas da proposta.' },
      { titulo: 'Registre o que entrou, do jeito que foi combinado', texto: 'Toque em “Recebimento” no contrato (ou em “Registrar recebimento” no orçamento aceito ou na aba Financeiro da obra) e digite o valor e a data que de fato entraram, mesmo que sejam diferentes das parcelas da proposta. O valor abate da previsão em aberto, da mais antiga para a mais nova; se passar do previsto, a diferença entra como recebimento extra. Lançou errado? Toque em “Desfazer”: o original fica no histórico com o estorno.' },
      { titulo: 'Lance uma conta', texto: 'Toque em “Nova conta a receber” ou “Nova conta a pagar”. Informe descrição, pessoa, categoria, se é da obra ou da empresa, valor e as parcelas.' },
      { titulo: 'Divida em parcelas', texto: 'Escolha entrada + parcelas, por etapa ou mensal. As datas e valores podem ser ajustados um a um antes de salvar.' },
      { titulo: 'Dê baixa quando o dinheiro movimentar', texto: 'Abra o lançamento e toque em “Registrar recebimento” (ou pagamento) na parcela. Informe data, valor, conta bancária e anexe o comprovante.' },
      { titulo: 'Errou? Estorne', texto: 'Use “Estornar” no movimento. O original fica guardado e o estorno aparece ao lado, para a história bater.' },
      { titulo: 'Filtre e encontre', texto: 'Filtre por A receber / A pagar, situação (abertas, vencidas, pagas), obra e período. Cada linha abre o lançamento completo.' },
    ],
    atencao: ['Pró-labore e retiradas ficam separados das despesas da empresa, para não confundir o resultado da empresa com o seu ganho.'],
  },
  {
    id: 'contas', titulo: 'Contas bancárias, notas e planejador', icone: 'contas', link: { para: '/contas', rotulo: 'Abrir as contas' },
    resumo: 'Saldos por conta, transferências, importação de notas fiscais e destino do dinheiro.',
    passos: [
      { titulo: 'Cadastre suas contas', texto: 'Em Configurações → Contas bancárias, cadastre conta corrente, poupança e cofrinhos com o saldo inicial.' },
      { titulo: 'Transfira entre contas', texto: 'Em Contas, toque em “Transferir entre contas”. Transferência não conta como receita nem despesa.' },
      { titulo: 'Importe notas fiscais', texto: 'Em Notas fiscais, toque em Importar XML, confira emitente e itens, classifique e toque em “Confirmar e lançar”. A conta a pagar e as compras de material são criadas sozinhas, sem duplicar.' },
      { titulo: 'Nota em foto ou PDF', texto: 'Toque em “Foto ou PDF” e fotografe a nota ou escolha o arquivo. A IA lê emitente, número, itens e valores; o que ela não teve certeza vem marcado. A nota entra como rascunho, igual ao XML: confira cada campo com o papel antes de confirmar.' },
      { titulo: 'Planeje a destinação', texto: 'No Planejador, veja quanto do dinheiro que entrou deve ir para impostos, reserva, reinvestimento e pró-labore, conforme os percentuais definidos em Configurações.' },
    ],
    dicas: ['A leitura por foto precisa da IA ligada (Empresa e Sistema › Assistente IA). Sem ela, use “Nota manual” e anexe o arquivo.'],
  },
  {
    id: 'agenda', titulo: 'Agenda e pendências', icone: 'calendario', link: { para: '/agenda', rotulo: 'Abrir a agenda' },
    resumo: 'Seu dia de trabalho num calendário: suas tarefas e tudo o que tem data no sistema, com avisos no celular.',
    passos: [
      { titulo: 'Abra a agenda todo dia', texto: 'A Agenda junta suas tarefas, as etapas das obras, materiais com data, contas a receber e a pagar, propostas e ações do comercial. Veja por mês, semana, dia ou em lista, e filtre pelas cores. O painel mostra hoje, amanhã e depois.' },
      { titulo: 'Anote as tarefas do dia a dia', texto: 'Toque em “Nova tarefa” (ou no + de um dia): visita, reunião, ligação, prazo ou pessoal, com hora, vários dias, repetição (todo dia, dias úteis, semanal, mensal) e aviso no celular antes da hora. Na visão Dia, escreva e aperte Enter para anotar rápido.' },
      { titulo: 'Arraste para mudar a data', texto: 'No computador, arraste uma tarefa, etapa ou conta para outro dia. Ou abra o item e use “+1 dia”, “+1 semana” ou escolha a data. Etapas com planejamento original guardado pedem o motivo.' },
      { titulo: 'Proposta aceita entra sozinha', texto: 'Quando o cliente aceita, a agenda reserva o período do trabalho depois dos que já estão na fila (uma faixa por etapa) e cria as tarefas: converter em obra e confirmar o início com o cliente. Ao converter, as etapas da obra recebem essas datas.' },
      { titulo: 'Prazo das propostas novas sem conflito', texto: 'O orçamento automático já sugere o início no primeiro dia livre, depois das obras em andamento, das propostas aceitas e das em aberto. Em “Avisos e encaixe” você escolhe quantos trabalhos andam ao mesmo tempo, a folga entre eles e a antecedência mínima.' },
      { titulo: 'Avisos no celular', texto: 'Com os avisos ligados, chegam o resumo do dia de manhã, os lembretes das tarefas com hora, o que atrasou e as propostas aceitas. No iPhone, instale o app na tela de início.' },
      { titulo: 'Resolva as pendências', texto: 'A central de Pendências lista, da mais urgente para a menos, contas vencidas, ações atrasadas, propostas sem resposta e obras paradas. Cada item leva direto à tela para resolver.' },
      { titulo: 'Adie ou dispense', texto: 'Se algo pode esperar, adie por 3 ou 7 dias, ou dispense. A dispensa vale só para você.' },
    ],
  },
  {
    id: 'cadastros', titulo: 'Cadastros e biblioteca de serviços', icone: 'pessoas', link: { para: '/pessoas', rotulo: 'Abrir os cadastros' },
    resumo: 'Clientes, fornecedores e parceiros num cadastro único, e os serviços que você vende.',
    passos: [
      { titulo: 'Cadastre a pessoa uma vez só', texto: 'Toque em “Nova pessoa” e marque os papéis: cliente, fornecedor, parceiro. A mesma pessoa pode ter mais de um papel. O sistema avisa se já existe alguém com o mesmo telefone, e-mail ou documento.' },
      { titulo: 'Junte cadastros repetidos', texto: 'Quando o mesmo cliente chega duas vezes (pelo site e pelo WhatsApp, por exemplo), a tela de Cadastros mostra “Possíveis cadastros repetidos”. Toque em “Conferir e mesclar”, escolha qual fica e confirme: propostas, obras e contas passam para ele, e os dados que faltavam são completados.' },
      { titulo: 'Monte a biblioteca', texto: 'Em Biblioteca de serviços, cadastre cada serviço com unidade, preço, o que inclui, o que não inclui e as etapas. As propostas e o escopo automático usam essa biblioteca.' },
    ],
  },
  {
    id: 'configuracoes', titulo: 'Configurações e usuários', icone: 'config', link: { para: '/configuracoes', rotulo: 'Abrir as configurações' },
    resumo: 'Dados da empresa, metas, contas, categorias, usuários, backup e histórico.',
    passos: [
      { titulo: 'Complete os dados da empresa', texto: 'Na aba Empresa, confira razão social, CNPJ, CREA, endereço e contatos. Eles saem nas propostas, contratos e relatórios.' },
      { titulo: 'Defina as metas', texto: 'Na aba Metas, informe a meta mensal de vendas e de recebimentos. O Início mostra o quanto já foi alcançado.' },
      { titulo: 'Convide usuários', texto: 'Na aba Usuários, convide pessoas e escolha o papel: Administrativo (com ou sem acesso ao financeiro) ou Campo. Cada um vê só o que o papel permite.' },
      { titulo: 'Dados, backup e segurança', texto: 'Na aba Dados e segurança, baixe todos os dados em planilha (CSV) ou JSON, veja o uso do armazenamento e os últimos backups automáticos, e ligue a verificação em 2 etapas.' },
      { titulo: 'Consulte o histórico', texto: 'A aba Histórico mostra quem alterou o quê e quando.' },
    ],
  },
  {
    id: 'lixeira', titulo: 'Excluir e restaurar (lixeira)', icone: 'lixeira', link: { para: '/lixeira', rotulo: 'Abrir a lixeira' },
    resumo: 'O administrador pode excluir qualquer cadastro. Antes, o sistema mostra tudo o que vai junto; depois, dá para restaurar.',
    passos: [
      { titulo: 'Abra o que quer excluir', texto: 'Obra, proposta, oportunidade, cliente, lançamento, nota fiscal, conta bancária, material, foto ou serviço da biblioteca: o botão Excluir fica no alto da tela ou no rodapé da janela de edição.' },
      { titulo: 'Confira o que sai junto', texto: 'O sistema lista os registros ligados (por exemplo: 12 etapas, 40 fotos, 3 parcelas). Quando sai mais de um registro, marque a confirmação.' },
      { titulo: 'Restaure se precisar', texto: 'Tudo vai para Empresa e Sistema → Lixeira, com os dados completos. Restaurar devolve o registro e tudo o que saiu junto, com as ligações.' },
    ],
    atencao: ['Excluir um cliente leva junto as propostas, obras e contas dele. Para só esconder, use Arquivar.', 'Pedido de exclusão de dados pessoais (LGPD) é pela anonimização, no cadastro da pessoa.'],
  },
  {
    id: 'privacidade', titulo: 'Privacidade e guarda dos dados', icone: 'cadeado',
    resumo: 'O que o sistema guarda, quem vê, por quanto tempo e como atender um pedido de exclusão.',
    passos: [
      { titulo: 'Quem vê o quê', texto: 'Cada pessoa da equipe vê só o que o papel permite, e o banco confere isso em cada consulta. O cliente vê só a própria obra pelo link pessoal, sem valores, notas ou observações internas. Notas, comprovantes e custos ficam só com quem tem acesso ao financeiro.' },
      { titulo: 'O que fica guardado', texto: 'Propostas emitidas, contratos, aceites, medições, contas, pagamentos, notas e o histórico de alterações não são apagados: são a prova do que foi combinado e pago. Por quanto tempo guardar documentos fiscais e financeiros é definido com o seu contador.' },
      { titulo: 'Links com prazo', texto: 'Links de proposta, contrato e portal vencem sozinhos e podem ser desativados a qualquer momento. Um link novo do portal desativa o anterior da mesma pessoa.' },
      { titulo: 'Pedido de exclusão (LGPD)', texto: 'Se um cliente ou contato pedir a exclusão dos dados pessoais, abra o cadastro dele em Cadastros › Privacidade (LGPD) › Anonimizar. Nome, documento, telefone, e-mail, endereço e Pix saem do cadastro e do histórico; os registros financeiros e contratuais ficam, sem os dados pessoais. Só o administrador faz isso, e não tem volta.' },
      { titulo: 'Verificação em 2 etapas', texto: 'Em Configurações › Dados e segurança, toque em “Ligar verificação em 2 etapas”, leia o QR code com um aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou o app de senhas do iPhone) e digite o código. A partir daí o login pede senha e código, e o banco não entrega nenhum dado a quem entrou só com a senha. Cadastre um segundo aparelho para não ficar sem acesso se perder o celular.' },
      { titulo: 'Saída por inatividade', texto: 'Se o aparelho ficar esquecido aberto, a sessão fecha sozinha depois do tempo escolhido em Configurações › Dados e segurança (padrão: 8 horas). A escolha vale para cada aparelho.' },
      { titulo: 'Backup e guarda de 10 anos', texto: 'Todo dia às 3h o banco inteiro é copiado e criptografado. Com o Cloudflare R2 ligado, os diários ficam 35 dias, um por mês fica 10 anos e todas as fotos e arquivos ganham cópia no R2. Quando o espaço grátis do Supabase aperta, os arquivos mais antigos passam a ser lidos do R2, sem mudar nada para você. Em Configurações › Dados e segurança você vê quanto já usou, a projeção para 10 anos e os últimos backups, e baixa tudo quando quiser. O passo a passo de restauração está no README do projeto.' },
    ],
  },
  {
    id: 'celular', titulo: 'Usando no celular', icone: 'menu',
    resumo: 'O sistema foi feito para funcionar bem na obra, com uma mão só.',
    passos: [
      { titulo: 'Barra de baixo', texto: 'Início, Comercial, Obras e Financeiro ficam sempre à mão. O restante está em “Mais”, organizado por área, junto com o botão Sair.' },
      { titulo: 'Fotos direto da câmera', texto: 'No Diário e fotos, toque em anexar e escolha a câmera. As fotos são reduzidas no próprio celular para enviar rápido mesmo com sinal fraco.' },
      { titulo: 'Listas em cartões', texto: 'No celular, as tabelas viram cartões fáceis de tocar. Gire o celular para ver os gráficos maiores.' },
      { titulo: 'Modo escuro', texto: 'No ícone de sol/lua no topo você troca entre claro, escuro e automático. Bom para usar à noite.' },
    ],
  },
];
