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


def visitor_visa_checklist_email(client_name, items):
    grouped_items = {}
    for value in items:
        category, separator, item = value.partition('::')
        if not separator:
            category, item = 'Additional Documents', category
        grouped_items.setdefault(category, []).append(item)

    sections = []
    text_sections = []
    for category, category_items in grouped_items.items():
        rows = ''.join(
            '<tr><td style="padding:9px 14px;border-bottom:1px solid #dce6ef;font-size:14px;line-height:1.6;color:#173b63;word-break:break-word">'
            + escape(item) + '</td></tr>'
            for item in category_items
        )
        sections.append(
            '<h3 style="margin:24px 0 8px;font-size:16px;line-height:1.5;color:#134779">'
            + escape(category)
            + '</h3><table width="100%" cellpadding="0" cellspacing="0" style="width:100%;border:1px solid #d4e2ef;background-color:#f7faff;border-collapse:collapse"><tbody>'
            + rows + '</tbody></table>'
        )
        text_sections.append(category + '\n' + '\n'.join('- ' + item for item in category_items))

    html_content = f'''<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#eef4f9;font-family:Arial,Helvetica,sans-serif;color:#173b63">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px 0">
<!--[if mso]><table role="presentation" width="680" align="center"><tr><td><![endif]-->
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:680px;background-color:#ffffff;border:1px solid #d8e3ee">
<tr><td style="padding:0;font-size:0;line-height:0"><img src="{ASSET_BASE}/header.png" width="680" alt="Pangaea Pathways - Australian Visitor Visa Subclass 600 Document Checklist" style="display:block;width:100%;max-width:680px;height:auto;border:0"></td></tr>
<tr><td style="padding:28px 7% 0">
<h2 style="margin:0 0 12px;font-size:19px;line-height:1.5;color:#134779">Dear {escape(client_name)},</h2>
<p style="margin:0 0 18px;font-size:14px;line-height:1.8">Please review the selected documents for your Australian Visitor Visa (Subclass 600) application. Items are grouped by checklist section for easy reference.</p>
{''.join(sections)}
</td></tr>
<tr><td style="padding:26px 7% 24px;font-size:14px;line-height:1.7">Please contact us if you need assistance.<br><br>Regards,<br><strong>Pangaea Pathways</strong></td></tr>
<tr><td style="padding:0;font-size:0;line-height:0;background-color:#103b65"><img src="{ASSET_BASE}/footer.png" width="680" alt="Pangaea Pathways - Education and Migration Consultancy. This email is confidential." style="display:block;width:100%;max-width:680px;height:auto;border:0"></td></tr>
</table><!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>'''
    text_content = (
        f"Dear {client_name},\n\n"
        "Please review the selected documents for your Australian Visitor Visa (Subclass 600) application.\n\n"
        + '\n\n'.join(text_sections)
        + "\n\nPlease contact us if you need assistance.\n\nRegards,\nPangaea Pathways"
    )
    return html_content, text_content

