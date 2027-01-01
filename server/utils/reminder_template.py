"""Reference artwork with live client and pending document content."""
from html import escape

ASSET_BASE = 'https://crm.pangaeapathways.com/email/pending-documents-v1'


def pending_documents_email(client_name, items):
    rows = ''.join('<tr><td style="padding:12px 22px;border-bottom:1px solid #dce6ef;font-size:15px;line-height:1.6;color:#173b63;word-break:break-word">' + escape(item) + '</td></tr>' for item in items)
    return f'''<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#eef4f9;font-family:Arial,Helvetica,sans-serif;color:#173b63">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px 0">
<!--[if mso]><table role="presentation" width="680" align="center"><tr><td><![endif]-->
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:680px;background-color:#ffffff;border:1px solid #d8e3ee">
<tr><td style="padding:0;font-size:0;line-height:0"><img src="{ASSET_BASE}/header.png" width="680" alt="Pangaea Pathways — Education | Migration | Contact Us. Reminder: Pending Documents. Please review and submit your required documents." style="display:block;width:100%;max-width:680px;height:auto;border:0"></td></tr>
<tr><td style="padding:28px 7% 0">
<h2 style="margin:0 0 12px;font-size:19px;line-height:1.5;color:#134779">Dear {escape(client_name)},</h2>
<p style="margin:0 0 22px;font-size:14px;line-height:1.8">Please find below the list of documents we are still waiting for. Kindly submit the required documents so we can continue processing your application.</p>
<table width="100%" cellpadding="0" cellspacing="0" style="width:100%;border:1px solid #d4e2ef;background-color:#f2f7fc;border-collapse:collapse">
<thead><tr><th align="left" style="padding:20px 22px;font-size:20px;line-height:1.5;color:#10365e;border-bottom:1px solid #d4e2ef"><span style="font-size:24px;color:#165586">&#128196;</span>&nbsp; Pending Documents</th></tr></thead>
<tbody>{rows}<tr><td height="48" style="height:48px;font-size:0;line-height:0">&nbsp;</td></tr></tbody></table>
</td></tr>
<tr><td height="110" style="height:110px;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:14px 7% 24px;font-size:14px;line-height:1.7">Regards,<br><strong>Pangaea Pathways</strong></td></tr>
<tr><td style="padding:0;font-size:0;line-height:0;background-color:#103b65"><img src="{ASSET_BASE}/footer.png" width="680" alt="Pangaea Pathways — Education and Migration Consultancy. pangaeapathways.com | admin@pangaeapathways.com | Melbourne | Surat. This email is confidential; if received in error, notify the sender and delete it." style="display:block;width:100%;max-width:680px;height:auto;border:0"></td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>'''


def visitor_visa_checklist_email(client_name, attachment_name, application_type="application"):
    client_name = str(client_name or "Client")
    attachment_name = str(attachment_name or "Document checklist PDF")
    application_type = str(application_type or "application")
    instructions = [
        "Ensure all documents are clear, complete and readable.",
        "Provide documents in PDF format wherever possible.",
        "Ensure all documents are valid and up to date.",
    ]
    instruction_rows = "".join(
        f'<tr><td valign="top" style="padding:2px 9px 2px 0;color:#12608f;font-size:15px">&#8226;</td>'
        f'<td style="padding:2px 0;font-size:14px;line-height:1.6;color:#173b63">{escape(item)}</td></tr>'
        for item in instructions
    )
    html_content = f'''<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#eef4f9;font-family:Arial,Helvetica,sans-serif;color:#173b63">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px 0">
<!--[if mso]><table role="presentation" width="680" align="center"><tr><td><![endif]-->
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:680px;background-color:#ffffff;border:1px solid #d8e3ee">
<tr><td style="padding:20px 7%;border-bottom:3px solid #173b63"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:18px;font-weight:bold;letter-spacing:1px;color:#173b63">PANGAEA PATHWAYS</td><td align="right" style="font-size:12px;color:#52677f">Education &nbsp; | &nbsp; Migration &nbsp; | &nbsp; Contact Us</td></tr></table></td></tr>
<tr><td style="padding:26px 7% 14px;background-color:#eaf3fb"><h1 style="margin:0 0 7px;font-size:27px;line-height:1.25;color:#173b63">Document Checklist</h1><p style="margin:0 0 7px;font-size:14px;font-weight:bold;color:#12608f">Your application starts here.</p><p style="margin:0;font-size:14px;line-height:1.6">Please review the checklist and prepare the required documents for your application.</p></td></tr>
<tr><td style="padding:20px 7% 0">
<h2 style="margin:0 0 10px;font-size:18px;line-height:1.5;color:#134779">Dear {escape(client_name)},</h2>
<p style="margin:0 0 9px;font-size:14px;line-height:1.7">Please find attached the document checklist for your {escape(application_type)}.</p>
<p style="margin:0 0 14px;font-size:14px;line-height:1.7">Kindly review the checklist and provide all applicable documents at your earliest convenience.</p>
<p style="margin:0 0 5px;font-size:14px;font-weight:bold">Important instructions:</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:14px">{instruction_rows}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border:1px solid #d4e2ef;border-radius:8px;background-color:#f2f7fc"><tr><td width="40" valign="middle" style="padding:11px 0 11px 13px;font-size:20px;color:#165586">&#128196;</td><td style="padding:10px 12px 10px 0;font-size:13px;line-height:1.55;color:#173b63"><strong>Attachment</strong><br>{escape(attachment_name)}</td></tr></table>
</td></tr>
<tr><td style="padding:16px 7% 24px;font-size:14px;line-height:1.7">Should you require assistance, please feel free to contact us.<br><br>Kind regards,<br><strong>Pangaea Pathways Team</strong></td></tr>
<tr><td style="padding:0;font-size:0;line-height:0;background-color:#103b65"><img src="{ASSET_BASE}/footer.png" width="680" alt="Pangaea Pathways - Education and Migration Consultancy. This email is confidential." style="display:block;width:100%;max-width:680px;height:auto;border:0"></td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>'''
    text_content = (
        "Document Checklist\nYour application starts here.\n\n"
        "Please review the checklist and prepare the required documents for your application.\n\n"
        f"Dear {client_name},\n\n"
        f"Please find attached the document checklist for your {application_type}.\n"
        "Kindly review the checklist and provide all applicable documents at your earliest convenience.\n\n"
        "Important instructions:\n"
        + "\n".join(f"- {item}" for item in instructions)
        + f"\n\nAttachment\n{attachment_name}\n\n"
        "Should you require assistance, please feel free to contact us.\n\n"
        "Kind regards,\nPangaea Pathways Team"
    )
    return html_content, text_content

