import io
import unittest
from pathlib import Path
from pypdf import PdfReader, PdfWriter
from utils.agreements import signature_coordinates


class SignatureCoordinatesTests(unittest.TestCase):
    def test_current_templates_use_existing_pages_and_bounded_boxes(self):
        for kind, filename, expected in [('client', 'client-service-agreement.pdf', '3'),
                                          ('payment', 'payment-agreement.pdf', '1')]:
            content = (Path(__file__).parent / 'assets' / filename).read_bytes()
            coords = signature_coordinates(kind, content, 'client', 'sender')
            page = PdfReader(io.BytesIO(content)).pages[-1]
            for identifier in ['client', 'sender']:
                self.assertEqual(list(coords[identifier]), [expected])
                box = coords[identifier][expected][0]
                self.assertLess(box['llx'], box['urx'])
                self.assertLess(box['lly'], box['ury'])
                self.assertLessEqual(box['urx'], float(page.mediabox.width))
                self.assertLessEqual(box['ury'], float(page.mediabox.height))
            self.assertLess(coords['client'][expected][0]['urx'], coords['sender'][expected][0]['llx'])

    def test_small_uploaded_page_fails_before_provider_request(self):
        writer = PdfWriter()
        writer.add_blank_page(width=100, height=100)
        stream = io.BytesIO()
        writer.write(stream)
        with self.assertRaises(ValueError):
            signature_coordinates('payment', stream.getvalue(), 'client', 'sender')


if __name__ == '__main__':
    unittest.main()
