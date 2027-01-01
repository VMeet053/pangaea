import base64
import io
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from bson import ObjectId
from fastapi import HTTPException
from routes import finance


class InvoiceEmailTests(unittest.TestCase):
    def setUp(self):
        self.invoice = {"_id": ObjectId(), "number": "INV-1", "leadId": ObjectId()}
        self.lead = {"fullName": "Client", "email": "old@example.com", "emailAddresses": [
            {"emailAddress": "preferred@example.com", "isPreferred": True}]}
        self.user = {"role": "CEO", "_id": ObjectId()}

    def test_preferred_and_manual_addresses(self):
        self.assertEqual(finance._invoice_client_email(self.invoice, self.lead), "preferred@example.com")
        self.assertEqual(finance._invoice_client_email({"clientEmail": "manual@example.com"}), "manual@example.com")
        self.assertEqual(finance._invoice_client_email({"clientEmail": "invalid"}), "")

    def test_pdf_is_attached_to_registered_recipient(self):
        with patch.object(finance, "_scoped_invoice", return_value=self.invoice), \
             patch.object(finance, "_invoice_pdf_data", return_value=(self.lead, io.BytesIO(b"%PDF-test"))), \
             patch.object(finance, "send_reminder_email", return_value=(True, "accepted")) as send:
            result = finance.send_invoice_email(str(self.invoice["_id"]), finance.InvoiceEmailRequest(), self.user)
        self.assertEqual(result["recipientEmail"], "preferred@example.com")
        self.assertEqual(send.call_args.args[0], "preferred@example.com")
        attachment = send.call_args.kwargs["attachments"][0]
        self.assertEqual(attachment["filename"], "INV-1.pdf")
        self.assertEqual(base64.b64decode(attachment["content"]), b"%PDF-test")

    def test_missing_email_requires_address_and_saves_supplied_address(self):
        database = SimpleNamespace(invoices=Mock())
        with patch.object(finance, "_scoped_invoice", return_value=self.invoice), \
             patch.object(finance, "_invoice_pdf_data", return_value=({}, io.BytesIO(b"%PDF-test"))), \
             patch.object(finance, "db", database), \
             patch.object(finance, "send_reminder_email", return_value=(True, "accepted")) as send:
            with self.assertRaises(HTTPException) as error:
                finance.send_invoice_email(str(self.invoice["_id"]), finance.InvoiceEmailRequest(), self.user)
            self.assertEqual(error.exception.status_code, 400)
            send.assert_not_called()
            finance.send_invoice_email(str(self.invoice["_id"]), finance.InvoiceEmailRequest(email="new@example.com"), self.user)
            database.invoices.update_one.assert_called_once()
            self.assertEqual(send.call_args.args[0], "new@example.com")

    def test_provider_failure_is_reported(self):
        with patch.object(finance, "_scoped_invoice", return_value=self.invoice), \
             patch.object(finance, "_invoice_pdf_data", return_value=(self.lead, io.BytesIO(b"%PDF-test"))), \
             patch.object(finance, "send_reminder_email", return_value=(False, "failed")) as send:
            with self.assertRaises(HTTPException) as error:
                finance.send_invoice_email(str(self.invoice["_id"]), finance.InvoiceEmailRequest(), self.user)
            self.assertEqual(error.exception.status_code, 502)
            send.assert_called_once()


if __name__ == "__main__":
    unittest.main()
