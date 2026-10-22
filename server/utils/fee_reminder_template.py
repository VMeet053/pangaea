"""Outstanding fee reminders using the supplied Pangaea artwork."""
from html import escape
from datetime import date

ASSET_BASE = 'https://crm.pangaeapathways.com/email/outstanding-fees-v1'


def outstanding_fees_email(client_name, items, invoices, fee_details=None):
    if fee_details is None:
        fee_details = {}
    if not isinstance(fee_details, dict):
        raise ValueError('Invalid fee details.')
    invoice_map = {invoice['number']: invoice for invoice in invoices}
    rows, descriptions = [], []
    for item in items:
        number = item.split(':', 1)[0].strip()
        invoice = invoice_map.get(number)
        if invoice:
            amount = invoice.get('totalAmount', 0) - (invoice.get('paidAmount') or 0)
            if invoice.get('status') in ('PAID', 'VOID') or amount <= 0:
                raise ValueError(f'{number} is no longer outstanding. Remove it before sending.')
            amount_label = f"{invoice.get('currency') or ''} {amount:,.2f}".strip()
            due = str(invoice.get('dueDate') or 'Not specified')
            cells = [number, amount_label, due]
            descriptions.append(f'Invoice: {number} | Outstanding amount: {amount_label} | Due date: {due}')
            rows.append('<tr>' + ''.join(f'<td style="padding:16px 10px;border:1px solid #d5e5f3;font-size:14px;word-break:break-word">{escape(cell)}</td>' for cell in cells) + '</tr>')
        else:
            details = fee_details.get(item, {})
            if not isinstance(details, dict):
                raise ValueError('Invalid fee details.')
            number = details.get('invoiceNumber')
            due = details.get('dueDate')
            if not isinstance(number, str) or not number.strip() or len(number) > 100:
                raise ValueError(f'Enter an invoice number for {item}, or select an existing invoice.')
            try:
                due = date.fromisoformat(due).strftime('%d-%m-%Y')
            except (TypeError, ValueError):
                raise ValueError(f'Enter a valid due date for {item}.')
            cells = [number.strip(), item, due]
            descriptions.append(f'Invoice: {number.strip()} | Outstanding amount: {item} | Due date: {due}')
            rows.append('<tr>' + ''.join(f'<td style="padding:16px 10px;border:1px solid #d5e5f3;font-size:14px;word-break:break-word">{escape(cell)}</td>' for cell in cells) + '</tr>')
    text = (f'Dear {client_name},\n\nI hope you are doing well.\n\n'
            'This is a friendly reminder that the following fees relating to your application are currently outstanding:\n\n'
            + '\n'.join(descriptions) + '\n\nKindly arrange payment at your earliest convenience and confirm once payment has been completed. '
            'If you have already paid, please send us the payment receipt so we can update our records.\n\n'
            'Please contact our team if you need assistance.\n\nThank you for your prompt attention.\n\nKind regards,\nPangaea Pathways Team')
    html = f'''<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background-color:#eef4f9;font-family:Arial,Helvetica,sans-serif;color:#112d52">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px 0">
<!--[if mso]><table role="presentation" width="680"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:680px;background-color:#ffffff;border:1px solid #dae5ef">
<tr><td style="font-size:0;padding:0"><img src="{ASSET_BASE}/header.png" width="680" alt="Pangaea Pathways — Outstanding Fees Payment Reminder" style="display:block;width:100%;max-width:680px;height:auto;border:0"></td></tr>
<tr><td style="padding:22px 7%;font-size:14px;line-height:1.8">
<h2 style="margin:0 0 12px;font-size:20px;color:#10365e">Dear {escape(client_name)},</h2>
<p>I hope you are doing well.</p><p>This is a friendly reminder that the following fee(s) relating to your application are currently <strong>outstanding:</strong></p>
<table width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;background-color:#f1f8fe;border:1px solid #cce0f2;color:#10365e">
<thead><tr><th colspan="3" align="left" style="padding:18px;font-size:21px;border:1px solid #cce0f2">&#128196; Outstanding Fees</th></tr>
<tr><th style="padding:14px 6px;font-size:11px;border:1px solid #d5e5f3">INVOICE NUMBER</th><th style="padding:14px 6px;font-size:11px;border:1px solid #d5e5f3">OUTSTANDING AMOUNT</th><th style="padding:14px 6px;font-size:11px;border:1px solid #d5e5f3">DUE DATE</th></tr></thead>
<tbody>{''.join(rows)}</tbody></table>
<p>Kindly arrange payment of the above outstanding fee(s) at your earliest convenience and <strong>confirm with us once the payment has been completed.</strong></p>
<p>If you have already made the payment, please disregard this reminder and send us the payment receipt or confirmation so we can update our records.</p>
<p>Should you have any questions or require assistance regarding the payment, please do not hesitate to contact our team.</p>
<p>Thank you for your prompt attention.</p><p style="margin-bottom:0">Kind regards,<br><strong>Pangaea Pathways Team</strong></p></td></tr>
<tr><td style="padding:0;font-size:0"><img src="{ASSET_BASE}/footer.png" width="680" alt="Pangaea Pathways — info@pangaeapathways.com | Melbourne | Surat. Confidential email: notify the sender if received in error." style="display:block;width:100%;max-width:680px;height:auto;border:0"></td></tr>
</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>'''
    return html, text
