/**
 * IBVE Sistema — Normalização de notas fiscais para PDF (pdf-receipt.js)
 * Converte uploads JPG, JPEG e PNG em um arquivo PDF válido vinculado ao lançamento
 * e valida PDFs enviados diretamente.
 */

import { jsPDF } from 'jspdf';

const MAX_FILE_BYTES = 2.5 * 1024 * 1024; // 2,5 MB para manter localStorage saudável
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png']);

/**
 * Converte imagem (File) em dataURL.
 * @param {File} file
 * @returns {Promise<string>}
 */
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Carrega dimensões naturais de uma imagem a partir de dataURL.
 * @param {string} dataUrl
 * @returns {Promise<HTMLImageElement>}
 */
function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Imagem inválida ou corrompida.'));
    img.src = dataUrl;
  });
}

/**
 * Normaliza nome de arquivo para extensão .pdf.
 * @param {string} originalName
 * @returns {string}
 */
function toPdfFileName(originalName) {
  const base = String(originalName || 'nota-fiscal')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'nota-fiscal'}.pdf`;
}

/**
 * Processa um arquivo JPG, JPEG, PNG ou PDF e retorna o comprovante normalizado em PDF.
 * @param {File} file
 * @param {{ description?: string, date?: string, amount?: number }} [meta]
 * @returns {Promise<{ ok: boolean, receipt?: any, error?: string }>}
 */
export async function normalizeReceiptToPdf(file, meta = {}) {
  if (!file) {
    return { ok: false, error: 'Nenhum arquivo selecionado.' };
  }

  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, error: 'O arquivo excede o limite de 2,5 MB para armazenamento local.' };
  }

  const mime = String(file.type || '').toLowerCase();
  const ext = String(file.name || '').toLowerCase().split('.').pop() || '';
  const isPdf = mime === 'application/pdf' || ext === 'pdf';
  const isImage = ALLOWED_IMAGE_TYPES.has(mime) || ['jpg', 'jpeg', 'png'].includes(ext);

  if (!isPdf && !isImage) {
    return { ok: false, error: 'Formato não suportado. Envie JPG, JPEG, PNG ou PDF.' };
  }

  try {
    if (isPdf) {
      const dataUrl = await readFileAsDataUrl(file);
      return {
        ok: true,
        receipt: {
          fileName: toPdfFileName(file.name),
          mimeType: 'application/pdf',
          originalType: 'PDF',
          convertedToPdf: false,
          sizeBytes: file.size,
          dataUrl,
          uploadedAt: new Date().toISOString(),
        },
      };
    }

    // Converte imagem JPG / JPEG / PNG para PDF válido via jsPDF
    const rawDataUrl = await readFileAsDataUrl(file);
    const img = await loadImage(rawDataUrl);
    const pdfFormat = ext === 'png' || mime === 'image/png' ? 'PNG' : 'JPEG';

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 14;

    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('IBVE Sistema — Nota Fiscal / Comprovante', margin, 16);

    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const desc = meta.description ? `Descrição: ${String(meta.description).slice(0, 68)}` : 'Comprovante anexado';
    const infoLine = [
      meta.date ? `Data: ${meta.date}` : '',
      meta.amount ? `Valor: R$ ${Number(meta.amount).toFixed(2)}` : '',
      `Arquivo original: ${file.name}`,
    ]
      .filter(Boolean)
      .join('  |  ');
    doc.text(desc, margin, 22);
    doc.text(infoLine, margin, 27);

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 30, pageW - margin, 30);

    const maxW = pageW - margin * 2;
    const maxH = pageH - 44;
    const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
    const drawW = img.width * ratio;
    const drawH = img.height * ratio;
    const x = (pageW - drawW) / 2;
    const y = 34;

    doc.addImage(rawDataUrl, pdfFormat, x, y, drawW, drawH, undefined, 'FAST');

    const pdfDataUrl = doc.output('datauristring');
    return {
      ok: true,
      receipt: {
        fileName: toPdfFileName(file.name),
        mimeType: 'application/pdf',
        originalType: pdfFormat,
        convertedToPdf: true,
        sizeBytes: Math.round((pdfDataUrl.length * 3) / 4),
        dataUrl: pdfDataUrl,
        uploadedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erro ao converter comprovante para PDF.' };
  }
}

export function dataUrlToPdfBlob(dataUrl) {
  const parts = String(dataUrl || '').split(',');
  const base64 = parts[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'application/pdf' });
}

/**
 * Processa um arquivo JPG, JPEG, PNG ou PDF e retorna apenas o Blob PDF pronto para upload no Storage.
 * @param {File} file
 * @param {{ description?: string, date?: string, amount?: number }} [meta]
 * @returns {Promise<{ ok: boolean, blob?: Blob, receipt?: any, error?: string }>}
 */
export async function normalizeReceiptToPdfBlob(file, meta = {}) {
  const result = await normalizeReceiptToPdf(file, meta);
  if (!result.ok || !result.receipt?.dataUrl) return result;
  return {
    ok: true,
    blob: dataUrlToPdfBlob(result.receipt.dataUrl),
    receipt: result.receipt,
  };
}

/**
 * Converte dataURL em Blob para download/visualização segura.
 * @param {string} dataUrl
 * @param {string} fileName
 */
export function downloadReceiptPdf(dataUrl, fileName) {
  if (!dataUrl) return;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName || 'nota-fiscal.pdf';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Abre um PDF (URL assinada remota ou dataURL local convertido em Blob URL) em uma nova aba,
 * nunca substituindo a aba atual (_self). Não utiliza window.open para compatibilidade com iframes.
 * @param {string} urlOrDataUrl
 */
export function openPdfInNewTab(urlOrDataUrl) {
  if (!urlOrDataUrl) return;
  const isDataUrl = String(urlOrDataUrl).startsWith('data:');
  const href = isDataUrl ? URL.createObjectURL(dataUrlToPdfBlob(urlOrDataUrl)) : urlOrDataUrl;
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (isDataUrl) {
    setTimeout(() => {
      try {
        URL.revokeObjectURL(href);
      } catch {
        // Ignora caso já tenha sido revogado pelo navegador.
      }
    }, 60000);
  }
}
