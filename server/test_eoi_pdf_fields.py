import unittest

from utils.eoi_pdf_fields import extract_form_fields, is_signature_payload


class EoiPdfFieldsTests(unittest.TestCase):
    def test_text_and_choices_are_preserved(self):
        fields = {"Applicant": {"/FT": "/Tx", "/V": "Alex"},
                  "Options": {"/FT": "/Ch", "/V": ["One", "Two"]},
                  "Checked": {"/FT": "/Btn", "/V": "/Yes"},
                  "Unchecked": {"/FT": "/Btn", "/V": "/Off"}}
        self.assertEqual(extract_form_fields(fields), [
            {"label": "Applicant", "value": "Alex"},
            {"label": "Options", "value": "One, Two"},
            {"label": "Checked", "value": "/Yes"},
        ])

    def test_non_text_and_oversized_values_are_omitted(self):
        signature = "{'/Type': '/Sig', '/Contents': 'binary'}"
        fields = {"Signature": {"/FT": "/Sig", "/V": {"/Contents": b"data"}},
                  "Legacy": {"/V": signature}, "Object": {"/V": {"a": "b"}},
                  "Large": {"/V": "x" * 20001}}
        self.assertTrue(is_signature_payload(signature))
        self.assertEqual(extract_form_fields(fields), [])


if __name__ == "__main__":
    unittest.main()
