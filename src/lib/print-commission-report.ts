import { formatBRL } from "@/lib/format";
import type { CommissionDetailRow, CommissionSummaryRow } from "@/lib/commission-calc";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const PRINT_STYLES = `
  * { box-sizing: border-box; }
  body {
    font-family: system-ui, -apple-system, sans-serif;
    padding: 24px;
    color: #111;
    margin: 0;
  }
  .header { text-align: center; margin-bottom: 28px; }
  .header h1 { font-size: 20px; margin: 0 0 4px; }
  .header p { margin: 4px 0; font-size: 13px; }
  .muted { color: #555; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
  th, td { border-bottom: 1px solid #ddd; padding: 8px 6px; text-align: left; }
  th { font-weight: 600; background: #f8f8f8; }
  .text-right { text-align: right; }
  .text-center { text-align: center; }
  .total td { border-top: 2px solid #333; font-weight: 700; }
  h2 { font-size: 14px; margin: 24px 0 8px; border-bottom: 1px solid #ccc; padding-bottom: 4px; }
  .pro-block { margin-bottom: 16px; break-inside: avoid; }
  .pro-name { font-weight: 600; font-size: 13px; margin: 0 0 6px; }
  .details-table { font-size: 11px; }
  .footer { font-size: 10px; color: #888; text-align: center; margin-top: 32px; }
  @media print {
    body { padding: 12px; }
  }
`;

export function printCommissionReport(opts: {
  companyName: string;
  periodLabel: string;
  generatedAt: string;
  commissions: CommissionSummaryRow[];
  details: CommissionDetailRow[];
  total: number;
}): void {
  const active = opts.commissions.filter((c) => c.count > 0);

  const summaryRows = active
    .map(
      (c) => `
      <tr>
        <td>${escapeHtml(c.name)}</td>
        <td class="text-center">${c.count}</td>
        <td class="text-right">${formatBRL(c.revenue)}</td>
        <td class="text-right"><strong>${formatBRL(c.commission)}</strong></td>
      </tr>`,
    )
    .join("");

  const proIds = [...new Set(opts.details.map((d) => d.professionalId))];
  const detailBlocks = proIds
    .map((proId) => {
      const rows = opts.details.filter((d) => d.professionalId === proId);
      const proName = rows[0]?.professionalName ?? "";
      const detailRows = rows
        .map(
          (d) => `
          <tr>
            <td>${escapeHtml(d.date)}</td>
            <td>${escapeHtml(d.serviceName)}</td>
            <td>${escapeHtml(d.customerName)}</td>
            <td class="text-right">${formatBRL(d.price)}</td>
            <td class="text-right">${formatBRL(d.commission)}</td>
          </tr>`,
        )
        .join("");

      return `
        <div class="pro-block">
          <p class="pro-name">${escapeHtml(proName)}</p>
          <table class="details-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Serviço</th>
                <th>Cliente</th>
                <th class="text-right">Valor</th>
                <th class="text-right">Comissão</th>
              </tr>
            </thead>
            <tbody>${detailRows}</tbody>
          </table>
        </div>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório de Comissões — ${escapeHtml(opts.companyName)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(opts.companyName)}</h1>
    <p><strong>Relatório de Comissões</strong></p>
    <p>Período: ${escapeHtml(opts.periodLabel)}</p>
    <p class="muted">Gerado em ${escapeHtml(opts.generatedAt)}</p>
  </div>

  <table>
    <thead>
      <tr>
        <th>Profissional</th>
        <th class="text-center">Atend.</th>
        <th class="text-right">Faturamento</th>
        <th class="text-right">Comissão</th>
      </tr>
    </thead>
    <tbody>
      ${summaryRows || '<tr><td colspan="4">Nenhum atendimento no período.</td></tr>'}
    </tbody>
    <tfoot>
      <tr class="total">
        <td colspan="3">Total</td>
        <td class="text-right">${formatBRL(opts.total)}</td>
      </tr>
    </tfoot>
  </table>

  ${opts.details.length > 0 ? `<h2>Detalhamento por atendimento</h2>${detailBlocks}` : ""}

  <p class="footer">Barb Zap — Relatório gerado automaticamente</p>
</body>
</html>`;

  const win = window.open("", "_blank", "noopener,noreferrer,width=900,height=700");
  if (!win) {
    throw new Error("Não foi possível abrir a janela de impressão. Verifique se pop-ups estão bloqueados.");
  }

  win.document.open();
  win.document.write(html);
  win.document.close();

  win.onload = () => {
    win.focus();
    win.print();
  };

  // Fallback se onload não disparar (document.write síncrono)
  setTimeout(() => {
    if (!win.closed) {
      win.focus();
      win.print();
    }
  }, 300);
}
