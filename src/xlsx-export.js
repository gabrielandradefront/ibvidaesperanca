// Exportação profissional de planilhas (.xlsx) do IBVE Sistema via ExcelJS (dynamic import)
// com identidade visual IBVE, fórmulas nativas, autoFilter, cabeçalhos congelados
// e gráficos embutidos em alta resolução (Canvas 2D -> PNG).

const PALETTE = {
  blue: 'FF1700B8',
  blueHex: '#1700B8',
  blueSoft: 'FFEEF0FF',
  blueBorder: 'FFB8BFF2',
  green: 'FF0EB81B',
  greenHex: '#0EB81B',
  greenText: 'FF0A6E12',
  greenSoft: 'FFE8F8E9',
  red: 'FFB81400',
  redHex: '#B81400',
  redText: 'FF8C0F00',
  redSoft: 'FFFDECEB',
  amberText: 'FF92400E',
  amberSoft: 'FFFEF3C7',
  zebra: 'FFF5F7FA',
  white: 'FFFFFFFF',
  border: 'FFD1D5DB',
  borderStrong: 'FF9CA3AF',
  textDark: 'FF111827',
  textMuted: 'FF4B5563',
  textLight: 'FFFFFFFF',
  surface: 'FFF9FAFB',
};

const FONT_NAME = 'Calibri';
const BRL_FORMAT = '"R$ "#,##0.00;-"R$ "#,##0.00;"R$ "0.00';
const DATE_FORMAT = 'dd/mm/yyyy';
const INT_FORMAT = '#,##0';
const PCT_FORMAT = '0.0%';

const THIN_BORDER = {
  top: { style: 'thin', color: { argb: PALETTE.border } },
  left: { style: 'thin', color: { argb: PALETTE.border } },
  bottom: { style: 'thin', color: { argb: PALETTE.border } },
  right: { style: 'thin', color: { argb: PALETTE.border } },
};

const TOTAL_BORDER = {
  top: { style: 'medium', color: { argb: PALETTE.blue } },
  left: { style: 'thin', color: { argb: PALETTE.border } },
  bottom: { style: 'double', color: { argb: PALETTE.blue } },
  right: { style: 'thin', color: { argb: PALETTE.border } },
};

async function loadExcelJS() {
  const mod = await import('exceljs');
  return mod?.default || mod;
}

function safeText(val, fallback = '') {
  if (val === null || val === undefined) return fallback;
  return String(val).replace(/\r?\n/g, ' ').trim();
}

function safeNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function parseIsoToExcelDate(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return null;
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    }
  }
  const brMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) {
    const d = Number(brMatch[1]);
    const m = Number(brMatch[2]);
    const y = Number(brMatch[3]);
    if (y >= 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    }
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 12, 0, 0));
  }
  return null;
}

function formatBRLCompact(value) {
  const n = safeNumber(value, 0);
  try {
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  } catch {
    return `R$ ${n.toFixed(2).replace('.', ',')}`;
  }
}

function formatShortNumber(value, isCurrency = false) {
  const n = safeNumber(value, 0);
  if (isCurrency) {
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
    if (abs >= 10_000) return `${sign}R$ ${(abs / 1_000).toFixed(0)}k`;
    return formatBRLCompact(n);
  }
  return Math.round(n).toLocaleString('pt-BR');
}

function truncateLabel(text, maxLen = 22) {
  const clean = safeText(text, '');
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1))}…`;
}

function colLetter(index1Based) {
  let num = index1Based;
  let str = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    str = String.fromCharCode(65 + rem) + str;
    num = Math.floor((num - 1) / 26);
  }
  return str;
}

function getValueDisplayLength(val, numFmt) {
  if (val === null || val === undefined || val === '') return 0;
  if (val instanceof Date) return 12;
  if (typeof val === 'object' && val !== null) {
    if ('result' in val && val.result !== undefined) {
      return getValueDisplayLength(val.result, numFmt);
    }
    if ('text' in val && val.text !== undefined) {
      return String(val.text).length;
    }
    if ('formula' in val) {
      return numFmt && numFmt.includes('R$') ? 15 : 10;
    }
    return 10;
  }
  if (typeof val === 'number') {
    if (numFmt && numFmt.includes('R$')) {
      return Math.max(14, formatBRLCompact(val).length + 2);
    }
    if (numFmt && numFmt.includes('%')) return 9;
    return String(Math.round(val)).length + 3;
  }
  return String(val).length;
}

function autoFitColumns(ws, { minWidth = 10, maxWidth = 46, startRow = 1, endRow = null, extraPadding = 3, fixedWidths = {} } = {}) {
  const lastRow = endRow || ws.rowCount;
  const colCount = ws.columnCount || 1;
  for (let c = 1; c <= colCount; c += 1) {
    if (fixedWidths[c]) {
      ws.getColumn(c).width = fixedWidths[c];
      continue;
    }
    let maxLen = 0;
    for (let r = startRow; r <= lastRow; r += 1) {
      const row = ws.getRow(r);
      const cell = row.getCell(c);
      if (cell.isMerged && cell.master !== cell) continue;
      const len = getValueDisplayLength(cell.value, cell.numFmt);
      if (len > maxLen) maxLen = len;
    }
    const width = Math.min(maxWidth, Math.max(minWidth, maxLen + extraPadding));
    ws.getColumn(c).width = width;
  }
}

function triggerXlsxDownload(buffer, fileName) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// =========================================================================
// Gráficos em alta resolução (Canvas 2D puro -> PNG base64)
// =========================================================================

function createHighDpiCanvas(logicalWidth, logicalHeight) {
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalWidth * dpr);
  canvas.height = Math.round(logicalHeight * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  return { canvas, ctx, width: logicalWidth, height: logicalHeight };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawChartFrame(ctx, width, height, title, subtitle) {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#D1D5DB';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 0.5, 0.5, width - 1, height - 1, 8);
  ctx.stroke();

  // Faixa superior discreta IBVE
  ctx.fillStyle = PALETTE.blueHex;
  drawRoundedRect(ctx, 0, 0, width, 5, 4);
  ctx.fill();

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 14px Calibri, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 18, 16);

  if (subtitle) {
    ctx.fillStyle = '#6B7280';
    ctx.font = '11px Calibri, Arial, sans-serif';
    ctx.fillText(subtitle, 18, 35);
  }
}

function renderVerticalBarChartPng({
  title,
  subtitle = '',
  bars = [],
  isCurrency = false,
  width = 540,
  height = 310,
}) {
  if (typeof document === 'undefined') return null;
  const setup = createHighDpiCanvas(width, height);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  drawChartFrame(ctx, width, height, title, subtitle);

  const safeBars = bars.map((b) => ({
    label: safeText(b.label, '—'),
    value: Math.max(0, safeNumber(b.value, 0)),
    rawValue: safeNumber(b.value, 0),
    color: b.color || PALETTE.blueHex,
  }));

  const maxVal = Math.max(1, ...safeBars.map((b) => b.value));
  const chartLeft = isCurrency ? 78 : 48;
  const chartRight = width - 22;
  const chartTop = subtitle ? 68 : 54;
  const chartBottom = height - 48;
  const plotW = Math.max(100, chartRight - chartLeft);
  const plotH = Math.max(80, chartBottom - chartTop);

  // Linhas de grade horizontais
  const steps = 4;
  ctx.font = '10px Calibri, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= steps; i += 1) {
    const ratio = i / steps;
    const y = chartBottom - ratio * plotH;
    ctx.strokeStyle = i === 0 ? '#9CA3AF' : '#E5E7EB';
    ctx.lineWidth = i === 0 ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(chartLeft, y);
    ctx.lineTo(chartRight, y);
    ctx.stroke();

    const tickVal = maxVal * ratio;
    ctx.fillStyle = '#6B7280';
    ctx.fillText(formatShortNumber(tickVal, isCurrency), chartLeft - 8, y);
  }

  if (safeBars.length === 0) {
    ctx.fillStyle = '#6B7280';
    ctx.font = '12px Calibri, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Sem dados para exibir no período.', chartLeft + plotW / 2, chartTop + plotH / 2);
    return canvas.toDataURL('image/png');
  }

  const slotW = plotW / safeBars.length;
  const barW = Math.min(76, Math.max(18, slotW * 0.54));

  safeBars.forEach((bar, idx) => {
    const cx = chartLeft + slotW * idx + slotW / 2;
    const barH = Math.max(bar.value > 0 ? 4 : 0, (bar.value / maxVal) * (plotH - 18));
    const x = cx - barW / 2;
    const y = chartBottom - barH;

    if (barH > 0) {
      ctx.fillStyle = bar.color;
      drawRoundedRect(ctx, x, y, barW, barH, 5);
      ctx.fill();
    }

    // Valor acima da barra
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 11px Calibri, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(
      isCurrency ? formatBRLCompact(bar.rawValue) : formatShortNumber(bar.rawValue, false),
      cx,
      Math.max(chartTop + 12, y - 5)
    );

    // Rótulo no eixo X
    ctx.fillStyle = '#374151';
    ctx.font = '11px Calibri, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const maxChars = Math.max(8, Math.floor(slotW / 6.5));
    ctx.fillText(truncateLabel(bar.label, maxChars), cx, chartBottom + 8);
  });

  return canvas.toDataURL('image/png');
}

function renderHorizontalBarChartPng({
  title,
  subtitle = '',
  items = [],
  isCurrency = false,
  width = 580,
  height = 310,
}) {
  if (typeof document === 'undefined') return null;
  const safeItems = items.map((item) => ({
    label: safeText(item.label, '—'),
    value: Math.max(0, safeNumber(item.value, 0)),
    secondary: safeText(item.secondary, ''),
    color: item.color || PALETTE.blueHex,
  }));

  const dynamicHeight = Math.max(height, 76 + safeItems.length * 28 + 20);
  const setup = createHighDpiCanvas(width, dynamicHeight);
  if (!setup) return null;
  const { canvas, ctx } = setup;

  drawChartFrame(ctx, width, dynamicHeight, title, subtitle);

  const labelAreaW = 158;
  const valueAreaW = isCurrency ? 118 : 66;
  const barLeft = labelAreaW + 10;
  const barRight = width - valueAreaW - 14;
  const plotW = Math.max(80, barRight - barLeft);
  const startY = subtitle ? 64 : 50;
  const availH = dynamicHeight - startY - 18;
  const rowH = safeItems.length > 0 ? Math.min(34, availH / safeItems.length) : 28;
  const barH = Math.max(12, Math.min(18, rowH * 0.58));
  const maxVal = Math.max(1, ...safeItems.map((i) => i.value));

  if (safeItems.length === 0) {
    ctx.fillStyle = '#6B7280';
    ctx.font = '12px Calibri, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Sem registros para exibir.', width / 2, dynamicHeight / 2 + 10);
    return { dataUrl: canvas.toDataURL('image/png'), width, height: dynamicHeight };
  }

  // Trilhos verticais discretos
  ctx.strokeStyle = '#E5E7EB';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const x = barLeft + (plotW * i) / 4;
    ctx.beginPath();
    ctx.moveTo(x, startY);
    ctx.lineTo(x, startY + safeItems.length * rowH - 6);
    ctx.stroke();
  }

  safeItems.forEach((item, idx) => {
    const rowY = startY + idx * rowH;
    const midY = rowY + rowH / 2 - 2;
    const w = item.value > 0 ? Math.max(4, (item.value / maxVal) * plotW) : 0;

    // Rótulo à esquerda
    ctx.fillStyle = '#1F2937';
    ctx.font = '11px Calibri, Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateLabel(item.label, 22), barLeft - 10, midY);

    // Fundo da barra
    ctx.fillStyle = '#F3F4F6';
    drawRoundedRect(ctx, barLeft, midY - barH / 2, plotW, barH, 4);
    ctx.fill();

    // Barra preenchida
    if (w > 0) {
      ctx.fillStyle = item.color;
      drawRoundedRect(ctx, barLeft, midY - barH / 2, w, barH, 4);
      ctx.fill();
    }

    // Valor à direita
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 10.5px Calibri, Arial, sans-serif';
    ctx.textAlign = 'left';
    const valStr = isCurrency ? formatBRLCompact(item.value) : formatShortNumber(item.value, false);
    const fullStr = item.secondary ? `${valStr} (${item.secondary})` : valStr;
    ctx.fillText(fullStr, barRight + 8, midY);
  });

  return { dataUrl: canvas.toDataURL('image/png'), width, height: dynamicHeight };
}

// =========================================================================
// Helpers de estilização ExcelJS
// =========================================================================

function styleBanner(ws, endColLetter, title, subtitle, metaLine) {
  ws.mergeCells(`A1:${endColLetter}1`);
  const c1 = ws.getCell('A1');
  c1.value = title;
  c1.font = { name: FONT_NAME, size: 16, bold: true, color: { argb: PALETTE.textLight } };
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blue } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 34;

  ws.mergeCells(`A2:${endColLetter}2`);
  const c2 = ws.getCell('A2');
  c2.value = subtitle;
  c2.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: PALETTE.blue } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
  c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  c2.border = { bottom: { style: 'thin', color: { argb: PALETTE.blueBorder } } };
  ws.getRow(2).height = 22;

  if (metaLine) {
    ws.mergeCells(`A3:${endColLetter}3`);
    const c3 = ws.getCell('A3');
    c3.value = metaLine;
    c3.font = { name: FONT_NAME, size: 9.5, italic: true, color: { argb: PALETTE.textMuted } };
    c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.surface } };
    c3.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    c3.border = { bottom: { style: 'thin', color: { argb: PALETTE.border } } };
    ws.getRow(3).height = 19;
  }
}

function styleKpiCard(ws, rowTop, colStart, colEnd, { label, value, numFmt = null, accentArgb = PALETTE.blue, bgArgb = PALETTE.blueSoft, textArgb = PALETTE.blue }) {
  const sCol = colLetter(colStart);
  const eCol = colLetter(colEnd);
  ws.mergeCells(`${sCol}${rowTop}:${eCol}${rowTop}`);
  ws.mergeCells(`${sCol}${rowTop + 1}:${eCol}${rowTop + 1}`);

  const labelCell = ws.getCell(`${sCol}${rowTop}`);
  labelCell.value = label;
  labelCell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: PALETTE.textMuted } };
  labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
  labelCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const valCell = ws.getCell(`${sCol}${rowTop + 1}`);
  valCell.value = value;
  valCell.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: textArgb } };
  valCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
  valCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  if (numFmt) valCell.numFmt = numFmt;

  for (let c = colStart; c <= colEnd; c += 1) {
    const topCell = ws.getRow(rowTop).getCell(c);
    const botCell = ws.getRow(rowTop + 1).getCell(c);
    topCell.border = {
      top: { style: 'medium', color: { argb: accentArgb } },
      left: c === colStart ? { style: 'thin', color: { argb: PALETTE.border } } : undefined,
      right: c === colEnd ? { style: 'thin', color: { argb: PALETTE.border } } : undefined,
    };
    botCell.border = {
      bottom: { style: 'thin', color: { argb: PALETTE.border } },
      left: c === colStart ? { style: 'thin', color: { argb: PALETTE.border } } : undefined,
      right: c === colEnd ? { style: 'thin', color: { argb: PALETTE.border } } : undefined,
    };
  }
}

function styleTableHeaderRow(ws, rowNum, colCount, height = 24) {
  const row = ws.getRow(rowNum);
  row.height = height;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { name: FONT_NAME, size: 10.5, bold: true, color: { argb: PALETTE.textLight } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blue } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = THIN_BORDER;
  }
}

function styleSectionTitle(ws, rowNum, endColLetter, text) {
  ws.mergeCells(`A${rowNum}:${endColLetter}${rowNum}`);
  const cell = ws.getCell(`A${rowNum}`);
  cell.value = text;
  cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: PALETTE.blue } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  cell.border = {
    top: { style: 'thin', color: { argb: PALETTE.blueBorder } },
    bottom: { style: 'thin', color: { argb: PALETTE.blueBorder } },
    left: { style: 'medium', color: { argb: PALETTE.blue } },
    right: { style: 'thin', color: { argb: PALETTE.blueBorder } },
  };
  ws.getRow(rowNum).height = 22;
}

function applyZebraAndBorders(row, colCount, isAlt) {
  row.height = 20;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { name: FONT_NAME, size: 10, color: { argb: PALETTE.textDark } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isAlt ? PALETTE.zebra : PALETTE.white },
    };
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  }
}

function applyStatusBadgeStyle(cell, kind) {
  if (kind === 'positive') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.greenSoft } };
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.greenText } };
  } else if (kind === 'negative') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.redSoft } };
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.redText } };
  } else if (kind === 'warning') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.amberSoft } };
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.amberText } };
  }
}

function configurePrintLayout(ws, orientation = 'landscape') {
  ws.pageSetup = {
    orientation,
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25 },
  };
}

// =========================================================================
// 1. Exportação FINANCEIRO (.xlsx com 2 abas + fórmulas + gráficos)
// =========================================================================

export async function exportFinanceWorkbook({
  transactions = [],
  periodLabel = 'Todos os períodos',
  filterSummary = 'Todos os tipos · Todos os centros de custo',
  costCenterOptions = [],
  fileName = 'ibve-financeiro.xlsx',
}) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'IBVE Sistema';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  const sortedTxs = [...(transactions || [])].sort((a, b) =>
    String(b?.date || '').localeCompare(String(a?.date || ''))
  );

  // Normaliza centros de custo (preservando históricos como 'Jovens / Ministérios')
  const defaultCenter = costCenterOptions[0] || 'Geral (Caixa Livre)';
  const centerOrder = [...costCenterOptions];
  for (const tx of sortedTxs) {
    const rawCc = safeText(tx?.centroCusto ?? tx?.centro_custo, '') || defaultCenter;
    if (!centerOrder.includes(rawCc)) centerOrder.push(rawCc);
  }

  // Normaliza formas de pagamento
  const paymentOrder = [];
  for (const tx of sortedTxs) {
    const pm = safeText(tx?.paymentMethod ?? tx?.forma_pagamento, '') || 'Não informado';
    if (!paymentOrder.includes(pm)) paymentOrder.push(pm);
  }
  if (paymentOrder.length === 0) paymentOrder.push('Não informado');

  // Calcula totais em JS para gráficos e valores em cache das fórmulas
  let totalIncome = 0;
  let totalExpense = 0;
  const centerAgg = new Map(centerOrder.map((cc) => [cc, { income: 0, expense: 0, count: 0 }]));
  const paymentAgg = new Map(paymentOrder.map((pm) => [pm, { income: 0, expense: 0, count: 0 }]));

  for (const tx of sortedTxs) {
    const isIncome = tx?.type === 'entrada';
    const amt = Math.max(0, safeNumber(tx?.amount, 0));
    const cc = safeText(tx?.centroCusto ?? tx?.centro_custo, '') || defaultCenter;
    const pm = safeText(tx?.paymentMethod ?? tx?.forma_pagamento, '') || 'Não informado';

    if (isIncome) totalIncome += amt;
    else totalExpense += amt;

    const cBucket = centerAgg.get(cc) || { income: 0, expense: 0, count: 0 };
    if (isIncome) cBucket.income += amt;
    else cBucket.expense += amt;
    cBucket.count += 1;
    centerAgg.set(cc, cBucket);

    const pBucket = paymentAgg.get(pm) || { income: 0, expense: 0, count: 0 };
    if (isIncome) pBucket.income += amt;
    else pBucket.expense += amt;
    pBucket.count += 1;
    paymentAgg.set(pm, pBucket);
  }
  const netBalance = totalIncome - totalExpense;
  const totalMov = totalIncome + totalExpense;

  // Abas na ordem executiva
  const wsSummary = wb.addWorksheet('Resumo Executivo', {
    views: [{ state: 'frozen', ySplit: 3, showGridLines: true }],
    properties: { tabColor: { argb: PALETTE.blue } },
  });
  const wsTx = wb.addWorksheet('Lançamentos', {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: true }],
    properties: { tabColor: { argb: PALETTE.green } },
  });
  configurePrintLayout(wsSummary, 'landscape');
  configurePrintLayout(wsTx, 'landscape');

  // --- ABA 2: Lançamentos ---
  const txHeaders = [
    'Data',
    'Tipo',
    'Natureza',
    'Centro de Custo',
    'Categoria / Fonte',
    'Forma de Pagamento',
    'Valor (R$)',
    'Descrição',
    'Comprovante',
  ];
  wsTx.addRow(txHeaders);
  styleTableHeaderRow(wsTx, 1, txHeaders.length, 26);

  const txDataStartRow = 2;
  sortedTxs.forEach((tx, idx) => {
    const isIncome = tx?.type === 'entrada';
    const amt = Math.max(0, safeNumber(tx?.amount, 0));
    const signedAmt = isIncome ? amt : -amt;
    const cc = safeText(tx?.centroCusto ?? tx?.centro_custo, '') || defaultCenter;
    const pm = safeText(tx?.paymentMethod ?? tx?.forma_pagamento, '') || 'Não informado';
    const nature = isIncome
      ? '—'
      : tx?.costType === 'fixo'
        ? 'Gasto fixo'
        : 'Gasto flexível';
    const receiptUrl = safeText(tx?.comprovanteUrl ?? tx?.comprovante_url, '');
    const receiptText = receiptUrl
      ? receiptUrl
      : tx?.receipt?.fileName
        ? safeText(tx.receipt.fileName)
        : tx?.receipt?.storagePath
          ? 'PDF anexado'
          : 'Sem comprovante';

    const row = wsTx.addRow([
      parseIsoToExcelDate(tx?.date) || '',
      isIncome ? 'Entrada' : 'Saída',
      nature,
      cc,
      safeText(tx?.category, 'Sem categoria'),
      pm,
      signedAmt,
      safeText(tx?.description, ''),
      receiptText,
    ]);

    applyZebraAndBorders(row, txHeaders.length, idx % 2 === 1);

    const dateCell = row.getCell(1);
    dateCell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (dateCell.value instanceof Date) dateCell.numFmt = DATE_FORMAT;

    const typeCell = row.getCell(2);
    typeCell.alignment = { vertical: 'middle', horizontal: 'center' };
    applyStatusBadgeStyle(typeCell, isIncome ? 'positive' : 'negative');

    row.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };

    const amtCell = row.getCell(7);
    amtCell.numFmt = BRL_FORMAT;
    amtCell.alignment = { vertical: 'middle', horizontal: 'right' };
    amtCell.font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: isIncome ? PALETTE.greenText : PALETTE.redText },
    };

    const recCell = row.getCell(9);
    if (receiptUrl && /^https?:\/\//i.test(receiptUrl)) {
      recCell.value = { text: 'Abrir link', hyperlink: receiptUrl };
      recCell.font = { name: FONT_NAME, size: 10, underline: true, color: { argb: PALETTE.blue } };
      recCell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  });

  const txDataEndRow = Math.max(txDataStartRow, txDataStartRow + sortedTxs.length - 1);
  if (sortedTxs.length === 0) {
    const emptyRow = wsTx.addRow(['', '', '', '', 'Nenhum lançamento no período filtrado', '', 0, '', '']);
    applyZebraAndBorders(emptyRow, txHeaders.length, false);
    emptyRow.getCell(5).font = { name: FONT_NAME, size: 10, italic: true, color: { argb: PALETTE.textMuted } };
    emptyRow.getCell(7).numFmt = BRL_FORMAT;
  }

  wsTx.autoFilter = `A1:I${txDataEndRow}`;

  // Linha de totais com SUBTOTAL (compatível com filtros) e detalhe Entradas/Saídas via SUMIF
  const totalRowNum = txDataEndRow + 1;
  const totalRow = wsTx.addRow([
    '',
    'TOTAL',
    `${sortedTxs.length} reg.`,
    '',
    '',
    'Saldo Líquido (filtro):',
    { formula: `SUBTOTAL(9,G${txDataStartRow}:G${txDataEndRow})`, result: netBalance },
    '',
    '',
  ]);
  totalRow.height = 24;
  for (let c = 1; c <= txHeaders.length; c += 1) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
    cell.border = TOTAL_BORDER;
    cell.font = { name: FONT_NAME, size: 10.5, bold: true, color: { argb: PALETTE.textDark } };
    cell.alignment = { vertical: 'middle', horizontal: c === 7 ? 'right' : c === 6 ? 'right' : 'center' };
  }
  const totalAmtCell = totalRow.getCell(7);
  totalAmtCell.numFmt = BRL_FORMAT;
  totalAmtCell.font = {
    name: FONT_NAME,
    size: 11,
    bold: true,
    color: { argb: netBalance >= 0 ? PALETTE.greenText : PALETTE.redText },
  };

  const inSumRow = wsTx.addRow([
    '',
    '',
    '',
    '',
    '',
    'Total Entradas:',
    { formula: `SUMIF(B${txDataStartRow}:B${txDataEndRow},"Entrada",G${txDataStartRow}:G${txDataEndRow})`, result: totalIncome },
    '',
    '',
  ]);
  inSumRow.height = 20;
  inSumRow.getCell(6).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.greenText } };
  inSumRow.getCell(6).alignment = { vertical: 'middle', horizontal: 'right' };
  inSumRow.getCell(7).numFmt = BRL_FORMAT;
  applyStatusBadgeStyle(inSumRow.getCell(7), 'positive');
  inSumRow.getCell(7).alignment = { vertical: 'middle', horizontal: 'right' };
  inSumRow.getCell(7).border = THIN_BORDER;

  const outSumRow = wsTx.addRow([
    '',
    '',
    '',
    '',
    '',
    'Total Saídas:',
    { formula: `SUMIF(B${txDataStartRow}:B${txDataEndRow},"Saída",G${txDataStartRow}:G${txDataEndRow})`, result: -totalExpense },
    '',
    '',
  ]);
  outSumRow.height = 20;
  outSumRow.getCell(6).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.redText } };
  outSumRow.getCell(6).alignment = { vertical: 'middle', horizontal: 'right' };
  outSumRow.getCell(7).numFmt = BRL_FORMAT;
  applyStatusBadgeStyle(outSumRow.getCell(7), 'negative');
  outSumRow.getCell(7).alignment = { vertical: 'middle', horizontal: 'right' };
  outSumRow.getCell(7).border = THIN_BORDER;

  autoFitColumns(wsTx, {
    minWidth: 12,
    maxWidth: 44,
    startRow: 1,
    endRow: outSumRow.number,
    extraPadding: 3,
    fixedWidths: { 1: 13, 2: 12, 3: 15, 7: 17, 9: 18 },
  });

  // --- ABA 1: Resumo Executivo ---
  const genDateStr = new Date().toLocaleDateString('pt-BR');
  styleBanner(
    wsSummary,
    'G',
    'Igreja Batista Vida e Esperança (IBVE)',
    `Relatório Financeiro — Resumo Executivo · ${periodLabel}`,
    `Filtros: ${filterSummary}   |   Gerado em: ${genDateStr}   |   Registros exportados: ${sortedTxs.length}`
  );

  wsSummary.getRow(4).height = 10;
  wsSummary.getRow(5).height = 18;
  wsSummary.getRow(6).height = 30;

  // Fórmulas de KPI referenciando a aba Lançamentos
  const rangeTipo = `'Lançamentos'!$B$${txDataStartRow}:$B$${txDataEndRow}`;
  const rangeCentro = `'Lançamentos'!$D$${txDataStartRow}:$D$${txDataEndRow}`;
  const rangePagto = `'Lançamentos'!$F$${txDataStartRow}:$F$${txDataEndRow}`;
  const rangeValor = `'Lançamentos'!$G$${txDataStartRow}:$G$${txDataEndRow}`;

  styleKpiCard(wsSummary, 5, 1, 2, {
    label: 'TOTAL DE ENTRADAS',
    value: { formula: `SUMIF(${rangeTipo},"Entrada",${rangeValor})`, result: totalIncome },
    numFmt: BRL_FORMAT,
    accentArgb: PALETTE.green,
    bgArgb: PALETTE.greenSoft,
    textArgb: PALETTE.greenText,
  });
  styleKpiCard(wsSummary, 5, 3, 4, {
    label: 'TOTAL DE SAÍDAS',
    value: { formula: `ABS(SUMIF(${rangeTipo},"Saída",${rangeValor}))`, result: totalExpense },
    numFmt: BRL_FORMAT,
    accentArgb: PALETTE.red,
    bgArgb: PALETTE.redSoft,
    textArgb: PALETTE.redText,
  });
  styleKpiCard(wsSummary, 5, 5, 7, {
    label: 'SALDO DO PERÍODO',
    value: { formula: 'A6-C6', result: netBalance },
    numFmt: BRL_FORMAT,
    accentArgb: netBalance >= 0 ? PALETTE.green : PALETTE.red,
    bgArgb: netBalance >= 0 ? PALETTE.greenSoft : PALETTE.redSoft,
    textArgb: netBalance >= 0 ? PALETTE.greenText : PALETTE.redText,
  });

  wsSummary.getRow(7).height = 12;

  // Tabela 1: Resumo por Centro de Custo
  styleSectionTitle(wsSummary, 8, 'F', 'Resumo por Centro de Custo');
  const ccHeaderRow = 9;
  wsSummary.getRow(ccHeaderRow).values = [
    'Centro de Custo',
    'Entradas',
    'Saídas',
    'Saldo',
    'Qtd.',
    '% Mov.',
  ];
  styleTableHeaderRow(wsSummary, ccHeaderRow, 6, 23);

  const ccStartRow = ccHeaderRow + 1;
  centerOrder.forEach((cc, idx) => {
    const rNum = ccStartRow + idx;
    const agg = centerAgg.get(cc) || { income: 0, expense: 0, count: 0 };
    const bal = agg.income - agg.expense;
    const share = totalMov > 0 ? (agg.income + agg.expense) / totalMov : 0;
    const row = wsSummary.getRow(rNum);
    row.values = [
      cc,
      { formula: `SUMIFS(${rangeValor},${rangeCentro},A${rNum},${rangeTipo},"Entrada")`, result: agg.income },
      { formula: `ABS(SUMIFS(${rangeValor},${rangeCentro},A${rNum},${rangeTipo},"Saída"))`, result: agg.expense },
      { formula: `B${rNum}-C${rNum}`, result: bal },
      { formula: `COUNTIF(${rangeCentro},A${rNum})`, result: agg.count },
      {
        formula: totalMov > 0 ? `(B${rNum}+C${rNum})/SUM($B$${ccStartRow}:$C$${ccStartRow + centerOrder.length - 1})` : '0',
        result: share,
      },
    ];
    applyZebraAndBorders(row, 6, idx % 2 === 1);
    row.getCell(2).numFmt = BRL_FORMAT;
    row.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' };
    row.getCell(3).numFmt = BRL_FORMAT;
    row.getCell(3).alignment = { vertical: 'middle', horizontal: 'right' };
    row.getCell(4).numFmt = BRL_FORMAT;
    row.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
    row.getCell(4).font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: bal > 0 ? PALETTE.greenText : bal < 0 ? PALETTE.redText : PALETTE.textDark },
    };
    row.getCell(5).numFmt = INT_FORMAT;
    row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(6).numFmt = PCT_FORMAT;
    row.getCell(6).alignment = { vertical: 'middle', horizontal: 'right' };
  });

  const ccEndRow = ccStartRow + centerOrder.length - 1;
  const ccTotalRowNum = ccEndRow + 1;
  const ccTotalRow = wsSummary.getRow(ccTotalRowNum);
  ccTotalRow.values = [
    'TOTAL',
    { formula: `SUM(B${ccStartRow}:B${ccEndRow})`, result: totalIncome },
    { formula: `SUM(C${ccStartRow}:C${ccEndRow})`, result: totalExpense },
    { formula: `SUM(D${ccStartRow}:D${ccEndRow})`, result: netBalance },
    { formula: `SUM(E${ccStartRow}:E${ccEndRow})`, result: sortedTxs.length },
    { formula: `SUM(F${ccStartRow}:F${ccEndRow})`, result: totalMov > 0 ? 1 : 0 },
  ];
  ccTotalRow.height = 22;
  for (let c = 1; c <= 6; c += 1) {
    const cell = ccTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
    cell.border = TOTAL_BORDER;
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.textDark } };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : c === 5 ? 'center' : 'right' };
  }
  ccTotalRow.getCell(2).numFmt = BRL_FORMAT;
  ccTotalRow.getCell(3).numFmt = BRL_FORMAT;
  ccTotalRow.getCell(4).numFmt = BRL_FORMAT;
  ccTotalRow.getCell(5).numFmt = INT_FORMAT;
  ccTotalRow.getCell(6).numFmt = PCT_FORMAT;

  // Tabela 2: Resumo por Forma de Pagamento
  const pmTitleRow = ccTotalRowNum + 2;
  styleSectionTitle(wsSummary, pmTitleRow, 'F', 'Resumo por Forma de Pagamento');
  const pmHeaderRow = pmTitleRow + 1;
  wsSummary.getRow(pmHeaderRow).values = [
    'Forma de Pagamento',
    'Entradas',
    'Saídas',
    'Saldo',
    'Qtd.',
    '% Mov.',
  ];
  styleTableHeaderRow(wsSummary, pmHeaderRow, 6, 23);

  const pmStartRow = pmHeaderRow + 1;
  paymentOrder.forEach((pm, idx) => {
    const rNum = pmStartRow + idx;
    const agg = paymentAgg.get(pm) || { income: 0, expense: 0, count: 0 };
    const bal = agg.income - agg.expense;
    const share = totalMov > 0 ? (agg.income + agg.expense) / totalMov : 0;
    const row = wsSummary.getRow(rNum);
    row.values = [
      pm,
      { formula: `SUMIFS(${rangeValor},${rangePagto},A${rNum},${rangeTipo},"Entrada")`, result: agg.income },
      { formula: `ABS(SUMIFS(${rangeValor},${rangePagto},A${rNum},${rangeTipo},"Saída"))`, result: agg.expense },
      { formula: `B${rNum}-C${rNum}`, result: bal },
      { formula: `COUNTIF(${rangePagto},A${rNum})`, result: agg.count },
      {
        formula: totalMov > 0 ? `(B${rNum}+C${rNum})/SUM($B$${pmStartRow}:$C$${pmStartRow + paymentOrder.length - 1})` : '0',
        result: share,
      },
    ];
    applyZebraAndBorders(row, 6, idx % 2 === 1);
    row.getCell(2).numFmt = BRL_FORMAT;
    row.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' };
    row.getCell(3).numFmt = BRL_FORMAT;
    row.getCell(3).alignment = { vertical: 'middle', horizontal: 'right' };
    row.getCell(4).numFmt = BRL_FORMAT;
    row.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
    row.getCell(4).font = {
      name: FONT_NAME,
      size: 10,
      bold: true,
      color: { argb: bal > 0 ? PALETTE.greenText : bal < 0 ? PALETTE.redText : PALETTE.textDark },
    };
    row.getCell(5).numFmt = INT_FORMAT;
    row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(6).numFmt = PCT_FORMAT;
    row.getCell(6).alignment = { vertical: 'middle', horizontal: 'right' };
  });

  const pmEndRow = pmStartRow + paymentOrder.length - 1;
  const pmTotalRowNum = pmEndRow + 1;
  const pmTotalRow = wsSummary.getRow(pmTotalRowNum);
  pmTotalRow.values = [
    'TOTAL',
    { formula: `SUM(B${pmStartRow}:B${pmEndRow})`, result: totalIncome },
    { formula: `SUM(C${pmStartRow}:C${pmEndRow})`, result: totalExpense },
    { formula: `SUM(D${pmStartRow}:D${pmEndRow})`, result: netBalance },
    { formula: `SUM(E${pmStartRow}:E${pmEndRow})`, result: sortedTxs.length },
    { formula: `SUM(F${pmStartRow}:F${pmEndRow})`, result: totalMov > 0 ? 1 : 0 },
  ];
  pmTotalRow.height = 22;
  for (let c = 1; c <= 6; c += 1) {
    const cell = pmTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
    cell.border = TOTAL_BORDER;
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.textDark } };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : c === 5 ? 'center' : 'right' };
  }
  pmTotalRow.getCell(2).numFmt = BRL_FORMAT;
  pmTotalRow.getCell(3).numFmt = BRL_FORMAT;
  pmTotalRow.getCell(4).numFmt = BRL_FORMAT;
  pmTotalRow.getCell(5).numFmt = INT_FORMAT;
  pmTotalRow.getCell(6).numFmt = PCT_FORMAT;

  // Largura equilibrada das colunas no Resumo Executivo (com espaço limpo para gráficos abaixo)
  wsSummary.getColumn(1).width = 27;
  wsSummary.getColumn(2).width = 18;
  wsSummary.getColumn(3).width = 18;
  wsSummary.getColumn(4).width = 18;
  wsSummary.getColumn(5).width = 10;
  wsSummary.getColumn(6).width = 12;
  wsSummary.getColumn(7).width = 18;

  // Gráficos em alta resolução abaixo das tabelas (sem sobrepor células!)
  const chartAnchorRow = pmTotalRowNum + 2;
  const barChartPng = renderVerticalBarChartPng({
    title: 'Entradas vs. Saídas',
    subtitle: periodLabel,
    isCurrency: true,
    width: 460,
    height: 300,
    bars: [
      { label: 'Entradas', value: totalIncome, color: PALETTE.greenHex },
      { label: 'Saídas', value: totalExpense, color: PALETTE.redHex },
      {
        label: netBalance >= 0 ? 'Saldo (+)' : 'Saldo (-)',
        value: Math.abs(netBalance),
        color: netBalance >= 0 ? PALETTE.blueHex : PALETTE.redHex,
      },
    ],
  });

  const ccChartItems = centerOrder.map((cc) => {
    const agg = centerAgg.get(cc) || { income: 0, expense: 0 };
    const mov = agg.income + agg.expense;
    const pct = totalMov > 0 ? `${((mov / totalMov) * 100).toFixed(0)}%` : '0%';
    return {
      label: cc,
      value: mov,
      secondary: pct,
      color: agg.income >= agg.expense ? PALETTE.blueHex : PALETTE.redHex,
    };
  });
  const ccChartResult = renderHorizontalBarChartPng({
    title: 'Movimentação por Centro de Custo',
    subtitle: 'Entradas + Saídas acumuladas no período',
    isCurrency: true,
    width: 560,
    height: 300,
    items: ccChartItems,
  });

  if (barChartPng) {
    const imgId = wb.addImage({ base64: barChartPng, extension: 'png' });
    wsSummary.addImage(imgId, {
      tl: { col: 0, row: chartAnchorRow - 1 },
      ext: { width: 460, height: 300 },
    });
  }
  if (ccChartResult?.dataUrl) {
    const imgId = wb.addImage({ base64: ccChartResult.dataUrl, extension: 'png' });
    wsSummary.addImage(imgId, {
      tl: { col: 3.1, row: chartAnchorRow - 1 },
      ext: { width: ccChartResult.width, height: ccChartResult.height },
    });
  }

  // Reserva altura visual abaixo para impressão limpa
  const reservedRows = Math.ceil(((ccChartResult?.height || 300) + 20) / 20);
  for (let r = chartAnchorRow; r < chartAnchorRow + reservedRows; r += 1) {
    if (!wsSummary.getRow(r).height) wsSummary.getRow(r).height = 20;
  }

  const buffer = await wb.xlsx.writeBuffer();
  triggerXlsxDownload(buffer, fileName);
}

// =========================================================================
// 2. Exportação CÉLULA (.xlsx com 2 abas + gráfico de presença)
// =========================================================================

export async function exportCellWorkbook({ cell, meetings = [], alerts = [], fileName = 'ibve-celula.xlsx' }) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'IBVE Sistema';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  const sortedMeetings = [...(meetings || [])].sort((a, b) =>
    String(a?.date || '').localeCompare(String(b?.date || ''))
  );
  const latestPresent =
    sortedMeetings.length > 0 ? safeNumber(sortedMeetings[sortedMeetings.length - 1]?.present, 0) : 0;
  const avgPresent =
    sortedMeetings.length > 0
      ? sortedMeetings.reduce((s, m) => s + safeNumber(m?.present, 0), 0) / sortedMeetings.length
      : 0;

  const wsSummary = wb.addWorksheet('Resumo Executivo', {
    views: [{ state: 'frozen', ySplit: 3, showGridLines: true }],
    properties: { tabColor: { argb: PALETTE.blue } },
  });
  const wsMeetings = wb.addWorksheet('Encontros', {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: true }],
    properties: { tabColor: { argb: PALETTE.green } },
  });
  configurePrintLayout(wsSummary, 'landscape');
  configurePrintLayout(wsMeetings, 'landscape');

  const genDateStr = new Date().toLocaleDateString('pt-BR');
  styleBanner(
    wsSummary,
    'F',
    'Igreja Batista Vida e Esperança (IBVE)',
    `Relatório da Célula — ${safeText(cell?.name, 'Célula')}`,
    `Setor: ${safeText(cell?.sector, '—')}   |   Líder: ${safeText(cell?.leaderName, '—')}   |   Gerado em: ${genDateStr}`
  );

  wsSummary.getRow(4).height = 10;
  wsSummary.getRow(5).height = 18;
  wsSummary.getRow(6).height = 30;

  styleKpiCard(wsSummary, 5, 1, 2, {
    label: 'MEMBROS FIXOS',
    value: safeNumber(cell?.fixedMembers, 0),
    numFmt: INT_FORMAT,
    accentArgb: PALETTE.blue,
    bgArgb: PALETTE.blueSoft,
    textArgb: PALETTE.blue,
  });
  styleKpiCard(wsSummary, 5, 3, 4, {
    label: 'ÚLTIMA PRESENÇA',
    value: latestPresent,
    numFmt: INT_FORMAT,
    accentArgb: PALETTE.green,
    bgArgb: PALETTE.greenSoft,
    textArgb: PALETTE.greenText,
  });
  styleKpiCard(wsSummary, 5, 5, 6, {
    label: 'ALERTAS ATIVOS',
    value: alerts.length,
    numFmt: INT_FORMAT,
    accentArgb: alerts.length > 0 ? PALETTE.red : PALETTE.green,
    bgArgb: alerts.length > 0 ? PALETTE.redSoft : PALETTE.greenSoft,
    textArgb: alerts.length > 0 ? PALETTE.redText : PALETTE.greenText,
  });

  wsSummary.getRow(7).height = 12;
  styleSectionTitle(wsSummary, 8, 'F', 'Dados da Célula');
  const metaPairs = [
    ['Nome da Célula', safeText(cell?.name, '—')],
    ['Setor', safeText(cell?.sector, '—')],
    ['Bairro / Local', safeText(cell?.neighborhood, '—')],
    ['Líder', safeText(cell?.leaderName, '—')],
    ['Líder em Treinamento', safeText(cell?.liderEmTreinamento ?? cell?.lider_em_treinamento, '—')],
    ['Média de Presença', Number(avgPresent.toFixed(1))],
    ['Alertas Ativos', alerts.map((a) => safeText(a?.label)).filter(Boolean).join(' | ') || 'Nenhum'],
  ];
  metaPairs.forEach(([k, v], i) => {
    const r = wsSummary.getRow(9 + i);
    r.values = [k, v];
    wsSummary.mergeCells(`B${9 + i}:F${9 + i}`);
    applyZebraAndBorders(r, 6, i % 2 === 1);
    r.getCell(1).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.textDark } };
  });

  const lastBars = sortedMeetings.slice(-8).map((m) => ({
    label: parseIsoToExcelDate(m?.date)
      ? `${String(m.date).slice(8, 10)}/${String(m.date).slice(5, 7)}`
      : '—',
    value: safeNumber(m?.present, 0),
    color: PALETTE.greenHex,
  }));
  const chartPng = renderVerticalBarChartPng({
    title: 'Evolução de Presença na Célula',
    subtitle: 'Últimos encontros registrados',
    bars: lastBars,
    width: 620,
    height: 300,
  });
  if (chartPng) {
    const imgId = wb.addImage({ base64: chartPng, extension: 'png' });
    wsSummary.addImage(imgId, {
      tl: { col: 0, row: 17 },
      ext: { width: 620, height: 300 },
    });
  }

  wsSummary.getColumn(1).width = 24;
  for (let c = 2; c <= 6; c += 1) wsSummary.getColumn(c).width = 18;

  // Aba 2: Encontros
  const mHeaders = ['Data', 'Membros Fixos', 'Presentes', 'Taxa de Presença', 'Observações'];
  wsMeetings.addRow(mHeaders);
  styleTableHeaderRow(wsMeetings, 1, mHeaders.length, 24);
  sortedMeetings.forEach((m, idx) => {
    const fixed = Math.max(0, safeNumber(m?.fixedMembers ?? cell?.fixedMembers, 0));
    const pres = Math.max(0, safeNumber(m?.present, 0));
    const r = wsMeetings.addRow([
      parseIsoToExcelDate(m?.date) || '',
      fixed,
      pres,
      { formula: fixed > 0 ? `C${idx + 2}/B${idx + 2}` : '0', result: fixed > 0 ? pres / fixed : 0 },
      safeText(m?.notes, ''),
    ]);
    applyZebraAndBorders(r, mHeaders.length, idx % 2 === 1);
    r.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    if (r.getCell(1).value instanceof Date) r.getCell(1).numFmt = DATE_FORMAT;
    r.getCell(2).numFmt = INT_FORMAT;
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(3).numFmt = INT_FORMAT;
    r.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(4).numFmt = PCT_FORMAT;
    r.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' };
  });

  const mEnd = Math.max(2, sortedMeetings.length + 1);
  wsMeetings.autoFilter = `A1:E${mEnd}`;
  const mTotal = wsMeetings.addRow([
    'MÉDIA / TOTAL',
    { formula: `AVERAGE(B2:B${mEnd})`, result: safeNumber(cell?.fixedMembers, 0) },
    { formula: `AVERAGE(C2:C${mEnd})`, result: avgPresent },
    { formula: `AVERAGE(D2:D${mEnd})`, result: 0 },
    `${sortedMeetings.length} encontro(s)`,
  ]);
  for (let c = 1; c <= 5; c += 1) {
    const cellObj = mTotal.getCell(c);
    cellObj.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
    cellObj.border = TOTAL_BORDER;
    cellObj.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.textDark } };
    cellObj.alignment = { vertical: 'middle', horizontal: c === 5 ? 'left' : 'center' };
  }
  mTotal.getCell(2).numFmt = '0.0';
  mTotal.getCell(3).numFmt = '0.0';
  mTotal.getCell(4).numFmt = PCT_FORMAT;

  autoFitColumns(wsMeetings, { minWidth: 14, maxWidth: 46, startRow: 1, endRow: mTotal.number });

  const buffer = await wb.xlsx.writeBuffer();
  triggerXlsxDownload(buffer, fileName);
}

// =========================================================================
// 3. Exportação SETOR (.xlsx com 2 abas + gráfico)
// =========================================================================

export async function exportSectorWorkbook({ sectorLabel = 'Todos', cells = [], getSummary, fileName = 'ibve-setor.xlsx' }) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'IBVE Sistema';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  const totalFixed = cells.reduce((s, c) => s + safeNumber(c?.fixedMembers, 0), 0);
  const totalPresent = cells.reduce((s, c) => s + safeNumber(getSummary(c)?.latestPresent, 0), 0);
  const totalAlerts = cells.reduce((s, c) => s + safeNumber(getSummary(c)?.alerts?.length, 0), 0);

  const wsSummary = wb.addWorksheet('Resumo Executivo', {
    views: [{ state: 'frozen', ySplit: 3, showGridLines: true }],
    properties: { tabColor: { argb: PALETTE.blue } },
  });
  const wsCells = wb.addWorksheet('Células', {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: true }],
    properties: { tabColor: { argb: PALETTE.green } },
  });
  configurePrintLayout(wsSummary, 'landscape');
  configurePrintLayout(wsCells, 'landscape');

  styleBanner(
    wsSummary,
    'G',
    'Igreja Batista Vida e Esperança (IBVE)',
    `Relatório de Supervisão — Setor ${sectorLabel}`,
    `Células acompanhadas: ${cells.length}   |   Gerado em: ${new Date().toLocaleDateString('pt-BR')}`
  );

  wsSummary.getRow(4).height = 10;
  wsSummary.getRow(5).height = 18;
  wsSummary.getRow(6).height = 30;

  styleKpiCard(wsSummary, 5, 1, 2, {
    label: 'TOTAL DE CÉLULAS',
    value: cells.length,
    numFmt: INT_FORMAT,
    accentArgb: PALETTE.blue,
    bgArgb: PALETTE.blueSoft,
    textArgb: PALETTE.blue,
  });
  styleKpiCard(wsSummary, 5, 3, 4, {
    label: 'MEMBROS FIXOS',
    value: totalFixed,
    numFmt: INT_FORMAT,
    accentArgb: PALETTE.green,
    bgArgb: PALETTE.greenSoft,
    textArgb: PALETTE.greenText,
  });
  styleKpiCard(wsSummary, 5, 5, 7, {
    label: 'ALERTAS ATIVOS',
    value: totalAlerts,
    numFmt: INT_FORMAT,
    accentArgb: totalAlerts > 0 ? PALETTE.red : PALETTE.green,
    bgArgb: totalAlerts > 0 ? PALETTE.redSoft : PALETTE.greenSoft,
    textArgb: totalAlerts > 0 ? PALETTE.redText : PALETTE.greenText,
  });

  const sectorColorMap = { Azul: PALETTE.blueHex, Verde: PALETTE.greenHex, Vermelho: PALETTE.redHex };
  const barChartPng = renderHorizontalBarChartPng({
    title: 'Membros Fixos por Célula',
    subtitle: `Setor ${sectorLabel}`,
    width: 660,
    height: 290,
    items: cells.map((c) => ({
      label: safeText(c?.name, 'Célula'),
      value: safeNumber(c?.fixedMembers, 0),
      secondary: `Pres.: ${safeNumber(getSummary(c)?.latestPresent, 0)}`,
      color: sectorColorMap[c?.sector] || PALETTE.blueHex,
    })),
  });
  if (barChartPng?.dataUrl) {
    const imgId = wb.addImage({ base64: barChartPng.dataUrl, extension: 'png' });
    wsSummary.addImage(imgId, {
      tl: { col: 0, row: 7 },
      ext: { width: barChartPng.width, height: barChartPng.height },
    });
  }
  for (let c = 1; c <= 7; c += 1) wsSummary.getColumn(c).width = 16;

  // Aba 2: Células
  const cHeaders = ['Célula', 'Setor', 'Bairro', 'Líder', 'Membros Fixos', 'Última Presença', 'Alertas'];
  wsCells.addRow(cHeaders);
  styleTableHeaderRow(wsCells, 1, cHeaders.length, 24);
  cells.forEach((c, idx) => {
    const s = getSummary(c) || { latestPresent: 0, alerts: [] };
    const alertText = (s.alerts || []).map((a) => safeText(a?.label)).filter(Boolean).join(' | ') || 'Nenhum';
    const r = wsCells.addRow([
      safeText(c?.name, '—'),
      safeText(c?.sector, '—'),
      safeText(c?.neighborhood, ''),
      safeText(c?.leaderName, ''),
      safeNumber(c?.fixedMembers, 0),
      safeNumber(s.latestPresent, 0),
      alertText,
    ]);
    applyZebraAndBorders(r, cHeaders.length, idx % 2 === 1);
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(5).numFmt = INT_FORMAT;
    r.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(6).numFmt = INT_FORMAT;
    r.getCell(6).alignment = { vertical: 'middle', horizontal: 'center' };
    applyStatusBadgeStyle(r.getCell(7), (s.alerts || []).length > 0 ? 'negative' : 'positive');
  });
  const cEnd = Math.max(2, cells.length + 1);
  wsCells.autoFilter = `A1:G${cEnd}`;
  const cTotal = wsCells.addRow([
    'TOTAL',
    '',
    '',
    '',
    { formula: `SUM(E2:E${cEnd})`, result: totalFixed },
    { formula: `SUM(F2:F${cEnd})`, result: totalPresent },
    `${totalAlerts} alerta(s)`,
  ]);
  for (let c = 1; c <= 7; c += 1) {
    const cellObj = cTotal.getCell(c);
    cellObj.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
    cellObj.border = TOTAL_BORDER;
    cellObj.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.textDark } };
    cellObj.alignment = { vertical: 'middle', horizontal: c === 1 || c === 7 ? 'left' : 'center' };
  }
  cTotal.getCell(5).numFmt = INT_FORMAT;
  cTotal.getCell(6).numFmt = INT_FORMAT;
  autoFitColumns(wsCells, { minWidth: 12, maxWidth: 42, startRow: 1, endRow: cTotal.number });

  const buffer = await wb.xlsx.writeBuffer();
  triggerXlsxDownload(buffer, fileName);
}

// =========================================================================
// 4. Exportação CONSOLIDADA (Pastor / Sistema — Membresia, Células & Gráficos)
// =========================================================================

export async function exportConsolidatedWorkbook({
  isSystem = false,
  cells = [],
  sectors = ['Azul', 'Verde', 'Vermelho'],
  getSummary,
  unifiedMembers = [],
  accessProfiles = [],
  roles = [],
  financeTotals = { income: 0, expense: 0, balance: 0 },
  fileName = 'ibve-consolidado.xlsx',
}) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'IBVE Sistema';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  const totalFixed = cells.reduce((s, c) => s + safeNumber(c?.fixedMembers, 0), 0);
  const totalPresent = cells.reduce((s, c) => s + safeNumber(getSummary(c)?.latestPresent, 0), 0);
  const pendingMembers = unifiedMembers.filter((r) => r?.status === 'pendente').length;

  const wsSummary = wb.addWorksheet('Resumo Executivo', {
    views: [{ state: 'frozen', ySplit: 3, showGridLines: true }],
    properties: { tabColor: { argb: PALETTE.blue } },
  });
  const wsCells = wb.addWorksheet('Células e Liderança', {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: true }],
    properties: { tabColor: { argb: PALETTE.green } },
  });
  const wsMembers = wb.addWorksheet('Membresia', {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: true }],
    properties: { tabColor: { argb: PALETTE.blue } },
  });
  configurePrintLayout(wsSummary, 'landscape');
  configurePrintLayout(wsCells, 'landscape');
  configurePrintLayout(wsMembers, 'landscape');

  styleBanner(
    wsSummary,
    'G',
    'Igreja Batista Vida e Esperança (IBVE)',
    isSystem ? 'Relatório Consolidado do Sistema' : 'Visão Consolidada Pastoral',
    `Células: ${cells.length}   |   Membresia: ${unifiedMembers.length} (${pendingMembers} pendentes)   |   Gerado em: ${new Date().toLocaleDateString('pt-BR')}`
  );

  wsSummary.getRow(4).height = 10;
  wsSummary.getRow(5).height = 18;
  wsSummary.getRow(6).height = 30;

  styleKpiCard(wsSummary, 5, 1, 2, {
    label: 'CÉLULAS ATIVAS',
    value: cells.length,
    numFmt: INT_FORMAT,
    accentArgb: PALETTE.blue,
    bgArgb: PALETTE.blueSoft,
    textArgb: PALETTE.blue,
  });
  styleKpiCard(wsSummary, 5, 3, 4, {
    label: 'MEMBROS EM CÉLULAS',
    value: totalFixed,
    numFmt: INT_FORMAT,
    accentArgb: PALETTE.green,
    bgArgb: PALETTE.greenSoft,
    textArgb: PALETTE.greenText,
  });
  styleKpiCard(wsSummary, 5, 5, 7, {
    label: 'SALDO FINANCEIRO ATUAL',
    value: safeNumber(financeTotals?.balance, 0),
    numFmt: BRL_FORMAT,
    accentArgb: safeNumber(financeTotals?.balance, 0) >= 0 ? PALETTE.green : PALETTE.red,
    bgArgb: safeNumber(financeTotals?.balance, 0) >= 0 ? PALETTE.greenSoft : PALETTE.redSoft,
    textArgb: safeNumber(financeTotals?.balance, 0) >= 0 ? PALETTE.greenText : PALETTE.redText,
  });

  // Tabela Resumo por Setor
  wsSummary.getRow(7).height = 12;
  styleSectionTitle(wsSummary, 8, 'F', 'Resumo por Setor');
  wsSummary.getRow(9).values = ['Setor', 'Células', 'Membros Fixos', 'Última Presença', 'Alertas', 'Membresia'];
  styleTableHeaderRow(wsSummary, 9, 6, 23);

  const sectorStats = sectors.map((sec) => {
    const list = cells.filter((c) => c?.sector === sec);
    const fixed = list.reduce((s, c) => s + safeNumber(c?.fixedMembers, 0), 0);
    const pres = list.reduce((s, c) => s + safeNumber(getSummary(c)?.latestPresent, 0), 0);
    const alerts = list.reduce((s, c) => s + safeNumber(getSummary(c)?.alerts?.length, 0), 0);
    const memCount = unifiedMembers.filter((m) => safeText(m?.sector) === sec).length;
    return { sec, cells: list.length, fixed, pres, alerts, memCount };
  });

  const secStart = 10;
  sectorStats.forEach((st, i) => {
    const r = wsSummary.getRow(secStart + i);
    r.values = [st.sec, st.cells, st.fixed, st.pres, st.alerts, st.memCount];
    applyZebraAndBorders(r, 6, i % 2 === 1);
    for (let c = 2; c <= 6; c += 1) {
      r.getCell(c).numFmt = INT_FORMAT;
      r.getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
    }
  });
  const secEnd = secStart + sectorStats.length - 1;
  const secTotRow = wsSummary.getRow(secEnd + 1);
  secTotRow.values = [
    'TOTAL',
    { formula: `SUM(B${secStart}:B${secEnd})`, result: cells.length },
    { formula: `SUM(C${secStart}:C${secEnd})`, result: totalFixed },
    { formula: `SUM(D${secStart}:D${secEnd})`, result: totalPresent },
    { formula: `SUM(E${secStart}:E${secEnd})`, result: sectorStats.reduce((s, a) => s + a.alerts, 0) },
    { formula: `SUM(F${secStart}:F${secEnd})`, result: sectorStats.reduce((s, a) => s + a.memCount, 0) },
  ];
  for (let c = 1; c <= 6; c += 1) {
    const cellObj = secTotRow.getCell(c);
    cellObj.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
    cellObj.border = TOTAL_BORDER;
    cellObj.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.textDark } };
    cellObj.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
    if (c >= 2) cellObj.numFmt = INT_FORMAT;
  }

  // Tabela Resumo por Estágio do Membro
  const stageOrder = ['Visitante', 'Frequentador', 'Em Integração', 'Membro', 'Inativo', 'Não informado'];
  const stageCounts = new Map(stageOrder.map((st) => [st, 0]));
  for (const m of unifiedMembers) {
    const rawStage = safeText(m?.estagioMembro ?? m?.estagio_membro, '');
    const key = rawStage || 'Não informado';
    stageCounts.set(key, (stageCounts.get(key) || 0) + 1);
  }
  const stageEntries = Array.from(stageCounts.entries()).filter(
    ([label, count]) => count > 0 || stageOrder.includes(label)
  );

  const stTitleRow = secEnd + 3;
  styleSectionTitle(wsSummary, stTitleRow, 'C', 'Distribuição por Estágio do Membro');
  wsSummary.getRow(stTitleRow + 1).values = ['Estágio', 'Quantidade', '%'];
  styleTableHeaderRow(wsSummary, stTitleRow + 1, 3, 22);
  const stStart = stTitleRow + 2;
  stageEntries.forEach(([label, count], idx) => {
    const rNum = stStart + idx;
    const r = wsSummary.getRow(rNum);
    r.values = [
      label,
      count,
      {
        formula: unifiedMembers.length > 0 ? `B${rNum}/SUM($B$${stStart}:$B$${stStart + stageEntries.length - 1})` : '0',
        result: unifiedMembers.length > 0 ? count / unifiedMembers.length : 0,
      },
    ];
    applyZebraAndBorders(r, 3, idx % 2 === 1);
    r.getCell(2).numFmt = INT_FORMAT;
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(3).numFmt = PCT_FORMAT;
    r.getCell(3).alignment = { vertical: 'middle', horizontal: 'right' };
  });
  const stEnd = stStart + stageEntries.length - 1;
  const stTot = wsSummary.getRow(stEnd + 1);
  stTot.values = [
    'TOTAL',
    { formula: `SUM(B${stStart}:B${stEnd})`, result: unifiedMembers.length },
    { formula: `SUM(C${stStart}:C${stEnd})`, result: unifiedMembers.length > 0 ? 1 : 0 },
  ];
  for (let c = 1; c <= 3; c += 1) {
    const cellObj = stTot.getCell(c);
    cellObj.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
    cellObj.border = TOTAL_BORDER;
    cellObj.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.textDark } };
    cellObj.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : c === 2 ? 'center' : 'right' };
  }
  stTot.getCell(2).numFmt = INT_FORMAT;
  stTot.getCell(3).numFmt = PCT_FORMAT;

  // Gráficos de Setor e Estágio do Membro abaixo das tabelas
  const chartRow = stEnd + 3;
  const sectorColorMap = { Azul: PALETTE.blueHex, Verde: PALETTE.greenHex, Vermelho: PALETTE.redHex };
  const sectorChartPng = renderVerticalBarChartPng({
    title: 'Membros em Células por Setor',
    subtitle: 'Comparativo IBVE',
    width: 450,
    height: 290,
    bars: sectorStats.map((st) => ({
      label: st.sec,
      value: st.fixed,
      color: sectorColorMap[st.sec] || PALETTE.blueHex,
    })),
  });
  const stageChart = renderHorizontalBarChartPng({
    title: 'Membros por Estágio',
    subtitle: 'Panorama de integração pastoral',
    width: 530,
    height: 290,
    items: stageEntries.map(([label, count]) => ({
      label,
      value: count,
      secondary: unifiedMembers.length > 0 ? `${Math.round((count / unifiedMembers.length) * 100)}%` : '0%',
      color: label === 'Membro' ? PALETTE.greenHex : label === 'Inativo' ? PALETTE.redHex : PALETTE.blueHex,
    })),
  });

  if (sectorChartPng) {
    const id1 = wb.addImage({ base64: sectorChartPng, extension: 'png' });
    wsSummary.addImage(id1, { tl: { col: 0, row: chartRow - 1 }, ext: { width: 450, height: 290 } });
  }
  if (stageChart?.dataUrl) {
    const id2 = wb.addImage({ base64: stageChart.dataUrl, extension: 'png' });
    wsSummary.addImage(id2, { tl: { col: 3.1, row: chartRow - 1 }, ext: { width: stageChart.width, height: stageChart.height } });
  }

  wsSummary.getColumn(1).width = 22;
  wsSummary.getColumn(2).width = 16;
  wsSummary.getColumn(3).width = 16;
  wsSummary.getColumn(4).width = 18;
  wsSummary.getColumn(5).width = 12;
  wsSummary.getColumn(6).width = 14;
  wsSummary.getColumn(7).width = 16;

  // Aba 2: Células e Liderança
  const cHeaders = ['Célula', 'Setor', 'Bairro', 'Líder', 'Líder em Treinamento', 'Membros Fixos', 'Última Presença', 'Alertas'];
  wsCells.addRow(cHeaders);
  styleTableHeaderRow(wsCells, 1, cHeaders.length, 24);
  cells.forEach((c, idx) => {
    const s = getSummary(c) || { latestPresent: 0, alerts: [] };
    const r = wsCells.addRow([
      safeText(c?.name, '—'),
      safeText(c?.sector, '—'),
      safeText(c?.neighborhood, ''),
      safeText(c?.leaderName, ''),
      safeText(c?.liderEmTreinamento ?? c?.lider_em_treinamento, ''),
      safeNumber(c?.fixedMembers, 0),
      safeNumber(s.latestPresent, 0),
      (s.alerts || []).map((a) => safeText(a?.label)).filter(Boolean).join(' | ') || 'Nenhum',
    ]);
    applyZebraAndBorders(r, cHeaders.length, idx % 2 === 1);
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(6).numFmt = INT_FORMAT;
    r.getCell(6).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(7).numFmt = INT_FORMAT;
    r.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
    applyStatusBadgeStyle(r.getCell(8), (s.alerts || []).length > 0 ? 'negative' : 'positive');
  });
  const cEnd = Math.max(2, cells.length + 1);
  wsCells.autoFilter = `A1:H${cEnd}`;
  const cTot = wsCells.addRow([
    'TOTAL',
    '',
    '',
    '',
    '',
    { formula: `SUM(F2:F${cEnd})`, result: totalFixed },
    { formula: `SUM(G2:G${cEnd})`, result: totalPresent },
    '',
  ]);
  for (let c = 1; c <= 8; c += 1) {
    const cellObj = cTot.getCell(c);
    cellObj.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
    cellObj.border = TOTAL_BORDER;
    cellObj.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.textDark } };
    cellObj.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
  }
  cTot.getCell(6).numFmt = INT_FORMAT;
  cTot.getCell(7).numFmt = INT_FORMAT;
  autoFitColumns(wsCells, { minWidth: 12, maxWidth: 38, startRow: 1, endRow: cTot.number });

  // Aba 3: Membresia
  const memHeaders = ['Nome', 'E-mail', 'Função', 'Estágio', 'Setor', 'Telefone', 'Data', 'Status'];
  wsMembers.addRow(memHeaders);
  styleTableHeaderRow(wsMembers, 1, memHeaders.length, 24);
  unifiedMembers.forEach((m, idx) => {
    const status = safeText(m?.status, 'pendente').toLowerCase();
    const r = wsMembers.addRow([
      safeText(m?.fullName, '—'),
      safeText(m?.email, ''),
      safeText(m?.roleLabel, 'Membro'),
      safeText(m?.estagioMembro ?? m?.estagio_membro, 'Não informado'),
      safeText(m?.sector, '—'),
      safeText(m?.phone, ''),
      parseIsoToExcelDate(m?.createdAt) || '',
      status,
    ]);
    applyZebraAndBorders(r, memHeaders.length, idx % 2 === 1);
    r.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
    if (r.getCell(7).value instanceof Date) r.getCell(7).numFmt = DATE_FORMAT;
    const stCell = r.getCell(8);
    stCell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (status === 'aprovada' || status === 'aprovado') applyStatusBadgeStyle(stCell, 'positive');
    else if (status === 'recusada' || status === 'recusado') applyStatusBadgeStyle(stCell, 'negative');
    else applyStatusBadgeStyle(stCell, 'warning');
  });
  const memEnd = Math.max(2, unifiedMembers.length + 1);
  wsMembers.autoFilter = `A1:H${memEnd}`;
  autoFitColumns(wsMembers, { minWidth: 12, maxWidth: 38, startRow: 1, endRow: memEnd });

  // Aba 4 (opcional para Desenvolvedor): Perfis de Acesso
  if (isSystem) {
    const wsRoles = wb.addWorksheet('Perfis de Acesso', {
      views: [{ state: 'frozen', ySplit: 1, showGridLines: true }],
      properties: { tabColor: { argb: PALETTE.blue } },
    });
    configurePrintLayout(wsRoles, 'portrait');
    wsRoles.addRow(['Papel Base', 'Quantidade', 'Ativos']);
    styleTableHeaderRow(wsRoles, 1, 3, 24);
    roles.forEach((role, idx) => {
      const list = (accessProfiles || []).filter((p) => safeText(p?.roleId) === role.id);
      const r = wsRoles.addRow([role.label, list.length, list.filter((p) => p?.ativo !== false).length]);
      applyZebraAndBorders(r, 3, idx % 2 === 1);
      r.getCell(2).numFmt = INT_FORMAT;
      r.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
      r.getCell(3).numFmt = INT_FORMAT;
      r.getCell(3).alignment = { vertical: 'middle', horizontal: 'center' };
    });
    const rEnd = Math.max(2, roles.length + 1);
    const rTot = wsRoles.addRow([
      'TOTAL',
      { formula: `SUM(B2:B${rEnd})`, result: (accessProfiles || []).length },
      { formula: `SUM(C2:C${rEnd})`, result: (accessProfiles || []).filter((p) => p?.ativo !== false).length },
    ]);
    for (let c = 1; c <= 3; c += 1) {
      const cellObj = rTot.getCell(c);
      cellObj.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PALETTE.blueSoft } };
      cellObj.border = TOTAL_BORDER;
      cellObj.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: PALETTE.textDark } };
      cellObj.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
      if (c >= 2) cellObj.numFmt = INT_FORMAT;
    }
    autoFitColumns(wsRoles, { minWidth: 16, maxWidth: 36, startRow: 1, endRow: rTot.number });
  }

  const buffer = await wb.xlsx.writeBuffer();
  triggerXlsxDownload(buffer, fileName);
}
