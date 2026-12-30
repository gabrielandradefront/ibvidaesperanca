/**
 * IBVE Sistema — Camada de interface e fluxos (app.js)
 * Igreja Batista Vida e Esperança
 * Arquitetura modular Vanilla JavaScript (ES Modules), mobile-first e sem emojis coloridos.
 */

import {
  ROLES,
  EDITORIAL_IMAGES,
  SECTORS,
  MEMBERSHIP_OPTIONS,
  ALERT_RULES,
  DEFAULT_INCOME_SOURCES,
  DEFAULT_EXPENSE_CATEGORIES,
  COST_CENTER_OPTIONS,
  DEFAULT_COST_CENTER,
  PASTORAL_BODY,
  IBVE_MINISTRY_HIGHLIGHTS,
  WEEKDAY_OPTIONS,
  EVENT_BADGE_OPTIONS,
  MEMBER_STAGE_OPTIONS,
  MEMBER_ENTRY_TYPE_OPTIONS,
  GOVERNANCE_DOC_TYPES,
  MINISTRY_OPTIONS,
  RECURRING_SERVICE_PRESETS,
  SCHEDULE_STATUS_OPTIONS,
  MEMBER_DOCUMENT_TYPES,
  normalizeRoleId,
  getRoleLevel,
  getAllowedRolesForBase,
  resolveScopeForEmail,
  toYouTubeEmbedUrl,
  loadState,
  saveState,
  resetToSeed,
  generateId,
  isUuid,
  sanitizeUuidOrNull,
  generateUuid,
  getSortedMeetings,
  getCellSummary,
  collectAllAlerts,
  computeFinanceTotals,
  computeCostCenterBalances,
  computeMonthlyClosingSnapshot,
  detectScheduleConflicts,
  serializeBackupJson,
  parseBackupJson,
  formatBRL,
  formatDateBR,
  buildWhatsAppUrl,
} from './core.js';
import { icon } from './icons.js';
import {
  getSyncStatus,
  signInWithSupabase,
  signUpWithSupabase,
  signOutSupabase,
  getCurrentSupabaseSession,
  onSupabaseAuthChange,
  subscribeToMyProfileApproval,
  loadRemoteSnapshot,
  upsertPerfilAcesso,
  updatePerfilAcesso,
  deletePerfilAcesso,
  upsertCelula,
  deleteCelula,
  insertCelulaCheckin,
  upsertEvento,
  deleteEvento,
  upsertInspireAula,
  deleteInspireAula,
  insertSolicitacaoMembro,
  updateSolicitacaoMembro,
  insertFonteRenda,
  deleteFonteRenda,
  insertCategoriaGasto,
  deleteCategoriaGasto,
  upsertLancamentoFinanceiro,
  upsertFechamentoFinanceiro,
  deleteLancamentoFinanceiro,
  upsertSimulacaoFinanceira,
  deleteSimulacaoFinanceira,
  saveConfigSistema,
  uploadNotaFiscalPdf,
  getNotaFiscalSignedUrl,
  uploadRoteiroCelulaPdf,
  upsertRoteiroCelula,
  deleteRoteiroCelula,
  getRoteiroCelulaSignedUrl,
  uploadMidiaIbve,
  removeMidiaIbve,
  fetchCarrosselMidiasPublic,
  upsertCarrosselMidia,
  deleteCarrosselMidia,
  upsertGovernanceDoc,
  deleteGovernanceDoc,
  upsertEscalaMinisterio,
  deleteEscalaMinisterio,
  getOfflineQueueCount,
  flushOfflineQueue,
} from './supabase-sync.js';
import { normalizeReceiptToPdfBlob, openPdfInNewTab } from './pdf-receipt.js';

/* -------------------------------------------------------------------------- */
/* Estado de UI (sessão local + Supabase Auth)                                */
/* -------------------------------------------------------------------------- */

let appState = loadState();

const ui = {
  role: 'visitante',
  tab: 'inicio',
  authUser: null, // { id, user_id, nome, email, role_base, setor_designado, celula_designada_id, ativo, status_aprovacao } quando autenticado via Supabase Auth
  authChecked: false, // evita exibir painéis internos antes de validar a sessão Supabase
  authLoading: false,
  authError: '',
  authNotice: '',
  authMode: 'login', // 'login' | 'signup'
  lastLoginEmail: '',
  lastSignupName: '',
  guestMode: false, // true apenas quando o usuário escolhe "Continuar como visitante"
  approvalReady: null, // { roleBase, roleLabel } quando aprovado via Supabase Realtime
  syncing: false,
  sessionEmail: '',
  bannerPlaying: true,
  carouselIndex: 0,
  carouselPaused: false,
  // Filtros
  cellSearch: '',
  cellSector: 'Todos',
  cellSort: 'az', // 'az' | 'za' | 'mais-membros' | 'menos-membros'
  cellPopoverOpen: false,
  supervisorSector: 'Azul',
  supervisorOnlyAlerts: false,
  leaderCellId: appState.cells[0]?.id || '',
  membershipFilter: 'todas', // 'todas' | 'aprovada' | 'pendente' | 'recusada'
  membershipSector: 'Todos',
  membershipReason: 'todas',
  membershipListOpen: false,
  membershipSearch: '',
  membershipSort: 'recentes', // 'az' | 'za' | 'recentes' | 'antigos'
  membershipPopoverOpen: false,
  financeFilter: 'todos',
  financeCostCenterFilter: 'todos',
  financePeriod: 'todos', // 'todos' | 'YYYY-MM'
  financeSubTab: 'caixa', // 'caixa' | 'simulador'
  scheduleMinistryFilter: 'todos',
  lastFinanceConfirmation: '',
  selectedScenarioId: appState.financeScenarios?.[0]?.id || '',
  prayerFilter: 'todos', // 'todos' | 'orando' | 'respondido'
  // Confirmações inline (sem window.confirm)
  confirmDelete: null, // ex.: { type: 'tx' | 'act' | 'cell' | 'mtg' | 'prayer' | 'reset', id: string }
  // Edições em modal
  cropper: null,
  modal: null,
};

let pendingModalReceiptFile = null;
let pendingGuidePdfFile = null;
let pendingCarouselFile = null;
let carouselAutoTimer = null;
let carouselTouchStartX = null;
let approvalUnsubscribe = null;
let approvalWatchedUserId = null;
const REJECTED_TTL_MS = 5 * 60 * 1000;
const REJECTED_TS_STORAGE_KEY = 'ibve_rejected_timestamps_v1';
let rejectedExpiryTimer = null;
let lastVisibleRejectedKey = '';

const TABS_BY_ROLE = {
  visitante: [
    { id: 'inicio', label: 'Início', icon: 'home' },
    { id: 'atividades', label: 'Atividades', icon: 'calendar' },
    { id: 'celulas', label: 'Células', icon: 'users' },
    { id: 'inspire-school', label: 'Inspire School', icon: 'bookOpen' },
    { id: 'membresia', label: 'Membresia', icon: 'userPlus' },
  ],
  membro: [
    { id: 'inicio', label: 'Início', icon: 'home' },
    { id: 'atividades', label: 'Atividades', icon: 'calendar' },
    { id: 'celulas', label: 'Células', icon: 'users' },
    { id: 'inspire-school', label: 'Inspire School', icon: 'bookOpen' },
    { id: 'membresia', label: 'Membresia', icon: 'userPlus' },
  ],
  lider: [
    { id: 'celula', label: 'Minha Célula', icon: 'users' },
    { id: 'atividades', label: 'Atividades', icon: 'calendar' },
    { id: 'inspire-school', label: 'Inspire School', icon: 'bookOpen' },
  ],
  supervisor: [
    { id: 'setor', label: 'Setores', icon: 'barChart' },
    { id: 'alertas', label: 'Alertas', icon: 'alertTriangle' },
    { id: 'atividades', label: 'Atividades', icon: 'calendar' },
    { id: 'inspire-school', label: 'Inspire School', icon: 'bookOpen' },
  ],
  financeiro: [
    { id: 'financeiro', label: 'Financeiro', icon: 'wallet' },
    { id: 'atividades', label: 'Atividades', icon: 'calendar' },
    { id: 'membresia', label: 'Membresia', icon: 'clipboard' },
    { id: 'inspire-school', label: 'Inspire School', icon: 'bookOpen' },
  ],
  pastor: [
    { id: 'executivo', label: 'Visão Geral', icon: 'barChart' },
    { id: 'lideranca', label: 'Liderança', icon: 'users' },
    { id: 'membresia', label: 'Membresia', icon: 'clipboard' },
    { id: 'financeiro', label: 'Financeiro', icon: 'wallet' },
    { id: 'atividades', label: 'Atividades', icon: 'calendar' },
    { id: 'inspire-school', label: 'Inspire School', icon: 'bookOpen' },
  ],
  desenvolvedor: [
    { id: 'config', label: 'Configurações', icon: 'settings' },
    { id: 'lideranca', label: 'Liderança', icon: 'users' },
    { id: 'financeiro', label: 'Financeiro', icon: 'wallet' },
    { id: 'atividades', label: 'Atividades', icon: 'calendar' },
    { id: 'membresia', label: 'Membresia', icon: 'clipboard' },
    { id: 'executivo', label: 'Visão Geral', icon: 'barChart' },
    { id: 'inspire-school', label: 'Inspire School', icon: 'bookOpen' },
  ],
};

/* -------------------------------------------------------------------------- */
/* Utilitários seguros                                                        */
/* -------------------------------------------------------------------------- */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sectorBadgeClass(sector) {
  const key = String(sector || '').toLowerCase();
  if (key === 'azul') return 'sector-badge sector-badge-azul';
  if (key === 'verde') return 'sector-badge sector-badge-verde';
  if (key === 'vermelho') return 'sector-badge sector-badge-vermelho';
  return 'sector-badge';
}

function sectorBadge(sector) {
  return `<span class="${sectorBadgeClass(sector)}">Setor ${escapeHtml(sector)}</span>`;
}

function getActiveScope() {
  if (ui.authUser) {
    if (isUserBlockedByApproval(ui.authUser)) {
      return {
        baseRole: 'visitante',
        sector: null,
        cellId: null,
        ativo: false,
        isRestrictedSession: true,
        isSupabaseAuth: true,
      };
    }
    const baseRole = normalizeRoleId(ui.authUser.role_base);
    const rawSector = ui.authUser.setor_designado;
    const rawCellId = ui.authUser.celula_designada_id ?? null;
    const sector =
      (baseRole === 'supervisor' || baseRole === 'lider') && SECTORS.includes(rawSector)
        ? rawSector
        : null;
    const cellId = baseRole === 'lider' && rawCellId ? String(rawCellId) : null;
    return {
      baseRole,
      sector,
      cellId,
      ativo: ui.authUser.ativo !== false,
      isRestrictedSession: true,
      isSupabaseAuth: true,
    };
  }
  return {
    baseRole: 'visitante',
    sector: null,
    cellId: null,
    ativo: true,
    isRestrictedSession: true,
    isSupabaseAuth: false,
  };
}

function isDeveloper() {
  return getActiveScope().baseRole === 'desenvolvedor';
}

function canManageLeadership() {
  return ['pastor', 'desenvolvedor'].includes(getActiveScope().baseRole);
}

function canManageEvents() {
  return ['pastor', 'desenvolvedor'].includes(getActiveScope().baseRole);
}

function getProfileApprovalStatus(userOrPerm) {
  if (!userOrPerm) return 'aprovado';
  const raw = String(userOrPerm.status_aprovacao ?? userOrPerm.approvalStatus ?? '')
    .trim()
    .toLowerCase();
  if (raw === 'pendente' || raw === 'aprovado' || raw === 'recusado') return raw;
  return userOrPerm.ativo === false ? 'pendente' : 'aprovado';
}

function isUserBlockedByApproval(user) {
  if (!user) return false;
  const status = getProfileApprovalStatus(user);
  return user.ativo === false || status === 'pendente' || status === 'recusado';
}

function getPendingSignupRequests() {
  return (appState.emailPermissions || [])
    .filter((p) => {
      const email = String(p?.email || '').trim().toLowerCase();
      const status = String(p?.status_aprovacao ?? p?.approvalStatus ?? '')
        .trim()
        .toLowerCase();
      return Boolean(email) && status === 'pendente';
    })
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function loadRejectedTimestamps() {
  try {
    const raw = localStorage.getItem(REJECTED_TS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveRejectedTimestamps(map) {
  try {
    localStorage.setItem(REJECTED_TS_STORAGE_KEY, JSON.stringify(map || {}));
  } catch {
    // ignora falha de armazenamento local
  }
}

function setRejectedTimestamp(kind, keyOrKeys, isoValue) {
  const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
  const map = loadRejectedTimestamps();
  const now = Date.now();
  // Remove entradas muito antigas (24h) para manter o storage enxuto
  for (const [k, val] of Object.entries(map)) {
    const parsed = Date.parse(String(val || ''));
    if (!Number.isFinite(parsed) || now - parsed > 24 * 60 * 60 * 1000) {
      delete map[k];
    }
  }
  for (const rawKey of keys) {
    const clean = String(rawKey || '').trim().toLowerCase();
    if (!clean) continue;
    const storageKey = `${kind}:${clean}`;
    if (isoValue) {
      map[storageKey] = isoValue;
    } else {
      delete map[storageKey];
    }
  }
  saveRejectedTimestamps(map);
}

function getRejectedTimestampMs(kind, record) {
  if (!record) return null;
  if (record.recusado_em) {
    const ts = Date.parse(String(record.recusado_em));
    if (Number.isFinite(ts)) return ts;
  }
  const map = loadRejectedTimestamps();
  const candidateKeys =
    kind === 'signup'
      ? [
          String(record.email || '').trim().toLowerCase(),
          String(record.id || '').trim().toLowerCase(),
        ]
      : [String(record.id || '').trim().toLowerCase()];
  for (const ck of candidateKeys) {
    if (!ck) continue;
    const stored = map[`${kind}:${ck}`];
    if (stored) {
      const ts = Date.parse(String(stored));
      if (Number.isFinite(ts)) return ts;
    }
  }
  if (record.updatedAt) {
    const ts = Date.parse(String(record.updatedAt));
    if (Number.isFinite(ts)) return ts;
  }
  return null;
}

function formatRefusedTime(tsMs) {
  if (!Number.isFinite(tsMs)) return '';
  try {
    return new Date(tsMs).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function getRecentlyRejectedRecords(nowMs = Date.now()) {
  if (!canManageLeadership()) return [];
  const items = [];

  for (const perm of appState.emailPermissions || []) {
    const email = String(perm?.email || '').trim().toLowerCase();
    if (!email || getProfileApprovalStatus(perm) !== 'recusado') continue;
    const refusedAtMs = getRejectedTimestampMs('signup', perm);
    if (refusedAtMs === null || nowMs - refusedAtMs >= REJECTED_TTL_MS) continue;
    items.push({
      key: `signup:${perm.id || email}:${refusedAtMs}`,
      kind: 'signup',
      id: String(perm.id || ''),
      email,
      fullName: String(perm.nome || '').trim() || formatNameFromEmail(email),
      origin: 'Autocadastro',
      refusedAtMs,
    });
  }

  for (const req of appState.membershipRequests || []) {
    if (req?.status !== 'recusada') continue;
    const refusedAtMs = getRejectedTimestampMs('req', req);
    if (refusedAtMs === null || nowMs - refusedAtMs >= REJECTED_TTL_MS) continue;
    items.push({
      key: `req:${req.id}:${refusedAtMs}`,
      kind: 'req',
      id: String(req.id || ''),
      email: String(req.email || '').trim(),
      fullName: String(req.fullName || '').trim() || 'Solicitante',
      origin: String(req.reason || '').trim() || 'Solicitação de membresia',
      refusedAtMs,
    });
  }

  return items.sort((a, b) => b.refusedAtMs - a.refusedAtMs);
}

function clearRejectedExpiryTimer() {
  if (rejectedExpiryTimer) {
    clearInterval(rejectedExpiryTimer);
    rejectedExpiryTimer = null;
  }
}

function syncRejectedExpiryTimer() {
  const activeTab = ui.tab === 'membresia' && canManageLeadership();
  const sectionEl = document.getElementById('recent-rejected-section');
  if (!activeTab || !sectionEl) {
    clearRejectedExpiryTimer();
    lastVisibleRejectedKey = '';
    return;
  }
  const current = getRecentlyRejectedRecords();
  lastVisibleRejectedKey = current.map((item) => item.key).join('|');
  if (current.length === 0) {
    clearRejectedExpiryTimer();
    return;
  }
  if (!rejectedExpiryTimer) {
    rejectedExpiryTimer = setInterval(() => {
      const targetEl = document.getElementById('recent-rejected-section');
      if (ui.tab !== 'membresia' || !canManageLeadership() || !targetEl) {
        clearRejectedExpiryTimer();
        lastVisibleRejectedKey = '';
        return;
      }
      const next = getRecentlyRejectedRecords();
      const nextKey = next.map((item) => item.key).join('|');
      if (nextKey !== lastVisibleRejectedKey) {
        lastVisibleRejectedKey = nextKey;
        targetEl.innerHTML = renderRecentlyRejectedInnerHtml(next);
        if (next.length === 0) {
          clearRejectedExpiryTimer();
        }
      }
    }, 15000);
  }
}

function formatCurrencyMask(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  const cents = Number(digits) / 100;
  return cents.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function parseBRLInput(raw) {
  const clean = String(raw ?? '').trim().replace(/\s/g, '').replace(/^R\$\s?/i, '');
  if (!clean) return 0;
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : 0;
}

const PAYMENT_METHODS = ['Pix', 'Dinheiro', 'Crédito', 'Débito'];

function canDownloadMetrics() {
  if (!ui.authUser) return false;
  return (
    getRoleLevel(ui.role) >= getRoleLevel('lider') &&
    getRoleLevel(getActiveScope().baseRole) >= getRoleLevel('lider')
  );
}

function renderDownloadMetricsButton(scopeOverride = '', label = 'Exportar planilha (.xlsx)') {
  if (!canDownloadMetrics()) return '';
  return `<button type="button" class="btn-csv-discreet" data-action="download-metrics-csv" data-scope="${escapeHtml(scopeOverride)}">
    ${icon('download', 14)}
    <span>${escapeHtml(label)}</span>
  </button>`;
}

function csvCell(value) {
  let str = String(value ?? '').replace(/\r?\n/g, ' ');
  // Previne injeção de fórmula em planilhas Excel/LibreOffice
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[;"\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatCsvNumber(num) {
  const n = Number(num || 0);
  return Number.isFinite(n) ? n.toFixed(2).replace('.', ',') : '0,00';
}

function triggerCsvDownload(fileName, rows) {
  const bom = '\uFEFF';
  const body = rows.map((row) => row.map(csvCell).join(';')).join('\r\n');
  const blob = new Blob([bom + body], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function exportMetricsCsv(requestedScope = '', triggerBtn = null) {
  if (!canDownloadMetrics()) {
    showToast('Download de planilhas não disponível neste nível.', 'error');
    return;
  }

  const activeScope = getActiveScope();
  const baseLevel = getRoleLevel(activeScope.baseRole);
  const allowedScope =
    requestedScope === 'sistema' && activeScope.baseRole === 'desenvolvedor'
      ? 'sistema'
      : requestedScope === 'financeiro' && baseLevel >= getRoleLevel('financeiro')
        ? 'financeiro'
        : requestedScope === 'pastor' && baseLevel >= getRoleLevel('pastor')
          ? 'pastor'
          : ui.role;

  const stamp = todayIso();
  if (triggerBtn instanceof HTMLButtonElement) {
    triggerBtn.disabled = true;
  }

  try {
    showToast('Gerando planilha (.xlsx)...', 'info');
    const xlsx = await import('./xlsx-export.js');

    if (allowedScope === 'lider') {
      const scopedCells = getScopedCells();
      const cell = scopedCells.find((c) => c.id === ui.leaderCellId) || scopedCells[0];
      if (!cell) {
        showToast('Nenhuma célula disponível para exportar.', 'error');
        return;
      }
      const summary = getCellSummary(cell);
      const safeName = String(cell.name || 'celula').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await xlsx.exportCellWorkbook({
        cell,
        meetings: getSortedMeetings(cell),
        alerts: summary.alerts || [],
        fileName: `ibve-celula-${safeName}-${stamp}.xlsx`,
      });
      showToast('Planilha da célula exportada (.xlsx).', 'success');
      return;
    }

    if (allowedScope === 'supervisor' && baseLevel >= getRoleLevel('supervisor')) {
      const lockedSector = getLockedSector();
      const scopedCells = getScopedCells();
      const effectiveSector = lockedSector || ui.supervisorSector;
      const cells = lockedSector
        ? scopedCells
        : effectiveSector === 'Todos'
          ? scopedCells
          : scopedCells.filter((c) => c.sector === effectiveSector);
      const sectorLabel = lockedSector || effectiveSector || 'Todos';
      await xlsx.exportSectorWorkbook({
        sectorLabel,
        cells,
        getSummary: (c) => getCellSummary(c),
        fileName: `ibve-setor-${String(sectorLabel).toLowerCase()}-${stamp}.xlsx`,
      });
      showToast(`Planilha do setor ${sectorLabel} exportada (.xlsx).`, 'success');
      return;
    }

    if (allowedScope === 'financeiro' && baseLevel >= getRoleLevel('financeiro')) {
      const selectedPeriod =
        ui.financePeriod && ui.financePeriod !== 'todos' ? ui.financePeriod : 'todos';
      const allTxs = [...(appState.financeTransactions || [])].sort((a, b) =>
        String(b.date).localeCompare(String(a.date))
      );
      const periodTxs =
        selectedPeriod === 'todos'
          ? allTxs
          : allTxs.filter((t) => String(t.date || '').slice(0, 7) === selectedPeriod);
      const typeFiltered =
        ui.financeFilter === 'todos'
          ? periodTxs
          : periodTxs.filter((t) => t.type === ui.financeFilter);
      const activeCc =
        ui.financeCostCenterFilter && ui.financeCostCenterFilter !== 'todos'
          ? ui.financeCostCenterFilter
          : 'todos';
      const txs =
        activeCc === 'todos'
          ? typeFiltered
          : typeFiltered.filter((t) => getTxCostCenter(t) === activeCc);

      const periodLabel =
        selectedPeriod === 'todos' ? 'Todos os períodos' : formatMonthYearLabel(selectedPeriod);
      const typeLabel =
        ui.financeFilter === 'entrada'
          ? 'Apenas Entradas'
          : ui.financeFilter === 'saida'
            ? 'Apenas Saídas'
            : 'Entradas e Saídas';
      const ccLabel = activeCc === 'todos' ? 'Todos os centros de custo' : `Centro: ${activeCc}`;
      const fileSuffix = selectedPeriod === 'todos' ? stamp : `${selectedPeriod}-${stamp}`;

      await xlsx.exportFinanceWorkbook({
        transactions: txs,
        periodLabel,
        filterSummary: `${typeLabel} · ${ccLabel}`,
        costCenterOptions: COST_CENTER_OPTIONS,
        fileName: `ibve-financeiro-${fileSuffix}.xlsx`,
      });
      showToast(
        selectedPeriod === 'todos'
          ? 'Planilha financeira exportada (.xlsx).'
          : `Planilha de ${periodLabel} exportada (.xlsx).`,
        'success'
      );
      return;
    }

    if (
      (allowedScope === 'pastor' && baseLevel >= getRoleLevel('pastor')) ||
      (allowedScope === 'sistema' && baseLevel >= getRoleLevel('desenvolvedor')) ||
      (allowedScope === 'desenvolvedor' && baseLevel >= getRoleLevel('desenvolvedor'))
    ) {
      const isSystem = allowedScope === 'sistema' || allowedScope === 'desenvolvedor';
      const totals = computeFinanceTotals(appState.financeTransactions);
      const unifiedMembers = getUnifiedMembershipRecords();
      const accessProfiles = (appState.emailPermissions || []).map((p) => ({
        ...p,
        roleId: normalizeRoleId(p.baseRole),
      }));
      await xlsx.exportConsolidatedWorkbook({
        isSystem,
        cells: appState.cells || [],
        sectors: SECTORS,
        getSummary: (c) => getCellSummary(c),
        unifiedMembers,
        accessProfiles,
        roles: ROLES,
        financeTotals: totals,
        fileName: isSystem
          ? `ibve-metricas-sistema-${stamp}.xlsx`
          : `ibve-consolidado-pastoral-${stamp}.xlsx`,
      });
      showToast(
        isSystem
          ? 'Planilha consolidada do sistema exportada (.xlsx).'
          : 'Planilha pastoral consolidada exportada (.xlsx).',
        'success'
      );
      return;
    }

    showToast('Sem permissão para exportar este recorte.', 'error');
  } catch (err) {
    console.error('[IBVE XLSX Export Error]', err);
    showToast(err?.message || 'Erro ao gerar a planilha (.xlsx).', 'error');
  } finally {
    if (triggerBtn instanceof HTMLButtonElement) {
      triggerBtn.disabled = false;
    }
  }
}

function getLockedSector() {
  const scope = getActiveScope();
  return (scope.baseRole === 'supervisor' || scope.baseRole === 'lider') && scope.sector
    ? scope.sector
    : null;
}

function getLockedCellId() {
  const scope = getActiveScope();
  return scope.baseRole === 'lider' && scope.cellId ? scope.cellId : null;
}

function getScopedCells() {
  const scope = getActiveScope();
  if (scope.baseRole === 'lider' && scope.cellId) {
    return appState.cells.filter(
      (c) => c.id === scope.cellId && (!scope.sector || c.sector === scope.sector)
    );
  }
  const lockedSector = getLockedSector();
  if (lockedSector) {
    return appState.cells.filter((c) => c.sector === lockedSector);
  }
  return appState.cells;
}

function buildCellOptionsForSector(sector, selectedCellId = '') {
  if (!SECTORS.includes(sector)) {
    return `<option value="">Escolha o setor primeiro</option>`;
  }
  const list = (appState.cells || []).filter((c) => c.sector === sector);
  if (list.length === 0) {
    return `<option value="">Nenhuma célula neste setor</option>`;
  }
  return [
    `<option value="">Selecione a célula</option>`,
    ...list.map(
      (c) =>
        `<option value="${escapeHtml(c.id)}" ${c.id === selectedCellId ? 'selected' : ''}>${escapeHtml(c.name)} (${escapeHtml(c.neighborhood || c.sector)})</option>`
    ),
  ].join('');
}

const pendingLeaderSectors = new Map();

const DENSITY_BY_ROLE = {
  visitante: 'editorial',
  membro: 'editorial',
  lider: 'pratico',
  supervisor: 'monitoramento',
  financeiro: 'sobrio',
  pastor: 'executivo',
  desenvolvedor: 'executivo',
};

function notifyRemoteResult(res, offlineLabel) {
  if (!res || res.ok) return;
  if (res.offline || res.error === 'Offline.' || String(res.error || '').startsWith('Offline')) {
    if (res.queued) {
      showToast('Sem internet: alteração salva e será enviada automaticamente ao reconectar.');
    } else if (offlineLabel) {
      showToast(offlineLabel);
    }
    return;
  }
  // Aviso discreto caso RLS ou esquema do banco recusem escrita (cache local permanece salvo)
  showToast(`Sincronização Supabase: ${res.error}`, 'error');
}

async function syncFromSupabase(silent = false) {
  if (ui.syncing) return;
  if (ui.authUser && isUserBlockedByApproval(ui.authUser)) return;
  ui.syncing = true;
  if (ui.authUser && (typeof navigator === 'undefined' || navigator.onLine !== false) && getOfflineQueueCount() > 0) {
    const queueRes = await flushOfflineQueue();
    if (queueRes.flushed > 0) {
      showToast(`${queueRes.flushed} alteração(ões) pendente(s) enviada(s) ao Supabase.`, 'success');
    }
  }
  const scope = getActiveScope();
  const res = await loadRemoteSnapshot(scope);
  ui.syncing = false;
  if (res.patch && Object.keys(res.patch).length > 0) {
    const nextChurch = res.patch.church
      ? {
          ...appState.church,
          ...Object.fromEntries(
            Object.entries(res.patch.church).filter(([, v]) => v !== undefined && v !== null && v !== '')
          ),
        }
      : appState.church;
    const nextInspire = {
      ...(appState.inspireSchool || {}),
      ...(res.patch.inspireSchoolYoutubeUrl !== undefined ? { youtubeUrl: res.patch.inspireSchoolYoutubeUrl } : {}),
      ...(res.patch.inspireTracks ? { tracks: res.patch.inspireTracks } : {}),
    };
    const cleanedCells = res.patch.cells
      ? res.patch.cells.filter((c) => c && !String(c.id || '').trim().toLowerCase().startsWith('cel_'))
      : (appState.cells || []).filter((c) => c && !String(c.id || '').trim().toLowerCase().startsWith('cel_'));
    if (ui.leaderCellId && String(ui.leaderCellId).trim().toLowerCase().startsWith('cel_')) {
      ui.leaderCellId = cleanedCells[0]?.id || '';
    }
    persist({
      ...appState,
      cells: cleanedCells,
      ...(res.patch.cellCheckins ? { cellCheckins: res.patch.cellCheckins } : {}),
      ...(res.patch.activities ? { activities: res.patch.activities } : {}),
      ...(res.patch.financeSources ? { financeSources: res.patch.financeSources } : {}),
      ...(res.patch.expenseCategories ? { expenseCategories: res.patch.expenseCategories } : {}),
      ...(res.patch.financeTransactions ? { financeTransactions: res.patch.financeTransactions } : {}),
      ...(res.patch.financeClosings ? { financeClosings: res.patch.financeClosings } : {}),
      ...(res.patch.financeScenarios ? { financeScenarios: res.patch.financeScenarios } : {}),
      ...(res.patch.membershipRequests
        ? {
            membershipRequests: res.patch.membershipRequests.filter(
              (r) => r && !/^mem_\d+$/i.test(String(r.id || ''))
            ),
          }
        : {}),
      ...(res.patch.emailPermissions ? { emailPermissions: res.patch.emailPermissions } : {}),
      ...(res.patch.carouselMedia ? { carouselMedia: res.patch.carouselMedia } : {}),
      ...(res.patch.governanceDocs ? { governanceDocs: res.patch.governanceDocs } : {}),
      ...(res.patch.ministrySchedules ? { ministrySchedules: res.patch.ministrySchedules } : {}),
      church: nextChurch,
      inspireSchool: nextInspire,
    });
    if (!silent) {
      if (res.errors?.length) {
        showToast(`Sincronizado parcialmente (${res.errors.length} tabela(s) em cache local/RLS).`, 'default');
      } else {
        showToast('Dados sincronizados com o Supabase.', 'success');
      }
    }
    renderApp();
  } else if (!silent && res.errors?.length) {
    showToast(`Supabase offline ou RLS bloqueado: usando cache local.`, 'default');
  }
}

function syncBodyDensity(roleId) {
  const density = DENSITY_BY_ROLE[roleId] || 'editorial';
  if (document.body.dataset.density !== density) {
    document.body.dataset.density = density;
  }
  return density;
}

function getMotionDurationMs() {
  const raw = getComputedStyle(document.body).getPropertyValue('--motion-duration').trim();
  if (!raw) return 0;
  if (raw.endsWith('ms')) return Math.max(0, Number.parseFloat(raw) || 0);
  if (raw.endsWith('s')) return Math.max(0, (Number.parseFloat(raw) || 0) * 1000);
  return 0;
}

function showToast(message, variant = 'default') {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const toast = document.createElement('div');
  toast.className = `toast ${variant === 'success' ? 'toast-success' : variant === 'error' ? 'toast-error' : ''}`;
  const iconName = variant === 'success' ? 'check' : variant === 'error' ? 'alertTriangle' : 'info';
  toast.innerHTML = `${icon(iconName, 16)}<span>${escapeHtml(message)}</span>`;
  root.appendChild(toast);

  window.setTimeout(() => {
    const duration = getMotionDurationMs();
    if (duration <= 0) {
      toast.remove();
      return;
    }
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), duration + 20);
  }, 2800);
}

function persist(nextState) {
  appState = saveState(nextState);
}

function copyText(text, successMsg) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard
      .writeText(text)
      .then(() => showToast(successMsg, 'success'))
      .catch(() => fallbackCopy(text, successMsg));
    return;
  }
  fallbackCopy(text, successMsg);
}

function fallbackCopy(text, successMsg) {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    document.body.removeChild(area);
    showToast(successMsg, 'success');
  } catch {
    showToast('Não foi possível copiar automaticamente. Selecione o texto manualmente.', 'error');
  }
}

const OFFICIAL_IBVE_LOGO_URL = '/favicon-192x192.png';
const LOADER_DURATION_MS = 1000;
const LOADER_SAFETY_MS = 2200;
let loaderBootStartedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
let loaderSafetyTimer = null;

function getNowMs() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function showLoadingOverlay() {
  const overlay = document.getElementById('loading-overlay');
  if (!overlay) return;
  if (loaderSafetyTimer) {
    clearTimeout(loaderSafetyTimer);
    loaderSafetyTimer = null;
  }
  // Reinicia as animações CSS de 1s sem criar loops infinitos.
  const animated = overlay.querySelectorAll('.ibve-loader-ring-blue, .ibve-loader-ring-green, .ibve-loader-logo, .ibve-loader-label');
  animated.forEach((el) => {
    el.style.animation = 'none';
    // Força reflow mínimo apenas para reiniciar a transição de 1s.
    void el.offsetWidth;
    el.style.animation = '';
  });
  loaderBootStartedAt = getNowMs();
  overlay.classList.remove('is-hidden');
  loaderSafetyTimer = setTimeout(() => hideLoadingOverlay(), LOADER_SAFETY_MS);
}

function hideLoadingOverlay() {
  const overlay = document.getElementById('loading-overlay');
  if (loaderSafetyTimer) {
    clearTimeout(loaderSafetyTimer);
    loaderSafetyTimer = null;
  }
  if (!overlay) return;
  overlay.classList.add('is-hidden');
}

async function runWithLogoLoader(task) {
  showLoadingOverlay();
  const startedAt = getNowMs();
  try {
    return await Promise.race([
      Promise.resolve().then(task),
      new Promise((resolve) => setTimeout(resolve, LOADER_SAFETY_MS)),
    ]);
  } finally {
    const elapsed = getNowMs() - startedAt;
    const waitMs = Math.max(0, LOADER_DURATION_MS - elapsed);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    hideLoadingOverlay();
  }
}

function getLogoMarkup(size = 26) {
  const src = appState.church.logoDataUrl || OFFICIAL_IBVE_LOGO_URL;
  return `<img src="${escapeHtml(src)}" alt="Logo oficial da ${escapeHtml(appState.church.name)}" width="${size}" height="${size}" class="ibve-official-logo-img" />`;
}

const CELL_EDITORIAL_PHOTOS = [
  EDITORIAL_IMAGES.cellLivingRoom,
  EDITORIAL_IMAGES.fellowship,
  EDITORIAL_IMAGES.bibleStudy,
];

function getActivityEditorialImage(act, idx = 0) {
  if (act?.imageUrl) return act.imageUrl;
  const fallback = [
    EDITORIAL_IMAGES.worshipHall,
    EDITORIAL_IMAGES.bibleStudy,
    EDITORIAL_IMAGES.fellowship,
  ];
  return fallback[idx % fallback.length];
}

function renderMediaImg(src, alt) {
  return `
    <span class="media-fallback-label">${escapeHtml(alt)}</span>
    <img
      src="${escapeHtml(src)}"
      alt="${escapeHtml(alt)}"
      referrerPolicy="no-referrer"
      loading="lazy"
      style="position:relative; z-index:1;"
      onerror="this.style.display='none'"
    />
  `;
}

/* -------------------------------------------------------------------------- */
/* Componentes reutilizáveis                                                  */
/* -------------------------------------------------------------------------- */

function renderAlertsBlock(alerts) {
  if (!alerts || alerts.length === 0) return '';
  return alerts
    .map((alert) => {
      const isDrop = alert.type === 'queda';
      return `
        <div class="alert-strip ${isDrop ? 'alert-strip-drop' : 'alert-strip-mult'}" role="status">
          <span class="alert-icon">${icon(isDrop ? 'trendingDown' : 'trendingUp', 16)}</span>
          <div>
            <span class="alert-label">Alerta de célula: ${escapeHtml(alert.label)}</span>
            <span>${escapeHtml(alert.detail)}</span>
          </div>
        </div>
      `;
    })
    .join('');
}

function cellSectorClass(sector) {
  const key = String(sector || '').toLowerCase();
  if (key === 'azul') return 'cell-sector-azul';
  if (key === 'verde') return 'cell-sector-verde';
  if (key === 'vermelho') return 'cell-sector-vermelho';
  return '';
}

function cellSectorDotClass(sector) {
  const key = String(sector || '').toLowerCase();
  if (key === 'azul') return 'cell-sector-dot-azul';
  if (key === 'verde') return 'cell-sector-dot-verde';
  if (key === 'vermelho') return 'cell-sector-dot-vermelho';
  return '';
}

function renderCellCard(cell, options = {}) {
  const {
    showAlerts = false,
    showWhatsApp = true,
    showManage = false,
    showCheckin = false,
  } = options;
  const summary = getCellSummary(cell);
  const sectorStripe = cellSectorClass(cell.sector);
  const dotClass = cellSectorDotClass(cell.sector);
  const canCheckin =
    showCheckin && Boolean(ui.authUser) && getRoleLevel(ui.role) >= getRoleLevel('lider');
  const leaderInTraining = String(cell.leaderInTraining || '').trim();

  const alertIndicator = showAlerts
    ? summary.hasDrop
      ? `<span class="cell-alert-dot" title="Queda de presença">${icon('trendingDown', 12)} Queda</span>`
      : summary.hasMultiplication
        ? `<span class="cell-alert-dot is-mult" title="Pronta para multiplicação">${icon('trendingUp', 12)} Mult.</span>`
        : ''
    : '';

  return `
    <article
      class="cell-card cell-card-compact ${sectorStripe}"
      role="button"
      tabindex="0"
      data-action="open-cell-detail"
      data-id="${escapeHtml(cell.id)}"
      data-show-whatsapp="${showWhatsApp ? '1' : '0'}"
      data-show-manage="${showManage ? '1' : '0'}"
      data-show-alerts="${showAlerts ? '1' : '0'}"
      aria-label="Ver detalhes da ${escapeHtml(cell.name)}"
    >
      <div class="cell-compact-top">
        <div style="min-width:0;">
          <h3 class="cell-name">${escapeHtml(cell.name)}</h3>
          <div class="cell-compact-meta">
            <span class="cell-sector-dot ${dotClass}" aria-hidden="true"></span>
            <span>${escapeHtml(cell.neighborhood)}</span>
            <span aria-hidden="true">·</span>
            <span>${escapeHtml(cell.schedule)}</span>
          </div>
          ${
            leaderInTraining
              ? `<span class="leader-training-badge">${icon('users', 11)} Treinamento: ${escapeHtml(leaderInTraining)}</span>`
              : ''
          }
        </div>
        <div class="cell-compact-right">
          ${alertIndicator}
          <span class="cell-count-chip" title="Membros fixos">
            ${icon('users', 12)}
            <span>${escapeHtml(cell.fixedMembers)}</span>
          </span>
        </div>
      </div>
      ${
        canCheckin
          ? `<div class="cell-card-actions">
              <button type="button" class="btn btn-outline btn-sm" data-action="open-cell-checkin" data-id="${escapeHtml(cell.id)}">
                ${icon('clipboard', 14)}
                <span>Registrar check-in</span>
              </button>
            </div>`
          : ''
      }
    </article>
  `;
}

function renderPixCard() {
  const { pixKey, pixKeyType, pixHolder, pixBank } = appState.church;
  return `
    <section class="card stack-md" aria-label="Chave Pix para dízimos e ofertas">
      <div>
        <h2 class="card-title">Dízimos e ofertas (Pix)</h2>
        <p class="card-desc">${escapeHtml(pixHolder)} · ${escapeHtml(pixBank)}</p>
      </div>
      <div class="pix-box">
        <div class="stack-sm" style="gap:2px;">
          <span class="field-hint">Chave (${escapeHtml(pixKeyType)})</span>
          <span class="pix-key">${escapeHtml(pixKey)}</span>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="copy-pix">
          ${icon('copy', 15)}
          <span>Copiar chave Pix</span>
        </button>
      </div>
    </section>
  `;
}

function renderEventBadge(badgeStatus) {
  if (badgeStatus === 'em_breve') {
    return `<span class="event-badge event-badge-soon">Em breve</span>`;
  }
  if (badgeStatus === 'destaque') {
    return `<span class="event-badge event-badge-featured">Destaque</span>`;
  }
  if (badgeStatus === 'encerrado') {
    return `<span class="event-badge event-badge-closed">Encerrado</span>`;
  }
  return '';
}

function formatEventSchedule(act) {
  const timeText = String(act.time || '').trim();
  const hasTime = timeText && timeText !== '—';
  if (act.isRecurring) {
    const day = act.weekday || 'Domingo';
    return hasTime ? `Fixo · Todo ${day} às ${timeText}` : `Fixo · Todo ${day}`;
  }
  const dateText = act.date ? formatDateBR(act.date) : 'Data a definir';
  return hasTime ? `${dateText} às ${timeText}` : dateText;
}

function renderActivitiesView(canManage = false) {
  const allowEdit = Boolean(canManage) && canManageEvents();
  const showPhotos = ui.role === 'visitante' || ui.role === 'membro';
  const recurring = [...appState.activities]
    .filter((a) => a.isRecurring && a.status !== 'realizada')
    .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'pt-BR'));
  const upcomingSingle = [...appState.activities]
    .filter((a) => !a.isRecurring && a.status === 'futura')
    .sort((a, b) => String(a.date || '9999-12-31').localeCompare(String(b.date || '9999-12-31')));
  const upcoming = [...recurring, ...upcomingSingle];
  const past = [...appState.activities]
    .filter((a) => a.status === 'realizada')
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const renderRow = (act, idx) => {
    const isConfirming = ui.confirmDelete?.type === 'act' && ui.confirmDelete?.id === act.id;
    const isInspire = act.tag === 'Inspire';
    const pixKeys =
      act.acceptsDonations && Array.isArray(act.pixKeys)
        ? act.pixKeys.filter((p) => p && String(p.key || '').trim())
        : [];
    const textContent = `
      <div class="item-row-inline">
        <div class="stack-sm" style="gap:4px; flex:1; min-width:0;">
          <div class="row-wrap" style="gap:6px; align-items:center;">
            <strong style="font-size:15px; font-weight:600; color:var(--text-primary);">${escapeHtml(act.title)}</strong>
            ${renderEventBadge(act.badgeStatus)}
            ${isInspire ? `<span class="inspire-tag">Inspire</span>` : ''}
          </div>
          <div class="meta-inline">
            <span>${escapeHtml(formatEventSchedule(act))}</span>
            <span aria-hidden="true">·</span>
            <span>${escapeHtml(act.location)}</span>
            <span aria-hidden="true">·</span>
            <span>${escapeHtml(act.category)}</span>
          </div>
          ${act.description ? `<p style="margin:2px 0 0; font-size:13px; color:var(--text-secondary);">${escapeHtml(act.description)}</p>` : ''}
          ${
            pixKeys.length > 0
              ? `<div class="event-pix-list" aria-label="Chaves Pix para doação">
                  ${pixKeys
                    .map(
                      (pk) => `
                    <div class="event-pix-row">
                      <div class="event-pix-info">
                        <span class="event-pix-label">${escapeHtml(pk.label || 'Pix')}</span>
                        <code class="event-pix-key">${escapeHtml(pk.key)}</code>
                      </div>
                      <button
                        type="button"
                        class="btn btn-outline btn-sm"
                        style="min-height:30px; padding:2px 9px; font-size:12px;"
                        data-action="copy-event-pix"
                        data-key="${escapeHtml(pk.key)}"
                        data-label="${escapeHtml(pk.label || 'Pix')}"
                      >
                        ${icon('copy', 12)}
                        <span>Copiar chave</span>
                      </button>
                    </div>`
                    )
                    .join('')}
                </div>`
              : act.acceptsDonations
                ? `<div class="event-pix-hint">${icon('wallet', 12)} <span>Aberto a doações via Pix — consulte a igreja ou edite para incluir as chaves.</span></div>`
                : ''
          }
        </div>
        ${
          allowEdit
            ? `<div class="row-wrap" style="gap:6px;">
                <button type="button" class="btn btn-outline btn-sm" data-action="open-edit-event" data-id="${escapeHtml(act.id)}">
                  ${icon('edit', 14)}
                  <span>Editar</span>
                </button>
                <button type="button" class="btn btn-outline btn-sm" data-action="toggle-activity-status" data-id="${escapeHtml(act.id)}">
                  ${icon('check', 14)}
                  <span>${act.status === 'futura' ? 'Marcar realizada' : 'Reabrir'}</span>
                </button>
                <button type="button" class="btn btn-danger btn-sm" data-action="ask-delete" data-type="act" data-id="${escapeHtml(act.id)}">
                  ${icon('trash', 14)}
                  <span>Excluir</span>
                </button>
              </div>`
            : ''
        }
      </div>
    `;

    return `
      <div class="item-row ${showPhotos ? 'editorial-enter' : ''}">
        ${
          showPhotos
            ? `<div class="activity-editorial-row">
                <div class="media-frame media-frame-scrim">
                  ${renderMediaImg(getActivityEditorialImage(act, idx), act.title)}
                  <div class="media-frame-caption">
                    <span>${escapeHtml(act.category || 'Agenda')}</span>
                  </div>
                </div>
                ${textContent}
              </div>`
            : textContent
        }
        ${
          isConfirming && allowEdit
            ? `<div class="inline-confirm">
                <span>Remover este evento da agenda?</span>
                <div class="row-wrap">
                  <button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Confirmar</button>
                  <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Cancelar</button>
                </div>
              </div>`
            : ''
        }
      </div>
    `;
  };

  const publicEmail = appState.church.publicEmail || 'ibve1962@gmail.com';

  return `
    <div class="page-header">
      <div class="row-between" style="flex-wrap:wrap; gap:10px; align-items:center;">
        <h1 class="page-title">Atividades</h1>
        ${
          allowEdit
            ? `<button type="button" class="btn btn-primary btn-sm" data-action="open-create-event">
                ${icon('calendar', 14)}
                <span>Criar evento</span>
              </button>`
            : ''
        }
      </div>
    </div>

    <section class="visit-info-card" aria-label="Horário de culto e endereço">
      <div class="visit-info-main">
        <span class="visit-info-time">${icon('clock', 15)} Culto: ${escapeHtml(appState.church.serviceSchedule || 'Domingo, 18h30')}</span>
        <span class="visit-info-address">${icon('mapPin', 14)} ${escapeHtml(appState.church.address || 'Rua Batuíra, 121 — Bangu, Rio de Janeiro')}</span>
        <a href="mailto:${escapeHtml(publicEmail)}" class="footer-contact-link" style="font-size:12px;">
          ${icon('mail', 13)}
          <span>${escapeHtml(publicEmail)}</span>
        </a>
      </div>
      <a
        href="${escapeHtml(appState.church.instagramUrl || 'https://www.instagram.com/ibvidaeesperanca/')}"
        target="_blank"
        rel="noopener noreferrer"
        class="footer-ig-link"
        style="font-size:12px;"
        aria-label="Instagram oficial Igreja Batista Vida e Esperança (IBVE)"
      >
        ${icon('instagram', 15)}
        <span>@ibvidaeesperanca</span>
      </a>
    </section>

    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('calendar', 16)} Frentes, encontros e missões IBVE</span>
          <span class="summary-sub">${IBVE_MINISTRY_HIGHLIGHTS.length} destaques da nossa caminhada</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body" style="padding-top:14px;">
        <div class="highlights-grid">
          ${IBVE_MINISTRY_HIGHLIGHTS.map((item) => {
            const imgSrc = EDITORIAL_IMAGES[item.imageKey] || EDITORIAL_IMAGES.worshipHall;
            return `
              <article class="highlight-card">
                <div class="highlight-cover">
                  <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.title)}" loading="lazy" referrerPolicy="no-referrer" />
                  <div class="highlight-cover-scrim">
                    <span class="highlight-cover-label">${escapeHtml(item.label)}</span>
                  </div>
                </div>
                <div class="highlight-body">
                  <strong class="highlight-title">${escapeHtml(item.title)}</strong>
                  <p class="highlight-detail">${escapeHtml(item.detail)}</p>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    </details>

    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('calendar', 16)} Próximas atividades e eventos</span>
          <span class="summary-sub">${upcoming.length} na agenda (${recurring.length} fixo(s))</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body">
        ${
          upcoming.length > 0
            ? `<div class="item-list">${upcoming.map(renderRow).join('')}</div>`
            : `<div class="empty-state">${icon('calendar', 24)}<span>Nenhum evento futuro cadastrado no momento.</span></div>`
        }
      </div>
    </details>

    <details class="collapsible">
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('clock', 16)} Atividades realizadas</span>
          <span class="summary-sub">${past.length} registrada(s) no histórico</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body">
        ${
          past.length > 0
            ? `<div class="item-list">${past.map(renderRow).join('')}</div>`
            : `<div class="empty-state">${icon('clock', 24)}<span>Nenhuma atividade realizada registrada.</span></div>`
        }
      </div>
    </details>

    ${ui.authUser && getRoleLevel(ui.role) >= getRoleLevel('membro') ? renderMinistrySchedulesSection() : ''}
  `;
}

function renderMinistrySchedulesSection() {
  const canManageSchedules =
    Boolean(ui.authUser) && getRoleLevel(ui.role) >= getRoleLevel('lider');
  const allSchedules = [...(appState.ministrySchedules || [])].sort((a, b) => {
    const dc = String(a.data_culto || '').localeCompare(String(b.data_culto || ''));
    if (dc !== 0) return dc;
    return String(a.horario || '').localeCompare(String(b.horario || ''));
  });
  const activeFilter =
    ui.scheduleMinistryFilter !== 'todos' && MINISTRY_OPTIONS.includes(ui.scheduleMinistryFilter)
      ? ui.scheduleMinistryFilter
      : 'todos';
  const conflictIds = detectScheduleConflicts(allSchedules);
  const filtered =
    activeFilter === 'todos'
      ? allSchedules
      : allSchedules.filter((s) => s.ministerio === activeFilter);
  const statusLabel = (st) =>
    SCHEDULE_STATUS_OPTIONS.find((o) => o.id === st)?.label || st || 'Pendente';

  return `
    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('users', 16)} Escalas de Ministérios</span>
          <span class="summary-sub">${allSchedules.length} escala(s)${conflictIds.size > 0 ? ` · ${conflictIds.size} alerta(s) de conflito` : ''}</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <div class="row-between" style="flex-wrap:wrap; gap:8px; align-items:center;">
          <select id="schedule-ministry-filter" class="select" style="width:auto; min-width:170px; min-height:36px; font-size:12px;" aria-label="Filtrar escalas por ministério">
            <option value="todos" ${activeFilter === 'todos' ? 'selected' : ''}>Todos os ministérios</option>
            ${MINISTRY_OPTIONS.map(
              (m) =>
                `<option value="${escapeHtml(m)}" ${activeFilter === m ? 'selected' : ''}>${escapeHtml(m)}</option>`
            ).join('')}
          </select>
          ${
            canManageSchedules
              ? `<button type="button" class="btn btn-primary btn-sm" data-action="open-new-schedule">
                  ${icon('calendar', 14)}
                  <span>Nova escala</span>
                </button>`
              : ''
          }
        </div>

        ${
          conflictIds.size > 0
            ? `<div class="alert-strip alert-strip-drop" role="status">
                <span class="alert-icon">${icon('alertTriangle', 15)}</span>
                <span>Atenção: há voluntário(s) escalado(s) em dois ministérios diferentes na mesma data e horário.</span>
              </div>`
            : ''
        }

        ${
          filtered.length > 0
            ? `<div class="item-list">
                ${filtered
                  .map((item) => {
                    const hasConflict = conflictIds.has(String(item.id || ''));
                    const isConfirming =
                      ui.confirmDelete?.type === 'schedule' && ui.confirmDelete?.id === item.id;
                    return `
                      <div class="item-row schedule-row ${hasConflict ? 'has-conflict' : ''}">
                        <div class="row-between" style="flex-wrap:wrap; gap:8px; align-items:flex-start;">
                          <div class="stack-sm" style="gap:3px; min-width:0; flex:1;">
                            <div class="row-wrap" style="gap:6px; align-items:center;">
                              <strong style="font-size:14px; font-weight:600;">${escapeHtml(item.voluntario_nome)}</strong>
                              <span class="doc-type-chip">${escapeHtml(item.ministerio)}</span>
                              <span class="schedule-status-badge is-${escapeHtml(item.status)}">${escapeHtml(statusLabel(item.status))}</span>
                              ${
                                hasConflict
                                  ? `<span class="schedule-conflict-badge">${icon('alertTriangle', 11)} Conflito de escala</span>`
                                  : ''
                              }
                            </div>
                            <div class="meta-inline">
                              <span class="mono" style="font-size:12px;">${escapeHtml(formatDateBR(item.data_culto))}</span>
                              <span aria-hidden="true">·</span>
                              <span>${escapeHtml(item.horario || '—')}</span>
                              ${item.evento_nome ? `<span aria-hidden="true">·</span><span>${escapeHtml(item.evento_nome)}</span>` : ''}
                            </div>
                          </div>
                          ${
                            canManageSchedules
                              ? `<div class="row-wrap" style="gap:6px;">
                                  ${
                                    isConfirming
                                      ? `<button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Confirmar</button>
                                         <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Cancelar</button>`
                                      : `<button type="button" class="btn btn-outline btn-sm" data-action="open-edit-schedule" data-id="${escapeHtml(item.id)}">
                                           ${icon('edit', 13)}
                                           <span>Editar</span>
                                         </button>
                                         <button type="button" class="btn btn-ghost btn-sm" style="padding:4px 6px;" data-action="ask-delete" data-type="schedule" data-id="${escapeHtml(item.id)}" aria-label="Excluir escala">
                                           ${icon('trash', 14)}
                                         </button>`
                                  }
                                </div>`
                              : ''
                          }
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : `<div class="empty-state">${icon('calendar', 24)}<span>Nenhuma escala registrada para este filtro.</span></div>`
        }
      </div>
    </details>
  `;
}

function renderGovernanceDocsSection() {
  if (!canManageLeadership()) return '';
  const docs = [...(appState.governanceDocs || [])].sort((a, b) =>
    String(b.data_reuniao || '').localeCompare(String(a.data_reuniao || ''))
  );
  return `
    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('fileText', 16)} Documentos e Decisões</span>
          <span class="summary-sub">${docs.length} registro(s) de liderança e governança</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <div class="row-between" style="flex-wrap:wrap; gap:8px; align-items:center;">
          <span class="field-hint" style="margin:0;">Registre decisões pastorais, reuniões de liderança e links de documentos oficiais.</span>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-new-governance-doc">
            ${icon('fileText', 14)}
            <span>Novo registro</span>
          </button>
        </div>
        ${
          docs.length > 0
            ? `<div class="item-list">
                ${docs
                  .map((doc) => {
                    const hasSafeLink = isSafeExternalUrl(doc.documento_url);
                    const isConfirming =
                      ui.confirmDelete?.type === 'gov-doc' && ui.confirmDelete?.id === doc.id;
                    return `
                      <div class="item-row">
                        <div class="row-between" style="flex-wrap:wrap; gap:8px; align-items:flex-start;">
                          <div class="stack-sm" style="gap:3px; min-width:0; flex:1;">
                            <div class="row-wrap" style="gap:6px; align-items:center;">
                              <strong style="font-size:14px; font-weight:600;">${escapeHtml(doc.titulo)}</strong>
                              <span class="doc-type-chip">${escapeHtml(doc.tipo || 'Reunião de Liderança')}</span>
                            </div>
                            <div class="meta-inline">
                              <span class="mono" style="font-size:12px;">${escapeHtml(formatDateBR(doc.data_reuniao))}</span>
                            </div>
                            ${doc.pauta_resumo ? `<p style="margin:2px 0 0; font-size:13px; color:var(--text-secondary); white-space:pre-line;">${escapeHtml(doc.pauta_resumo)}</p>` : ''}
                          </div>
                          <div class="row-wrap" style="gap:6px;">
                            ${
                              hasSafeLink
                                ? `<a href="${escapeHtml(doc.documento_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">
                                    ${icon('fileText', 13)}
                                    <span>Abrir documento</span>
                                  </a>`
                                : ''
                            }
                            ${
                              isConfirming
                                ? `<button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Confirmar</button>
                                   <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Cancelar</button>`
                                : `<button type="button" class="btn btn-outline btn-sm" data-action="open-edit-governance-doc" data-id="${escapeHtml(doc.id)}">
                                     ${icon('edit', 13)}
                                     <span>Editar</span>
                                   </button>
                                   <button type="button" class="btn btn-ghost btn-sm" style="padding:4px 6px;" data-action="ask-delete" data-type="gov-doc" data-id="${escapeHtml(doc.id)}" aria-label="Excluir registro">
                                     ${icon('trash', 14)}
                                   </button>`
                            }
                          </div>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : `<div class="empty-state">${icon('fileText', 24)}<span>Nenhum documento ou decisão registrada ainda.</span></div>`
        }
      </div>
    </details>
  `;
}

function resolveMembershipSector(req) {
  if (req?.sector && SECTORS.includes(req.sector)) return req.sector;
  const hay = `${req?.cellInterest || ''} ${req?.notes || ''}`.toLowerCase();
  for (const cell of appState.cells) {
    if (cell.name && hay.includes(String(cell.name).toLowerCase())) {
      return cell.sector;
    }
  }
  if (hay.includes('azul')) return 'Azul';
  if (hay.includes('verde')) return 'Verde';
  if (hay.includes('vermelho')) return 'Vermelho';
  return '';
}

const STAFF_ROLE_IDS = ['lider', 'supervisor', 'financeiro', 'pastor', 'desenvolvedor'];
const MEMBER_ROLE_FOR_STAGE = new Set(['membro', 'lider', 'supervisor', 'pastor', 'desenvolvedor']);

function normalizeStageOptionValue(rawStage) {
  const clean = String(rawStage ?? '').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  const match = MEMBER_STAGE_OPTIONS.find((opt) => opt.toLowerCase() === lower);
  return match || clean;
}

function resolveMemberStage(rawStage, roleBase) {
  const explicit = normalizeStageOptionValue(rawStage);
  if (explicit) return explicit;
  const roleId = normalizeRoleId(roleBase);
  return MEMBER_ROLE_FOR_STAGE.has(roleId) ? 'Membro' : 'Visitante';
}

function formatNameFromEmail(email) {
  const local = String(email || '').split('@')[0] || '';
  if (!local) return 'Membro IBVE';
  return local
    .replace(/[._-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getUnifiedMembershipRecords() {
  const roleByEmail = new Map();
  for (const perm of appState.emailPermissions || []) {
    const emailKey = String(perm?.email || '').trim().toLowerCase();
    if (!emailKey) continue;
    const approvalStatus = getProfileApprovalStatus(perm);
    if (approvalStatus === 'pendente' || approvalStatus === 'recusado') {
      continue;
    }
    const roleId = normalizeRoleId(perm?.baseRole ?? perm?.role_base);
    if (!STAFF_ROLE_IDS.includes(roleId) && roleId !== 'membro') continue;
    const roleObj = ROLES.find((r) => r.id === roleId);
    const sectorVal = perm.sector ?? perm.setor_designado ?? null;
    const cellIdVal = perm.cellId ?? perm.celula_designada_id ?? null;
    const linkedCell = cellIdVal ? appState.cells.find((c) => c.id === cellIdVal) : null;
    roleByEmail.set(emailKey, {
      perm,
      roleId,
      roleLabel: roleId === 'membro' ? 'Membro' : roleObj?.shortLabel || roleObj?.label || roleId,
      sector: sectorVal || linkedCell?.sector || '',
      cellId: cellIdVal || '',
      isActive: perm.ativo !== false,
      estagioMembro: resolveMemberStage(perm.estagio_membro, roleId),
      estagio_membro: String(perm.estagio_membro || '').trim() || null,
      dataNascimento: String(perm.data_nascimento || '').trim(),
      dataBatismo: String(perm.data_batismo || '').trim(),
      tipoEntrada: String(perm.tipo_entrada || '').trim(),
      observacoesPastorais: String(perm.observacoes_pastorais || '').trim(),
      linkedCell,
    });
  }

  const seenEmails = new Set();
  const baseRecords = (appState.membershipRequests || []).map((req) => {
    const emailKey = String(req?.email || '').trim().toLowerCase();
    const staffInfo = emailKey ? roleByEmail.get(emailKey) : null;
    if (emailKey) seenEmails.add(emailKey);
    if (staffInfo) {
      return {
        ...req,
        roleId: staffInfo.roleId,
        roleLabel: staffInfo.roleLabel,
        sector: req.sector || staffInfo.sector || '',
        cellId: staffInfo.cellId || '',
        profileId: staffInfo.perm?.id ? String(staffInfo.perm.id) : '',
        profileEmail: String(staffInfo.perm?.email || '').trim().toLowerCase(),
        isActive: staffInfo.isActive,
        estagioMembro: staffInfo.estagioMembro,
        estagio_membro: staffInfo.estagio_membro,
        dataNascimento: staffInfo.dataNascimento,
        dataBatismo: staffInfo.dataBatismo,
        tipoEntrada: staffInfo.tipoEntrada,
        observacoesPastorais: staffInfo.observacoesPastorais,
      };
    }
    const inferredStage = resolveMemberStage(
      req.estagio_membro ?? req.estagioMembro,
      req.role_base ?? req.roleId
    );
    return {
      ...req,
      estagioMembro: inferredStage,
      estagio_membro: String(req.estagio_membro || req.estagioMembro || '').trim() || null,
    };
  });

  const derivedMembers = [];
  for (const [emailKey, info] of roleByEmail.entries()) {
    if (seenEmails.has(emailKey)) continue;
    const {
      perm,
      roleId,
      roleLabel,
      sector,
      cellId,
      isActive,
      estagioMembro,
      estagio_membro,
      dataNascimento,
      dataBatismo,
      tipoEntrada,
      observacoesPastorais,
      linkedCell,
    } = info;
    const fullName =
      String(perm.nome || '').trim() ||
      (roleId === 'lider' && linkedCell?.leaderName ? linkedCell.leaderName : '') ||
      formatNameFromEmail(emailKey);
    derivedMembers.push({
      id: `perm_member_${perm.id || emailKey}`,
      profileId: perm.id ? String(perm.id) : '',
      profileEmail: String(perm.email || '').trim().toLowerCase(),
      isActive,
      estagioMembro,
      estagio_membro,
      dataNascimento,
      dataBatismo,
      tipoEntrada,
      observacoesPastorais,
      fullName,
      phone: linkedCell?.leaderPhone || '',
      email: perm.email,
      reason: roleId === 'membro' ? 'Membro cadastrado' : 'Membro com função',
      originChurch: '',
      cellInterest: linkedCell
        ? `${linkedCell.name} (${linkedCell.sector})`
        : sector
          ? `Setor ${sector}`
          : '',
      sector,
      cellId,
      notes: '',
      status: 'aprovada',
      createdAt: perm.createdAt || '2026-01-01',
      decisionNote: '',
      isFromProfile: true,
      roleId,
      roleLabel,
    });
  }

  return [...baseRecords, ...derivedMembers];
}

function renderPendingApprovalsBlock() {
  if (!canManageLeadership()) return '';
  const pendingSignups = getPendingSignupRequests().map((req) => ({
    kind: 'signup',
    id: String(req.id || ''),
    email: String(req.email || '').trim().toLowerCase(),
    fullName: String(req.nome || '').trim() || formatNameFromEmail(req.email),
    origin: 'Autocadastro',
    createdAt: req.createdAt || '',
  }));
  const pendingRequests = (appState.membershipRequests || [])
    .filter((r) => r && String(r.status || '').trim().toLowerCase() === 'pendente')
    .map((req) => ({
      kind: 'req',
      id: String(req.id || ''),
      email: String(req.email || '').trim(),
      fullName: String(req.fullName || '').trim() || 'Solicitante',
      origin: String(req.reason || '').trim() || 'Solicitação de membresia',
      createdAt: req.createdAt || '',
    }));

  const pendingAll = [...pendingSignups, ...pendingRequests].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );

  return `
    <section class="card stack-sm signup-pending-card" aria-label="Aguardando aprovação">
      <div class="row-between" style="flex-wrap:wrap; gap:8px; align-items:center;">
        <div class="row-wrap" style="gap:8px; align-items:center;">
          ${icon('users', 16)}
          <h2 class="section-title" style="margin:0; font-size:15px;">Aguardando aprovação</h2>
          <span class="chip ${pendingAll.length > 0 ? 'chip-blue' : 'chip-neutral'} tabular">${pendingAll.length}</span>
        </div>
      </div>

      ${
        pendingAll.length > 0
          ? `<div class="signup-pending-list">
              ${pendingAll
                .map((item) => {
                  const dateLabel = item.createdAt ? formatDateBR(item.createdAt) : 'Data não informada';
                  const emailPart = item.email ? `${escapeHtml(item.email)} · ` : '';
                  const approveAttrs =
                    item.kind === 'signup'
                      ? `data-action="open-approve-signup" data-id="${escapeHtml(item.id)}" data-email="${escapeHtml(item.email)}"`
                      : `data-action="open-decision" data-id="${escapeHtml(item.id)}" data-decision="aprovada"`;
                  const rejectAttrs =
                    item.kind === 'signup'
                      ? `data-action="reject-signup" data-id="${escapeHtml(item.id)}" data-email="${escapeHtml(item.email)}"`
                      : `data-action="open-decision" data-id="${escapeHtml(item.id)}" data-decision="recusada"`;
                  return `
                    <div class="signup-pending-row">
                      <div class="signup-pending-info">
                        <span class="signup-pending-name">${escapeHtml(item.fullName)}</span>
                        <span class="signup-pending-meta">${emailPart}${escapeHtml(item.origin)} · ${escapeHtml(dateLabel)}</span>
                      </div>
                      <div class="signup-pending-actions">
                        <button type="button" class="btn btn-green btn-sm" ${approveAttrs}>
                          ${icon('check', 14)}
                          <span>Aprovar</span>
                        </button>
                        <button type="button" class="btn btn-danger btn-sm" ${rejectAttrs}>
                          ${icon('x', 14)}
                          <span>Recusar</span>
                        </button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>`
          : `<div class="pending-empty-row">
              <span>Nenhuma solicitação pendente no momento.</span>
              <button type="button" class="btn btn-outline btn-sm" data-action="sync-supabase" ${ui.syncing ? 'disabled' : ''}>
                ${icon('refresh', 14)}
                <span>Atualizar</span>
              </button>
            </div>`
      }
    </section>
  `;
}

function renderRecentlyRejectedInnerHtml(items) {
  if (!items || items.length === 0) return '';
  return `
    <section class="card stack-sm rejected-recent-card" aria-label="Recusados recentemente">
      <div class="row-between" style="flex-wrap:wrap; gap:8px; align-items:center;">
        <div class="row-wrap" style="gap:8px; align-items:center;">
          ${icon('clipboard', 15)}
          <h2 class="section-title" style="margin:0; font-size:14px;">Recusados recentemente</h2>
          <span class="chip chip-neutral tabular">${items.length}</span>
        </div>
        <span class="rejected-recent-hint">Visível por 5 minutos</span>
      </div>
      <div class="signup-pending-list">
        ${items
          .map((item) => {
            const emailPart = item.email ? `${escapeHtml(item.email)} · ` : '';
            const timeLabel = formatRefusedTime(item.refusedAtMs);
            const approveAttrs =
              item.kind === 'signup'
                ? `data-action="open-approve-signup" data-id="${escapeHtml(item.id)}" data-email="${escapeHtml(item.email)}"`
                : `data-action="open-decision" data-id="${escapeHtml(item.id)}" data-decision="aprovada"`;
            return `
              <div class="signup-pending-row">
                <div class="signup-pending-info">
                  <span class="signup-pending-name">${escapeHtml(item.fullName)}</span>
                  <span class="signup-pending-meta">${emailPart}${escapeHtml(item.origin)}${timeLabel ? ` · Recusado às ${escapeHtml(timeLabel)}` : ''}</span>
                </div>
                <div class="signup-pending-actions">
                  <button type="button" class="btn btn-green btn-sm" ${approveAttrs}>
                    ${icon('check', 14)}
                    <span>Aprovar</span>
                  </button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

function renderMembershipQueue(canDecide = true) {
  const lockedSector = getLockedSector();
  const isLeadership = canManageLeadership();
  const unifiedRecords = getUnifiedMembershipRecords();
  const approvedBase = unifiedRecords.filter((r) => r.status === 'aprovada');
  const baseSource = lockedSector
    ? approvedBase.filter((r) => resolveMembershipSector(r) === lockedSector)
    : approvedBase;

  const effectiveSector = lockedSector || ui.membershipSector;
  const query = String(ui.membershipSearch || '').trim().toLowerCase();

  let list = baseSource;
  if (effectiveSector !== 'Todos') {
    list = list.filter((r) => resolveMembershipSector(r) === effectiveSector);
  }
  if (ui.membershipReason !== 'todas') {
    list = list.filter((r) => String(r.reason || '') === ui.membershipReason);
  }
  if (query) {
    list = list.filter((r) => {
      const hay = [
        r.fullName,
        r.email,
        r.roleLabel,
        r.phone,
        r.cellInterest,
        r.originChurch,
        r.notes,
        r.neighborhood,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(query);
    });
  }

  const filtered = [...list].sort((a, b) => {
    if (ui.membershipSort === 'az') {
      return String(a.fullName || '').localeCompare(String(b.fullName || ''), 'pt-BR', {
        sensitivity: 'base',
      });
    }
    if (ui.membershipSort === 'za') {
      return String(b.fullName || '').localeCompare(String(a.fullName || ''), 'pt-BR', {
        sensitivity: 'base',
      });
    }
    if (ui.membershipSort === 'antigos') {
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    }
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });

  const activeFilterCount =
    (!lockedSector && ui.membershipSector !== 'Todos' ? 1 : 0) +
    (ui.membershipReason !== 'todas' ? 1 : 0) +
    (ui.membershipSort !== 'recentes' ? 1 : 0);

  const sortOptions = [
    { id: 'az', label: 'Nome (A–Z)' },
    { id: 'za', label: 'Nome (Z–A)' },
    { id: 'recentes', label: 'Mais recentes' },
    { id: 'antigos', label: 'Mais antigos' },
  ];

  const recentRejected = isLeadership ? getRecentlyRejectedRecords() : [];

  return `
    <div class="page-header">
      <div class="row-between" style="flex-wrap:wrap; gap:10px;">
        <h1 class="page-title">Membresia</h1>
        ${renderDownloadMetricsButton()}
      </div>
    </div>

    ${isLeadership ? renderPendingApprovalsBlock() : ''}

    <section class="card stack-md" aria-label="Membros da IBVE">
      <div class="row-between" style="flex-wrap:wrap; gap:10px; align-items:center;">
        <div class="stack-sm" style="gap:2px;">
          <div class="row-wrap" style="gap:8px; align-items:center;">
            ${icon('users', 16)}
            <h2 class="section-title" style="margin:0; font-size:15px;">Membros da IBVE</h2>
            <span class="chip chip-neutral tabular">${baseSource.length}</span>
          </div>
          <div class="meta-inline">
            <span>${ui.membershipListOpen ? `${filtered.length} membro(s) exibido(s)` : `${baseSource.length} membro(s) · Lista recolhida`}</span>
          </div>
        </div>
        <button type="button" class="btn ${ui.membershipListOpen ? 'btn-outline' : 'btn-primary'} btn-sm" data-action="toggle-membership-list">
          ${icon(ui.membershipListOpen ? 'chevronDown' : 'users', 15)}
          <span>${ui.membershipListOpen ? 'Recolher lista' : 'Mostrar lista completa'}</span>
        </button>
      </div>

      ${
        ui.membershipListOpen
          ? `
        <div class="membership-toolbar" style="padding-top:10px; border-top:1px solid var(--border-hairline);">
          <div class="search-wrap">
            <span class="search-icon">${icon('search', 16)}</span>
            <input
              type="search"
              class="input"
              id="membership-search-input"
              placeholder="Buscar por nome, telefone ou bairro"
              value="${escapeHtml(ui.membershipSearch || '')}"
              aria-label="Buscar membro por nome, telefone ou bairro"
            />
          </div>

          <div class="filter-popover-wrap" id="membership-popover-wrap">
            <button
              type="button"
              class="filter-icon-btn ${ui.membershipPopoverOpen ? 'is-open' : ''} ${activeFilterCount > 0 ? 'has-active' : ''}"
              data-action="toggle-membership-popover"
              aria-label="Filtrar e ordenar"
              aria-expanded="${ui.membershipPopoverOpen ? 'true' : 'false'}"
              aria-haspopup="true"
            >
              ${icon('sliders', 18)}
              ${
                activeFilterCount > 0
                  ? `<span class="filter-active-dot" role="img" aria-label="${activeFilterCount} filtro(s) ativo(s)"></span>`
                  : ''
              }
            </button>

            ${
              ui.membershipPopoverOpen
                ? `<div class="filter-popover" role="dialog" aria-label="Opções de ordenação e filtros">
                    <div class="filter-popover-group">
                      <span class="filter-popover-label">Ordenação</span>
                      <div class="filter-option-list">
                        ${sortOptions
                          .map(
                            (opt) => `
                          <button
                            type="button"
                            class="filter-option-btn ${ui.membershipSort === opt.id ? 'is-active' : ''}"
                            data-action="sort-membership"
                            data-value="${escapeHtml(opt.id)}"
                          >${escapeHtml(opt.label)}</button>
                        `
                          )
                          .join('')}
                      </div>
                    </div>

                    <div class="filter-popover-group">
                      <span class="filter-popover-label">Setor</span>
                      ${
                        lockedSector
                          ? `<div class="row-wrap" style="gap:6px; align-items:center;">
                              ${icon('lock', 13)}
                              ${sectorBadge(lockedSector)}
                            </div>`
                          : `<div class="filter-option-list">
                              <button type="button" class="filter-option-btn ${ui.membershipSector === 'Todos' ? 'is-active' : ''}" data-action="filter-membership-sector" data-value="Todos">Todos</button>
                              ${SECTORS.map(
                                (sec) => `
                                <button
                                  type="button"
                                  class="filter-option-btn ${ui.membershipSector === sec ? 'is-active' : ''}"
                                  data-action="filter-membership-sector"
                                  data-value="${escapeHtml(sec)}"
                                >${escapeHtml(sec)}</button>
                              `
                              ).join('')}
                            </div>`
                      }
                    </div>

                    <div class="filter-popover-group">
                      <span class="filter-popover-label">Modalidade de entrada</span>
                      <div class="filter-option-list filter-option-list-col">
                        <button
                          type="button"
                          class="filter-option-btn ${ui.membershipReason === 'todas' ? 'is-active' : ''}"
                          data-action="filter-membership-reason"
                          data-value="todas"
                        >
                          <span>Todas</span>
                          ${ui.membershipReason === 'todas' ? icon('check', 13) : ''}
                        </button>
                        ${MEMBERSHIP_OPTIONS.map(
                          (opt) => `
                          <button
                            type="button"
                            class="filter-option-btn ${ui.membershipReason === opt ? 'is-active' : ''}"
                            data-action="filter-membership-reason"
                            data-value="${escapeHtml(opt)}"
                          >
                            <span>${escapeHtml(opt)}</span>
                            ${ui.membershipReason === opt ? icon('check', 13) : ''}
                          </button>
                        `
                        ).join('')}
                      </div>
                    </div>

                    <div class="filter-popover-footer">
                      <button type="button" class="filter-clear-btn" data-action="reset-membership-filters" ${activeFilterCount === 0 ? 'disabled' : ''}>
                        Limpar filtros
                      </button>
                      <button type="button" class="btn btn-outline btn-sm" style="min-height:30px; padding:2px 10px; font-size:12px;" data-action="toggle-membership-popover">
                        Fechar
                      </button>
                    </div>
                  </div>`
                : ''
            }
          </div>
        </div>

        ${
          filtered.length > 0
            ? `
          <div class="item-list">
            ${filtered
              .map(
                (req) => `
              <div class="item-row">
                <div class="row-between">
                  <div>
                    <div class="row-wrap" style="gap:6px; align-items:center;">
                      <strong style="font-size:15px; font-weight:600;">${escapeHtml(req.fullName)}</strong>
                      ${
                        req.roleLabel
                          ? `<span class="member-role-badge">${escapeHtml(req.roleLabel)}</span>`
                          : ''
                      }
                      <span class="member-stage-chip">${escapeHtml(
                        resolveMemberStage(req.estagio_membro ?? req.estagioMembro, req.role_base ?? req.roleId)
                      )}</span>
                    </div>
                    <div class="meta-inline">
                      <span>${escapeHtml(req.reason)}</span>
                      <span aria-hidden="true">·</span>
                      <span>${req.isFromProfile ? 'Vinculado ao perfil' : `Enviada em ${escapeHtml(formatDateBR(req.createdAt))}`}</span>
                    </div>
                  </div>
                  <span class="status-text ${req.isActive === false ? 'status-recusada' : 'status-aprovada'}">${req.isActive === false ? 'Inativo' : 'Ativo'}</span>
                </div>

                <div class="stack-sm" style="gap:3px; font-size:13px; color:var(--text-secondary);">
                  ${req.phone || req.email ? `<div>Contato: ${escapeHtml(req.phone || '—')}${req.email ? ` · ${escapeHtml(req.email)}` : ''}</div>` : ''}
                  ${req.originChurch ? `<div>Igreja de origem: <strong style="font-weight:500; color:var(--text-primary);">${escapeHtml(req.originChurch)}</strong></div>` : ''}
                  ${req.cellInterest ? `<div>Célula / setor: ${escapeHtml(req.cellInterest)}</div>` : ''}
                  ${req.notes ? `<div>Observações: ${escapeHtml(req.notes)}</div>` : ''}
                  ${req.decisionNote ? `<div style="color:var(--text-primary);">Parecer: ${escapeHtml(req.decisionNote)}</div>` : ''}
                </div>

                ${
                  isLeadership && (req.profileId || req.isActive !== false || (canDecide && !req.isFromProfile))
                    ? `
                  <div class="row-wrap" style="padding-top:4px; gap:8px;">
                    ${
                      req.profileId
                        ? `<button
                            type="button"
                            class="btn btn-outline btn-sm"
                            data-action="open-edit-member"
                            data-profile-id="${escapeHtml(req.profileId)}"
                            data-email="${escapeHtml(req.profileEmail || req.email || '')}"
                          >
                            ${icon('edit', 14)}
                            <span>Editar</span>
                          </button>`
                        : ''
                    }
                    ${
                      req.isActive !== false
                        ? `<button
                            type="button"
                            class="btn btn-outline btn-sm"
                            data-action="open-member-document"
                            data-name="${escapeHtml(req.fullName || '')}"
                            data-stage="${escapeHtml(resolveMemberStage(req.estagio_membro ?? req.estagioMembro, req.role_base ?? req.roleId))}"
                            data-baptism="${escapeHtml(req.dataBatismo || '')}"
                          >
                            ${icon('fileText', 14)}
                            <span>Gerar documento</span>
                          </button>`
                        : ''
                    }
                    ${
                      canDecide && !req.isFromProfile
                        ? `<button type="button" class="btn btn-danger btn-sm" data-action="open-decision" data-id="${escapeHtml(req.id)}" data-decision="recusada">
                            ${icon('x', 14)}
                            <span>Recusar</span>
                          </button>`
                        : ''
                    }
                  </div>
                `
                    : ''
                }
              </div>
            `
              )
              .join('')}
          </div>
        `
            : `<div class="empty-state">${icon('clipboard', 24)}<span>Nenhum membro encontrado para esta busca.</span></div>`
        }
      `
          : ''
      }
    </section>

    ${isLeadership ? `<div id="recent-rejected-section">${renderRecentlyRejectedInnerHtml(recentRejected)}</div>` : ''}
  `;
}

function renderFinanceSimulator(canEdit) {
  const sources = appState.financeSources || DEFAULT_INCOME_SOURCES;
  const scenarios = appState.financeScenarios || [];
  let active = scenarios.find((s) => s.id === ui.selectedScenarioId) || scenarios[0] || null;
  if (active) ui.selectedScenarioId = active.id;

  const months = Math.max(1, Math.min(24, Number(active?.months || 6)));
  const startingBalance = Number(active?.startingBalance || 0);
  const monthlyIncome = active
    ? sources.reduce((sum, src) => sum + Number(active.sources?.[src] || 0), 0)
    : 0;
  const fixedExp = Number(active?.fixedExpenses || 0);
  const flexExp = Number(active?.flexibleExpenses || 0);
  const monthlyExpense = fixedExp + flexExp;
  const monthlyNet = monthlyIncome - monthlyExpense;
  const projectedEnd = startingBalance + monthlyNet * months;
  const runway = monthlyNet < 0 ? Math.max(0, startingBalance / Math.abs(monthlyNet)) : null;

  const projection = [];
  let running = startingBalance;
  for (let i = 1; i <= months; i += 1) {
    running += monthlyNet;
    projection.push({ month: i, income: monthlyIncome, expense: monthlyExpense, net: monthlyNet, balance: running });
  }
  const maxAbs = Math.max(1, ...projection.map((p) => Math.abs(p.balance)), Math.abs(startingBalance));

  return `
    <div class="sim-notice" role="status">
      ${icon('sliders', 16)}
      <span>Simulação isolada: os cenários abaixo <strong>não alteram o caixa real</strong> da igreja.</span>
    </div>

    <section class="card stack-md">
      <div class="row-between">
        <div class="field" style="min-width:220px; flex:1; max-width:340px;">
          <label class="label" for="scenario-select">Cenário selecionado</label>
          <select class="select" id="scenario-select">
            ${scenarios
              .map(
                (s) =>
                  `<option value="${escapeHtml(s.id)}" ${s.id === active?.id ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.months)} meses)</option>`
              )
              .join('')}
          </select>
        </div>
        ${
          canEdit
            ? `<div class="row-wrap" style="align-self:flex-end;">
                <button type="button" class="btn btn-outline btn-sm" data-action="new-scenario">
                  ${icon('plus', 14)}
                  <span>Novo cenário</span>
                </button>
                ${
                  scenarios.length > 1 && active
                    ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-scenario" data-id="${escapeHtml(active.id)}">
                        ${icon('trash', 14)}
                        <span>Remover</span>
                      </button>`
                    : ''
                }
              </div>`
            : ''
        }
      </div>

      ${
        active
          ? `
        <form id="form-scenario" class="form-grid form-grid-3">
          <div class="field">
            <label class="label" for="scen-name">Nome do cenário</label>
            <input class="input" id="scen-name" name="name" ${canEdit ? '' : 'disabled'} required value="${escapeHtml(active.name)}" />
          </div>
          <div class="field">
            <label class="label" for="scen-start">Saldo inicial projetado (R$)</label>
            <input class="input mono" id="scen-start" name="startingBalance" type="number" step="0.01" ${canEdit ? '' : 'disabled'} value="${escapeHtml(startingBalance)}" />
          </div>
          <div class="field">
            <label class="label" for="scen-months">Horizonte</label>
            <select class="select" id="scen-months" name="months" ${canEdit ? '' : 'disabled'}>
              ${[3, 6, 12]
                .map((m) => `<option value="${m}" ${months === m ? 'selected' : ''}>${m} meses</option>`)
                .join('')}
            </select>
          </div>

          <div class="field field-full">
            <span class="label">Entradas mensais estimadas por fonte</span>
          </div>
          ${sources
            .map(
              (src) => `
            <div class="field">
              <label class="label" for="scen-src-${escapeHtml(src)}">${escapeHtml(src)} (R$/mês)</label>
              <input class="input mono" id="scen-src-${escapeHtml(src)}" name="src__${escapeHtml(src)}" type="number" step="0.01" min="0" ${canEdit ? '' : 'disabled'} value="${escapeHtml(active.sources?.[src] ?? 0)}" />
            </div>
          `
            )
            .join('')}

          <div class="field field-full">
            <span class="label">Saídas mensais estimadas</span>
          </div>
          <div class="field">
            <label class="label" for="scen-fixed">Gastos fixos (R$/mês)</label>
            <input class="input mono" id="scen-fixed" name="fixedExpenses" type="number" step="0.01" min="0" ${canEdit ? '' : 'disabled'} value="${escapeHtml(fixedExp)}" />
          </div>
          <div class="field">
            <label class="label" for="scen-flex">Gastos flexíveis (R$/mês)</label>
            <input class="input mono" id="scen-flex" name="flexibleExpenses" type="number" step="0.01" min="0" ${canEdit ? '' : 'disabled'} value="${escapeHtml(flexExp)}" />
          </div>
          ${
            canEdit
              ? `<div class="field-full">
                  <button type="submit" class="btn btn-primary btn-sm">
                    ${icon('check', 14)}
                    <span>Salvar e recalcular cenário</span>
                  </button>
                </div>`
              : ''
          }
        </form>
      `
          : `<div class="empty-state">${icon('sliders', 24)}<span>Nenhum cenário cadastrado.</span></div>`
      }
    </section>

    <div class="stats-grid stats-grid-4">
      <div class="stat-card">
        <span class="stat-label">Entradas / mês</span>
        <span class="stat-value stat-value-sm stat-green mono">${escapeHtml(formatBRL(monthlyIncome))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Saídas / mês</span>
        <span class="stat-value stat-value-sm stat-danger mono">${escapeHtml(formatBRL(monthlyExpense))}</span>
        <span class="stat-note">Fixos ${escapeHtml(formatBRL(fixedExp))} · Flex. ${escapeHtml(formatBRL(flexExp))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Resultado mensal</span>
        <span class="stat-value stat-value-sm ${monthlyNet >= 0 ? 'stat-green' : 'stat-danger'} mono">${monthlyNet >= 0 ? '+' : ''}${escapeHtml(formatBRL(monthlyNet))}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Saldo em ${months} meses</span>
        <span class="stat-value stat-value-sm ${projectedEnd >= 0 ? 'stat-blue' : 'stat-danger'} mono">${escapeHtml(formatBRL(projectedEnd))}</span>
        <span class="stat-note">${runway !== null ? `Cobertura: ${runway.toFixed(1)} mês(es)` : 'Projeção sustentável'}</span>
      </div>
    </div>

    <section class="card stack-md">
      <h2 class="card-title">Projeção mês a mês</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Mês</th>
              <th class="num">Entradas</th>
              <th class="num">Saídas</th>
              <th class="num">Saldo acumulado</th>
              <th style="min-width:120px;">Tendência</th>
            </tr>
          </thead>
          <tbody>
            ${projection
              .map((p) => {
                const pct = Math.max(4, Math.min(100, Math.round((Math.abs(p.balance) / maxAbs) * 100)));
                const barClass = p.balance >= 0 ? 'bar-verde' : 'bar-vermelho';
                return `
                  <tr>
                    <td class="tabular">Mês ${p.month}</td>
                    <td class="num mono stat-green">${escapeHtml(formatBRL(p.income))}</td>
                    <td class="num mono stat-danger">${escapeHtml(formatBRL(p.expense))}</td>
                    <td class="num mono ${p.balance >= 0 ? 'stat-blue' : 'stat-danger'}"><strong>${escapeHtml(formatBRL(p.balance))}</strong></td>
                    <td>
                      <div class="bar-track">
                        <div class="bar-fill ${barClass}" style="width:${pct}%;"></div>
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const MONTH_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

function formatMonthYearLabel(ym) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!match) return String(ym || 'Todos os períodos');
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  return `${MONTH_NAMES_PT[monthIdx]} / ${match[1]}`;
}

function formatMonthShort(ym) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!match) return String(ym || '');
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  return `${MONTH_SHORT_PT[monthIdx]}/${match[1].slice(2)}`;
}

function getFinancePeriods(txs) {
  const set = new Set();
  for (const tx of txs || []) {
    const ym = String(tx.date || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
  }
  return [...set].sort((a, b) => b.localeCompare(a));
}

function formatCompactBRL(value) {
  const num = Number(value || 0);
  if (num >= 1000) {
    const k = num / 1000;
    return `R$ ${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1).replace('.', ',')}k`;
  }
  return `R$ ${Math.round(num)}`;
}

function renderFinanceComparisonChart(allTxs, selectedPeriod) {
  const periodsAsc = getFinancePeriods(allTxs).slice(0, 6).reverse();
  if (periodsAsc.length === 0) return '';

  const buckets = periodsAsc.map((ym) => {
    let income = 0;
    let expense = 0;
    for (const tx of allTxs) {
      if (String(tx.date || '').slice(0, 7) !== ym) continue;
      if (tx.type === 'entrada') income += Number(tx.amount || 0);
      else if (tx.type === 'saida') expense += Number(tx.amount || 0);
    }
    return { ym, income, expense };
  });

  const maxValue = Math.max(
    1,
    ...buckets.flatMap((b) => [b.income, b.expense])
  );

  return `
    <div class="finance-chart-card" aria-label="Gráfico de entradas versus saídas">
      <div class="finance-chart-head">
        <span class="finance-chart-title">Entradas vs Saídas</span>
        <div class="finance-chart-legend">
          <span class="finance-legend-item">
            <span class="finance-legend-dot is-income" aria-hidden="true"></span>
            Entradas
          </span>
          <span class="finance-legend-item">
            <span class="finance-legend-dot is-expense" aria-hidden="true"></span>
            Saídas
          </span>
        </div>
      </div>
      <div class="finance-chart-grid">
        ${buckets
          .map((b) => {
            const incomePct = b.income > 0 ? Math.max(4, Math.round((b.income / maxValue) * 100)) : 0;
            const expensePct = b.expense > 0 ? Math.max(4, Math.round((b.expense / maxValue) * 100)) : 0;
            const isSelected = selectedPeriod === b.ym;
            return `
              <button
                type="button"
                class="finance-chart-col ${isSelected ? 'is-selected' : ''}"
                data-action="select-finance-period"
                data-value="${escapeHtml(b.ym)}"
                title="${escapeHtml(`${formatMonthYearLabel(b.ym)} · Entradas: ${formatBRL(b.income)} · Saídas: ${formatBRL(b.expense)}`)}"
              >
                <div class="finance-chart-bars">
                  <div class="finance-bar is-income" style="height:${incomePct}%;"></div>
                  <div class="finance-bar is-expense" style="height:${expensePct}%;"></div>
                </div>
                <span class="finance-chart-month">${escapeHtml(formatMonthShort(b.ym))}</span>
                <div class="finance-chart-values">
                  <span class="is-income">${escapeHtml(formatCompactBRL(b.income))}</span>
                  <span class="is-expense">${escapeHtml(formatCompactBRL(b.expense))}</span>
                </div>
              </button>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

function isSafeExternalUrl(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getTxCostCenter(tx) {
  const raw = String(tx?.centroCusto || tx?.centro_custo || '').trim();
  return raw || DEFAULT_COST_CENTER;
}

function canViewFinanceClosing() {
  return getRoleLevel(ui.role) >= getRoleLevel('financeiro');
}

function renderFinanceView(canEdit = false) {
  const allTxs = appState.financeTransactions || [];
  const periods = getFinancePeriods(allTxs);
  if (ui.financePeriod !== 'todos' && !periods.includes(ui.financePeriod)) {
    ui.financePeriod = 'todos';
  }
  const activePeriod = ui.financePeriod || 'todos';
  const periodTxs =
    activePeriod === 'todos'
      ? allTxs
      : allTxs.filter((t) => String(t.date || '').slice(0, 7) === activePeriod);

  const costCenterBalances = computeCostCenterBalances(periodTxs);
  const availableCostCenters = new Set(costCenterBalances.map((item) => item.costCenter));
  const activeCostCenter =
    ui.financeCostCenterFilter !== 'todos' &&
    availableCostCenters.has(ui.financeCostCenterFilter)
      ? ui.financeCostCenterFilter
      : 'todos';
  const totals = computeFinanceTotals(ui.financeSubTab === 'simulador' ? allTxs : periodTxs);

  const sources = appState.financeSources || DEFAULT_INCOME_SOURCES;
  const expenseCats = appState.expenseCategories || DEFAULT_EXPENSE_CATEGORIES;
  const sorted = [...periodTxs].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const filteredByType =
    ui.financeFilter === 'todos' ? sorted : sorted.filter((t) => t.type === ui.financeFilter);
  const filtered =
    activeCostCenter === 'todos'
      ? filteredByType
      : filteredByType.filter((t) => getTxCostCenter(t) === activeCostCenter);

  const headerActions = `
    <div class="row-wrap" style="gap:8px; align-items:center;">
      ${
        canViewFinanceClosing()
          ? `<button type="button" class="btn btn-outline btn-sm" data-action="open-finance-closing">
              ${icon('clipboard', 15)}
              <span>Fechamento do Mês</span>
            </button>`
          : ''
      }
      ${renderDownloadMetricsButton('financeiro')}
    </div>
  `;

  const periodBar =
    periods.length > 0
      ? `
      <div class="finance-period-bar">
        <div class="finance-period-select-wrap">
          <label class="label" for="finance-period-select" style="margin:0; font-size:12px;">Período:</label>
          <select id="finance-period-select" class="select finance-period-select" aria-label="Filtrar financeiro por mês e ano">
            <option value="todos" ${activePeriod === 'todos' ? 'selected' : ''}>Todos os períodos</option>
            ${periods
              .map(
                (ym) =>
                  `<option value="${escapeHtml(ym)}" ${activePeriod === ym ? 'selected' : ''}>${escapeHtml(formatMonthYearLabel(ym))}</option>`
              )
              .join('')}
          </select>
        </div>
        ${
          activePeriod !== 'todos'
            ? `<button type="button" class="btn btn-ghost btn-sm" data-action="select-finance-period" data-value="todos">Ver todos</button>`
            : `<span style="font-size:12px; color:var(--text-muted);">${periodTxs.length} lançamento(s)</span>`
        }
      </div>
    `
      : '';

  const quickActionsBar = canEdit
    ? `
      <div class="finance-quick-actions">
        <button type="button" class="btn-quick-tx btn-quick-income" data-action="open-finance-entry" data-tx-type="entrada">
          ${icon('plus', 20)}
          <span>Nova Entrada</span>
        </button>
        <button type="button" class="btn-quick-tx btn-quick-expense" data-action="open-finance-entry" data-tx-type="saida">
          ${icon('minus', 20)}
          <span>Nova Saída</span>
        </button>
      </div>
      ${
        ui.lastFinanceConfirmation
          ? `<div class="finance-success-banner" role="status">
              <div class="row-wrap" style="gap:8px; align-items:center;">
                ${icon('check', 18)}
                <span>${escapeHtml(ui.lastFinanceConfirmation)}</span>
              </div>
              <button type="button" class="icon-btn" style="width:30px; height:30px;" data-action="dismiss-finance-confirmation" aria-label="Fechar aviso">
                ${icon('x', 15)}
              </button>
            </div>`
          : ''
      }
    `
    : '';

  const kpiStrip = `
    <div class="finance-kpi-strip" aria-label="Resumo financeiro">
      <div class="finance-kpi-item">
        <span class="finance-kpi-label">Entradas</span>
        <span class="finance-kpi-value is-income">${escapeHtml(formatBRL(totals.income))}</span>
      </div>
      <div class="finance-kpi-item">
        <span class="finance-kpi-label">Saídas</span>
        <span class="finance-kpi-value is-expense">${escapeHtml(formatBRL(totals.expense))}</span>
      </div>
      <div class="finance-kpi-item">
        <span class="finance-kpi-label">Saldo</span>
        <span class="finance-kpi-value ${totals.balance >= 0 ? 'is-income' : 'is-expense'}">${escapeHtml(formatBRL(totals.balance))}</span>
      </div>
    </div>
  `;

  const costCenterSummary = `
    <section class="card stack-sm" aria-label="Saldo por Centro de Custo">
      <div class="row-between" style="flex-wrap:wrap; gap:6px; align-items:center;">
        <h2 class="section-title" style="margin:0; font-size:14px;">Saldo por Centro de Custo</h2>
        ${
          activeCostCenter !== 'todos'
            ? `<button type="button" class="btn btn-ghost btn-sm" data-action="filter-finance-cost-center" data-value="todos">Mostrar todos</button>`
            : `<span style="font-size:11px; color:var(--text-muted);">Clique em uma verba para filtrar</span>`
        }
      </div>
      <div class="cost-center-grid">
        ${costCenterBalances
          .map((item) => {
            const isSelected = activeCostCenter === item.costCenter;
            return `
              <button
                type="button"
                class="cost-center-card ${isSelected ? 'is-active' : ''}"
                data-action="filter-finance-cost-center"
                data-value="${escapeHtml(isSelected ? 'todos' : item.costCenter)}"
              >
                <span class="cost-center-card-name">${escapeHtml(item.costCenter)}</span>
                <span class="cost-center-card-balance ${item.balance >= 0 ? 'stat-green' : 'stat-danger'}">${escapeHtml(formatBRL(item.balance))}</span>
                <span class="cost-center-card-meta">Ent.: ${escapeHtml(formatBRL(item.income))} · Saí.: ${escapeHtml(formatBRL(item.expense))}</span>
              </button>
            `;
          })
          .join('')}
      </div>
    </section>
  `;

  const subTabNav = `
    <div class="filter-bar">
      <div class="segmented" role="tablist" aria-label="Alternar caixa real e simulador">
        <button type="button" class="seg-btn ${ui.financeSubTab === 'caixa' ? 'is-active' : ''}" data-action="switch-finance-subtab" data-value="caixa">
          Caixa real
        </button>
        <button type="button" class="seg-btn ${ui.financeSubTab === 'simulador' ? 'is-active' : ''}" data-action="switch-finance-subtab" data-value="simulador">
          Simulador de cenários
        </button>
      </div>
    </div>
  `;

  if (ui.financeSubTab === 'simulador') {
    return `
      <div class="page-header">
        <div class="row-between" style="flex-wrap:wrap; gap:10px; align-items:center;">
          <h1 class="page-title">Financeiro</h1>
          ${headerActions}
        </div>
      </div>
      ${kpiStrip}
      ${quickActionsBar}
      ${subTabNav}
      ${renderFinanceSimulator(canEdit)}
    `;
  }

  return `
    <div class="page-header">
      <div class="row-between" style="flex-wrap:wrap; gap:10px; align-items:center;">
        <h1 class="page-title">Financeiro</h1>
        ${headerActions}
      </div>
    </div>

    ${kpiStrip}
    ${quickActionsBar}
    ${periodBar}
    ${costCenterSummary}
    ${renderFinanceComparisonChart(allTxs, activePeriod)}
    ${subTabNav}

    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('wallet', 16)} Lançamentos recentes</span>
          <span class="summary-sub">${filtered.length} registro(s)${activePeriod !== 'todos' ? ` · ${escapeHtml(formatMonthYearLabel(activePeriod))}` : ''}${activeCostCenter !== 'todos' ? ` · ${escapeHtml(activeCostCenter)}` : ''}</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body">
        <div class="filter-bar row-between" style="padding:14px 0 8px; flex-wrap:wrap; gap:8px; align-items:center;">
          <div class="segmented" role="tablist" aria-label="Filtrar lançamentos financeiros">
            <button type="button" class="seg-btn ${ui.financeFilter === 'todos' ? 'is-active' : ''}" data-action="filter-finance" data-value="todos">Todos</button>
            <button type="button" class="seg-btn ${ui.financeFilter === 'entrada' ? 'is-active' : ''}" data-action="filter-finance" data-value="entrada">Entradas</button>
            <button type="button" class="seg-btn ${ui.financeFilter === 'saida' ? 'is-active' : ''}" data-action="filter-finance" data-value="saida">Saídas</button>
          </div>
          <select id="finance-cost-center-filter" class="select" style="width:auto; min-width:190px; min-height:36px; font-size:12px;" aria-label="Filtrar por Centro de Custo">
            <option value="todos" ${activeCostCenter === 'todos' ? 'selected' : ''}>Todos os centros de custo</option>
            ${COST_CENTER_OPTIONS.map(
              (cc) =>
                `<option value="${escapeHtml(cc)}" ${activeCostCenter === cc ? 'selected' : ''}>${escapeHtml(cc)}</option>`
            ).join('')}
          </select>
        </div>

        ${
          filtered.length > 0
            ? `
          <div class="recent-tx-list">
            ${filtered
              .map((tx) => {
                const isConfirming = ui.confirmDelete?.type === 'tx' && ui.confirmDelete?.id === tx.id;
                const isIncome = tx.type === 'entrada';
                const costCenter = getTxCostCenter(tx);
                const receiptUrl = String(tx.comprovanteUrl || tx.comprovante_url || '').trim();
                const hasSafeUrl = isSafeExternalUrl(receiptUrl);
                const hasReceipt = Boolean(tx.receipt?.dataUrl || tx.receipt?.storagePath);
                const receiptUrlLink = hasSafeUrl
                  ? `<a href="${escapeHtml(receiptUrl)}" target="_blank" rel="noopener noreferrer" class="receipt-link" title="Abrir link do comprovante">
                      ${icon('fileText', 13)}
                      <span>Link</span>
                    </a>`
                  : '';
                const receiptAction = hasReceipt
                  ? `<button type="button" class="receipt-link" data-action="download-receipt" data-id="${escapeHtml(tx.id)}" title="${escapeHtml(tx.receipt.fileName || 'nota.pdf')}">
                      ${icon('fileText', 13)}
                      <span>PDF</span>
                    </button>`
                  : canEdit && !hasSafeUrl
                    ? `<label class="btn btn-outline btn-sm" style="cursor:pointer; min-height:28px; padding:2px 8px; font-size:11px;">
                        ${icon('upload', 12)}
                        <span>PDF</span>
                        <input type="file" class="file-input-hidden" data-action="attach-receipt" data-id="${escapeHtml(tx.id)}" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" />
                      </label>`
                    : !hasSafeUrl
                      ? `<span class="tx-status-muted">Sem comprovante</span>`
                      : '';
                const originText = tx.description
                  ? tx.category && tx.description !== tx.category
                    ? `${tx.category} — ${tx.description}`
                    : tx.description
                  : tx.category || (isIncome ? 'Entrada' : 'Saída');
                const payMethod = tx.paymentMethod || '';
                return `
                  <div class="recent-tx-row">
                    <div class="recent-tx-inline" style="flex:1;">
                      <span class="recent-tx-date">${escapeHtml(formatDateBR(tx.date))}</span>
                      <span class="recent-tx-sep" aria-hidden="true">·</span>
                      <span class="recent-tx-title" style="white-space:normal;">${escapeHtml(originText)}</span>
                      <span class="recent-tx-sep" aria-hidden="true">·</span>
                      <span class="cost-center-chip">${escapeHtml(costCenter)}</span>
                      ${
                        payMethod
                          ? `<span class="recent-tx-sep" aria-hidden="true">·</span><span class="pay-chip">${escapeHtml(payMethod)}</span>`
                          : ''
                      }
                    </div>
                    <div class="recent-tx-right">
                      <span class="recent-tx-amount ${isIncome ? 'stat-green' : 'stat-danger'}">
                        ${isIncome ? '+' : '-'} ${escapeHtml(formatBRL(tx.amount))}
                      </span>
                      <span class="recent-tx-sep" aria-hidden="true">·</span>
                      ${receiptUrlLink}
                      ${receiptAction}
                      ${
                        canEdit
                          ? isConfirming
                            ? `<div class="row-wrap" style="gap:4px;">
                                <button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Sim</button>
                                <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Não</button>
                              </div>`
                            : `<button type="button" class="btn btn-ghost btn-sm" style="padding:4px 6px;" data-action="edit-finance-entry" data-id="${escapeHtml(tx.id)}" aria-label="Editar lançamento" title="Editar">
                                ${icon('edit', 14)}
                              </button>
                              <button type="button" class="btn btn-ghost btn-sm" style="padding:4px 6px;" data-action="ask-delete" data-type="tx" data-id="${escapeHtml(tx.id)}" aria-label="Excluir lançamento" title="Excluir">
                                ${icon('trash', 14)}
                              </button>`
                          : ''
                      }
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
            : `<div class="empty-state">${icon('wallet', 24)}<span>Nenhum lançamento registrado para o filtro selecionado.</span></div>`
        }
      </div>
    </details>

    ${
      canEdit
        ? `
      <details class="collapsible">
        <summary>
          <div class="summary-left">
            <span class="summary-title">${icon('sliders', 16)} Fontes de entrada e categorias de gasto</span>
            <span class="summary-sub">${sources.length} fonte(s) · ${expenseCats.length} categoria(s)</span>
          </div>
          <span class="summary-chevron">${icon('chevronDown', 18)}</span>
        </summary>
        <div class="collapsible-body stack-md" style="padding-top:14px;">
          <div class="stack-sm">
            <span class="label">Fontes de entrada</span>
            <div class="source-chip-list">
              ${sources
                .map((src) => {
                  const isDefault = DEFAULT_INCOME_SOURCES.includes(src);
                  return `
                    <span class="source-chip">
                      <span>${escapeHtml(src)}</span>
                      ${
                        !isDefault
                          ? `<button type="button" data-action="remove-finance-source" data-value="${escapeHtml(src)}" aria-label="Remover fonte ${escapeHtml(src)}">${icon('x', 12)}</button>`
                          : ''
                      }
                    </span>
                  `;
                })
                .join('')}
            </div>
            <form id="form-finance-source" class="row-wrap" style="gap:8px;">
              <input class="input" name="sourceName" required placeholder="Nova fonte (ex.: Bazar, Livraria)" style="max-width:280px;" />
              <button type="submit" class="btn btn-outline btn-sm">
                ${icon('plus', 14)}
                <span>Adicionar fonte</span>
              </button>
            </form>
          </div>

          <div class="stack-sm" style="padding-top:10px; border-top:1px solid var(--border-hairline);">
            <span class="label">Categorias de gasto</span>
            <div class="source-chip-list">
              ${expenseCats
                .map((cat) => {
                  const isDefault = DEFAULT_EXPENSE_CATEGORIES.includes(cat);
                  return `
                    <span class="source-chip">
                      <span>${escapeHtml(cat)}</span>
                      ${
                        !isDefault
                          ? `<button type="button" data-action="remove-expense-category" data-value="${escapeHtml(cat)}" aria-label="Remover categoria ${escapeHtml(cat)}">${icon('x', 12)}</button>`
                          : ''
                      }
                    </span>
                  `;
                })
                .join('')}
            </div>
            <form id="form-expense-category" class="row-wrap" style="gap:8px;">
              <input class="input" name="categoryName" required placeholder="Nova categoria de gasto" style="max-width:280px;" />
              <button type="submit" class="btn btn-outline btn-sm">
                ${icon('plus', 14)}
                <span>Adicionar categoria</span>
              </button>
            </form>
          </div>
        </div>
      </details>
    `
        : ''
    }
    ${renderPixCard()}
  `;
}

/* -------------------------------------------------------------------------- */
/* Telas por Perfil                                                           */
/* -------------------------------------------------------------------------- */

function renderInspireSchoolView() {
  const unlocked = Boolean(ui.authUser) && getRoleLevel(ui.role) >= getRoleLevel('membro');
  const canEditLessons = isDeveloper();
  const rawYt = appState.inspireSchool?.youtubeUrl || '';
  const embedUrl = toYouTubeEmbedUrl(rawYt);
  const tracks = appState.inspireSchool?.tracks || [];
  const defaultCovers = [
    EDITORIAL_IMAGES.bibleStudy,
    EDITORIAL_IMAGES.cellLivingRoom,
    EDITORIAL_IMAGES.fellowship,
  ];

  const renderLessonCard = (t, idx) => {
    const coverSrc = t.coverUrl || defaultCovers[idx % defaultCovers.length];
    const hasVideo = Boolean(toYouTubeEmbedUrl(t.youtubeUrl || ''));
    const tagText = hasVideo ? 'Novidade' : 'Em construção';
    const tagClass = hasVideo ? 'is-novidade' : 'is-construcao';
    const progressPct = unlocked ? (hasVideo ? 40 : idx === 0 ? 25 : 0) : 0;

    return `
      <article class="inspire-lesson-card ${unlocked ? '' : 'is-locked'}">
        <div class="inspire-thumb-wrap">
          <img
            class="inspire-thumb-media"
            src="${escapeHtml(coverSrc)}"
            alt="${escapeHtml(t.title)}"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
          <span class="inspire-thumb-tag ${tagClass}">${tagText}</span>
          ${
            !unlocked
              ? `<div class="inspire-lock-overlay" aria-label="Conteúdo bloqueado">
                  <div class="inspire-lock-circle">${icon('lock', 18)}</div>
                </div>`
              : ''
          }
        </div>
        <div class="inspire-progress-track" aria-hidden="true">
          <div class="inspire-progress-fill" style="width:${progressPct}%;"></div>
        </div>
        <div class="inspire-lesson-body">
          <div class="row-between" style="align-items:flex-start; gap:8px;">
            <h3 class="inspire-lesson-title">${escapeHtml(t.title)}</h3>
            ${
              unlocked && canEditLessons
                ? `<button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px;" data-action="delete-inspire-aula" data-id="${escapeHtml(t.id)}" aria-label="Remover aula">
                    ${icon('trash', 13)}
                  </button>`
                : ''
            }
          </div>
          ${t.summary ? `<p class="inspire-lesson-summary">${escapeHtml(t.summary)}</p>` : ''}
          ${
            unlocked && hasVideo
              ? `<div class="video-embed-slot" style="margin-top:6px;">
                  <iframe src="${escapeHtml(toYouTubeEmbedUrl(t.youtubeUrl))}" title="${escapeHtml(t.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>
                </div>`
              : ''
          }
        </div>
      </article>
    `;
  };

  return `
    <div class="page-header">
      <div class="row-between" style="flex-wrap:wrap; gap:10px; align-items:center;">
        <div class="row-wrap" style="gap:10px; align-items:center;">
          <h1 class="page-title">Inspire School</h1>
          <span class="inspire-thumb-tag is-construcao" style="position:static;">Em construção</span>
        </div>
        ${
          !unlocked
            ? `<button type="button" class="btn btn-outline btn-sm" data-action="open-auth-modal">
                ${icon('lock', 14)}
                <span>Entrar</span>
              </button>`
            : renderDownloadMetricsButton()
        }
      </div>
    </div>

    ${
      unlocked && embedUrl
        ? `<section class="card">
            <div class="video-embed-slot">
              <iframe src="${escapeHtml(embedUrl)}" title="Inspire School — Aula em vídeo" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>
            </div>
          </section>`
        : ''
    }

    ${
      unlocked && canEditLessons
        ? `
      <details class="collapsible">
        <summary>
          <div class="summary-left">
            <span class="summary-title">${icon('plus', 16)} Nova aula</span>
          </div>
          <span class="summary-chevron">${icon('chevronDown', 18)}</span>
        </summary>
        <div class="collapsible-body">
          <form id="form-inspire-aula" class="form-grid form-grid-2" style="padding-top:14px;">
            <div class="field">
              <label class="label" for="aula-title">Título</label>
              <input class="input" id="aula-title" name="title" required placeholder="Ex.: Aula 01 — Fundamentos" />
            </div>
            <div class="field">
              <label class="label" for="aula-yt">Link YouTube (opcional)</label>
              <input class="input mono" id="aula-yt" name="youtubeUrl" type="url" placeholder="https://www.youtube.com/watch?v=..." />
            </div>
            <div class="field field-full">
              <label class="label" for="aula-summary">Resumo</label>
              <textarea class="textarea" id="aula-summary" name="summary" placeholder="Breve descrição do conteúdo da aula"></textarea>
            </div>
            <div class="field field-full">
              <label class="label" for="aula-cover">Capa da aula (bucket público midias-ibve)</label>
              <input class="input" id="aula-cover" name="coverFile" type="file" accept="image/*" />
            </div>
            <div class="field-full">
              <button type="submit" class="btn btn-primary btn-sm">
                ${icon('plus', 14)}
                <span>Salvar aula</span>
              </button>
            </div>
          </form>
        </div>
      </details>
    `
        : ''
    }

    <div class="inspire-track-grid">
      ${tracks.map((t, idx) => renderLessonCard(t, idx)).join('')}
    </div>
  `;
}

function isSafeCarouselUrl(url) {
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

function getCarouselPlaceholderSlides() {
  return [
    {
      id: 'ph_tema_2026',
      type: 'imagem',
      title: appState.church.yearTheme || '2026 — Aprofundando na Verdade',
      subtitle: appState.church.name || 'Igreja Batista Vida e Esperança',
      url: EDITORIAL_IMAGES.festiveBanner,
      order: 1,
      active: true,
      isPlaceholder: true,
    },
    {
      id: 'ph_culto_domingo',
      type: 'imagem',
      title: 'Culto de Domingo — 18h30',
      subtitle: 'Há espaço para você aqui na casa do Pai',
      url: EDITORIAL_IMAGES.worshipHall,
      order: 2,
      active: true,
      isPlaceholder: true,
    },
    {
      id: 'ph_celulas',
      type: 'imagem',
      title: 'Células nos lares',
      subtitle: 'Comunhão, Palavra e cuidado perto de você',
      url: EDITORIAL_IMAGES.cellLivingRoom,
      order: 3,
      active: true,
      isPlaceholder: true,
    },
  ];
}

function getActiveCarouselSlides() {
  const remoteActive = (Array.isArray(appState.carouselMedia) ? appState.carouselMedia : [])
    .filter((item) => item && item.active !== false && isSafeCarouselUrl(item.url))
    .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  if (remoteActive.length > 0) return remoteActive;
  return getCarouselPlaceholderSlides();
}

function renderHeroCarousel() {
  const slides = getActiveCarouselSlides();
  const total = slides.length;
  const activeIdx = ((Number(ui.carouselIndex || 0) % total) + total) % total;
  ui.carouselIndex = activeIdx;
  const canManage = isDeveloper();

  return `
    <section
      id="hero-carousel"
      class="hero-carousel editorial-enter"
      aria-roledescription="carousel"
      aria-label="Destaques e eventos da semana"
    >
      ${
        canManage
          ? `<button type="button" class="hero-carousel-manage-btn" data-action="open-carousel-manager">
              ${icon('settings', 13)}
              <span>Gerenciar carrossel</span>
            </button>`
          : ''
      }

      <div class="hero-carousel-track">
        ${slides
          .map((slide, idx) => {
            const isActive = idx === activeIdx;
            const mediaHtml =
              slide.type === 'video'
                ? `<video
                    class="hero-carousel-media"
                    src="${escapeHtml(slide.url)}"
                    autoplay
                    muted
                    loop
                    playsinline
                    preload="${isActive ? 'auto' : 'metadata'}"
                  ></video>`
                : `<img
                    class="hero-carousel-media"
                    src="${escapeHtml(slide.url)}"
                    alt="${escapeHtml(slide.title || 'Destaque IBVE')}"
                    referrerPolicy="no-referrer"
                    loading="${isActive ? 'eager' : 'lazy'}"
                  />`;
            return `
              <div
                class="hero-carousel-slide ${isActive ? 'is-active' : ''}"
                data-carousel-slide="${idx}"
                role="group"
                aria-roledescription="slide"
                aria-label="${idx + 1} de ${total}"
                aria-hidden="${isActive ? 'false' : 'true'}"
              >
                ${mediaHtml}
                <div class="hero-carousel-scrim" aria-hidden="true"></div>
                <div class="hero-carousel-caption">
                  ${slide.title ? `<h1 class="hero-carousel-title">${escapeHtml(slide.title)}</h1>` : ''}
                  ${slide.subtitle ? `<p class="hero-carousel-subtitle">${escapeHtml(slide.subtitle)}</p>` : ''}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>

      ${
        total > 1
          ? `
            <button type="button" class="hero-carousel-arrow is-prev" data-action="carousel-prev" aria-label="Slide anterior">
              ${icon('chevronLeft', 18)}
            </button>
            <button type="button" class="hero-carousel-arrow is-next" data-action="carousel-next" aria-label="Próximo slide">
              ${icon('chevronRight', 18)}
            </button>
            <div class="hero-carousel-dots" role="tablist" aria-label="Selecionar destaque">
              ${slides
                .map(
                  (slide, idx) => `
                  <button
                    type="button"
                    role="tab"
                    class="hero-carousel-dot ${idx === activeIdx ? 'is-active' : ''}"
                    data-action="carousel-goto"
                    data-index="${idx}"
                    aria-selected="${idx === activeIdx ? 'true' : 'false'}"
                    aria-label="Ir para slide ${idx + 1}: ${escapeHtml(slide.title || 'Destaque')}"
                  ></button>
                `
                )
                .join('')}
            </div>
          `
          : ''
      }
    </section>
  `;
}

function clearHeroCarouselTimer() {
  if (carouselAutoTimer) {
    clearInterval(carouselAutoTimer);
    carouselAutoTimer = null;
  }
}

function updateHeroCarouselDom(nextIdx) {
  const el = document.getElementById('hero-carousel');
  if (!el) return;
  const slideNodes = el.querySelectorAll('[data-carousel-slide]');
  const total = slideNodes.length;
  if (total === 0) return;
  const safeIdx = ((nextIdx % total) + total) % total;
  ui.carouselIndex = safeIdx;

  slideNodes.forEach((node, idx) => {
    const active = idx === safeIdx;
    node.classList.toggle('is-active', active);
    node.setAttribute('aria-hidden', active ? 'false' : 'true');
    const vid = node.querySelector('video');
    if (vid instanceof HTMLVideoElement) {
      if (active) {
        vid.play?.().catch(() => {});
      } else {
        vid.pause?.();
      }
    }
  });

  const dotNodes = el.querySelectorAll('[data-action="carousel-goto"]');
  dotNodes.forEach((dot, idx) => {
    const active = idx === safeIdx;
    dot.classList.toggle('is-active', active);
    dot.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function initHeroCarousel() {
  clearHeroCarouselTimer();
  const el = document.getElementById('hero-carousel');
  if (!el) return;
  const slideNodes = el.querySelectorAll('[data-carousel-slide]');
  if (slideNodes.length <= 1) return;

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const pause = () => {
    ui.carouselPaused = true;
  };
  const resume = () => {
    ui.carouselPaused = false;
  };

  el.addEventListener('mouseenter', pause);
  el.addEventListener('mouseleave', resume);
  el.addEventListener('focusin', pause);
  el.addEventListener('focusout', resume);
  el.addEventListener(
    'touchstart',
    (e) => {
      pause();
      carouselTouchStartX = e.touches?.[0]?.clientX ?? null;
    },
    { passive: true }
  );
  el.addEventListener(
    'touchend',
    (e) => {
      const endX = e.changedTouches?.[0]?.clientX ?? null;
      if (carouselTouchStartX !== null && endX !== null) {
        const delta = endX - carouselTouchStartX;
        if (Math.abs(delta) > 42) {
          updateHeroCarouselDom(ui.carouselIndex + (delta < 0 ? 1 : -1));
        }
      }
      carouselTouchStartX = null;
      resume();
    },
    { passive: true }
  );

  if (!prefersReduced) {
    carouselAutoTimer = setInterval(() => {
      if (!document.getElementById('hero-carousel')) {
        clearHeroCarouselTimer();
        return;
      }
      if (!ui.carouselPaused && !document.hidden) {
        updateHeroCarouselDom(ui.carouselIndex + 1);
      }
    }, 6000);
  }
}

function renderVisitante() {
  if (ui.tab === 'atividades') return renderActivitiesView(false);

  const lockedSector = getLockedSector();
  const scopedCells = getScopedCells();

  if (ui.tab === 'celulas') {
    const query = ui.cellSearch.trim().toLowerCase();
    const activeSectorFilter = lockedSector || ui.cellSector;
    const filteredCells = scopedCells.filter((cell) => {
      const matchesSector = activeSectorFilter === 'Todos' || cell.sector === activeSectorFilter;
      const matchesSearch =
        !query ||
        cell.neighborhood.toLowerCase().includes(query) ||
        cell.name.toLowerCase().includes(query) ||
        cell.leaderName.toLowerCase().includes(query) ||
        cell.sector.toLowerCase().includes(query);
      return matchesSector && matchesSearch;
    });

    const cells = [...filteredCells].sort((a, b) => {
      if (ui.cellSort === 'za') {
        return String(b.name || '').localeCompare(String(a.name || ''), 'pt-BR', { sensitivity: 'base' });
      }
      if (ui.cellSort === 'mais-membros') {
        return Number(b.fixedMembers || 0) - Number(a.fixedMembers || 0);
      }
      if (ui.cellSort === 'menos-membros') {
        return Number(a.fixedMembers || 0) - Number(b.fixedMembers || 0);
      }
      return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR', { sensitivity: 'base' });
    });

    const activeCellFilterCount =
      (!lockedSector && ui.cellSector !== 'Todos' ? 1 : 0) +
      (ui.cellSort !== 'az' ? 1 : 0);

    const cellSortOptions = [
      { id: 'az', label: 'Nome (A–Z)' },
      { id: 'za', label: 'Nome (Z–A)' },
      { id: 'mais-membros', label: 'Mais membros' },
      { id: 'menos-membros', label: 'Menos membros' },
    ];

    return `
      <div class="page-header">
        <div class="row-between" style="flex-wrap:wrap; gap:10px; align-items:center;">
          <h1 class="page-title">Células</h1>
          ${renderDownloadMetricsButton()}
        </div>
      </div>

      <section class="card stack-sm">
        <div class="membership-toolbar">
          <div class="search-wrap">
            <span class="search-icon">${icon('search', 16)}</span>
            <input
              type="search"
              class="input"
              id="cell-search-input"
              placeholder="Buscar por bairro, nome da célula ou líder"
              value="${escapeHtml(ui.cellSearch)}"
              aria-label="Buscar célula por bairro ou nome"
            />
          </div>

          <div class="filter-popover-wrap" id="cell-popover-wrap">
            <button
              type="button"
              class="filter-icon-btn ${ui.cellPopoverOpen ? 'is-open' : ''} ${activeCellFilterCount > 0 ? 'has-active' : ''}"
              data-action="toggle-cell-popover"
              aria-label="Filtrar e ordenar células"
              aria-expanded="${ui.cellPopoverOpen ? 'true' : 'false'}"
              aria-haspopup="true"
            >
              ${icon('sliders', 18)}
              ${activeCellFilterCount > 0 ? '<span class="filter-active-dot" aria-label="Filtro ativo"></span>' : ''}
            </button>

            ${
              ui.cellPopoverOpen
                ? `<div class="filter-popover" role="dialog" aria-label="Opções de filtro e ordenação de células">
                    <div class="filter-popover-group">
                      <span class="filter-popover-label">Ordenação</span>
                      <div class="filter-option-list">
                        ${cellSortOptions
                          .map(
                            (opt) => `
                          <button
                            type="button"
                            class="filter-option-btn ${ui.cellSort === opt.id ? 'is-active' : ''}"
                            data-action="sort-cells"
                            data-value="${escapeHtml(opt.id)}"
                          >${escapeHtml(opt.label)}</button>
                        `
                          )
                          .join('')}
                      </div>
                    </div>

                    <div class="filter-popover-group">
                      <span class="filter-popover-label">Setor</span>
                      ${
                        lockedSector
                          ? `<div class="row-wrap" style="gap:6px; align-items:center;">
                              ${icon('lock', 13)}
                              ${sectorBadge(lockedSector)}
                            </div>`
                          : `<div class="filter-option-list">
                              <button type="button" class="filter-option-btn ${ui.cellSector === 'Todos' ? 'is-active' : ''}" data-action="filter-cell-sector" data-value="Todos">Todos</button>
                              ${SECTORS.map(
                                (sec) => `
                                <button
                                  type="button"
                                  class="filter-option-btn ${ui.cellSector === sec ? 'is-active' : ''}"
                                  data-action="filter-cell-sector"
                                  data-value="${escapeHtml(sec)}"
                                >${escapeHtml(sec)}</button>
                              `
                              ).join('')}
                            </div>`
                      }
                    </div>

                    <div class="filter-popover-footer">
                      <button type="button" class="filter-clear-btn" data-action="clear-cell-filters" ${activeCellFilterCount === 0 && !ui.cellSearch ? 'disabled' : ''}>
                        Limpar filtros
                      </button>
                      <button type="button" class="btn btn-outline btn-sm" style="min-height:30px; padding:2px 10px; font-size:12px;" data-action="toggle-cell-popover">
                        Fechar
                      </button>
                    </div>
                  </div>`
                : ''
            }
          </div>
        </div>
        <div class="meta-inline">
          <span>${cells.length} célula(s) encontrada(s)</span>
        </div>
      </section>

      ${
        cells.length > 0
          ? `<div class="grid-2">${cells
              .map((c) => renderCellCard(c, { showAlerts: false, showWhatsApp: true }))
              .join('')}</div>`
          : `<div class="card empty-state">${icon('search', 24)}<span>Nenhuma célula encontrada com esse filtro.</span><button type="button" class="btn btn-outline btn-sm" data-action="clear-cell-filters">Limpar filtros</button></div>`
      }
    `;
  }

  if (ui.tab === 'membresia') {
    const cellOptions = scopedCells
      .map((c) => `<option value="${escapeHtml(`${c.name} (${c.sector})`)}">${escapeHtml(c.name)} — ${escapeHtml(c.neighborhood)} (Setor ${escapeHtml(c.sector)})</option>`)
      .join('');

    return `
      <div class="page-header">
        <h1 class="page-title">Solicitação de membresia</h1>
      </div>

      <section class="card">
        <form id="form-membership" class="form-grid form-grid-2">
          <div class="field">
            <label class="label" for="mem-name">Nome completo</label>
            <input class="input" id="mem-name" name="fullName" required placeholder="Seu nome completo" />
          </div>
          <div class="field">
            <label class="label" for="mem-phone">Telefone / WhatsApp</label>
            <input class="input" id="mem-phone" name="phone" required placeholder="(11) 99999-9999" />
          </div>
          <div class="field">
            <label class="label" for="mem-email">E-mail (opcional)</label>
            <input class="input" id="mem-email" name="email" type="email" placeholder="voce@exemplo.com" />
          </div>
          <div class="field">
            <label class="label" for="mem-reason">Forma de entrada</label>
            <select class="select" id="mem-reason" name="reason" required>
              ${MEMBERSHIP_OPTIONS.map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="mem-origin">Igreja de origem (opcional)</label>
            <input class="input" id="mem-origin" name="originChurch" placeholder="Ex.: Igreja Batista do Bairro" />
            <span class="field-hint">Informe quando for transferência ou aclamação.</span>
          </div>
          <div class="field">
            <label class="label" for="mem-cell">Célula de interesse (opcional)</label>
            <select class="select" id="mem-cell" name="cellInterest">
              <option value="">Ainda não participo de célula</option>
              ${cellOptions}
            </select>
          </div>
          <div class="field field-full">
            <label class="label" for="mem-notes">Observações (opcional)</label>
            <textarea class="textarea" id="mem-notes" name="notes" placeholder="Conte brevemente sobre sua caminhada ou dúvidas"></textarea>
          </div>
          <div class="field-full">
            <button type="submit" class="btn btn-primary">
              ${icon('userPlus', 15)}
              <span>Enviar solicitação</span>
            </button>
          </div>
        </form>
      </section>

      ${renderPixCard()}
    `;
  }

  // Início (Hub de Jornada — Visitante / Membro)
  const isLoggedIn = Boolean(ui.authUser);
  const memberEmail = ui.authUser?.email || '';
  const memberDisplayName = memberEmail
    ? memberEmail
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase())
    : '';
  const hasApprovedRequest = memberEmail
    ? appState.membershipRequests.some(
        (r) => String(r.email || '').toLowerCase() === memberEmail.toLowerCase() && r.status === 'aprovada'
      )
    : false;
  const nextStepLabel =
    isLoggedIn && (hasApprovedRequest || getRoleLevel(ui.authUser.role_base) >= getRoleLevel('lider'))
      ? 'Encontrar uma célula'
      : 'Pedir membresia';
  const nextStepTab =
    isLoggedIn && (hasApprovedRequest || getRoleLevel(ui.authUser.role_base) >= getRoleLevel('lider'))
      ? 'celulas'
      : 'membresia';

  const showMemberCard = isLoggedIn && getRoleLevel(ui.role) >= getRoleLevel('membro');

  const memberHubCard = showMemberCard
    ? `
      <section class="member-hub-card editorial-enter" aria-label="Cartão de membro">
        <div class="member-hub-info">
          <div class="member-hub-avatar">${icon('users', 18)}</div>
          <div class="member-hub-text">
            <span class="member-hub-name">${escapeHtml(memberDisplayName)}</span>
            <span class="member-hub-status">
              <span class="member-hub-status-dot" aria-hidden="true"></span>
              <span>${ui.authUser.ativo === false ? 'Inativo' : 'Ativo'}</span>
            </span>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="go-tab" data-tab="${nextStepTab}">
          <span>${nextStepLabel}</span>
        </button>
      </section>
    `
    : `
      <section class="member-hub-card editorial-enter" aria-label="Convite de próximo passo">
        <div class="member-hub-info">
          <div class="member-hub-avatar">${icon('userPlus', 18)}</div>
          <div class="member-hub-text">
            <span class="member-hub-name">Próximo passo</span>
            <span class="member-hub-status">
              <span class="member-hub-status-dot is-guest" aria-hidden="true"></span>
              <span>Visitante</span>
            </span>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="go-tab" data-tab="membresia">
          <span>Pedir membresia</span>
        </button>
      </section>
    `;

  const publicEmail = appState.church.publicEmail || 'ibve1962@gmail.com';
  const sermon = appState.church.sermonSummary || {
    title: 'Aprofundando na Verdade',
    verse: 'João 8:32',
    note: 'Resumo semanal do culto de domingo em breve.',
    url: '',
  };

  return `
    ${renderHeroCarousel()}

    ${memberHubCard}

    <nav class="hub-shortcut-grid editorial-enter" aria-label="Atalhos principais">
      <button type="button" class="hub-shortcut-btn" data-action="go-tab" data-tab="celulas">
        ${icon('users', 22)}
        <span>Células</span>
      </button>
      <button type="button" class="hub-shortcut-btn ${ui.role === 'visitante' ? 'is-nav-locked' : ''}" data-action="go-tab" data-tab="inspire-school">
        ${ui.role === 'visitante' ? `<span class="hub-shortcut-lock" aria-hidden="true">${icon('lock', 13)}</span>` : ''}
        ${icon('bookOpen', 22)}
        <span>Inspire</span>
      </button>
      <button type="button" class="hub-shortcut-btn" data-action="go-tab" data-tab="atividades">
        ${icon('calendar', 22)}
        <span>Agenda</span>
      </button>
      <button type="button" class="hub-shortcut-btn" data-action="open-pix-modal">
        ${icon('wallet', 22)}
        <span>Ofertar</span>
      </button>
    </nav>

    <section class="sermon-summary-card editorial-enter" aria-label="Resumo do culto">
      <div class="sermon-summary-main">
        <span class="sermon-summary-eyebrow">Resumo do culto</span>
        <strong class="sermon-summary-title">${escapeHtml(sermon.title || 'Culto de domingo')}</strong>
        <div class="sermon-summary-meta">
          <span class="sermon-verse">${escapeHtml(sermon.verse || 'João 8:32')}</span>
          <span aria-hidden="true">·</span>
          <span>${escapeHtml(sermon.note || 'Resumo semanal em breve.')}</span>
        </div>
      </div>
      ${
        sermon.url
          ? `<a href="${escapeHtml(sermon.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">
              ${icon('bookOpen', 14)}
              <span>Ler resumo</span>
            </a>`
          : `<button type="button" class="btn btn-outline btn-sm" data-action="go-tab" data-tab="atividades">
              ${icon('calendar', 14)}
              <span>Ver agenda</span>
            </button>`
      }
    </section>

    <section class="visit-info-card editorial-enter" aria-label="Culto de domingo e endereço">
      <div class="visit-info-main">
        <span class="visit-info-time">${icon('clock', 15)} ${escapeHtml(appState.church.serviceSchedule || 'Domingo, 18h30')}</span>
        <span class="visit-info-address">${icon('mapPin', 14)} ${escapeHtml(appState.church.address || 'Rua Batuíra, 121 — Bangu, Rio de Janeiro')}</span>
        <a href="mailto:${escapeHtml(publicEmail)}" class="footer-contact-link" style="font-size:12px;">
          ${icon('mail', 13)}
          <span>${escapeHtml(publicEmail)}</span>
        </a>
      </div>
      <a
        href="${escapeHtml(appState.church.instagramUrl || 'https://www.instagram.com/ibvidaeesperanca/')}"
        target="_blank"
        rel="noopener noreferrer"
        class="footer-ig-link"
        style="font-size:12px;"
        aria-label="Instagram oficial Igreja Batista Vida e Esperança (IBVE)"
      >
        ${icon('instagram', 15)}
        <span>@ibvidaeesperanca</span>
      </a>
    </section>

    <details class="collapsible editorial-enter">
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('users', 16)} Corpo pastoral</span>
          <span class="summary-sub">Pr. Presidente ${escapeHtml(PASTORAL_BODY.president.name)} e pastores</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body" style="padding-top:14px;">
        ${renderPastoralBodyGrid()}
      </div>
    </details>
  `;
}

function renderPastoralBodyGrid() {
  const presidentHandleUrl = `https://www.instagram.com/${PASTORAL_BODY.president.handle.replace(/^@/, '')}/`;
  return `
    <div class="pastoral-grid">
      <article class="pastoral-card" style="border-left:3px solid #1700B8;">
        <span class="pastoral-role">${escapeHtml(PASTORAL_BODY.president.role)}</span>
        <strong class="pastoral-name">${escapeHtml(PASTORAL_BODY.president.name)}</strong>
        <a href="${escapeHtml(presidentHandleUrl)}" target="_blank" rel="noopener noreferrer" class="pastoral-handle">
          ${escapeHtml(PASTORAL_BODY.president.handle)}
        </a>
      </article>
      <article class="pastoral-card" style="border-left:3px solid #0EB81B;">
        <span class="pastoral-role">Pastores · ${escapeHtml(PASTORAL_BODY.ordainedDate)}</span>
        <div class="stack-sm" style="gap:4px;">
          ${PASTORAL_BODY.pastors
            .map((name) => `<span class="pastoral-name" style="font-size:13px; font-weight:500;">${escapeHtml(name)}</span>`)
            .join('')}
        </div>
      </article>
    </div>
  `;
}

function getVisibleCellGuides() {
  if (ui.role === 'visitante' || ui.role === 'membro') return [];
  const all = Array.isArray(appState.cellGuides) ? [...appState.cellGuides] : [];
  const lockedSector = getLockedSector();
  const filtered =
    (ui.role === 'lider' || ui.role === 'supervisor') && lockedSector
      ? all.filter((g) => !g.targetSector || g.targetSector === lockedSector)
      : all;
  return filtered.sort((a, b) => {
    const byWeek = String(b.weekDate || '').localeCompare(String(a.weekDate || ''));
    if (byWeek !== 0) return byWeek;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

function renderCellGuideCard({ showManageHint = false } = {}) {
  if (ui.role === 'visitante' || ui.role === 'membro') return '';
  const guides = getVisibleCellGuides();
  const latest = guides[0] || null;
  const previousCount = Math.max(0, guides.length - 1);

  if (!latest) {
    if (!showManageHint) return '';
    return `
      <section class="cell-guide-card is-empty" aria-label="Roteiro da semana">
        <div class="cell-guide-main">
          <div class="cell-guide-eyebrow">
            ${icon('fileText', 13)}
            <span>Roteiro da semana</span>
          </div>
          <span class="cell-guide-empty-text">Nenhum roteiro publicado ainda. Use <strong>Publicar roteiro da semana</strong> para enviar o primeiro PDF.</span>
        </div>
      </section>
    `;
  }

  return `
    <div class="cell-guide-wrap">
      <section class="cell-guide-card" aria-label="Roteiro da semana">
        <div class="cell-guide-main">
          <div class="cell-guide-eyebrow">
            ${icon('fileText', 13)}
            <span>Roteiro da semana</span>
            ${latest.targetSector ? sectorBadge(latest.targetSector) : ''}
          </div>
          <strong class="cell-guide-title">${escapeHtml(latest.title)}</strong>
          <span class="cell-guide-date">${icon('calendar', 12)} Semana de ${escapeHtml(formatDateBR(latest.weekDate))}</span>
        </div>
        <div class="cell-guide-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="open-guide-pdf" data-id="${escapeHtml(latest.id)}">
            ${icon('download', 14)}
            <span>Abrir PDF</span>
          </button>
        </div>
      </section>
      ${
        previousCount > 0 || showManageHint
          ? `<button type="button" class="cell-guide-history-link" data-action="open-guide-history">
              ${icon('clock', 13)}
              <span>${previousCount > 0 ? `Ver roteiros anteriores (${previousCount})` : 'Ver roteiros anteriores'}</span>
            </button>`
          : ''
      }
    </div>
  `;
}

function renderLider() {
  if (ui.tab === 'atividades') return renderActivitiesView(false);

  const scopedCells = getScopedCells();
  const currentCell =
    scopedCells.find((c) => c.id === ui.leaderCellId) || scopedCells[0] || null;
  if (currentCell) ui.leaderCellId = currentCell.id;

  if (!currentCell) {
    return `<div class="card empty-state">${icon('users', 24)}<span>Nenhuma célula cadastrada neste escopo.</span></div>`;
  }

  const summary = getCellSummary(currentCell);
  const meetingsDesc = [...getSortedMeetings(currentCell)].reverse();

  const lockedCellId = getLockedCellId();
  const isCellLocked = Boolean(lockedCellId);

  return `
    <div class="page-header">
      <div class="page-header-row">
        <h1 class="page-title">Minha célula</h1>
        <div class="row-wrap" style="gap:8px; align-items:center;">
          <div class="field" style="min-width:220px;">
            <label class="sr-only" for="leader-cell-select">Selecionar célula do líder</label>
            <select class="select" id="leader-cell-select" ${isCellLocked ? 'disabled' : ''}>
              ${scopedCells
                .map(
                  (c) =>
                    `<option value="${escapeHtml(c.id)}" ${c.id === currentCell.id ? 'selected' : ''}>${escapeHtml(c.name)} — Setor ${escapeHtml(c.sector)}</option>`
                )
                .join('')}
            </select>
          </div>
          ${renderDownloadMetricsButton('lider')}
        </div>
      </div>
    </div>

    ${renderCellGuideCard()}

    ${renderCellCard(currentCell, { showAlerts: true, showActions: false, showCheckin: true })}

    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('plus', 16)} Registrar encontro semanal</span>
          <span class="summary-sub">Atualiza automaticamente os alertas de multiplicação e queda de frequência</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body">
        <form id="form-meeting" class="form-grid form-grid-3" style="padding-top:14px;">
          <div class="field">
            <label class="label" for="mtg-date">Data do encontro</label>
            <input class="input" id="mtg-date" name="date" type="date" required value="${escapeHtml(todayIso())}" />
          </div>
          <div class="field">
            <label class="label" for="mtg-fixed">Membros fixos</label>
            <input class="input tabular" id="mtg-fixed" name="fixedMembers" type="number" min="1" required value="${escapeHtml(currentCell.fixedMembers)}" />
            <span class="field-hint">Alerta a partir de ${ALERT_RULES.MULTIPLICATION_THRESHOLD} fixos</span>
          </div>
          <div class="field">
            <label class="label" for="mtg-present">Presentes</label>
            <input class="input tabular" id="mtg-present" name="present" type="number" min="0" required placeholder="${summary.latestPresent !== null ? escapeHtml(summary.latestPresent) : '0'}" />
            <span class="field-hint">Alerta se queda &ge; 30%</span>
          </div>
          <div class="field field-full">
            <label class="label" for="mtg-notes">Observação (opcional)</label>
            <input class="input" id="mtg-notes" name="notes" placeholder="Visitantes, motivos de ausência ou recados para o supervisor" />
          </div>
          <div class="field-full">
            <button type="submit" class="btn btn-primary">
              ${icon('check', 15)}
              <span>Salvar encontro</span>
            </button>
          </div>
        </form>
      </div>
    </details>

    <details class="collapsible">
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('clock', 16)} Histórico de encontros</span>
          <span class="summary-sub">${meetingsDesc.length} encontro(s) registrado(s)</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body">
        ${
          meetingsDesc.length > 0
            ? `
          <div class="table-wrap" style="padding-top:10px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th class="num">Fixos</th>
                  <th class="num">Presentes</th>
                  <th>Observação</th>
                  <th class="num">Ação</th>
                </tr>
              </thead>
              <tbody>
                ${meetingsDesc
                  .map((m) => {
                    const isConfirming = ui.confirmDelete?.type === 'mtg' && ui.confirmDelete?.id === m.id;
                    return `
                      <tr>
                        <td class="tabular">${escapeHtml(formatDateBR(m.date))}</td>
                        <td class="num">${escapeHtml(m.fixedMembers)}</td>
                        <td class="num">${escapeHtml(m.present)}</td>
                        <td style="color:var(--text-secondary);">${escapeHtml(m.notes || '—')}</td>
                        <td class="num">
                          ${
                            isConfirming
                              ? `<div class="row-wrap" style="justify-content:flex-end;">
                                  <button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Confirmar</button>
                                  <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Não</button>
                                </div>`
                              : `<button type="button" class="btn btn-ghost btn-sm" data-action="ask-delete" data-type="mtg" data-id="${escapeHtml(m.id)}" aria-label="Excluir encontro">
                                  ${icon('trash', 15)}
                                </button>`
                          }
                        </td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
        `
            : `<div class="empty-state">${icon('clock', 24)}<span>Nenhum encontro registrado ainda.</span></div>`
        }
      </div>
    </details>

    ${(() => {
      const cellPrayers = (appState.cellPrayerRequests || [])
        .filter((p) => p.cellId === currentCell.id)
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      const openCount = cellPrayers.filter((p) => p.status !== 'respondido').length;
      const filteredPrayers =
        ui.prayerFilter === 'todos'
          ? cellPrayers
          : cellPrayers.filter((p) => (p.status === 'respondido' ? 'respondido' : 'orando') === ui.prayerFilter);
      return `
    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('message', 16)} Pedidos de oração da célula</span>
          <span class="summary-sub">${openCount} em oração · ${cellPrayers.length} no total</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <form id="form-prayer" class="form-grid" style="gap:10px;">
          <div class="field">
            <label class="label" for="prayer-author">Nome (opcional)</label>
            <input class="input" id="prayer-author" name="author" maxlength="80" placeholder="Ex.: Família Silva" />
          </div>
          <div class="field field-full">
            <label class="label" for="prayer-text">Pedido de oração</label>
            <textarea class="textarea" id="prayer-text" name="text" rows="2" required maxlength="280" placeholder="Descreva brevemente o pedido para intercessão da célula..."></textarea>
          </div>
          <div class="field-full">
            <button type="submit" class="btn btn-primary btn-sm">
              ${icon('plus', 14)}
              <span>Adicionar pedido</span>
            </button>
          </div>
        </form>

        <div class="segmented" role="tablist" aria-label="Filtrar pedidos de oração">
          <button type="button" class="seg-btn ${ui.prayerFilter === 'todos' ? 'is-active' : ''}" data-action="filter-prayer" data-value="todos">Todos</button>
          <button type="button" class="seg-btn ${ui.prayerFilter === 'orando' ? 'is-active' : ''}" data-action="filter-prayer" data-value="orando">Em oração</button>
          <button type="button" class="seg-btn ${ui.prayerFilter === 'respondido' ? 'is-active' : ''}" data-action="filter-prayer" data-value="respondido">Respondidos</button>
        </div>

        ${
          filteredPrayers.length > 0
            ? `<div>
                ${filteredPrayers
                  .map((p) => {
                    const isAnswered = p.status === 'respondido';
                    const isConfirming = ui.confirmDelete?.type === 'prayer' && ui.confirmDelete?.id === p.id;
                    return `
                      <div class="prayer-item ${isAnswered ? 'is-answered' : ''}">
                        <div class="prayer-main">
                          <p class="prayer-text">${escapeHtml(p.text)}</p>
                          <div class="prayer-meta">
                            <span>${escapeHtml(p.author || 'Pedido da célula')}</span>
                            <span aria-hidden="true">·</span>
                            <span class="tabular">${escapeHtml(formatDateBR(p.date || p.createdAt))}</span>
                          </div>
                        </div>
                        <div class="prayer-actions">
                          <button
                            type="button"
                            class="prayer-status-btn ${isAnswered ? 'is-answered' : ''}"
                            data-action="toggle-prayer-status"
                            data-id="${escapeHtml(p.id)}"
                            title="${isAnswered ? 'Marcar como em oração' : 'Marcar como respondido'}"
                          >
                            ${icon(isAnswered ? 'check' : 'clock', 12)}
                            <span>${isAnswered ? 'Respondido' : 'Em oração'}</span>
                          </button>
                          ${
                            isConfirming
                              ? `<button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Sim</button>
                                 <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Não</button>`
                              : `<button type="button" class="btn btn-ghost btn-sm" style="padding:4px 6px;" data-action="ask-delete" data-type="prayer" data-id="${escapeHtml(p.id)}" aria-label="Excluir pedido de oração">
                                  ${icon('trash', 14)}
                                 </button>`
                          }
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : `<div class="empty-state">${icon('message', 22)}<span>Nenhum pedido neste filtro.</span></div>`
        }
      </div>
    </details>
      `;
    })()}
  `;
}

function renderSupervisor() {
  if (ui.tab === 'atividades') return renderActivitiesView(false);

  const lockedSector = getLockedSector();
  const scopedCells = getScopedCells();
  const effectiveSector = lockedSector || ui.supervisorSector;
  const sectorCells = lockedSector
    ? scopedCells
    : effectiveSector === 'Todos'
      ? scopedCells
      : scopedCells.filter((c) => c.sector === effectiveSector);
  const sectorAlerts = collectAllAlerts(sectorCells);
  const totalFixed = sectorCells.reduce((sum, c) => sum + Number(c.fixedMembers || 0), 0);
  const totalLatestPresent = sectorCells.reduce((sum, c) => {
    const s = getCellSummary(c);
    return sum + (s.latestPresent || 0);
  }, 0);

  const sectorFilterBar = `
    <div class="filter-bar">
      ${
        lockedSector
          ? `<div class="row-wrap" style="gap:8px; align-items:center;" aria-label="Setor atribuído">
              ${icon('lock', 14)}
              ${sectorBadge(lockedSector)}
            </div>`
          : `<div class="segmented" role="tablist" aria-label="Filtrar por setor">
              ${SECTORS.map((sec) => {
                const activeClass = effectiveSector === sec ? `is-active-${sec.toLowerCase()}` : '';
                return `<button type="button" class="seg-btn ${activeClass}" data-action="filter-supervisor-sector" data-value="${escapeHtml(sec)}">Setor ${escapeHtml(sec)}</button>`;
              }).join('')}
              <button type="button" class="seg-btn ${effectiveSector === 'Todos' ? 'is-active' : ''}" data-action="filter-supervisor-sector" data-value="Todos">Todos</button>
            </div>`
      }
      ${
        ui.tab === 'setor'
          ? `<button type="button" class="btn ${ui.supervisorOnlyAlerts ? 'btn-primary' : 'btn-outline'} btn-sm" data-action="toggle-supervisor-alerts">
              ${icon('alertTriangle', 14)}
              <span>${ui.supervisorOnlyAlerts ? 'Mostrando apenas alertas' : 'Filtrar com alertas'}</span>
            </button>`
          : ''
      }
    </div>
  `;

  if (ui.tab === 'alertas') {
    return `
      <div class="page-header">
        <div class="row-between" style="flex-wrap:wrap; gap:10px;">
          <h1 class="page-title">Alertas</h1>
          ${renderDownloadMetricsButton('supervisor')}
        </div>
      </div>
      <section class="card">${sectorFilterBar}</section>
      <section class="card stack-sm">
        ${
          sectorAlerts.length > 0
            ? sectorAlerts
                .map(
                  (a) => `
                <div class="alert-strip ${a.type === 'queda' ? 'alert-strip-drop' : 'alert-strip-mult'}" role="status">
                  <span class="alert-icon">${icon(a.type === 'queda' ? 'trendingDown' : 'trendingUp', 16)}</span>
                  <div style="flex:1; min-width:0;">
                    <div class="row-between" style="margin-bottom:2px;">
                      <span class="alert-label">${escapeHtml(a.cellName)} · ${escapeHtml(a.label)}</span>
                      ${sectorBadge(a.sector)}
                    </div>
                    <div>${escapeHtml(a.detail)}</div>
                    <div class="meta-inline" style="margin-top:4px; color:inherit; opacity:0.85;">
                      <span>${escapeHtml(a.neighborhood)}</span>
                      <span aria-hidden="true">·</span>
                      <span>${escapeHtml(a.leaderName)}</span>
                    </div>
                  </div>
                </div>
              `
                )
                .join('')
            : `<div class="empty-state">${icon('check', 24)}<span>Nenhum alerta automático ativo neste setor.</span></div>`
        }
      </section>
    `;
  }

  const displayedCells = ui.supervisorOnlyAlerts
    ? sectorCells.filter((c) => getCellSummary(c).alerts.length > 0)
    : sectorCells;

  return `
    <div class="page-header">
      <div class="row-between" style="flex-wrap:wrap; gap:10px;">
        <h1 class="page-title">Setores</h1>
        ${renderDownloadMetricsButton('supervisor')}
      </div>
    </div>

    ${renderCellGuideCard()}

    <section class="card">${sectorFilterBar}</section>

    <div class="stats-grid stats-grid-4">
      <div class="stat-card">
        <span class="stat-label">Células</span>
        <span class="stat-value">${sectorCells.length}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Membros fixos</span>
        <span class="stat-value">${totalFixed}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Última presença</span>
        <span class="stat-value">${totalLatestPresent}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Alertas ativos</span>
        <span class="stat-value">${sectorAlerts.length}</span>
      </div>
    </div>

    <section class="card">
      ${
        displayedCells.length > 0
          ? `
        <div class="table-wrap">
          <table class="data-table monitor-table">
            <thead>
              <tr>
                <th>Célula</th>
                <th>Setor</th>
                <th>Bairro</th>
                <th>Líder</th>
                <th class="num">Fixos</th>
                <th class="num">Anterior</th>
                <th class="num">Última</th>
                <th>Alertas</th>
                <th class="num">Contato</th>
              </tr>
            </thead>
            <tbody>
              ${displayedCells
                .map((c) => {
                  const s = getCellSummary(c);
                  const rowAlertClass = s.hasDrop ? 'row-alert-drop' : s.hasMultiplication ? 'row-alert-mult' : '';
                  const waUrl = buildWhatsAppUrl(
                    c.leaderPhone,
                    `Olá ${c.leaderName}, acompanhamento da ${c.name} (${c.sector}) pelo IBVE Sistema.`
                  );
                  const alertTags =
                    s.alerts.length > 0
                      ? s.alerts
                          .map((a) =>
                            a.type === 'queda'
                              ? `<span class="inline-alert-tag inline-alert-tag-drop">Queda ${escapeHtml(a.dropPercent)}%</span>`
                              : `<span class="inline-alert-tag inline-alert-tag-mult">Multiplicação</span>`
                          )
                          .join(' ')
                      : '<span style="color:var(--text-muted); font-size:12px;">Normal</span>';
                  return `
                    <tr class="${rowAlertClass}">
                      <td><strong style="font-weight:600;">${escapeHtml(c.name)}</strong></td>
                      <td>${sectorBadge(c.sector)}</td>
                      <td style="color:var(--text-secondary);">${escapeHtml(c.neighborhood)}</td>
                      <td style="color:var(--text-secondary);">${escapeHtml(c.leaderName)}</td>
                      <td class="num">${escapeHtml(c.fixedMembers)}</td>
                      <td class="num">${s.previousPresent !== null ? escapeHtml(s.previousPresent) : '—'}</td>
                      <td class="num"><strong>${s.latestPresent !== null ? escapeHtml(s.latestPresent) : '—'}</strong></td>
                      <td><div class="row-wrap" style="gap:4px;">${alertTags}</div></td>
                      <td class="num">
                        <a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm" aria-label="WhatsApp de ${escapeHtml(c.leaderName)}">
                          ${icon('message', 14)}
                        </a>
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `
          : `<div class="empty-state">${icon('check', 24)}<span>Nenhuma célula com alerta ativo neste filtro.</span></div>`
      }
    </section>
  `;
}

function renderAdminConfig() {
  const syncStatus = getSyncStatus();
  const isConfirmingReset = ui.confirmDelete?.type === 'reset';

  return `
    <div class="page-header">
      <div class="row-between" style="flex-wrap:wrap; gap:10px;">
        <h1 class="page-title">Configurações</h1>
        ${renderDownloadMetricsButton('sistema', 'Baixar métricas')}
      </div>
    </div>

    <!-- Logo Oficial -->
    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('image', 16)} Logo oficial da IBVE</span>
          <span class="summary-sub">${appState.church.logoDataUrl ? 'Logo personalizada ativa' : 'Emblema provisório ativo'}</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body">
        <div class="row-between" style="padding-top:14px;">
          <div class="row-wrap" style="gap:14px;">
            <div class="logo-preview-box">${getLogoMarkup(42)}</div>
            <div class="stack-sm" style="gap:2px;">
              <strong style="font-size:14px;">Slot oficial da marca</strong>
              <span class="field-hint">Envie uma imagem PNG, JPG ou WebP e ajuste o recorte quadrado.</span>
            </div>
          </div>
          <div class="row-wrap">
            <input type="file" id="logo-file-input" class="file-input-hidden" accept="image/*" />
            <label for="logo-file-input" class="btn btn-primary btn-sm" style="cursor:pointer;">
              ${icon('upload', 14)}
              <span>Enviar e recortar</span>
            </label>
            ${
              appState.church.logoDataUrl
                ? `<button type="button" class="btn btn-outline btn-sm" data-action="remove-logo">
                    ${icon('trash', 14)}
                    <span>Remover</span>
                  </button>`
                : ''
            }
          </div>
        </div>
      </div>
    </details>

    <!-- Mídias do carrossel (carrossel_midias + midias-ibve — exclusivo Desenvolvedor) -->
    <details class="collapsible" id="carousel-manager-section" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('image', 16)} Mídias do carrossel</span>
          <span class="summary-sub">
            ${(() => {
              const all = Array.isArray(appState.carouselMedia) ? appState.carouselMedia : [];
              const activeCount = all.filter((m) => m.active !== false).length;
              return all.length > 0
                ? `${all.length} item(ns) · ${activeCount} ativo(s) em carrossel_midias`
                : 'Usando 3 slides padrão até adicionar mídias em carrossel_midias';
            })()}
          </span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <div class="row-between" style="flex-wrap:wrap; gap:10px; align-items:center;">
          <p class="field-hint" style="margin:0;">
            Gerencie fotos e vídeos exibidos no topo do Hub de Jornada (bucket público <code>midias-ibve</code>).
          </p>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-add-carousel-media">
            ${icon('upload', 14)}
            <span>Adicionar mídia</span>
          </button>
        </div>

        ${(() => {
          const items = [...(Array.isArray(appState.carouselMedia) ? appState.carouselMedia : [])].sort(
            (a, b) => Number(a.order || 0) - Number(b.order || 0)
          );
          if (items.length === 0) {
            return `<div class="empty-state">${icon('image', 22)}<span>Nenhuma mídia cadastrada. Clique em <strong>Adicionar mídia</strong> para personalizar o carrossel.</span></div>`;
          }
          return `
            <div class="carousel-admin-list">
              ${items
                .map((item) => {
                  const isConfirming =
                    ui.confirmDelete?.type === 'carousel' && ui.confirmDelete?.id === item.id;
                  const thumbHtml =
                    item.type === 'video'
                      ? `<video src="${escapeHtml(item.url)}" muted playsinline preload="metadata"></video>`
                      : `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.title || 'Mídia do carrossel')}" referrerpolicy="no-referrer" />`;
                  return `
                    <div class="carousel-admin-row">
                      <div class="carousel-admin-thumb">${thumbHtml}</div>
                      <div class="carousel-admin-info">
                        <span class="carousel-admin-title">${escapeHtml(item.title || 'Sem título')}</span>
                        ${item.subtitle ? `<span class="carousel-admin-sub">${escapeHtml(item.subtitle)}</span>` : ''}
                        <div class="carousel-admin-meta">
                          <span class="chip ${item.type === 'video' ? 'chip-blue' : ''}">${item.type === 'video' ? 'Vídeo' : 'Imagem'}</span>
                          <span class="mono">Ordem ${escapeHtml(String(item.order ?? 1))}</span>
                          <span class="status-text ${item.active !== false ? 'status-aprovada' : 'status-recusada'}">${item.active !== false ? 'Ativo' : 'Inativo'}</span>
                          <span>${item.storagePath ? 'Storage' : 'Link'}</span>
                        </div>
                      </div>
                      <div class="carousel-admin-actions">
                        <button type="button" class="btn btn-outline btn-sm" data-action="open-edit-carousel-media" data-id="${escapeHtml(item.id)}">
                          ${icon('edit', 13)}
                          <span>Editar</span>
                        </button>
                        <button type="button" class="btn btn-ghost btn-sm" data-action="ask-delete" data-type="carousel" data-id="${escapeHtml(item.id)}" aria-label="Excluir mídia">
                          ${icon('trash', 14)}
                        </button>
                      </div>
                      ${
                        isConfirming
                          ? `<div class="inline-confirm" style="width:100%;">
                              <span>Excluir esta mídia do carrossel${item.storagePath ? ' e do bucket midias-ibve' : ''}?</span>
                              <div class="row-wrap">
                                <button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Confirmar</button>
                                <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Cancelar</button>
                              </div>
                            </div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>
          `;
        })()}
      </div>
    </details>

    <!-- Permissões por e-mail (perfis_acesso) -->
    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('mail', 16)} Perfis de acesso (perfis_acesso)</span>
          <span class="summary-sub">${(appState.emailPermissions || []).length} e-mail(s) configurado(s)</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <p class="field-hint" style="margin:0;">
          Cascata: <strong>visitante → membro → lider → supervisor → financeiro → pastor → desenvolvedor</strong>. Para <strong>Supervisor</strong>, o setor é obrigatório. Para <strong>Líder</strong>, selecione primeiro o <strong>Setor</strong> e depois a <strong>Célula</strong> correspondente.
        </p>
        <form id="form-permission" class="form-grid form-grid-2">
          <div class="field">
            <label class="label" for="perm-email">E-mail</label>
            <input class="input" id="perm-email" name="email" type="email" required placeholder="nome@ibve.org.br" />
          </div>
          <div class="field">
            <label class="label" for="perm-role">role_base</label>
            <select class="select" id="perm-role" name="baseRole">
              ${ROLES.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field" id="perm-sector-wrap" style="display:none;">
            <label class="label" for="perm-sector">Setor designado (setor_designado)</label>
            <select class="select" id="perm-sector" name="sector" disabled>
              <option value="">Selecione o setor</option>
              ${SECTORS.map((sec) => `<option value="${escapeHtml(sec)}">Setor ${escapeHtml(sec)}</option>`).join('')}
            </select>
          </div>
          <div class="field" id="perm-cell-wrap" style="display:none;">
            <label class="label" for="perm-cell">Célula designada (celula_designada_id)</label>
            <select class="select" id="perm-cell" name="cellId" disabled>
              <option value="">Escolha o setor primeiro</option>
            </select>
          </div>
          <div class="field field-full">
            <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; font-size:13px; font-weight:500;">
              <input type="checkbox" id="perm-ativo" name="ativo" checked style="width:16px; height:16px; accent-color:var(--accent-green);" />
              <span>Perfil ativo</span>
            </label>
          </div>
          <div class="field-full">
            <button type="submit" class="btn btn-primary btn-sm">
              ${icon('check', 14)}
              <span>Salvar perfil</span>
            </button>
          </div>
        </form>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>E-mail</th>
                <th>role_base</th>
                <th>Setor</th>
                <th>Célula</th>
                <th>Status</th>
                <th class="num">Ações</th>
              </tr>
            </thead>
            <tbody>
              ${(appState.emailPermissions || [])
                .map((perm) => {
                  const roleObj = ROLES.find((r) => r.id === perm.baseRole);
                  const sectorVal = perm.sector ?? perm.setor_designado ?? null;
                  const cellIdVal = perm.cellId ?? perm.celula_designada_id ?? null;
                  const linkedCell = cellIdVal ? appState.cells.find((c) => c.id === cellIdVal) : null;
                  const sectorCell =
                    (perm.baseRole === 'supervisor' || perm.baseRole === 'lider') && sectorVal
                      ? sectorBadge(sectorVal)
                      : '<span style="color:var(--text-muted); font-size:12px;">—</span>';
                  const cellDisplay =
                    perm.baseRole === 'lider' && linkedCell
                      ? `<span style="font-size:12px; font-weight:500;">${escapeHtml(linkedCell.name)}</span>`
                      : perm.baseRole === 'lider' && cellIdVal
                        ? `<span class="mono" style="font-size:11px; color:var(--text-muted);">${escapeHtml(cellIdVal)}</span>`
                        : '<span style="color:var(--text-muted); font-size:12px;">—</span>';
                  const activeCell =
                    perm.ativo === false
                      ? '<span class="status-text status-recusada">Inativo</span>'
                      : '<span class="status-text status-aprovada">Ativo</span>';
                  return `
                    <tr>
                      <td class="mono" style="font-size:12px;">${escapeHtml(perm.email)}</td>
                      <td>${escapeHtml(roleObj ? roleObj.label : perm.baseRole)}</td>
                      <td>${sectorCell}</td>
                      <td>${cellDisplay}</td>
                      <td>${activeCell}</td>
                      <td class="num">
                        <div class="row-wrap" style="justify-content:flex-end; gap:6px;">
                          <button type="button" class="btn btn-outline btn-sm" data-action="edit-permission" data-id="${escapeHtml(perm.id)}" aria-label="Editar perfil ${escapeHtml(perm.email)}">
                            ${icon('edit', 13)}
                            <span>Editar</span>
                          </button>
                          ${
                            !ui.authUser
                              ? `<button type="button" class="btn btn-outline btn-sm" data-action="test-email" data-email="${escapeHtml(perm.email)}">
                                  Testar
                                </button>`
                              : ''
                          }
                          <button type="button" class="btn btn-ghost btn-sm" data-action="delete-permission" data-id="${escapeHtml(perm.id)}" data-email="${escapeHtml(perm.email)}" aria-label="Remover permissão">
                            ${icon('trash', 14)}
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </details>

    <!-- Banner de vídeo e Inspire School (midias-ibve + config_sistema) -->
    <details class="collapsible">
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('play', 16)} Banner em vídeo e Inspire School (midias-ibve)</span>
          <span class="summary-sub">Upload público (somente Desenvolvedor) e URLs de config_sistema</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <div class="row-wrap" style="gap:10px; align-items:center;">
          <input type="file" id="banner-file-input" class="file-input-hidden" accept="video/mp4,video/webm,image/*" />
          <label for="banner-file-input" class="btn btn-outline btn-sm" style="cursor:pointer;">
            ${icon('upload', 14)}
            <span>Enviar banner para midias-ibve</span>
          </label>
          <button type="button" class="btn btn-outline btn-sm" data-action="sync-supabase">
            ${icon('refresh', 14)}
            <span>Sincronizar Supabase</span>
          </button>
        </div>
        <form id="form-media-slots" class="form-grid">
          <div class="field">
            <label class="label" for="media-banner-url">URL de vídeo MP4/WebM para o banner (opcional)</label>
            <input class="input mono" id="media-banner-url" name="bannerVideoUrl" type="url" value="${escapeHtml(appState.church.bannerVideoUrl || '')}" placeholder="https://.../culto-festivo.mp4" />
            <span class="field-hint">Deixe em branco para manter a prévia simulada do culto festivo.</span>
          </div>
          <div class="field">
            <label class="label" for="media-yt-url">Link do YouTube para a Inspire School (opcional)</label>
            <input class="input mono" id="media-yt-url" name="youtubeUrl" type="url" value="${escapeHtml(appState.inspireSchool?.youtubeUrl || '')}" placeholder="https://www.youtube.com/watch?v=..." />
            <span class="field-hint">O link é convertido automaticamente em embed seguro (youtube-nocookie).</span>
          </div>
          <div>
            <button type="submit" class="btn btn-primary btn-sm">
              ${icon('check', 14)}
              <span>Salvar em config_sistema</span>
            </button>
          </div>
        </form>
      </div>
    </details>

    <!-- Chave Pix -->
    <details class="collapsible">
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('wallet', 16)} Dados de Pix</span>
          <span class="summary-sub">Chave atual: ${escapeHtml(appState.church.pixKey)}</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body">
        <form id="form-pix" class="form-grid form-grid-2" style="padding-top:14px;">
          <div class="field">
            <label class="label" for="pix-key">Chave Pix</label>
            <input class="input mono" id="pix-key" name="pixKey" required value="${escapeHtml(appState.church.pixKey)}" />
          </div>
          <div class="field">
            <label class="label" for="pix-type">Tipo de chave</label>
            <select class="select" id="pix-type" name="pixKeyType">
              ${['E-mail', 'CNPJ', 'Telefone', 'Chave aleatória']
                .map((t) => `<option value="${escapeHtml(t)}" ${appState.church.pixKeyType === t ? 'selected' : ''}>${escapeHtml(t)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="pix-holder">Titular</label>
            <input class="input" id="pix-holder" name="pixHolder" required value="${escapeHtml(appState.church.pixHolder)}" />
          </div>
          <div class="field">
            <label class="label" for="pix-bank">Instituição / Banco</label>
            <input class="input" id="pix-bank" name="pixBank" value="${escapeHtml(appState.church.pixBank)}" />
          </div>
          <div class="field-full">
            <button type="submit" class="btn btn-primary btn-sm">
              ${icon('check', 14)}
              <span>Salvar dados de Pix</span>
            </button>
          </div>
        </form>
      </div>
    </details>

    <!-- Gestão de Células -->
    <details class="collapsible">
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('users', 16)} Gestão de células e líderes</span>
          <span class="summary-sub">${appState.cells.length} células cadastradas nos 3 setores</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <div class="row-between">
          <span class="field-hint">Inclua, edite ou remova células e atualize contatos dos líderes.</span>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-new-cell">
            ${icon('plus', 14)}
            <span>Nova célula</span>
          </button>
        </div>
        <div class="grid-2">
          ${appState.cells.map((c) => renderCellCard(c, { showAlerts: true, showWhatsApp: false, showManage: true, showCheckin: true })).join('')}
        </div>
      </div>
    </details>

    <!-- Backup e Restauração .JSON -->
    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('database', 16)} Backup e restauração (.json)</span>
          <span class="summary-sub">Exporte ou restaure todos os dados salvos em localStorage</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <div class="row-wrap">
          <button type="button" class="btn btn-primary btn-sm" data-action="export-backup">
            ${icon('download', 14)}
            <span>Baixar backup .json</span>
          </button>
          <input type="file" id="backup-file-input" class="file-input-hidden" accept="application/json,.json" />
          <label for="backup-file-input" class="btn btn-outline btn-sm" style="cursor:pointer;">
            ${icon('upload', 14)}
            <span>Restaurar .json</span>
          </label>
          <button type="button" class="btn btn-danger btn-sm" data-action="ask-delete" data-type="reset" data-id="seed">
            ${icon('refresh', 14)}
            <span>Restaurar dados iniciais</span>
          </button>
        </div>
        ${
          isConfirmingReset
            ? `<div class="inline-confirm">
                <span>Substituir os dados atuais pelos dados iniciais de exemplo?</span>
                <div class="row-wrap">
                  <button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Confirmar</button>
                  <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Cancelar</button>
                </div>
              </div>`
            : ''
        }
        <p class="field-hint" style="margin:0;">
          Camada futura (${escapeHtml(syncStatus.label)}): ${escapeHtml(syncStatus.description)}
        </p>
      </div>
    </details>

    <!-- Pendências de levantamento -->
    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('clipboard', 16)} Pendências de levantamento</span>
          <span class="summary-sub">Itens anotados para confirmação com a liderança</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body" style="padding-top:14px;">
        <ul class="pending-list">
          ${appState.pendingSurvey
            .map(
              (item) => `
            <li class="pending-item">
              <label style="display:flex; align-items:flex-start; gap:10px; cursor:pointer;">
                <input type="checkbox" data-action="toggle-pending" data-id="${escapeHtml(item.id)}" ${item.resolved ? 'checked' : ''} style="margin-top:3px; width:16px; height:16px; accent-color:var(--brand-green);" />
                <span style="${item.resolved ? 'text-decoration:line-through; color:var(--text-muted);' : ''}">${escapeHtml(item.text)}</span>
              </label>
            </li>
          `
            )
            .join('')}
        </ul>
      </div>
    </details>
    ${renderGovernanceDocsSection()}
  `;
}

function renderLeadershipManagement() {
  if (!canManageLeadership()) {
    return `<div class="empty-state">${icon('lock', 24)}<span>Acesso restrito a Pastores e Desenvolvedores.</span></div>`;
  }

  const supervisors = (appState.emailPermissions || []).filter(
    (p) => normalizeRoleId(p.baseRole) === 'supervisor'
  );

  return `
    <div class="page-header">
      <div class="row-between" style="flex-wrap:wrap; gap:10px; align-items:center;">
        <h1 class="page-title">Liderança e células</h1>
        <div class="row-wrap" style="gap:8px; align-items:center;">
          ${renderDownloadMetricsButton('pastor')}
          <button type="button" class="btn btn-outline btn-sm" data-action="open-publish-guide">
            ${icon('upload', 14)}
            <span>Publicar roteiro da semana</span>
          </button>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-new-cell">
            ${icon('plus', 14)}
            <span>Nova célula</span>
          </button>
        </div>
      </div>
    </div>

    ${renderCellGuideCard({ showManageHint: true })}

    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('users', 16)} Corpo pastoral da IBVE</span>
          <span class="summary-sub">Pr. Presidente ${escapeHtml(PASTORAL_BODY.president.name)} · ${escapeHtml(PASTORAL_BODY.ordainedDate)}</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body" style="padding-top:14px;">
        ${renderPastoralBodyGrid()}
      </div>
    </details>

    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('shield', 16)} Supervisores de setor</span>
          <span class="summary-sub">${supervisors.length} supervisor(es) cadastrado(s)</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <p class="field-hint" style="margin:0;">
          Todo supervisor precisa estar vinculado a um setor (<strong>Azul</strong>, <strong>Verde</strong> ou <strong>Vermelho</strong>). Alterações atualizam <code>perfis_acesso</code>.
        </p>

        <form id="form-supervisor-assignment" class="form-grid form-grid-3">
          <div class="field">
            <label class="label" for="sup-assign-email">E-mail do supervisor</label>
            <input class="input" id="sup-assign-email" name="email" type="email" required placeholder="supervisor@ibve.org.br" />
          </div>
          <div class="field">
            <label class="label" for="sup-assign-sector">Setor designado</label>
            <select class="select" id="sup-assign-sector" name="sector" required>
              <option value="">Selecione o setor</option>
              ${SECTORS.map((sec) => `<option value="${escapeHtml(sec)}">Setor ${escapeHtml(sec)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="justify-content:flex-end;">
            <button type="submit" class="btn btn-primary btn-sm" style="min-height:42px;">
              ${icon('check', 15)}
              <span>Salvar supervisor</span>
            </button>
          </div>
        </form>

        ${
          supervisors.length > 0
            ? `<div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>E-mail</th>
                      <th>Setor designado</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${supervisors
                      .map((sup) => {
                        const activeLabel =
                          sup.ativo === false
                            ? '<span class="status-text status-recusada">Inativo</span>'
                            : '<span class="status-text status-aprovada">Ativo</span>';
                        return `
                          <tr>
                            <td class="mono" style="font-size:12px;">${escapeHtml(sup.email)}</td>
                            <td>
                              <select class="select leadership-sector-select" data-action="change-supervisor-sector" data-email="${escapeHtml(sup.email)}" aria-label="Setor de ${escapeHtml(sup.email)}">
                                ${SECTORS.map(
                                  (sec) =>
                                    `<option value="${escapeHtml(sec)}" ${sup.sector === sec ? 'selected' : ''}>Setor ${escapeHtml(sec)}</option>`
                                ).join('')}
                              </select>
                            </td>
                            <td>${activeLabel}</td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : `<div class="empty-state">${icon('shield', 22)}<span>Nenhum supervisor cadastrado ainda.</span></div>`
        }
      </div>
    </details>

    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('users', 16)} Líderes de célula (Setor → Célula)</span>
          <span class="summary-sub">${(appState.emailPermissions || []).filter((p) => normalizeRoleId(p.baseRole) === 'lider').length} líder(es) vinculado(s)</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <p class="field-hint" style="margin:0;">
          Para o papel <strong>Líder</strong>, selecione primeiro o <strong>Setor</strong> e em seguida a <strong>Célula</strong> pertencente a ele. Trocar o setor limpa automaticamente a célula selecionada.
        </p>

        <form id="form-leader-assignment" class="form-grid form-grid-2">
          <div class="field">
            <label class="label" for="leader-assign-email">E-mail do líder</label>
            <input class="input" id="leader-assign-email" name="email" type="email" required placeholder="lider@ibve.org.br" />
          </div>
          <div class="field">
            <label class="label" for="leader-assign-name">Nome do líder (opcional)</label>
            <input class="input" id="leader-assign-name" name="leaderName" placeholder="Atualiza o nome exibido na célula" />
          </div>
          <div class="field">
            <label class="label" for="leader-assign-sector">1. Setor designado</label>
            <select class="select" id="leader-assign-sector" name="sector" required>
              <option value="">Selecione o setor</option>
              ${SECTORS.map((sec) => `<option value="${escapeHtml(sec)}">Setor ${escapeHtml(sec)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label class="label" for="leader-assign-cell">2. Célula designada</label>
            <select class="select" id="leader-assign-cell" name="cellId" required disabled>
              <option value="">Escolha o setor primeiro</option>
            </select>
          </div>
          <div class="field field-full">
            <button type="submit" class="btn btn-primary btn-sm" style="min-height:40px;">
              ${icon('check', 15)}
              <span>Salvar vínculo de líder</span>
            </button>
          </div>
        </form>

        ${(() => {
          const leaders = (appState.emailPermissions || []).filter(
            (p) => normalizeRoleId(p.baseRole) === 'lider'
          );
          if (leaders.length === 0) {
            return `<div class="empty-state">${icon('users', 22)}<span>Nenhum líder cadastrado em perfis_acesso ainda.</span></div>`;
          }
          return `<div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>E-mail</th>
                  <th>Setor</th>
                  <th>Célula</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                ${leaders
                  .map((ldr) => {
                    const emailKey = String(ldr.email || '').toLowerCase();
                    const draftSector = pendingLeaderSectors.get(emailKey);
                    const activeSector = draftSector !== undefined ? draftSector : ldr.sector || ldr.setor_designado || '';
                    const activeCellId = draftSector !== undefined ? '' : ldr.cellId || ldr.celula_designada_id || '';
                    const needsCell = Boolean(draftSector !== undefined || (activeSector && !activeCellId));
                    const activeLabel =
                      ldr.ativo === false
                        ? '<span class="status-text status-recusada">Inativo</span>'
                        : needsCell
                          ? '<span class="status-text status-pendente">Selecione célula</span>'
                          : '<span class="status-text status-aprovada">Ativo</span>';
                    return `
                      <tr>
                        <td class="mono" style="font-size:12px;">${escapeHtml(ldr.email)}</td>
                        <td>
                          <select class="select leadership-sector-select" data-action="change-leader-sector" data-email="${escapeHtml(ldr.email)}" aria-label="Setor do líder ${escapeHtml(ldr.email)}">
                            <option value="">Setor...</option>
                            ${SECTORS.map(
                              (sec) =>
                                `<option value="${escapeHtml(sec)}" ${activeSector === sec ? 'selected' : ''}>Setor ${escapeHtml(sec)}</option>`
                            ).join('')}
                          </select>
                        </td>
                        <td>
                          <select class="select leadership-sector-select" data-action="change-leader-cell" data-email="${escapeHtml(ldr.email)}" data-sector="${escapeHtml(activeSector)}" ${SECTORS.includes(activeSector) ? '' : 'disabled'} aria-label="Célula do líder ${escapeHtml(ldr.email)}">
                            ${buildCellOptionsForSector(activeSector, activeCellId)}
                          </select>
                        </td>
                        <td>${activeLabel}</td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>`;
        })()}
      </div>
    </details>

    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('users', 16)} Células e líderes responsáveis</span>
          <span class="summary-sub">${appState.cells.length} célula(s) cadastrada(s)</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-md" style="padding-top:14px;">
        <div class="grid-2">
          ${appState.cells.map((c) => renderCellCard(c, { showAlerts: true, showWhatsApp: true, showManage: true, showCheckin: true })).join('')}
        </div>
      </div>
    </details>
  `;
}

function renderAdmin() {
  if (ui.tab === 'atividades') return renderActivitiesView(false);
  if (ui.tab === 'membresia') return renderMembershipQueue(true);
  if (ui.tab === 'config' && isDeveloper()) return renderAdminConfig();
  return renderFinanceView(true);
}

function renderDesenvolvedor() {
  if (ui.tab === 'atividades') return renderActivitiesView(true);
  if (ui.tab === 'membresia') return renderMembershipQueue(true);
  if (ui.tab === 'financeiro') return renderFinanceView(true);
  if (ui.tab === 'lideranca') return renderLeadershipManagement();
  if (ui.tab === 'executivo') return renderPastor();
  return renderAdminConfig();
}

function renderPastor() {
  if (ui.tab === 'membresia') return renderMembershipQueue(true);
  if (ui.tab === 'financeiro') return renderFinanceView(false);
  if (ui.tab === 'lideranca') return renderLeadershipManagement();
  if (ui.tab === 'atividades') return renderActivitiesView(true);

  const allAlerts = collectAllAlerts(appState.cells);
  const totalFixed = appState.cells.reduce((sum, c) => sum + Number(c.fixedMembers || 0), 0);
  const totalPresent = appState.cells.reduce((sum, c) => sum + (getCellSummary(c).latestPresent || 0), 0);
  const pendingMembership = appState.membershipRequests.filter((r) => r.status === 'pendente').length;
  const maxMembers = Math.max(
    1,
    ...SECTORS.map((sec) =>
      appState.cells.filter((c) => c.sector === sec).reduce((s, c) => s + Number(c.fixedMembers || 0), 0)
    )
  );
  const totals = computeFinanceTotals(appState.financeTransactions);

  return `
    <div class="page-header">
      <div class="row-between" style="flex-wrap:wrap; gap:10px;">
        <h1 class="page-title">Visão geral</h1>
        <div class="row-wrap" style="gap:8px; align-items:center;">
          ${renderDownloadMetricsButton('pastor')}
          ${
            canManageLeadership()
              ? `<button type="button" class="btn btn-outline btn-sm" data-action="go-tab" data-tab="lideranca">
                  ${icon('users', 14)}
                  <span>Gerenciar líderes e supervisores</span>
                </button>`
              : ''
          }
        </div>
      </div>
    </div>

    <div class="stats-grid stats-grid-4">
      <div class="stat-card">
        <span class="stat-label">Membros em células</span>
        <span class="stat-value">${totalFixed}</span>
        <span class="stat-note">Meta de referência: ~150</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Última presença total</span>
        <span class="stat-value">${totalPresent}</span>
        <span class="stat-note">${appState.cells.length} células ativas</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Alertas consolidados</span>
        <span class="stat-value">${allAlerts.length}</span>
        <span class="stat-note">${allAlerts.filter((a) => a.type === 'queda').length} queda(s) · ${allAlerts.filter((a) => a.type === 'multiplicacao').length} multiplicação(ões)</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Saldo (leitura)</span>
        <span class="stat-value stat-value-sm mono ${totals.balance >= 0 ? 'stat-blue' : 'stat-danger'}">${escapeHtml(formatBRL(totals.balance))}</span>
        <span class="stat-note">${pendingMembership} membresia(s) pendente(s)</span>
      </div>
    </div>

    <section class="grid-3">
      ${SECTORS.map((sec) => {
        const list = appState.cells.filter((c) => c.sector === sec);
        const fixed = list.reduce((s, c) => s + Number(c.fixedMembers || 0), 0);
        const present = list.reduce((s, c) => s + (getCellSummary(c).latestPresent || 0), 0);
        const alerts = collectAllAlerts(list);
        const pct = Math.round((fixed / maxMembers) * 100);
        return `
          <article class="card stack-md">
            <div class="row-between">
              ${sectorBadge(sec)}
              <span class="meta-inline">${list.length} célula(s)</span>
            </div>
            <div class="stack-sm" style="gap:6px;">
              <div class="row-between">
                <span style="font-size:13px; color:var(--text-secondary);">Membros fixos</span>
                <strong class="tabular" style="font-size:18px;">${fixed}</strong>
              </div>
              <div class="bar-track">
                <div class="bar-fill bar-${escapeHtml(sec.toLowerCase())}" style="width:${pct}%;"></div>
              </div>
            </div>
            <div class="meta-inline">
              <span>Última presença: ${present}</span>
              <span aria-hidden="true">·</span>
              <span>${alerts.length} alerta(s)</span>
            </div>
          </article>
        `;
      }).join('')}
    </section>

    <details class="collapsible" open>
      <summary>
        <div class="summary-left">
          <span class="summary-title">${icon('alertTriangle', 16)} Alertas consolidados</span>
          <span class="summary-sub">${allAlerts.length} ocorrência(s) em todos os setores</span>
        </div>
        <span class="summary-chevron">${icon('chevronDown', 18)}</span>
      </summary>
      <div class="collapsible-body stack-sm" style="padding-top:14px;">
        ${
          allAlerts.length > 0
            ? allAlerts
                .map(
                  (a) => `
                <div class="alert-strip ${a.type === 'queda' ? 'alert-strip-drop' : 'alert-strip-mult'}" role="status">
                  <span class="alert-icon">${icon(a.type === 'queda' ? 'trendingDown' : 'trendingUp', 16)}</span>
                  <div style="flex:1; min-width:0;">
                    <div class="row-between" style="margin-bottom:2px;">
                      <span class="alert-label">${escapeHtml(a.cellName)} · ${escapeHtml(a.label)}</span>
                      ${sectorBadge(a.sector)}
                    </div>
                    <div>${escapeHtml(a.detail)}</div>
                    <div class="meta-inline" style="margin-top:4px; color:inherit; opacity:0.85;">
                      <span>${escapeHtml(a.neighborhood)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Líder: ${escapeHtml(a.leaderName)}</span>
                    </div>
                  </div>
                </div>
              `
                )
                .join('')
            : `<div class="empty-state">${icon('check', 24)}<span>Nenhum alerta ativo no momento.</span></div>`
        }
      </div>
    </details>
    ${renderGovernanceDocsSection()}
  `;
}

/* -------------------------------------------------------------------------- */
/* Modais (Decisão de membresia, Editar/Nova célula, Recorte de Logo)         */
/* -------------------------------------------------------------------------- */

function closeModal() {
  ui.modal = null;
  ui.cropper = null;
  pendingModalReceiptFile = null;
  pendingGuidePdfFile = null;
  pendingCarouselFile = null;
  const modalRoot = document.getElementById('modal-root');
  if (modalRoot) modalRoot.innerHTML = '';
}

function syncEventEditorDraftFromDom() {
  if (ui.modal?.type !== 'event-editor') return;
  const titleEl = document.getElementById('ev-title');
  const weekdayEl = document.getElementById('ev-weekday');
  const dateEl = document.getElementById('ev-date');
  const timeEl = document.getElementById('ev-time');
  const locationEl = document.getElementById('ev-location');
  const categoryEl = document.getElementById('ev-category');
  const badgeEl = document.getElementById('ev-badge');
  const inspireEl = document.getElementById('ev-inspire');
  const descEl = document.getElementById('ev-desc');

  if (titleEl) ui.modal.title = titleEl.value;
  if (weekdayEl) ui.modal.weekday = weekdayEl.value;
  if (dateEl) ui.modal.date = dateEl.value;
  if (timeEl) ui.modal.time = timeEl.value;
  if (locationEl) ui.modal.location = locationEl.value;
  if (categoryEl) ui.modal.category = categoryEl.value;
  if (badgeEl) ui.modal.badgeStatus = badgeEl.value;
  if (inspireEl) ui.modal.tag = inspireEl.checked ? 'Inspire' : '';
  if (descEl) ui.modal.description = descEl.value;

  const rowEls = document.querySelectorAll('[data-pix-row]');
  if (rowEls.length > 0) {
    ui.modal.pixKeys = Array.from(rowEls).map((row) => {
      const labelEl = row.querySelector('[data-pix-field="label"]');
      const keyEl = row.querySelector('[data-pix-field="key"]');
      return {
        label: labelEl ? labelEl.value : '',
        key: keyEl ? keyEl.value : '',
      };
    });
  }
}

function renderModal() {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  if (!ui.modal) {
    modalRoot.innerHTML = '';
    return;
  }

  if (ui.modal.type === 'auth') {
    const syncStatus = getSyncStatus();
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-auth">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-auth">${ui.authUser ? 'Sessão Supabase' : 'Entrar no IBVE Sistema'}</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          ${
            ui.authUser
              ? `<div class="stack-md">
                  <div class="item-row" style="padding:12px;">
                    <strong class="mono" style="font-size:13px;">${escapeHtml(ui.authUser.email)}</strong>
                    <div class="meta-inline">
                      <span>role_base: ${escapeHtml(ui.authUser.role_base)}</span>
                      ${ui.authUser.setor_designado ? `<span>·</span>${sectorBadge(ui.authUser.setor_designado)}` : ''}
                    </div>
                  </div>
                  <p class="field-hint" style="margin:0;">${escapeHtml(syncStatus.description)}</p>
                  <div class="row-wrap" style="justify-content:flex-end;">
                    <button type="button" class="btn btn-outline btn-sm" data-action="sync-supabase">
                      ${icon('refresh', 14)}
                      <span>Sincronizar</span>
                    </button>
                    <button type="button" class="btn btn-danger btn-sm" data-action="sign-out-supabase">
                      <span>Sair</span>
                    </button>
                  </div>
                </div>`
              : `<form id="form-supabase-auth" class="stack-md">
                  <p class="field-hint" style="margin:0;">
                    Autenticação via Supabase Auth vinculada à tabela <strong>perfis_acesso</strong>.
                  </p>
                  <div class="field">
                    <label class="label" for="auth-email">E-mail</label>
                    <input class="input" id="auth-email" name="email" type="email" required autocomplete="email" placeholder="voce@ibve.org.br" />
                  </div>
                  <div class="field">
                    <label class="label" for="auth-password">Senha</label>
                    <input class="input" id="auth-password" name="password" type="password" required autocomplete="current-password" placeholder="••••••••" />
                  </div>
                  <div class="row-wrap" style="justify-content:flex-end;">
                    <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
                    <button type="submit" class="btn btn-primary" ${ui.authLoading ? 'disabled' : ''}>
                      ${ui.authLoading ? 'Entrando...' : 'Entrar'}
                    </button>
                  </div>
                </form>`
          }
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'decision') {
    const req = appState.membershipRequests.find((r) => r.id === ui.modal.id);
    if (!req) return closeModal();
    const isApprove = ui.modal.decision === 'aprovada';
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-decision">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-decision">${isApprove ? 'Aprovar solicitação' : 'Recusar solicitação'}</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <p style="margin:0; font-size:14px; color:var(--text-secondary);">
            Solicitante: <strong style="color:var(--text-primary);">${escapeHtml(req.fullName)}</strong> (${escapeHtml(req.reason)}).
          </p>
          <form id="form-decision" class="stack-md">
            <div class="field">
              <label class="label" for="dec-note">Observação / parecer (opcional)</label>
              <textarea class="textarea" id="dec-note" name="decisionNote" placeholder="Ex.: Aprovada para recepção no próximo culto.">${escapeHtml(req.decisionNote || '')}</textarea>
            </div>
            <div class="row-wrap" style="justify-content:flex-end;">
              <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
              <button type="submit" class="btn ${isApprove ? 'btn-green' : 'btn-danger'}">
                ${isApprove ? 'Confirmar aprovação' : 'Confirmar recusa'}
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'finance-closing') {
    if (!canViewFinanceClosing()) {
      closeModal();
      return;
    }
    const monthRef = /^\d{4}-\d{2}$/.test(String(ui.modal.monthRef || ''))
      ? ui.modal.monthRef
      : todayIso().slice(0, 7);
    const snapshot = computeMonthlyClosingSnapshot(appState.financeTransactions || [], monthRef);
    const savedClosing = (appState.financeClosings || []).find(
      (c) => String(c.mes_referencia || '').slice(0, 7) === monthRef
    );
    const monthLabel = formatMonthYearLabel(monthRef);
    const saving = Boolean(ui.modal.saving);
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" style="max-width:740px;" role="dialog" aria-modal="true" aria-labelledby="modal-title-fin-closing">
          <div class="closing-print-header">
            <h2 style="margin:0; font-size:18px; color:#1700B8;">Igreja Batista Vida e Esperança — IBVE</h2>
            <p style="margin:4px 0 0; font-size:13px; color:#374151;">Prestação de Contas Mensal · Referência: <strong>${escapeHtml(monthLabel)} (${escapeHtml(monthRef)})</strong></p>
            <p style="margin:2px 0 0; font-size:11px; color:#6B7280;">Emitido em ${escapeHtml(formatDateBR(todayIso()))}</p>
          </div>
          <div class="modal-head no-print">
            <h2 class="modal-title" id="modal-title-fin-closing">Fechamento do Mês</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar" ${saving ? 'disabled' : ''}>${icon('x', 18)}</button>
          </div>

          <div class="stack-md">
            <div class="row-between no-print" style="flex-wrap:wrap; gap:10px; align-items:flex-end;">
              <div class="field" style="min-width:190px; margin:0;">
                <label class="label" for="closing-month-input">Mês de referência</label>
                <input class="input" id="closing-month-input" type="month" value="${escapeHtml(monthRef)}" />
              </div>
              <div class="row-wrap" style="gap:8px; align-items:center;">
                ${
                  savedClosing
                    ? `<span class="closing-saved-badge">${icon('check', 12)} Fechado${savedClosing.fechado_em ? ` em ${escapeHtml(formatDateBR(String(savedClosing.fechado_em).slice(0, 10)))}` : ''}</span>`
                    : `<span style="font-size:12px; color:var(--text-muted);">Ainda não registrado</span>`
                }
              </div>
            </div>

            <div class="closing-summary-grid" aria-label="Totais do fechamento mensal">
              <div class="closing-kpi">
                <span class="closing-kpi-label">Saldo anterior</span>
                <span class="closing-kpi-val ${snapshot.saldo_anterior >= 0 ? '' : 'stat-danger'}">${escapeHtml(formatBRL(snapshot.saldo_anterior))}</span>
              </div>
              <div class="closing-kpi">
                <span class="closing-kpi-label">Total de entradas</span>
                <span class="closing-kpi-val stat-green">${escapeHtml(formatBRL(snapshot.total_entradas))}</span>
              </div>
              <div class="closing-kpi">
                <span class="closing-kpi-label">Total de saídas</span>
                <span class="closing-kpi-val stat-danger">${escapeHtml(formatBRL(snapshot.total_saidas))}</span>
              </div>
              <div class="closing-kpi">
                <span class="closing-kpi-label">Saldo final</span>
                <span class="closing-kpi-val ${snapshot.saldo_final >= 0 ? 'stat-green' : 'stat-danger'}">${escapeHtml(formatBRL(snapshot.saldo_final))}</span>
              </div>
            </div>

            <div class="stack-sm">
              <span class="label" style="margin:0;">Resumo por Centro de Custo (${escapeHtml(monthLabel)})</span>
              <div class="closing-table-wrap">
                <table class="closing-table">
                  <thead>
                    <tr>
                      <th>Centro de Custo</th>
                      <th class="num">Entradas</th>
                      <th class="num">Saídas</th>
                      <th class="num">Resultado do mês</th>
                      <th class="num">Saldo acumulado</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${snapshot.resumo_centros_custo
                      .map(
                        (row) => `
                        <tr>
                          <td><strong>${escapeHtml(row.costCenter)}</strong></td>
                          <td class="num stat-green">${escapeHtml(formatBRL(row.income))}</td>
                          <td class="num stat-danger">${escapeHtml(formatBRL(row.expense))}</td>
                          <td class="num ${row.balance >= 0 ? 'stat-green' : 'stat-danger'}">${escapeHtml(formatBRL(row.balance))}</td>
                          <td class="num ${row.cumulativeBalance >= 0 ? '' : 'stat-danger'}"><strong>${escapeHtml(formatBRL(row.cumulativeBalance))}</strong></td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
              <span class="field-hint">${snapshot.quantidade_lancamentos} lançamento(s) registrado(s) em ${escapeHtml(monthLabel)}.</span>
            </div>

            <div class="row-wrap no-print" style="justify-content:flex-end; gap:8px; padding-top:4px;">
              <button type="button" class="btn btn-outline btn-sm" data-action="print-finance-closing">
                ${icon('fileText', 15)}
                <span>Imprimir / Exportar resumo (PDF)</span>
              </button>
              <button type="button" class="btn btn-primary btn-sm" data-action="confirm-finance-closing" ${saving ? 'disabled' : ''}>
                ${icon('check', 15)}
                <span>${saving ? 'Salvando...' : 'Fechar mês e registrar prestação'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'finance-entry') {
    const m = ui.modal;
    const isEditing = Boolean(m.editingId);
    const isIncome = m.txType === 'entrada';
    const items = isIncome
      ? appState.financeSources || DEFAULT_INCOME_SOURCES
      : appState.expenseCategories || DEFAULT_EXPENSE_CATEGORIES;
    const chipSelectedClass = isIncome ? 'is-selected-in' : 'is-selected-out';
    const rawModalCenter = String(m.centroCusto || '').trim();
    const isLegacyCenter =
      isEditing && Boolean(rawModalCenter) && !COST_CENTER_OPTIONS.includes(rawModalCenter);
    const chosenCostCenter = COST_CENTER_OPTIONS.includes(rawModalCenter)
      ? rawModalCenter
      : isLegacyCenter
        ? rawModalCenter
        : DEFAULT_COST_CENTER;
    const submitLabel = m.saving
      ? 'Salvando...'
      : isEditing
        ? 'Salvar alterações'
        : isIncome
          ? 'Salvar Entrada'
          : 'Salvar Saída';

    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-fin-entry">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-fin-entry">${isEditing ? (isIncome ? 'Editar Entrada' : 'Editar Saída') : isIncome ? 'Nova Entrada' : 'Nova Saída'}</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <form id="form-finance-guided" class="stack-md" novalidate>
            <div class="field">
              <label class="label" for="guided-amount">1. Valor</label>
              <div class="finance-amount-wrap ${isIncome ? 'is-income' : 'is-expense'}">
                <span class="finance-amount-prefix">R$</span>
                <input
                  class="finance-amount-input"
                  id="guided-amount"
                  name="amountDisplay"
                  type="text"
                  inputmode="numeric"
                  placeholder="0,00"
                  autocomplete="off"
                  value="${escapeHtml(m.amountText || '')}"
                />
              </div>
            </div>

            ${
              !isIncome
                ? `<div class="field">
                    <span class="label">2. Tipo de gasto</span>
                    <div class="finance-nature-toggle">
                      <button type="button" class="nature-btn ${m.costType === 'fixo' ? 'is-active' : ''}" data-action="pick-fin-cost-type" data-value="fixo">
                        Gasto fixo
                      </button>
                      <button type="button" class="nature-btn ${m.costType !== 'fixo' ? 'is-active' : ''}" data-action="pick-fin-cost-type" data-value="flexivel">
                        Gasto flexível
                      </button>
                    </div>
                  </div>`
                : ''
            }

            <div class="field">
              <span class="label">${isIncome ? '2. De onde veio esse valor?' : 'Motivo da saída'}</span>
              <div class="chip-picker">
                ${items
                  .map(
                    (item) => `
                  <button
                    type="button"
                    class="chip-btn ${!m.customMode && m.category === item ? chipSelectedClass : ''}"
                    data-action="pick-fin-category"
                    data-value="${escapeHtml(item)}"
                  >${escapeHtml(item)}</button>
                `
                  )
                  .join('')}
                <button
                  type="button"
                  class="chip-btn chip-btn-other ${m.customMode ? chipSelectedClass : ''}"
                  data-action="pick-fin-category"
                  data-value="__OUTRA__"
                >Informar outra</button>
              </div>
              ${
                m.customMode
                  ? `<input
                      class="input"
                      id="guided-custom-category"
                      name="customCategory"
                      type="text"
                      style="margin-top:8px;"
                      placeholder="${isIncome ? 'Digite o nome da nova fonte' : 'Digite o nome da nova categoria'}"
                      value="${escapeHtml(m.customName || '')}"
                    />`
                  : ''
              }
            </div>

            <div class="field">
              <label class="label" for="guided-cost-center">Centro de Custo (verba carimbada)</label>
              <select class="select" id="guided-cost-center" name="centroCusto">
                ${
                  isLegacyCenter
                    ? `<option value="${escapeHtml(rawModalCenter)}" selected>${escapeHtml(rawModalCenter)} (histórico)</option>`
                    : ''
                }
                ${COST_CENTER_OPTIONS.map(
                  (cc) =>
                    `<option value="${escapeHtml(cc)}" ${chosenCostCenter === cc ? 'selected' : ''}>${escapeHtml(cc)}</option>`
                ).join('')}
              </select>
            </div>

            ${
              isIncome
                ? `<div class="field">
                    <span class="label">3. Forma de pagamento *</span>
                    <div class="chip-picker" role="radiogroup" aria-label="Forma de pagamento">
                      ${PAYMENT_METHODS.map(
                        (pm) => `
                        <button
                          type="button"
                          class="chip-btn ${m.paymentMethod === pm ? 'is-selected-in' : ''}"
                          data-action="pick-fin-payment"
                          data-value="${escapeHtml(pm)}"
                          aria-pressed="${m.paymentMethod === pm ? 'true' : 'false'}"
                        >${escapeHtml(pm)}</button>
                      `
                      ).join('')}
                    </div>
                  </div>`
                : ''
            }

            <div class="field">
              <label class="label" for="guided-date">${isIncome ? '4. Data' : '3. Data'}</label>
              <input class="input" id="guided-date" name="date" type="date" value="${escapeHtml(m.date || todayIso())}" />
            </div>

            <div class="field">
              <label class="label" for="guided-receipt-url">Link do comprovante (opcional)</label>
              <input
                class="input"
                id="guided-receipt-url"
                name="comprovanteUrl"
                type="url"
                placeholder="https://drive.google.com/..."
                value="${escapeHtml(m.comprovanteUrl || '')}"
              />
              <span class="field-hint">Cole um link externo (ex.: Google Drive) para preservar o espaço do Storage.</span>
            </div>

            <div class="field">
              <span class="label">${isIncome ? '5. Comprovante / Nota Fiscal (opcional)' : '4. Comprovante / Nota Fiscal (opcional)'}</span>
              <input
                type="file"
                id="guided-receipt"
                class="file-input-hidden"
                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              />
              <label for="guided-receipt" class="receipt-picker-btn ${m.receiptName ? 'has-file' : ''}">
                ${icon(m.receiptName ? 'check' : 'upload', 18)}
                <span>${m.receiptName ? `Anexado: ${escapeHtml(m.receiptName)}` : 'Anexar foto ou PDF'}</span>
              </label>
              <span class="field-hint">Fotos (JPG ou PNG) são convertidas automaticamente para PDF.</span>
            </div>

            <div class="field">
              <label class="label" for="guided-desc">${isIncome ? '6. Descrição curta (opcional)' : '5. Descrição curta (opcional)'}</label>
              <input
                class="input"
                id="guided-desc"
                name="description"
                type="text"
                placeholder="${isIncome ? 'Ex.: Culto de domingo' : 'Ex.: Conta de energia de dezembro'}"
                value="${escapeHtml(m.description || '')}"
              />
            </div>

            <div class="row-wrap" style="justify-content:flex-end; gap:8px; padding-top:4px;">
              <button type="button" class="btn btn-outline" data-action="close-modal" ${m.saving ? 'disabled' : ''}>Cancelar</button>
              <button
                type="submit"
                class="btn ${isIncome ? 'btn-quick-income' : 'btn-quick-expense'}"
                style="min-height:46px; padding:0 20px; border-radius:var(--radius-control); font-size:15px;"
                ${m.saving ? 'disabled' : ''}
              >
                ${icon('check', 16)}
                <span>${submitLabel}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'publish-cell-guide') {
    const m = ui.modal;
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-guide">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-guide">Publicar roteiro da semana</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar" ${m.saving ? 'disabled' : ''}>${icon('x', 18)}</button>
          </div>
          <form id="form-cell-guide" class="stack-md">
            <div class="field">
              <label class="label" for="guide-title">Título curto *</label>
              <input
                class="input"
                id="guide-title"
                name="title"
                type="text"
                required
                maxlength="100"
                placeholder="Ex.: Aprofundando na Verdade — Estudo 04"
                value="${escapeHtml(m.title || '')}"
              />
            </div>

            <div class="form-grid form-grid-2">
              <div class="field">
                <label class="label" for="guide-week">Semana de referência *</label>
                <input
                  class="input"
                  id="guide-week"
                  name="weekDate"
                  type="date"
                  required
                  value="${escapeHtml(m.weekDate || todayIso())}"
                />
              </div>
              <div class="field">
                <label class="label" for="guide-sector">Setor (opcional)</label>
                <select class="select" id="guide-sector" name="targetSector">
                  <option value="" ${!m.targetSector ? 'selected' : ''}>Todos os setores</option>
                  ${SECTORS.map(
                    (sec) =>
                      `<option value="${escapeHtml(sec)}" ${m.targetSector === sec ? 'selected' : ''}>Setor ${escapeHtml(sec)}</option>`
                  ).join('')}
                </select>
              </div>
            </div>

            <div class="field">
              <span class="label">Arquivo PDF *</span>
              <input
                type="file"
                id="guide-pdf-input"
                class="file-input-hidden"
                accept=".pdf,application/pdf"
              />
              <label for="guide-pdf-input" class="receipt-picker-btn ${m.fileName ? 'has-file' : ''}">
                ${icon(m.fileName ? 'check' : 'upload', 18)}
                <span>${m.fileName ? `Selecionado: ${escapeHtml(m.fileName)}` : 'Selecionar arquivo PDF'}</span>
              </label>
              <span class="field-hint">Armazenado com segurança no bucket privado <code>roteiros-celulas-pdf</code> (até 15 MB).</span>
            </div>

            <div class="row-wrap" style="justify-content:flex-end; gap:8px;">
              <button type="button" class="btn btn-outline" data-action="close-modal" ${m.saving ? 'disabled' : ''}>Cancelar</button>
              <button type="submit" class="btn btn-primary" ${m.saving ? 'disabled' : ''}>
                ${icon('upload', 15)}
                <span>${m.saving ? 'Publicando...' : 'Publicar roteiro'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'cell-guide-history') {
    const guides = getVisibleCellGuides();
    const canDelete = canManageLeadership();
    modalRoot.innerHTML = `
      <div class="modal-backdrop is-drawer" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-guide-hist">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-guide-hist">Roteiros anteriores</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          ${
            guides.length > 0
              ? `<div class="cell-guide-history-list">
                  ${guides
                    .map((g, idx) => {
                      const isConfirming =
                        ui.confirmDelete?.type === 'guide' && ui.confirmDelete?.id === g.id;
                      return `
                        <div class="cell-guide-history-row">
                          <div class="cell-guide-history-info">
                            <div class="row-wrap" style="gap:6px; align-items:center;">
                              <strong style="font-size:14px; font-weight:600;">${escapeHtml(g.title)}</strong>
                              ${idx === 0 ? `<span class="cell-guide-current-tag">Atual</span>` : ''}
                              ${g.targetSector ? sectorBadge(g.targetSector) : ''}
                            </div>
                            <span class="meta-inline">Semana de ${escapeHtml(formatDateBR(g.weekDate))}</span>
                          </div>
                          <div class="row-wrap" style="gap:6px; align-items:center;">
                            <button type="button" class="btn btn-outline btn-sm" data-action="open-guide-pdf" data-id="${escapeHtml(g.id)}">
                              ${icon('download', 13)}
                              <span>Abrir PDF</span>
                            </button>
                            ${
                              canDelete
                                ? isConfirming
                                  ? `<button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Confirmar</button>
                                     <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Cancelar</button>`
                                  : `<button type="button" class="btn btn-ghost btn-sm" style="padding:4px 6px;" data-action="ask-delete" data-type="guide" data-id="${escapeHtml(g.id)}" aria-label="Excluir roteiro">
                                      ${icon('trash', 14)}
                                    </button>`
                                : ''
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
              : `<div class="empty-state">${icon('fileText', 24)}<span>Nenhum roteiro publicado até o momento.</span></div>`
          }
          <div class="row-wrap" style="justify-content:flex-end; padding-top:12px;">
            <button type="button" class="btn btn-outline btn-sm" data-action="close-modal">Fechar</button>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'event-editor') {
    if (!canManageEvents()) {
      closeModal();
      return;
    }
    const m = ui.modal;
    const isEdit = Boolean(m.id);
    const pixRows = Array.isArray(m.pixKeys) ? m.pixKeys : [];
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-event">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-event">${isEdit ? 'Editar evento' : 'Criar evento'}</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <form id="form-event" class="stack-md">
            ${
              !isEdit
                ? `<div class="field">
                    <span class="label">Atalhos rápidos de culto fixo</span>
                    <div class="row-wrap" style="gap:6px;">
                      ${RECURRING_SERVICE_PRESETS.map(
                        (p) =>
                          `<button type="button" class="btn btn-outline btn-sm" data-action="apply-event-preset" data-preset="${escapeHtml(p.id)}">${escapeHtml(p.label)}</button>`
                      ).join('')}
                    </div>
                  </div>`
                : ''
            }
            <div class="field">
              <label class="label" for="ev-title">Título do evento *</label>
              <input class="input" id="ev-title" name="title" required value="${escapeHtml(m.title || '')}" placeholder="Ex.: 2ª Expedição ao Marajó" />
            </div>

            <div class="field">
              <span class="label">Tipo de evento</span>
              <div class="segmented" role="tablist" aria-label="Escolher evento fixo ou singular">
                <button type="button" class="seg-btn ${m.isRecurring ? 'is-active' : ''}" data-action="set-event-recurring" data-value="1">
                  Evento fixo (recorrente)
                </button>
                <button type="button" class="seg-btn ${!m.isRecurring ? 'is-active' : ''}" data-action="set-event-recurring" data-value="0">
                  Evento singular (data única)
                </button>
              </div>
            </div>

            <div class="form-grid form-grid-2">
              ${
                m.isRecurring
                  ? `<div class="field">
                      <label class="label" for="ev-weekday">Dia da semana *</label>
                      <select class="select" id="ev-weekday" name="weekday" required>
                        ${WEEKDAY_OPTIONS.map(
                          (day) => `<option value="${escapeHtml(day)}" ${m.weekday === day ? 'selected' : ''}>${escapeHtml(day)}</option>`
                        ).join('')}
                      </select>
                    </div>`
                  : `<div class="field">
                      <label class="label" for="ev-date">Data *</label>
                      <input class="input" id="ev-date" name="date" type="date" required value="${escapeHtml(m.date || todayIso())}" />
                    </div>`
              }
              <div class="field">
                <label class="label" for="ev-time">Horário</label>
                <input class="input" id="ev-time" name="time" value="${escapeHtml(m.time || '')}" placeholder="Ex.: 18h30" />
              </div>
            </div>

            <div class="form-grid form-grid-2">
              <div class="field">
                <label class="label" for="ev-location">Local *</label>
                <input class="input" id="ev-location" name="location" required value="${escapeHtml(m.location || '')}" placeholder="Ex.: Templo IBVE" />
              </div>
              <div class="field">
                <label class="label" for="ev-category">Categoria</label>
                <select class="select" id="ev-category" name="category">
                  ${['Culto', 'Missões', 'Células', 'Retiro / Encontro', 'Jovens', 'Membresia', 'Comunhão', 'Evento', 'Ação Social']
                    .map((cat) => `<option value="${escapeHtml(cat)}" ${m.category === cat ? 'selected' : ''}>${escapeHtml(cat)}</option>`)
                    .join('')}
                </select>
              </div>
            </div>

            <div class="form-grid form-grid-2">
              <div class="field">
                <label class="label" for="ev-badge">Badge de status</label>
                <select class="select" id="ev-badge" name="badgeStatus">
                  ${EVENT_BADGE_OPTIONS.map(
                    (opt) => `<option value="${escapeHtml(opt.id)}" ${m.badgeStatus === opt.id ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
                  ).join('')}
                </select>
              </div>
              <div class="field" style="justify-content:flex-end;">
                <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; font-size:13px; font-weight:500; min-height:42px;">
                  <input type="checkbox" id="ev-inspire" name="isInspire" ${m.tag === 'Inspire' ? 'checked' : ''} style="width:16px; height:16px; accent-color:#1700B8;" />
                  <span>Tag Inspire (jovens)</span>
                </label>
              </div>
            </div>

            <div class="field">
              <label class="label" for="ev-desc">Descrição (opcional)</label>
              <textarea class="textarea" id="ev-desc" name="description" placeholder="Informações úteis para membros e visitantes">${escapeHtml(m.description || '')}</textarea>
            </div>

            <div class="event-donations-box">
              <div class="row-between" style="gap:12px; align-items:center;">
                <div>
                  <strong style="font-size:13px; color:var(--text-primary); display:block;">Aceita doações via Pix</strong>
                  <span class="field-hint" style="margin:0;">Exibe botão de copiar chave no card do evento.</span>
                </div>
                <button
                  type="button"
                  class="switch-btn ${m.acceptsDonations ? 'is-on' : ''}"
                  role="switch"
                  aria-checked="${m.acceptsDonations ? 'true' : 'false'}"
                  aria-label="Aceita doações via Pix"
                  data-action="toggle-event-donations"
                >
                  <span class="switch-thumb"></span>
                </button>
              </div>

              ${
                m.acceptsDonations
                  ? `<div class="stack-sm" style="padding-top:10px; border-top:1px solid var(--border-hairline);">
                      ${pixRows
                        .map(
                          (pk, idx) => `
                        <div class="event-pix-editor-row" data-pix-row="${idx}">
                          <input
                            class="input"
                            type="text"
                            data-pix-field="label"
                            data-pix-index="${idx}"
                            placeholder="Rótulo curto (ex.: Missões)"
                            value="${escapeHtml(pk.label || '')}"
                            aria-label="Rótulo da chave Pix ${idx + 1}"
                          />
                          <input
                            class="input mono"
                            type="text"
                            data-pix-field="key"
                            data-pix-index="${idx}"
                            placeholder="Chave Pix"
                            value="${escapeHtml(pk.key || '')}"
                            aria-label="Chave Pix ${idx + 1}"
                          />
                          <button
                            type="button"
                            class="btn btn-ghost btn-sm"
                            style="padding:4px 8px;"
                            data-action="remove-event-pix-row"
                            data-index="${idx}"
                            aria-label="Remover chave Pix ${idx + 1}"
                          >
                            ${icon('trash', 14)}
                          </button>
                        </div>`
                        )
                        .join('')}
                      <div>
                        <button type="button" class="btn btn-outline btn-sm" data-action="add-event-pix-row">
                          ${icon('wallet', 14)}
                          <span>Adicionar chave Pix</span>
                        </button>
                      </div>
                    </div>`
                  : ''
              }
            </div>

            <div class="row-wrap" style="justify-content:flex-end; gap:8px; padding-top:4px;">
              <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
              <button type="submit" class="btn btn-primary">
                ${icon('check', 15)}
                <span>${isEdit ? 'Salvar evento' : 'Criar evento'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'cell') {
    if (!canManageLeadership()) {
      closeModal();
      return;
    }
    const existing = ui.modal.id ? appState.cells.find((c) => c.id === ui.modal.id) : null;
    const leaderSuggestions = [
      ...new Set(appState.cells.map((c) => c.leaderName).filter(Boolean)),
    ];
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-cell">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-cell">${existing ? 'Editar célula e líder' : 'Nova célula'}</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <form id="form-cell" class="form-grid form-grid-2">
            <div class="field">
              <label class="label" for="cell-name">Nome da célula</label>
              <input class="input" id="cell-name" name="name" required value="${escapeHtml(existing?.name || '')}" placeholder="Ex.: Célula Vida" />
            </div>
            <div class="field">
              <label class="label" for="cell-sector">Setor</label>
              <select class="select" id="cell-sector" name="sector" required>
                ${SECTORS.map((s) => `<option value="${escapeHtml(s)}" ${existing?.sector === s ? 'selected' : ''}>Setor ${escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label class="label" for="cell-neighborhood">Bairro</label>
              <input class="input" id="cell-neighborhood" name="neighborhood" required value="${escapeHtml(existing?.neighborhood || '')}" />
            </div>
            <div class="field">
              <label class="label" for="cell-fixed">Membros fixos</label>
              <input class="input tabular" id="cell-fixed" name="fixedMembers" type="number" min="1" required value="${escapeHtml(existing?.fixedMembers ?? 10)}" />
            </div>
            <div class="field field-full">
              <label class="label" for="cell-address">Endereço</label>
              <input class="input" id="cell-address" name="address" required value="${escapeHtml(existing?.address || '')}" />
            </div>
            <div class="field">
              <label class="label" for="cell-schedule">Dia e horário</label>
              <input class="input" id="cell-schedule" name="schedule" required value="${escapeHtml(existing?.schedule || '')}" placeholder="Ex.: Quinta-feira, 20h00" />
            </div>
            <div class="field">
              <label class="label" for="cell-leader">Líder responsável</label>
              <input class="input" id="cell-leader" name="leaderName" list="leader-suggestions" required value="${escapeHtml(existing?.leaderName || '')}" placeholder="Nome do líder" />
              <datalist id="leader-suggestions">
                ${leaderSuggestions.map((name) => `<option value="${escapeHtml(name)}"></option>`).join('')}
              </datalist>
            </div>
            <div class="field">
              <label class="label" for="cell-phone">WhatsApp do líder (com DDD)</label>
              <input class="input mono" id="cell-phone" name="leaderPhone" required value="${escapeHtml(existing?.leaderPhone || '')}" placeholder="5511999999999" />
            </div>
            <div class="field">
              <label class="label" for="cell-leader-training">Líder em treinamento (opcional)</label>
              <input class="input" id="cell-leader-training" name="leaderInTraining" value="${escapeHtml(existing?.leaderInTraining || '')}" placeholder="Nome de quem está em formação" />
            </div>
            <div class="field-full row-wrap" style="justify-content:flex-end;">
              <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
              <button type="submit" class="btn btn-primary">${existing ? 'Salvar alterações' : 'Criar célula'}</button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'cell-detail') {
    const cell = getScopedCells().find((c) => c.id === ui.modal.id) || (canManageLeadership() ? appState.cells.find((c) => c.id === ui.modal.id) : null);
    if (!cell) {
      closeModal();
      return;
    }
    const summary = getCellSummary(cell);
    const meetings = [...(cell.meetings || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const waMessage = `Olá ${cell.leaderName}, encontrei a ${cell.name} (${cell.neighborhood}) no IBVE Sistema e gostaria de informações sobre o próximo encontro.`;
    const waUrl = buildWhatsAppUrl(cell.leaderPhone, waMessage);
    const isConfirmingDelete = ui.confirmDelete?.type === 'cell' && ui.confirmDelete?.id === cell.id;
    const canManageThis = Boolean(ui.modal.showManage) && canManageLeadership();
    const showAlertsHere = Boolean(ui.modal.showAlerts);

    modalRoot.innerHTML = `
      <div class="modal-backdrop is-drawer" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-cell-detail">
          <div class="modal-head">
            <div class="row-wrap" style="gap:8px; align-items:center;">
              <h2 class="modal-title" id="modal-title-cell-detail">${escapeHtml(cell.name)}</h2>
              ${sectorBadge(cell.sector)}
            </div>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>

          <div class="stack-md">
            <div class="stack-sm" style="font-size:13px; color:var(--text-secondary);">
              <div class="row-wrap" style="gap:6px; align-items:center;">${icon('mapPin', 14)}<span>${escapeHtml(cell.neighborhood)} · ${escapeHtml(cell.address)}</span></div>
              <div class="row-wrap" style="gap:6px; align-items:center;">${icon('clock', 14)}<span>${escapeHtml(cell.schedule)}</span></div>
              <div>Líder: <strong style="color:var(--text-primary); font-weight:600;">${escapeHtml(cell.leaderName)}</strong></div>
              ${
                cell.leaderInTraining
                  ? `<div>Líder em treinamento: <strong style="color:var(--text-primary); font-weight:600;">${escapeHtml(cell.leaderInTraining)}</strong></div>`
                  : ''
              }
            </div>

            ${showAlertsHere ? renderAlertsBlock(summary.alerts) : ''}

            <div class="cell-metrics">
              <div>
                <div class="cell-metric-label">Membros fixos</div>
                <div class="cell-metric-val">${escapeHtml(cell.fixedMembers)}</div>
              </div>
              <div>
                <div class="cell-metric-label">Anterior</div>
                <div class="cell-metric-val">${summary.previousPresent !== null ? escapeHtml(summary.previousPresent) : '—'}</div>
              </div>
              <div>
                <div class="cell-metric-label">Última presença</div>
                <div class="cell-metric-val">${summary.latestPresent !== null ? escapeHtml(summary.latestPresent) : '—'}</div>
              </div>
            </div>

            ${
              ui.authUser && getRoleLevel(ui.role) >= getRoleLevel('lider')
                ? (() => {
                    const activePrayers = (appState.cellPrayerRequests || []).filter(
                      (p) => p.cellId === cell.id && p.status !== 'respondido'
                    ).length;
                    return `<div class="row-wrap" style="gap:6px; align-items:center; font-size:12px; color:var(--text-secondary);">
                      ${icon('message', 13)}
                      <span><strong>${activePrayers}</strong> pedido(s) de oração em andamento</span>
                    </div>`;
                  })()
                : ''
            }

            ${
              ui.authUser && getRoleLevel(ui.role) >= getRoleLevel('lider')
                ? (() => {
                    const cellCheckins = (appState.cellCheckins || [])
                      .filter((ck) => (ck.celula_id || ck.celulaId) === cell.id)
                      .sort((a, b) =>
                        String(b.data_encontro || b.dataEncontro || '').localeCompare(
                          String(a.data_encontro || a.dataEncontro || '')
                        )
                      );
                    if (!cellCheckins.length) return '';
                    return `<div class="stack-sm" style="padding-top:8px; border-top:1px solid var(--border-hairline);">
                      <span class="filter-popover-label">Check-ins semanais recentes</span>
                      <div class="item-list">
                        ${cellCheckins
                          .slice(0, 5)
                          .map((ck) => {
                            const ckDate = ck.data_encontro || ck.dataEncontro || '';
                            const ckPrayer = ck.pedido_oracao || ck.pedidoOracao || '';
                            return `
                          <div class="item-row" style="padding:8px 0; gap:2px;">
                            <div class="row-between" style="font-size:13px;">
                              <strong class="mono" style="font-size:12px;">${escapeHtml(formatDateBR(ckDate))}</strong>
                              <span class="cell-count-chip">${escapeHtml(ck.presentes)} pres. · ${escapeHtml(ck.visitantes)} vis.</span>
                            </div>
                            ${ck.oferta !== null && ck.oferta !== undefined && ck.oferta !== '' ? `<span style="font-size:12px; color:var(--text-secondary);">Oferta: ${escapeHtml(formatBRL(Number(ck.oferta) || 0))}</span>` : ''}
                            ${ckPrayer ? `<span style="font-size:12px; color:var(--text-muted);">Oração: ${escapeHtml(ckPrayer)}</span>` : ''}
                          </div>
                        `;
                          })
                          .join('')}
                      </div>
                    </div>`;
                  })()
                : ''
            }

            ${
              meetings.length > 0 && ui.authUser && getRoleLevel(ui.role) >= getRoleLevel('lider')
                ? `<div class="stack-sm" style="padding-top:8px; border-top:1px solid var(--border-hairline);">
                    <span class="filter-popover-label">Histórico recente</span>
                    <div class="item-list">
                      ${meetings
                        .slice(0, 5)
                        .map(
                          (m) => `
                        <div class="item-row" style="padding:8px 0; gap:2px;">
                          <div class="row-between" style="font-size:13px;">
                            <strong class="mono" style="font-size:12px;">${escapeHtml(formatDateBR(m.date))}</strong>
                            <span class="cell-count-chip">${escapeHtml(m.present)} / ${escapeHtml(m.fixedMembers ?? cell.fixedMembers)}</span>
                          </div>
                          ${m.notes ? `<span style="font-size:12px; color:var(--text-muted);">${escapeHtml(m.notes)}</span>` : ''}
                        </div>
                      `
                        )
                        .join('')}
                    </div>
                  </div>`
                : ''
            }

            <div class="row-wrap" style="gap:8px; padding-top:4px;">
              ${
                ui.authUser && getRoleLevel(ui.role) >= getRoleLevel('lider')
                  ? `<button type="button" class="btn btn-primary btn-sm" data-action="open-cell-checkin" data-id="${escapeHtml(cell.id)}">
                      ${icon('clipboard', 14)}
                      <span>Registrar check-in</span>
                    </button>`
                  : ''
              }
              ${
                ui.modal.showWhatsApp !== false
                  ? `<a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-green btn-sm">
                      ${icon('message', 15)}
                      <span>WhatsApp do líder</span>
                    </a>`
                  : ''
              }
              ${
                canManageThis
                  ? `<button type="button" class="btn btn-outline btn-sm" data-action="open-edit-cell" data-id="${escapeHtml(cell.id)}">
                      ${icon('edit', 14)}
                      <span>Editar / Líder</span>
                    </button>
                    <button type="button" class="btn btn-danger btn-sm" data-action="ask-delete" data-type="cell" data-id="${escapeHtml(cell.id)}">
                      ${icon('trash', 14)}
                      <span>Excluir</span>
                    </button>`
                  : ''
              }
            </div>

            ${
              isConfirmingDelete
                ? `<div class="inline-confirm">
                    <span>Excluir esta célula e seu histórico?</span>
                    <div class="row-wrap">
                      <button type="button" class="btn btn-danger btn-sm" data-action="confirm-delete">Confirmar</button>
                      <button type="button" class="btn btn-outline btn-sm" data-action="cancel-delete">Cancelar</button>
                    </div>
                  </div>`
                : ''
            }
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'approve-signup') {
    if (!canManageLeadership()) {
      closeModal();
      return;
    }
    const emailKey = String(ui.modal.email || '').trim().toLowerCase();
    const targetProfile = (appState.emailPermissions || []).find(
      (p) =>
        (ui.modal.id && String(p.id) === String(ui.modal.id)) ||
        String(p.email || '').trim().toLowerCase() === emailKey
    );
    if (!targetProfile) {
      closeModal();
      return;
    }
    const displayName = String(targetProfile.nome || '').trim() || formatNameFromEmail(targetProfile.email);
    const chosenRole = normalizeRoleId(ui.modal.roleBase || 'membro');
    const chosenSector = SECTORS.includes(ui.modal.sector) ? ui.modal.sector : '';
    const chosenCellId = ui.modal.cellId ? String(ui.modal.cellId) : '';
    const needsSector = chosenRole === 'supervisor' || chosenRole === 'lider';
    const needsCell = chosenRole === 'lider';
    const roleOptions = [
      { id: 'membro', label: 'Membro' },
      { id: 'lider', label: 'Líder de célula' },
      { id: 'supervisor', label: 'Supervisor de setor' },
      { id: 'financeiro', label: 'Financeiro' },
      { id: 'pastor', label: 'Pastor' },
      { id: 'desenvolvedor', label: 'Desenvolvedor' },
    ];
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-approve-signup">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-approve-signup">Aprovar cadastro</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <form id="form-approve-signup" class="stack-md" novalidate>
            <input type="hidden" name="profileId" value="${escapeHtml(String(targetProfile.id || ''))}" />
            <input type="hidden" name="email" value="${escapeHtml(targetProfile.email)}" />
            <div class="summary-meta-box" style="padding:10px 12px; border:1px solid var(--border-hairline); border-radius:var(--radius-control); background:var(--bg-subtle);">
              <strong style="display:block; font-size:14px; color:var(--text-primary);">${escapeHtml(displayName)}</strong>
              <span style="font-size:12px; color:var(--text-muted);">${escapeHtml(targetProfile.email)}${targetProfile.createdAt ? ` · Pedido em ${escapeHtml(formatDateBR(targetProfile.createdAt))}` : ''}</span>
            </div>

            <div class="form-grid form-grid-2">
              <div class="field">
                <label class="label" for="approve-role">Função</label>
                <select class="select" id="approve-role" name="roleBase" required>
                  ${roleOptions
                    .map(
                      (opt) =>
                        `<option value="${escapeHtml(opt.id)}" ${chosenRole === opt.id ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="field">
                <label class="label" for="approve-stage">Estágio do membro</label>
                <select class="select" id="approve-stage" name="estagio_membro">
                  ${MEMBER_STAGE_OPTIONS.map((stage) => {
                    const selectedStage =
                      normalizeStageOptionValue(ui.modal.estagioMembro || targetProfile.estagio_membro) || 'Membro';
                    const isSelected = selectedStage.toLowerCase() === stage.toLowerCase();
                    return `<option value="${escapeHtml(stage)}" ${isSelected ? 'selected' : ''}>${escapeHtml(stage)}</option>`;
                  }).join('')}
                </select>
              </div>
            </div>

            <div class="field" id="approve-sector-wrap" style="${needsSector ? '' : 'display:none;'}">
              <label class="label" for="approve-sector">Setor</label>
              <select class="select" id="approve-sector" name="sector" ${needsSector ? 'required' : 'disabled'}>
                <option value="">Selecione o setor</option>
                ${SECTORS.map(
                  (s) =>
                    `<option value="${escapeHtml(s)}" ${chosenSector === s ? 'selected' : ''}>Setor ${escapeHtml(s)}</option>`
                ).join('')}
              </select>
            </div>

            <div class="field" id="approve-cell-wrap" style="${needsCell ? '' : 'display:none;'}">
              <label class="label" for="approve-cell">Célula</label>
              <select class="select" id="approve-cell" name="cellId" ${needsCell ? 'required' : ''} ${!(needsCell && chosenSector) ? 'disabled' : ''}>
                ${buildCellOptionsForSector(chosenSector, chosenCellId)}
              </select>
              <span class="field-hint">Selecione primeiro o setor para listar somente as células correspondentes.</span>
            </div>

            <div class="row-wrap" style="justify-content:flex-end; gap:8px; padding-top:4px;">
              <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
              <button type="button" class="btn btn-primary" data-action="confirm-approve-signup">
                ${icon('check', 15)}
                <span>Confirmar aprovação</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'cell-checkin') {
    if (!ui.authUser || getRoleLevel(ui.role) < getRoleLevel('lider')) {
      closeModal();
      return;
    }
    const cell =
      getScopedCells().find((c) => c.id === ui.modal.cellId) ||
      (canManageLeadership() ? appState.cells.find((c) => c.id === ui.modal.cellId) : null);
    if (!cell) {
      closeModal();
      return;
    }
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-cell-checkin">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-cell-checkin">Registrar check-in</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <form id="form-cell-checkin" class="stack-md" novalidate>
            <input type="hidden" name="celulaId" value="${escapeHtml(String(cell.id || ''))}" />
            <div class="summary-meta-box" style="padding:10px 12px; border:1px solid var(--border-hairline); border-radius:var(--radius-control); background:var(--bg-subtle);">
              <strong style="display:block; font-size:14px; color:var(--text-primary);">${escapeHtml(cell.name)}</strong>
              <span style="font-size:12px; color:var(--text-muted);">Setor ${escapeHtml(cell.sector)} · ${escapeHtml(cell.neighborhood)}</span>
            </div>

            <div class="form-grid form-grid-2">
              <div class="field">
                <label class="label" for="checkin-date">Data do encontro</label>
                <input class="input" id="checkin-date" name="data_encontro" type="date" required value="${escapeHtml(todayIso())}" />
              </div>
              <div class="field">
                <label class="label" for="checkin-present">Presentes</label>
                <input class="input tabular" id="checkin-present" name="presentes" type="number" min="0" required placeholder="0" />
              </div>
              <div class="field">
                <label class="label" for="checkin-visitors">Visitantes</label>
                <input class="input tabular" id="checkin-visitors" name="visitantes" type="number" min="0" value="0" />
              </div>
              <div class="field">
                <label class="label" for="checkin-offering">Oferta (opcional)</label>
                <input class="input tabular" id="checkin-offering" name="oferta" type="number" min="0" step="0.01" placeholder="0,00" />
              </div>
              <div class="field field-full">
                <label class="label" for="checkin-prayer">Pedido de oração (opcional)</label>
                <textarea class="textarea" id="checkin-prayer" name="pedido_oracao" rows="2" placeholder="Registre brevemente pedidos de oração da célula"></textarea>
              </div>
            </div>

            <div class="row-wrap" style="justify-content:flex-end; gap:8px; padding-top:4px;">
              <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
              <button type="button" class="btn btn-primary" data-action="confirm-cell-checkin">
                ${icon('check', 15)}
                <span>Salvar check-in</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'edit-member') {
    if (!canManageLeadership()) {
      closeModal();
      return;
    }
    const emailKey = String(ui.modal.email || '').trim().toLowerCase();
    const targetProfile = (appState.emailPermissions || []).find(
      (p) =>
        (ui.modal.profileId && String(p.id) === String(ui.modal.profileId)) ||
        (emailKey && String(p.email || '').trim().toLowerCase() === emailKey)
    );
    if (!targetProfile) {
      closeModal();
      return;
    }
    const memberName = ui.modal.nome !== undefined ? ui.modal.nome : String(targetProfile.nome || '').trim();
    const chosenRole = normalizeRoleId(ui.modal.roleBase || targetProfile.role_base || targetProfile.baseRole || 'membro');
    const chosenStage = normalizeStageOptionValue(
      ui.modal.estagioMembro !== undefined
        ? ui.modal.estagioMembro
        : String(targetProfile.estagio_membro || '').trim()
    );
    const chosenSector = SECTORS.includes(ui.modal.sector) ? ui.modal.sector : '';
    const chosenCellId = ui.modal.cellId ? String(ui.modal.cellId) : '';
    const isActive = ui.modal.ativo !== false;
    const birthDate = ui.modal.dataNascimento !== undefined
      ? ui.modal.dataNascimento
      : String(targetProfile.data_nascimento || '').trim();
    const baptismDate = ui.modal.dataBatismo !== undefined
      ? ui.modal.dataBatismo
      : String(targetProfile.data_batismo || '').trim();
    const entryType = ui.modal.tipoEntrada !== undefined
      ? ui.modal.tipoEntrada
      : String(targetProfile.tipo_entrada || '').trim();
    const pastoralNotes = ui.modal.observacoesPastorais !== undefined
      ? ui.modal.observacoesPastorais
      : String(targetProfile.observacoes_pastorais || '').trim();
    const needsSector = chosenRole === 'supervisor' || chosenRole === 'lider';
    const needsCell = chosenRole === 'lider';
    const roleOptions = [
      { id: 'membro', label: 'Membro' },
      { id: 'lider', label: 'Líder de célula' },
      { id: 'supervisor', label: 'Supervisor de setor' },
      { id: 'financeiro', label: 'Financeiro' },
      { id: 'pastor', label: 'Pastor' },
      { id: 'desenvolvedor', label: 'Desenvolvedor' },
    ];
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-edit-member">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-edit-member">Editar membro</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <form id="form-edit-member" class="stack-md" novalidate>
            <input type="hidden" name="profileId" value="${escapeHtml(String(targetProfile.id || ''))}" />
            <input type="hidden" name="email" value="${escapeHtml(targetProfile.email)}" />

            <div class="field">
              <label class="label" for="edit-member-name">Nome</label>
              <input class="input" id="edit-member-name" name="nome" type="text" value="${escapeHtml(memberName)}" placeholder="Nome completo" />
              <span class="field-hint">${escapeHtml(targetProfile.email)}</span>
            </div>

            <div class="form-grid form-grid-2">
              <div class="field">
                <label class="label" for="edit-member-role">Cargo</label>
                <select class="select" id="edit-member-role" name="roleBase" required>
                  ${roleOptions
                    .map(
                      (opt) =>
                        `<option value="${escapeHtml(opt.id)}" ${chosenRole === opt.id ? 'selected' : ''}>${escapeHtml(opt.label)}</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="field">
                <label class="label" for="edit-member-stage">Estágio do membro</label>
                <select class="select" id="edit-member-stage" name="estagio_membro">
                  <option value="" ${!chosenStage ? 'selected' : ''}>Não informado</option>
                  ${
                    chosenStage && !MEMBER_STAGE_OPTIONS.some((s) => s.toLowerCase() === chosenStage.toLowerCase())
                      ? `<option value="${escapeHtml(chosenStage)}" selected>${escapeHtml(chosenStage)}</option>`
                      : ''
                  }
                  ${MEMBER_STAGE_OPTIONS.map(
                    (stage) =>
                      `<option value="${escapeHtml(stage)}" ${chosenStage.toLowerCase() === stage.toLowerCase() ? 'selected' : ''}>${escapeHtml(stage)}</option>`
                  ).join('')}
                </select>
              </div>
            </div>

            <div class="field" id="edit-member-sector-wrap" style="${needsSector ? '' : 'display:none;'}">
              <label class="label" for="edit-member-sector">Setor designado</label>
              <select class="select" id="edit-member-sector" name="sector" ${needsSector ? 'required' : 'disabled'}>
                <option value="">Selecione o setor</option>
                ${SECTORS.map(
                  (s) =>
                    `<option value="${escapeHtml(s)}" ${chosenSector === s ? 'selected' : ''}>Setor ${escapeHtml(s)}</option>`
                ).join('')}
              </select>
            </div>

            <div class="field" id="edit-member-cell-wrap" style="${needsCell ? '' : 'display:none;'}">
              <label class="label" for="edit-member-cell">Célula designada</label>
              <select class="select" id="edit-member-cell" name="cellId" ${needsCell ? 'required' : ''} ${!(needsCell && chosenSector) ? 'disabled' : ''}>
                ${buildCellOptionsForSector(chosenSector, chosenCellId)}
              </select>
              <span class="field-hint">Selecione primeiro o setor para listar somente as células correspondentes.</span>
            </div>

            <div class="row-between" style="padding:10px 12px; border:1px solid var(--border-hairline); border-radius:var(--radius-control); background:var(--bg-subtle); align-items:center;">
              <div class="stack-sm" style="gap:2px;">
                <span class="label" style="margin:0;">Status de acesso</span>
                <span style="font-size:12px; color:var(--text-muted);">${isActive ? 'Ativo' : 'Inativo'}</span>
              </div>
              <button
                type="button"
                class="switch-btn ${isActive ? 'is-on' : ''}"
                data-action="toggle-edit-member-active"
                role="switch"
                aria-checked="${isActive ? 'true' : 'false'}"
                aria-label="Alternar status ativo do membro"
              >
                <span class="switch-thumb"></span>
              </button>
            </div>

            <div class="stack-sm" style="padding-top:8px; border-top:1px solid var(--border-hairline);">
              <span class="filter-popover-label">Dados opcionais (não obrigatórios)</span>
              <div class="form-grid form-grid-2">
                <div class="field">
                  <label class="label" for="edit-member-birth">Data de nascimento</label>
                  <input class="input" id="edit-member-birth" name="data_nascimento" type="date" value="${escapeHtml(birthDate)}" />
                </div>
                <div class="field">
                  <label class="label" for="edit-member-baptism">Data de batismo</label>
                  <input class="input" id="edit-member-baptism" name="data_batismo" type="date" value="${escapeHtml(baptismDate)}" />
                </div>
                <div class="field field-full">
                  <label class="label" for="edit-member-entry-type">Tipo de entrada</label>
                  <select class="select" id="edit-member-entry-type" name="tipo_entrada">
                    <option value="">Não informado</option>
                    ${MEMBER_ENTRY_TYPE_OPTIONS.map(
                      (opt) =>
                        `<option value="${escapeHtml(opt)}" ${entryType === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>`
                    ).join('')}
                  </select>
                </div>
                <div class="field field-full">
                  <label class="label" for="edit-member-notes">Observações pastorais</label>
                  <textarea class="textarea" id="edit-member-notes" name="observacoes_pastorais" rows="2" placeholder="Anotações pastorais confidenciais">${escapeHtml(pastoralNotes)}</textarea>
                </div>
              </div>
            </div>

            <div class="row-wrap" style="justify-content:flex-end; gap:8px; padding-top:4px;">
              <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
              <button type="button" class="btn btn-primary" data-action="confirm-edit-member">
                ${icon('check', 15)}
                <span>Salvar alterações</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'governance-doc') {
    if (!canManageLeadership()) {
      closeModal();
      return;
    }
    const m = ui.modal;
    const isEditing = Boolean(m.editingId);
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-gov-doc">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-gov-doc">${isEditing ? 'Editar registro' : 'Novo documento ou decisão'}</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <form id="form-governance-doc" class="stack-md" novalidate>
            <input type="hidden" name="docId" value="${escapeHtml(m.editingId || '')}" />
            <div class="field">
              <label class="label" for="gov-titulo">Título</label>
              <input class="input" id="gov-titulo" name="titulo" required value="${escapeHtml(m.titulo || '')}" placeholder="Ex.: Alinhamento de Liderança, Aprovação de Projeto, Estatuto IBVE" />
            </div>
            <div class="form-grid form-grid-2">
              <div class="field">
                <label class="label" for="gov-data">Data</label>
                <input class="input" id="gov-data" name="data_reuniao" type="date" required value="${escapeHtml(m.data_reuniao || todayIso())}" />
              </div>
              <div class="field">
                <label class="label" for="gov-tipo">Tipo</label>
                <select class="select" id="gov-tipo" name="tipo" required>
                  ${GOVERNANCE_DOC_TYPES.map(
                    (t) =>
                      `<option value="${escapeHtml(t)}" ${(m.tipo || GOVERNANCE_DOC_TYPES[0]) === t ? 'selected' : ''}>${escapeHtml(t)}</option>`
                  ).join('')}
                </select>
              </div>
            </div>
            <div class="field">
              <label class="label" for="gov-resumo">Resumo / Decisões (opcional)</label>
              <textarea class="textarea" id="gov-resumo" name="pauta_resumo" rows="3" placeholder="Decisões tomadas, responsáveis e próximos passos">${escapeHtml(m.pauta_resumo || '')}</textarea>
            </div>
            <div class="field">
              <label class="label" for="gov-url">Link do documento (opcional)</label>
              <input class="input" id="gov-url" name="documento_url" type="url" value="${escapeHtml(m.documento_url || '')}" placeholder="https://drive.google.com/..." />
              <span class="field-hint">Informe apenas um link externo (ex.: Google Drive) sem enviar arquivos pesados.</span>
            </div>
            <div class="row-wrap" style="justify-content:flex-end; gap:8px; padding-top:4px;">
              <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
              <button type="button" class="btn btn-primary" data-action="confirm-governance-doc">
                ${icon('check', 15)}
                <span>${isEditing ? 'Salvar alterações' : 'Registrar'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'member-document') {
    if (!canManageLeadership()) {
      closeModal();
      return;
    }
    const m = ui.modal;
    const docType = m.docType || 'declaracao_membresia';
    const memberName = String(m.nome || 'Membro').trim();
    const memberStage = String(m.estagioMembro || 'Membro').trim();
    const baptismDate = String(m.dataBatismo || '').trim();
    const destChurch = String(m.igrejaDestino || '').trim();
    const baptismText = baptismDate
      ? `, batizado(a) nas águas em ${formatDateBR(baptismDate)}`
      : '';
    const churchName = appState.church.name || 'Igreja Batista Vida e Esperança (IBVE)';
    const churchAddress =
      appState.church.address || 'Rua Batuíra, 121 — Bangu, Rio de Janeiro — RJ';
    const todayText = formatDateBR(todayIso());
    const docTitle =
      MEMBER_DOCUMENT_TYPES.find((d) => d.id === docType)?.label || 'Declaração de Membresia';
    let docBody = '';
    if (docType === 'declaracao_membresia') {
      docBody = `Declaramos para os devidos fins que ${memberName}${baptismText} encontra-se registrado(a) na ${churchName} com estágio de ${memberStage}, mantendo conduta cristã e comunhão regular com esta igreja local.`;
    } else if (docType === 'carta_transferencia') {
      const destText = destChurch ? `à ${destChurch}` : 'à igreja evangélica que receber esta carta';
      docBody = `Recomendamos e transferimos em comunhão cristã o(a) irmão(ã) ${memberName}${baptismText}, atualmente registrado(a) como ${memberStage} nesta ${churchName}, ${destText}. Rogamos as bênçãos do Senhor sobre sua nova caminhada e ministério.`;
    } else {
      const certDateText = baptismDate
        ? `foi batizado(a) nas águas em ${formatDateBR(baptismDate)}`
        : 'professou publicamente sua fé e foi batizado(a) nas águas';
      docBody = `Certificamos que ${memberName} ${certDateText}, em cumprimento à ordenança do Senhor Jesus Cristo (Mateus 28.19), na comunidade da ${churchName}.`;
    }

    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" style="max-width:680px;" role="dialog" aria-modal="true" aria-labelledby="modal-title-member-doc">
          <div class="modal-head no-print">
            <h2 class="modal-title" id="modal-title-member-doc">Gerar documento</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <div class="stack-md">
            <div class="form-grid form-grid-2 no-print">
              <div class="field">
                <label class="label" for="member-doc-type">Tipo de documento</label>
                <select class="select" id="member-doc-type">
                  ${MEMBER_DOCUMENT_TYPES.map(
                    (d) =>
                      `<option value="${escapeHtml(d.id)}" ${docType === d.id ? 'selected' : ''}>${escapeHtml(d.label)}</option>`
                  ).join('')}
                </select>
              </div>
              <div class="field">
                <label class="label" for="member-doc-baptism">Data de batismo (opcional)</label>
                <input class="input" id="member-doc-baptism" type="date" value="${escapeHtml(baptismDate)}" />
              </div>
              ${
                docType === 'carta_transferencia'
                  ? `<div class="field field-full">
                      <label class="label" for="member-doc-dest">Igreja de destino (opcional)</label>
                      <input class="input" id="member-doc-dest" type="text" value="${escapeHtml(destChurch)}" placeholder="Ex.: Igreja Batista Central" />
                    </div>`
                  : ''
              }
            </div>

            <article class="member-doc-sheet" aria-label="Pré-visualização do documento">
              <div class="member-doc-header">
                <p class="member-doc-church">${escapeHtml(churchName)}</p>
                <p class="member-doc-address">${escapeHtml(churchAddress)}</p>
              </div>
              <h3 class="member-doc-title">${escapeHtml(docTitle)}</h3>
              <p class="member-doc-body">${escapeHtml(docBody)}</p>
              <div class="member-doc-meta">
                <span><strong>Membro:</strong> ${escapeHtml(memberName)}</span>
                <span><strong>Estágio:</strong> ${escapeHtml(memberStage)}</span>
                ${baptismDate ? `<span><strong>Batismo:</strong> ${escapeHtml(formatDateBR(baptismDate))}</span>` : ''}
              </div>
              <p style="margin:6px 0 0; font-size:13px; color:#374151; text-align:right;">Rio de Janeiro, ${escapeHtml(todayText)}.</p>
              <div class="member-doc-signatures">
                <div class="member-doc-sig-line">Pastor Presidente<br /><strong>${escapeHtml(PASTORAL_BODY.president.name)}</strong></div>
                <div class="member-doc-sig-line">Secretaria / Liderança<br /><strong>${escapeHtml(churchName)}</strong></div>
              </div>
            </article>

            <div class="row-wrap no-print" style="justify-content:flex-end; gap:8px;">
              <button type="button" class="btn btn-outline btn-sm" data-action="close-modal">Fechar</button>
              <button type="button" class="btn btn-primary btn-sm" data-action="print-member-document">
                ${icon('fileText', 15)}
                <span>Imprimir / Salvar PDF</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'ministry-schedule') {
    if (!ui.authUser || getRoleLevel(ui.role) < getRoleLevel('lider')) {
      closeModal();
      return;
    }
    const m = ui.modal;
    const isEditing = Boolean(m.editingId);
    const volunteerSuggestions = (appState.emailPermissions || [])
      .filter((p) => p && p.ativo !== false)
      .map((p) => String(p.nome || '').trim())
      .filter(Boolean);
    const uniqueNames = [...new Set(volunteerSuggestions)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-schedule">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-schedule">${isEditing ? 'Editar escala' : 'Nova escala de ministério'}</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <form id="form-ministry-schedule" class="stack-md" novalidate>
            <input type="hidden" name="scheduleId" value="${escapeHtml(m.editingId || '')}" />
            <div class="field">
              <span class="label">Atalhos rápidos de culto</span>
              <div class="row-wrap" style="gap:6px;">
                ${RECURRING_SERVICE_PRESETS.map(
                  (p) =>
                    `<button type="button" class="btn btn-outline btn-sm" data-action="apply-schedule-preset" data-preset="${escapeHtml(p.id)}">${escapeHtml(p.label)}</button>`
                ).join('')}
              </div>
              <span class="field-hint">Pré-preenche evento, horário e ministério (no Culto Kids); escolha apenas a data e o voluntário.</span>
            </div>
            <div class="form-grid form-grid-2">
              <div class="field">
                <label class="label" for="sched-date">Data do culto</label>
                <input class="input" id="sched-date" name="data_culto" type="date" required value="${escapeHtml(m.data_culto || todayIso())}" />
              </div>
              <div class="field">
                <label class="label" for="sched-time">Horário</label>
                <input class="input" id="sched-time" name="horario" type="text" required value="${escapeHtml(m.horario || '18h30')}" placeholder="Ex.: 18h30" />
              </div>
              <div class="field field-full">
                <label class="label" for="sched-event">Evento / Culto</label>
                <input class="input" id="sched-event" name="evento_nome" type="text" value="${escapeHtml(m.evento_nome || 'Culto de Celebração')}" placeholder="Ex.: Culto de Domingo" />
              </div>
              <div class="field">
                <label class="label" for="sched-ministry">Ministério</label>
                <select class="select" id="sched-ministry" name="ministerio" required>
                  ${MINISTRY_OPTIONS.map(
                    (min) =>
                      `<option value="${escapeHtml(min)}" ${(m.ministerio || MINISTRY_OPTIONS[0]) === min ? 'selected' : ''}>${escapeHtml(min)}</option>`
                  ).join('')}
                </select>
              </div>
              <div class="field">
                <label class="label" for="sched-status">Status</label>
                <select class="select" id="sched-status" name="status" required>
                  ${SCHEDULE_STATUS_OPTIONS.map(
                    (st) =>
                      `<option value="${escapeHtml(st.id)}" ${(m.status || 'pendente') === st.id ? 'selected' : ''}>${escapeHtml(st.label)}</option>`
                  ).join('')}
                </select>
              </div>
              <div class="field field-full">
                <label class="label" for="sched-volunteer">Voluntário</label>
                <input class="input" id="sched-volunteer" name="voluntario_nome" list="schedule-volunteer-list" required value="${escapeHtml(m.voluntario_nome || '')}" placeholder="Digite o nome ou escolha um membro cadastrado" />
                <datalist id="schedule-volunteer-list">
                  ${uniqueNames.map((n) => `<option value="${escapeHtml(n)}"></option>`).join('')}
                </datalist>
              </div>
            </div>
            <div class="row-wrap" style="justify-content:flex-end; gap:8px; padding-top:4px;">
              <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
              <button type="button" class="btn btn-primary" data-action="confirm-ministry-schedule">
                ${icon('check', 15)}
                <span>${isEditing ? 'Salvar alterações' : 'Salvar escala'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'carousel-media') {
    if (!isDeveloper()) {
      closeModal();
      return;
    }
    const existing = ui.modal.id
      ? (appState.carouselMedia || []).find((m) => m.id === ui.modal.id)
      : null;
    const isEdit = Boolean(existing);
    const chosenType = ui.modal.mediaType === 'video' ? 'video' : 'imagem';
    const acceptAttr = chosenType === 'video' ? 'video/mp4,video/webm,video/*' : 'image/*';
    const nextOrder =
      (Array.isArray(appState.carouselMedia) ? appState.carouselMedia : []).reduce(
        (max, item) => Math.max(max, Number(item.order || 0)),
        0
      ) + 1;
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-carousel">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-carousel">${isEdit ? 'Editar mídia do carrossel' : 'Adicionar mídia'}</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <form id="form-carousel-media" class="stack-md">
            <div class="form-grid form-grid-2">
              <div class="field">
                <label class="label" for="carousel-media-type">Tipo de mídia</label>
                <select class="select" id="carousel-media-type" name="type">
                  <option value="imagem" ${chosenType === 'imagem' ? 'selected' : ''}>Imagem</option>
                  <option value="video" ${chosenType === 'video' ? 'selected' : ''}>Vídeo</option>
                </select>
              </div>
              <div class="field">
                <label class="label" for="carousel-media-order">Ordem</label>
                <input class="input tabular" id="carousel-media-order" name="order" type="number" min="1" required value="${escapeHtml(String(ui.modal.order ?? existing?.order ?? nextOrder))}" />
              </div>
            </div>

            <div class="field">
              <label class="label" for="carousel-media-title">Título curto</label>
              <input class="input" id="carousel-media-title" name="title" type="text" required maxlength="90" value="${escapeHtml(ui.modal.title ?? existing?.title ?? '')}" placeholder="Ex.: Culto de Domingo — 18h30" />
            </div>

            <div class="field">
              <label class="label" for="carousel-media-subtitle">Subtítulo (opcional)</label>
              <input class="input" id="carousel-media-subtitle" name="subtitle" type="text" maxlength="120" value="${escapeHtml(ui.modal.subtitle ?? existing?.subtitle ?? '')}" placeholder="Ex.: Rua Batuíra, 121 — Bangu" />
            </div>

            <div class="field">
              <label class="label" for="carousel-file-input">Enviar arquivo para midias-ibve</label>
              <input type="file" id="carousel-file-input" class="file-input-hidden" accept="${acceptAttr}" />
              <div class="row-wrap" style="gap:8px; align-items:center;">
                <label for="carousel-file-input" class="btn btn-outline btn-sm" style="cursor:pointer;">
                  ${icon('upload', 14)}
                  <span>${isEdit && existing?.storagePath ? 'Substituir arquivo' : 'Escolher arquivo'}</span>
                </label>
                <span class="field-hint" style="margin:0;">
                  ${
                    ui.modal.fileName
                      ? escapeHtml(ui.modal.fileName)
                      : existing?.storagePath
                        ? `Atual: ${escapeHtml(existing.storagePath)}`
                        : chosenType === 'video'
                          ? 'MP4 ou WebM'
                          : 'PNG, JPG ou WebP (16:9 recomendado)'
                  }
                </span>
              </div>
            </div>

            <div class="field">
              <label class="label" for="carousel-media-url">Ou informar URL direta (opcional ao enviar arquivo)</label>
              <input class="input mono" id="carousel-media-url" name="url" type="url" value="${escapeHtml(ui.modal.url ?? existing?.url ?? '')}" placeholder="https://..." />
            </div>

            <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; font-size:13px; font-weight:500;">
              <input type="checkbox" id="carousel-media-active" name="active" ${(ui.modal.active ?? existing?.active ?? true) ? 'checked' : ''} style="width:16px; height:16px; accent-color:var(--accent-green);" />
              <span>Ativo no carrossel</span>
            </label>

            <div class="row-wrap" style="justify-content:flex-end; gap:8px; padding-top:4px;">
              <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
              <button type="submit" class="btn btn-primary">
                ${icon('check', 15)}
                <span>${isEdit ? 'Salvar alterações' : 'Publicar no carrossel'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'pix') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop is-drawer" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-pix">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-pix">Ofertar</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          ${renderPixCard()}
        </div>
      </div>
    `;
    return;
  }

  if (ui.modal.type === 'cropper' && ui.cropper) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title-crop">
          <div class="modal-head">
            <h2 class="modal-title" id="modal-title-crop">Ajustar recorte da logo</h2>
            <button type="button" class="icon-btn" data-action="close-modal" aria-label="Fechar">${icon('x', 18)}</button>
          </div>
          <p class="field-hint" style="margin:0;">Arraste a imagem para centralizar e use o controle abaixo para ajustar o zoom.</p>
          <div class="cropper-stage" id="cropper-stage">
            <canvas id="cropper-canvas" width="240" height="240"></canvas>
          </div>
          <div class="field">
            <label class="label" for="cropper-zoom">Zoom</label>
            <input class="range-input" id="cropper-zoom" type="range" min="1" max="3" step="0.02" value="${escapeHtml(ui.cropper.zoom)}" />
          </div>
          <div class="row-wrap" style="justify-content:flex-end;">
            <button type="button" class="btn btn-outline" data-action="close-modal">Cancelar</button>
            <button type="button" class="btn btn-primary" data-action="save-cropped-logo">
              ${icon('check', 15)}
              <span>Aplicar logo</span>
            </button>
          </div>
        </div>
      </div>
    `;
    initCropperCanvas();
  }
}

function initCropperCanvas() {
  const canvas = document.getElementById('cropper-canvas');
  const stage = document.getElementById('cropper-stage');
  const zoomInput = document.getElementById('cropper-zoom');
  if (!canvas || !stage || !ui.cropper) return;

  const ctx = canvas.getContext('2d');
  const img = ui.cropper.img;

  const draw = () => {
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);

    const baseScale = Math.max(size / img.width, size / img.height);
    const scale = baseScale * ui.cropper.zoom;
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const x = (size - drawW) / 2 + ui.cropper.offsetX;
    const y = (size - drawH) / 2 + ui.cropper.offsetY;
    ctx.drawImage(img, x, y, drawW, drawH);
  };

  draw();

  if (zoomInput) {
    zoomInput.addEventListener('input', (e) => {
      ui.cropper.zoom = Number(e.target.value || 1);
      draw();
    });
  }

  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const onDown = (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    stage.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    if (!dragging || !ui.cropper) return;
    ui.cropper.offsetX += e.clientX - lastX;
    ui.cropper.offsetY += e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    draw();
  };
  const onUp = () => {
    dragging = false;
  };

  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
}

/* -------------------------------------------------------------------------- */
/* Renderização principal                                                     */
/* -------------------------------------------------------------------------- */

function getRoleNavCount(tabId) {
  if (tabId === 'membresia' && ['financeiro', 'pastor', 'desenvolvedor'].includes(ui.role)) {
    const p =
      appState.membershipRequests.filter((r) => r.status === 'pendente').length +
      (canManageLeadership() ? getPendingSignupRequests().length : 0);
    return p > 0 ? String(p) : '';
  }
  if (tabId === 'alertas' && ui.role === 'supervisor') {
    const lockedSector = getLockedSector();
    const scopedCells = getScopedCells();
    const cells = lockedSector
      ? scopedCells
      : ui.supervisorSector === 'Todos'
        ? scopedCells
        : scopedCells.filter((c) => c.sector === ui.supervisorSector);
    const count = collectAllAlerts(cells).length;
    return count > 0 ? String(count) : '';
  }
  return '';
}

function renderMainContent() {
  if (ui.tab === 'inspire-school') {
    return renderInspireSchoolView();
  }
  if (ui.role === 'visitante' || ui.role === 'membro') return renderVisitante();
  if (ui.role === 'lider') return renderLider();
  if (ui.role === 'supervisor') return renderSupervisor();
  const baseLevel = getRoleLevel(getActiveScope().baseRole);
  if (ui.role === 'financeiro' && baseLevel >= getRoleLevel('financeiro')) return renderAdmin();
  if (ui.role === 'pastor' && baseLevel >= getRoleLevel('pastor')) return renderPastor();
  if (ui.role === 'desenvolvedor' && baseLevel >= getRoleLevel('desenvolvedor')) return renderDesenvolvedor();
  return renderVisitante();
}

function stopApprovalWatcher() {
  if (typeof approvalUnsubscribe === 'function') {
    try {
      approvalUnsubscribe();
    } catch {
      // ignora erro ao encerrar assinatura Realtime
    }
  }
  approvalUnsubscribe = null;
  approvalWatchedUserId = null;
}

async function ensureApprovalWatcher(user) {
  if (!user || getProfileApprovalStatus(user) !== 'pendente') {
    stopApprovalWatcher();
    return;
  }
  const uid = String(user.user_id || user.id || '').trim();
  if (!uid) return;
  if (approvalWatchedUserId === uid && approvalUnsubscribe) return;

  stopApprovalWatcher();
  approvalWatchedUserId = uid;

  const unsub = await subscribeToMyProfileApproval(uid, (updatedProfile) => {
    if (!updatedProfile) return;
    if (approvalWatchedUserId !== uid) return;

    const nextStatus = getProfileApprovalStatus(updatedProfile);
    if (nextStatus === 'aprovado' && updatedProfile.ativo === true) {
      const roleBase = normalizeRoleId(updatedProfile.role_base);
      const roleObj = ROLES.find((r) => r.id === roleBase);
      const roleLabel = roleObj ? roleObj.label : roleBase;
      ui.approvalReady = { roleBase, roleLabel };
      stopApprovalWatcher();
      renderApp();
      return;
    }

    if (nextStatus === 'recusado') {
      ui.authUser = {
        ...ui.authUser,
        status_aprovacao: 'recusado',
        ativo: false,
      };
      stopApprovalWatcher();
      renderApp();
    }
  });

  if (approvalWatchedUserId === uid) {
    approvalUnsubscribe = unsub;
  } else {
    try {
      unsub();
    } catch {
      // ignora erro ao descartar canal obsoleto
    }
  }
}

function renderApprovalBanner() {
  if (!ui.authUser || !isUserBlockedByApproval(ui.authUser)) return '';
  if (ui.approvalReady) return '';

  const status = getProfileApprovalStatus(ui.authUser);
  const contactEmail = appState.church.publicEmail || 'ibve1962@gmail.com';
  if (status === 'recusado') {
    return `
      <div class="approval-banner is-rejected" role="status" aria-live="polite">
        ${icon('alertTriangle', 16)}
        <span>
          Seu acesso interno não foi liberado neste momento. Você pode continuar navegando como visitante ou falar com a liderança pelo e-mail
          <a class="auth-status-contact" href="mailto:${escapeHtml(contactEmail)}">${escapeHtml(contactEmail)}</a>.
        </span>
      </div>
    `;
  }

  return `
    <div class="approval-banner" role="status" aria-live="polite">
      ${icon('info', 16)}
      <span>Cadastro em análise pela liderança da família IBVE. Enquanto isso, você navega como visitante.</span>
    </div>
  `;
}

function renderApprovalReadyCard() {
  if (!ui.approvalReady) return '';
  const roleLabel = String(ui.approvalReady.roleLabel || ui.approvalReady.roleBase || 'Membro');

  return `
    <aside class="approval-ready-card" role="alert" aria-live="assertive">
      <div class="approval-ready-icon" aria-hidden="true">${icon('check', 16)}</div>
      <div class="approval-ready-body">
        <p class="approval-ready-text">
          Seu acesso foi aprovado como <strong>${escapeHtml(roleLabel)}</strong>! Atualize a página para liberar seu painel.
        </p>
        <div class="approval-ready-actions">
          <button type="button" class="btn btn-primary btn-sm" data-action="reload-page">
            ${icon('refresh', 14)}
            <span>Atualizar página</span>
          </button>
        </div>
      </div>
    </aside>
  `;
}

function renderLoginGate() {
  const root = document.getElementById('app');
  if (!root) return;

  syncBodyDensity('sobrio');
  const isSignup = ui.authMode === 'signup';
  const errorHtml = ui.authError
    ? `<div class="auth-error" role="alert">
        ${icon('alertTriangle', 16)}
        <span>${escapeHtml(ui.authError)}</span>
      </div>`
    : '';
  const noticeHtml = ui.authNotice
    ? `<div class="auth-success" role="status">
        ${icon('check', 16)}
        <span>${escapeHtml(ui.authNotice)}</span>
      </div>`
    : '';

  root.innerHTML = `
    <div class="auth-gate">
      <div class="auth-card">
        <div class="auth-brand">
          <div class="auth-logo-slot">${getLogoMarkup(64)}</div>
          <h1 class="auth-title">${escapeHtml(appState.church.name)}</h1>
        </div>

        ${
          !ui.authChecked
            ? `<div class="auth-loading" role="status">
                ${icon('refresh', 16)}
                <span>Verificando sessão...</span>
              </div>`
            : `${errorHtml}${noticeHtml}
              ${
                isSignup
                  ? `<form id="form-supabase-signup" class="stack-md" novalidate>
                      <div class="field">
                        <label class="label" for="signup-name">Nome completo</label>
                        <input class="input" id="signup-name" name="fullName" type="text" required autocomplete="name" placeholder="Seu nome completo" value="${escapeHtml(ui.lastSignupName)}" ${ui.authLoading ? 'disabled' : ''} />
                      </div>
                      <div class="field">
                        <label class="label" for="signup-email">E-mail</label>
                        <input class="input" id="signup-email" name="email" type="email" required autocomplete="email" placeholder="voce@exemplo.com" value="${escapeHtml(ui.lastLoginEmail)}" ${ui.authLoading ? 'disabled' : ''} />
                      </div>
                      <div class="field">
                        <label class="label" for="signup-password">Senha</label>
                        <input class="input" id="signup-password" name="password" type="password" required minlength="6" autocomplete="new-password" placeholder="Mínimo de 6 caracteres" ${ui.authLoading ? 'disabled' : ''} />
                      </div>
                      <button type="submit" class="btn btn-primary" style="width:100%; justify-content:center;" ${ui.authLoading ? 'disabled' : ''}>
                        ${icon('userPlus', 15)}
                        <span>${ui.authLoading ? 'Criando conta...' : 'Criar conta'}</span>
                      </button>
                    </form>
                    <div class="auth-mode-row">
                      <span>Já tem conta?</span>
                      <button type="button" class="auth-mode-link" data-action="switch-auth-mode" data-mode="login" ${ui.authLoading ? 'disabled' : ''}>Voltar para entrar</button>
                    </div>`
                  : `<form id="form-supabase-gate-login" class="stack-md" novalidate>
                      <div class="field">
                        <label class="label" for="gate-email">E-mail</label>
                        <input class="input" id="gate-email" name="email" type="email" required autocomplete="email" placeholder="voce@ibve.org.br" value="${escapeHtml(ui.lastLoginEmail)}" ${ui.authLoading ? 'disabled' : ''} />
                      </div>
                      <div class="field">
                        <label class="label" for="gate-password">Senha</label>
                        <input class="input" id="gate-password" name="password" type="password" required autocomplete="current-password" placeholder="••••••••" ${ui.authLoading ? 'disabled' : ''} />
                      </div>
                      <button type="submit" class="btn btn-primary" style="width:100%; justify-content:center;" ${ui.authLoading ? 'disabled' : ''}>
                        ${icon('lock', 15)}
                        <span>${ui.authLoading ? 'Entrando...' : 'Entrar'}</span>
                      </button>
                    </form>
                    <div class="auth-mode-row">
                      <span>Novo por aqui?</span>
                      <button type="button" class="auth-mode-link" data-action="switch-auth-mode" data-mode="signup" ${ui.authLoading ? 'disabled' : ''}>Criar conta</button>
                    </div>`
              }

              <div class="auth-divider"><span>ou</span></div>

              <button type="button" class="btn btn-outline auth-guest-btn" data-action="continue-as-guest">
                <span>Continuar como visitante</span>
              </button>`
        }
      </div>

      <p class="auth-gate-footer">
        ${escapeHtml(appState.church.address || 'Rua Batuíra, 121 — Bangu, Rio de Janeiro')} · ${escapeHtml(appState.church.publicEmail || 'ibve1962@gmail.com')}
      </p>
    </div>
  `;

  renderModal();
}

function renderApp() {
  const root = document.getElementById('app');
  if (!root) return;

  if (!ui.authUser && !ui.guestMode) {
    renderLoginGate();
    return;
  }

  const scope = getActiveScope();
  const baseRole = scope.baseRole;
  const isGuest = !ui.authUser && ui.guestMode;
  const isPendingOrRefused = Boolean(ui.authUser && isUserBlockedByApproval(ui.authUser));
  const lockedSector = getLockedSector();
  const allowedRoles = isGuest || isPendingOrRefused ? [] : getAllowedRolesForBase(baseRole);
  if (!isGuest && !isPendingOrRefused && !allowedRoles.some((r) => r.id === ui.role)) {
    ui.role = baseRole;
  }
  if (isGuest || isPendingOrRefused) {
    ui.role = 'visitante';
  }
  if (lockedSector) {
    ui.supervisorSector = lockedSector;
    ui.cellSector = lockedSector;
    const scoped = getScopedCells();
    if (!scoped.some((c) => c.id === ui.leaderCellId)) {
      ui.leaderCellId = scoped[0]?.id || '';
    }
  }

  const tabs = TABS_BY_ROLE[ui.role] || TABS_BY_ROLE.visitante;
  if (!tabs.some((t) => t.id === ui.tab)) {
    ui.tab = tabs[0].id;
  }

  syncBodyDensity(ui.role);
  const openPendingCount = appState.pendingSurvey.filter((p) => !p.resolved).length;
  const syncStatus = getSyncStatus();

  const headerControls = ui.authUser
    ? `
        ${
          allowedRoles.length > 1
            ? `<div class="role-select-wrap">
                <select class="role-select" id="role-select" aria-label="Selecionar visualização permitida">
                  ${allowedRoles
                    .map(
                      (r) =>
                        `<option value="${escapeHtml(r.id)}" ${r.id === ui.role ? 'selected' : ''}>${escapeHtml(r.label)}</option>`
                    )
                    .join('')}
                </select>
                <span class="role-select-chevron">${icon('chevronDown', 15)}</span>
              </div>`
            : `<span class="role-lock-label">${escapeHtml(allowedRoles[0]?.label || 'Visitante')}</span>`
        }
        <button type="button" class="btn btn-outline btn-sm btn-logout" data-action="sign-out-supabase" aria-label="Sair">
          ${icon('logOut', 14)}
          <span>Sair</span>
        </button>
      `
    : `
        <button type="button" class="btn btn-outline btn-sm btn-logout" data-action="return-to-login" aria-label="Entrar">
          ${icon('lock', 14)}
          <span>Entrar</span>
        </button>
      `;

  root.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="topbar-inner">
          <button type="button" class="brand-btn" data-action="brand-click" aria-label="${escapeHtml(appState.church.name)}">
            <span class="brand-logo-slot">${getLogoMarkup(24)}</span>
            <span class="brand-wordmark">${escapeHtml(appState.church.name)}</span>
          </button>

          <div class="role-switcher" style="gap:8px;">
            ${headerControls}
          </div>
        </div>
      </header>

      <div class="workspace">
        <aside class="sidebar" aria-label="Navegação principal">
          ${tabs
            .map((t) => {
              const count = getRoleNavCount(t.id);
              const isTabLocked = t.id === 'inspire-school' && ui.role === 'visitante';
              return `
                <button type="button" class="sidebar-btn ${ui.tab === t.id ? 'is-active' : ''} ${isTabLocked ? 'is-nav-locked' : ''}" data-action="go-tab" data-tab="${escapeHtml(t.id)}">
                  <span class="sidebar-btn-main">
                    ${icon(t.icon, 17)}
                    <span>${escapeHtml(t.label)}</span>
                  </span>
                  ${
                    isTabLocked
                      ? `<span class="nav-lock-icon" aria-label="Bloqueado para visitante">${icon('lock', 13)}</span>`
                      : count
                        ? `<span class="sidebar-count">${escapeHtml(count)}</span>`
                        : ''
                  }
                </button>
              `;
            })
            .join('')}
          ${
            ui.authUser
              ? `<div class="sidebar-divider"></div>
                 <div class="stack-sm" style="padding:0 6px;">
                   <div class="sidebar-meta" style="padding:0;">
                     <strong style="color:var(--text-primary); word-break:break-all;">${escapeHtml(ui.authUser.email)}</strong>
                   </div>
                   <button type="button" class="btn btn-outline btn-sm" style="justify-content:center; width:100%;" data-action="sign-out-supabase">
                     ${icon('logOut', 14)}
                     <span>Sair</span>
                   </button>
                 </div>`
              : `<div class="sidebar-divider"></div>
                 <div class="stack-sm" style="padding:0 6px;">
                   <button type="button" class="btn btn-outline btn-sm" style="justify-content:center; width:100%;" data-action="return-to-login">
                     ${icon('lock', 14)}
                     <span>Entrar</span>
                   </button>
                 </div>`
          }
          <div class="sidebar-meta">
            ${escapeHtml(appState.church.name)}${lockedSector ? `<br />Escopo: Setor ${escapeHtml(lockedSector)}` : ''}${ui.authUser && openPendingCount > 0 ? `<br />${openPendingCount} pendência(s) de levantamento` : ''}
          </div>
        </aside>

        <main class="main-content" id="main-content">
          ${renderApprovalBanner()}
          ${renderMainContent()}
        </main>
      </div>

      ${renderApprovalReadyCard()}

      <footer class="app-footer">
        <div class="footer-inner">
          <div class="footer-top">
            <span>${escapeHtml(appState.church.name)} · ${escapeHtml(appState.church.yearTheme || '2026 — Aprofundando na Verdade')}</span>
            <span class="row-wrap" style="gap:8px; align-items:center;">
              ${
                !isGuest && getOfflineQueueCount() > 0
                  ? `<button type="button" class="sync-queue-chip" data-action="flush-offline-queue" title="Enviar alterações salvas sem internet">
                      ${icon('refresh', 11)}
                      <span>${getOfflineQueueCount()} pendente(s) · Enviar</span>
                    </button>`
                  : ''
              }
              <span>${escapeHtml(isGuest ? 'Modo visitante' : syncStatus.label)}</span>
            </span>
          </div>
          <div class="footer-church-row">
            <div class="footer-meta-group">
              <span>${icon('mapPin', 13)} ${escapeHtml(appState.church.address || 'Rua Batuíra, 121 — Bangu, Rio de Janeiro')}</span>
              <span aria-hidden="true">·</span>
              <a href="mailto:${escapeHtml(appState.church.publicEmail || 'ibve1962@gmail.com')}" class="footer-contact-link">
                ${icon('mail', 13)}
                <span>${escapeHtml(appState.church.publicEmail || 'ibve1962@gmail.com')}</span>
              </a>
              <span aria-hidden="true">·</span>
              <span>Pr. Presidente: <strong>${escapeHtml(appState.church.pastorName || 'Roberto Barreto')}</strong> (${escapeHtml(appState.church.pastorHandle || '@robertob.barreto')})</span>
            </div>
            <a
              href="${escapeHtml(appState.church.instagramUrl || 'https://www.instagram.com/ibvidaeesperanca/')}"
              target="_blank"
              rel="noopener noreferrer"
              class="footer-ig-link"
              aria-label="Instagram oficial Igreja Batista Vida e Esperança (IBVE)"
            >
              ${icon('instagram', 14)}
              <span>@ibvidaeesperanca</span>
            </a>
          </div>
        </div>
      </footer>

      <nav class="bottom-nav" aria-label="Navegação inferior">
        ${tabs
          .map((t) => {
            const isTabLocked = t.id === 'inspire-school' && ui.role === 'visitante';
            return `
          <button type="button" class="bottom-nav-btn ${ui.tab === t.id ? 'is-active' : ''} ${isTabLocked ? 'is-nav-locked' : ''}" data-action="go-tab" data-tab="${escapeHtml(t.id)}">
            ${icon(isTabLocked ? 'lock' : t.icon, 19)}
            <span>${escapeHtml(t.label)}</span>
          </button>
        `;
          })
          .join('')}
      </nav>
    </div>
  `;

  renderModal();
  initHeroCarousel();
  syncRejectedExpiryTimer();
}

/* -------------------------------------------------------------------------- */
/* Eventos delegados                                                          */
/* -------------------------------------------------------------------------- */

async function handleClick(event) {
  const clickedOutsideMembershipPopover =
    ui.membershipPopoverOpen && !event.target.closest('#membership-popover-wrap');
  const clickedOutsideCellPopover =
    ui.cellPopoverOpen && !event.target.closest('#cell-popover-wrap');
  if (clickedOutsideMembershipPopover) ui.membershipPopoverOpen = false;
  if (clickedOutsideCellPopover) ui.cellPopoverOpen = false;

  const target = event.target.closest('[data-action]');
  if (!target) {
    if (clickedOutsideMembershipPopover || clickedOutsideCellPopover) renderApp();
    return;
  }

  const action = target.dataset.action;

  if (action === 'continue-as-guest') {
    ui.guestMode = true;
    ui.authError = '';
    ui.role = 'visitante';
    ui.tab = 'inicio';
    closeModal();
    renderApp();
    return;
  }

  if (action === 'return-to-login') {
    ui.guestMode = false;
    ui.authError = '';
    ui.role = 'visitante';
    ui.tab = 'inicio';
    closeModal();
    renderApp();
    return;
  }

  if (action === 'open-auth-modal') {
    if (!ui.authUser) {
      ui.guestMode = false;
      ui.authError = '';
      closeModal();
      renderApp();
      return;
    }
    ui.modal = { type: 'auth' };
    renderModal();
    return;
  }

  if (action === 'switch-auth-mode') {
    const mode = target.dataset.mode === 'signup' ? 'signup' : 'login';
    ui.authMode = mode;
    ui.authError = '';
    ui.authNotice = '';
    renderLoginGate();
    return;
  }

  if (action === 'carousel-prev') {
    updateHeroCarouselDom(ui.carouselIndex - 1);
    return;
  }

  if (action === 'carousel-next') {
    updateHeroCarouselDom(ui.carouselIndex + 1);
    return;
  }

  if (action === 'carousel-goto') {
    const idx = Number(target.dataset.index || 0);
    if (Number.isFinite(idx)) updateHeroCarouselDom(idx);
    return;
  }

  if (action === 'open-carousel-manager') {
    if (!isDeveloper()) return;
    ui.role = 'desenvolvedor';
    ui.tab = 'config';
    renderApp();
    setTimeout(() => {
      const section = document.getElementById('carousel-manager-section');
      if (section instanceof HTMLDetailsElement) section.open = true;
      section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return;
  }

  if (action === 'open-add-carousel-media') {
    if (!isDeveloper()) {
      showToast('Apenas o perfil Desenvolvedor gerencia o carrossel.', 'error');
      return;
    }
    pendingCarouselFile = null;
    ui.modal = {
      type: 'carousel-media',
      id: null,
      mediaType: 'imagem',
      title: '',
      subtitle: '',
      url: '',
      order: undefined,
      active: true,
      fileName: '',
    };
    renderModal();
    return;
  }

  if (action === 'open-edit-carousel-media') {
    if (!isDeveloper()) {
      showToast('Apenas o perfil Desenvolvedor gerencia o carrossel.', 'error');
      return;
    }
    const existing = (appState.carouselMedia || []).find((m) => m.id === target.dataset.id);
    if (!existing) return;
    pendingCarouselFile = null;
    ui.modal = {
      type: 'carousel-media',
      id: existing.id,
      mediaType: existing.type === 'video' ? 'video' : 'imagem',
      title: existing.title || '',
      subtitle: existing.subtitle || '',
      url: existing.url || '',
      order: existing.order ?? 1,
      active: existing.active !== false,
      fileName: '',
    };
    renderModal();
    return;
  }

  if (action === 'open-approve-signup') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem aprovar cadastros.', 'error');
      return;
    }
    const approveId = target.dataset.id || '';
    const approveEmail = String(target.dataset.email || '').trim().toLowerCase();
    const targetProfile = (appState.emailPermissions || []).find(
      (p) =>
        (approveId && String(p.id) === String(approveId)) ||
        String(p.email || '').trim().toLowerCase() === approveEmail
    );
    ui.modal = {
      type: 'approve-signup',
      id: approveId,
      email: approveEmail,
      roleBase: 'membro',
      estagioMembro: normalizeStageOptionValue(targetProfile?.estagio_membro) || 'Membro',
      sector: '',
      cellId: '',
    };
    renderModal();
    return;
  }

  if (action === 'confirm-approve-signup') {
    const form = document.getElementById('form-approve-signup');
    if (form instanceof HTMLFormElement) {
      await submitApproveSignup(form, target);
    }
    return;
  }

  if (action === 'open-cell-checkin') {
    if (!ui.authUser || getRoleLevel(ui.role) < getRoleLevel('lider')) {
      showToast('Apenas líderes e liderança podem registrar check-in da célula.', 'error');
      return;
    }
    const cellId = String(target.dataset.id || '').trim();
    const cell =
      getScopedCells().find((c) => c.id === cellId) ||
      (canManageLeadership() ? appState.cells.find((c) => c.id === cellId) : null);
    if (!cell) {
      showToast('Célula não encontrada para check-in.', 'error');
      return;
    }
    ui.modal = { type: 'cell-checkin', cellId: cell.id };
    renderModal();
    return;
  }

  if (action === 'confirm-cell-checkin') {
    const form = document.getElementById('form-cell-checkin');
    if (form instanceof HTMLFormElement) {
      await submitCellCheckin(form, target);
    }
    return;
  }

  if (action === 'open-new-governance-doc') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem registrar documentos e decisões.', 'error');
      return;
    }
    ui.modal = {
      type: 'governance-doc',
      editingId: '',
      titulo: '',
      data_reuniao: todayIso(),
      tipo: GOVERNANCE_DOC_TYPES[0],
      pauta_resumo: '',
      documento_url: '',
    };
    renderModal();
    return;
  }

  if (action === 'open-edit-governance-doc') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem editar registros.', 'error');
      return;
    }
    const id = String(target.dataset.id || '').trim();
    const doc = (appState.governanceDocs || []).find((d) => String(d.id) === id);
    if (!doc) return;
    ui.modal = {
      type: 'governance-doc',
      editingId: doc.id,
      titulo: doc.titulo || '',
      data_reuniao: doc.data_reuniao || todayIso(),
      tipo: doc.tipo || GOVERNANCE_DOC_TYPES[0],
      pauta_resumo: doc.pauta_resumo || '',
      documento_url: doc.documento_url || '',
    };
    renderModal();
    return;
  }

  if (action === 'confirm-governance-doc') {
    const form = document.getElementById('form-governance-doc');
    if (form instanceof HTMLFormElement) {
      await submitGovernanceDoc(form, target);
    }
    return;
  }

  if (action === 'open-member-document') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem emitir documentos de membresia.', 'error');
      return;
    }
    ui.modal = {
      type: 'member-document',
      docType: 'declaracao_membresia',
      nome: String(target.dataset.name || '').trim(),
      estagioMembro: String(target.dataset.stage || 'Membro').trim(),
      dataBatismo: String(target.dataset.baptism || '').trim(),
      igrejaDestino: '',
    };
    renderModal();
    return;
  }

  if (action === 'print-member-document' && ui.modal?.type === 'member-document') {
    document.body.classList.add('printing-member-document');
    const cleanup = () => {
      document.body.classList.remove('printing-member-document');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
    return;
  }

  if (action === 'open-new-schedule') {
    if (!ui.authUser || getRoleLevel(ui.role) < getRoleLevel('lider')) {
      showToast('Apenas líderes e liderança podem cadastrar escalas.', 'error');
      return;
    }
    ui.modal = {
      type: 'ministry-schedule',
      editingId: '',
      data_culto: todayIso(),
      horario: '18h30',
      evento_nome: 'Culto de Celebração',
      ministerio:
        ui.scheduleMinistryFilter !== 'todos' && MINISTRY_OPTIONS.includes(ui.scheduleMinistryFilter)
          ? ui.scheduleMinistryFilter
          : MINISTRY_OPTIONS[0],
      voluntario_nome: '',
      status: 'pendente',
    };
    renderModal();
    return;
  }

  if (action === 'open-edit-schedule') {
    if (!ui.authUser || getRoleLevel(ui.role) < getRoleLevel('lider')) {
      showToast('Apenas líderes e liderança podem editar escalas.', 'error');
      return;
    }
    const id = String(target.dataset.id || '').trim();
    const item = (appState.ministrySchedules || []).find((s) => String(s.id) === id);
    if (!item) return;
    ui.modal = {
      type: 'ministry-schedule',
      editingId: item.id,
      data_culto: item.data_culto || todayIso(),
      horario: item.horario || '18h30',
      evento_nome: item.evento_nome || '',
      ministerio: item.ministerio || MINISTRY_OPTIONS[0],
      voluntario_nome: item.voluntario_nome || '',
      status: item.status || 'pendente',
    };
    renderModal();
    return;
  }

  if (action === 'apply-schedule-preset' && ui.modal?.type === 'ministry-schedule') {
    const preset = RECURRING_SERVICE_PRESETS.find((p) => p.id === target.dataset.preset);
    if (!preset) return;
    const dateEl = document.getElementById('sched-date');
    const volEl = document.getElementById('sched-volunteer');
    const statusEl = document.getElementById('sched-status');
    const minEl = document.getElementById('sched-ministry');
    if (dateEl instanceof HTMLInputElement) ui.modal.data_culto = dateEl.value;
    if (volEl instanceof HTMLInputElement) ui.modal.voluntario_nome = volEl.value;
    if (statusEl instanceof HTMLSelectElement) ui.modal.status = statusEl.value;
    if (minEl instanceof HTMLSelectElement) ui.modal.ministerio = minEl.value;
    ui.modal.evento_nome = preset.title;
    ui.modal.horario = preset.time;
    if (preset.ministerio) ui.modal.ministerio = preset.ministerio;
    renderModal();
    return;
  }

  if (action === 'confirm-ministry-schedule') {
    const form = document.getElementById('form-ministry-schedule');
    if (form instanceof HTMLFormElement) {
      await submitMinistrySchedule(form, target);
    }
    return;
  }

  if (action === 'open-edit-member') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem editar membros.', 'error');
      return;
    }
    const profileId = String(target.dataset.profileId || '').trim();
    const emailKey = String(target.dataset.email || '').trim().toLowerCase();
    const targetProfile = (appState.emailPermissions || []).find(
      (p) =>
        (profileId && String(p.id) === profileId) ||
        (emailKey && String(p.email || '').trim().toLowerCase() === emailKey)
    );
    if (!targetProfile) {
      showToast('Perfil do membro não encontrado. Sincronize a lista e tente novamente.', 'error');
      return;
    }
    const roleBase = normalizeRoleId(targetProfile.role_base ?? targetProfile.baseRole ?? 'membro');
    const rawSector = targetProfile.setor_designado ?? targetProfile.sector ?? '';
    const rawCellId = targetProfile.celula_designada_id ?? targetProfile.cellId ?? '';
    ui.modal = {
      type: 'edit-member',
      profileId: String(targetProfile.id || ''),
      email: String(targetProfile.email || '').trim().toLowerCase(),
      nome: String(targetProfile.nome || '').trim(),
      roleBase,
      estagioMembro:
        normalizeStageOptionValue(targetProfile.estagio_membro) ||
        resolveMemberStage('', roleBase),
      sector: SECTORS.includes(rawSector) ? rawSector : '',
      cellId: rawCellId ? String(rawCellId) : '',
      ativo: targetProfile.ativo !== false,
      dataNascimento: String(targetProfile.data_nascimento || '').trim(),
      dataBatismo: String(targetProfile.data_batismo || '').trim(),
      tipoEntrada: String(targetProfile.tipo_entrada || '').trim(),
      observacoesPastorais: String(targetProfile.observacoes_pastorais || '').trim(),
    };
    renderModal();
    return;
  }

  if (action === 'toggle-edit-member-active' && ui.modal?.type === 'edit-member') {
    syncEditMemberDraftFromDom();
    ui.modal.ativo = ui.modal.ativo === false;
    renderModal();
    return;
  }

  if (action === 'confirm-edit-member') {
    const form = document.getElementById('form-edit-member');
    if (form instanceof HTMLFormElement) {
      await submitEditMember(form, target);
    }
    return;
  }

  if (action === 'reject-signup') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem recusar cadastros.', 'error');
      return;
    }
    const id = String(target.dataset.id || '');
    const emailKey = String(target.dataset.email || '').trim().toLowerCase();
    const refusedIso = new Date().toISOString();
    let updatedProfile = null;
    const nextList = (appState.emailPermissions || []).map((p) => {
      const match =
        (id && String(p.id) === id) ||
        (emailKey && String(p.email || '').trim().toLowerCase() === emailKey);
      if (match) {
        updatedProfile = {
          ...p,
          status_aprovacao: 'recusado',
          ativo: false,
          recusado_em: refusedIso,
        };
        return updatedProfile;
      }
      return p;
    });
    if (!updatedProfile) return;
    if (ui.authUser) {
      target.disabled = true;
      const remoteRes = await updatePerfilAcesso(updatedProfile, getActiveScope().baseRole);
      if (!remoteRes?.ok) {
        target.disabled = false;
        showToast(remoteRes?.error || 'Erro ao recusar cadastro no Supabase.', 'error');
        return;
      }
      if (remoteRes.row) {
        updatedProfile = { ...updatedProfile, ...remoteRes.row, recusado_em: remoteRes.row.recusado_em || refusedIso };
      }
    }
    const cleanEmail = String(updatedProfile.email || '').trim().toLowerCase();
    const cleanedList = nextList.map((p) =>
      (id && String(p.id) === id) ||
      (cleanEmail && String(p.email || '').trim().toLowerCase() === cleanEmail)
        ? updatedProfile
        : p
    );
    setRejectedTimestamp('signup', [updatedProfile.email, updatedProfile.id], refusedIso);
    persist({ ...appState, emailPermissions: cleanedList });
    showToast(`Solicitação de ${updatedProfile.email} recusada.`, 'default');
    renderApp();
    if (ui.authUser) {
      await syncFromSupabase(true);
    }
    return;
  }

  if (action === 'reload-page') {
    window.location.reload();
    return;
  }

  if (action === 'sign-out-supabase') {
    stopApprovalWatcher();
    await signOutSupabase();
    ui.authUser = null;
    ui.guestMode = false;
    ui.approvalReady = null;
    ui.authError = '';
    ui.authNotice = '';
    ui.authMode = 'login';
    ui.sessionEmail = '';
    ui.role = 'visitante';
    ui.tab = 'inicio';
    closeModal();
    showToast('Sessão encerrada.');
    renderApp();
    return;
  }

  if (action === 'sync-supabase') {
    await runWithLogoLoader(() => syncFromSupabase(false));
    return;
  }

  if (action === 'brand-click') {
    if (ui.role === 'desenvolvedor') {
      ui.tab = 'config';
    } else {
      ui.tab = (TABS_BY_ROLE[ui.role] || TABS_BY_ROLE.visitante)[0].id;
    }
    renderApp();
    return;
  }

  if (action === 'go-tab') {
    ui.tab = target.dataset.tab;
    ui.confirmDelete = null;
    renderApp();
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isAnimatedDensity = document.body.dataset.density === 'editorial' || document.body.dataset.density === 'pratico';
    window.scrollTo({ top: 0, behavior: !reduce && isAnimatedDensity ? 'smooth' : 'auto' });
    return;
  }

  if (action === 'copy-pix') {
    copyText(appState.church.pixKey, 'Chave Pix copiada com sucesso.');
    return;
  }

  if (action === 'toggle-cell-popover') {
    ui.cellPopoverOpen = !ui.cellPopoverOpen;
    renderApp();
    return;
  }

  if (action === 'sort-cells') {
    const val = target.dataset.value || 'az';
    ui.cellSort = ['az', 'za', 'mais-membros', 'menos-membros'].includes(val) ? val : 'az';
    renderApp();
    return;
  }

  if (action === 'filter-cell-sector') {
    const lockedSector = getLockedSector();
    if (lockedSector) return;
    ui.cellSector = target.dataset.value;
    renderApp();
    return;
  }

  if (action === 'clear-cell-filters') {
    ui.cellSearch = '';
    ui.cellSector = getLockedSector() || 'Todos';
    ui.cellSort = 'az';
    renderApp();
    return;
  }

  if (action === 'open-cell-detail') {
    ui.modal = {
      type: 'cell-detail',
      id: target.dataset.id,
      showWhatsApp: target.dataset.showWhatsapp !== '0',
      showManage: target.dataset.showManage === '1',
      showAlerts: target.dataset.showAlerts === '1',
    };
    renderModal();
    return;
  }

  if (action === 'open-pix-modal') {
    ui.modal = { type: 'pix' };
    renderModal();
    return;
  }

  if (action === 'filter-supervisor-sector') {
    const lockedSector = getLockedSector();
    if (lockedSector) return;
    ui.supervisorSector = target.dataset.value;
    renderApp();
    return;
  }

  if (action === 'toggle-supervisor-alerts') {
    ui.supervisorOnlyAlerts = !ui.supervisorOnlyAlerts;
    renderApp();
    return;
  }

  if (action === 'download-metrics-csv') {
    await exportMetricsCsv(target.dataset.scope || '', target);
    return;
  }

  if (action === 'toggle-membership-list') {
    ui.membershipListOpen = !ui.membershipListOpen;
    if (!ui.membershipListOpen) ui.membershipPopoverOpen = false;
    renderApp();
    return;
  }

  if (action === 'toggle-membership-popover') {
    ui.membershipPopoverOpen = !ui.membershipPopoverOpen;
    renderApp();
    return;
  }

  if (action === 'sort-membership') {
    const val = target.dataset.value || 'recentes';
    ui.membershipSort = ['az', 'za', 'recentes', 'antigos'].includes(val) ? val : 'recentes';
    renderApp();
    return;
  }

  if (action === 'filter-membership') {
    ui.membershipFilter = target.dataset.value || 'todas';
    renderApp();
    return;
  }

  if (action === 'filter-membership-sector') {
    const lockedSector = getLockedSector();
    if (lockedSector) return;
    ui.membershipSector = target.dataset.value || 'Todos';
    renderApp();
    return;
  }

  if (action === 'filter-membership-reason') {
    ui.membershipReason = target.dataset.value || 'todas';
    renderApp();
    return;
  }

  if (action === 'reset-membership-filters') {
    ui.membershipFilter = 'todas';
    ui.membershipSector = getLockedSector() || 'Todos';
    ui.membershipReason = 'todas';
    ui.membershipSort = 'recentes';
    renderApp();
    return;
  }

  if (action === 'filter-finance') {
    ui.financeFilter = target.dataset.value;
    renderApp();
    return;
  }

  if (action === 'switch-finance-subtab') {
    ui.financeSubTab = target.dataset.value;
    renderApp();
    return;
  }

  if (action === 'toggle-banner-play') {
    ui.bannerPlaying = !ui.bannerPlaying;
    const videoEl = document.getElementById('hero-banner-video');
    if (videoEl instanceof HTMLVideoElement) {
      if (ui.bannerPlaying) {
        videoEl.play?.().catch(() => {});
      } else {
        videoEl.pause?.();
      }
    }
    renderApp();
    return;
  }

  if (action === 'remove-finance-source') {
    const value = target.dataset.value;
    if (value && !DEFAULT_INCOME_SOURCES.includes(value)) {
      persist({
        ...appState,
        financeSources: (appState.financeSources || []).filter((s) => s !== value),
      });
      if (ui.authUser) notifyRemoteResult(await deleteFonteRenda(value));
      showToast(`Fonte "${value}" removida.`);
      renderApp();
    }
    return;
  }

  if (action === 'remove-expense-category') {
    const value = target.dataset.value;
    if (value && !DEFAULT_EXPENSE_CATEGORIES.includes(value)) {
      persist({
        ...appState,
        expenseCategories: (appState.expenseCategories || []).filter((c) => c !== value),
      });
      if (ui.authUser) notifyRemoteResult(await deleteCategoriaGasto(value));
      showToast(`Categoria "${value}" removida.`);
      renderApp();
    }
    return;
  }

  if (action === 'download-receipt') {
    const tx = appState.financeTransactions.find((t) => t.id === target.dataset.id);
    if (!tx?.receipt) return;
    if (tx.receipt.storagePath && ui.authUser) {
      const signed = await getNotaFiscalSignedUrl(tx.receipt.storagePath, 300);
      if (signed.ok && signed.signedUrl) {
        openPdfInNewTab(signed.signedUrl);
        return;
      }
    }
    if (tx.receipt.dataUrl) {
      openPdfInNewTab(tx.receipt.dataUrl);
    } else {
      showToast('Faça login para acessar o PDF no bucket privado notas-fiscais-pdf.', 'error');
    }
    return;
  }

  if (action === 'open-publish-guide') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem publicar roteiros.', 'error');
      return;
    }
    pendingGuidePdfFile = null;
    ui.modal = {
      type: 'publish-cell-guide',
      title: '',
      weekDate: todayIso(),
      targetSector: '',
      fileName: '',
      saving: false,
    };
    renderModal();
    return;
  }

  if (action === 'open-guide-history') {
    if (ui.role === 'visitante' || ui.role === 'membro') return;
    ui.confirmDelete = null;
    ui.modal = { type: 'cell-guide-history' };
    renderModal();
    return;
  }

  if (action === 'open-guide-pdf') {
    if (ui.role === 'visitante' || ui.role === 'membro') return;
    const guide = (appState.cellGuides || []).find((g) => g.id === target.dataset.id);
    if (!guide) return;
    if (!ui.authUser) {
      showToast('Faça login para abrir o roteiro no bucket privado roteiros-celulas-pdf.', 'error');
      return;
    }
    if (!guide.storagePath) {
      showToast('Arquivo PDF ainda não disponível no armazenamento.', 'error');
      return;
    }
    const signed = await getRoteiroCelulaSignedUrl(guide.storagePath, 300);
    if (signed.ok && signed.signedUrl) {
      openPdfInNewTab(signed.signedUrl);
      return;
    }
    showToast(signed.error || 'Não foi possível gerar link assinado para o PDF.', 'error');
    return;
  }

  if (action === 'new-scenario') {
    const sources = {};
    for (const src of appState.financeSources || DEFAULT_INCOME_SOURCES) {
      sources[src] = 0;
    }
    const created = {
      id: generateId('scen'),
      name: `Novo cenário (${(appState.financeScenarios || []).length + 1})`,
      months: 6,
      startingBalance: computeFinanceTotals(appState.financeTransactions).balance,
      sources,
      fixedExpenses: 0,
      flexibleExpenses: 0,
    };
    persist({ ...appState, financeScenarios: [...(appState.financeScenarios || []), created] });
    if (ui.authUser) notifyRemoteResult(await upsertSimulacaoFinanceira(created));
    ui.selectedScenarioId = created.id;
    showToast('Novo cenário de simulação criado.', 'success');
    renderApp();
    return;
  }

  if (action === 'delete-scenario') {
    const id = target.dataset.id;
    const remaining = (appState.financeScenarios || []).filter((s) => s.id !== id);
    if (remaining.length > 0) {
      persist({ ...appState, financeScenarios: remaining });
      if (ui.authUser) notifyRemoteResult(await deleteSimulacaoFinanceira(id));
      ui.selectedScenarioId = remaining[0].id;
      showToast('Cenário removido.');
      renderApp();
    }
    return;
  }

  if (action === 'edit-permission') {
    if (!isDeveloper()) return;
    const id = target.dataset.id;
    const perm = (appState.emailPermissions || []).find((p) => p.id === id);
    if (!perm) return;
    const emailInput = document.getElementById('perm-email');
    const roleSelect = document.getElementById('perm-role');
    const sectorWrap = document.getElementById('perm-sector-wrap');
    const sectorSelect = document.getElementById('perm-sector');
    const cellWrap = document.getElementById('perm-cell-wrap');
    const cellSelect = document.getElementById('perm-cell');
    const ativoInput = document.getElementById('perm-ativo');
    const roleVal = normalizeRoleId(perm.baseRole);
    const sectorVal = perm.sector ?? perm.setor_designado ?? '';
    const cellVal = perm.cellId ?? perm.celula_designada_id ?? '';
    const needsSector = roleVal === 'supervisor' || roleVal === 'lider';
    const needsCell = roleVal === 'lider';

    if (emailInput instanceof HTMLInputElement) emailInput.value = perm.email || '';
    if (roleSelect instanceof HTMLSelectElement) roleSelect.value = roleVal;
    if (sectorWrap instanceof HTMLElement) sectorWrap.style.display = needsSector ? '' : 'none';
    if (sectorSelect instanceof HTMLSelectElement) {
      sectorSelect.disabled = !needsSector;
      sectorSelect.required = needsSector;
      sectorSelect.value = needsSector ? sectorVal : '';
    }
    if (cellWrap instanceof HTMLElement) cellWrap.style.display = needsCell ? '' : 'none';
    if (cellSelect instanceof HTMLSelectElement) {
      cellSelect.required = needsCell;
      cellSelect.innerHTML = buildCellOptionsForSector(sectorVal, cellVal);
      cellSelect.disabled = !(needsCell && SECTORS.includes(sectorVal));
      if (!needsCell || !SECTORS.includes(sectorVal)) cellSelect.value = '';
    }
    if (ativoInput instanceof HTMLInputElement) ativoInput.checked = perm.ativo !== false;
    emailInput?.focus();
    emailInput?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  if (action === 'delete-permission') {
    if (!isDeveloper()) return;
    const id = target.dataset.id;
    const email = target.dataset.email || id;
    persist({
      ...appState,
      emailPermissions: (appState.emailPermissions || []).filter((p) => p.id !== id),
    });
    if (ui.authUser) notifyRemoteResult(await deletePerfilAcesso(email));
    showToast('Perfil removido.');
    renderApp();
    return;
  }

  if (action === 'delete-inspire-aula') {
    if (!isDeveloper()) return;
    const id = target.dataset.id;
    persist({
      ...appState,
      inspireSchool: {
        ...(appState.inspireSchool || {}),
        tracks: (appState.inspireSchool?.tracks || []).filter((t) => t.id !== id),
      },
    });
    if (ui.authUser) notifyRemoteResult(await deleteInspireAula(id));
    showToast('Aula removida.');
    renderApp();
    return;
  }

  if (action === 'test-email') {
    if (ui.authUser) return;
    const email = target.dataset.email || '';
    ui.sessionEmail = email;
    const scope = resolveScopeForEmail(appState.emailPermissions, email);
    ui.role = scope.baseRole;
    if (scope.sector) {
      ui.supervisorSector = scope.sector;
      ui.cellSector = scope.sector;
      const scoped = appState.cells.filter((c) => c.sector === scope.sector);
      ui.leaderCellId = scoped[0]?.id || '';
    }
    syncBodyDensity(ui.role);
    ui.tab = (TABS_BY_ROLE[ui.role] || TABS_BY_ROLE.visitante)[0].id;
    const sectorNote = scope.sector ? ` · Setor ${scope.sector}` : '';
    showToast(`Visualizando como ${email} (nível máx.: ${scope.baseRole}${sectorNote}).`);
    renderApp();
    return;
  }

  if (action === 'clear-session-email') {
    ui.sessionEmail = '';
    showToast('Sessão de teste encerrada.');
    renderApp();
    return;
  }

  if (action === 'copy-event-pix') {
    const key = target.dataset.key || '';
    const label = target.dataset.label || 'Pix';
    if (key) copyText(key, `Chave Pix (${label}) copiada.`);
    return;
  }

  if (action === 'open-create-event') {
    if (!canManageEvents()) {
      showToast('Apenas Pastores e Desenvolvedores podem criar eventos.', 'error');
      return;
    }
    ui.modal = {
      type: 'event-editor',
      id: null,
      title: '',
      isRecurring: false,
      weekday: 'Domingo',
      date: todayIso(),
      time: '18h30',
      location: 'Templo IBVE',
      category: 'Evento',
      tag: '',
      badgeStatus: 'em_breve',
      description: '',
      acceptsDonations: false,
      pixKeys: [{ label: '', key: '' }],
      status: 'futura',
    };
    renderModal();
    return;
  }

  if (action === 'open-edit-event') {
    if (!canManageEvents()) {
      showToast('Apenas Pastores e Desenvolvedores podem editar eventos.', 'error');
      return;
    }
    const act = appState.activities.find((a) => a.id === target.dataset.id);
    if (!act) return;
    ui.modal = {
      type: 'event-editor',
      id: act.id,
      title: act.title || '',
      isRecurring: Boolean(act.isRecurring),
      weekday: act.weekday || 'Domingo',
      date: act.date || todayIso(),
      time: act.time || '',
      location: act.location || '',
      category: act.category || 'Evento',
      tag: act.tag || '',
      badgeStatus: act.badgeStatus || '',
      description: act.description || '',
      acceptsDonations: Boolean(act.acceptsDonations),
      pixKeys:
        Array.isArray(act.pixKeys) && act.pixKeys.length > 0
          ? act.pixKeys.map((p) => ({ label: p.label || '', key: p.key || '' }))
          : [{ label: '', key: '' }],
      status: act.status || 'futura',
      imageUrl: act.imageUrl || '',
    };
    renderModal();
    return;
  }

  if (action === 'apply-event-preset' && ui.modal?.type === 'event-editor') {
    const preset = RECURRING_SERVICE_PRESETS.find((p) => p.id === target.dataset.preset);
    if (!preset) return;
    syncEventEditorDraftFromDom();
    ui.modal.title = preset.title;
    ui.modal.isRecurring = true;
    ui.modal.weekday = preset.weekday;
    ui.modal.time = preset.time;
    ui.modal.category = preset.category;
    ui.modal.tag = preset.tag;
    ui.modal.location = ui.modal.location || 'Templo IBVE';
    renderModal();
    return;
  }

  if (action === 'set-event-recurring' && ui.modal?.type === 'event-editor') {
    syncEventEditorDraftFromDom();
    ui.modal.isRecurring = target.dataset.value === '1';
    renderModal();
    return;
  }

  if (action === 'toggle-event-donations' && ui.modal?.type === 'event-editor') {
    syncEventEditorDraftFromDom();
    ui.modal.acceptsDonations = !ui.modal.acceptsDonations;
    if (ui.modal.acceptsDonations && (!Array.isArray(ui.modal.pixKeys) || ui.modal.pixKeys.length === 0)) {
      ui.modal.pixKeys = [{ label: '', key: '' }];
    }
    renderModal();
    return;
  }

  if (action === 'add-event-pix-row' && ui.modal?.type === 'event-editor') {
    syncEventEditorDraftFromDom();
    ui.modal.pixKeys = [...(ui.modal.pixKeys || []), { label: '', key: '' }];
    renderModal();
    return;
  }

  if (action === 'remove-event-pix-row' && ui.modal?.type === 'event-editor') {
    syncEventEditorDraftFromDom();
    const idx = Number(target.dataset.index);
    const next = (ui.modal.pixKeys || []).filter((_, i) => i !== idx);
    ui.modal.pixKeys = next.length > 0 ? next : [{ label: '', key: '' }];
    renderModal();
    return;
  }

  if (action === 'toggle-activity-status') {
    if (!canManageEvents()) {
      showToast('Apenas Pastores e Desenvolvedores podem alterar eventos.', 'error');
      return;
    }
    const id = target.dataset.id;
    let updatedAct = null;
    const activities = appState.activities.map((a) => {
      if (a.id === id) {
        updatedAct = {
          ...a,
          status: a.status === 'futura' ? 'realizada' : 'futura',
          badgeStatus: a.status === 'futura' ? 'encerrado' : (a.badgeStatus === 'encerrado' ? 'em_breve' : a.badgeStatus),
        };
        return updatedAct;
      }
      return a;
    });
    persist({ ...appState, activities });
    if (ui.authUser && updatedAct) {
      notifyRemoteResult(await upsertEvento(updatedAct, getActiveScope().baseRole));
    }
    showToast('Status do evento atualizado.', 'success');
    renderApp();
    return;
  }

  if (action === 'ask-delete') {
    ui.confirmDelete = { type: target.dataset.type, id: target.dataset.id };
    renderApp();
    return;
  }

  if (action === 'cancel-delete') {
    ui.confirmDelete = null;
    renderApp();
    return;
  }

  if (action === 'confirm-delete') {
    const pending = ui.confirmDelete;
    ui.confirmDelete = null;
    if (!pending) return;

    if (pending.type === 'tx') {
      persist({
        ...appState,
        financeTransactions: appState.financeTransactions.filter((t) => t.id !== pending.id),
      });
      if (ui.authUser) notifyRemoteResult(await deleteLancamentoFinanceiro(pending.id));
      showToast('Lançamento financeiro removido.', 'success');
    } else if (pending.type === 'act') {
      if (!canManageEvents()) {
        showToast('Apenas Pastores e Desenvolvedores podem remover eventos.', 'error');
        return;
      }
      persist({
        ...appState,
        activities: appState.activities.filter((a) => a.id !== pending.id),
      });
      if (ui.authUser) notifyRemoteResult(await deleteEvento(pending.id, getActiveScope().baseRole));
      showToast('Evento removido.', 'success');
    } else if (pending.type === 'gov-doc') {
      if (!canManageLeadership()) return;
      const res = await deleteGovernanceDoc(pending.id);
      if (!res?.ok) {
        showToast(res?.error || 'Não foi possível excluir o registro no Supabase.', 'error');
        return;
      }
      persist({
        ...appState,
        governanceDocs: (appState.governanceDocs || []).filter((d) => String(d.id) !== String(pending.id)),
      });
      showToast('Registro removido.', 'success');
    } else if (pending.type === 'schedule') {
      if (!ui.authUser || getRoleLevel(ui.role) < getRoleLevel('lider')) return;
      const res = await deleteEscalaMinisterio(pending.id);
      if (!res?.ok) {
        showToast(res?.error || 'Não foi possível excluir a escala no Supabase.', 'error');
        return;
      }
      persist({
        ...appState,
        ministrySchedules: (appState.ministrySchedules || []).filter((s) => String(s.id) !== String(pending.id)),
      });
      showToast('Escala removida.', 'success');
    } else if (pending.type === 'cell') {
      if (!canManageLeadership()) return;
      persist({
        ...appState,
        cells: appState.cells.filter((c) => c.id !== pending.id),
      });
      if (ui.authUser) notifyRemoteResult(await deleteCelula(pending.id));
      if (ui.modal?.type === 'cell-detail' && ui.modal?.id === pending.id) closeModal();
      showToast('Célula removida.', 'success');
    } else if (pending.type === 'mtg') {
      const allowedCell = getScopedCells().some((c) => c.id === ui.leaderCellId);
      if (!allowedCell) return;
      let updatedCell = null;
      const cells = appState.cells.map((c) => {
        if (c.id === ui.leaderCellId) {
          updatedCell = { ...c, meetings: (c.meetings || []).filter((m) => m.id !== pending.id) };
          return updatedCell;
        }
        return c;
      });
      persist({ ...appState, cells });
      if (ui.authUser && updatedCell) notifyRemoteResult(await upsertCelula(updatedCell));
      showToast('Encontro removido do histórico.', 'success');
    } else if (pending.type === 'prayer') {
      persist({
        ...appState,
        cellPrayerRequests: (appState.cellPrayerRequests || []).filter((p) => p.id !== pending.id),
      });
      showToast('Pedido de oração removido.', 'success');
    } else if (pending.type === 'guide') {
      if (!canManageLeadership()) {
        showToast('Apenas Pastores e Desenvolvedores podem excluir roteiros.', 'error');
        return;
      }
      const targetGuide = (appState.cellGuides || []).find((g) => g.id === pending.id);
      persist({
        ...appState,
        cellGuides: (appState.cellGuides || []).filter((g) => g.id !== pending.id),
      });
      if (ui.authUser && targetGuide) {
        notifyRemoteResult(
          await deleteRoteiroCelula(targetGuide.id, targetGuide.storagePath, getActiveScope().baseRole)
        );
      }
      showToast('Roteiro removido.', 'success');
      if (ui.modal?.type === 'cell-guide-history') renderModal();
    } else if (pending.type === 'carousel') {
      if (!isDeveloper()) {
        showToast('Apenas o perfil Desenvolvedor pode excluir mídias do carrossel.', 'error');
        return;
      }
      const targetItem = (appState.carouselMedia || []).find((m) => m.id === pending.id);
      const nextItems = (appState.carouselMedia || []).filter((m) => m.id !== pending.id);
      persist({ ...appState, carouselMedia: nextItems });
      if (ui.carouselIndex >= Math.max(1, nextItems.filter((m) => m.active !== false).length)) {
        ui.carouselIndex = 0;
      }
      if (ui.authUser && targetItem) {
        notifyRemoteResult(
          await deleteCarrosselMidia(targetItem.id, targetItem.storagePath, getActiveScope().baseRole)
        );
      }
      showToast('Mídia removida do carrossel.', 'success');
    } else if (pending.type === 'reset') {
      appState = resetToSeed();
      ui.leaderCellId = appState.cells[0]?.id || '';
      ui.selectedScenarioId = appState.financeScenarios?.[0]?.id || '';
      showToast('Dados iniciais restaurados.', 'success');
    }

    renderApp();
    return;
  }

  if (action === 'flush-offline-queue') {
    if (!ui.authUser) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('Sem conexão com a internet no momento.', 'error');
      return;
    }
    const res = await flushOfflineQueue();
    if (res.flushed > 0) {
      showToast(`${res.flushed} alteração(ões) pendente(s) enviada(s) ao Supabase.`, 'success');
      await syncFromSupabase(true);
    } else if (res.remaining > 0) {
      showToast(`Ainda restam ${res.remaining} alteração(ões) pendente(s).`, 'error');
    } else {
      showToast('Nenhuma alteração pendente.', 'success');
    }
    renderApp();
    return;
  }

  if (action === 'select-finance-period') {
    const val = String(target.dataset.value || 'todos');
    ui.financePeriod = val !== 'todos' && ui.financePeriod === val ? 'todos' : val;
    renderApp();
    return;
  }

  if (action === 'filter-prayer') {
    ui.prayerFilter = String(target.dataset.value || 'todos');
    renderApp();
    return;
  }

  if (action === 'toggle-prayer-status') {
    const id = String(target.dataset.id || '');
    const list = (appState.cellPrayerRequests || []).map((p) =>
      p.id === id ? { ...p, status: p.status === 'respondido' ? 'orando' : 'respondido' } : p
    );
    persist({ ...appState, cellPrayerRequests: list });
    showToast('Status do pedido atualizado.', 'success');
    renderApp();
    return;
  }

  if (action === 'filter-finance-cost-center') {
    const val = String(target.dataset.value || 'todos').trim();
    ui.financeCostCenterFilter = val || 'todos';
    renderApp();
    return;
  }

  if (action === 'open-finance-closing') {
    if (!canViewFinanceClosing()) {
      showToast('Apenas Financeiro, Pastor e Desenvolvedor podem acessar o fechamento mensal.', 'error');
      return;
    }
    const defaultMonth =
      ui.financePeriod && /^\d{4}-\d{2}$/.test(ui.financePeriod)
        ? ui.financePeriod
        : todayIso().slice(0, 7);
    ui.modal = { type: 'finance-closing', monthRef: defaultMonth, saving: false };
    renderModal();
    return;
  }

  if (action === 'print-finance-closing' && ui.modal?.type === 'finance-closing') {
    document.body.classList.add('printing-finance-closing');
    const cleanup = () => {
      document.body.classList.remove('printing-finance-closing');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
    return;
  }

  if (action === 'confirm-finance-closing' && ui.modal?.type === 'finance-closing') {
    if (!canViewFinanceClosing()) {
      showToast('Permissão insuficiente para fechar o mês.', 'error');
      return;
    }
    const monthRef = /^\d{4}-\d{2}$/.test(String(ui.modal.monthRef || ''))
      ? ui.modal.monthRef
      : todayIso().slice(0, 7);
    const snapshot = computeMonthlyClosingSnapshot(appState.financeTransactions || [], monthRef);
    ui.modal.saving = true;
    renderModal();
    const res = await upsertFechamentoFinanceiro({
      ...snapshot,
      fechado_por: ui.authUser?.id || null,
    });
    if (!res?.ok || !res.row) {
      ui.modal.saving = false;
      renderModal();
      showToast(res?.error || 'Não foi possível registrar o fechamento no Supabase.', 'error');
      return;
    }
    const others = (appState.financeClosings || []).filter(
      (c) => String(c.mes_referencia || '').slice(0, 7) !== monthRef
    );
    persist({ ...appState, financeClosings: [res.row, ...others] });
    ui.modal.saving = false;
    renderModal();
    showToast(`Prestação de contas de ${formatMonthYearLabel(monthRef)} registrada.`, 'success');
    renderApp();
    return;
  }

  if (action === 'open-finance-entry') {
    const txType = target.dataset.txType === 'saida' ? 'saida' : 'entrada';
    const items =
      txType === 'entrada'
        ? appState.financeSources || DEFAULT_INCOME_SOURCES
        : appState.expenseCategories || DEFAULT_EXPENSE_CATEGORIES;
    pendingModalReceiptFile = null;
    ui.modal = {
      type: 'finance-entry',
      editingId: '',
      txType,
      amountText: '',
      category: items[0] || '',
      customMode: false,
      customName: '',
      paymentMethod: '',
      costType: 'flexivel',
      centroCusto:
        ui.financeCostCenterFilter !== 'todos' &&
        COST_CENTER_OPTIONS.includes(ui.financeCostCenterFilter)
          ? ui.financeCostCenterFilter
          : DEFAULT_COST_CENTER,
      comprovanteUrl: '',
      date: todayIso(),
      description: '',
      receiptName: '',
      saving: false,
    };
    renderModal();
    setTimeout(() => document.getElementById('guided-amount')?.focus(), 40);
    return;
  }

  if (action === 'edit-finance-entry') {
    const txId = String(target.dataset.id || '').trim();
    const tx = (appState.financeTransactions || []).find((t) => t.id === txId);
    if (!tx) {
      showToast('Lançamento não encontrado.', 'error');
      return;
    }
    const txType = tx.type === 'saida' ? 'saida' : 'entrada';
    const items =
      txType === 'entrada'
        ? appState.financeSources || DEFAULT_INCOME_SOURCES
        : appState.expenseCategories || DEFAULT_EXPENSE_CATEGORIES;
    const isKnownCat = items.includes(tx.category);
    const amountNum = Number(tx.amount || 0);
    const amountText = amountNum
      ? amountNum.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : '';
    pendingModalReceiptFile = null;
    ui.modal = {
      type: 'finance-entry',
      editingId: tx.id,
      txType,
      amountText,
      category: isKnownCat ? tx.category : items[0] || '',
      customMode: Boolean(tx.category && !isKnownCat),
      customName: !isKnownCat ? tx.category || '' : '',
      paymentMethod: tx.paymentMethod || '',
      costType: tx.costType === 'fixo' ? 'fixo' : 'flexivel',
      centroCusto: getTxCostCenter(tx),
      comprovanteUrl: String(tx.comprovanteUrl || tx.comprovante_url || '').trim(),
      date: String(tx.date || todayIso()).slice(0, 10),
      description: tx.description || '',
      receiptName: tx.receipt?.fileName || '',
      saving: false,
    };
    renderModal();
    setTimeout(() => document.getElementById('guided-amount')?.focus(), 40);
    return;
  }

  if (action === 'pick-fin-payment' && ui.modal?.type === 'finance-entry') {
    const val = String(target.dataset.value || '');
    if (PAYMENT_METHODS.includes(val)) {
      ui.modal.paymentMethod = val;
      renderModal();
    }
    return;
  }

  if (action === 'pick-fin-category' && ui.modal?.type === 'finance-entry') {
    const val = target.dataset.value || '';
    if (val === '__OUTRA__') {
      ui.modal.customMode = true;
      renderModal();
      setTimeout(() => document.getElementById('guided-custom-category')?.focus(), 20);
    } else {
      ui.modal.customMode = false;
      ui.modal.category = val;
      renderModal();
    }
    return;
  }

  if (action === 'pick-fin-cost-type' && ui.modal?.type === 'finance-entry') {
    ui.modal.costType = target.dataset.value === 'fixo' ? 'fixo' : 'flexivel';
    renderModal();
    return;
  }

  if (action === 'dismiss-finance-confirmation') {
    ui.lastFinanceConfirmation = '';
    renderApp();
    return;
  }

  if (action === 'open-decision') {
    ui.modal = { type: 'decision', id: target.dataset.id, decision: target.dataset.decision };
    renderModal();
    return;
  }

  if (action === 'open-new-cell') {
    if (!canManageLeadership()) return;
    ui.modal = { type: 'cell', id: null };
    renderModal();
    return;
  }

  if (action === 'open-edit-cell') {
    if (!canManageLeadership()) return;
    ui.modal = { type: 'cell', id: target.dataset.id };
    renderModal();
    return;
  }

  if (action === 'close-modal') {
    closeModal();
    return;
  }

  if (action === 'close-modal-backdrop' && event.target === target) {
    closeModal();
    return;
  }

  if (action === 'remove-logo') {
    if (!isDeveloper()) return;
    const nextChurch = { ...appState.church, logoDataUrl: null, logoFileName: null };
    persist({ ...appState, church: nextChurch });
    if (ui.authUser) notifyRemoteResult(await saveConfigSistema(nextChurch, appState.inspireSchool?.youtubeUrl || ''));
    showToast('Logo oficial removida. Emblema provisório restaurado.');
    renderApp();
    return;
  }

  if (action === 'save-cropped-logo') {
    if (!isDeveloper()) return;
    const canvas = document.getElementById('cropper-canvas');
    if (canvas && ui.cropper) {
      let logoUrl = canvas.toDataURL('image/png');
      if (ui.authUser) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
          const uploadRes = await uploadMidiaIbve(
            blob,
            'logos',
            `logo-ibve-${Date.now()}.png`,
            getActiveScope().baseRole
          );
          if (uploadRes.ok && uploadRes.publicUrl) {
            logoUrl = uploadRes.publicUrl;
          } else {
            notifyRemoteResult(uploadRes);
          }
        }
      }
      const nextChurch = {
        ...appState.church,
        logoDataUrl: logoUrl,
        logoFileName: ui.cropper.fileName || 'logo-ibve.png',
      };
      persist({ ...appState, church: nextChurch });
      if (ui.authUser) {
        notifyRemoteResult(await saveConfigSistema(nextChurch, appState.inspireSchool?.youtubeUrl || ''));
      }
      closeModal();
      showToast('Logo oficial atualizada com sucesso.', 'success');
      renderApp();
    }
    return;
  }

  if (action === 'export-backup') {
    const json = serializeBackupJson(appState);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ibve-backup-${todayIso()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup .json exportado.', 'success');
    return;
  }
}

async function handleChange(event) {
  const el = event.target;

  if (el.id === 'role-select') {
    if (!ui.authUser) return;
    const scope = getActiveScope();
    const allowed = getAllowedRolesForBase(scope.baseRole);
    if (!allowed.some((r) => r.id === el.value)) return;
    ui.role = el.value;
    syncBodyDensity(ui.role);
    ui.tab = (TABS_BY_ROLE[ui.role] || TABS_BY_ROLE.visitante)[0].id;
    ui.confirmDelete = null;
    renderApp();
    return;
  }

  if (el.id === 'session-email-select') {
    return;
  }

  if (el.id === 'perm-role') {
    const sectorWrap = document.getElementById('perm-sector-wrap');
    const sectorSelect = document.getElementById('perm-sector');
    const cellWrap = document.getElementById('perm-cell-wrap');
    const cellSelect = document.getElementById('perm-cell');
    const isSup = el.value === 'supervisor';
    const isLider = el.value === 'lider';
    const needsSector = isSup || isLider;
    if (sectorWrap instanceof HTMLElement) {
      sectorWrap.style.display = needsSector ? '' : 'none';
    }
    if (sectorSelect instanceof HTMLSelectElement) {
      sectorSelect.disabled = !needsSector;
      sectorSelect.required = needsSector;
      if (!needsSector) sectorSelect.value = '';
    }
    if (cellWrap instanceof HTMLElement) {
      cellWrap.style.display = isLider ? '' : 'none';
    }
    if (cellSelect instanceof HTMLSelectElement) {
      cellSelect.required = isLider;
      const chosenSector =
        sectorSelect instanceof HTMLSelectElement ? sectorSelect.value : '';
      cellSelect.innerHTML = buildCellOptionsForSector(chosenSector, '');
      cellSelect.value = '';
      cellSelect.disabled = !(isLider && SECTORS.includes(chosenSector));
    }
    return;
  }

  if (el.id === 'perm-sector') {
    const roleSelect = document.getElementById('perm-role');
    const cellSelect = document.getElementById('perm-cell');
    const isLider = roleSelect instanceof HTMLSelectElement && roleSelect.value === 'lider';
    const chosenSector = String(el.value || '');
    if (cellSelect instanceof HTMLSelectElement) {
      cellSelect.innerHTML = buildCellOptionsForSector(chosenSector, '');
      cellSelect.value = '';
      cellSelect.disabled = !(isLider && SECTORS.includes(chosenSector));
      cellSelect.required = isLider;
    }
    return;
  }

  if (el.id === 'leader-assign-sector') {
    const cellSelect = document.getElementById('leader-assign-cell');
    const chosenSector = String(el.value || '');
    if (cellSelect instanceof HTMLSelectElement) {
      cellSelect.innerHTML = buildCellOptionsForSector(chosenSector, '');
      cellSelect.value = '';
      cellSelect.disabled = !SECTORS.includes(chosenSector);
    }
    return;
  }

  if (el.id === 'approve-role' && ui.modal?.type === 'approve-signup') {
    const chosenRole = normalizeRoleId(el.value || 'membro');
    ui.modal.roleBase = chosenRole;
    if (chosenRole !== 'supervisor' && chosenRole !== 'lider') {
      ui.modal.sector = '';
      ui.modal.cellId = '';
    } else if (chosenRole === 'supervisor') {
      ui.modal.cellId = '';
    }
    renderModal();
    return;
  }

  if (el.id === 'approve-sector' && ui.modal?.type === 'approve-signup') {
    const chosenSector = String(el.value || '').trim();
    ui.modal.sector = SECTORS.includes(chosenSector) ? chosenSector : '';
    // Trocar setor limpa automaticamente a célula selecionada
    ui.modal.cellId = '';
    renderModal();
    return;
  }

  if (el.id === 'approve-cell' && ui.modal?.type === 'approve-signup') {
    ui.modal.cellId = String(el.value || '').trim();
    return;
  }

  if (el.id === 'edit-member-role' && ui.modal?.type === 'edit-member') {
    syncEditMemberDraftFromDom();
    const chosenRole = normalizeRoleId(el.value || 'membro');
    ui.modal.roleBase = chosenRole;
    if (chosenRole !== 'supervisor' && chosenRole !== 'lider') {
      ui.modal.sector = '';
      ui.modal.cellId = '';
    } else if (chosenRole === 'supervisor') {
      ui.modal.cellId = '';
    }
    renderModal();
    return;
  }

  if (el.id === 'approve-stage' && ui.modal?.type === 'approve-signup') {
    ui.modal.estagioMembro = String(el.value || '').trim();
    return;
  }

  if (el.id === 'edit-member-stage' && ui.modal?.type === 'edit-member') {
    ui.modal.estagioMembro = String(el.value || '').trim();
    return;
  }

  if (el.id === 'edit-member-birth' && ui.modal?.type === 'edit-member') {
    ui.modal.dataNascimento = String(el.value || '').trim();
    return;
  }

  if (el.id === 'edit-member-baptism' && ui.modal?.type === 'edit-member') {
    ui.modal.dataBatismo = String(el.value || '').trim();
    return;
  }

  if (el.id === 'edit-member-entry-type' && ui.modal?.type === 'edit-member') {
    ui.modal.tipoEntrada = String(el.value || '').trim();
    return;
  }

  if (el.id === 'edit-member-sector' && ui.modal?.type === 'edit-member') {
    syncEditMemberDraftFromDom();
    const chosenSector = String(el.value || '').trim();
    ui.modal.sector = SECTORS.includes(chosenSector) ? chosenSector : '';
    ui.modal.cellId = '';
    renderModal();
    return;
  }

  if (el.id === 'edit-member-cell' && ui.modal?.type === 'edit-member') {
    ui.modal.cellId = String(el.value || '').trim();
    return;
  }

  if (el.id === 'scenario-select') {
    ui.selectedScenarioId = el.value;
    renderApp();
    return;
  }

  if (el.id === 'finance-period-select') {
    ui.financePeriod = el.value || 'todos';
    renderApp();
    return;
  }

  if (el.id === 'finance-cost-center-filter') {
    const val = String(el.value || 'todos').trim();
    ui.financeCostCenterFilter = COST_CENTER_OPTIONS.includes(val) ? val : 'todos';
    renderApp();
    return;
  }

  if (el.id === 'guided-cost-center' && ui.modal?.type === 'finance-entry') {
    const val = String(el.value || '').trim();
    ui.modal.centroCusto = val || DEFAULT_COST_CENTER;
    return;
  }

  if (el.id === 'closing-month-input' && ui.modal?.type === 'finance-closing') {
    if (/^\d{4}-\d{2}$/.test(el.value)) {
      ui.modal.monthRef = el.value;
      renderModal();
    }
    return;
  }

  if (el.id === 'schedule-ministry-filter') {
    const val = String(el.value || 'todos');
    ui.scheduleMinistryFilter = MINISTRY_OPTIONS.includes(val) ? val : 'todos';
    renderApp();
    return;
  }

  if (ui.modal?.type === 'member-document') {
    if (el.id === 'member-doc-type') {
      ui.modal.docType = el.value;
      renderModal();
      return;
    }
    if (el.id === 'member-doc-baptism') {
      ui.modal.dataBatismo = el.value;
      renderModal();
      return;
    }
  }

  if (el.id === 'fin-type') {
    const catSelect = document.getElementById('fin-category');
    const costWrap = document.getElementById('fin-cost-type-wrap');
    if (catSelect instanceof HTMLSelectElement) {
      const list =
        el.value === 'saida'
          ? appState.expenseCategories || DEFAULT_EXPENSE_CATEGORIES
          : appState.financeSources || DEFAULT_INCOME_SOURCES;
      catSelect.innerHTML = list
        .map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`)
        .join('');
    }
    if (costWrap instanceof HTMLElement) {
      costWrap.style.display = el.value === 'saida' ? '' : 'none';
    }
    return;
  }

  if (el.id === 'banner-file-input' && el.files && el.files[0]) {
    if (!isDeveloper()) {
      showToast('Apenas o perfil Desenvolvedor pode alterar mídias em midias-ibve.', 'error');
      el.value = '';
      return;
    }
    const file = el.files[0];
    if (ui.authUser) {
      const uploadRes = await uploadMidiaIbve(
        file,
        'banners',
        `banner-${Date.now()}-${file.name}`,
        getActiveScope().baseRole
      );
      if (uploadRes.ok && uploadRes.publicUrl) {
        const nextChurch = { ...appState.church, bannerVideoUrl: uploadRes.publicUrl };
        persist({ ...appState, church: nextChurch });
        notifyRemoteResult(await saveConfigSistema(nextChurch, appState.inspireSchool?.youtubeUrl || ''));
        showToast('Banner enviado ao bucket público midias-ibve.', 'success');
        renderApp();
      } else {
        notifyRemoteResult(uploadRes);
      }
    } else {
      showToast('Entre com uma conta Desenvolvedor para enviar mídias para midias-ibve.', 'error');
    }
    el.value = '';
    return;
  }

  if (el.dataset.action === 'attach-receipt' && el.files && el.files[0]) {
    const txId = el.dataset.id;
    const tx = appState.financeTransactions.find((t) => t.id === txId);
    if (!tx) return;
    const result = await normalizeReceiptToPdfBlob(el.files[0], {
      description: tx.description,
      date: tx.date,
      amount: tx.amount,
    });
    if (!result.ok) {
      showToast(result.error || 'Erro ao processar comprovante.', 'error');
      el.value = '';
      return;
    }
    let receipt = result.receipt;
    if (ui.authUser && result.blob) {
      const year = String(tx.date || todayIso()).slice(0, 4);
      const uploadRes = await uploadNotaFiscalPdf(result.blob, year, tx.id);
      if (uploadRes.ok) {
        receipt = {
          ...receipt,
          storagePath: uploadRes.storagePath,
          bucket: uploadRes.bucket,
          dataUrl: null,
        };
      } else {
        notifyRemoteResult(uploadRes);
      }
    }
    let updatedTx = null;
    const financeTransactions = appState.financeTransactions.map((t) => {
      if (t.id === txId) {
        updatedTx = { ...t, receipt };
        return updatedTx;
      }
      return t;
    });
    persist({ ...appState, financeTransactions });
    if (ui.authUser && updatedTx) {
      notifyRemoteResult(await upsertLancamentoFinanceiro(updatedTx));
    }
    showToast(
      receipt.convertedToPdf
        ? 'Imagem convertida para PDF e vinculada ao lançamento.'
        : 'Nota fiscal em PDF vinculada ao lançamento.',
      'success'
    );
    renderApp();
    return;
  }

  if (el.id === 'leader-cell-select') {
    const allowed = getScopedCells().some((c) => c.id === el.value);
    if (!allowed) return;
    ui.leaderCellId = el.value;
    ui.confirmDelete = null;
    renderApp();
    return;
  }

  if (el.dataset.action === 'toggle-pending') {
    const id = el.dataset.id;
    const pendingSurvey = appState.pendingSurvey.map((item) =>
      item.id === id ? { ...item, resolved: Boolean(el.checked) } : item
    );
    persist({ ...appState, pendingSurvey });
    renderApp();
    return;
  }

  if (el.id === 'logo-file-input' && el.files && el.files[0]) {
    const file = el.files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        ui.cropper = { img, zoom: 1, offsetX: 0, offsetY: 0, fileName: file.name };
        ui.modal = { type: 'cropper' };
        renderModal();
      };
      img.onerror = () => showToast('Arquivo de imagem inválido.', 'error');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    el.value = '';
    return;
  }

  if (el.id === 'backup-file-input' && el.files && el.files[0]) {
    const file = el.files[0];
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseBackupJson(String(reader.result || ''));
      if (!result.ok) {
        showToast(result.error || 'Erro ao restaurar backup.', 'error');
        return;
      }
      persist(result.state);
      ui.leaderCellId = appState.cells[0]?.id || '';
      ui.selectedScenarioId = appState.financeScenarios?.[0]?.id || '';
      showToast('Backup .json restaurado com sucesso.', 'success');
      renderApp();
    };
    reader.readAsText(file);
    el.value = '';
    return;
  }

  if (el.id === 'guided-receipt' && el.files && el.files[0] && ui.modal?.type === 'finance-entry') {
    pendingModalReceiptFile = el.files[0];
    ui.modal.receiptName = el.files[0].name;
    renderModal();
    return;
  }

  if (el.id === 'guide-pdf-input' && el.files && el.files[0] && ui.modal?.type === 'publish-cell-guide') {
    const file = el.files[0];
    const mime = String(file.type || '').toLowerCase();
    const ext = String(file.name || '').toLowerCase().split('.').pop() || '';
    if (mime !== 'application/pdf' && ext !== 'pdf') {
      showToast('Selecione um arquivo PDF válido.', 'error');
      el.value = '';
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast('O PDF excede o limite de 15 MB.', 'error');
      el.value = '';
      return;
    }
    const titleInput = document.getElementById('guide-title');
    const weekInput = document.getElementById('guide-week');
    const sectorInput = document.getElementById('guide-sector');
    if (titleInput) ui.modal.title = titleInput.value;
    if (weekInput) ui.modal.weekDate = weekInput.value;
    if (sectorInput) ui.modal.targetSector = sectorInput.value;
    pendingGuidePdfFile = file;
    ui.modal.fileName = file.name;
    renderModal();
    return;
  }

  if (el.id === 'carousel-media-type' && ui.modal?.type === 'carousel-media') {
    const titleEl = document.getElementById('carousel-media-title');
    const subEl = document.getElementById('carousel-media-subtitle');
    const orderEl = document.getElementById('carousel-media-order');
    const urlEl = document.getElementById('carousel-media-url');
    const activeEl = document.getElementById('carousel-media-active');
    if (titleEl) ui.modal.title = titleEl.value;
    if (subEl) ui.modal.subtitle = subEl.value;
    if (orderEl) ui.modal.order = Number(orderEl.value || 1);
    if (urlEl) ui.modal.url = urlEl.value;
    if (activeEl instanceof HTMLInputElement) ui.modal.active = activeEl.checked;
    ui.modal.mediaType = el.value === 'video' ? 'video' : 'imagem';
    pendingCarouselFile = null;
    ui.modal.fileName = '';
    renderModal();
    return;
  }

  if (el.id === 'carousel-file-input' && el.files && el.files[0] && ui.modal?.type === 'carousel-media') {
    if (!isDeveloper()) {
      showToast('Apenas o perfil Desenvolvedor pode enviar mídias para midias-ibve.', 'error');
      el.value = '';
      return;
    }
    const file = el.files[0];
    const isVideo = String(file.type || '').startsWith('video/');
    const isImage = String(file.type || '').startsWith('image/');
    if (!isVideo && !isImage) {
      showToast('Envie uma imagem (PNG/JPG/WebP) ou vídeo (MP4/WebM).', 'error');
      el.value = '';
      return;
    }
    const maxBytes = isVideo ? 50 * 1024 * 1024 : 12 * 1024 * 1024;
    if (file.size > maxBytes) {
      showToast(isVideo ? 'O vídeo excede o limite de 50 MB.' : 'A imagem excede o limite de 12 MB.', 'error');
      el.value = '';
      return;
    }
    const titleEl = document.getElementById('carousel-media-title');
    const subEl = document.getElementById('carousel-media-subtitle');
    const orderEl = document.getElementById('carousel-media-order');
    const urlEl = document.getElementById('carousel-media-url');
    const activeEl = document.getElementById('carousel-media-active');
    if (titleEl) ui.modal.title = titleEl.value;
    if (subEl) ui.modal.subtitle = subEl.value;
    if (orderEl) ui.modal.order = Number(orderEl.value || 1);
    if (urlEl) ui.modal.url = urlEl.value;
    if (activeEl instanceof HTMLInputElement) ui.modal.active = activeEl.checked;
    ui.modal.mediaType = isVideo ? 'video' : 'imagem';
    pendingCarouselFile = file;
    ui.modal.fileName = file.name;
    renderModal();
    return;
  }

  if (el.dataset.action === 'change-supervisor-sector') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem alterar o setor do supervisor.', 'error');
      return;
    }
    const email = String(el.dataset.email || '').trim().toLowerCase();
    const sector = String(el.value || '').trim();
    if (!email || !SECTORS.includes(sector)) return;
    let updatedProfile = null;
    const nextList = (appState.emailPermissions || []).map((p) => {
      if (String(p.email || '').toLowerCase() === email) {
        updatedProfile = {
          ...p,
          baseRole: 'supervisor',
          sector,
          setor_designado: sector,
          cellId: null,
          celula_designada_id: null,
        };
        return updatedProfile;
      }
      return p;
    });
    persist({ ...appState, emailPermissions: nextList });
    if (ui.authUser && updatedProfile) {
      notifyRemoteResult(await upsertPerfilAcesso(updatedProfile));
    }
    showToast(`Setor de ${email} alterado para Setor ${sector}.`, 'success');
    renderApp();
    return;
  }

  if (el.dataset.action === 'change-leader-sector') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem alterar o setor do líder.', 'error');
      return;
    }
    const email = String(el.dataset.email || '').trim().toLowerCase();
    const sector = String(el.value || '').trim();
    if (!email) return;
    // Trocar setor sempre limpa a célula selecionada até escolher uma célula válida deste setor
    pendingLeaderSectors.set(email, SECTORS.includes(sector) ? sector : '');
    showToast(
      SECTORS.includes(sector)
        ? `Setor ${sector} selecionado. Agora escolha a célula correspondente para ${email}.`
        : 'Selecione um setor válido e depois a célula do líder.',
      'default'
    );
    renderApp();
    return;
  }

  if (el.dataset.action === 'change-leader-cell') {
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem alterar a célula do líder.', 'error');
      return;
    }
    const email = String(el.dataset.email || '').trim().toLowerCase();
    const cellId = String(el.value || '').trim();
    const sector = String(pendingLeaderSectors.get(email) ?? el.dataset.sector ?? '').trim();
    if (!email || !SECTORS.includes(sector) || !cellId) return;
    const cellObj = appState.cells.find((c) => c.id === cellId && c.sector === sector);
    if (!cellObj) {
      showToast('A célula selecionada não pertence ao setor escolhido.', 'error');
      return;
    }
    let updatedProfile = null;
    const nextList = (appState.emailPermissions || []).map((p) => {
      if (String(p.email || '').toLowerCase() === email) {
        updatedProfile = {
          ...p,
          baseRole: 'lider',
          sector,
          setor_designado: sector,
          cellId,
          celula_designada_id: cellId,
        };
        return updatedProfile;
      }
      return p;
    });
    pendingLeaderSectors.delete(email);
    persist({ ...appState, emailPermissions: nextList });
    if (ui.authUser && updatedProfile) {
      notifyRemoteResult(await upsertPerfilAcesso(updatedProfile));
    }
    showToast(`Líder ${email} vinculado a ${cellObj.name} (Setor ${sector}).`, 'success');
    renderApp();
    return;
  }
}

function handleInput(event) {
  const el = event.target;
  if (ui.modal?.type === 'edit-member') {
    if (el.id === 'edit-member-name') {
      ui.modal.nome = el.value;
      return;
    }
    if (el.id === 'edit-member-notes') {
      ui.modal.observacoesPastorais = el.value;
      return;
    }
    if (el.id === 'edit-member-birth') {
      ui.modal.dataNascimento = el.value;
      return;
    }
    if (el.id === 'edit-member-baptism') {
      ui.modal.dataBatismo = el.value;
      return;
    }
  }
  if (el.id === 'cell-search-input') {
    ui.cellSearch = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    renderApp();
    const nextInput = document.getElementById('cell-search-input');
    if (nextInput) {
      nextInput.focus();
      try {
        nextInput.setSelectionRange(start, end);
      } catch {
        // ignore
      }
    }
    return;
  }
  if (el.id === 'membership-search-input') {
    ui.membershipSearch = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    renderApp();
    const nextInput = document.getElementById('membership-search-input');
    if (nextInput) {
      nextInput.focus();
      try {
        nextInput.setSelectionRange(start, end);
      } catch {
        // ignore
      }
    }
    return;
  }
  if (ui.modal?.type === 'finance-entry') {
    if (el.id === 'guided-amount') {
      const formatted = formatCurrencyMask(el.value);
      ui.modal.amountText = formatted;
      el.value = formatted;
      return;
    }
    if (el.id === 'guided-custom-category') {
      ui.modal.customName = el.value;
      return;
    }
    if (el.id === 'guided-date') {
      ui.modal.date = el.value;
      return;
    }
    if (el.id === 'guided-desc') {
      ui.modal.description = el.value;
      return;
    }
    if (el.id === 'guided-receipt-url') {
      ui.modal.comprovanteUrl = el.value;
    }
  }
  if (ui.modal?.type === 'member-document' && el.id === 'member-doc-dest') {
    ui.modal.igrejaDestino = el.value;
    const sheetBody = document.querySelector('.member-doc-body');
    if (sheetBody) {
      const memberName = String(ui.modal.nome || 'Membro').trim();
      const memberStage = String(ui.modal.estagioMembro || 'Membro').trim();
      const baptismDate = String(ui.modal.dataBatismo || '').trim();
      const baptismText = baptismDate ? `, batizado(a) nas águas em ${formatDateBR(baptismDate)}` : '';
      const destChurch = String(el.value || '').trim();
      const destText = destChurch ? `à ${destChurch}` : 'à igreja evangélica que receber esta carta';
      const churchName = appState.church.name || 'Igreja Batista Vida e Esperança (IBVE)';
      sheetBody.textContent = `Recomendamos e transferimos em comunhão cristã o(a) irmão(ã) ${memberName}${baptismText}, atualmente registrado(a) como ${memberStage} nesta ${churchName}, ${destText}. Rogamos as bênçãos do Senhor sobre sua nova caminhada e ministério.`;
    }
  }
}

async function submitApproveSignup(form, triggerBtn = null) {
  if (!canManageLeadership()) {
    showToast('Apenas Pastores e Desenvolvedores podem aprovar cadastros.', 'error');
    return;
  }
  const data = new FormData(form);
  const id = String(data.get('profileId') || ui.modal?.id || '').trim();
  const emailKey = String(data.get('email') || ui.modal?.email || '').trim().toLowerCase();
  const roleBase = normalizeRoleId(String(data.get('roleBase') || 'membro'));
  const rawSector = String(data.get('sector') || '').trim();
  const rawCellId = String(data.get('cellId') || '').trim();

  if (roleBase === 'supervisor' && !SECTORS.includes(rawSector)) {
    showToast('Selecione o setor (Azul, Verde ou Vermelho) para o Supervisor.', 'error');
    return;
  }
  if (roleBase === 'lider') {
    if (!SECTORS.includes(rawSector)) {
      showToast('Selecione o setor (Azul, Verde ou Vermelho) para o Líder.', 'error');
      return;
    }
    const validCell = appState.cells.find((c) => c.id === rawCellId && c.sector === rawSector);
    if (!validCell) {
      showToast('Selecione uma célula pertencente ao setor escolhido.', 'error');
      return;
    }
    if (ui.authUser && !isUuid(rawCellId)) {
      showToast('Esta célula ainda não possui UUID válido no Supabase. Sincronize as células primeiro.', 'error');
      return;
    }
  }

  const sector = roleBase === 'supervisor' || roleBase === 'lider' ? rawSector : null;
  const cellId = roleBase === 'lider' ? sanitizeUuidOrNull(rawCellId) : null;
  const list = appState.emailPermissions || [];
  const matchIdx = list.findIndex(
    (p) =>
      (id && String(p.id) === id) ||
      (emailKey && String(p.email || '').trim().toLowerCase() === emailKey)
  );
  if (matchIdx < 0) {
    closeModal();
    return;
  }

  const existing = list[matchIdx];
  const chosenApproveStageRaw = String(
    data.get('estagio_membro') ?? ui.modal?.estagioMembro ?? existing.estagio_membro ?? ''
  ).trim();
  const estagioMembro = chosenApproveStageRaw
    ? chosenApproveStageRaw.toLowerCase() === 'membro'
      ? 'membro'
      : chosenApproveStageRaw
    : 'membro';
  const updatedProfile = {
    ...existing,
    email: String(existing.email || emailKey).trim().toLowerCase(),
    baseRole: roleBase,
    role_base: roleBase,
    estagio_membro: estagioMembro,
    sector,
    setor_designado: sector,
    cellId,
    celula_designada_id: cellId,
    ativo: true,
    status_aprovacao: 'aprovado',
    recusado_em: null,
  };
  const btn =
    triggerBtn ||
    form.querySelector('[data-action="confirm-approve-signup"]') ||
    form.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  let savedProfile = updatedProfile;
  if (ui.authUser) {
    const remoteRes = await updatePerfilAcesso(updatedProfile, getActiveScope().baseRole);
    if (
      !remoteRes?.ok ||
      !remoteRes.row ||
      remoteRes.row.status_aprovacao !== 'aprovado'
    ) {
      if (btn) btn.disabled = false;
      showToast(
        remoteRes?.error ||
          'Nenhuma linha foi atualizada no Supabase (verifique o ID ou permissão RLS)',
        'error'
      );
      return;
    }
    savedProfile = {
      ...updatedProfile,
      ...remoteRes.row,
      estagio_membro: remoteRes.row.estagio_membro ?? estagioMembro,
      status_aprovacao: 'aprovado',
      ativo: true,
      recusado_em: null,
    };
  }
  const savedEmail = String(savedProfile.email || '').trim().toLowerCase();
  const savedId = String(savedProfile.id || '').trim();
  const savedUserId = String(savedProfile.user_id || '').trim();
  const nextList = list.filter((p, idx) => {
    if (idx === matchIdx) return true;
    const pEmail = String(p.email || '').trim().toLowerCase();
    const pId = String(p.id || '').trim();
    const pUserId = String(p.user_id || '').trim();
    if (savedEmail && pEmail === savedEmail) return false;
    if (savedId && pId === savedId) return false;
    if (savedUserId && pUserId === savedUserId) return false;
    return true;
  });
  const finalIdx = nextList.findIndex((p) => p === existing);
  if (finalIdx >= 0) nextList[finalIdx] = savedProfile;

  setRejectedTimestamp('signup', [savedProfile.email, savedProfile.id, existing.id], null);
  persist({ ...appState, emailPermissions: nextList });
  const roleLabel =
    roleBase === 'membro'
      ? 'Membro'
      : ROLES.find((r) => r.id === roleBase)?.label || roleBase;
  closeModal();
  showToast(`Cadastro de ${savedProfile.nome || savedProfile.email} aprovado como ${roleLabel}.`, 'success');
  renderApp();
  if (ui.authUser) {
    await syncFromSupabase(true);
  }
}

function syncEditMemberDraftFromDom() {
  if (ui.modal?.type !== 'edit-member') return;
  const nameInput = document.getElementById('edit-member-name');
  if (nameInput instanceof HTMLInputElement) ui.modal.nome = nameInput.value;
  const stageSelect = document.getElementById('edit-member-stage');
  if (stageSelect instanceof HTMLSelectElement) ui.modal.estagioMembro = stageSelect.value;
  const birthInput = document.getElementById('edit-member-birth');
  if (birthInput instanceof HTMLInputElement) ui.modal.dataNascimento = birthInput.value;
  const baptismInput = document.getElementById('edit-member-baptism');
  if (baptismInput instanceof HTMLInputElement) ui.modal.dataBatismo = baptismInput.value;
  const entrySelect = document.getElementById('edit-member-entry-type');
  if (entrySelect instanceof HTMLSelectElement) ui.modal.tipoEntrada = entrySelect.value;
  const notesInput = document.getElementById('edit-member-notes');
  if (notesInput instanceof HTMLTextAreaElement) ui.modal.observacoesPastorais = notesInput.value;
}

async function submitEditMember(form, triggerBtn = null) {
  if (!canManageLeadership()) {
    showToast('Apenas Pastores e Desenvolvedores podem editar membros.', 'error');
    return;
  }
  const data = new FormData(form);
  const profileId = String(data.get('profileId') || ui.modal?.profileId || '').trim();
  const emailKey = String(data.get('email') || ui.modal?.email || '').trim().toLowerCase();
  const nome = String(data.get('nome') ?? ui.modal?.nome ?? '').trim();
  const roleBase = normalizeRoleId(String(data.get('roleBase') || ui.modal?.roleBase || 'membro'));
  const estagioMembro = String(data.get('estagio_membro') ?? ui.modal?.estagioMembro ?? '').trim() || null;
  const rawSector = String(data.get('sector') || '').trim();
  const rawCellId = String(data.get('cellId') || '').trim();
  const dataNascimento = String(data.get('data_nascimento') ?? ui.modal?.dataNascimento ?? '').trim() || null;
  const dataBatismo = String(data.get('data_batismo') ?? ui.modal?.dataBatismo ?? '').trim() || null;
  const tipoEntrada = String(data.get('tipo_entrada') ?? ui.modal?.tipoEntrada ?? '').trim() || null;
  const observacoesPastorais = String(data.get('observacoes_pastorais') ?? ui.modal?.observacoesPastorais ?? '').trim() || null;
  const ativo = ui.modal?.ativo !== false;

  if (roleBase === 'supervisor' && !SECTORS.includes(rawSector)) {
    showToast('Selecione o setor (Azul, Verde ou Vermelho) para o Supervisor.', 'error');
    return;
  }
  if (roleBase === 'lider') {
    if (!SECTORS.includes(rawSector)) {
      showToast('Selecione o setor (Azul, Verde ou Vermelho) para o Líder.', 'error');
      return;
    }
    const validCell = appState.cells.find((c) => c.id === rawCellId && c.sector === rawSector);
    if (!validCell) {
      showToast('Selecione uma célula pertencente ao setor escolhido.', 'error');
      return;
    }
    if (ui.authUser && !isUuid(rawCellId)) {
      showToast('Esta célula ainda não possui UUID válido no Supabase. Sincronize as células primeiro.', 'error');
      return;
    }
  }

  const sector = roleBase === 'supervisor' || roleBase === 'lider' ? rawSector : null;
  const cellId = roleBase === 'lider' ? sanitizeUuidOrNull(rawCellId) : null;
  const list = appState.emailPermissions || [];
  const matchIdx = list.findIndex(
    (p) =>
      (profileId && String(p.id) === profileId) ||
      (emailKey && String(p.email || '').trim().toLowerCase() === emailKey)
  );
  if (matchIdx < 0) {
    showToast('Perfil do membro não encontrado.', 'error');
    return;
  }

  const existing = list[matchIdx];
  const updatedProfile = {
    ...existing,
    email: String(existing.email || emailKey).trim().toLowerCase(),
    nome,
    baseRole: roleBase,
    role_base: roleBase,
    estagio_membro: estagioMembro,
    sector,
    setor_designado: sector,
    cellId,
    celula_designada_id: cellId,
    ativo,
    status_aprovacao: 'aprovado',
    data_nascimento: dataNascimento,
    data_batismo: dataBatismo,
    tipo_entrada: tipoEntrada,
    observacoes_pastorais: observacoesPastorais,
  };

  const btn =
    triggerBtn ||
    form.querySelector('[data-action="confirm-edit-member"]') ||
    form.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;

  let savedProfile = updatedProfile;
  if (ui.authUser) {
    const remoteRes = await updatePerfilAcesso(updatedProfile, getActiveScope().baseRole);
    if (!remoteRes?.ok || !remoteRes.row) {
      if (btn) btn.disabled = false;
      showToast(
        remoteRes?.error ||
          'Nenhuma linha foi atualizada no Supabase (verifique o ID ou permissão RLS)',
        'error'
      );
      return;
    }
    savedProfile = {
      ...updatedProfile,
      ...remoteRes.row,
      nome: remoteRes.row.nome || nome,
      estagio_membro: remoteRes.row.estagio_membro ?? estagioMembro,
      ativo,
      status_aprovacao: 'aprovado',
    };
  }

  const savedStage = savedProfile.estagio_membro ?? estagioMembro ?? null;
  const savedEmail = String(savedProfile.email || '').trim().toLowerCase();
  const nextPermissions = list.map((p, idx) =>
    idx === matchIdx ? { ...savedProfile, estagio_membro: savedStage } : p
  );
  const nextRequests = (appState.membershipRequests || []).map((r) => {
    if (String(r?.email || '').trim().toLowerCase() !== savedEmail) return r;
    return {
      ...r,
      ...(nome ? { fullName: nome } : {}),
      estagio_membro: savedStage,
      estagioMembro: resolveMemberStage(savedStage, roleBase),
    };
  });
  if (
    ui.authUser &&
    String(ui.authUser.email || '').trim().toLowerCase() === savedEmail
  ) {
    ui.authUser = {
      ...ui.authUser,
      ...(nome ? { nome } : {}),
      estagio_membro: savedStage,
    };
  }
  persist({ ...appState, emailPermissions: nextPermissions, membershipRequests: nextRequests });
  closeModal();
  showToast('Dados do membro atualizados.', 'success');
  renderApp();
  if (ui.authUser) {
    await syncFromSupabase(true);
  }
}

async function submitCellCheckin(form, triggerBtn = null) {
  if (!ui.authUser || getRoleLevel(ui.role) < getRoleLevel('lider')) {
    showToast('Apenas líderes e liderança podem registrar check-in.', 'error');
    return;
  }
  const data = new FormData(form);
  const celulaId = sanitizeUuidOrNull(data.get('celulaId') || ui.modal?.cellId || '');
  const rawDate = String(data.get('data_encontro') || todayIso()).trim();
  const rawPresent = String(data.get('presentes') ?? '').trim();
  const rawVisitors = String(data.get('visitantes') ?? '0').trim();
  const rawOffering = String(data.get('oferta') ?? '').trim().replace(',', '.');
  const pedidoOracao = String(data.get('pedido_oracao') || '').trim();

  if (!celulaId) {
    showToast('Esta célula não possui UUID válido no Supabase. Sincronize as células primeiro.', 'error');
    return;
  }
  if (!rawDate) {
    showToast('Informe a data do encontro.', 'error');
    return;
  }
  if (rawPresent === '' || Number.isNaN(Number(rawPresent)) || Number(rawPresent) < 0) {
    showToast('Informe a quantidade de presentes.', 'error');
    return;
  }

  const payload = {
    celula_id: celulaId,
    data_encontro: rawDate,
    presentes: Math.max(0, Math.round(Number(rawPresent) || 0)),
    visitantes: Math.max(0, Math.round(Number(rawVisitors) || 0)),
    oferta: rawOffering === '' || Number.isNaN(Number(rawOffering)) ? null : Math.max(0, Number(rawOffering)),
    pedido_oracao: pedidoOracao || null,
    registrado_por: sanitizeUuidOrNull(ui.authUser?.id),
  };

  const btn =
    triggerBtn ||
    form.querySelector('[data-action="confirm-cell-checkin"]') ||
    form.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;

  const remoteRes = await insertCelulaCheckin(payload);
  if (!remoteRes?.ok || !remoteRes.row) {
    if (btn) btn.disabled = false;
    showToast(remoteRes?.error || 'Não foi possível salvar o check-in no Supabase.', 'error');
    return;
  }

  const nextCheckins = [remoteRes.row, ...(appState.cellCheckins || [])];
  persist({ ...appState, cellCheckins: nextCheckins });
  closeModal();
  showToast('Check-in registrado.', 'success');
  renderApp();
}

async function submitGovernanceDoc(form, triggerBtn = null) {
  if (!canManageLeadership()) {
    showToast('Apenas Pastores e Desenvolvedores podem salvar documentos e decisões.', 'error');
    return;
  }
  const data = new FormData(form);
  const docId = String(data.get('docId') || ui.modal?.editingId || '').trim();
  const titulo = String(data.get('titulo') || '').trim();
  const dataReuniao = String(data.get('data_reuniao') || todayIso()).trim();
  const tipo = String(data.get('tipo') || GOVERNANCE_DOC_TYPES[0]).trim();
  const pautaResumo = String(data.get('pauta_resumo') || '').trim();
  const documentoUrl = String(data.get('documento_url') || '').trim();

  if (!titulo) {
    showToast('Informe o título do documento ou decisão.', 'error');
    return;
  }
  if (documentoUrl && !isSafeExternalUrl(documentoUrl)) {
    showToast('Informe um link válido iniciando com https:// ou http://', 'error');
    return;
  }

  const btn =
    triggerBtn ||
    form.querySelector('[data-action="confirm-governance-doc"]') ||
    form.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;

  const res = await upsertGovernanceDoc({
    id: docId || undefined,
    titulo,
    data_reuniao: dataReuniao,
    tipo,
    pauta_resumo: pautaResumo || null,
    documento_url: documentoUrl || null,
    quorum: null,
  });
  if (!res?.ok || !res.row) {
    if (btn) btn.disabled = false;
    showToast(res?.error || 'Não foi possível salvar em atas_assembleia.', 'error');
    return;
  }
  const existing = appState.governanceDocs || [];
  const nextDocs = docId
    ? existing.map((d) => (String(d.id) === docId ? res.row : d))
    : [res.row, ...existing];
  persist({ ...appState, governanceDocs: nextDocs });
  closeModal();
  showToast(docId ? 'Registro atualizado.' : 'Documento / decisão registrado.', 'success');
  renderApp();
}

async function submitMinistrySchedule(form, triggerBtn = null) {
  if (!ui.authUser || getRoleLevel(ui.role) < getRoleLevel('lider')) {
    showToast('Apenas líderes e liderança podem salvar escalas.', 'error');
    return;
  }
  const data = new FormData(form);
  const scheduleId = String(data.get('scheduleId') || ui.modal?.editingId || '').trim();
  const dataCulto = String(data.get('data_culto') || todayIso()).trim();
  const horario = String(data.get('horario') || '').trim();
  const eventoNome = String(data.get('evento_nome') || '').trim();
  const ministerio = String(data.get('ministerio') || MINISTRY_OPTIONS[0]).trim();
  const status = String(data.get('status') || 'pendente').trim().toLowerCase();
  const voluntarioNome = String(data.get('voluntario_nome') || '').trim();

  if (!dataCulto || !horario || !voluntarioNome) {
    showToast('Preencha data, horário e nome do voluntário.', 'error');
    return;
  }

  const matchedProfile = (appState.emailPermissions || []).find(
    (p) => String(p?.nome || '').trim().toLowerCase() === voluntarioNome.toLowerCase()
  );
  const voluntarioId = sanitizeUuidOrNull(matchedProfile?.id);
  const criadoPor = sanitizeUuidOrNull(ui.authUser?.id);

  const btn =
    triggerBtn ||
    form.querySelector('[data-action="confirm-ministry-schedule"]') ||
    form.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;

  const res = await upsertEscalaMinisterio({
    id: scheduleId || undefined,
    data_culto: dataCulto,
    horario,
    evento_nome: eventoNome,
    ministerio,
    voluntario_nome: voluntarioNome,
    voluntario_id: voluntarioId,
    status,
    criado_por: criadoPor,
  });
  if (!res?.ok || !res.row) {
    if (btn) btn.disabled = false;
    showToast(res?.error || 'Não foi possível salvar a escala no Supabase.', 'error');
    return;
  }
  const existing = appState.ministrySchedules || [];
  const nextSchedules = scheduleId
    ? existing.map((s) => (String(s.id) === scheduleId ? res.row : s))
    : [...existing, res.row];
  persist({ ...appState, ministrySchedules: nextSchedules });
  closeModal();
  const conflicts = detectScheduleConflicts(nextSchedules);
  showToast(
    conflicts.has(String(res.row.id || ''))
      ? 'Escala salva — atenção: conflito detectado no mesmo dia e horário.'
      : scheduleId
        ? 'Escala atualizada.'
        : 'Escala registrada.',
    conflicts.has(String(res.row.id || '')) ? 'default' : 'success'
  );
  renderApp();
}

async function handleSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  const formId = form.getAttribute('id') || '';

  if (formId === 'form-approve-signup') {
    event.preventDefault();
    await submitApproveSignup(form);
    return;
  }

  if (formId === 'form-edit-member') {
    event.preventDefault();
    await submitEditMember(form);
    return;
  }

  if (formId === 'form-cell-checkin') {
    event.preventDefault();
    await submitCellCheckin(form);
    return;
  }

  if (formId === 'form-governance-doc') {
    event.preventDefault();
    await submitGovernanceDoc(form);
    return;
  }

  if (formId === 'form-ministry-schedule') {
    event.preventDefault();
    await submitMinistrySchedule(form);
    return;
  }

  if (form.id === 'form-supabase-signup') {
    event.preventDefault();
    const data = new FormData(form);
    const fullName = String(data.get('fullName') || '').trim();
    const email = String(data.get('email') || '').trim().toLowerCase();
    const password = String(data.get('password') || '');
    ui.lastSignupName = fullName;
    ui.lastLoginEmail = email;
    ui.authError = '';
    ui.authNotice = '';
    ui.authLoading = true;
    renderLoginGate();

    const res = await signUpWithSupabase(fullName, email, password);
    ui.authLoading = false;
    if (!res.ok) {
      ui.authError = res.error || 'Não foi possível criar sua conta.';
      renderLoginGate();
      showToast(ui.authError, 'error');
      return;
    }

    ui.lastSignupName = '';
    ui.guestMode = false;
    ui.authError = '';
    ui.authMode = 'login';

    if (res.hasSession && res.user) {
      ui.lastLoginEmail = '';
      ui.approvalReady = null;
      applyAuthUser(res.user);
      showToast('Cadastro recebido! Enquanto isso, você navega como visitante.', 'success');
      renderApp();
      ensureApprovalWatcher(res.user);
      fetchCarrosselMidiasPublic()
        .then((carRes) => {
          if (carRes?.ok && Array.isArray(carRes.items)) {
            persist({ ...appState, carouselMedia: carRes.items });
            renderApp();
          }
        })
        .catch(() => {});
      return;
    }

    ui.authNotice =
      'Cadastro recebido! Aguarde a aprovação da liderança da família IBVE para acessar o sistema. Se necessário, confirme o link enviado ao seu e-mail.';
    renderLoginGate();
    showToast('Cadastro recebido com sucesso.', 'success');
    return;
  }

  if (form.id === 'form-supabase-gate-login' || form.id === 'form-supabase-auth') {
    event.preventDefault();
    const isGate = form.id === 'form-supabase-gate-login';
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const password = String(data.get('password') || '');
    ui.lastLoginEmail = email;
    ui.authError = '';
    ui.authNotice = '';
    ui.authLoading = true;
    if (isGate) renderLoginGate();
    else renderModal();
    const res = await signInWithSupabase(email, password);
    ui.authLoading = false;
    if (!res.ok) {
      ui.authError = res.error || 'Falha ao autenticar no Supabase.';
      if (isGate) renderLoginGate();
      else renderModal();
      showToast(ui.authError, 'error');
      return;
    }
    ui.lastLoginEmail = '';
    ui.guestMode = false;
    ui.authError = '';
    ui.authMode = 'login';
    ui.approvalReady = null;
    applyAuthUser(res.user);
    closeModal();
    if (isUserBlockedByApproval(res.user)) {
      renderApp();
      ensureApprovalWatcher(res.user);
      fetchCarrosselMidiasPublic()
        .then((carRes) => {
          if (carRes?.ok && Array.isArray(carRes.items)) {
            persist({ ...appState, carouselMedia: carRes.items });
            renderApp();
          }
        })
        .catch(() => {});
      return;
    }
    stopApprovalWatcher();
    const roleLabel = ROLES.find((r) => r.id === getActiveScope().baseRole)?.label || res.user.role_base;
    const sectorSuffix =
      getActiveScope().baseRole === 'supervisor' && getActiveScope().sector
        ? ` · Setor ${getActiveScope().sector}`
        : '';
    showToast(`Conectado como ${res.user.email} (${roleLabel}${sectorSuffix}).`, 'success');
    renderApp();
    await syncFromSupabase(true);
    renderApp();
    return;
  }

  if (form.id === 'form-membership') {
    event.preventDefault();
    const data = new FormData(form);
    const req = {
      id: generateId('mem'),
      fullName: String(data.get('fullName') || '').trim(),
      phone: String(data.get('phone') || '').trim(),
      email: String(data.get('email') || '').trim(),
      reason: String(data.get('reason') || MEMBERSHIP_OPTIONS[0]),
      originChurch: String(data.get('originChurch') || '').trim(),
      cellInterest: String(data.get('cellInterest') || '').trim(),
      notes: String(data.get('notes') || '').trim(),
      status: 'pendente',
      createdAt: todayIso(),
      decisionNote: '',
    };
    persist({ ...appState, membershipRequests: [req, ...appState.membershipRequests] });
    const remoteRes = await insertSolicitacaoMembro(req);
    if (remoteRes?.ok && remoteRes.row?.id && String(remoteRes.row.id) !== req.id) {
      const syncedReq = {
        ...req,
        id: String(remoteRes.row.id),
        createdAt: remoteRes.row.created_at
          ? String(remoteRes.row.created_at).slice(0, 10)
          : req.createdAt,
      };
      persist({
        ...appState,
        membershipRequests: (appState.membershipRequests || []).map((r) =>
          r.id === req.id ? syncedReq : r
        ),
      });
    }
    if (ui.authUser) notifyRemoteResult(remoteRes);
    form.reset();
    showToast('Solicitação de membresia enviada com sucesso.', 'success');
    return;
  }

  if (form.id === 'form-meeting') {
    event.preventDefault();
    if (!getScopedCells().some((c) => c.id === ui.leaderCellId)) {
      showToast('Acesso restrito ao setor atribuído.', 'error');
      return;
    }
    const data = new FormData(form);
    const fixedMembers = Math.max(1, Number(data.get('fixedMembers') || 1));
    const present = Math.max(0, Number(data.get('present') || 0));
    const meeting = {
      id: generateId('mtg'),
      date: String(data.get('date') || todayIso()),
      fixedMembers,
      present,
      notes: String(data.get('notes') || '').trim(),
    };
    let updatedCell = null;
    const cells = appState.cells.map((c) => {
      if (c.id === ui.leaderCellId) {
        updatedCell = { ...c, fixedMembers, meetings: [...(c.meetings || []), meeting] };
        return updatedCell;
      }
      return c;
    });
    persist({ ...appState, cells });
    if (ui.authUser && updatedCell) notifyRemoteResult(await upsertCelula(updatedCell));
    showToast('Encontro semanal registrado.', 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-finance-source') {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('sourceName') || '').trim();
    if (!name) return;
    const current = appState.financeSources || [...DEFAULT_INCOME_SOURCES];
    if (current.some((s) => s.toLowerCase() === name.toLowerCase())) {
      showToast('Esta fonte já existe.', 'error');
      return;
    }
    persist({ ...appState, financeSources: [...current, name] });
    if (ui.authUser) notifyRemoteResult(await insertFonteRenda(name));
    showToast(`Fonte "${name}" adicionada.`, 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-expense-category') {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('categoryName') || '').trim();
    if (!name) return;
    const current = appState.expenseCategories || [...DEFAULT_EXPENSE_CATEGORIES];
    if (current.some((s) => s.toLowerCase() === name.toLowerCase())) {
      showToast('Esta categoria já existe.', 'error');
      return;
    }
    persist({ ...appState, expenseCategories: [...current, name] });
    if (ui.authUser) notifyRemoteResult(await insertCategoriaGasto(name));
    showToast(`Categoria "${name}" adicionada.`, 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-finance-guided' && ui.modal?.type === 'finance-entry') {
    event.preventDefault();
    const m = ui.modal;
    const isIncome = m.txType === 'entrada';
    const amount = parseBRLInput(m.amountText || '');
    if (amount <= 0) {
      showToast('Digite um valor maior que zero.', 'error');
      document.getElementById('guided-amount')?.focus();
      return;
    }

    let category = m.category;
    if (m.customMode) {
      const customName = String(m.customName || '').trim();
      if (!customName) {
        showToast(
          isIncome ? 'Digite o nome da nova fonte de entrada.' : 'Digite o nome da nova categoria de gasto.',
          'error'
        );
        document.getElementById('guided-custom-category')?.focus();
        return;
      }
      category = customName;
      if (isIncome) {
        const current = appState.financeSources || [...DEFAULT_INCOME_SOURCES];
        if (!current.some((s) => s.toLowerCase() === customName.toLowerCase())) {
          persist({ ...appState, financeSources: [...current, customName] });
          if (ui.authUser) notifyRemoteResult(await insertFonteRenda(customName));
        }
      } else {
        const current = appState.expenseCategories || [...DEFAULT_EXPENSE_CATEGORIES];
        if (!current.some((s) => s.toLowerCase() === customName.toLowerCase())) {
          persist({ ...appState, expenseCategories: [...current, customName] });
          if (ui.authUser) notifyRemoteResult(await insertCategoriaGasto(customName));
        }
      }
    }

    if (!category) {
      showToast('Escolha uma origem ou motivo.', 'error');
      return;
    }

    if (isIncome && !PAYMENT_METHODS.includes(m.paymentMethod)) {
      showToast('Escolha a forma de pagamento (Pix, Dinheiro, Crédito ou Débito).', 'error');
      return;
    }

    const date = String(m.date || todayIso());
    const description = String(m.description || '').trim() || category;
    const isEditing = Boolean(m.editingId);
    const existingTx = isEditing
      ? (appState.financeTransactions || []).find((t) => t.id === m.editingId)
      : null;
    const txId = isEditing ? m.editingId : generateId('fin');
    const rawCenter = String(m.centroCusto || '').trim();
    const centroCusto = COST_CENTER_OPTIONS.includes(rawCenter)
      ? rawCenter
      : isEditing && rawCenter
        ? rawCenter
        : DEFAULT_COST_CENTER;
    const comprovanteUrl = String(m.comprovanteUrl || '').trim();
    if (comprovanteUrl && !isSafeExternalUrl(comprovanteUrl)) {
      showToast('Informe um link de comprovante válido iniciando com https:// ou http://', 'error');
      document.getElementById('guided-receipt-url')?.focus();
      return;
    }

    m.saving = true;
    renderModal();

    let receipt = existingTx?.receipt || null;
    if (pendingModalReceiptFile) {
      const result = await normalizeReceiptToPdfBlob(pendingModalReceiptFile, {
        description,
        date,
        amount,
      });
      if (!result.ok) {
        m.saving = false;
        renderModal();
        showToast(result.error || 'Erro ao processar comprovante.', 'error');
        return;
      }
      receipt = result.receipt;
      if (ui.authUser && result.blob) {
        const year = String(date || todayIso()).slice(0, 4);
        const uploadRes = await uploadNotaFiscalPdf(result.blob, year, txId);
        if (uploadRes.ok) {
          receipt = {
            ...receipt,
            storagePath: uploadRes.storagePath,
            bucket: uploadRes.bucket,
            dataUrl: null,
          };
        } else {
          notifyRemoteResult(uploadRes);
        }
      }
    }

    const tx = {
      id: txId,
      type: m.txType,
      date,
      category,
      paymentMethod: isIncome ? m.paymentMethod : '',
      costType: isIncome ? null : m.costType === 'fixo' ? 'fixo' : 'flexivel',
      centroCusto,
      centro_custo: centroCusto,
      comprovanteUrl,
      comprovante_url: comprovanteUrl || null,
      description,
      amount,
      receipt,
    };

    const nextTransactions = isEditing
      ? (appState.financeTransactions || []).map((t) => (t.id === txId ? tx : t))
      : [tx, ...(appState.financeTransactions || [])];
    persist({ ...appState, financeTransactions: nextTransactions });
    if (ui.authUser) notifyRemoteResult(await upsertLancamentoFinanceiro(tx));

    const confirmationMsg = isEditing
      ? `Lançamento de ${formatBRL(amount)} atualizado com sucesso.`
      : `${isIncome ? 'Entrada' : 'Saída'} de ${formatBRL(amount)} salva com sucesso!`;
    ui.lastFinanceConfirmation = confirmationMsg;
    ui.financeFilter = 'todos';
    closeModal();
    showToast(confirmationMsg, 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-supervisor-assignment') {
    event.preventDefault();
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem gerenciar supervisores.', 'error');
      return;
    }
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const sector = String(data.get('sector') || '').trim();
    if (!email) return;
    if (!SECTORS.includes(sector)) {
      showToast('Vincule o setor (Azul, Verde ou Vermelho) para o Supervisor.', 'error');
      return;
    }
    const list = appState.emailPermissions || [];
    const existingIdx = list.findIndex((p) => String(p.email || '').toLowerCase() === email);
    const perfil =
      existingIdx >= 0
        ? {
            ...list[existingIdx],
            email,
            baseRole: 'supervisor',
            sector,
            setor_designado: sector,
            cellId: null,
            celula_designada_id: null,
            ativo: true,
          }
        : {
            id: generateId('perm'),
            email,
            baseRole: 'supervisor',
            sector,
            setor_designado: sector,
            cellId: null,
            celula_designada_id: null,
            ativo: true,
          };
    const nextList =
      existingIdx >= 0
        ? list.map((p, idx) => (idx === existingIdx ? perfil : p))
        : [...list, perfil];
    persist({ ...appState, emailPermissions: nextList });
    if (ui.authUser) notifyRemoteResult(await upsertPerfilAcesso(perfil));
    showToast(`Supervisor ${email} vinculado ao Setor ${sector}.`, 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-leader-assignment') {
    event.preventDefault();
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem gerenciar líderes de célula.', 'error');
      return;
    }
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const leaderName = String(data.get('leaderName') || '').trim();
    const sector = String(data.get('sector') || '').trim();
    const cellId = String(data.get('cellId') || '').trim();
    if (!email) return;
    if (!SECTORS.includes(sector)) {
      showToast('Selecione o setor (Azul, Verde ou Vermelho) para o Líder.', 'error');
      return;
    }
    const cellObj = appState.cells.find((c) => c.id === cellId && c.sector === sector);
    if (!cellObj) {
      showToast('Selecione uma célula pertencente ao setor escolhido.', 'error');
      return;
    }
    const list = appState.emailPermissions || [];
    const existingIdx = list.findIndex((p) => String(p.email || '').toLowerCase() === email);
    const perfil =
      existingIdx >= 0
        ? {
            ...list[existingIdx],
            email,
            baseRole: 'lider',
            sector,
            setor_designado: sector,
            cellId,
            celula_designada_id: cellId,
            ativo: true,
            ...(leaderName ? { nome: leaderName } : {}),
          }
        : {
            id: generateId('perm'),
            email,
            baseRole: 'lider',
            sector,
            setor_designado: sector,
            cellId,
            celula_designada_id: cellId,
            ativo: true,
            ...(leaderName ? { nome: leaderName } : {}),
          };
    const nextList =
      existingIdx >= 0
        ? list.map((p, idx) => (idx === existingIdx ? perfil : p))
        : [...list, perfil];
    let updatedCell = null;
    const nextCells = leaderName
      ? appState.cells.map((c) => {
          if (c.id === cellId) {
            updatedCell = { ...c, leaderName };
            return updatedCell;
          }
          return c;
        })
      : appState.cells;
    pendingLeaderSectors.delete(email);
    persist({ ...appState, emailPermissions: nextList, cells: nextCells });
    if (ui.authUser) {
      notifyRemoteResult(await upsertPerfilAcesso(perfil));
      if (updatedCell) notifyRemoteResult(await upsertCelula(updatedCell));
    }
    showToast(`Líder ${email} vinculado a ${cellObj.name} (Setor ${sector}).`, 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-finance') {
    event.preventDefault();
    const data = new FormData(form);
    const amount = Number(data.get('amount') || 0);
    if (amount <= 0) {
      showToast('Informe um valor maior que zero.', 'error');
      return;
    }
    const txId = generateId('fin');
    const type = String(data.get('type') || 'entrada');
    const date = String(data.get('date') || todayIso());
    const description = String(data.get('description') || '').trim();
    const receiptInput = document.getElementById('fin-receipt');
    let receipt = null;
    if (receiptInput instanceof HTMLInputElement && receiptInput.files && receiptInput.files[0]) {
      const result = await normalizeReceiptToPdfBlob(receiptInput.files[0], { description, date, amount });
      if (!result.ok) {
        showToast(result.error || 'Erro ao converter comprovante para PDF.', 'error');
        return;
      }
      receipt = result.receipt;
      if (ui.authUser && result.blob) {
        const year = String(date || todayIso()).slice(0, 4);
        const uploadRes = await uploadNotaFiscalPdf(result.blob, year, txId);
        if (uploadRes.ok) {
          receipt = {
            ...receipt,
            storagePath: uploadRes.storagePath,
            bucket: uploadRes.bucket,
            dataUrl: null,
          };
        } else {
          notifyRemoteResult(uploadRes);
        }
      }
    }
    const tx = {
      id: txId,
      type,
      date,
      category: String(data.get('category') || '').trim(),
      costType: type === 'saida' ? String(data.get('costType') || 'flexivel') : null,
      centroCusto: DEFAULT_COST_CENTER,
      centro_custo: DEFAULT_COST_CENTER,
      comprovanteUrl: '',
      comprovante_url: null,
      description,
      amount,
      receipt,
    };
    persist({ ...appState, financeTransactions: [tx, ...appState.financeTransactions] });
    if (ui.authUser) notifyRemoteResult(await upsertLancamentoFinanceiro(tx));
    showToast(
      receipt?.convertedToPdf
        ? 'Lançamento salvo com imagem convertida para PDF.'
        : 'Lançamento adicionado.',
      'success'
    );
    renderApp();
    return;
  }

  if (form.id === 'form-scenario') {
    event.preventDefault();
    const data = new FormData(form);
    const sources = {};
    for (const src of appState.financeSources || DEFAULT_INCOME_SOURCES) {
      sources[src] = Math.max(0, Number(data.get(`src__${src}`) || 0));
    }
    const updated = {
      id: ui.selectedScenarioId,
      name: String(data.get('name') || 'Cenário').trim(),
      months: Math.max(1, Math.min(24, Number(data.get('months') || 6))),
      startingBalance: Number(data.get('startingBalance') || 0),
      sources,
      fixedExpenses: Math.max(0, Number(data.get('fixedExpenses') || 0)),
      flexibleExpenses: Math.max(0, Number(data.get('flexibleExpenses') || 0)),
    };
    const financeScenarios = (appState.financeScenarios || []).map((s) =>
      s.id === ui.selectedScenarioId ? updated : s
    );
    persist({ ...appState, financeScenarios });
    if (ui.authUser) notifyRemoteResult(await upsertSimulacaoFinanceira(updated));
    showToast('Cenário recalculado (isolado do caixa real).', 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-permission') {
    event.preventDefault();
    if (!isDeveloper()) {
      showToast('Apenas o perfil Desenvolvedor gerencia perfis_acesso.', 'error');
      return;
    }
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim().toLowerCase();
    const baseRole = normalizeRoleId(String(data.get('baseRole') || 'visitante'));
    const rawSector = String(data.get('sector') || '').trim();
    const rawCellId = String(data.get('cellId') || '').trim();
    const ativo = Boolean(data.get('ativo'));
    if (!email) return;
    if (baseRole === 'supervisor' && !SECTORS.includes(rawSector)) {
      showToast('Vincule o setor (Azul, Verde ou Vermelho) para o Supervisor.', 'error');
      return;
    }
    if (baseRole === 'lider') {
      if (!SECTORS.includes(rawSector)) {
        showToast('Selecione o setor (Azul, Verde ou Vermelho) para o Líder.', 'error');
        return;
      }
      const validCell = appState.cells.find((c) => c.id === rawCellId && c.sector === rawSector);
      if (!validCell) {
        showToast('Selecione uma célula pertencente ao setor escolhido.', 'error');
        return;
      }
    }
    const sector = baseRole === 'supervisor' || baseRole === 'lider' ? rawSector : null;
    const cellId = baseRole === 'lider' ? rawCellId : null;
    const list = appState.emailPermissions || [];
    const existingIdx = list.findIndex((p) => String(p.email || '').toLowerCase() === email);
    const perfil =
      existingIdx >= 0
        ? {
            ...list[existingIdx],
            email,
            baseRole,
            sector,
            setor_designado: sector,
            cellId,
            celula_designada_id: cellId,
            ativo,
          }
        : {
            id: generateId('perm'),
            email,
            baseRole,
            sector,
            setor_designado: sector,
            cellId,
            celula_designada_id: cellId,
            ativo,
          };
    const nextList =
      existingIdx >= 0
        ? list.map((p, idx) => (idx === existingIdx ? perfil : p))
        : [...list, perfil];
    persist({ ...appState, emailPermissions: nextList });
    if (ui.authUser) notifyRemoteResult(await upsertPerfilAcesso(perfil));
    const linkedCellName = cellId ? appState.cells.find((c) => c.id === cellId)?.name || cellId : '';
    showToast(
      baseRole === 'lider'
        ? `Perfil salvo para ${email} (Líder · Setor ${sector} · ${linkedCellName}).`
        : sector
          ? `Perfil salvo para ${email} (Supervisor · Setor ${sector}).`
          : 'Perfil salvo em perfis_acesso.',
      'success'
    );
    renderApp();
    return;
  }

  if (form.id === 'form-media-slots') {
    event.preventDefault();
    if (!isDeveloper()) {
      showToast('Apenas o perfil Desenvolvedor altera config_sistema.', 'error');
      return;
    }
    const data = new FormData(form);
    const bannerVideoUrl = String(data.get('bannerVideoUrl') || '').trim();
    const youtubeUrl = String(data.get('youtubeUrl') || '').trim();
    if (youtubeUrl && !toYouTubeEmbedUrl(youtubeUrl)) {
      showToast('Informe um link válido do YouTube (watch, youtu.be ou embed).', 'error');
      return;
    }
    const nextChurch = { ...appState.church, bannerVideoUrl };
    persist({
      ...appState,
      church: nextChurch,
      inspireSchool: { ...(appState.inspireSchool || {}), youtubeUrl },
    });
    if (ui.authUser) notifyRemoteResult(await saveConfigSistema(nextChurch, youtubeUrl));
    showToast('Configurações de mídia atualizadas.', 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-inspire-aula') {
    event.preventDefault();
    if (!isDeveloper()) {
      showToast('Apenas o perfil Desenvolvedor publica aulas na Inspire School.', 'error');
      return;
    }
    const data = new FormData(form);
    const title = String(data.get('title') || '').trim();
    const youtubeUrl = String(data.get('youtubeUrl') || '').trim();
    const summary = String(data.get('summary') || '').trim();
    if (!title) return;
    if (youtubeUrl && !toYouTubeEmbedUrl(youtubeUrl)) {
      showToast('Informe um link válido do YouTube para a aula.', 'error');
      return;
    }
    let coverUrl = '';
    const coverFile = data.get('coverFile');
    if (coverFile instanceof File && coverFile.size > 0) {
      if (ui.authUser) {
        const uploadRes = await uploadMidiaIbve(
          coverFile,
          'capas',
          `capa-${Date.now()}-${coverFile.name}`,
          getActiveScope().baseRole
        );
        if (uploadRes.ok && uploadRes.publicUrl) {
          coverUrl = uploadRes.publicUrl;
        } else {
          notifyRemoteResult(uploadRes);
        }
      } else {
        showToast('Entre autenticado como Desenvolvedor para enviar a capa a midias-ibve.', 'error');
      }
    }
    const currentTracks = appState.inspireSchool?.tracks || [];
    const newAula = {
      id: generateId('aula'),
      title,
      summary,
      youtubeUrl,
      coverUrl,
      ordem: currentTracks.length + 1,
    };
    persist({
      ...appState,
      inspireSchool: {
        ...(appState.inspireSchool || {}),
        tracks: [...currentTracks, newAula],
      },
    });
    if (ui.authUser) notifyRemoteResult(await upsertInspireAula(newAula));
    showToast('Aula adicionada à Inspire School.', 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-event' && ui.modal?.type === 'event-editor') {
    event.preventDefault();
    if (!canManageEvents()) {
      showToast('Apenas Pastores e Desenvolvedores podem salvar eventos.', 'error');
      return;
    }
    syncEventEditorDraftFromDom();
    const m = ui.modal;
    const title = String(m.title || '').trim();
    const location = String(m.location || '').trim();
    if (!title || !location) {
      showToast('Preencha título e local do evento.', 'error');
      return;
    }
    const cleanPixKeys = m.acceptsDonations
      ? (m.pixKeys || [])
          .filter((p) => String(p.key || '').trim())
          .map((p) => ({
            label: String(p.label || 'Pix').trim() || 'Pix',
            key: String(p.key || '').trim(),
          }))
      : [];
    const isEdit = Boolean(m.id);
    const saved = {
      id: isEdit ? m.id : generateId('act'),
      title,
      isRecurring: Boolean(m.isRecurring),
      weekday: m.isRecurring ? m.weekday || 'Domingo' : '',
      date: m.isRecurring ? '' : m.date || todayIso(),
      time: String(m.time || '').trim() || '—',
      location,
      category: String(m.category || 'Evento'),
      tag: m.tag === 'Inspire' ? 'Inspire' : '',
      status: isEdit ? m.status || 'futura' : 'futura',
      badgeStatus: m.badgeStatus || '',
      acceptsDonations: Boolean(m.acceptsDonations),
      pixKeys: cleanPixKeys,
      description: String(m.description || '').trim(),
      imageUrl: m.imageUrl || (m.tag === 'Inspire' ? EDITORIAL_IMAGES.fellowship : EDITORIAL_IMAGES.worshipHall),
    };
    const nextActivities = isEdit
      ? appState.activities.map((a) => (a.id === saved.id ? saved : a))
      : [saved, ...appState.activities];
    persist({ ...appState, activities: nextActivities });
    if (ui.authUser) {
      notifyRemoteResult(await upsertEvento(saved, getActiveScope().baseRole));
    }
    closeModal();
    showToast(isEdit ? 'Evento atualizado.' : 'Evento criado.', 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-pix') {
    event.preventDefault();
    if (!isDeveloper()) {
      showToast('Apenas o perfil Desenvolvedor edita a chave Pix em config_sistema.', 'error');
      return;
    }
    const data = new FormData(form);
    const nextChurch = {
      ...appState.church,
      pixKey: String(data.get('pixKey') || '').trim(),
      pixKeyType: String(data.get('pixKeyType') || 'E-mail'),
      pixHolder: String(data.get('pixHolder') || '').trim(),
      pixBank: String(data.get('pixBank') || '').trim(),
    };
    persist({ ...appState, church: nextChurch });
    if (ui.authUser) {
      notifyRemoteResult(await saveConfigSistema(nextChurch, appState.inspireSchool?.youtubeUrl || ''));
    }
    showToast('Dados de Pix atualizados.', 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-decision' && ui.modal?.type === 'decision') {
    event.preventDefault();
    const data = new FormData(form);
    const decisionNote = String(data.get('decisionNote') || '').trim();
    const decisionId = ui.modal.id;
    const decisionStatus = ui.modal.decision;
    const isRejected = decisionStatus === 'recusada';
    const refusedIso = isRejected ? new Date().toISOString() : null;
    const submitBtn = form.querySelector('button[type="submit"]');
    let isRemoteUpdated = false;
    if (ui.authUser) {
      if (submitBtn) submitBtn.disabled = true;
      const remoteRes = await updateSolicitacaoMembro(decisionId, {
        status: decisionStatus,
        decisionNote,
        recusado_em: refusedIso,
      });
      if (!remoteRes?.ok) {
        if (submitBtn) submitBtn.disabled = false;
        showToast(remoteRes?.error || 'Erro ao atualizar solicitação no Supabase.', 'error');
        return;
      }
      isRemoteUpdated = !remoteRes.localOnly;
    }
    setRejectedTimestamp('req', decisionId, refusedIso);
    const targetReq = appState.membershipRequests.find((r) => r.id === decisionId);
    const targetEmail = String(targetReq?.email || '').trim().toLowerCase();
    let nextEmailPermissions = appState.emailPermissions || [];
    if (decisionStatus === 'aprovada' && targetEmail) {
      const pIdx = nextEmailPermissions.findIndex(
        (p) => String(p?.email || '').trim().toLowerCase() === targetEmail
      );
      if (pIdx >= 0) {
        const existingPerm = nextEmailPermissions[pIdx];
        const nextPermStage = String(existingPerm.estagio_membro || '').trim() || 'membro';
        if (!existingPerm.estagio_membro) {
          const updatedPerm = { ...existingPerm, estagio_membro: nextPermStage };
          if (ui.authUser) {
            const pRes = await updatePerfilAcesso(updatedPerm, getActiveScope().baseRole);
            if (pRes?.ok && pRes.row) {
              nextEmailPermissions = nextEmailPermissions.map((p, i) =>
                i === pIdx
                  ? { ...updatedPerm, ...pRes.row, estagio_membro: pRes.row.estagio_membro ?? nextPermStage }
                  : p
              );
            } else {
              nextEmailPermissions = nextEmailPermissions.map((p, i) => (i === pIdx ? updatedPerm : p));
            }
          } else {
            nextEmailPermissions = nextEmailPermissions.map((p, i) => (i === pIdx ? updatedPerm : p));
          }
        }
      }
    }
    const membershipRequests = appState.membershipRequests.map((r) => {
      if (r.id !== decisionId) return r;
      if (decisionStatus === 'aprovada') {
        const nextStage = String(r.estagio_membro || r.estagioMembro || '').trim() || 'membro';
        return {
          ...r,
          status: decisionStatus,
          decisionNote,
          recusado_em: refusedIso,
          estagio_membro: nextStage,
          estagioMembro: normalizeStageOptionValue(nextStage),
        };
      }
      return { ...r, status: decisionStatus, decisionNote, recusado_em: refusedIso };
    });
    persist({ ...appState, membershipRequests, emailPermissions: nextEmailPermissions });
    const msg = decisionStatus === 'aprovada' ? 'Solicitação aprovada.' : 'Solicitação recusada.';
    closeModal();
    showToast(msg, 'success');
    renderApp();
    if (isRemoteUpdated) {
      await syncFromSupabase(true);
    }
    return;
  }

  if (form.id === 'form-cell' && ui.modal?.type === 'cell') {
    event.preventDefault();
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem editar células e líderes.', 'error');
      return;
    }
    const data = new FormData(form);
    const fields = {
      name: String(data.get('name') || '').trim(),
      sector: String(data.get('sector') || 'Azul'),
      neighborhood: String(data.get('neighborhood') || '').trim(),
      address: String(data.get('address') || '').trim(),
      schedule: String(data.get('schedule') || '').trim(),
      leaderName: String(data.get('leaderName') || '').trim(),
      leaderPhone: String(data.get('leaderPhone') || '').trim(),
      leaderInTraining: String(data.get('leaderInTraining') || '').trim(),
      fixedMembers: Math.max(1, Number(data.get('fixedMembers') || 1)),
    };

    let savedCell = null;
    if (ui.modal.id) {
      const cells = appState.cells.map((c) => {
        if (c.id === ui.modal.id) {
          savedCell = { ...c, ...fields };
          return savedCell;
        }
        return c;
      });
      if (ui.authUser && savedCell) {
        const remoteRes = await upsertCelula(savedCell);
        if (!remoteRes?.ok && !remoteRes?.offline) {
          showToast(remoteRes?.error || 'Erro ao atualizar célula no Supabase.', 'error');
          return;
        }
        if (remoteRes?.row) {
          savedCell = remoteRes.row;
        }
        persist({
          ...appState,
          cells: cells.map((c) => (c.id === ui.modal.id ? savedCell : c)),
        });
      } else {
        persist({ ...appState, cells });
      }
      showToast('Célula atualizada.', 'success');
    } else {
      const newCellDraft = {
        id: generateUuid(),
        ...fields,
        meetings: [],
      };
      if (ui.authUser) {
        const remoteRes = await upsertCelula(newCellDraft);
        if (!remoteRes?.ok && !remoteRes?.offline) {
          showToast(remoteRes?.error || 'Erro ao criar célula no Supabase.', 'error');
          return;
        }
        savedCell = remoteRes?.row || newCellDraft;
      } else {
        savedCell = newCellDraft;
      }
      persist({
        ...appState,
        cells: [
          ...appState.cells.filter((c) => !String(c?.id || '').trim().toLowerCase().startsWith('cel_')),
          savedCell,
        ],
      });
      showToast('Nova célula criada.', 'success');
    }
    closeModal();
    renderApp();
    return;
  }

  if (form.id === 'form-prayer') {
    event.preventDefault();
    const data = new FormData(form);
    const text = String(data.get('text') || '').trim();
    const author = String(data.get('author') || '').trim();
    if (!text || !ui.leaderCellId) return;
    const newPrayer = {
      id: generateId('or'),
      cellId: ui.leaderCellId,
      author: author || 'Pedido da célula',
      text,
      date: todayIso(),
      status: 'orando',
    };
    persist({
      ...appState,
      cellPrayerRequests: [newPrayer, ...(appState.cellPrayerRequests || [])],
    });
    showToast('Pedido de oração adicionado.', 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-cell-guide' && ui.modal?.type === 'publish-cell-guide') {
    event.preventDefault();
    if (!canManageLeadership()) {
      showToast('Apenas Pastores e Desenvolvedores podem publicar roteiros.', 'error');
      return;
    }
    const data = new FormData(form);
    const title = String(data.get('title') || '').trim();
    const weekDate = String(data.get('weekDate') || '').trim() || todayIso();
    const rawSector = String(data.get('targetSector') || '').trim();
    const targetSector = SECTORS.includes(rawSector) ? rawSector : null;

    if (!title) {
      showToast('Informe o título curto do roteiro.', 'error');
      return;
    }
    if (!pendingGuidePdfFile) {
      showToast('Selecione o arquivo PDF do roteiro.', 'error');
      return;
    }

    ui.modal.title = title;
    ui.modal.weekDate = weekDate;
    ui.modal.targetSector = targetSector || '';
    ui.modal.saving = true;
    renderModal();

    const guideId = generateId('rot');
    const year = weekDate.slice(0, 4) || String(new Date().getFullYear());
    let storagePath = `${year}/${guideId}.pdf`;
    const baseRole = getActiveScope().baseRole;

    if (ui.authUser) {
      const uploadRes = await uploadRoteiroCelulaPdf(pendingGuidePdfFile, weekDate, guideId, baseRole);
      if (!uploadRes.ok) {
        ui.modal.saving = false;
        renderModal();
        showToast(uploadRes.error || 'Não foi possível enviar o PDF para roteiros-celulas-pdf.', 'error');
        return;
      }
      storagePath = uploadRes.storagePath;
    }

    const newGuide = {
      id: guideId,
      title,
      weekDate,
      storagePath,
      targetSector,
      fileName: pendingGuidePdfFile.name || `${guideId}.pdf`,
      createdAt: new Date().toISOString(),
    };

    persist({
      ...appState,
      cellGuides: [newGuide, ...(appState.cellGuides || [])],
    });
    if (ui.authUser) {
      const saveRes = await upsertRoteiroCelula(newGuide, baseRole);
      notifyRemoteResult(saveRes);
      if (saveRes?.ok && saveRes.row?.id && saveRes.row.id !== newGuide.id) {
        const syncedGuide = {
          ...newGuide,
          id: String(saveRes.row.id),
          storagePath: saveRes.row.storage_path || newGuide.storagePath,
          createdAt: saveRes.row.created_at || newGuide.createdAt,
        };
        persist({
          ...appState,
          cellGuides: (appState.cellGuides || []).map((g) =>
            g.id === newGuide.id ? syncedGuide : g
          ),
        });
      }
    }
    closeModal();
    showToast('Roteiro da semana publicado.', 'success');
    renderApp();
    return;
  }

  if (form.id === 'form-carousel-media') {
    event.preventDefault();
    if (!isDeveloper()) {
      showToast('Apenas o perfil Desenvolvedor gerencia as mídias do carrossel.', 'error');
      return;
    }
    const data = new FormData(form);
    const mediaType = String(data.get('type') || 'imagem') === 'video' ? 'video' : 'imagem';
    const title = String(data.get('title') || '').trim();
    const subtitle = String(data.get('subtitle') || '').trim();
    const order = Math.max(1, Number(data.get('order') || 1));
    const active = Boolean(data.get('active'));
    const rawUrl = String(data.get('url') || '').trim();

    if (!title) {
      showToast('Informe um título curto para o slide.', 'error');
      return;
    }

    const existingId = ui.modal?.id || null;
    const existing = existingId
      ? (appState.carouselMedia || []).find((m) => m.id === existingId)
      : null;

    let finalUrl = rawUrl || existing?.url || '';
    let storagePath = existing?.storagePath || '';
    const oldStoragePath = existing?.storagePath || '';

    if (pendingCarouselFile) {
      if (!ui.authUser) {
        showToast('Entre autenticado como Desenvolvedor para enviar mídias a midias-ibve.', 'error');
        return;
      }
      const baseRole = getActiveScope().baseRole;
      const safeName = `carrossel-${Date.now()}-${String(pendingCarouselFile.name || 'midia').replace(/[^a-zA-Z0-9._-]+/g, '-')}`;
      showToast('Enviando mídia para midias-ibve...');
      const uploadRes = await uploadMidiaIbve(pendingCarouselFile, 'banners', safeName, baseRole);
      if (!uploadRes.ok || !uploadRes.publicUrl) {
        showToast(uploadRes.error || 'Falha ao enviar mídia para midias-ibve.', 'error');
        return;
      }
      finalUrl = uploadRes.publicUrl;
      storagePath = uploadRes.storagePath || '';
      if (oldStoragePath && oldStoragePath !== storagePath) {
        await removeMidiaIbve(oldStoragePath, baseRole);
      }
    } else if (rawUrl && existing?.storagePath && rawUrl !== existing.url) {
      storagePath = '';
    }

    if (!isSafeCarouselUrl(finalUrl)) {
      showToast('Envie um arquivo ou informe uma URL válida (https:// ou http://).', 'error');
      return;
    }

    const localItem = {
      id: existing?.id || generateId('car'),
      type: mediaType,
      title,
      subtitle,
      url: finalUrl,
      storagePath,
      order,
      active,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    const currentList = Array.isArray(appState.carouselMedia) ? appState.carouselMedia : [];
    const nextList = existing
      ? currentList.map((m) => (m.id === existing.id ? localItem : m))
      : [...currentList, localItem];
    nextList.sort((a, b) => Number(a.order || 0) - Number(b.order || 0));

    persist({ ...appState, carouselMedia: nextList });

    if (ui.authUser) {
      const saveRes = await upsertCarrosselMidia(localItem, getActiveScope().baseRole);
      notifyRemoteResult(saveRes);
      if (saveRes?.ok && saveRes.row?.id && String(saveRes.row.id) !== localItem.id) {
        const syncedItem = {
          ...localItem,
          id: String(saveRes.row.id),
          storagePath: saveRes.row.storage_path || localItem.storagePath,
          createdAt: saveRes.row.created_at || localItem.createdAt,
        };
        const patched = (appState.carouselMedia || [])
          .map((m) => (m.id === localItem.id ? syncedItem : m))
          .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
        persist({ ...appState, carouselMedia: patched });
      }
    }

    closeModal();
    showToast(existing ? 'Mídia do carrossel atualizada.' : 'Mídia adicionada ao carrossel.', 'success');
    renderApp();
    return;
  }
}

function applyAuthUser(user) {
  if (!user) {
    ui.authUser = null;
    ui.role = 'visitante';
    ui.sessionEmail = '';
    syncBodyDensity(ui.role);
    ui.tab = (TABS_BY_ROLE[ui.role] || TABS_BY_ROLE.visitante)[0].id;
    return;
  }
  const baseRole = normalizeRoleId(user.role_base);
  const statusAprovacao = getProfileApprovalStatus(user);
  const ativo = user.ativo !== false;
  const blocked = ativo === false || statusAprovacao === 'pendente' || statusAprovacao === 'recusado';
  const sector =
    !blocked && (baseRole === 'supervisor' || baseRole === 'lider') && SECTORS.includes(user.setor_designado)
      ? user.setor_designado
      : null;
  const cellId =
    !blocked && baseRole === 'lider' && user.celula_designada_id ? String(user.celula_designada_id) : null;
  ui.authUser = {
    id: user.id,
    user_id: user.user_id || user.id || null,
    nome: String(user.nome || '').trim(),
    email: user.email,
    role_base: baseRole,
    setor_designado: sector,
    celula_designada_id: cellId,
    ativo,
    status_aprovacao: statusAprovacao,
    createdAt: user.createdAt || '',
  };
  ui.sessionEmail = user.email;
  ui.role = blocked ? 'visitante' : baseRole;
  if (!blocked && sector) {
    ui.supervisorSector = sector;
    ui.cellSector = sector;
    const scoped = appState.cells.filter((c) => c.sector === sector);
    ui.leaderCellId = cellId || scoped[0]?.id || '';
  } else if (!blocked && cellId) {
    ui.leaderCellId = cellId;
  }
  syncBodyDensity(ui.role);
  ui.tab = (TABS_BY_ROLE[ui.role] || TABS_BY_ROLE.visitante)[0].id;
}

async function bootstrapSupabase() {
  if (loaderSafetyTimer) clearTimeout(loaderSafetyTimer);
  loaderSafetyTimer = setTimeout(() => hideLoadingOverlay(), LOADER_SAFETY_MS);

  let sessionRes = { ok: false, user: null };
  try {
    sessionRes = await getCurrentSupabaseSession();
  } catch {
    sessionRes = { ok: false, user: null };
  } finally {
    ui.authChecked = true;
  }
  if (sessionRes.accessDenied) {
    ui.authUser = null;
    ui.guestMode = false;
    ui.authError =
      sessionRes.error || 'Acesso não liberado. Perfil ausente ou inativo em perfis_acesso.';
    renderApp();
    showToast(ui.authError, 'error');
  } else if (sessionRes.user) {
    ui.authError = '';
    ui.guestMode = false;
    ui.approvalReady = null;
    applyAuthUser(sessionRes.user);
    renderApp();
    if (!isUserBlockedByApproval(sessionRes.user)) {
      stopApprovalWatcher();
      await syncFromSupabase(true);
      renderApp();
    } else {
      ensureApprovalWatcher(sessionRes.user);
      fetchCarrosselMidiasPublic()
        .then((carRes) => {
          if (carRes?.ok && Array.isArray(carRes.items)) {
            persist({ ...appState, carouselMedia: carRes.items });
            renderApp();
          }
        })
        .catch(() => {});
    }
  } else {
    renderApp();
    fetchCarrosselMidiasPublic()
      .then((res) => {
        if (res?.ok && Array.isArray(res.items)) {
          persist({ ...appState, carouselMedia: res.items });
          if (ui.guestMode) renderApp();
        }
      })
      .catch(() => {});
  }

  const elapsed = getNowMs() - loaderBootStartedAt;
  const remaining = Math.max(0, LOADER_DURATION_MS - elapsed);
  if (remaining > 0) {
    setTimeout(() => hideLoadingOverlay(), remaining);
  } else {
    hideLoadingOverlay();
  }

  await onSupabaseAuthChange(async (session) => {
    if (!session && ui.authUser) {
      stopApprovalWatcher();
      ui.guestMode = false;
      ui.approvalReady = null;
      ui.authError = '';
      applyAuthUser(null);
      renderApp();
    }
  });
}

/* Inicialização */
document.addEventListener('click', handleClick);
document.addEventListener('change', handleChange);
document.addEventListener('input', handleInput);
document.addEventListener('submit', handleSubmit);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (ui.modal) {
      closeModal();
    } else if (ui.membershipPopoverOpen || ui.cellPopoverOpen) {
      ui.membershipPopoverOpen = false;
      ui.cellPopoverOpen = false;
      renderApp();
    }
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('.cell-card-compact[data-action="open-cell-detail"]')) {
    e.preventDefault();
    e.target.click();
  }
});

window.addEventListener('online', async () => {
  if (!ui.authUser || isUserBlockedByApproval(ui.authUser)) {
    renderApp();
    return;
  }
  const pending = getOfflineQueueCount();
  if (pending > 0) {
    const res = await flushOfflineQueue();
    if (res.flushed > 0) {
      showToast(`Conexão restabelecida: ${res.flushed} alteração(ões) enviada(s).`, 'success');
    }
  }
  await syncFromSupabase(true);
  renderApp();
});

window.addEventListener('offline', () => {
  renderApp();
});

renderApp();
bootstrapSupabase();
