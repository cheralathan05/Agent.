"""Real downloadable export generators (XLSX, PDF, DOCX, CSV, JSON) for Collect."""

from __future__ import annotations

import csv
import io
import json
import textwrap
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from xml.sax.saxutils import escape

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


def _collect_export_dir(user_id: str) -> Path:
    base = Path.cwd() / ".lumina-ai" / "collect_exports" / user_id
    base.mkdir(parents=True, exist_ok=True)
    return base


def _flatten_record(rec: dict[str, Any], field_names: list[str]) -> dict[str, Any]:
    fmap = rec.get("field_map") or {}
    row: dict[str, Any] = {
        "Name": rec.get("primary_name") or "",
        "Category": rec.get("category") or "",
        "Location": rec.get("location") or "",
        "Website": rec.get("website_url") or "",
        "Verification": rec.get("verification_status") or "",
        "Confidence": f"{int(round(float(rec.get('confidence_score') or 0) * 100))}%",
    }
    for fn in field_names:
        val = fmap.get(fn)
        if isinstance(val, list):
            val = ", ".join(str(v) for v in val)
        elif isinstance(val, dict):
            val = json.dumps(val, ensure_ascii=False)
        row[fn.replace("_", " ").title()] = "" if val is None else str(val)
    row["Missing Fields"] = ", ".join(rec.get("missing_fields_json") or [])
    row["Verification Summary"] = rec.get("verification_summary") or ""
    row["Notes"] = rec.get("notes") or ""
    return row


def _collect_field_names(records: list[dict[str, Any]]) -> list[str]:
    names: list[str] = []
    seen: set[str] = set()
    for rec in records:
        for f in rec.get("fields") or []:
            fn = str(f.get("field_name") or "")
            if fn and fn not in seen:
                seen.add(fn)
                names.append(fn)
    return names


def _build_pdf_bytes(title: str, report: dict[str, Any] | None, records: list[dict[str, Any]]) -> bytes:
    """Build a valid multi-page PDF 1.4 document with wrapped Helvetica layout."""
    lines: list[tuple[str, bool]] = [(title, True), (f"Generated: {datetime.now(UTC).strftime('%Y-%m-%d %H:%M UTC')}", False), ("", False)]

    if report and report.get("report_json"):
        rj = report["report_json"]
        section_order = [
            ("1. Research Objective", "objective"),
            ("2. Scope", "scope"),
            ("3. Methodology", "methodology"),
            ("4. Sources Overview", "sources"),
            ("5. Executive Summary", "executive_summary"),
            ("6. Main Findings", "main_findings"),
            ("7. Detailed Results", "detailed_results"),
            ("8. Comparisons", "comparisons"),
            ("9. Verification Results", "verification_results"),
            ("10. Missing Information", "missing_information"),
            ("11. Limitations", "limitations"),
            ("12. References", "references"),
        ]
        for heading, key in section_order:
            val = rj.get(key)
            if not val:
                continue
            lines.append((heading, True))
            body = json.dumps(val, indent=2, ensure_ascii=False) if isinstance(val, (dict, list)) else str(val)
            for raw_line in body.splitlines():
                for wrapped in textwrap.wrap(raw_line, width=88) or [""]:
                    lines.append((wrapped, False))
            lines.append(("", False))
    else:
        lines.append((f"Collected Records ({len(records)})", True))
        for idx, rec in enumerate(records, start=1):
            lines.append((f"{idx}. {rec.get('primary_name')} ({rec.get('verification_status')})", True))
            fmap = rec.get("field_map") or {}
            for k, v in fmap.items():
                if v not in (None, "", []):
                    for wrapped in textwrap.wrap(f"   - {k}: {v}", width=86):
                        lines.append((wrapped, False))
            lines.append(("", False))

    # Paginate (~48 lines per A4/Letter page)
    pages_lines: list[list[tuple[str, bool]]] = []
    chunk: list[tuple[str, bool]] = []
    for item in lines:
        chunk.append(item)
        if len(chunk) >= 48:
            pages_lines.append(chunk)
            chunk = []
    if chunk or not pages_lines:
        pages_lines.append(chunk)

    def _pdf_escape(s: str) -> str:
        ascii_safe = s.encode("latin-1", errors="replace").decode("latin-1")
        return ascii_safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    objects: list[bytes] = []
    # 1: Catalog, 2: Pages, 3: Regular Font, 4: Bold Font
    page_obj_nums: list[int] = []
    content_obj_nums: list[int] = []
    next_id = 5
    for _ in pages_lines:
        page_obj_nums.append(next_id)
        content_obj_nums.append(next_id + 1)
        next_id += 2

    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    kids = " ".join(f"{n} 0 R" for n in page_obj_nums)
    objects.append(f"2 0 obj\n<< /Type /Pages /Kids [{kids}] /Count {len(page_obj_nums)} >>\nendobj\n".encode("latin-1"))
    objects.append(b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")
    objects.append(b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n")

    for i, page_chunk in enumerate(pages_lines):
        p_num = page_obj_nums[i]
        c_num = content_obj_nums[i]
        objects.append(
            f"{p_num} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {c_num} 0 R >>\nendobj\n".encode("latin-1")
        )
        stream_cmds = ["BT", "50 748 Td"]
        for line_txt, is_bold in page_chunk:
            font = "/F2 11 Tf" if is_bold else "/F1 9.5 Tf"
            stream_cmds.append(font)
            stream_cmds.append(f"({_pdf_escape(line_txt)}) Tj")
            stream_cmds.append("0 -14 Td")
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1")
        objects.append(
            f"{c_num} 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        )

    out = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1"))
    return bytes(out)


def _build_docx_bytes(title: str, report: dict[str, Any] | None, records: list[dict[str, Any]]) -> bytes:
    """Build a valid OOXML .docx archive containing the report and structured records table."""
    paragraphs: list[tuple[str, bool]] = [(title, True), (f"Generated {datetime.now(UTC).strftime('%Y-%m-%d %H:%M UTC')}", False)]
    if report and report.get("report_json"):
        rj = report["report_json"]
        for heading, key in [
            ("Research Objective", "objective"),
            ("Scope", "scope"),
            ("Methodology", "methodology"),
            ("Executive Summary", "executive_summary"),
            ("Main Findings", "main_findings"),
            ("Comparisons", "comparisons"),
            ("Verification Results", "verification_results"),
            ("Missing Information", "missing_information"),
            ("Limitations", "limitations"),
            ("References", "references"),
        ]:
            val = rj.get(key)
            if not val:
                continue
            paragraphs.append((heading, True))
            if isinstance(val, list):
                for item in val:
                    paragraphs.append((f"• {item}", False))
            elif isinstance(val, dict):
                paragraphs.append((json.dumps(val, indent=2, ensure_ascii=False), False))
            else:
                paragraphs.append((str(val), False))

    p_xml: list[str] = []
    for txt, bold in paragraphs:
        rpr = "<w:rPr><w:b/><w:sz w:val=\"26\"/></w:rPr>" if bold else ""
        p_xml.append(f"<w:p><w:r>{rpr}<w:t xml:space=\"preserve\">{escape(txt)}</w:t></w:r></w:p>")

    # Add structured records table
    field_names = _collect_field_names(records)[:6]
    headers = ["Name", "Location", "Website", "Verification", *[fn.replace("_", " ").title() for fn in field_names]]
    t_rows = []
    header_cells = "".join(
        f"<w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>{escape(h)}</w:t></w:r></w:p></w:tc>" for h in headers
    )
    t_rows.append(f"<w:tr>{header_cells}</w:tr>")
    for rec in records[:150]:
        fmap = rec.get("field_map") or {}
        vals = [
            rec.get("primary_name") or "",
            rec.get("location") or "",
            rec.get("website_url") or "",
            rec.get("verification_status") or "",
            *[str(fmap.get(fn) or "") for fn in field_names],
        ]
        cells = "".join(f"<w:tc><w:p><w:r><w:t xml:space=\"preserve\">{escape(str(v)[:300])}</w:t></w:r></w:p></w:tc>" for v in vals)
        t_rows.append(f"<w:tr>{cells}</w:tr>")

    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        + "".join(p_xml)
        + "<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Collected Records</w:t></w:r></w:p>"
        + f"<w:tbl>{''.join(t_rows)}</w:tbl>"
        + "<w:sectPr/>"
        + "</w:body></w:document>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        "</Relationships>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("word/document.xml", doc_xml)
    return buf.getvalue()


def generate_export_file(
    *,
    user_id: str,
    collection: dict[str, Any],
    records: list[dict[str, Any]],
    sources: list[dict[str, Any]],
    report: dict[str, Any] | None,
    fmt: str,
) -> tuple[str, Path, int]:
    """Generate a real export artifact on disk and return (filename, path, size_bytes)."""
    safe_slug = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in (collection.get("title") or "collect"))[:40].strip("_") or "collect"
    ts = datetime.now(UTC).strftime("%Y%m%d_%H%M%S")
    out_dir = _collect_export_dir(user_id)
    field_names = _collect_field_names(records)
    flat_rows = [_flatten_record(r, field_names) for r in records]

    if fmt == "json":
        filename = f"{safe_slug}_{ts}.json"
        target = out_dir / filename
        payload = {
            "collection": collection,
            "report": report.get("report_json") if report else None,
            "records": records,
            "sources": sources,
            "exported_at": datetime.now(UTC).isoformat(),
        }
        data = json.dumps(payload, indent=2, ensure_ascii=False).encode("utf-8")
        target.write_bytes(data)
        return filename, target, len(data)

    if fmt == "csv":
        filename = f"{safe_slug}_{ts}.csv"
        target = out_dir / filename
        buf = io.StringIO()
        headers = list(flat_rows[0].keys()) if flat_rows else ["Name", "Category", "Location", "Website", "Verification"]
        writer = csv.DictWriter(buf, fieldnames=headers)
        writer.writeheader()
        for r in flat_rows:
            writer.writerow(r)
        data = buf.getvalue().encode("utf-8-sig")
        target.write_bytes(data)
        return filename, target, len(data)

    if fmt == "xlsx":
        filename = f"{safe_slug}_{ts}.xlsx"
        target = out_dir / filename
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Records"
        headers = list(flat_rows[0].keys()) if flat_rows else ["Name", "Category", "Location", "Website", "Verification"]
        header_fill = PatternFill(start_color="18181B", end_color="18181B", fill_type="solid")
        header_font = Font(bold=True, color="FFFFFF")
        ws.append(headers)
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(vertical="center")
        for r in flat_rows:
            ws.append([r.get(h, "") for h in headers])
        for col_idx, h in enumerate(headers, start=1):
            max_len = max([len(h)] + [len(str(r.get(h, ""))[:60]) for r in flat_rows])
            ws.column_dimensions[get_column_letter(col_idx)].width = min(48, max(14, max_len + 3))

        # Sources sheet
        ws_src = wb.create_sheet("Sources & Evidence")
        ws_src.append(["Title", "URL", "Domain", "Type", "Official", "Status", "Published", "Error"])
        for col_idx in range(1, 9):
            c = ws_src.cell(row=1, column=col_idx)
            c.fill = header_fill
            c.font = header_font
        for s in sources:
            ws_src.append([
                s.get("title", ""),
                s.get("url", ""),
                s.get("domain", ""),
                s.get("source_type", ""),
                "Yes" if s.get("is_official") else "No",
                s.get("status", ""),
                s.get("published_at") or "",
                s.get("error") or "",
            ])
        for col_idx in range(1, 9):
            ws_src.column_dimensions[get_column_letter(col_idx)].width = 28

        # Report summary sheet if available
        if report and report.get("report_json"):
            ws_rep = wb.create_sheet("Report Summary")
            ws_rep.append(["Section", "Content"])
            ws_rep.cell(row=1, column=1).fill = header_fill
            ws_rep.cell(row=1, column=1).font = header_font
            ws_rep.cell(row=1, column=2).fill = header_fill
            ws_rep.cell(row=1, column=2).font = header_font
            for k, v in (report["report_json"] or {}).items():
                val_str = json.dumps(v, ensure_ascii=False) if isinstance(v, (dict, list)) else str(v)
                ws_rep.append([str(k).replace("_", " ").title(), val_str[:8000]])
            ws_rep.column_dimensions["A"].width = 24
            ws_rep.column_dimensions["B"].width = 80

        wb.save(target)
        return filename, target, target.stat().st_size

    if fmt == "pdf":
        filename = f"{safe_slug}_{ts}.pdf"
        target = out_dir / filename
        data = _build_pdf_bytes(collection.get("title") or "Collect Research Report", report, records)
        target.write_bytes(data)
        return filename, target, len(data)

    if fmt == "docx":
        filename = f"{safe_slug}_{ts}.docx"
        target = out_dir / filename
        data = _build_docx_bytes(collection.get("title") or "Collect Research Report", report, records)
        target.write_bytes(data)
        return filename, target, len(data)

    raise ValueError(f"Unsupported export format '{fmt}'")
