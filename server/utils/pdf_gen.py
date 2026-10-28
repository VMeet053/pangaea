"""Country-specific branded invoice PDFs, including bundled logo and paginated rows."""
from datetime import datetime
from pathlib import Path
from html import escape
import io
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, KeepTogether

NAVY = colors.HexColor("#213c63")
MUTED = colors.HexColor("#687386")
PALE_BLUE = colors.HexColor("#e8eef5")
GRID = colors.HexColor("#d3dbe6")

def format_date(value):
    if not value:
        return "-"
    if isinstance(value, datetime):
        return value.strftime("%d/%m/%Y")
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).strftime("%d/%m/%Y")
    except ValueError:
        try:
            return datetime.strptime(str(value), "%Y-%m-%d").strftime("%d/%m/%Y")
        except ValueError:
            return str(value)

def money(currency, amount):
    return f"{currency} {float(amount or 0):,.2f}"

def generate_invoice_pdf(invoice_data, lead_data, lines_data):
    buffer = io.BytesIO()
    lead_data = lead_data or {}
    width, height = letter
    left, right = 46, width - 46
    available = right - left
    currency = invoice_data.get("currency") or "INR"
    country = str(invoice_data.get("issuerCountry") or "India").strip().lower()
    india = country in ("india", "in", "ind")
    created, due = format_date(invoice_data.get("createdAt")), format_date(invoice_data.get("dueDate"))
    logo = Path(__file__).resolve().parents[1] / "assets" / "invoice-logo.png"
    style = ParagraphStyle("Invoice", fontName="Helvetica", fontSize=9, leading=13, textColor=NAVY)
    small = ParagraphStyle("Small", parent=style, fontSize=8, leading=12)
    white = ParagraphStyle("Header", parent=small, textColor=colors.white, fontName="Helvetica-Bold")
    def para(value, fmt=style):
        return Paragraph(escape(str(value or "")).replace("\n", "<br/>"), fmt)
    address = (["Office No. 156, Opera Business Hub", "Lajamni Chowk, Maruti Dham Society", "Mota Varachha, Surat, Gujarat 394101", "GSTIN: 24AAOPP1962G1ZJ"] if india else
               ["7 Rayer Walk", "Tarneit VIC 3029", "ABN: 34 692 268 956"])
    def page_header(pdf, doc):
        pdf.saveState()
        pdf.drawImage(str(logo), left, height-95, width=65, height=65, preserveAspectRatio=True, mask="auto")
        pdf.setFillColor(NAVY); pdf.setFont("Helvetica-Bold", 13)
        pdf.drawString(left+72, height-65, "PANGAEA PATHWAYS")
        pdf.setFillColor(MUTED); pdf.setFont("Helvetica-Oblique", 8)
        pdf.drawString(left+76, height-79, "Visa & Immigration Consultancy")
        pdf.setFillColor(NAVY); pdf.setFont("Helvetica-Bold", 20)
        pdf.drawRightString(right, height-49, "INVOICE")
        pdf.setFont("Helvetica", 8)
        for index, (label, value) in enumerate([("INVOICE NO.", invoice_data.get("number", "-")), ("INVOICE DATE.", created), ("DUE DATE.", due)]):
            y=height-72-index*15
            pdf.setFillColor(MUTED); pdf.drawString(right-174,y,label)
            pdf.setFillColor(NAVY); pdf.drawRightString(right,y,str(value))
        for index, value in enumerate(address):
            pdf.setFont("Helvetica-Bold" if index==len(address)-1 else "Helvetica",8)
            pdf.drawString(left,height-112-index*12,value)
        pdf.setStrokeColor(NAVY); pdf.setLineWidth(2); pdf.line(left,height-178,right,height-178)
        pdf.setStrokeColor(GRID);pdf.setLineWidth(.5);pdf.line(left,44,right,44)
        footer = "Pangaea Pathways - " + " - ".join(address)
        footer_style=ParagraphStyle("Footer",parent=small,fontSize=6.5,leading=9,alignment=1,textColor=MUTED)
        text=para(footer,footer_style); _,fh=text.wrap(available,30);text.drawOn(pdf,left,40-fh)
        pdf.setFont("Helvetica",6);pdf.drawRightString(right,10,f"Page {doc.page}")
        pdf.restoreState()
    doc=SimpleDocTemplate(buffer,pagesize=letter,leftMargin=left-6,rightMargin=40,topMargin=194,bottomMargin=65)
    bill="\n".join(str(v) for v in [lead_data.get("fullName") or "-",lead_data.get("phone"),lead_data.get("email")] if v)
    service=invoice_data.get("serviceType") or lead_data.get("visaType") or lead_data.get("productLine") or "Visa & Immigration Consultancy"
    info=Table([[Paragraph("<b>BILL TO</b>",small),Paragraph("<b>SERVICE TYPE</b>",small)],[para(bill),para(service)]],colWidths=[available*.64,available*.36],hAlign="LEFT")
    info.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),0),("BOTTOMPADDING",(0,0),(-1,-1),7)]))
    story=[info,Spacer(1,22)]
    rows=[[para("DATE",white),para("DESCRIPTION",white),para(f"AMOUNT ({currency})",white)]]
    subtotal=gst_total=0
    rates=set()
    for line in lines_data or []:
        qty=float(line.get("quantity",1) or 0);net=qty*float(line.get("unitExGst",0) or 0)
        rate=float(line.get("gstRatePct",0) or 0);gst=net*rate/100
        subtotal+=net;gst_total+=gst;rates.add(rate)
        description=str(line.get("description") or "")
        if qty!=1: description+=f" (Qty: {qty:g})"
        rows.append([para(created,small),para(description,small),para(money(currency,net+gst),small)])
    table=Table(rows,colWidths=[74,available-190,116],repeatRows=1,hAlign="LEFT")
    table.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),NAVY),("GRID",(0,1),(-1,-1),.5,GRID),("VALIGN",(0,0),(-1,-1),"TOP"),("TOPPADDING",(0,0),(-1,-1),8),("BOTTOMPADDING",(0,0),(-1,-1),8)]))
    story.append(table)
    gst_label=f"GST ({next(iter(rates)):g}%)" if len(rates)==1 else "GST (mixed rates)" if rates else "GST"
    total=subtotal+gst_total; paid=float(invoice_data.get("paidAmount") or 0)
    totals=[["Subtotal",money(currency,subtotal)],[gst_label,money(currency,gst_total)]]
    if paid: totals.extend([["Invoice total",money(currency,total)],["Paid",money(currency,paid)]])
    totals.append(["TOTAL DUE",money(currency,max(0,total-paid))])
    summary=Table(totals,colWidths=[available-140,140],hAlign="LEFT")
    summary.setStyle(TableStyle([("FONTNAME",(0,0),(-1,-1),"Helvetica"),("FONTSIZE",(0,0),(-1,-1),9),("TEXTCOLOR",(0,0),(-1,-1),NAVY),("ALIGN",(0,0),(-1,-1),"RIGHT"),("TOPPADDING",(0,0),(-1,-1),7),("BOTTOMPADDING",(0,0),(-1,-1),7),("BACKGROUND",(0,-1),(-1,-1),PALE_BLUE),("FONTNAME",(0,-1),(-1,-1),"Helvetica-Bold")]))
    story.append(KeepTogether([Spacer(1,18),summary]))
    if invoice_data.get("notes"):
        story.extend([Spacer(1,16),para("Notes",small),para(invoice_data["notes"],small)])
    story.extend([Spacer(1,38),Paragraph("<i>Thank you for choosing Pangaea Pathways.</i>",small)])
    doc.build(story,onFirstPage=page_header,onLaterPages=page_header)
    buffer.seek(0)
    return buffer
