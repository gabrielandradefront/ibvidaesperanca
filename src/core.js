/**
 * IBVE Sistema — Camada central (core.js)
 * Responsabilidades:
 * - Estado persistido em localStorage
 * - Seed inicial realista da Igreja Batista Vida e Esperança
 * - Backup e restauração em formato .json
 * - Motor automático de alertas de célula
 * - Pendências de levantamento anotadas para validação pastoral/administrativa
 */

export const STORAGE_KEY = 'ibve_sistema_state_v1';
export const SCHEMA_VERSION = 1;

export const ROLES = [
  { id: 'visitante', label: 'Visitante', shortLabel: 'Visitante', density: 'editorial', level: 0 },
  { id: 'membro', label: 'Membro', shortLabel: 'Membro', density: 'editorial', level: 1 },
  { id: 'lider', label: 'Líder de Célula', shortLabel: 'Líder', density: 'pratico', level: 2 },
  { id: 'supervisor', label: 'Supervisor de Setor', shortLabel: 'Supervisor', density: 'monitoramento', level: 3 },
  { id: 'financeiro', label: 'Assistente Financeiro', shortLabel: 'Financeiro', density: 'sobrio', level: 4 },
  { id: 'pastor', label: 'Pastor', shortLabel: 'Pastor', density: 'executivo', level: 5 },
  { id: 'desenvolvedor', label: 'Desenvolvedor', shortLabel: 'Desenvolvedor', density: 'executivo', level: 6 },
];

export const ROLE_ORDER = ['visitante', 'membro', 'lider', 'supervisor', 'financeiro', 'pastor', 'desenvolvedor'];

export const DEFAULT_INCOME_SOURCES = ['Dízimos', 'Ofertas', 'Cantina', 'Biblioteca', 'Roupas'];

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Aluguel e Estrutura',
  'Utilidades',
  'Missões e Ação Social',
  'Cantina (Insumos)',
  'Biblioteca',
  'Manutenção',
];

export const COST_CENTER_OPTIONS = [
  'Geral (Caixa Livre)',
  'Missões',
  'Ação Social',
  'Obras e Estrutura',
  'Cantina',
  'Jovens / Ministérios',
  'Ministério Kids',
];

export const DEFAULT_COST_CENTER = COST_CENTER_OPTIONS[0];

export const EDITORIAL_IMAGES = {
  festiveBanner: '/src/assets/images/ibve_festive_worship_banner_1798254633039.jpg',
  worshipHall: '/src/assets/images/ibve_worship_hall_1798251381555.jpg',
  cellLivingRoom: '/src/assets/images/ibve_cell_livingroom_1798251380771.jpg',
  fellowship: '/src/assets/images/ibve_community_fellowship_1798251381899.jpg',
  bibleStudy: '/src/assets/images/ibve_bible_study_1798251382294.jpg',
};

export const SECTORS = ['Azul', 'Verde', 'Vermelho'];

export const MEMBERSHIP_OPTIONS = [
  'Batismo na igreja',
  'Carta de transferência',
  'Aclamação / reconciliação',
  'Transferência por testemunho',
];

export const MEMBER_STAGE_OPTIONS = [
  'Visitante',
  'Frequentador',
  'Em Integração',
  'Membro',
  'Inativo',
];

export const MEMBER_ENTRY_TYPE_OPTIONS = [
  'Batismo',
  'Transferência',
  'Aclamação',
  'Outro',
];

export const GOVERNANCE_DOC_TYPES = [
  'Reunião de Liderança',
  'Decisão Pastoral',
  'Documento Institucional',
  'Outro',
];

export const MINISTRY_OPTIONS = [
  'Louvor',
  'Mídia/Projeção',
  'Recepção',
  'Ministério Kids',
  'Intercessão',
];

export const RECURRING_SERVICE_PRESETS = [
  {
    id: 'culto_kids',
    label: 'Culto Kids (Dom, 18:30)',
    title: 'Culto Kids',
    weekday: 'Domingo',
    time: '18:30',
    category: 'Culto',
    tag: '',
    ministerio: 'Ministério Kids',
  },
  {
    id: 'culto_inspire',
    label: 'Culto Inspire (Sex, 20:00)',
    title: 'Culto Inspire',
    weekday: 'Sexta-feira',
    time: '20:00',
    category: 'Jovens',
    tag: 'Inspire',
    ministerio: '',
  },
];

export const SCHEDULE_STATUS_OPTIONS = [
  { id: 'confirmado', label: 'Confirmado' },
  { id: 'pendente', label: 'Pendente' },
  { id: 'trocado', label: 'Trocado' },
];

export const MEMBER_DOCUMENT_TYPES = [
  { id: 'declaracao_membresia', label: 'Declaração de Membresia' },
  { id: 'carta_transferencia', label: 'Carta de Transferência' },
  { id: 'certificado_batismo', label: 'Certificado de Batismo' },
];

export const ALERT_RULES = {
  MULTIPLICATION_THRESHOLD: 14, // membros fixos >= 14
  ATTENDANCE_DROP_RATIO: 0.30,  // queda >= 30% em relação ao encontro anterior
};

export const PENDING_SURVEY_ITEMS = [
  {
    id: 'pend_supervisores',
    text: 'Confirmar se os 6 supervisores atuam como 1 casal por setor (Azul, Verde e Vermelho).',
    resolved: false,
  },
  {
    id: 'pend_celulas',
    text: 'Confirmar o total exato de células ativas e respectivos líderes e contatos de WhatsApp.',
    resolved: false,
  },
  {
    id: 'pend_membros',
    text: 'Confirmar a média atual de aproximadamente 150 membros ativos da igreja.',
    resolved: false,
  },
];

export const PASTORAL_BODY = {
  president: {
    name: 'Roberto Barreto',
    role: 'Pastor Presidente',
    handle: '@robertob.barreto',
  },
  ordainedDate: 'Consagrados em jul/2025',
  pastors: [
    'Lucas Tavares',
    'Mariana Barreto Tavares',
    'Silvia Esquerdo',
    'Cristina Alencar Barreto',
  ],
};

export const IBVE_MINISTRY_HIGHLIGHTS = [
  {
    id: 'hl_batismos',
    label: 'Batismos',
    title: 'Batismos e recepção de novos membros',
    detail: 'Celebração pública de fé e acolhimento à família IBVE.',
    imageKey: 'worshipHall',
  },
  {
    id: 'hl_restaurados',
    label: 'Encontro',
    title: 'Encontro Restaurados',
    detail: 'Tempo de cura, renovação espiritual e comunhão.',
    imageKey: 'fellowship',
  },
  {
    id: 'hl_multiplicacao',
    label: 'Células',
    title: 'Festa da Multiplicação',
    detail: 'Celebração do crescimento dos setores e novas células.',
    imageKey: 'cellLivingRoom',
  },
  {
    id: 'hl_tradicionais',
    label: 'Calendário',
    title: 'Cantata de Natal e Festa na Roça',
    detail: 'Eventos tradicionais que reúnem gerações na casa do Pai.',
    imageKey: 'festiveBanner',
  },
  {
    id: 'hl_evangelismo',
    label: 'Rua',
    title: 'Evangelismo de rua',
    detail: 'Presença missionária e anúncio do evangelho em Bangu.',
    imageKey: 'bibleStudy',
  },
  {
    id: 'hl_marajo',
    label: 'Missões',
    title: '2ª expedição ao Marajó',
    detail: 'Em breve · Parceria Missão Tenda (igreja Viva).',
    imageKey: 'worshipHall',
  },
];

export const WEEKDAY_OPTIONS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

export const EVENT_BADGE_OPTIONS = [
  { id: '', label: 'Sem badge' },
  { id: 'em_breve', label: 'Em breve' },
  { id: 'destaque', label: 'Destaque' },
  { id: 'encerrado', label: 'Encerrado' },
];

function createSeedState() {
  return {
    version: SCHEMA_VERSION,
    updatedAt: '2026-12-20T18:00:00.000Z',
    church: {
      name: 'Igreja Batista Vida e Esperança (IBVE)',
      shortName: 'IBVE',
      yearTheme: '2026 — Aprofundando na Verdade',
      serviceSchedule: 'Domingo, 18h30',
      address: 'Rua Batuíra, 121 — Bangu, Rio de Janeiro',
      publicEmail: 'ibve1962@gmail.com',
      pastorName: 'Roberto Barreto',
      pastorHandle: '@robertob.barreto',
      instagramUrl: 'https://www.instagram.com/ibvidaeesperanca/',
      welcomeMessage: 'Bem-vindo à família IBVE. Há espaço para você aqui na casa do Pai.',
      sermonSummary: {
        title: 'Aprofundando na Verdade',
        verse: 'João 8:32',
        note: 'Resumo semanal do culto de domingo em breve.',
        url: '',
      },
      pixKey: 'financeiro@ibve-exemplo.org.br',
      pixKeyType: 'E-mail',
      pixHolder: 'Igreja Batista Vida e Esperança (IBVE)',
      pixBank: 'Banco (confirmar dados oficiais)',
      logoDataUrl: null,
      logoFileName: null,
      bannerVideoUrl: '',
      estimatedMembersNote: '~150 membros (referência inicial)',
    },
    inspireSchool: {
      badge: 'Novidade / Em construção',
      youtubeUrl: '',
      tracks: [
        { id: 'tr_01', title: 'Fundamentos da Fé Cristã', summary: 'Panorama bíblico e discipulado prático para novos membros.' },
        { id: 'tr_02', title: 'Liderança Servindo em Células', summary: 'Cuidado pastoral, multiplicação e formação de anfitriões.' },
        { id: 'tr_03', title: 'Juventude Inspire', summary: 'Encontros, devocionais e missões urbanas.' },
      ],
    },
    emailPermissions: [
      { id: 'perm_dev', email: 'dev@ibve.org.br', baseRole: 'desenvolvedor', sector: null, ativo: true },
      { id: 'perm_pastor', email: 'pastor@ibve.org.br', baseRole: 'pastor', sector: null, ativo: true },
      { id: 'perm_fin', email: 'financeiro@ibve.org.br', baseRole: 'financeiro', sector: null, ativo: true },
      { id: 'perm_sup', email: 'supervisor@ibve.org.br', baseRole: 'supervisor', sector: 'Azul', ativo: true },
      { id: 'perm_sup_verde', email: 'supervisor.verde@ibve.org.br', baseRole: 'supervisor', sector: 'Verde', ativo: true },
      { id: 'perm_sup_verm', email: 'supervisor.vermelho@ibve.org.br', baseRole: 'supervisor', sector: 'Vermelho', ativo: true },
      { id: 'perm_lider', email: 'lider@ibve.org.br', baseRole: 'lider', sector: 'Azul', cellId: 'cel_01', ativo: true },
      { id: 'perm_vis', email: 'visitante@ibve.org.br', baseRole: 'visitante', sector: null, ativo: true },
    ],
    financeSources: [...DEFAULT_INCOME_SOURCES],
    expenseCategories: [...DEFAULT_EXPENSE_CATEGORIES],
    financeScenarios: [
      {
        id: 'scen_base',
        name: 'Cenário base (6 meses)',
        months: 6,
        startingBalance: 7524.70,
        sources: {
          Dízimos: 10310,
          Ofertas: 2180,
          Cantina: 920,
          Biblioteca: 340,
          Roupas: 480,
        },
        fixedExpenses: 3845.80,
        flexibleExpenses: 1450.00,
      },
    ],
    supervisors: [
      { id: 'sup_azul_1', sector: 'Azul', names: 'Supervisor(a) Azul A e B (a confirmar se casal)', phone: '5511990001101' },
      { id: 'sup_verde_1', sector: 'Verde', names: 'Supervisor(a) Verde A e B (a confirmar se casal)', phone: '5511990002201' },
      { id: 'sup_verm_1', sector: 'Vermelho', names: 'Supervisor(a) Vermelho A e B (a confirmar se casal)', phone: '5511990003301' },
    ],
    cells: [
      // SETOR AZUL (50 membros fixos)
      {
        id: 'cel_01',
        name: 'Célula Videira',
        sector: 'Azul',
        neighborhood: 'Centro',
        address: 'Rua das Palmeiras, 142',
        schedule: 'Quinta-feira, 20h00',
        leaderName: 'Ricardo Almeida',
        leaderPhone: '5511981012030',
        fixedMembers: 15,
        meetings: [
          { id: 'mtg_01_a', date: '2026-12-10', fixedMembers: 15, present: 13, notes: 'Estudo de João 15. Duas visitas.' },
          { id: 'mtg_01_b', date: '2026-12-17', fixedMembers: 15, present: 12, notes: 'Planejamento inicial de multiplicação.' },
        ],
      },
      {
        id: 'cel_02',
        name: 'Célula Rocha Viva',
        sector: 'Azul',
        neighborhood: 'Jardim das Flores',
        address: 'Av. das Hortênsias, 88',
        schedule: 'Quarta-feira, 19h30',
        leaderName: 'Fernanda Costa',
        leaderPhone: '5511982023040',
        fixedMembers: 12,
        meetings: [
          { id: 'mtg_02_a', date: '2026-12-09', fixedMembers: 12, present: 10, notes: 'Boa participação no louvor.' },
          { id: 'mtg_02_b', date: '2026-12-16', fixedMembers: 12, present: 6, notes: 'Três famílias em viagem/saúde.' },
        ],
      },
      {
        id: 'cel_03',
        name: 'Célula Caminho da Paz',
        sector: 'Azul',
        neighborhood: 'Vila Nova',
        address: 'Rua São Pedro, 315',
        schedule: 'Terça-feira, 20h00',
        leaderName: 'Marcos Oliveira',
        leaderPhone: '5511983034050',
        fixedMembers: 11,
        meetings: [
          { id: 'mtg_03_a', date: '2026-12-08', fixedMembers: 11, present: 9, notes: 'Encontro regular.' },
          { id: 'mtg_03_b', date: '2026-12-15', fixedMembers: 11, present: 10, notes: 'Um visitante retornou.' },
        ],
      },
      {
        id: 'cel_04',
        name: 'Célula Novo Tempo',
        sector: 'Azul',
        neighborhood: 'Bela Vista',
        address: 'Rua do Sol, 54',
        schedule: 'Quinta-feira, 19h45',
        leaderName: 'Juliana Mendes',
        leaderPhone: '5511984045060',
        fixedMembers: 12,
        meetings: [
          { id: 'mtg_04_a', date: '2026-12-10', fixedMembers: 12, present: 10, notes: 'Noite de oração.' },
          { id: 'mtg_04_b', date: '2026-12-17', fixedMembers: 12, present: 9, notes: 'Presença estável.' },
        ],
      },

      // SETOR VERDE (49 membros fixos)
      {
        id: 'cel_05',
        name: 'Célula Betel',
        sector: 'Verde',
        neighborhood: 'Parque Industrial',
        address: 'Rua dos Pinheiros, 210',
        schedule: 'Sábado, 18h30',
        leaderName: 'Daniel Souza',
        leaderPhone: '5511985056070',
        fixedMembers: 14,
        meetings: [
          { id: 'mtg_05_a', date: '2026-12-05', fixedMembers: 14, present: 12, notes: 'Novo anfitrião em treinamento.' },
          { id: 'mtg_05_b', date: '2026-12-12', fixedMembers: 14, present: 11, notes: 'Conversa sobre multiplicação.' },
        ],
      },
      {
        id: 'cel_06',
        name: 'Célula Fonte de Vida',
        sector: 'Verde',
        neighborhood: 'Alto da Boa Vista',
        address: 'Alameda das Acácias, 19',
        schedule: 'Quarta-feira, 20h00',
        leaderName: 'Patrícia Ribeiro',
        leaderPhone: '5511986067080',
        fixedMembers: 13,
        meetings: [
          { id: 'mtg_06_a', date: '2026-12-09', fixedMembers: 13, present: 11, notes: 'Compartilhamento em duplas.' },
          { id: 'mtg_06_b', date: '2026-12-16', fixedMembers: 13, present: 10, notes: 'Estudo bíblico concluído.' },
        ],
      },
      {
        id: 'cel_07',
        name: 'Célula Graça e Verdade',
        sector: 'Verde',
        neighborhood: 'São José',
        address: 'Rua da Esperança, 402',
        schedule: 'Quinta-feira, 20h00',
        leaderName: 'Eduardo Lima',
        leaderPhone: '5511987078090',
        fixedMembers: 12,
        meetings: [
          { id: 'mtg_07_a', date: '2026-12-10', fixedMembers: 12, present: 10, notes: 'Comunhão após estudo.' },
          { id: 'mtg_07_b', date: '2026-12-17', fixedMembers: 12, present: 9, notes: 'Encontro em casa.' },
        ],
      },
      {
        id: 'cel_08',
        name: 'Célula Esperança',
        sector: 'Verde',
        neighborhood: 'Santa Cruz',
        address: 'Rua Sete de Setembro, 95',
        schedule: 'Terça-feira, 19h30',
        leaderName: 'Camila Ferreira',
        leaderPhone: '5511988089010',
        fixedMembers: 10,
        meetings: [
          { id: 'mtg_08_a', date: '2026-12-08', fixedMembers: 10, present: 8, notes: 'Participação ativa dos jovens.' },
          { id: 'mtg_08_b', date: '2026-12-15', fixedMembers: 10, present: 8, notes: 'Presença mantida.' },
        ],
      },

      // SETOR VERMELHO (51 membros fixos)
      {
        id: 'cel_09',
        name: 'Célula Ágape',
        sector: 'Vermelho',
        neighborhood: 'Jardim Brasil',
        address: 'Rua Dom Bosco, 164',
        schedule: 'Quarta-feira, 20h00',
        leaderName: 'André Martins',
        leaderPhone: '5511989091020',
        fixedMembers: 13,
        meetings: [
          { id: 'mtg_09_a', date: '2026-12-09', fixedMembers: 13, present: 10, notes: 'Encontro completo.' },
          { id: 'mtg_09_b', date: '2026-12-16', fixedMembers: 13, present: 7, notes: 'Chuva forte reduziu presença.' },
        ],
      },
      {
        id: 'cel_10',
        name: 'Célula Semente',
        sector: 'Vermelho',
        neighborhood: 'Vila Esperança',
        address: 'Rua das Oliveiras, 77',
        schedule: 'Quinta-feira, 19h30',
        leaderName: 'Luciana Rocha',
        leaderPhone: '5511991102030',
        fixedMembers: 16,
        meetings: [
          { id: 'mtg_10_a', date: '2026-12-10', fixedMembers: 16, present: 14, notes: 'Espaço próximo do limite.' },
          { id: 'mtg_10_b', date: '2026-12-17', fixedMembers: 16, present: 13, notes: 'Líder em treinamento pronto.' },
        ],
      },
      {
        id: 'cel_11',
        name: 'Célula Renascer',
        sector: 'Vermelho',
        neighborhood: 'Morada do Sol',
        address: 'Av. Brasil, 530',
        schedule: 'Sexta-feira, 20h00',
        leaderName: 'Thiago Barbosa',
        leaderPhone: '5511992203040',
        fixedMembers: 11,
        meetings: [
          { id: 'mtg_11_a', date: '2026-12-04', fixedMembers: 11, present: 9, notes: 'Estudo de Salmos.' },
          { id: 'mtg_11_b', date: '2026-12-11', fixedMembers: 11, present: 8, notes: 'Clima tranquilo.' },
        ],
      },
      {
        id: 'cel_12',
        name: 'Célula Shalom',
        sector: 'Vermelho',
        neighborhood: 'Centro',
        address: 'Rua Tiradentes, 28',
        schedule: 'Terça-feira, 20h00',
        leaderName: 'Beatriz Nunes',
        leaderPhone: '5511993304050',
        fixedMembers: 11,
        meetings: [
          { id: 'mtg_12_a', date: '2026-12-08', fixedMembers: 11, present: 10, notes: 'Momento de intercessão.' },
          { id: 'mtg_12_b', date: '2026-12-15', fixedMembers: 11, present: 9, notes: 'Boa participação.' },
        ],
      },
    ],
    activities: [
      {
        id: 'act_01',
        title: 'Culto de Celebração Dominical',
        isRecurring: true,
        weekday: 'Domingo',
        date: '2026-12-27',
        time: '18h30',
        location: 'Rua Batuíra, 121 — Bangu',
        category: 'Culto',
        status: 'futura',
        badgeStatus: 'destaque',
        acceptsDonations: false,
        pixKeys: [],
        description: 'Nosso encontro semanal na casa do Pai. Há espaço para você aqui.',
        imageUrl: EDITORIAL_IMAGES.worshipHall,
      },
      {
        id: 'act_10',
        title: '2ª Expedição ao Marajó',
        isRecurring: false,
        weekday: '',
        date: '2027-07-17',
        time: '—',
        location: 'Ilha de Marajó — PA',
        category: 'Missões',
        status: 'futura',
        badgeStatus: 'em_breve',
        acceptsDonations: true,
        pixKeys: [
          { label: 'Missões Marajó', key: 'financeiro@ibve-exemplo.org.br' },
        ],
        description: 'Parceria Missão Tenda (igreja Viva). Apoie esta expedição missionária via Pix.',
        imageUrl: EDITORIAL_IMAGES.worshipHall,
      },
      {
        id: 'act_02',
        title: 'Encontro Restaurados',
        isRecurring: false,
        weekday: '',
        date: '2027-01-16',
        time: '09h00',
        location: 'Templo IBVE',
        category: 'Retiro / Encontro',
        status: 'futura',
        badgeStatus: 'em_breve',
        acceptsDonations: false,
        pixKeys: [],
        description: 'Tempo especial de cuidado, cura e restauração para a família IBVE.',
        imageUrl: EDITORIAL_IMAGES.fellowship,
      },
      {
        id: 'act_03',
        title: 'Festa da Multiplicação',
        isRecurring: false,
        weekday: '',
        date: '2027-02-07',
        time: '18h30',
        location: 'Templo IBVE',
        category: 'Células',
        status: 'futura',
        badgeStatus: 'em_breve',
        acceptsDonations: false,
        pixKeys: [],
        description: 'Celebração das células e setores Azul, Verde e Vermelho.',
        imageUrl: EDITORIAL_IMAGES.cellLivingRoom,
      },
      {
        id: 'act_04',
        title: 'Evangelismo de rua',
        isRecurring: false,
        weekday: '',
        date: '2027-01-23',
        time: '09h30',
        location: 'Bangu — RJ',
        category: 'Missões',
        status: 'futura',
        badgeStatus: 'em_breve',
        acceptsDonations: false,
        pixKeys: [],
        description: 'Ação evangelística da congregação levando a Palavra ao bairro.',
        imageUrl: EDITORIAL_IMAGES.bibleStudy,
      },
      {
        id: 'act_05',
        title: '1ª expedição ao Marajó (2026)',
        isRecurring: false,
        weekday: '',
        date: '2026-07-18',
        time: '—',
        location: 'Ilha de Marajó — PA',
        category: 'Missões',
        status: 'realizada',
        badgeStatus: 'encerrado',
        acceptsDonations: false,
        pixKeys: [],
        description: 'Parceria Missão Tenda (igreja Viva).',
        imageUrl: EDITORIAL_IMAGES.worshipHall,
      },
      {
        id: 'act_06',
        title: 'Cantata de Natal',
        isRecurring: false,
        weekday: '',
        date: '2026-12-20',
        time: '18h30',
        location: 'Templo IBVE',
        category: 'Evento',
        status: 'realizada',
        badgeStatus: 'encerrado',
        acceptsDonations: false,
        pixKeys: [],
        description: 'Noite especial de celebração do nascimento de Cristo.',
        imageUrl: EDITORIAL_IMAGES.festiveBanner,
      },
      {
        id: 'act_07',
        title: 'Batismos e recepção de novos membros',
        isRecurring: false,
        weekday: '',
        date: '2026-11-29',
        time: '18h30',
        location: 'Templo IBVE',
        category: 'Membresia',
        status: 'realizada',
        badgeStatus: 'encerrado',
        acceptsDonations: false,
        pixKeys: [],
        description: 'Celebração de batismo público e acolhimento na família IBVE.',
        imageUrl: EDITORIAL_IMAGES.worshipHall,
      },
      {
        id: 'act_08',
        title: 'Festa na Roça',
        isRecurring: false,
        weekday: '',
        date: '2026-06-27',
        time: '17h00',
        location: 'Rua Batuíra, 121 — Bangu',
        category: 'Comunhão',
        status: 'realizada',
        badgeStatus: 'encerrado',
        acceptsDonations: false,
        pixKeys: [],
        description: 'Confraternização anual com famílias e convidados.',
        imageUrl: EDITORIAL_IMAGES.fellowship,
      },
      {
        id: 'act_09',
        title: 'Noite Inspire Jovens',
        isRecurring: false,
        weekday: '',
        date: '2027-01-30',
        time: '19h30',
        location: 'Templo IBVE',
        category: 'Jovens',
        tag: 'Inspire',
        status: 'futura',
        badgeStatus: 'destaque',
        acceptsDonations: false,
        pixKeys: [],
        description: 'Louvor, palavra e comunhão voltada para jovens e adolescentes.',
        imageUrl: EDITORIAL_IMAGES.festiveBanner,
      },
    ],
    membershipRequests: [
      {
        id: 'mem_01',
        fullName: 'Gabriel Santos',
        phone: '(11) 98111-4422',
        email: 'gabriel.santos@exemplo.com',
        reason: 'Carta de transferência',
        originChurch: 'Igreja Batista do Vale',
        cellInterest: 'Célula Videira (Azul)',
        notes: 'Mudança recente para o bairro Centro.',
        status: 'pendente',
        createdAt: '2026-12-18',
        decisionNote: '',
      },
      {
        id: 'mem_02',
        fullName: 'Mariana Araújo',
        phone: '(11) 98222-5533',
        email: 'mariana.araujo@exemplo.com',
        reason: 'Batismo na igreja',
        originChurch: '',
        cellInterest: 'Célula Betel (Verde)',
        notes: 'Participa da célula há quatro meses.',
        status: 'pendente',
        createdAt: '2026-12-19',
        decisionNote: '',
      },
      {
        id: 'mem_03',
        fullName: 'Carlos Eduardo Vieira',
        phone: '(11) 98333-6644',
        email: 'carlos.vieira@exemplo.com',
        reason: 'Transferência por testemunho',
        originChurch: 'Primeira Igreja Batista de Campinas',
        cellInterest: 'Célula Shalom (Vermelho)',
        notes: '',
        status: 'aprovada',
        createdAt: '2026-12-02',
        decisionNote: 'Recebido em assembleia ordinária.',
      },
    ],
    financeClosings: [],
    financeTransactions: [
      {
        id: 'fin_01',
        date: '2026-12-06',
        type: 'entrada',
        category: 'Dízimos',
        description: 'Dízimos culto dominical',
        amount: 6420.00,
        costType: null,
        receipt: null,
      },
      {
        id: 'fin_02',
        date: '2026-12-13',
        type: 'entrada',
        category: 'Ofertas',
        description: 'Ofertas gerais e Pix',
        amount: 2180.50,
        costType: null,
        receipt: null,
      },
      {
        id: 'fin_03',
        date: '2026-12-10',
        type: 'saida',
        category: 'Aluguel e Estrutura',
        description: 'Aluguel do salão principal',
        amount: 3200.00,
        costType: 'fixo',
        receipt: null,
      },
      {
        id: 'fin_04',
        date: '2026-12-14',
        type: 'saida',
        category: 'Utilidades',
        description: 'Energia, água e internet',
        amount: 645.80,
        costType: 'fixo',
        receipt: null,
      },
      {
        id: 'fin_05',
        date: '2026-12-15',
        type: 'saida',
        category: 'Missões e Ação Social',
        description: 'Cestas básicas de dezembro',
        amount: 1120.00,
        costType: 'flexivel',
        receipt: null,
      },
      {
        id: 'fin_06',
        date: '2026-12-20',
        type: 'entrada',
        category: 'Dízimos',
        description: 'Dízimos via transferência/Pix',
        amount: 3890.00,
        costType: null,
        receipt: null,
      },
      {
        id: 'fin_07',
        date: '2026-12-19',
        type: 'entrada',
        category: 'Cantina',
        description: 'Arrecadação cantina de domingo',
        amount: 680.00,
        costType: null,
        receipt: null,
      },
      {
        id: 'fin_08',
        date: '2026-12-18',
        type: 'entrada',
        category: 'Biblioteca',
        description: 'Livros e materiais de estudo',
        amount: 295.00,
        costType: null,
        receipt: null,
      },
      {
        id: 'fin_09',
        date: '2026-12-17',
        type: 'entrada',
        category: 'Roupas',
        description: 'Bazar e camisetas IBVE',
        amount: 410.00,
        costType: null,
        receipt: null,
      },
    ],
    cellPrayerRequests: [
      {
        id: 'or_01',
        cellId: 'cel_01',
        author: 'Família Almeida',
        text: 'Saúde e recuperação da dona Helena após cirurgia.',
        status: 'ativo',
        createdAt: '2026-12-17',
      },
      {
        id: 'or_02',
        cellId: 'cel_01',
        author: 'Lucas',
        text: 'Porta de emprego aberta em janeiro.',
        status: 'ativo',
        createdAt: '2026-12-19',
      },
    ],
    cellGuides: [],
    cellCheckins: [],
    carouselMedia: [],
    governanceDocs: [],
    ministrySchedules: [],
    pendingSurvey: PENDING_SURVEY_ITEMS.map((item) => ({ ...item })),
  };
}

/**
 * Gera um identificador curto único para novos registros.
 * @param {string} prefix
 * @returns {string}
 */
export function generateId(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return UUID_REGEX.test(String(value ?? '').trim());
}

export function sanitizeUuidOrNull(value) {
  const clean = String(value ?? '').trim();
  return isUuid(clean) ? clean : null;
}

export function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Retorna os encontros de uma célula ordenados da data mais antiga para a mais recente.
 * @param {any} cell
 */
export function getSortedMeetings(cell) {
  const list = Array.isArray(cell?.meetings) ? [...cell.meetings] : [];
  return list.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/**
 * Motor automático de alertas de célula.
 * Regras obrigatórias:
 * - "Multiplicação iminente": membros fixos >= 14
 * - "Queda de frequência": última presença caiu 30% ou mais em relação à anterior
 *
 * @param {any} cell
 * @returns {Array<{type: 'multiplicacao' | 'queda', label: string, detail: string, dropPercent?: number}>}
 */
export function evaluateCellAlerts(cell) {
  const alerts = [];
  const fixed = Number(cell?.fixedMembers || 0);

  if (fixed >= ALERT_RULES.MULTIPLICATION_THRESHOLD) {
    alerts.push({
      type: 'multiplicacao',
      label: 'Multiplicação iminente',
      detail: `${fixed} membros fixos (limite de ${ALERT_RULES.MULTIPLICATION_THRESHOLD}). Planejar formação de novo líder e abertura de célula.`,
    });
  }

  const sorted = getSortedMeetings(cell);
  if (sorted.length >= 2) {
    const previous = Number(sorted[sorted.length - 2].present || 0);
    const latest = Number(sorted[sorted.length - 1].present || 0);

    if (previous > 0) {
      const dropRatio = (previous - latest) / previous;
      if (dropRatio >= ALERT_RULES.ATTENDANCE_DROP_RATIO) {
        const dropPercent = Math.round(dropRatio * 100);
        alerts.push({
          type: 'queda',
          label: 'Queda de frequência',
          dropPercent,
          detail: `Última presença caiu ${dropPercent}% (de ${previous} para ${latest} presentes) em relação ao encontro anterior.`,
        });
      }
    }
  }

  return alerts;
}

/**
 * Calcula métricas resumidas de uma célula para exibição rápida.
 * @param {any} cell
 */
export function getCellSummary(cell) {
  const sorted = getSortedMeetings(cell);
  const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;
  const previous = sorted.length > 1 ? sorted[sorted.length - 2] : null;
  const alerts = evaluateCellAlerts(cell);

  return {
    latest,
    previous,
    latestPresent: latest ? Number(latest.present || 0) : null,
    previousPresent: previous ? Number(previous.present || 0) : null,
    alerts,
    hasMultiplication: alerts.some((a) => a.type === 'multiplicacao'),
    hasDrop: alerts.some((a) => a.type === 'queda'),
  };
}

/**
 * Consolida todos os alertas de uma lista de células.
 * @param {any[]} cells
 */
export function collectAllAlerts(cells) {
  const result = [];
  for (const cell of cells || []) {
    const alerts = evaluateCellAlerts(cell);
    for (const alert of alerts) {
      result.push({
        cellId: cell.id,
        cellName: cell.name,
        sector: cell.sector,
        neighborhood: cell.neighborhood,
        leaderName: cell.leaderName,
        ...alert,
      });
    }
  }
  // Priorizar "queda" primeiro para cuidado pastoral imediato
  return result.sort((a, b) => (a.type === b.type ? a.cellName.localeCompare(b.cellName) : a.type === 'queda' ? -1 : 1));
}

/**
 * Calcula totais financeiros a partir dos lançamentos.
 * @param {any[]} transactions
 */
export function computeFinanceTotals(transactions) {
  let income = 0;
  let expense = 0;
  for (const tx of transactions || []) {
    const amount = Number(tx.amount || 0);
    if (tx.type === 'entrada') income += amount;
    if (tx.type === 'saida') expense += amount;
  }
  return {
    income,
    expense,
    balance: income - expense,
  };
}

/**
 * Calcula totais financeiros agrupados por Centro de Custo.
 * @param {any[]} transactions
 */
export function computeCostCenterBalances(transactions) {
  const buckets = new Map();
  for (const name of COST_CENTER_OPTIONS) {
    buckets.set(name, { costCenter: name, income: 0, expense: 0, balance: 0, count: 0 });
  }
  for (const tx of transactions || []) {
    const rawCenter = String(tx?.centroCusto || tx?.centro_custo || '').trim();
    const costCenter = COST_CENTER_OPTIONS.includes(rawCenter) ? rawCenter : DEFAULT_COST_CENTER;
    if (!buckets.has(costCenter)) {
      buckets.set(costCenter, { costCenter, income: 0, expense: 0, balance: 0, count: 0 });
    }
    const bucket = buckets.get(costCenter);
    const amount = Number(tx?.amount || 0);
    if (tx?.type === 'entrada') bucket.income += amount;
    if (tx?.type === 'saida') bucket.expense += amount;
    bucket.balance = bucket.income - bucket.expense;
    bucket.count += 1;
  }
  return Array.from(buckets.values());
}

/**
 * Calcula o snapshot de fechamento mensal (prestação de contas) para YYYY-MM.
 * @param {any[]} allTransactions
 * @param {string} monthRef Formato YYYY-MM
 */
export function computeMonthlyClosingSnapshot(allTransactions, monthRef) {
  const ym = /^\d{4}-\d{2}$/.test(String(monthRef || '').trim())
    ? String(monthRef).trim()
    : new Date().toISOString().slice(0, 7);
  const startDate = `${ym}-01`;
  const previousTxs = [];
  const monthTxs = [];
  const upToEndTxs = [];

  for (const tx of allTransactions || []) {
    const d = String(tx?.date || '').slice(0, 10);
    if (!d) continue;
    const txYm = d.slice(0, 7);
    if (d < startDate) {
      previousTxs.push(tx);
      upToEndTxs.push(tx);
    } else if (txYm === ym) {
      monthTxs.push(tx);
      upToEndTxs.push(tx);
    }
  }

  const prevTotals = computeFinanceTotals(previousTxs);
  const monthTotals = computeFinanceTotals(monthTxs);
  const monthCenters = computeCostCenterBalances(monthTxs);
  const cumulativeCenters = computeCostCenterBalances(upToEndTxs);
  const cumByName = new Map(cumulativeCenters.map((c) => [c.costCenter, c]));

  const costCenters = monthCenters.map((c) => ({
    costCenter: c.costCenter,
    income: c.income,
    expense: c.expense,
    balance: c.balance,
    cumulativeBalance: cumByName.get(c.costCenter)?.balance ?? c.balance,
    count: c.count,
  }));

  return {
    mes_referencia: ym,
    saldo_anterior: prevTotals.balance,
    total_entradas: monthTotals.income,
    total_saidas: monthTotals.expense,
    saldo_final: prevTotals.balance + monthTotals.income - monthTotals.expense,
    quantidade_lancamentos: monthTxs.length,
    resumo_centros_custo: costCenters,
  };
}

/**
 * Detecta conflitos de escala: mesmo voluntário escalado em 2+ ministérios diferentes
 * na mesma data_culto e horario.
 * @param {any[]} schedules
 * @returns {Set<string>} IDs/chaves de escalas com conflito
 */
export function detectScheduleConflicts(schedules) {
  const bySlot = new Map();
  for (const item of schedules || []) {
    const nameKey = String(item?.voluntario_nome || '').trim().toLowerCase();
    const dateKey = String(item?.data_culto || '').trim().slice(0, 10);
    const timeKey = String(item?.horario || '').trim().toLowerCase();
    const ministryKey = String(item?.ministerio || '').trim().toLowerCase();
    if (!nameKey || !dateKey || !timeKey) continue;
    const slotKey = `${nameKey}|${dateKey}|${timeKey}`;
    if (!bySlot.has(slotKey)) bySlot.set(slotKey, []);
    bySlot.get(slotKey).push({ id: String(item.id || ''), ministryKey });
  }
  const conflictIds = new Set();
  for (const entries of bySlot.values()) {
    const distinctMinistries = new Set(entries.map((e) => e.ministryKey));
    if (distinctMinistries.size > 1) {
      for (const e of entries) {
        if (e.id) conflictIds.add(e.id);
      }
    }
  }
  return conflictIds;
}

export function normalizeRoleId(roleId) {
  const raw = String(roleId || '').trim().toLowerCase();
  if (raw === 'admin' || raw === 'assistente_financeiro') return 'financeiro';
  if (ROLE_ORDER.includes(raw)) return raw;
  return 'visitante';
}

export function getRoleLevel(roleId) {
  const normalized = normalizeRoleId(roleId);
  const idx = ROLE_ORDER.indexOf(normalized);
  return idx >= 0 ? idx : 0;
}

/**
 * Retorna os papéis visíveis em cascata a partir do papel base atribuído.
 * @param {string} baseRoleId
 */
export function getAllowedRolesForBase(baseRoleId) {
  const maxLevel = getRoleLevel(baseRoleId);
  return ROLES.filter((r) => r.level <= maxLevel);
}

/**
 * Resolve o papel base atribuído para um e-mail.
 * Sem e-mail correspondente, assume 'visitante'.
 * @param {any[]} permissions
 * @param {string} email
 */
export function resolveBaseRoleForEmail(permissions, email) {
  return resolveScopeForEmail(permissions, email).baseRole;
}

/**
 * Resolve papel base, setor designado e status ativo para um e-mail.
 * Para Supervisores, o setor (Azul, Verde ou Vermelho) é obrigatório e restringe toda a cascata.
 * @param {any[]} permissions
 * @param {string} email
 * @returns {{ baseRole: string, sector: string | null, cellId: string | null, ativo: boolean, isRestrictedSession: boolean }}
 */
export function resolveScopeForEmail(permissions, email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) {
    return { baseRole: 'desenvolvedor', sector: null, cellId: null, ativo: true, isRestrictedSession: false };
  }
  const found = (permissions || []).find((p) => String(p.email || '').trim().toLowerCase() === clean);
  if (!found || found.ativo === false) {
    return { baseRole: 'visitante', sector: null, cellId: null, ativo: found ? false : true, isRestrictedSession: true };
  }
  const baseRole = normalizeRoleId(found.baseRole ?? found.role_base);
  const rawSector = found.sector ?? found.setor_designado;
  const rawCellId = found.cellId ?? found.celula_designada_id ?? null;
  const sector =
    baseRole === 'supervisor'
      ? SECTORS.includes(rawSector)
        ? rawSector
        : SECTORS[0]
      : baseRole === 'lider'
        ? SECTORS.includes(rawSector)
          ? rawSector
          : null
        : null;
  const cellId = baseRole === 'lider' && rawCellId ? String(rawCellId) : null;
  return { baseRole, sector, cellId, ativo: found.ativo !== false, isRestrictedSession: true };
}

/**
 * Converte links comuns do YouTube para URL segura de embed youtube-nocookie.
 * @param {string} url
 */
export function toYouTubeEmbedUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    let videoId = '';
    if (parsed.hostname.includes('youtu.be')) {
      videoId = parsed.pathname.replace('/', '').split('/')[0];
    } else if (parsed.hostname.includes('youtube.com') || parsed.hostname.includes('youtube-nocookie.com')) {
      if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.replace('/embed/', '').split('/')[0];
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
    }
    if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return '';
    return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
  } catch {
    return '';
  }
}

/**
 * Normaliza um objeto de estado carregado de localStorage, Supabase ou arquivo .json.
 * @param {any} raw
 */
export function normalizeState(raw) {
  const seed = createSeedState();
  if (!raw || typeof raw !== 'object') return seed;

  const existingSources = Array.isArray(raw.financeSources) ? raw.financeSources : [];
  const mergedSources = [...new Set([...DEFAULT_INCOME_SOURCES, ...existingSources.filter(Boolean)])];
  const existingExpenseCats = Array.isArray(raw.expenseCategories) ? raw.expenseCategories : [];
  const mergedExpenseCats = [...new Set([...DEFAULT_EXPENSE_CATEGORIES, ...existingExpenseCats.filter(Boolean)])];

  return {
    version: SCHEMA_VERSION,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : seed.updatedAt,
    church: (() => {
      const merged = {
        ...seed.church,
        ...(raw.church && typeof raw.church === 'object' ? raw.church : {}),
      };
      if (
        !merged.name ||
        merged.name === 'Igreja Batista Vida e Esperança' ||
        merged.name === 'IB Vida e Esperança'
      ) {
        merged.name = seed.church.name;
      }
      if (
        !merged.pixHolder ||
        merged.pixHolder === 'Igreja Batista Vida e Esperança' ||
        merged.pixHolder === 'IB Vida e Esperança'
      ) {
        merged.pixHolder = seed.church.pixHolder;
      }
      if (!merged.yearTheme || merged.yearTheme === '2026 Aprofundando na Verdade') {
        merged.yearTheme = seed.church.yearTheme;
      }
      if (!merged.serviceSchedule || merged.serviceSchedule === 'Domingo às 18h30') {
        merged.serviceSchedule = seed.church.serviceSchedule;
      }
      if (
        !merged.address ||
        merged.address === 'Rua Batuíra, 121 - Bangu, Rio de Janeiro - RJ'
      ) {
        merged.address = seed.church.address;
      }
      if (!merged.publicEmail) merged.publicEmail = seed.church.publicEmail;
      if (!merged.pastorName) merged.pastorName = seed.church.pastorName;
      if (!merged.pastorHandle) merged.pastorHandle = seed.church.pastorHandle;
      if (!merged.instagramUrl) merged.instagramUrl = seed.church.instagramUrl;
      if (!merged.welcomeMessage) merged.welcomeMessage = seed.church.welcomeMessage;
      merged.sermonSummary = {
        ...seed.church.sermonSummary,
        ...(merged.sermonSummary && typeof merged.sermonSummary === 'object' ? merged.sermonSummary : {}),
      };
      return merged;
    })(),
    inspireSchool: {
      ...seed.inspireSchool,
      ...(raw.inspireSchool && typeof raw.inspireSchool === 'object' ? raw.inspireSchool : {}),
      tracks:
        Array.isArray(raw.inspireSchool?.tracks) && raw.inspireSchool.tracks.length > 0
          ? raw.inspireSchool.tracks
          : seed.inspireSchool.tracks,
    },
    emailPermissions:
      Array.isArray(raw.emailPermissions) && raw.emailPermissions.length > 0
        ? raw.emailPermissions.map((p) => {
            const role = normalizeRoleId(p?.baseRole ?? p?.role_base);
            const rawSector = p?.sector ?? p?.setor_designado;
            const rawCellId = p?.cellId ?? p?.celula_designada_id ?? null;
            const sector =
              role === 'supervisor'
                ? SECTORS.includes(rawSector)
                  ? rawSector
                  : SECTORS[0]
                : role === 'lider'
                  ? SECTORS.includes(rawSector)
                    ? rawSector
                    : null
                  : null;
            const cellId = role === 'lider' && rawCellId ? String(rawCellId) : null;
            return {
              ...p,
              baseRole: role,
              sector,
              setor_designado: sector,
              cellId,
              celula_designada_id: cellId,
              ativo: p?.ativo !== false,
            };
          })
        : seed.emailPermissions,
    financeSources: mergedSources,
    expenseCategories: mergedExpenseCats,
    financeScenarios:
      Array.isArray(raw.financeScenarios) && raw.financeScenarios.length > 0
        ? raw.financeScenarios
        : seed.financeScenarios,
    supervisors: Array.isArray(raw.supervisors) ? raw.supervisors : seed.supervisors,
    cells: Array.isArray(raw.cells) ? raw.cells : seed.cells,
    activities: (() => {
      const validBadges = new Set(['em_breve', 'destaque', 'encerrado']);
      const baseList = Array.isArray(raw.activities) ? raw.activities : seed.activities;
      const normalized = baseList.map((act) => {
        const isRecurring = Boolean(act.isRecurring ?? act.recorrente ?? false);
        const rawBadge = String(act.badgeStatus ?? act.badge_status ?? '').trim();
        const rawPix = Array.isArray(act.pixKeys ?? act.chaves_pix)
          ? (act.pixKeys ?? act.chaves_pix)
              .filter((p) => p && (p.key || p.chave))
              .map((p) => ({
                label: String(p.label ?? p.rotulo ?? 'Pix').trim() || 'Pix',
                key: String(p.key ?? p.chave ?? '').trim(),
              }))
          : [];
        return {
          ...act,
          isRecurring,
          weekday: isRecurring ? String(act.weekday || act.dia_semana || 'Domingo') : '',
          acceptsDonations: Boolean(act.acceptsDonations ?? act.aceita_doacoes ?? false),
          pixKeys: rawPix,
          badgeStatus: validBadges.has(rawBadge) ? rawBadge : '',
        };
      });
      const hasMarajo2 = normalized.some((a) =>
        /2ª\s*expedição\s*ao\s*marajó/i.test(String(a.title || '')) || a.id === 'act_10'
      );
      if (!hasMarajo2) {
        const marajo2 = seed.activities.find((a) => a.id === 'act_10');
        if (marajo2) normalized.unshift(marajo2);
      }
      return normalized;
    })(),
    membershipRequests: Array.isArray(raw.membershipRequests) ? raw.membershipRequests : seed.membershipRequests,
    financeClosings: Array.isArray(raw.financeClosings)
      ? raw.financeClosings
          .filter((item) => item && item.mes_referencia)
          .map((item) => ({
            id: item.id ? String(item.id) : '',
            mes_referencia: String(item.mes_referencia || '').slice(0, 7),
            saldo_anterior: Number(item.saldo_anterior || 0),
            total_entradas: Number(item.total_entradas || 0),
            total_saidas: Number(item.total_saidas || 0),
            saldo_final: Number(item.saldo_final || 0),
            resumo_centros_custo: Array.isArray(item.resumo_centros_custo)
              ? item.resumo_centros_custo
              : [],
            fechado_por: item.fechado_por ? String(item.fechado_por) : null,
            fechado_em: item.fechado_em || item.updated_at || item.created_at || null,
          }))
      : [],
    financeTransactions: Array.isArray(raw.financeTransactions)
      ? raw.financeTransactions.map((tx) => {
          const rawCenter = String(tx.centroCusto || tx.centro_custo || '').trim();
          const centroCusto = COST_CENTER_OPTIONS.includes(rawCenter)
            ? rawCenter
            : DEFAULT_COST_CENTER;
          const comprovanteUrl = String(tx.comprovanteUrl || tx.comprovante_url || '').trim();
          return {
            costType: tx.type === 'saida' ? (tx.costType || 'flexivel') : null,
            receipt: tx.receipt || null,
            ...tx,
            centroCusto,
            centro_custo: centroCusto,
            comprovanteUrl,
            comprovante_url: comprovanteUrl || null,
          };
        })
      : seed.financeTransactions,
    cellPrayerRequests: Array.isArray(raw.cellPrayerRequests)
      ? raw.cellPrayerRequests
          .filter((item) => item && item.cellId && item.text)
          .map((item) => ({
            id: item.id || generateId('or'),
            cellId: String(item.cellId),
            author: String(item.author || '').trim(),
            text: String(item.text || '').trim(),
            status: item.status === 'respondido' ? 'respondido' : 'ativo',
            createdAt: item.createdAt || '2026-12-20',
          }))
      : seed.cellPrayerRequests,
    cellGuides: Array.isArray(raw.cellGuides)
      ? raw.cellGuides
          .filter((item) => item && item.id && item.title)
          .map((item) => ({
            id: String(item.id),
            title: String(item.title || '').trim(),
            weekDate: String(item.weekDate || item.semana_referencia || '').slice(0, 10),
            storagePath: String(item.storagePath || item.storage_path || ''),
            targetSector: SECTORS.includes(item.targetSector || item.setor_alvo)
              ? item.targetSector || item.setor_alvo
              : null,
            fileName: String(item.fileName || 'roteiro.pdf'),
            createdAt: String(item.createdAt || item.created_at || ''),
          }))
      : [],
    cellCheckins: Array.isArray(raw.cellCheckins)
      ? raw.cellCheckins
          .filter((item) => item && item.celula_id)
          .map((item) => ({
            id: item.id ? String(item.id) : '',
            celula_id: String(item.celula_id),
            data_encontro: String(item.data_encontro || '').slice(0, 10),
            presentes: Math.max(0, Number(item.presentes || 0)),
            visitantes: Math.max(0, Number(item.visitantes || 0)),
            oferta:
              item.oferta === '' || item.oferta === null || item.oferta === undefined
                ? null
                : Number.isFinite(Number(item.oferta))
                  ? Number(item.oferta)
                  : null,
            pedido_oracao: item.pedido_oracao ? String(item.pedido_oracao).trim() : null,
            created_at: item.created_at || null,
          }))
      : [],
    carouselMedia: Array.isArray(raw.carouselMedia)
      ? raw.carouselMedia
          .filter((item) => item && item.id && (item.url || item.midia_url))
          .map((item, idx) => ({
            id: String(item.id),
            type:
              String(item.type || item.tipo || 'imagem')
                .trim()
                .toLowerCase() === 'video'
                ? 'video'
                : 'imagem',
            title: String(item.title || item.titulo || '').trim(),
            subtitle: String(item.subtitle || item.subtitulo || '').trim(),
            url: String(item.url || item.midia_url || '').trim(),
            storagePath: String(item.storagePath || item.storage_path || '').trim(),
            order: Number.isFinite(Number(item.order ?? item.ordem))
              ? Number(item.order ?? item.ordem)
              : idx + 1,
            active: (item.active ?? item.ativo) !== false,
            createdAt: String(item.createdAt || item.created_at || ''),
          }))
          .sort((a, b) => a.order - b.order)
      : [],
    governanceDocs: Array.isArray(raw.governanceDocs)
      ? raw.governanceDocs
          .filter((item) => item && item.titulo)
          .map((item) => ({
            id: item.id ? String(item.id) : '',
            titulo: String(item.titulo || '').trim(),
            data_reuniao: String(item.data_reuniao || '').slice(0, 10),
            tipo: GOVERNANCE_DOC_TYPES.includes(item.tipo) ? item.tipo : GOVERNANCE_DOC_TYPES[0],
            pauta_resumo: item.pauta_resumo ? String(item.pauta_resumo).trim() : null,
            documento_url: item.documento_url ? String(item.documento_url).trim() : null,
            quorum: null,
            created_at: item.created_at || null,
          }))
      : [],
    ministrySchedules: Array.isArray(raw.ministrySchedules)
      ? raw.ministrySchedules
          .filter((item) => item && item.voluntario_nome)
          .map((item) => ({
            id: item.id ? String(item.id) : '',
            data_culto: String(item.data_culto || '').slice(0, 10),
            horario: String(item.horario || '').trim(),
            evento_nome: String(item.evento_nome || '').trim(),
            ministerio:
              String(item.ministerio || '').trim() === 'Infantil'
                ? 'Ministério Kids'
                : MINISTRY_OPTIONS.includes(item.ministerio)
                  ? item.ministerio
                  : MINISTRY_OPTIONS[0],
            voluntario_nome: String(item.voluntario_nome || '').trim(),
            voluntario_id: sanitizeUuidOrNull(item.voluntario_id),
            status: ['confirmado', 'pendente', 'trocado'].includes(
              String(item.status || '').toLowerCase()
            )
              ? String(item.status).toLowerCase()
              : 'pendente',
            criado_por: sanitizeUuidOrNull(item.criado_por),
            created_at: item.created_at || null,
          }))
      : [],
    pendingSurvey:
      Array.isArray(raw.pendingSurvey) && raw.pendingSurvey.length > 0
        ? raw.pendingSurvey
        : seed.pendingSurvey,
  };
}

/**
 * Carrega o estado do localStorage ou inicializa com seed.
 */
export function loadState() {
  try {
    const serialized = window.localStorage.getItem(STORAGE_KEY);
    if (!serialized) {
      const seed = createSeedState();
      saveState(seed);
      return seed;
    }
    return normalizeState(JSON.parse(serialized));
  } catch {
    return createSeedState();
  }
}

/**
 * Salva o estado atual no localStorage.
 * @param {any} state
 */
export function saveState(state) {
  const next = {
    ...state,
    version: SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Sem interrupção caso o storage esteja cheio ou bloqueado
  }
  return next;
}

/**
 * Restaura o seed inicial e grava no localStorage.
 */
export function resetToSeed() {
  const seed = createSeedState();
  return saveState(seed);
}

/**
 * Exporta o estado como string JSON formatada para backup.
 * @param {any} state
 * @returns {string}
 */
export function serializeBackupJson(state) {
  return JSON.stringify(
    {
      app: 'IBVE Sistema',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: state,
    },
    null,
    2
  );
}

/**
 * Faz o parse e validação de um arquivo de backup .json.
 * @param {string} jsonText
 * @returns {{ ok: boolean, state?: any, error?: string }}
 */
export function parseBackupJson(jsonText) {
  try {
    const parsed = JSON.parse(jsonText);
    const payload = parsed && parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;

    if (!payload || typeof payload !== 'object') {
      return { ok: false, error: 'Estrutura JSON inválida para o IBVE Sistema.' };
    }
    if (!Array.isArray(payload.cells) && !Array.isArray(payload.activities) && !Array.isArray(payload.financeTransactions)) {
      return { ok: false, error: 'O arquivo não contém os registros esperados (células, atividades ou finanças).' };
    }

    return { ok: true, state: normalizeState(payload) };
  } catch {
    return { ok: false, error: 'Não foi possível ler o arquivo JSON. Verifique se o formato está íntegro.' };
  }
}

/**
 * Formata valor em moeda BRL.
 * @param {number} value
 * @returns {string}
 */
export function formatBRL(value) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number(value || 0));
}

/**
 * Formata data ISO (YYYY-MM-DD) para padrão brasileiro DD/MM/AAAA.
 * @param {string} isoDate
 * @returns {string}
 */
export function formatDateBR(isoDate) {
  if (!isoDate) return '—';
  const match = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoDate);
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Constrói URL limpa do WhatsApp para o líder da célula.
 * @param {string} phone
 * @param {string} message
 * @returns {string}
 */
export function buildWhatsAppUrl(phone, message) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '#';
  const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
  return `https://wa.me/${withCountry}?text=${encodeURIComponent(message || '')}`;
}
