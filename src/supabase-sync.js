/**
 * IBVE Sistema — Camada isolada para futura integração com Supabase e deploy na Vercel.
 *
 * IMPORTANTE:
 * - Este módulo NÃO faz chamadas de rede enquanto o projeto operar em modo localStorage.
 * - Ao migrar para produção, configure as variáveis de ambiente na Vercel:
 *     VITE_SUPABASE_URL=https://seu-projeto.supabase.co
 *     VITE_SUPABASE_ANON_KEY=sua-chave-anon-publica
 * - Nunca armazene a service_role_key no frontend.
 *
 * Sugestão de tabelas PostgreSQL (Supabase):
 *   1. church_settings     (id, name, pix_key, pix_key_type, pix_holder, pix_bank, logo_url, updated_at)
 *   2. profiles            (id uuid references auth.users, role text, sector text, cell_id text, full_name text)
 *   3. cells               (id, name, sector, neighborhood, address, schedule, leader_name, leader_phone, fixed_members)
 *   4. cell_meetings       (id, cell_id references cells, meeting_date, fixed_members, present, notes, created_by)
 *   5. activities          (id, title, activity_date, time_label, location, category, status, description)
 *   6. membership_requests (id, full_name, phone, email, reason, origin_church, cell_interest, notes, status, decision_note)
 *   7. finance_entries     (id, entry_date, type, category, description, amount, created_by)
 *
 * Sugestão de políticas RLS (Row Level Security):
 *   - Público/Visitante (anon): SELECT em activities e cells (campos públicos); INSERT em membership_requests.
 *   - Líder: SELECT/INSERT em cell_meetings apenas onde cell_id = profiles.cell_id.
 *   - Supervisor: SELECT em cells e cell_meetings apenas onde sector = profiles.sector.
 *   - Pastor: SELECT consolidado em cells, cell_meetings, activities, finance_entries; UPDATE em membership_requests.
 *   - Admin (Assistente Financeiro): acesso completo a todas as tabelas com checagem role = 'admin'.
 *
 * Exemplo de vercel.json para SPA estático:
 *   {
 *     "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
 *   }
 */

export const SUPABASE_CONFIG = {
  url: typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_URL || '' : '',
  anonKey: typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_ANON_KEY || '' : '',
};

/**
 * Indica se as variáveis de ambiente do Supabase já foram configuradas.
 * @returns {boolean}
 */
export function isSupabaseConfigured() {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}

/**
 * Retorna um resumo legível do estado de integração para exibição nas configurações.
 */
export function getSyncStatus() {
  if (!isSupabaseConfigured()) {
    return {
      mode: 'local',
      label: 'Operando em armazenamento local (localStorage)',
      description:
        'A camada supabase-sync.js está pronta e isolada. Quando o projeto for conectado ao Supabase Auth + RLS e publicado na Vercel, a persistência será migrada sem alterar as telas.',
    };
  }

  return {
    mode: 'ready',
    label: 'Variáveis Supabase detectadas (aguardando ativação)',
    description:
      'Defina a inicialização do cliente @supabase/supabase-js neste módulo para habilitar login real e sincronização com RLS.',
  };
}

/**
 * Stub de autenticação futura via Supabase Auth.
 * @param {string} _email
 * @param {string} _password
 */
export async function signInWithSupabase(_email, _password) {
  return {
    ok: false,
    reason: 'Supabase Auth ainda não ativado neste ambiente local.',
  };
}

/**
 * Stub de envio do estado local para tabelas remotas (migração assistida).
 * @param {any} _localState
 */
export async function pushLocalSnapshotToSupabase(_localState) {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      reason: 'Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY antes de sincronizar.',
    };
  }

  // Ponto de extensão:
  // const supabase = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
  // await supabase.from('cells').upsert(mapCells(_localState.cells));
  return {
    ok: false,
    reason: 'Ative o cliente @supabase/supabase-js em src/supabase-sync.js para concluir o envio.',
  };
}

/**
 * Mapeamento de referência para futura sincronização de células com RLS.
 * @param {any[]} cells
 */
export function mapCellsForRemote(cells) {
  return (cells || []).map((cell) => ({
    id: cell.id,
    name: cell.name,
    sector: cell.sector,
    neighborhood: cell.neighborhood,
    address: cell.address,
    schedule: cell.schedule,
    leader_name: cell.leaderName,
    leader_phone: cell.leaderPhone,
    fixed_members: Number(cell.fixedMembers || 0),
  }));
}
