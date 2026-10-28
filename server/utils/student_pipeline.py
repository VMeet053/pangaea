from datetime import datetime, timezone
import re

PIPELINE_STAGES = ('Intake', 'Document Collection', 'Review', 'Submitted', 'Biometrics', 'Approved', 'Rejected')
STUDENT_PRODUCTS = ('CANADA', 'USA', 'UK', 'AUSTRALIA')
STUDENT_SERVICE_PATTERN = r'^\s*(student(?: visa)?|study(?: visa)?|application\s*\+\s*student visa(?:\s*-\s*\([^)]*\))?)\s*$'


def student_service(lead):
    def is_student(value):
        return re.fullmatch(STUDENT_SERVICE_PATTERN, str(value or ''), re.IGNORECASE) is not None
    services = lead.get('services') or []
    matched = next((service for service in services if is_student(service.get('serviceType'))), None)
    if matched is not None:
        return matched
    if any(is_student(lead.get(key)) for key in ('preferredVisa', 'visaType', 'serviceType')):
        return services[0] if services else {}
    # Original lead forms store the student package as a product code only.
    # Explicit visa/service types take precedence over this legacy fallback.
    explicit_type = any(str(lead.get(key) or '').strip() for key in ('preferredVisa', 'visaType', 'serviceType'))
    for service in services:
        if not str(service.get('serviceType') or '').strip() and not explicit_type and str(service.get('productLine') or '').strip().upper() in STUDENT_PRODUCTS:
            return service
    if not services and not explicit_type and str(lead.get('productLine') or '').strip().upper() in STUDENT_PRODUCTS:
        return {}
    return None


def ensure_student_case(db, lead, actor_id):
    service = student_service(lead)
    if service is None:
        return False
    lead_id = lead['_id']
    existing = db.immigration_cases.find_one({
        'clientId': {'$in': [lead_id, str(lead_id)]},
        'visaType': {'$regex': r'^(student|student visa|study|study visa)$', '$options': 'i'},
    })
    if existing:
        return False
    now = datetime.now(timezone.utc)
    product = service.get('productLine') or lead.get('productLine') or ''
    country = ({'UK': 'UK', 'USA': 'USA'}.get(product.upper()) or product.replace('_', ' ').title()) if product else lead.get('targetCountryPrimary', '')
    requirements = [('Passport', True), ('Proof of Funds', True), ('Application Form', True),
                    ('Letter of Acceptance', True), ('Academic Transcripts', False), ('IELTS/Language Test', False)]
    case = {
        '_id': lead_id, 'clientId': lead_id, 'trackingId': f'CASE-{str(lead_id).upper()}',
        'pipelineStage': 'Intake', 'stage': 'Intake', 'visaType': 'Student',
        'targetCountry': country, 'productLine': product,
        'assignedAgentId': service.get('assignTo') or lead.get('ownerId') or actor_id,
        'documents': [dict(documentName=name, isMandatory=mandatory, status='Pending Upload',
                           fileUrl=None, rejectionReason=None, uploadedAt=None) for name, mandatory in requirements],
        'createdAt': now, 'updatedAt': now, 'source': 'student-lead',
    }
    result = db.immigration_cases.update_one({'_id': lead_id}, {'$setOnInsert': case}, upsert=True)
    return result.upserted_id is not None
