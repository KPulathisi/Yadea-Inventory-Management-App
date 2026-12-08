"use client";

// Reports are generated entirely in the browser and downloaded directly.
// Nothing is uploaded or stored, so there is never a public link to a report.

import { amount } from "./format";
import type { Cell, ColKind, ReportModel } from "./report-model";

function fmt(value: Cell | undefined, kind: ColKind) {
  if (value === "" || value === undefined) return "";
  if (kind === "money" && typeof value === "number") return amount(value);
  return String(value);
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(v: Cell | undefined) {
  if (v === undefined) return "";
  const s = typeof v === "number" ? String(v) : v;
  // Guard against spreadsheet formula injection from free-text fields.
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function exportCSV(model: ReportModel, shopName: string) {
  const lines: string[] = [];
  const row = (cells: (Cell | undefined)[]) => lines.push(cells.map(csvCell).join(","));

  row([shopName]);
  row([model.title, model.period]);
  row([]);
  row(["Summary", "Amount (LKR)"]);
  model.summary.forEach((s) => row([s.label, s.value.toFixed(2)]));
  row([]);
  row(["Jobs done", "Count"]);
  model.counts.forEach((c) => row([c.label, c.value]));

  for (const sec of model.sections) {
    row([]);
    row([sec.title]);
    if (sec.note) row([sec.note]);
    row(sec.columns.map((c) => c.header));
    if (sec.rows.length === 0) row([sec.emptyText ?? "None"]);
    sec.rows.forEach((r) =>
      row(r.map((v, i) => (sec.columns[i].kind === "money" && typeof v === "number" ? v.toFixed(2) : v))),
    );
    if (sec.foot && sec.rows.length > 0) {
      row(sec.foot.map((v, i) => (sec.columns[i].kind === "money" && typeof v === "number" ? v.toFixed(2) : v)));
    }
  }

  // BOM so Excel opens it as UTF-8
  download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `${model.fileBase}.csv`);
}

export async function exportPDF(model: ReportModel, shopName: string) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);

  const wide = model.sections.some((s) => s.columns.length > 7);
  const doc = new jsPDF({ orientation: wide ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 12;
  const primary: [number, number, number] = [29, 78, 216];

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(shopName, margin, 16);
  doc.setFontSize(12);
  doc.setTextColor(80);
  doc.text(`${model.title} · ${model.period}`, margin, 23);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(`Generated ${new Date().toLocaleString("en-GB")} · Amounts in LKR`, margin, 28);
  doc.setTextColor(0);

  // Summary
  autoTable(doc, {
    startY: 33,
    margin: { left: margin, right: margin },
    tableWidth: Math.min(110, pageW - margin * 2),
    head: [["Summary", "Amount (Rs.)"]],
    body: model.summary.map((s) => [s.label, amount(s.value)]),
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 1.8 },
    headStyles: { fillColor: primary },
    columnStyles: { 1: { halign: "right" } },
    didParseCell: (data) => {
      if (data.section === "body" && model.summary[data.row.index]?.emphasis) {
        data.cell.styles.fontStyle = "bold";
      }
    },
  });

  // Job counts, beside the summary when there is room
  const summaryEnd = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 33;
  const countsLeft = margin + 116;
  const side = pageW - countsLeft - margin >= 60;
  autoTable(doc, {
    startY: side ? 33 : summaryEnd + 6,
    margin: { left: side ? countsLeft : margin, right: margin },
    tableWidth: 70,
    head: [["Jobs done", "Count"]],
    body: model.counts.map((c) => [c.label, String(c.value)]),
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 1.8 },
    headStyles: { fillColor: primary },
    columnStyles: { 1: { halign: "right" } },
  });
  const countsEnd = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 33;
  (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY = Math.max(summaryEnd, countsEnd);

  for (const sec of model.sections) {
    const docWithTable = doc as unknown as { lastAutoTable?: { finalY: number } };
    let y = (docWithTable.lastAutoTable?.finalY ?? 30) + 9;
    if (y > doc.internal.pageSize.getHeight() - 30) {
      doc.addPage();
      y = 16;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(sec.title, margin, y);
    doc.setFont("helvetica", "normal");
    if (sec.note) {
      doc.setFontSize(7.5);
      doc.setTextColor(100);
      const lines = doc.splitTextToSize(sec.note, pageW - margin * 2) as string[];
      doc.text(lines, margin, y + 4);
      doc.setTextColor(0);
      y += 3.2 * lines.length + 1;
    }

    const columnStyles: Record<number, { halign: "right" }> = {};
    sec.columns.forEach((c, i) => {
      if (c.kind !== "text") columnStyles[i] = { halign: "right" };
    });

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin },
      head: [sec.columns.map((c) => c.header)],
      body:
        sec.rows.length > 0
          ? sec.rows.map((r) => r.map((v, i) => fmt(v, sec.columns[i].kind)))
          : [[{ content: sec.emptyText ?? "None", colSpan: sec.columns.length, styles: { halign: "center", textColor: 120 } }]],
      foot:
        sec.foot && sec.rows.length > 0 ? [sec.foot.map((v, i) => fmt(v, sec.columns[i].kind))] : undefined,
      theme: "striped",
      styles: { fontSize: 8, cellPadding: 1.6, overflow: "linebreak" },
      headStyles: { fillColor: primary },
      footStyles: { fillColor: [235, 238, 245], textColor: 20, fontStyle: "bold" },
      columnStyles,
      showFoot: "lastPage",
      didParseCell: (data) => {
        if (data.section !== "body" && sec.columns[data.column.index]?.kind !== "text") {
          data.cell.styles.halign = "right";
        }
      },
    });
  }

  // Page numbers
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Page ${i} of ${pages}`, pageW - margin, doc.internal.pageSize.getHeight() - 6, { align: "right" });
  }

  doc.save(`${model.fileBase}.pdf`);
}
