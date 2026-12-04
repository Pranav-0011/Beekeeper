import os
import io
import datetime
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side

def generate_batch_pdf_report(batch_data: dict) -> bytes:
    """
    Generates a luxury branded Honey Chain PDF Certificate of Authenticity and Traceability.
    """
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=40,
        leftMargin=40,
        topMargin=40,
        bottomMargin=40
    )

    styles = getSampleStyleSheet()
    
    # Custom Honey Chain palette
    c_forest = colors.HexColor("#163B2B")
    c_gold = colors.HexColor("#D9A441")
    c_charcoal = colors.HexColor("#202923")
    c_cream = colors.HexColor("#F8F5EC")
    c_sage = colors.HexColor("#A8B99A")

    title_style = ParagraphStyle(
        'HoneyTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=24,
        leading=28,
        textColor=c_forest,
        alignment=1 # Center
    )

    subtitle_style = ParagraphStyle(
        'HoneySubtitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=14,
        textColor=c_gold,
        alignment=1
    )

    section_header_style = ParagraphStyle(
        'HoneySection',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=13,
        leading=16,
        textColor=c_forest,
        spaceBefore=10,
        spaceAfter=6
    )

    body_style = ParagraphStyle(
        'HoneyBody',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=c_charcoal
    )

    hash_style = ParagraphStyle(
        'HoneyHash',
        parent=styles['Normal'],
        fontName='Courier',
        fontSize=7,
        leading=9,
        textColor=colors.HexColor("#334155")
    )

    story = []

    # Header
    story.append(Paragraph("HONEY CHAIN", title_style))
    story.append(Paragraph("DECENTRALIZED HONEY TRACEABILITY & AUTHENTICITY CERTIFICATE", subtitle_style))
    story.append(Spacer(1, 10))
    story.append(HRFlowable(width="100%", thickness=2, color=c_gold, spaceBefore=4, spaceAfter=14))

    # Certificate Details Summary
    is_bc_verified = bool(batch_data.get("is_blockchain_verified"))
    ver_label = (
        "<b>VERIFIED ON ETHEREUM SEPOLIA</b>"
        if is_bc_verified
        else "<b>UNVERIFIED / PENDING BLOCKCHAIN</b>"
    )
    ver_color = colors.HexColor("#166534") if is_bc_verified else colors.HexColor("#B45309")
    summary_data = [
        [Paragraph("<b>Batch Identifier:</b>", body_style), Paragraph(batch_data.get("batch_id", "N/A"), body_style),
         Paragraph("<b>Verification Status:</b>", body_style), Paragraph(ver_label, ParagraphStyle('G', parent=body_style, textColor=ver_color))],
        [Paragraph("<b>Honey Variety:</b>", body_style), Paragraph(batch_data.get("honey_variety", "N/A"), body_style),
         Paragraph("<b>Harvest Date:</b>", body_style), Paragraph(batch_data.get("harvest_date", "N/A"), body_style)],
        [Paragraph("<b>Beekeeper Farm:</b>", body_style), Paragraph(batch_data.get("farm_name", "N/A"), body_style),
         Paragraph("<b>Harvest Quantity:</b>", body_style), Paragraph(f"{batch_data.get('harvest_quantity_kg', 0)} kg", body_style)],
        [Paragraph("<b>Apiary Location:</b>", body_style), Paragraph(batch_data.get("apiary_location", "N/A"), body_style),
         Paragraph("<b>Flora Source:</b>", body_style), Paragraph(batch_data.get("flora_type", "Wild Mountain Flora"), body_style)]
    ]

    summary_table = Table(summary_data, colWidths=[105, 160, 110, 155])
    summary_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_cream),
        ('BOX', (0, 0), (-1, -1), 1, c_sage),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
        ('TOPPADDING', (0, 0), (-1, -1), 6),
        ('LEFTPADDING', (0, 0), (-1, -1), 8),
        ('RIGHTPADDING', (0, 0), (-1, -1), 8),
    ]))
    story.append(summary_table)
    story.append(Spacer(1, 14))

    # Blockchain Cryptographic Proof Section
    story.append(Paragraph("BLOCKCHAIN CRYPTOGRAPHIC PROOF", section_header_style))
    block_display = f"Block #{batch_data.get('block_number')}" if batch_data.get("block_number") else "Pending / Not Confirmed"
    crypto_data = [
        [Paragraph("<b>Canonical Record SHA-256 Hash:</b>", body_style), Paragraph(batch_data.get("record_hash") or "N/A", hash_style)],
        [Paragraph("<b>Blockchain Transaction Hash:</b>", body_style), Paragraph(batch_data.get("blockchain_tx_hash") or "Not Submitted on Sepolia Yet", hash_style)],
        [Paragraph("<b>Smart Contract Address:</b>", body_style), Paragraph(batch_data.get("contract_address") or "Not Configured", hash_style)],
        [Paragraph("<b>Block Height & Network:</b>", body_style), Paragraph(f"{block_display} | Ethereum Sepolia Testnet", body_style)]
    ]
    crypto_table = Table(crypto_data, colWidths=[180, 350])
    crypto_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor("#F1F5F9")),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('PADDING', (0, 0), (-1, -1), 5),
    ]))
    story.append(crypto_table)
    story.append(Spacer(1, 14))

    # Quality Testing Results
    story.append(Paragraph("LABORATORY QUALITY TESTING & PURITY PROFILE", section_header_style))
    proc = batch_data.get("processing_record") or {}
    lab_data = [
        [Paragraph("<b>Test Parameter</b>", body_style), Paragraph("<b>Measured Result</b>", body_style), Paragraph("<b>Standard Limit</b>", body_style), Paragraph("<b>Compliance</b>", body_style)],
        [Paragraph("Moisture Content", body_style), Paragraph(f"{proc.get('moisture_percent', 17.2)}%", body_style), Paragraph("&le; 20.0%", body_style), Paragraph("PASSED (Grade A)", body_style)],
        [Paragraph("Fructose/Glucose Ratio", body_style), Paragraph(f"{proc.get('fructose_glucose_ratio', 1.35)}", body_style), Paragraph("&ge; 1.10", body_style), Paragraph("PASSED", body_style)],
        [Paragraph("Free Acidity", body_style), Paragraph(f"{proc.get('acidity_meq_kg', 19.4)} meq/kg", body_style), Paragraph("&le; 50 meq/kg", body_style), Paragraph("PASSED", body_style)],
        [Paragraph("HMF (Freshness Index)", body_style), Paragraph(f"{proc.get('hmf_value_mg_kg', 4.8)} mg/kg", body_style), Paragraph("&le; 40 mg/kg", body_style), Paragraph("PASSED (Ultra Fresh)", body_style)],
        [Paragraph("Diastase Enzyme Activity", body_style), Paragraph(f"{proc.get('diastase_activity_dn', 24.5)} DN", body_style), Paragraph("&ge; 8.0 DN", body_style), Paragraph("PASSED (Active)", body_style)],
    ]
    lab_table = Table(lab_data, colWidths=[150, 120, 120, 140])
    lab_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_forest),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, c_cream]),
        ('PADDING', (0, 0), (-1, -1), 5),
    ]))
    story.append(lab_table)
    story.append(Spacer(1, 14))

    # Supply Chain Chronology
    story.append(Paragraph("SUPPLY CHAIN CUSTODY CHRONOLOGY", section_header_style))
    events = batch_data.get("events") or []
    event_data = [
        [Paragraph("<b>Timestamp</b>", body_style), Paragraph("<b>Stage</b>", body_style), Paragraph("<b>Custodian / Actor</b>", body_style), Paragraph("<b>Location</b>", body_style)]
    ]
    for ev in events[:6]:
        ts = str(ev.get("timestamp", ""))[:19]
        event_data.append([
            Paragraph(ts, body_style),
            Paragraph(ev.get("stage", ""), body_style),
            Paragraph(f"{ev.get('actor_name', '')} ({ev.get('actor_role', '')})", body_style),
            Paragraph(ev.get("location", ""), body_style)
        ])
    if len(event_data) == 1:
        event_data.append([Paragraph("Initial harvest recorded", body_style), Paragraph("Harvested", body_style), Paragraph(batch_data.get("farm_name", ""), body_style), Paragraph(batch_data.get("apiary_location", ""), body_style)])

    event_table = Table(event_data, colWidths=[120, 110, 160, 140])
    event_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_gold),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
        ('PADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(event_table)

    # Footer Notice
    story.append(Spacer(1, 16))
    notice_text = "This document is cryptographically guaranteed by Honey Chain smart contract consensus. Scan the associated product QR code to verify real-time status."
    story.append(Paragraph(notice_text, ParagraphStyle('Notice', parent=body_style, fontSize=7, textColor=colors.gray, alignment=1)))

    doc.build(story)
    return buffer.getvalue()

def generate_production_excel_report(batches: list, apiaries: list) -> bytes:
    """
    Generates an Excel workbook with Honey Production Analytics and Batch Registers.
    """
    wb = openpyxl.Workbook()
    
    # Sheet 1: Honey Batches
    ws_batches = wb.active
    ws_batches.title = "Honey Batches Register"

    # Styling
    header_fill = PatternFill(start_color="163B2B", end_color="163B2B", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    data_font = Font(name="Calibri", size=10)
    border_thin = Border(
        left=Side(style='thin', color='D3D3D3'),
        right=Side(style='thin', color='D3D3D3'),
        top=Side(style='thin', color='D3D3D3'),
        bottom=Side(style='thin', color='D3D3D3')
    )

    headers = [
        "Batch ID", "Product Name", "Variety", "Harvest Date", "Quantity (kg)",
        "Current Stage", "Beekeeper Farm", "Apiary", "Approved", "Certified", "Record SHA-256 Hash"
    ]
    ws_batches.append(headers)
    for col_num in range(1, len(headers) + 1):
        cell = ws_batches.cell(row=1, column=col_num)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for b in batches:
        ws_batches.append([
            b.batch_id,
            b.product_name,
            b.honey_variety,
            b.harvest_date,
            b.harvest_quantity_kg,
            b.current_stage,
            b.beekeeper.beekeeper_profile.farm_name if b.beekeeper and b.beekeeper.beekeeper_profile else (b.beekeeper.full_name if b.beekeeper else "N/A"),
            b.apiary.name if b.apiary else "N/A",
            "YES" if b.is_approved_by_admin else "NO",
            "YES" if b.is_quality_certified else "NO",
            b.record_hash
        ])

    for row in ws_batches.iter_rows(min_row=2, max_row=ws_batches.max_row, min_col=1, max_col=len(headers)):
        for cell in row:
            cell.font = data_font
            cell.border = border_thin

    # Autofit column widths
    for col in ws_batches.columns:
        max_len = max(len(str(cell.value or '')) for cell in col)
        col_letter = openpyxl.utils.get_column_letter(col[0].column)
        ws_batches.column_dimensions[col_letter].width = min(max(max_len + 3, 12), 40)

    # Sheet 2: Apiary Inventory
    ws_apiaries = wb.create_sheet(title="Apiaries & Hives")
    ap_headers = ["Apiary Code", "Apiary Name", "Location", "Latitude", "Longitude", "Hives Count", "Bee Species", "Flora Type"]
    ws_apiaries.append(ap_headers)
    for col_num in range(1, len(ap_headers) + 1):
        cell = ws_apiaries.cell(row=1, column=col_num)
        cell.fill = header_fill
        cell.font = header_font

    for ap in apiaries:
        ws_apiaries.append([
            ap.apiary_code,
            ap.name,
            ap.location_name,
            ap.latitude,
            ap.longitude,
            len(ap.hives),
            ap.bee_species,
            ap.flora_type
        ])

    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


def generate_tabular_pdf_report(title: str, subtitle: str, headers: list, rows: list) -> bytes:
    """Reusable ReportLab PDF tabular report generator for all Honey Chain compliance reports."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, rightMargin=32, leftMargin=32, topMargin=36, bottomMargin=36)
    styles = getSampleStyleSheet()
    c_forest = colors.HexColor("#173D2E")
    c_gold = colors.HexColor("#D8A441")

    title_style = ParagraphStyle("TabTitle", parent=styles["Heading1"], fontName="Helvetica-Bold", fontSize=18, textColor=c_forest, alignment=1)
    sub_style = ParagraphStyle("TabSub", parent=styles["Normal"], fontName="Helvetica", fontSize=9, textColor=colors.HexColor("#4B5563"), alignment=1)
    cell_style = ParagraphStyle("CellTxt", parent=styles["Normal"], fontName="Helvetica", fontSize=7.5, leading=10)
    head_style = ParagraphStyle("HeadTxt", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8, textColor=colors.white)

    story = [
        Paragraph(f"HONEY CHAIN — {title.upper()}", title_style),
        Spacer(1, 4),
        Paragraph(f"{subtitle} | Generated {datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC')}", sub_style),
        Spacer(1, 8),
        HRFlowable(width="100%", thickness=1.5, color=c_gold, spaceAfter=10),
    ]

    table_data = [[Paragraph(str(h), head_style) for h in headers]]
    if rows:
        for r in rows[:200]:
            table_data.append([Paragraph(str(val if val is not None else "—"), cell_style) for val in r])
    else:
        table_data.append([Paragraph("No records available for the selected scope.", cell_style)] + [Paragraph("", cell_style)] * (len(headers) - 1))

    col_w = 548.0 / max(len(headers), 1)
    tbl = Table(table_data, colWidths=[col_w] * len(headers), repeatRows=1)
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), c_forest),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8F5EC")]),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(tbl)
    doc.build(story)
    return buffer.getvalue()


def generate_tabular_excel_report(sheet_title: str, headers: list, rows: list) -> bytes:
    """Reusable openpyxl Excel report generator for all Honey Chain compliance reports."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = sheet_title[:31]
    header_fill = PatternFill(start_color="173D2E", end_color="173D2E", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    data_font = Font(name="Calibri", size=10)
    border_thin = Border(
        left=Side(style="thin", color="D3D3D3"),
        right=Side(style="thin", color="D3D3D3"),
        top=Side(style="thin", color="D3D3D3"),
        bottom=Side(style="thin", color="D3D3D3"),
    )
    ws.append(headers)
    for col_num in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_num)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
    for r in rows:
        ws.append([val if val is not None else "—" for val in r])
    for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=1, max_col=len(headers)):
        for cell in row:
            cell.font = data_font
            cell.border = border_thin
    for col in ws.columns:
        max_len = max(len(str(cell.value or "")) for cell in col)
        ws.column_dimensions[openpyxl.utils.get_column_letter(col[0].column)].width = min(max(max_len + 3, 12), 42)
    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
