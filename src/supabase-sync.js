/**
 * IBVE Sistema — Integração real com Supabase (supabase-sync.js)
 *
 * - Importa @supabase/supabase-js@2 via CDN (esm.sh) com credenciais públicas apenas.
 * - Nunca utiliza nem solicita service_role key no navegador.
 * - Mantém o localStorage como cache/fallback offline seguro.
 * - Conecta Supabase Auth à tabela `perfis_acesso` (`role_base`, `setor_designado`, `ativo`).
 * - Conecta as tabelas reais:
 *     - perfis_acesso, celulas, roteiros_celulas, eventos (fallback atividades), inspire_school_aulas, solicitacoes_membro,
 *     - fontes_renda, categorias_gasto, lancamentos_financeiros, simulacoes_financeiras,
 *     - config_sistema.
 * - Conecta os buckets do Supabase Storage:
 *     - notas-fiscais-pdf (privado): sempre application/pdf em <ano>/<lancamento_id>.pdf
 *     - roteiros-celulas-pdf (privado): sempre application/pdf em <ano>/<roteiro_id>.pdf
 *     - midias-ibve (público): logo, vídeo/banner paisagem e capas (somente desenvolvedor)
 */

import { SECTORS, normalizeRoleId, getRoleLevel, isUuid, sanitizeUuidOrNull } from './core.js';

const SUPABASE_CDN_URL = 'https://esm.sh/@supabase/supabase-js@2';
const DEFAULT_SUPABASE_URL = 'https://ydveostvoavvxgdejxza.supabase.co/rest/v1/';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_7b5HTNMH485Ug0iOkjn0vA_czC_bXBe';

export const STORAGE_BUCKETS = {
  RECEIPTS_PRIVATE: 'notas-fiscais-pdf',
  CELL_GUIDES_PRIVATE: 'roteiros-celulas-pdf',
  MEDIA_PUBLIC: 'midias-ibve',
};

/**
 * Normaliza a URL para a raiz do projeto (createClient adiciona /rest/v1, /auth/v1 e /storage/v1).
 * @param {string} rawUrl
 */
export function normalizeSupabaseProjectUrl(rawUrl) {
  return String(rawUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '');
}

const envUrl =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_URL || '' : '';
const envAnon =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_ANON_KEY || '' : '';

export const SUPABASE_CONFIG = {
  restUrl: envUrl || DEFAULT_SUPABASE_URL,
  url: normalizeSupabaseProjectUrl(envUrl || DEFAULT_SUPABASE_URL),
  anonKey: envAnon || DEFAULT_SUPABASE_ANON_KEY,
};

/** @type {Promise<any> | null} */
let clientPromise = null;
let cachedClient = null;
let lastSyncInfo = {
  connected: false,
  authenticated: false,
  offline: false,
  lastSyncedAt: null,
  lastError: null,
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OFFLINE_QUEUE_KEY = 'ibve_offline_queue_v1';

function readOfflineQueue() {
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(queue) {
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage quota errors
  }
}

export function getOfflineQueueCount() {
  return readOfflineQueue().length;
}

export function clearOfflineQueue() {
  writeOfflineQueue([]);
}

function enqueueOfflineWrite(meta) {
  if (!meta || !meta.table || !meta.action) return;
  const queue = readOfflineQueue();
  const recordKey = meta.key ? `${meta.table}:${String(meta.key).toLowerCase()}` : null;

  let next = queue;
  if (recordKey) {
    const prevIdx = queue.findIndex((item) => item.recordKey === recordKey);
    if (meta.action === 'delete') {
      const prev = prevIdx >= 0 ? queue[prevIdx] : null;
      next = queue.filter((item) => item.recordKey !== recordKey);
      if (prev && prev.action === 'insert') {
        writeOfflineQueue(next);
        return;
      }
    } else if (prevIdx >= 0) {
      next = queue.filter((item) => item.recordKey !== recordKey);
    }
  }

  next.push({
    recordKey,
    table: meta.table,
    action: meta.action,
    payload: meta.payload ?? null,
    matchColumn: meta.matchColumn ?? null,
    matchValue: meta.matchValue ?? null,
    options: meta.options ?? null,
    createdAt: new Date().toISOString(),
  });
  writeOfflineQueue(next);
}

const UUID_COLUMNS = ['id', 'lider_id', 'celula_designada_id', 'supervisor_id', 'user_id'];
const missingRecusadoEmTables = new Set();

function sanitizeUuidFields(obj, omitIfInvalid = ['id', 'user_id']) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = { ...obj };
  for (const col of UUID_COLUMNS) {
    if (!(col in out)) continue;
    const clean = sanitizeUuidOrNull(out[col]);
    if (clean) {
      out[col] = clean;
    } else if (omitIfInvalid.includes(col)) {
      delete out[col];
    } else {
      out[col] = null;
    }
  }
  return out;
}

function isMissingColumnError(message, columnName) {
  const m = String(message || '').toLowerCase();
  const col = String(columnName || '').toLowerCase();
  return Boolean(col) && m.includes(col) && (m.includes('column') || m.includes('schema cache') || m.includes('does not exist'));
}

async function executeQueuedOperation(client, item) {
  const ref = client.from(item.table);

  if (
    item.table === 'roteiros_celulas' ||
    item.table === 'carrossel_midias' ||
    item.table === 'solicitacoes_membro' ||
    item.table === 'perfis_acesso' ||
    item.table === 'celulas'
  ) {
    const cleanPayload =
      item.payload && typeof item.payload === 'object'
        ? sanitizeUuidFields(item.payload, ['id', 'user_id'])
        : null;

    if (item.action === 'upsert' || item.action === 'insert') {
      if (!cleanPayload) {
        return { error: { message: 'Payload inválido na fila de roteiros_celulas.' } };
      }
      if (isUuid(cleanPayload.id)) {
        return ref.upsert(cleanPayload);
      }
      const sp = cleanPayload.storage_path;
      if (sp && (item.table === 'roteiros_celulas' || item.table === 'carrossel_midias')) {
        const lookup = await ref.select('id').eq('storage_path', sp).limit(1);
        if (lookup?.error) return lookup;
        const existingId = lookup?.data?.[0]?.id;
        if (isUuid(existingId)) {
          return ref.update(cleanPayload).eq('id', existingId);
        }
      }
      if (item.options) {
        return ref.upsert(cleanPayload, item.options);
      }
      return ref.insert(cleanPayload);
    }

    const matchCol = item.matchColumn;
    const matchVal = item.matchValue;
    if (matchCol === 'id' && !isUuid(matchVal)) {
      return { data: null, error: null };
    }
    if (item.action === 'update') {
      return ref.update(cleanPayload).eq(matchCol, matchVal);
    }
    if (item.action === 'delete') {
      return ref.delete().eq(matchCol, matchVal);
    }
  }

  if (item.action === 'upsert') {
    return item.options ? ref.upsert(item.payload, item.options) : ref.upsert(item.payload);
  }
  if (item.action === 'insert') {
    return ref.insert(item.payload);
  }
  if (item.action === 'update') {
    return ref.update(item.payload).eq(item.matchColumn, item.matchValue);
  }
  if (item.action === 'delete') {
    return ref.delete().eq(item.matchColumn, item.matchValue);
  }
  return Promise.resolve({ error: { message: `Operação inválida na fila: ${item.action}` } });
}

export async function flushOfflineQueue() {
  const queue = readOfflineQueue();
  if (queue.length === 0) {
    return { ok: true, flushed: 0, remaining: 0, errors: [] };
  }
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, offline: true, flushed: 0, remaining: queue.length, errors: ['Offline.'] };
  }

  let flushed = 0;
  const remaining = [];
  const errors = [];

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    try {
      const res = await executeQueuedOperation(client, item);
      if (res?.error) {
        if (isNetworkError(res.error.message)) {
          remaining.push(...queue.slice(i));
          lastSyncInfo = { ...lastSyncInfo, offline: true, lastError: res.error.message };
          break;
        }
        // Erro de validação / RLS: não bloqueia o restante da fila
        errors.push(`${item.table}: ${res.error.message}`);
      } else {
        flushed += 1;
      }
    } catch (err) {
      if (isNetworkError(err)) {
        remaining.push(...queue.slice(i));
        lastSyncInfo = {
          ...lastSyncInfo,
          offline: true,
          lastError: err instanceof Error ? err.message : 'Sem conexão.',
        };
        break;
      }
      errors.push(`${item.table}: ${err instanceof Error ? err.message : 'erro'}`);
    }
  }

  writeOfflineQueue(remaining);
  if (remaining.length === 0 && errors.length === 0) {
    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: null,
      lastSyncedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
  }
  return {
    ok: remaining.length === 0 && errors.length === 0,
    flushed,
    remaining: remaining.length,
    errors,
  };
}

function isNetworkError(errOrMsg) {
  const msg = String(errOrMsg instanceof Error ? errOrMsg.message : errOrMsg || '').toLowerCase();
  return (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed') ||
    msg.includes('fetch failed') ||
    msg.includes('offline')
  );
}

async function safeWrite(label, run, queueMeta = null) {
  const client = await getSupabaseClient();
  if (!client) {
    if (queueMeta) enqueueOfflineWrite(queueMeta);
    lastSyncInfo = { ...lastSyncInfo, offline: true, lastError: 'Cliente Supabase indisponível.' };
    return { ok: false, offline: true, queued: Boolean(queueMeta), error: 'Offline (na fila de sincronização).' };
  }
  try {
    const res = await run(client);
    const error = res?.error;
    if (error) {
      const offline = isNetworkError(error.message);
      if (offline && queueMeta) enqueueOfflineWrite(queueMeta);
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: `${label}: ${error.message}` };
      return {
        ok: false,
        offline,
        queued: offline && Boolean(queueMeta),
        error: offline ? 'Offline (na fila de sincronização).' : error.message,
      };
    }
    lastSyncInfo = { ...lastSyncInfo, offline: false, lastError: null };
    return { ok: true };
  } catch (err) {
    const offline = isNetworkError(err);
    if (offline && queueMeta) enqueueOfflineWrite(queueMeta);
    const message = err instanceof Error ? err.message : `Erro em ${label}.`;
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: `${label}: ${message}` };
    return {
      ok: false,
      offline,
      queued: offline && Boolean(queueMeta),
      error: offline ? 'Offline (na fila de sincronização).' : message,
    };
  }
}

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}

/**
 * Inicializa (singleton lazy) o cliente oficial @supabase/supabase-js@2 via CDN esm.sh.
 * @returns {Promise<any | null>}
 */
export async function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;
  if (!clientPromise) {
    clientPromise = (async () => {
      try {
        const mod = await import(/* @vite-ignore */ SUPABASE_CDN_URL);
        if (!mod || typeof mod.createClient !== 'function') {
          throw new Error('Falha ao carregar createClient de @supabase/supabase-js@2.');
        }
        const client = mod.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        cachedClient = client;
        lastSyncInfo = { ...lastSyncInfo, connected: true, lastError: null };
        return client;
      } catch (err) {
        lastSyncInfo = {
          ...lastSyncInfo,
          connected: false,
          lastError: err instanceof Error ? err.message : 'CDN do Supabase indisponível.',
        };
        clientPromise = null;
        return null;
      }
    })();
  }
  return clientPromise;
}

export function getSyncStatus() {
  if (!isSupabaseConfigured()) {
    return {
      mode: 'local',
      label: 'Armazenamento local (localStorage)',
      description: 'Sem credenciais públicas do Supabase configuradas.',
    };
  }
  if (lastSyncInfo.authenticated) {
    if (lastSyncInfo.offline) {
      return {
        mode: 'offline',
        label: 'Offline (cache local ativo)',
        description: lastSyncInfo.lastError
          ? `Sem conexão com o Supabase (${lastSyncInfo.lastError}). Alterações salvas no cache local.`
          : 'Sem conexão no momento. Alterações salvas no cache local.',
      };
    }
    return {
      mode: 'online',
      label: 'Conectado ao Supabase (Auth + RLS)',
      description: lastSyncInfo.lastSyncedAt
        ? `Última sincronização: ${lastSyncInfo.lastSyncedAt}. Cache local mantido como fallback offline.`
        : 'Sessão autenticada ativa com fallback local em caso de perda de conexão.',
    };
  }
  return {
    mode: 'ready',
    label: 'Supabase configurado (modo visitante / cache local)',
    description: lastSyncInfo.lastError
      ? `Usando cache offline temporariamente: ${lastSyncInfo.lastError}`
      : 'Entre com seu e-mail para sincronizar tabelas protegidas por RLS e uploads no Storage.',
  };
}

/* -------------------------------------------------------------------------- */
/* Auth + perfis_acesso                                                       */
/* -------------------------------------------------------------------------- */

function normalizeApprovalStatus(rawStatus, ativo) {
  const s = String(rawStatus || '')
    .trim()
    .toLowerCase();
  if (s === 'pendente' || s === 'aprovado' || s === 'recusado') return s;
  return ativo === false ? 'pendente' : 'aprovado';
}

function mapPerfilRow(row) {
  if (!row) return null;
  const baseRole = normalizeRoleId(row.role_base ?? row.baseRole ?? row.role);
  const rawSector = row.setor_designado ?? row.sector ?? null;
  const rawCellId = row.celula_designada_id ?? row.cellId ?? row.cell_id ?? null;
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
  const ativo = row.ativo !== false;
  const status_aprovacao = normalizeApprovalStatus(row.status_aprovacao ?? row.approvalStatus, ativo);
  const createdAt = row.created_at
    ? String(row.created_at).slice(0, 10)
    : row.createdAt
      ? String(row.createdAt).slice(0, 10)
      : '';
  return {
    id: row.id ?? row.user_id ?? row.email,
    user_id: row.user_id ?? null,
    email: String(row.email || '').trim().toLowerCase(),
    role_base: baseRole,
    baseRole,
    setor_designado: sector,
    sector,
    celula_designada_id: cellId,
    cellId,
    ativo,
    status_aprovacao,
    nome: String(row.nome ?? row.full_name ?? '').trim(),
    estagio_membro: row.estagio_membro || null,
    data_nascimento: row.data_nascimento ? String(row.data_nascimento).slice(0, 10) : null,
    data_batismo: row.data_batismo ? String(row.data_batismo).slice(0, 10) : null,
    tipo_entrada: row.tipo_entrada || null,
    observacoes_pastorais: row.observacoes_pastorais ?? null,
    createdAt,
    recusado_em: row.recusado_em || null,
    updatedAt: row.updated_at || null,
  };
}

/**
 * Busca o perfil em `perfis_acesso` por email ou user_id / id.
 * @param {any} client
 * @param {{ id?: string, email?: string }} user
 */
export async function fetchAccessProfile(client, user) {
  if (!client || !user) return { ok: false, error: 'Sessão inválida.' };
  const email = String(user.email || '').trim().toLowerCase();

  try {
    let query = client.from('perfis_acesso').select('*').limit(1);
    if (email) {
      query = query.ilike('email', email);
    } else if (user.id) {
      query = query.eq('user_id', user.id);
    }
    const { data, error } = await query.maybeSingle();
    if (error) {
      return { ok: false, error: error.message };
    }
    if (data) {
      return { ok: true, profile: mapPerfilRow(data) };
    }
    if (user.id && UUID_RE.test(String(user.id))) {
      const byUserId = await client
        .from('perfis_acesso')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();
      if (byUserId.error) return { ok: false, error: byUserId.error.message };
      if (byUserId.data) return { ok: true, profile: mapPerfilRow(byUserId.data) };

      const byId = await client
        .from('perfis_acesso')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      if (byId.error) return { ok: false, error: byId.error.message };
      if (byId.data) return { ok: true, profile: mapPerfilRow(byId.data) };
    }
    return {
      ok: false,
      notFound: true,
      error: 'Acesso não liberado. Este e-mail não possui perfil cadastrado em perfis_acesso.',
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erro ao consultar perfis_acesso.' };
  }
}

export async function signUpWithSupabase(fullName, email, password) {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Cliente Supabase indisponível (offline ou bloqueado).' };
  }

  const cleanName = String(fullName || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');
  if (cleanName.length < 2) {
    return { ok: false, error: 'Informe seu nome completo.' };
  }
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Informe um e-mail válido.' };
  }
  if (rawPassword.length < 6) {
    return { ok: false, error: 'A senha deve ter pelo menos 6 caracteres.' };
  }

  try {
    const { data, error } = await client.auth.signUp({
      email: cleanEmail,
      password: rawPassword,
      options: {
        data: { nome: cleanName },
      },
    });
    if (error) {
      return { ok: false, error: error.message };
    }

    const user = data?.user;
    if (!user?.id) {
      return { ok: false, error: 'Não foi possível concluir o cadastro. Tente novamente.' };
    }

    // Autocadastro SEMPRE nasce com privilégio mínimo e aguardando aprovação da liderança
    const profilePayload = {
      user_id: user.id,
      nome: cleanName,
      email: cleanEmail,
      role_base: 'membro',
      setor_designado: null,
      celula_designada_id: null,
      ativo: false,
      status_aprovacao: 'pendente',
    };

    let profileSaved = false;
    let profileError = '';
    const upsertRes = await client
      .from('perfis_acesso')
      .upsert(profilePayload, { onConflict: 'email' });
    if (!upsertRes.error) {
      profileSaved = true;
    } else {
      const insertRes = await client.from('perfis_acesso').insert(profilePayload);
      if (!insertRes.error) {
        profileSaved = true;
      } else {
        profileError = insertRes.error.message || upsertRes.error.message;
      }
    }

    const hasSession = Boolean(data?.session?.user);
    const pendingUser = {
      id: user.id,
      user_id: user.id,
      nome: cleanName,
      email: cleanEmail,
      role_base: 'membro',
      setor_designado: null,
      celula_designada_id: null,
      ativo: false,
      status_aprovacao: 'pendente',
      createdAt: new Date().toISOString().slice(0, 10),
    };

    lastSyncInfo = { ...lastSyncInfo, authenticated: false, lastError: null };
    return {
      ok: true,
      pending: true,
      hasSession,
      needsEmailConfirm: !hasSession,
      profileSaved,
      profileError,
      user: pendingUser,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erro ao criar conta.' };
  }
}

export async function signInWithSupabase(email, password) {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Cliente Supabase indisponível (offline ou bloqueado).' };
  }

  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { ok: false, error: 'Informe e-mail e senha.' };
  }

  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) {
      return { ok: false, error: error.message };
    }

    const user = data?.user;
    const profileRes = await fetchAccessProfile(client, user);
    if (!profileRes.ok) {
      await client.auth.signOut();
      lastSyncInfo = { ...lastSyncInfo, authenticated: false, lastError: profileRes.error };
      return {
        ok: false,
        accessDenied: true,
        error: profileRes.notFound
          ? profileRes.error
          : `Acesso não liberado. Não foi possível validar seu perfil: ${profileRes.error}`,
      };
    }

    const profile = profileRes.profile;
    const isBlocked =
      profile.ativo === false ||
      profile.status_aprovacao === 'pendente' ||
      profile.status_aprovacao === 'recusado';

    // Mantém a sessão ativa para contas pendentes/inativas/recusadas para exibir a tela de espera com botão Sair
    lastSyncInfo = {
      ...lastSyncInfo,
      authenticated: !isBlocked,
      lastError: null,
    };
    return {
      ok: true,
      user: {
        id: user?.id || profile.id,
        user_id: profile.user_id || user?.id || null,
        nome: profile.nome || String(user?.user_metadata?.nome || '').trim(),
        email: cleanEmail,
        role_base: profile.role_base,
        setor_designado: profile.setor_designado,
        celula_designada_id: profile.celula_designada_id ?? null,
        ativo: profile.ativo,
        status_aprovacao: profile.status_aprovacao,
        createdAt: profile.createdAt || '',
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erro ao autenticar.' };
  }
}

export async function signOutSupabase() {
  const client = await getSupabaseClient();
  if (client) {
    try {
      await client.auth.signOut();
    } catch {
      // ignora erro de rede ao sair
    }
  }
  lastSyncInfo = { ...lastSyncInfo, authenticated: false };
  return { ok: true };
}

export async function getCurrentSupabaseSession() {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, user: null };

  try {
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session?.user) {
      lastSyncInfo = { ...lastSyncInfo, authenticated: false };
      return { ok: true, user: null };
    }
    const authUser = data.session.user;
    const profileRes = await fetchAccessProfile(client, authUser);
    if (!profileRes.ok) {
      if (!profileRes.notFound && isNetworkError(profileRes.error)) {
        lastSyncInfo = { ...lastSyncInfo, offline: true, lastError: profileRes.error };
        return {
          ok: false,
          offline: true,
          user: null,
          error: 'Sem conexão para validar o perfil agora. Tente novamente quando voltar à rede.',
        };
      }
      await client.auth.signOut();
      lastSyncInfo = { ...lastSyncInfo, authenticated: false, lastError: profileRes.error };
      return {
        ok: true,
        user: null,
        accessDenied: true,
        error: profileRes.notFound
          ? profileRes.error
          : `Acesso não liberado. Não foi possível validar seu perfil: ${profileRes.error}`,
      };
    }

    const profile = profileRes.profile;
    const isBlocked =
      profile.ativo === false ||
      profile.status_aprovacao === 'pendente' ||
      profile.status_aprovacao === 'recusado';

    lastSyncInfo = {
      ...lastSyncInfo,
      authenticated: !isBlocked,
      lastError: null,
    };
    return {
      ok: true,
      user: {
        id: authUser.id,
        user_id: profile.user_id || authUser.id,
        nome: profile.nome || String(authUser.user_metadata?.nome || '').trim(),
        email: String(authUser.email || profile.email).toLowerCase(),
        role_base: profile.role_base,
        setor_designado: profile.setor_designado,
        celula_designada_id: profile.celula_designada_id ?? null,
        ativo: profile.ativo,
        status_aprovacao: profile.status_aprovacao,
        createdAt: profile.createdAt || '',
      },
    };
  } catch (err) {
    lastSyncInfo = {
      ...lastSyncInfo,
      lastError: err instanceof Error ? err.message : 'Erro ao restaurar sessão.',
    };
    return { ok: false, user: null };
  }
}

export async function onSupabaseAuthChange(callback) {
  const client = await getSupabaseClient();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
  return () => data?.subscription?.unsubscribe?.();
}

/**
 * Escuta atualizações em tempo real na tabela `perfis_acesso` para o próprio usuário.
 * @param {string} userId
 * @param {(profile: any) => void} onUpdate
 * @returns {Promise<() => void>}
 */
export async function subscribeToMyProfileApproval(userId, onUpdate) {
  const cleanUid = String(userId || '').trim();
  if (!isUuid(cleanUid) || typeof onUpdate !== 'function') return () => {};
  const client = await getSupabaseClient();
  if (!client || typeof client.channel !== 'function') return () => {};

  const channelName = `perfil-aprovacao-${cleanUid}`;
  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'perfis_acesso',
        filter: `user_id=eq.${cleanUid}`,
      },
      (payload) => {
        if (!payload?.new) return;
        const mapped = mapPerfilRow(payload.new);
        if (mapped) onUpdate(mapped);
      }
    )
    .subscribe();

  return () => {
    try {
      client.removeChannel(channel);
    } catch {
      // ignora erro ao encerrar canal Realtime
    }
  };
}

/* -------------------------------------------------------------------------- */
/* Mapeamento das 10 tabelas reais                                            */
/* -------------------------------------------------------------------------- */

function mapCelulaFromRemote(row) {
  return {
    id: row.id,
    name: row.nome ?? row.name ?? 'Célula',
    sector: row.setor ?? row.sector ?? 'Azul',
    neighborhood: row.bairro ?? row.neighborhood ?? '',
    address: row.endereco ?? row.address ?? '',
    schedule: row.horario ?? row.dia_horario ?? row.schedule ?? '',
    leaderName: row.lider_nome ?? row.leader_name ?? '',
    leaderPhone: row.lider_whatsapp ?? row.leader_phone ?? '',
    leaderInTraining: String(row.lider_em_treinamento ?? row.leader_in_training ?? '').trim(),
    fixedMembers: Number(row.membros_fixos ?? row.fixed_members ?? 0),
    meetings: Array.isArray(row.encontros ?? row.meetings) ? row.encontros ?? row.meetings : [],
  };
}

export function mapCellsForRemote(cells) {
  return (cells || []).map((cell) => {
    const raw = {
      id: cell.id,
      nome: cell.name,
      setor: cell.sector,
      bairro: cell.neighborhood,
      endereco: cell.address,
      horario: cell.schedule,
      lider_nome: cell.leaderName,
      lider_whatsapp: cell.leaderPhone,
      lider_em_treinamento:
        String(cell.leaderInTraining ?? cell.lider_em_treinamento ?? '').trim() || null,
      membros_fixos: Number(cell.fixedMembers || 0),
      encontros: Array.isArray(cell.meetings) ? cell.meetings : [],
    };
    if ('lider_id' in cell || 'leaderId' in cell) {
      raw.lider_id = cell.lider_id ?? cell.leaderId ?? null;
    }
    if ('supervisor_id' in cell || 'supervisorId' in cell) {
      raw.supervisor_id = cell.supervisor_id ?? cell.supervisorId ?? null;
    }
    return sanitizeUuidFields(raw, ['id', 'user_id']);
  });
}

function mapCheckinFromRemote(row) {
  if (!row) return null;
  return {
    id: row.id ? String(row.id) : '',
    celula_id: String(row.celula_id || ''),
    data_encontro: row.data_encontro ? String(row.data_encontro).slice(0, 10) : '',
    presentes: Math.max(0, Number(row.presentes || 0)),
    visitantes: Math.max(0, Number(row.visitantes || 0)),
    oferta:
      row.oferta === '' || row.oferta === null || row.oferta === undefined
        ? null
        : Number.isFinite(Number(row.oferta))
          ? Number(row.oferta)
          : null,
    pedido_oracao: row.pedido_oracao ? String(row.pedido_oracao).trim() : null,
    created_at: row.created_at || null,
  };
}

function mapAtividadeFromRemote(row) {
  const rawBadge = String(row.badge_status ?? row.badgeStatus ?? '').trim();
  const validBadges = new Set(['em_breve', 'destaque', 'encerrado']);
  let rawPix = row.chaves_pix ?? row.pixKeys ?? [];
  if (typeof rawPix === 'string') {
    try {
      rawPix = JSON.parse(rawPix);
    } catch {
      rawPix = [];
    }
  }
  const pixKeys = Array.isArray(rawPix)
    ? rawPix
        .filter((p) => p && (p.key || p.chave))
        .map((p) => ({
          label: String(p.label ?? p.rotulo ?? 'Pix').trim() || 'Pix',
          key: String(p.key ?? p.chave ?? '').trim(),
        }))
    : [];
  const isRecurring = Boolean(row.recorrente ?? row.is_recurring ?? row.tipo_evento === 'fixo');
  return {
    id: row.id,
    title: row.titulo ?? row.title ?? '',
    isRecurring,
    weekday: isRecurring ? String(row.dia_semana ?? row.weekday ?? 'Domingo') : '',
    date: row.data ?? row.activity_date ?? row.date ?? '',
    time: row.horario ?? row.time_label ?? row.time ?? '',
    location: row.local ?? row.location ?? '',
    category: row.categoria ?? row.category ?? 'Culto',
    tag: row.tag ?? (row.inspire ? 'Inspire' : ''),
    status: row.status ?? 'futura',
    badgeStatus: validBadges.has(rawBadge) ? rawBadge : '',
    acceptsDonations: Boolean(row.aceita_doacoes ?? row.accepts_donations ?? false),
    pixKeys,
    description: row.descricao ?? row.description ?? '',
    imageUrl: row.capa_url ?? row.image_url ?? row.imageUrl ?? '',
  };
}

function mapAtividadeToRemote(act) {
  const isRecurring = Boolean(act.isRecurring);
  const validBadges = new Set(['em_breve', 'destaque', 'encerrado']);
  const pixKeys = Array.isArray(act.pixKeys)
    ? act.pixKeys
        .filter((p) => p && String(p.key || '').trim())
        .map((p) => ({
          label: String(p.label || 'Pix').trim(),
          key: String(p.key || '').trim(),
        }))
    : [];
  return {
    id: act.id,
    titulo: act.title,
    recorrente: isRecurring,
    dia_semana: isRecurring ? act.weekday || 'Domingo' : null,
    data: isRecurring ? null : act.date || null,
    horario: act.time || '',
    local: act.location || '',
    categoria: act.category || 'Culto',
    tag: act.tag || '',
    status: act.status || 'futura',
    badge_status: validBadges.has(act.badgeStatus) ? act.badgeStatus : null,
    aceita_doacoes: Boolean(act.acceptsDonations),
    chaves_pix: Boolean(act.acceptsDonations) ? pixKeys : [],
    descricao: act.description || '',
    capa_url: act.imageUrl || '',
  };
}

function mapAulaFromRemote(row) {
  return {
    id: row.id,
    title: row.titulo ?? row.title ?? '',
    summary: row.resumo ?? row.descricao ?? row.summary ?? '',
    youtubeUrl: row.youtube_url ?? row.video_url ?? '',
    coverUrl: row.capa_url ?? row.cover_url ?? '',
    ordem: Number(row.ordem ?? 0),
  };
}

function mapSolicitacaoFromRemote(row) {
  return {
    id: row.id,
    fullName: row.nome_completo ?? row.full_name ?? '',
    phone: row.telefone ?? row.phone ?? '',
    email: row.email ?? '',
    reason: row.motivo ?? row.forma_entrada ?? row.reason ?? '',
    originChurch: row.igreja_origem ?? row.origin_church ?? '',
    cellInterest: row.celula_interesse ?? row.cell_interest ?? '',
    notes: row.observacoes ?? row.notes ?? '',
    status: row.status ?? 'pendente',
    createdAt: row.created_at ? String(row.created_at).slice(0, 10) : row.data ?? '',
    decisionNote: row.parecer ?? row.decision_note ?? '',
    recusado_em: row.recusado_em || null,
    updatedAt: row.updated_at || null,
  };
}

function mapLancamentoFromRemote(row) {
  const receiptPath = row.nota_fiscal_path ?? row.comprovante_path ?? row.receipt_path ?? '';
  const centroCusto = String(row.centro_custo ?? row.centroCusto ?? '').trim() || 'Geral (Caixa Livre)';
  const comprovanteUrl = String(row.comprovante_url ?? row.comprovanteUrl ?? '').trim();
  return {
    id: row.id,
    type: row.tipo ?? row.type ?? 'entrada',
    date: row.data ?? row.entry_date ?? row.date ?? '',
    category: row.categoria ?? row.fonte ?? row.category ?? '',
    paymentMethod: row.forma_pagamento ?? row.payment_method ?? '',
    costType:
      (row.tipo ?? row.type) === 'saida'
        ? row.natureza_gasto ?? row.cost_type ?? 'flexivel'
        : null,
    centroCusto,
    centro_custo: centroCusto,
    comprovanteUrl,
    comprovante_url: comprovanteUrl || null,
    description: row.descricao ?? row.description ?? '',
    amount: Number(row.valor ?? row.amount ?? 0),
    receipt: receiptPath
      ? {
          fileName: row.nota_fiscal_nome ?? `${row.id}.pdf`,
          mimeType: 'application/pdf',
          storagePath: receiptPath,
          bucket: STORAGE_BUCKETS.RECEIPTS_PRIVATE,
          convertedToPdf: true,
        }
      : null,
  };
}

function mapFechamentoFromRemote(row) {
  if (!row) return null;
  let resumo = row.resumo_centros_custo ?? row.resumoCentrosCusto ?? [];
  if (typeof resumo === 'string') {
    try {
      resumo = JSON.parse(resumo);
    } catch {
      resumo = [];
    }
  }
  return {
    id: row.id ? String(row.id) : '',
    mes_referencia: String(row.mes_referencia || '').slice(0, 7),
    saldo_anterior: Number(row.saldo_anterior || 0),
    total_entradas: Number(row.total_entradas || 0),
    total_saidas: Number(row.total_saidas || 0),
    saldo_final: Number(row.saldo_final || 0),
    resumo_centros_custo: Array.isArray(resumo) ? resumo : [],
    fechado_por: row.fechado_por ? String(row.fechado_por) : null,
    fechado_em: row.fechado_em || row.updated_at || row.created_at || null,
  };
}

function mapGovernanceDocFromRemote(row) {
  if (!row) return null;
  return {
    id: row.id ? String(row.id) : '',
    titulo: String(row.titulo || '').trim(),
    data_reuniao: row.data_reuniao ? String(row.data_reuniao).slice(0, 10) : '',
    tipo: String(row.tipo || 'Reunião de Liderança').trim(),
    pauta_resumo: row.pauta_resumo ? String(row.pauta_resumo).trim() : null,
    documento_url: row.documento_url ? String(row.documento_url).trim() : null,
    quorum: null,
    created_at: row.created_at || null,
  };
}

function mapEscalaFromRemote(row) {
  if (!row) return null;
  const statusRaw = String(row.status || 'pendente').trim().toLowerCase();
  return {
    id: row.id ? String(row.id) : '',
    data_culto: row.data_culto ? String(row.data_culto).slice(0, 10) : '',
    horario: String(row.horario || '').trim(),
    evento_nome: String(row.evento_nome || '').trim(),
    ministerio:
      String(row.ministerio || '').trim() === 'Infantil'
        ? 'Ministério Kids'
        : String(row.ministerio || 'Louvor').trim(),
    voluntario_nome: String(row.voluntario_nome || '').trim(),
    voluntario_id: sanitizeUuidOrNull(row.voluntario_id),
    status: ['confirmado', 'pendente', 'trocado'].includes(statusRaw) ? statusRaw : 'pendente',
    criado_por: sanitizeUuidOrNull(row.criado_por),
    created_at: row.created_at || null,
  };
}

function mapSimulacaoFromRemote(row) {
  return {
    id: row.id,
    name: row.nome ?? row.name ?? 'Cenário',
    months: Number(row.meses ?? row.months ?? 6),
    startingBalance: Number(row.saldo_inicial ?? row.starting_balance ?? 0),
    sources: row.fontes ?? row.sources ?? {},
    fixedExpenses: Number(row.gastos_fixos ?? row.fixed_expenses ?? 0),
    flexibleExpenses: Number(row.gastos_flexiveis ?? row.flexible_expenses ?? 0),
  };
}

function isSafeMediaUrl(url) {
  const clean = String(url || '').trim();
  if (!clean) return false;
  if (clean.startsWith('/') && !clean.startsWith('//')) return true;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function mapCarrosselFromRemote(row) {
  const rawType = String(row.tipo ?? row.type ?? 'imagem')
    .trim()
    .toLowerCase();
  const rawUrl = String(row.url ?? row.midia_url ?? row.media_url ?? '').trim();
  return {
    id: String(row.id),
    type: rawType === 'video' ? 'video' : 'imagem',
    title: String(row.titulo ?? row.title ?? '').trim(),
    subtitle: String(row.subtitulo ?? row.subtitle ?? '').trim(),
    url: isSafeMediaUrl(rawUrl) ? rawUrl : '',
    storagePath: String(row.storage_path ?? row.storagePath ?? '').trim(),
    order: Number.isFinite(Number(row.ordem ?? row.order)) ? Number(row.ordem ?? row.order) : 1,
    active: (row.ativo ?? row.active) !== false,
    createdAt: row.created_at ? String(row.created_at) : '',
  };
}

function mapRoteiroFromRemote(row) {
  const rawSector = row.setor_alvo ?? row.target_sector ?? null;
  const targetSector = SECTORS.includes(rawSector) ? rawSector : null;
  const weekDate = row.semana_referencia ? String(row.semana_referencia).slice(0, 10) : '';
  const safeBase = String(row.titulo || 'roteiro')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return {
    id: String(row.id),
    title: String(row.titulo ?? row.title ?? 'Roteiro da semana'),
    weekDate,
    storagePath: String(row.storage_path ?? ''),
    targetSector,
    fileName: row.arquivo_nome || `${safeBase || 'roteiro'}-${weekDate || 'semana'}.pdf`,
    createdAt: row.created_at ? String(row.created_at) : '',
  };
}

/* -------------------------------------------------------------------------- */
/* Leitura consolidada respeitando papel/escopo                               */
/* -------------------------------------------------------------------------- */

/**
 * Carrega o snapshot remoto das tabelas permitidas pelo RLS e papel atual.
 * Qualquer tabela bloqueada/indisponível é registrada em `errors` sem quebrar a tela.
 * @param {{ baseRole?: string, sector?: string | null }} scope
 */
export async function loadRemoteSnapshot(scope = {}) {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, patch: null, errors: ['Cliente Supabase indisponível.'] };

  const baseRole = normalizeRoleId(scope.baseRole || 'visitante');
  const level = getRoleLevel(baseRole);
  const sector = baseRole === 'supervisor' && SECTORS.includes(scope.sector) ? scope.sector : null;

  const patch = {};
  const errors = [];

  const safeQuery = async (table, builder, mapper) => {
    try {
      const { data, error } = await builder;
      if (error) {
        errors.push(`${table}: ${error.message}`);
        return null;
      }
      return Array.isArray(data) ? data.map(mapper) : mapper(data);
    } catch (err) {
      errors.push(`${table}: ${err instanceof Error ? err.message : 'erro'}`);
      return null;
    }
  };

  // config_sistema (público/autenticado)
  const cfgRows = await safeQuery('config_sistema', client.from('config_sistema').select('*').limit(1), (r) => r);
  if (cfgRows && cfgRows[0]) {
    patch.church = {
      pixKey: cfgRows[0].chave_pix ?? cfgRows[0].pix_key,
      pixKeyType: cfgRows[0].tipo_chave_pix ?? cfgRows[0].pix_key_type,
      pixHolder: cfgRows[0].titular_pix ?? cfgRows[0].pix_holder,
      pixBank: cfgRows[0].banco_pix ?? cfgRows[0].pix_bank,
      logoDataUrl: cfgRows[0].logo_url ?? null,
      bannerVideoUrl: cfgRows[0].banner_video_url ?? cfgRows[0].banner_url ?? '',
    };
    patch.inspireSchoolYoutubeUrl = cfgRows[0].inspire_youtube_url ?? '';
  }

  // carrossel_midias (público/autenticado, ordenado por ordem)
  const carrossel = await safeQuery(
    'carrossel_midias',
    client.from('carrossel_midias').select('*').order('ordem', { ascending: true }),
    mapCarrosselFromRemote
  );
  if (carrossel) patch.carouselMedia = carrossel.filter((item) => item && item.url);

  // celulas (filtradas por setor_designado quando supervisor ou setor/celula quando lider)
  let celulasQuery = client.from('celulas').select('*');
  if (sector) {
    celulasQuery = celulasQuery.eq('setor', sector);
  }
  if (scope?.baseRole === 'lider' && isUuid(scope?.cellId)) {
    celulasQuery = celulasQuery.eq('id', String(scope.cellId).trim());
  }
  const celulas = await safeQuery('celulas', celulasQuery, mapCelulaFromRemote);
  if (celulas) {
    patch.cells = celulas.filter(
      (c) => c && !String(c.id || '').trim().toLowerCase().startsWith('cel_')
    );
  }

  // roteiros_celulas (oculto para visitante e membro; filtrado por setor para lider/supervisor)
  if (level >= getRoleLevel('lider')) {
    let roteirosQuery = client
      .from('roteiros_celulas')
      .select('*')
      .order('semana_referencia', { ascending: false });
    if ((baseRole === 'lider' || baseRole === 'supervisor') && SECTORS.includes(scope.sector)) {
      roteirosQuery = roteirosQuery.or(`setor_alvo.is.null,setor_alvo.eq.${scope.sector}`);
    }
    const roteiros = await safeQuery('roteiros_celulas', roteirosQuery, mapRoteiroFromRemote);
    if (roteiros) patch.cellGuides = roteiros;

    try {
      let checkinsQuery = client
        .from('celula_checkins')
        .select('*')
        .order('data_encontro', { ascending: false })
        .limit(100);
      if (baseRole === 'lider' && isUuid(scope?.cellId)) {
        checkinsQuery = checkinsQuery.eq('celula_id', String(scope.cellId).trim());
      }
      const { data: checkinRows, error: checkinErr } = await checkinsQuery;
      if (!checkinErr && Array.isArray(checkinRows)) {
        patch.cellCheckins = checkinRows.map(mapCheckinFromRemote).filter(Boolean);
      }
    } catch {
      // tabela opcional celula_checkins ainda pode não existir no projeto
    }
  }

  // eventos (com fallback para atividades caso a tabela legada seja usada)
  let atividades = await safeQuery('eventos', client.from('eventos').select('*'), mapAtividadeFromRemote);
  if (!atividades) {
    atividades = await safeQuery('atividades', client.from('atividades').select('*'), mapAtividadeFromRemote);
  }
  if (atividades) patch.activities = atividades;

  // inspire_school_aulas (liberado a partir de membro via cascata)
  if (level >= getRoleLevel('membro')) {
    const aulas = await safeQuery(
      'inspire_school_aulas',
      client.from('inspire_school_aulas').select('*'),
      mapAulaFromRemote
    );
    if (aulas) patch.inspireTracks = aulas;
  }

  // Financeiro (somente financeiro, pastor ou desenvolvedor)
  if (level >= getRoleLevel('financeiro')) {
    const fontes = await safeQuery(
      'fontes_renda',
      client.from('fontes_renda').select('*'),
      (r) => r.nome ?? r.name
    );
    if (fontes) patch.financeSources = fontes.filter(Boolean);

    const cats = await safeQuery(
      'categorias_gasto',
      client.from('categorias_gasto').select('*'),
      (r) => r.nome ?? r.name
    );
    if (cats) patch.expenseCategories = cats.filter(Boolean);

    const lancamentos = await safeQuery(
      'lancamentos_financeiros',
      client.from('lancamentos_financeiros').select('*'),
      mapLancamentoFromRemote
    );
    if (lancamentos) patch.financeTransactions = lancamentos;

    try {
      const { data: fechData, error: fechErr } = await client
        .from('fechamentos_financeiros')
        .select('*')
        .order('mes_referencia', { ascending: false });
      if (!fechErr && Array.isArray(fechData)) {
        patch.financeClosings = fechData.map(mapFechamentoFromRemote).filter(Boolean);
      }
    } catch {
      // Tabela opcional ainda não criada no Supabase
    }

    const simulacoes = await safeQuery(
      'simulacoes_financeiras',
      client.from('simulacoes_financeiras').select('*'),
      mapSimulacaoFromRemote
    );
    if (simulacoes) patch.financeScenarios = simulacoes;

    const solicitacoes = await safeQuery(
      'solicitacoes_membro',
      client.from('solicitacoes_membro').select('*'),
      mapSolicitacaoFromRemote
    );
    if (solicitacoes) patch.membershipRequests = solicitacoes;
  }

  // escalas_ministerios (membros autenticados em diante)
  if (level >= getRoleLevel('membro')) {
    try {
      const { data: escData, error: escErr } = await client
        .from('escalas_ministerios')
        .select('*')
        .order('data_culto', { ascending: true });
      if (!escErr && Array.isArray(escData)) {
        patch.ministrySchedules = escData.map(mapEscalaFromRemote).filter(Boolean);
      }
    } catch {
      // Tabela opcional ainda não criada no Supabase
    }
  }

  // perfis_acesso e atas_assembleia (pastor e desenvolvedor)
  if (level >= getRoleLevel('pastor')) {
    const perfis = await safeQuery(
      'perfis_acesso',
      client.from('perfis_acesso').select('*'),
      mapPerfilRow
    );
    if (perfis) patch.emailPermissions = perfis.filter(Boolean);

    try {
      const { data: atasData, error: atasErr } = await client
        .from('atas_assembleia')
        .select('*')
        .order('data_reuniao', { ascending: false });
      if (!atasErr && Array.isArray(atasData)) {
        patch.governanceDocs = atasData.map(mapGovernanceDocFromRemote).filter(Boolean);
      }
    } catch {
      // Tabela opcional ainda não criada no Supabase
    }
  }

  const allFailedNetwork = errors.length > 0 && Object.keys(patch).length === 0 && errors.every(isNetworkError);
  lastSyncInfo = {
    ...lastSyncInfo,
    offline: allFailedNetwork,
    lastSyncedAt:
      Object.keys(patch).length > 0
        ? new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : lastSyncInfo.lastSyncedAt,
    lastError: errors.length > 0 ? errors[0] : null,
  };

  return { ok: errors.length === 0 || Object.keys(patch).length > 0, offline: allFailedNetwork, patch, errors };
}

/* -------------------------------------------------------------------------- */
/* Operações CRUD nas tabelas reais                                           */
/* -------------------------------------------------------------------------- */

export async function upsertPerfilAcesso(perfil, activeBaseRole) {
  if (activeBaseRole && !['pastor', 'desenvolvedor'].includes(normalizeRoleId(activeBaseRole))) {
    return { ok: false, error: 'Apenas Pastores e Desenvolvedores podem gerenciar perfis de acesso.' };
  }
  const role_base = normalizeRoleId(perfil.baseRole ?? perfil.role_base);
  const rawSector = String(perfil.sector ?? perfil.setor_designado ?? '').trim();
  const rawCellId = String(perfil.cellId ?? perfil.celula_designada_id ?? '').trim();
  const ativo = perfil.ativo !== false;
  const status_aprovacao = normalizeApprovalStatus(
    perfil.status_aprovacao ?? perfil.approvalStatus,
    ativo
  );
  if (status_aprovacao === 'aprovado' && role_base === 'supervisor' && !SECTORS.includes(rawSector)) {
    return { ok: false, error: 'Setor designado obrigatório para Supervisor (Azul, Verde ou Vermelho).' };
  }
  if (status_aprovacao === 'aprovado' && role_base === 'lider') {
    if (!SECTORS.includes(rawSector)) {
      return { ok: false, error: 'Setor designado obrigatório para Líder (Azul, Verde ou Vermelho).' };
    }
    if (!rawCellId) {
      return { ok: false, error: 'Célula designada obrigatória para Líder.' };
    }
  }
  const email = String(perfil.email || '').trim().toLowerCase();
  const payload = {
    email,
    role_base,
    setor_designado: role_base === 'supervisor' || role_base === 'lider' ? (rawSector || null) : null,
    celula_designada_id: role_base === 'lider' ? (rawCellId || null) : null,
    ativo: status_aprovacao === 'aprovado' ? ativo : false,
    status_aprovacao,
  };
  if (perfil.nome !== undefined && String(perfil.nome).trim() !== '') {
    payload.nome = String(perfil.nome).trim();
  }
  if (perfil.user_id && isUuid(perfil.user_id)) {
    payload.user_id = String(perfil.user_id).trim();
  }
  if (perfil.id && isUuid(perfil.id)) {
    payload.id = String(perfil.id).trim();
  }
  const shouldSendRecusadoEm =
    perfil.recusado_em !== undefined && !missingRecusadoEmTables.has('perfis_acesso');
  if (shouldSendRecusadoEm) {
    payload.recusado_em = perfil.recusado_em || null;
  }
  const cleanPayload = sanitizeUuidFields(payload, ['id', 'user_id']);
  if (!email) {
    return { ok: false, error: 'E-mail inválido para salvar perfil.' };
  }
  const res = await safeWrite(
    'perfis_acesso',
    (client) => client.from('perfis_acesso').upsert(cleanPayload, { onConflict: 'email' }),
    { table: 'perfis_acesso', action: 'upsert', payload: cleanPayload, options: { onConflict: 'email' }, key: email }
  );
  if (!res.ok && shouldSendRecusadoEm && isMissingColumnError(res.error, 'recusado_em')) {
    missingRecusadoEmTables.add('perfis_acesso');
    const fallbackPayload = { ...cleanPayload };
    delete fallbackPayload.recusado_em;
    return safeWrite(
      'perfis_acesso',
      (client) => client.from('perfis_acesso').upsert(fallbackPayload, { onConflict: 'email' }),
      { table: 'perfis_acesso', action: 'upsert', payload: fallbackPayload, options: { onConflict: 'email' }, key: email }
    );
  }
  return res;
}

/**
 * Executa UPDATE explícito em `perfis_acesso` por `id` (UUID), `user_id` (UUID) ou `email`.
 * Retorna o erro real do Supabase ou erro explícito caso nenhuma linha seja atualizada (ex.: RLS).
 */
export async function updatePerfilAcesso(perfil, activeBaseRole) {
  if (activeBaseRole && !['pastor', 'desenvolvedor'].includes(normalizeRoleId(activeBaseRole))) {
    return { ok: false, error: 'Apenas Pastores e Desenvolvedores podem gerenciar perfis de acesso.' };
  }
  const role_base = normalizeRoleId(perfil?.baseRole ?? perfil?.role_base);
  const rawSector = String(perfil?.sector ?? perfil?.setor_designado ?? '').trim();
  const rawCellId = String(perfil?.cellId ?? perfil?.celula_designada_id ?? '').trim();
  const ativo = perfil?.ativo !== false;
  const status_aprovacao = normalizeApprovalStatus(
    perfil?.status_aprovacao ?? perfil?.approvalStatus,
    ativo
  );
  if (status_aprovacao === 'aprovado' && role_base === 'supervisor' && !SECTORS.includes(rawSector)) {
    return { ok: false, error: 'Setor designado obrigatório para Supervisor (Azul, Verde ou Vermelho).' };
  }
  if (status_aprovacao === 'aprovado' && role_base === 'lider') {
    if (!SECTORS.includes(rawSector)) {
      return { ok: false, error: 'Setor designado obrigatório para Líder (Azul, Verde ou Vermelho).' };
    }
    if (!rawCellId) {
      return { ok: false, error: 'Célula designada obrigatória para Líder.' };
    }
  }

  const cleanId = String(perfil?.id || '').trim();
  const cleanUserId = String(perfil?.user_id || '').trim();
  const email = String(perfil?.email || '').trim().toLowerCase();

  let matchColumn = '';
  let matchValue = '';
  if (isUuid(cleanId)) {
    matchColumn = 'id';
    matchValue = cleanId;
  } else if (isUuid(cleanUserId)) {
    matchColumn = 'user_id';
    matchValue = cleanUserId;
  } else if (email) {
    matchColumn = 'email';
    matchValue = email;
  } else {
    return { ok: false, error: 'Identificador inválido para atualizar o perfil em perfis_acesso.' };
  }

  const payload = {
    status_aprovacao,
    ativo: status_aprovacao === 'aprovado' ? ativo : false,
    role_base,
    setor_designado: role_base === 'supervisor' || role_base === 'lider' ? rawSector || null : null,
    celula_designada_id: role_base === 'lider' ? sanitizeUuidOrNull(rawCellId) : null,
  };
  if (perfil?.nome !== undefined) {
    const trimmedName = String(perfil.nome || '').trim();
    if (trimmedName) payload.nome = trimmedName;
  }
  if (perfil?.estagio_membro !== undefined) {
    payload.estagio_membro = String(perfil.estagio_membro || '').trim() || null;
  }
  if (perfil?.data_nascimento !== undefined) {
    const d = String(perfil.data_nascimento || '').trim();
    payload.data_nascimento = d || null;
  }
  if (perfil?.data_batismo !== undefined) {
    const d = String(perfil.data_batismo || '').trim();
    payload.data_batismo = d || null;
  }
  if (perfil?.tipo_entrada !== undefined) {
    payload.tipo_entrada = String(perfil.tipo_entrada || '').trim() || null;
  }
  if (perfil?.observacoes_pastorais !== undefined) {
    payload.observacoes_pastorais = String(perfil.observacoes_pastorais ?? '').trim() || null;
  }
  const shouldSendRecusadoEm =
    status_aprovacao === 'recusado' &&
    perfil?.recusado_em !== undefined &&
    !missingRecusadoEmTables.has('perfis_acesso');
  if (shouldSendRecusadoEm) {
    payload.recusado_em = perfil.recusado_em || null;
  }

  const cleanPayload = sanitizeUuidFields(payload, ['id', 'user_id']);
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, offline: true, error: 'Sem conexão com o Supabase. Tente novamente.' };
  }

  const runUpdate = async (dataToSend) => {
    const sanitized = sanitizeUuidFields(dataToSend, ['id', 'user_id']);
    let query = client.from('perfis_acesso').update(sanitized);
    query =
      matchColumn === 'email'
        ? query.ilike('email', matchValue)
        : query.eq(matchColumn, matchValue);
    return query.select();
  };

  try {
    let { data, error } = await runUpdate(cleanPayload);
    if (error && shouldSendRecusadoEm && isMissingColumnError(error.message, 'recusado_em')) {
      missingRecusadoEmTables.add('perfis_acesso');
      const fallbackPayload = { ...payload };
      delete fallbackPayload.recusado_em;
      ({ data, error } = await runUpdate(fallbackPayload));
    }
    if (error) {
      const offline = isNetworkError(error.message);
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: error.message };
      return { ok: false, offline, error: error.message };
    }
    if (!Array.isArray(data) || data.length === 0) {
      const msg = 'Nenhuma linha foi atualizada no Supabase (verifique o ID ou permissão RLS)';
      lastSyncInfo = { ...lastSyncInfo, offline: false, lastError: msg };
      return { ok: false, offline: false, error: msg };
    }
    const updatedRow = mapPerfilRow(data[0]);
    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: null,
      lastSyncedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
    return { ok: true, offline: false, row: updatedRow };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao atualizar perfil no Supabase.';
    const offline = isNetworkError(msg);
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: msg };
    return { ok: false, offline, error: msg };
  }
}

export async function deletePerfilAcesso(idOrEmail) {
  const raw = String(idOrEmail || '').trim();
  const isEmail = raw.includes('@');
  if (!isEmail && !isUuid(raw)) {
    return { ok: true, localOnly: true };
  }
  const matchColumn = isEmail ? 'email' : 'id';
  const matchValue = isEmail ? raw.toLowerCase() : raw;
  return safeWrite(
    'perfis_acesso',
    (client) => client.from('perfis_acesso').delete().eq(matchColumn, matchValue),
    { table: 'perfis_acesso', action: 'delete', matchColumn, matchValue, key: matchValue }
  );
}

export async function upsertCelula(cell) {
  const [mapped] = mapCellsForRemote([cell]);
  const row = sanitizeUuidFields(mapped, ['id', 'user_id']);
  const hasUuidId = isUuid(row.id);
  const queueKey = hasUuidId ? row.id : `${row.nome || 'celula'}-${Date.now()}`;
  const client = await getSupabaseClient();
  if (!client) {
    enqueueOfflineWrite({
      table: 'celulas',
      action: hasUuidId ? 'upsert' : 'insert',
      payload: row,
      key: queueKey,
    });
    return { ok: false, offline: true, queued: true, error: 'Offline.' };
  }
  try {
    const runSave = (dataToSend) =>
      hasUuidId
        ? client.from('celulas').upsert(dataToSend).select().single()
        : client.from('celulas').insert(dataToSend).select().single();
    let { data, error } = await runSave(row);
    if (error && isMissingColumnError(error.message, 'lider_em_treinamento')) {
      const fallbackRow = { ...row };
      delete fallbackRow.lider_em_treinamento;
      ({ data, error } = await runSave(fallbackRow));
    }
    if (error) {
      const offline = isNetworkError(error.message);
      if (offline) {
        enqueueOfflineWrite({
          table: 'celulas',
          action: hasUuidId ? 'upsert' : 'insert',
          payload: row,
          key: queueKey,
        });
      }
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: error.message };
      return { ok: false, offline, queued: offline, error: error.message };
    }
    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: null,
      lastSyncedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
    return { ok: true, offline: false, row: data ? mapCelulaFromRemote(data) : null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao salvar célula.';
    const offline = isNetworkError(msg);
    if (offline) {
      enqueueOfflineWrite({
        table: 'celulas',
        action: hasUuidId ? 'upsert' : 'insert',
        payload: row,
        key: queueKey,
      });
    }
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: msg };
    return { ok: false, offline, queued: offline, error: msg };
  }
}

export async function insertCelulaCheckin(checkin) {
  const cleanCellId = sanitizeUuidOrNull(checkin?.celula_id ?? checkin?.celulaId);
  if (!cleanCellId) {
    return {
      ok: false,
      error: 'Esta célula ainda não possui UUID válido no Supabase. Sincronize as células primeiro.',
    };
  }
  const rawOferta = checkin?.oferta;
  const oferta =
    rawOferta === '' || rawOferta === null || rawOferta === undefined
      ? null
      : Number.isFinite(Number(rawOferta))
        ? Number(rawOferta)
        : null;
  const payload = {
    celula_id: cleanCellId,
    data_encontro:
      String(checkin?.data_encontro ?? checkin?.dataEncontro ?? '').trim() ||
      new Date().toISOString().slice(0, 10),
    presentes: Math.max(0, Number(checkin?.presentes || 0)),
    visitantes: Math.max(0, Number(checkin?.visitantes || 0)),
    oferta,
    pedido_oracao: String(checkin?.pedido_oracao ?? checkin?.pedidoOracao ?? '').trim() || null,
  };
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, offline: true, error: 'Sem conexão com o Supabase. Tente novamente.' };
  }
  try {
    const { data, error } = await client.from('celula_checkins').insert(payload).select();
    if (error) {
      const offline = isNetworkError(error.message);
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: error.message };
      return { ok: false, offline, error: error.message };
    }
    if (!Array.isArray(data) || data.length === 0) {
      const msg = 'Nenhum check-in foi salvo no Supabase (verifique permissões RLS).';
      lastSyncInfo = { ...lastSyncInfo, offline: false, lastError: msg };
      return { ok: false, offline: false, error: msg };
    }
    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: null,
      lastSyncedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
    return { ok: true, offline: false, row: mapCheckinFromRemote(data[0]) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao registrar check-in.';
    const offline = isNetworkError(msg);
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: msg };
    return { ok: false, offline, error: msg };
  }
}

export async function deleteCelula(id) {
  const cleanId = String(id || '').trim();
  if (!isUuid(cleanId)) {
    return { ok: true, localOnly: true };
  }
  return safeWrite(
    'celulas',
    (client) => client.from('celulas').delete().eq('id', cleanId),
    { table: 'celulas', action: 'delete', matchColumn: 'id', matchValue: cleanId, key: cleanId }
  );
}

export async function upsertEvento(act, activeBaseRole) {
  if (activeBaseRole && !['pastor', 'desenvolvedor'].includes(normalizeRoleId(activeBaseRole))) {
    return { ok: false, error: 'Apenas Pastores e Desenvolvedores podem criar ou editar eventos.' };
  }
  const payload = mapAtividadeToRemote(act);
  return safeWrite(
    'eventos',
    (client) => client.from('eventos').upsert(payload),
    { table: 'eventos', action: 'upsert', payload, key: payload.id }
  );
}

export async function deleteEvento(id, activeBaseRole) {
  if (activeBaseRole && !['pastor', 'desenvolvedor'].includes(normalizeRoleId(activeBaseRole))) {
    return { ok: false, error: 'Apenas Pastores e Desenvolvedores podem remover eventos.' };
  }
  return safeWrite(
    'eventos',
    (client) => client.from('eventos').delete().eq('id', id),
    { table: 'eventos', action: 'delete', matchColumn: 'id', matchValue: id, key: id }
  );
}

export const upsertAtividade = upsertEvento;
export const deleteAtividade = deleteEvento;

export async function upsertInspireAula(aula) {
  const payload = {
    id: aula.id,
    titulo: aula.title,
    resumo: aula.summary || '',
    youtube_url: aula.youtubeUrl || '',
    capa_url: aula.coverUrl || '',
    ordem: Number(aula.ordem || 0),
  };
  return safeWrite(
    'inspire_school_aulas',
    (client) => client.from('inspire_school_aulas').upsert(payload),
    { table: 'inspire_school_aulas', action: 'upsert', payload, key: payload.id }
  );
}

export async function deleteInspireAula(id) {
  return safeWrite(
    'inspire_school_aulas',
    (client) => client.from('inspire_school_aulas').delete().eq('id', id),
    { table: 'inspire_school_aulas', action: 'delete', matchColumn: 'id', matchValue: id, key: id }
  );
}

export async function insertSolicitacaoMembro(req) {
  const hasUuidId = isUuid(req?.id);
  const payload = {
    ...(hasUuidId ? { id: String(req.id).trim() } : {}),
    nome_completo: String(req?.fullName || '').trim(),
    telefone: String(req?.phone || '').trim(),
    email: String(req?.email || '').trim().toLowerCase() || null,
    motivo: req?.reason || '',
    igreja_origem: String(req?.originChurch || '').trim() || null,
    celula_interesse: String(req?.cellInterest || '').trim() || null,
    observacoes: String(req?.notes || '').trim() || null,
    status: req?.status || 'pendente',
  };
  const queueKey = hasUuidId ? payload.id : `${payload.email || payload.nome_completo}-${Date.now()}`;
  const client = await getSupabaseClient();
  if (!client) {
    enqueueOfflineWrite({ table: 'solicitacoes_membro', action: 'insert', payload, key: queueKey });
    return { ok: false, offline: true, queued: true, error: 'Offline.' };
  }
  try {
    const { data, error } = await client
      .from('solicitacoes_membro')
      .insert(payload)
      .select('*')
      .maybeSingle();
    if (error) {
      const offline = isNetworkError(error.message);
      if (offline) {
        enqueueOfflineWrite({ table: 'solicitacoes_membro', action: 'insert', payload, key: queueKey });
      }
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: error.message };
      return { ok: false, offline, queued: offline, error: error.message };
    }
    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: null,
      lastSyncedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
    return { ok: true, offline: false, row: data || null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao enviar solicitação.';
    const offline = isNetworkError(msg);
    if (offline) {
      enqueueOfflineWrite({ table: 'solicitacoes_membro', action: 'insert', payload, key: queueKey });
    }
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: msg };
    return { ok: false, offline, queued: offline, error: msg };
  }
}

export async function updateSolicitacaoMembro(id, patch) {
  const cleanId = String(id || '').trim();
  // Nunca envia IDs locais/mockados (ex.: mem_01) para coluna UUID no Supabase
  if (!isUuid(cleanId)) {
    return { ok: true, localOnly: true };
  }
  const payload = {
    status: patch.status,
    parecer: patch.decisionNote || '',
  };
  const shouldSendRecusadoEm =
    patch.recusado_em !== undefined && !missingRecusadoEmTables.has('solicitacoes_membro');
  if (shouldSendRecusadoEm) {
    payload.recusado_em = patch.recusado_em || null;
  }
  const res = await safeWrite(
    'solicitacoes_membro',
    (client) => client.from('solicitacoes_membro').update(payload).eq('id', cleanId),
    { table: 'solicitacoes_membro', action: 'update', payload, matchColumn: 'id', matchValue: cleanId, key: cleanId }
  );
  if (!res.ok && shouldSendRecusadoEm && isMissingColumnError(res.error, 'recusado_em')) {
    missingRecusadoEmTables.add('solicitacoes_membro');
    const fallbackPayload = { ...payload };
    delete fallbackPayload.recusado_em;
    return safeWrite(
      'solicitacoes_membro',
      (client) => client.from('solicitacoes_membro').update(fallbackPayload).eq('id', cleanId),
      { table: 'solicitacoes_membro', action: 'update', payload: fallbackPayload, matchColumn: 'id', matchValue: cleanId, key: cleanId }
    );
  }
  return res;
}

export async function insertFonteRenda(nome) {
  return safeWrite(
    'fontes_renda',
    (client) => client.from('fontes_renda').insert({ nome }),
    { table: 'fontes_renda', action: 'insert', payload: { nome }, key: nome }
  );
}

export async function deleteFonteRenda(nome) {
  return safeWrite(
    'fontes_renda',
    (client) => client.from('fontes_renda').delete().eq('nome', nome),
    { table: 'fontes_renda', action: 'delete', matchColumn: 'nome', matchValue: nome, key: nome }
  );
}

export async function insertCategoriaGasto(nome) {
  return safeWrite(
    'categorias_gasto',
    (client) => client.from('categorias_gasto').insert({ nome }),
    { table: 'categorias_gasto', action: 'insert', payload: { nome }, key: nome }
  );
}

export async function deleteCategoriaGasto(nome) {
  return safeWrite(
    'categorias_gasto',
    (client) => client.from('categorias_gasto').delete().eq('nome', nome),
    { table: 'categorias_gasto', action: 'delete', matchColumn: 'nome', matchValue: nome, key: nome }
  );
}

export async function upsertLancamentoFinanceiro(tx) {
  const centroCusto = String(tx.centroCusto ?? tx.centro_custo ?? '').trim() || 'Geral (Caixa Livre)';
  const comprovanteUrl = String(tx.comprovanteUrl ?? tx.comprovante_url ?? '').trim() || null;
  const basePayload = {
    id: tx.id,
    tipo: tx.type,
    data: tx.date,
    categoria: tx.category,
    forma_pagamento: tx.paymentMethod || null,
    natureza_gasto: tx.type === 'saida' ? tx.costType || 'flexivel' : null,
    descricao: tx.description,
    valor: Number(tx.amount || 0),
    nota_fiscal_path: tx.receipt?.storagePath || null,
    nota_fiscal_nome: tx.receipt?.fileName || null,
  };
  const payload = {
    ...basePayload,
    centro_custo: centroCusto,
    comprovante_url: comprovanteUrl,
  };
  return safeWrite(
    'lancamentos_financeiros',
    async (client) => {
      const res = await client.from('lancamentos_financeiros').upsert(payload);
      if (
        res.error &&
        /centro_custo|comprovante_url/i.test(String(res.error.message || ''))
      ) {
        return client.from('lancamentos_financeiros').upsert(basePayload);
      }
      return res;
    },
    { table: 'lancamentos_financeiros', action: 'upsert', payload: basePayload, key: payload.id }
  );
}

export async function upsertFechamentoFinanceiro(snapshot) {
  const mesReferencia = String(snapshot?.mes_referencia || '').trim().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(mesReferencia)) {
    return { ok: false, error: 'Mês de referência inválido (use YYYY-MM).' };
  }
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, offline: true, error: 'Sem conexão com o Supabase. Tente novamente.' };
  }
  const payload = {
    mes_referencia: mesReferencia,
    saldo_anterior: Number(snapshot?.saldo_anterior || 0),
    total_entradas: Number(snapshot?.total_entradas || 0),
    total_saidas: Number(snapshot?.total_saidas || 0),
    saldo_final: Number(snapshot?.saldo_final || 0),
    resumo_centros_custo: Array.isArray(snapshot?.resumo_centros_custo)
      ? snapshot.resumo_centros_custo
      : [],
    fechado_por: sanitizeUuidOrNull(snapshot?.fechado_por),
    fechado_em: new Date().toISOString(),
  };
  try {
    const { data, error } = await client
      .from('fechamentos_financeiros')
      .upsert(payload, { onConflict: 'mes_referencia' })
      .select();
    if (error) {
      const offline = isNetworkError(error.message);
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: error.message };
      return { ok: false, offline, error: error.message };
    }
    if (!Array.isArray(data) || data.length === 0) {
      const msg = 'Nenhum fechamento foi gravado no Supabase (verifique permissões RLS).';
      lastSyncInfo = { ...lastSyncInfo, offline: false, lastError: msg };
      return { ok: false, offline: false, error: msg };
    }
    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: '',
      lastSyncAt: new Date().toISOString(),
    };
    return { ok: true, row: mapFechamentoFromRemote(data[0]) };
  } catch (err) {
    const msg = err?.message || 'Erro ao registrar fechamento mensal.';
    const offline = isNetworkError(msg);
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: msg };
    return { ok: false, offline, error: msg };
  }
}

export async function deleteLancamentoFinanceiro(id) {
  return safeWrite(
    'lancamentos_financeiros',
    (client) => client.from('lancamentos_financeiros').delete().eq('id', id),
    { table: 'lancamentos_financeiros', action: 'delete', matchColumn: 'id', matchValue: id, key: id }
  );
}

export async function upsertSimulacaoFinanceira(scen) {
  const payload = {
    id: scen.id,
    nome: scen.name,
    meses: Number(scen.months || 6),
    saldo_inicial: Number(scen.startingBalance || 0),
    fontes: scen.sources || {},
    gastos_fixos: Number(scen.fixedExpenses || 0),
    gastos_flexiveis: Number(scen.flexibleExpenses || 0),
  };
  return safeWrite(
    'simulacoes_financeiras',
    (client) => client.from('simulacoes_financeiras').upsert(payload),
    { table: 'simulacoes_financeiras', action: 'upsert', payload, key: payload.id }
  );
}

export async function deleteSimulacaoFinanceira(id) {
  return safeWrite(
    'simulacoes_financeiras',
    (client) => client.from('simulacoes_financeiras').delete().eq('id', id),
    { table: 'simulacoes_financeiras', action: 'delete', matchColumn: 'id', matchValue: id, key: id }
  );
}

export async function saveConfigSistema(church, inspireYoutubeUrl = '') {
  const payload = {
    id: 'principal',
    chave_pix: church.pixKey,
    tipo_chave_pix: church.pixKeyType,
    titular_pix: church.pixHolder,
    banco_pix: church.pixBank,
    logo_url: church.logoDataUrl && !String(church.logoDataUrl).startsWith('data:') ? church.logoDataUrl : null,
    banner_video_url: church.bannerVideoUrl || '',
    inspire_youtube_url: inspireYoutubeUrl || '',
  };
  return safeWrite(
    'config_sistema',
    (client) => client.from('config_sistema').upsert(payload),
    { table: 'config_sistema', action: 'upsert', payload, key: 'principal' }
  );
}

/* -------------------------------------------------------------------------- */
/* Supabase Storage: notas-fiscais-pdf (privado) e midias-ibve (público)      */
/* -------------------------------------------------------------------------- */

/**
 * Envia nota fiscal normalizada em PDF para o bucket privado `notas-fiscais-pdf`
 * exatamente no caminho `<ano>/<lancamento_id>.pdf`.
 * @param {Blob} pdfBlob
 * @param {string | number} year
 * @param {string} lancamentoId
 */
export async function uploadNotaFiscalPdf(pdfBlob, year, lancamentoId) {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, offline: true, error: 'Offline.' };
  const safeYear = String(year || new Date().getFullYear()).replace(/\D/g, '').slice(0, 4) || String(new Date().getFullYear());
  const safeId = String(lancamentoId || 'sem-id').replace(/[^a-zA-Z0-9_-]/g, '');
  const storagePath = `${safeYear}/${safeId}.pdf`;

  try {
    const { error } = await client.storage
      .from(STORAGE_BUCKETS.RECEIPTS_PRIVATE)
      .upload(storagePath, pdfBlob, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (error) {
      return { ok: false, offline: isNetworkError(error.message), error: error.message };
    }
    return { ok: true, storagePath, bucket: STORAGE_BUCKETS.RECEIPTS_PRIVATE };
  } catch (err) {
    const offline = isNetworkError(err);
    return { ok: false, offline, error: err instanceof Error ? err.message : 'Erro ao enviar PDF.' };
  }
}

/**
 * Gera URL assinada temporária para leitura do PDF no bucket privado `notas-fiscais-pdf`.
 * @param {string} storagePath
 * @param {number} [expiresInSeconds]
 */
export async function getNotaFiscalSignedUrl(storagePath, expiresInSeconds = 300) {
  const client = await getSupabaseClient();
  if (!client || !storagePath) return { ok: false, offline: !client, error: 'Offline.' };
  try {
    const { data, error } = await client.storage
      .from(STORAGE_BUCKETS.RECEIPTS_PRIVATE)
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error || !data?.signedUrl) {
      return {
        ok: false,
        offline: isNetworkError(error?.message),
        error: error?.message || 'Não foi possível gerar link assinado.',
      };
    }
    return { ok: true, signedUrl: data.signedUrl };
  } catch (err) {
    return {
      ok: false,
      offline: isNetworkError(err),
      error: err instanceof Error ? err.message : 'Erro ao abrir comprovante.',
    };
  }
}

/**
 * Envia logo, banner/vídeo paisagem ou capas para o bucket público `midias-ibve`.
 * Permitido apenas para o perfil `desenvolvedor` (e validado também pelas políticas do Storage).
 * @param {File | Blob} file
 * @param {'logos' | 'banners' | 'capas'} folder
 * @param {string} fileName
 * @param {string} activeBaseRole
 */
export async function uploadMidiaIbve(file, folder, fileName, activeBaseRole) {
  if (normalizeRoleId(activeBaseRole) !== 'desenvolvedor') {
    return { ok: false, error: 'Upload em midias-ibve permitido apenas para o perfil Desenvolvedor.' };
  }
  const client = await getSupabaseClient();
  if (!client) return { ok: false, offline: true, error: 'Offline.' };

  const safeFolder = ['logos', 'banners', 'capas'].includes(folder) ? folder : 'capas';
  const safeName = String(fileName || `midia-${Date.now()}`)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const storagePath = `${safeFolder}/${safeName}`;

  try {
    const { error } = await client.storage
      .from(STORAGE_BUCKETS.MEDIA_PUBLIC)
      .upload(storagePath, file, {
        contentType: file.type || undefined,
        upsert: true,
      });

    if (error) {
      return { ok: false, offline: isNetworkError(error.message), error: error.message };
    }

    const { data } = client.storage.from(STORAGE_BUCKETS.MEDIA_PUBLIC).getPublicUrl(storagePath);
    return {
      ok: true,
      storagePath,
      publicUrl: data?.publicUrl || '',
      bucket: STORAGE_BUCKETS.MEDIA_PUBLIC,
    };
  } catch (err) {
    return {
      ok: false,
      offline: isNetworkError(err),
      error: err instanceof Error ? err.message : 'Erro ao enviar mídia.',
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Roteiros de células: tabela `roteiros_celulas` + `roteiros-celulas-pdf`    */
/* -------------------------------------------------------------------------- */

/**
 * Envia o PDF do roteiro da semana para o bucket privado `roteiros-celulas-pdf`.
 * Permitido apenas para `pastor` e `desenvolvedor`.
 * @param {File | Blob} pdfFile
 * @param {string} weekDate
 * @param {string} roteiroId
 * @param {string} activeBaseRole
 */
export async function uploadRoteiroCelulaPdf(pdfFile, weekDate, roteiroId, activeBaseRole) {
  if (!['pastor', 'desenvolvedor'].includes(normalizeRoleId(activeBaseRole))) {
    return { ok: false, error: 'Apenas Pastores e Desenvolvedores podem publicar roteiros.' };
  }
  const client = await getSupabaseClient();
  if (!client) return { ok: false, offline: true, error: 'Offline.' };

  const safeYear =
    String(weekDate || new Date().getFullYear()).replace(/\D/g, '').slice(0, 4) ||
    String(new Date().getFullYear());
  const safeId = String(roteiroId || 'roteiro').replace(/[^a-zA-Z0-9_-]/g, '');
  const storagePath = `${safeYear}/${safeId}.pdf`;

  try {
    const { error } = await client.storage
      .from(STORAGE_BUCKETS.CELL_GUIDES_PRIVATE)
      .upload(storagePath, pdfFile, {
        contentType: 'application/pdf',
        upsert: true,
      });
    if (error) {
      return { ok: false, offline: isNetworkError(error.message), error: error.message };
    }
    return { ok: true, storagePath, bucket: STORAGE_BUCKETS.CELL_GUIDES_PRIVATE };
  } catch (err) {
    return {
      ok: false,
      offline: isNetworkError(err),
      error: err instanceof Error ? err.message : 'Erro ao enviar roteiro PDF.',
    };
  }
}

/**
 * Grava ou atualiza os metadados na tabela `roteiros_celulas`.
 * @param {{ id: string, title: string, weekDate: string, storagePath: string, targetSector?: string | null }} guide
 * @param {string} activeBaseRole
 */
export async function upsertRoteiroCelula(guide, activeBaseRole) {
  if (!['pastor', 'desenvolvedor'].includes(normalizeRoleId(activeBaseRole))) {
    return { ok: false, error: 'Apenas Pastores e Desenvolvedores podem salvar roteiros.' };
  }
  const hasUuidId = isUuid(guide.id);
  const storagePath = String(guide.storagePath || '').trim();
  const payload = {
    ...(hasUuidId ? { id: String(guide.id).trim() } : {}),
    titulo: guide.title,
    semana_referencia: guide.weekDate,
    storage_path: storagePath,
    setor_alvo: SECTORS.includes(guide.targetSector) ? guide.targetSector : null,
  };
  const queueKey = hasUuidId ? payload.id : storagePath || guide.title;

  const client = await getSupabaseClient();
  if (!client) {
    enqueueOfflineWrite({ table: 'roteiros_celulas', action: 'upsert', payload, key: queueKey });
    return { ok: false, offline: true, queued: true, error: 'Offline.' };
  }

  try {
    let queryResult;
    if (hasUuidId) {
      queryResult = await client
        .from('roteiros_celulas')
        .upsert(payload)
        .select('*')
        .maybeSingle();
    } else {
      let existingId = null;
      if (storagePath) {
        const lookup = await client
          .from('roteiros_celulas')
          .select('id')
          .eq('storage_path', storagePath)
          .limit(1);
        if (lookup?.error) {
          queryResult = lookup;
        } else if (isUuid(lookup?.data?.[0]?.id)) {
          existingId = lookup.data[0].id;
        }
      }
      if (!queryResult) {
        queryResult = existingId
          ? await client
              .from('roteiros_celulas')
              .update(payload)
              .eq('id', existingId)
              .select('*')
              .maybeSingle()
          : await client
              .from('roteiros_celulas')
              .insert(payload)
              .select('*')
              .maybeSingle();
      }
    }

    if (queryResult?.error) {
      const offline = isNetworkError(queryResult.error.message);
      if (offline) {
        enqueueOfflineWrite({ table: 'roteiros_celulas', action: 'upsert', payload, key: queueKey });
      }
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: queryResult.error.message };
      return { ok: false, offline, queued: offline, error: queryResult.error.message };
    }

    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: null,
      lastSyncedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
    return { ok: true, offline: false, row: queryResult?.data || null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao salvar roteiro.';
    const offline = isNetworkError(msg);
    if (offline) {
      enqueueOfflineWrite({ table: 'roteiros_celulas', action: 'upsert', payload, key: queueKey });
    }
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: msg };
    return { ok: false, offline, queued: offline, error: msg };
  }
}

/**
 * Remove o roteiro da tabela `roteiros_celulas` e tenta remover o PDF do bucket privado.
 * @param {string} id
 * @param {string} storagePath
 * @param {string} activeBaseRole
 */
export async function deleteRoteiroCelula(id, storagePath, activeBaseRole) {
  if (!['pastor', 'desenvolvedor'].includes(normalizeRoleId(activeBaseRole))) {
    return { ok: false, error: 'Apenas Pastores e Desenvolvedores podem excluir roteiros.' };
  }
  const cleanId = String(id || '').trim();
  const cleanPath = String(storagePath || '').trim();
  const hasUuidId = isUuid(cleanId);

  const client = await getSupabaseClient();
  if (client && cleanPath) {
    try {
      await client.storage.from(STORAGE_BUCKETS.CELL_GUIDES_PRIVATE).remove([cleanPath]);
    } catch {
      // Remoção do arquivo no bucket é best-effort caso RLS impeça ou esteja offline.
    }
  }

  if (!hasUuidId && !cleanPath) {
    return { ok: true, localOnly: true };
  }

  const matchColumn = hasUuidId ? 'id' : 'storage_path';
  const matchValue = hasUuidId ? cleanId : cleanPath;

  return safeWrite(
    'roteiros_celulas',
    (c) => c.from('roteiros_celulas').delete().eq(matchColumn, matchValue),
    { table: 'roteiros_celulas', action: 'delete', matchColumn, matchValue, key: matchValue }
  );
}

/**
 * Gera URL assinada temporária para abrir/baixar o PDF do bucket privado `roteiros-celulas-pdf`.
 * @param {string} storagePath
 * @param {number} [expiresInSeconds]
 */
export async function getRoteiroCelulaSignedUrl(storagePath, expiresInSeconds = 300) {
  const client = await getSupabaseClient();
  if (!client || !storagePath) return { ok: false, offline: !client, error: 'Offline.' };
  try {
    const { data, error } = await client.storage
      .from(STORAGE_BUCKETS.CELL_GUIDES_PRIVATE)
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error || !data?.signedUrl) {
      return {
        ok: false,
        offline: isNetworkError(error?.message),
        error: error?.message || 'Não foi possível gerar link assinado para o roteiro.',
      };
    }
    return { ok: true, signedUrl: data.signedUrl };
  } catch (err) {
    return {
      ok: false,
      offline: isNetworkError(err),
      error: err instanceof Error ? err.message : 'Erro ao abrir roteiro.',
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Carrossel de eventos semanais: `carrossel_midias` + `midias-ibve`          */
/* -------------------------------------------------------------------------- */

/**
 * Busca itens ativos de `carrossel_midias` para visitantes e carregamento inicial.
 */
export async function fetchCarrosselMidiasPublic() {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, items: null };
  try {
    const { data, error } = await client
      .from('carrossel_midias')
      .select('*')
      .eq('ativo', true)
      .order('ordem', { ascending: true });
    if (error) {
      return { ok: false, error: error.message, items: null };
    }
    const items = (Array.isArray(data) ? data : [])
      .map(mapCarrosselFromRemote)
      .filter((item) => item && item.url);
    return { ok: true, items };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erro ao carregar carrossel.',
      items: null,
    };
  }
}

/**
 * Grava ou atualiza item em `carrossel_midias` (exclusivo para `desenvolvedor`).
 * Nunca envia IDs locais provisórios para a coluna UUID `id`.
 * @param {{ id?: string, type: 'imagem' | 'video', title: string, subtitle?: string, url: string, storagePath?: string, order?: number, active?: boolean }} item
 * @param {string} activeBaseRole
 */
export async function upsertCarrosselMidia(item, activeBaseRole) {
  if (normalizeRoleId(activeBaseRole) !== 'desenvolvedor') {
    return { ok: false, error: 'Apenas o perfil Desenvolvedor gerencia as mídias do carrossel.' };
  }
  const cleanUrl = String(item?.url || '').trim();
  if (!isSafeMediaUrl(cleanUrl)) {
    return { ok: false, error: 'Informe uma URL válida (https:// ou http://) ou envie um arquivo.' };
  }
  const hasUuidId = isUuid(item?.id);
  const storagePath = String(item?.storagePath || '').trim();
  const payload = {
    ...(hasUuidId ? { id: String(item.id).trim() } : {}),
    tipo: item?.type === 'video' ? 'video' : 'imagem',
    titulo: String(item?.title || '').trim(),
    subtitulo: String(item?.subtitle || '').trim() || null,
    url: cleanUrl,
    storage_path: storagePath || null,
    ordem: Number.isFinite(Number(item?.order)) ? Number(item.order) : 1,
    ativo: item?.active !== false,
  };
  const queueKey = hasUuidId ? payload.id : storagePath || `${payload.ordem}-${payload.titulo}`;

  const client = await getSupabaseClient();
  if (!client) {
    enqueueOfflineWrite({ table: 'carrossel_midias', action: 'upsert', payload, key: queueKey });
    return { ok: false, offline: true, queued: true, error: 'Offline.' };
  }

  try {
    let queryResult;
    if (hasUuidId) {
      queryResult = await client
        .from('carrossel_midias')
        .upsert(payload)
        .select('*')
        .maybeSingle();
    } else {
      let existingId = null;
      if (storagePath) {
        const lookup = await client
          .from('carrossel_midias')
          .select('id')
          .eq('storage_path', storagePath)
          .limit(1);
        if (lookup?.error) {
          queryResult = lookup;
        } else if (isUuid(lookup?.data?.[0]?.id)) {
          existingId = lookup.data[0].id;
        }
      }
      if (!queryResult) {
        queryResult = existingId
          ? await client
              .from('carrossel_midias')
              .update(payload)
              .eq('id', existingId)
              .select('*')
              .maybeSingle()
          : await client
              .from('carrossel_midias')
              .insert(payload)
              .select('*')
              .maybeSingle();
      }
    }

    if (queryResult?.error) {
      const offline = isNetworkError(queryResult.error.message);
      if (offline) {
        enqueueOfflineWrite({ table: 'carrossel_midias', action: 'upsert', payload, key: queueKey });
      }
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: queryResult.error.message };
      return { ok: false, offline, queued: offline, error: queryResult.error.message };
    }

    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: null,
      lastSyncedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
    return { ok: true, offline: false, row: queryResult?.data || null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao salvar mídia do carrossel.';
    const offline = isNetworkError(msg);
    if (offline) {
      enqueueOfflineWrite({ table: 'carrossel_midias', action: 'upsert', payload, key: queueKey });
    }
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: msg };
    return { ok: false, offline, queued: offline, error: msg };
  }
}

/**
 * Remove arquivo do bucket público `midias-ibve` (best-effort, exclusivo `desenvolvedor`).
 * @param {string} storagePath
 * @param {string} activeBaseRole
 */
export async function removeMidiaIbve(storagePath, activeBaseRole) {
  if (normalizeRoleId(activeBaseRole) !== 'desenvolvedor') {
    return { ok: false, error: 'Apenas o perfil Desenvolvedor pode remover arquivos de midias-ibve.' };
  }
  const cleanPath = String(storagePath || '').trim();
  if (!cleanPath) return { ok: true };
  const client = await getSupabaseClient();
  if (!client) return { ok: false, offline: true, error: 'Offline.' };
  try {
    const { error } = await client.storage.from(STORAGE_BUCKETS.MEDIA_PUBLIC).remove([cleanPath]);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erro ao remover arquivo.' };
  }
}

/**
 * Remove um item da tabela `carrossel_midias` e, se houver `storage_path`, remove também de `midias-ibve`.
 * @param {string} id
 * @param {string} storagePath
 * @param {string} activeBaseRole
 */
export async function deleteCarrosselMidia(id, storagePath, activeBaseRole) {
  if (normalizeRoleId(activeBaseRole) !== 'desenvolvedor') {
    return { ok: false, error: 'Apenas o perfil Desenvolvedor pode excluir mídias do carrossel.' };
  }
  const cleanId = String(id || '').trim();
  const cleanPath = String(storagePath || '').trim();
  const hasUuidId = isUuid(cleanId);

  if (cleanPath) {
    await removeMidiaIbve(cleanPath, activeBaseRole);
  }

  if (!hasUuidId && !cleanPath) {
    return { ok: true, localOnly: true };
  }

  const matchColumn = hasUuidId ? 'id' : 'storage_path';
  const matchValue = hasUuidId ? cleanId : cleanPath;

  return safeWrite(
    'carrossel_midias',
    (c) => c.from('carrossel_midias').delete().eq(matchColumn, matchValue),
    { table: 'carrossel_midias', action: 'delete', matchColumn, matchValue, key: matchValue }
  );
}

/* -------------------------------------------------------------------------- */
/* Etapa 3: Documentos e Decisões (atas_assembleia) & Escalas de Ministérios  */
/* -------------------------------------------------------------------------- */

export async function upsertGovernanceDoc(doc) {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, offline: true, error: 'Sem conexão com o Supabase. Tente novamente.' };
  }
  const cleanId = sanitizeUuidOrNull(doc?.id);
  const payload = {
    titulo: String(doc?.titulo || '').trim(),
    data_reuniao: String(doc?.data_reuniao || '').trim().slice(0, 10) || new Date().toISOString().slice(0, 10),
    tipo: String(doc?.tipo || 'Reunião de Liderança').trim(),
    pauta_resumo: String(doc?.pauta_resumo || '').trim() || null,
    documento_url: String(doc?.documento_url || '').trim() || null,
    quorum: null,
  };
  try {
    const res = cleanId
      ? await client.from('atas_assembleia').update(payload).eq('id', cleanId).select()
      : await client.from('atas_assembleia').insert(payload).select();
    if (res.error) {
      const offline = isNetworkError(res.error.message);
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: res.error.message };
      return { ok: false, offline, error: res.error.message };
    }
    if (!Array.isArray(res.data) || res.data.length === 0) {
      const msg = 'Nenhum registro foi salvo em atas_assembleia (verifique ID ou permissão RLS).';
      lastSyncInfo = { ...lastSyncInfo, offline: false, lastError: msg };
      return { ok: false, offline: false, error: msg };
    }
    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: '',
      lastSyncAt: new Date().toISOString(),
    };
    return { ok: true, row: mapGovernanceDocFromRemote(res.data[0]) };
  } catch (err) {
    const msg = err?.message || 'Erro ao salvar documento/decisão.';
    const offline = isNetworkError(msg);
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: msg };
    return { ok: false, offline, error: msg };
  }
}

export async function deleteGovernanceDoc(id) {
  const cleanId = sanitizeUuidOrNull(id);
  if (!cleanId) return { ok: true, localOnly: true };
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, offline: true, error: 'Sem conexão com o Supabase.' };
  }
  try {
    const { error } = await client.from('atas_assembleia').delete().eq('id', cleanId);
    if (error) {
      return { ok: false, offline: isNetworkError(error.message), error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Erro ao excluir registro.' };
  }
}

export async function upsertEscalaMinisterio(escala) {
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, offline: true, error: 'Sem conexão com o Supabase. Tente novamente.' };
  }
  const cleanId = sanitizeUuidOrNull(escala?.id);
  const statusRaw = String(escala?.status || 'pendente').trim().toLowerCase();
  const payload = {
    data_culto: String(escala?.data_culto || '').trim().slice(0, 10) || new Date().toISOString().slice(0, 10),
    horario: String(escala?.horario || '').trim(),
    evento_nome: String(escala?.evento_nome || '').trim(),
    ministerio: String(escala?.ministerio || 'Louvor').trim(),
    voluntario_nome: String(escala?.voluntario_nome || '').trim(),
    voluntario_id: sanitizeUuidOrNull(escala?.voluntario_id),
    status: ['confirmado', 'pendente', 'trocado'].includes(statusRaw) ? statusRaw : 'pendente',
    criado_por: sanitizeUuidOrNull(escala?.criado_por),
  };
  try {
    const res = cleanId
      ? await client.from('escalas_ministerios').update(payload).eq('id', cleanId).select()
      : await client.from('escalas_ministerios').insert(payload).select();
    if (res.error) {
      const offline = isNetworkError(res.error.message);
      lastSyncInfo = { ...lastSyncInfo, offline, lastError: res.error.message };
      return { ok: false, offline, error: res.error.message };
    }
    if (!Array.isArray(res.data) || res.data.length === 0) {
      const msg = 'Nenhuma escala foi salva em escalas_ministerios (verifique ID ou permissão RLS).';
      lastSyncInfo = { ...lastSyncInfo, offline: false, lastError: msg };
      return { ok: false, offline: false, error: msg };
    }
    lastSyncInfo = {
      ...lastSyncInfo,
      offline: false,
      lastError: '',
      lastSyncAt: new Date().toISOString(),
    };
    return { ok: true, row: mapEscalaFromRemote(res.data[0]) };
  } catch (err) {
    const msg = err?.message || 'Erro ao salvar escala.';
    const offline = isNetworkError(msg);
    lastSyncInfo = { ...lastSyncInfo, offline, lastError: msg };
    return { ok: false, offline, error: msg };
  }
}

export async function deleteEscalaMinisterio(id) {
  const cleanId = sanitizeUuidOrNull(id);
  if (!cleanId) return { ok: true, localOnly: true };
  const client = await getSupabaseClient();
  if (!client) {
    return { ok: false, offline: true, error: 'Sem conexão com o Supabase.' };
  }
  try {
    const { error } = await client.from('escalas_ministerios').delete().eq('id', cleanId);
    if (error) {
      return { ok: false, offline: isNetworkError(error.message), error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Erro ao excluir escala.' };
  }
}
