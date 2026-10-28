from pathlib import Path
from unittest import TestCase, main
from utils.fee_reminder_template import outstanding_fees_email


class FeeReminderTests(TestCase):
    def test_current_invoice_amount_and_due_date_replace_stale_label(self):
        html, text = outstanding_fees_email('<Client>', ['INV-1: Student — INR 59000.00'],
            [{'number': 'INV-1', 'currency': 'INR', 'totalAmount': 59000, 'paidAmount': 10000,
              'dueDate': '2026-10-31', 'status': 'PARTIAL'}])
        self.assertIn('Dear &lt;Client&gt;', html)
        self.assertIn('INR 49,000.00', html)
        self.assertIn('2026-10-31', text)
        self.assertNotIn('59000', html)
        for name in ('header.png', 'footer.png'):
            self.assertTrue((Path(__file__).parent.parent / 'client/public/email/outstanding-fees-v1' / name).is_file())

    def test_paid_or_void_invoice_cannot_trigger_reminder(self):
        for status in ('PAID', 'VOID'):
            with self.subTest(status=status), self.assertRaises(ValueError):
                outstanding_fees_email('Client', ['INV-1: fee'], [{'number': 'INV-1', 'totalAmount': 10, 'status': status}])

    def test_custom_fees_preserved_without_invented_due_date(self):
        item = 'Visa fee — AUD 500 & processing'
        html, text = outstanding_fees_email('Client', [item], [], {item: {'invoiceNumber': 'CUSTOM-1', 'dueDate': '2026-10-31'}})
        self.assertIn('AUD 500 &amp; processing', html)
        self.assertIn('AUD 500 & processing', text)
        self.assertNotIn('{{', html)
        self.assertIn('CUSTOM-1', html)
        self.assertIn('31-10-2026', html)
        self.assertNotIn('colspan="3" style="padding:16px', html)

    def test_custom_amount_requires_invoice_number_and_date(self):
        for details in ({}, {'AUD 500': {'invoiceNumber': 'INV-1'}}, {'AUD 500': {'invoiceNumber': 'INV-1', 'dueDate': 'invalid'}}):
            with self.subTest(details=details), self.assertRaises(ValueError):
                outstanding_fees_email('Client', ['AUD 500'], [], details)


if __name__ == '__main__':
    main()
