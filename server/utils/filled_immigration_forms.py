"""Fill official Home Affairs PDFs with the CRM answers supplied for one form."""
from __future__ import annotations

import base64
import io
import re
from pathlib import Path
from typing import Any

from PIL import Image
from pypdf import PdfReader, PdfWriter
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas


FORM_PDF_DIR = Path(__file__).resolve().parents[1] / "assets" / "immigration-forms"

# Answer-key -> official PDF field name. Only mapped answers are written into the official PDF.
FORM_FIELD_MAPS: dict[str, dict[str, str]] = {
    "1002": {
        "parentFamilyName": "ap.name fam", "parentGivenNames": "ap.name giv 01",
        "parentVisaType": "ap.visa", "parentVisaGrantNumber": "ap.visa no 01",
        "parentReferenceNumber": "ap.fm no", "parentResidentialAddress": "ap.resi str",
        "parentResidentialPostcode": "ap.resi hap", "parentCorrespondenceAddress": "ap.corresp str",
        "parentCorrespondencePostcode": "ap.address hap", "parentOfficePhoneCountryCode": "ap.office cc",
        "parentOfficePhoneAreaCode": "ap.office ac", "parentOfficePhoneNumber": "ap.office pn",
        "parentAfterHoursPhoneCountryCode": "ap.after cc", "parentAfterHoursPhoneAreaCode": "ap.after ac",
        "parentAfterHoursPhoneNumber": "ap.after pn", "parentElectronicConsent": "ap.com dimia",
        "parentFaxCountryCode": "ap.fax std", "parentFaxAreaCode": "ap.fax sn",
        "parentFaxNumber": "ap.fax pn", "parentEmail": "ap.email",
        "childHealthExamLast12Months": "ap.health exam", "childHealthExamDetails": "ap.health exam dtl",
        "characterDetails": "ap.ch dtl 1", "assistanceGiven": "ap.help",
        "assistantTitle": "ap.help title", "assistantOtherTitle": "ap.help title other",
        "assistantFamilyName": "ap.help name fam", "assistantGivenNames": "ap.help name giv",
        "assistantAddress": "ap.help resi str", "assistantPostcode": "ap.help resi hap",
        "assistantMobile": "ap.help mob", "assistantOfficePhoneCountryCode": "ap.help office cc",
        "assistantOfficePhoneAreaCode": "ap.help office ac", "assistantOfficePhoneNumber": "ap.help office pn",
        "assistantRegisteredOrExempt": "ap.help mg reg", "assistantPaidOrGifted": "ap.help pay",
        "communicationsRecipient": "ap.com receive", "valuesMainApplicantDate": "ap.avs 1",
        "valuesSigner2Name": "ap.avs nm 1", "valuesSigner3Name": "ap.avs nm 2",
        "valuesSigner4Name": "ap.avs nm 3", "parentDeclarationDate": "ap.dec 1",
        "childDeclarationDate": "ap.dec 2",
        "childFamilyName": "m.name fam", "childGivenNames": "m.name giv", "childSex": "m.sex",
        "childDateOfBirth": "m.dob", "childBirthTown": "m.birth town", "childBirthCountry": "m.birth cntry",
        "childCitizenship": "m.citizen", "childPassportNumber": "m.pass no", "childPassportCountry": "m.pass cntry",
        "childPassportIssueDate": "m.pass doi", "childPassportExpiryDate": "m.pass doe",
        "childPassportIssuer": "m.pass place 1", "childIdentityNumber": "m.identity number",
        "childIdentityCountry": "m.country issue", "childAustraliaArrivalDate": "m.arrival",
        "childVisaGrantNumber": "m.visa no 01", "childResidentialAddress": "m.resi address str",
        "childResidentialPostcode": "m.resi address pc", "childCorrespondenceAddress": "m.address corro str",
        "childCorrespondencePostcode": "m.address corro pc", "childVisaRefused": "m.visa ref",
        "childVisaCancelled": "m.visa cancel", "childOtherVisaDecisionPending": "m.visa wait",
        "childElectronicConsent": "m.com dimia", "childFaxCountryCode": "m.fax std",
        "childFaxAreaCode": "m.fax sn", "childFaxNumber": "m.fax pn", "childEmail": "m.email",
    },
    "1006": {
        "visaReceiptNumber": "ap.recpt no", "mainFamilyName": "ap.name fam", "mainGivenNames": "ap.name giv",
        "mainDateOfBirth": "ap.dob", "mainResidentialAddress": "ap.resi str",
        "mainResidentialPostcode": "ap.resi pc", "passportNumber": "ap.pass no", "passportCountry": "ap.pass cntry",
        "passportIssueDate": "ap.pass doi", "passportExpiryDate": "ap.pass doe", "passportIssuer": "ap.pass place 1",
        "currentVisaClass": "ap.visa clss", "correspondenceAddress": "ap.corresp str",
        "correspondencePostcode": "ap.corresp pc", "visaGrantNumber": "ap.visa grant no",
        "phoneOfficeHours": "ap.off ph", "phoneAfterHours": "ap.after ph", "phoneMobile": "ap.mob",
        "electronicCommunicationConsent": "ap.com dimia", "emailAddress": "ap.email",
        "substantiveVisaType": "ap.visatype", "substantiveVisaLodgedAt": "ap.lodged",
        "substantiveVisaReceiptNumber": "ap.receipt no", "substantiveVisaTrn": "ap.trn",
        "substantiveVisaFileNumber": "ap.file no", "refusalLetterDate": "ap.dorefusal",
        "reviewDecisionLetterDate": "ap.dorevauth", "judicialReviewLodgedDate": "ap.doreviewappl",
        "solicitorName": "ap.name sol", "solicitorPhone": "ap.phone sol ph", "travelDestination": "ap.dest",
        "travelDepartureDate": "ap.dod", "travelReturnDate": "ap.date exp return", "travelPurpose": "ap.trav purp dtl",
        "overseasStayAddress": "ap.resi overs str", "overseasStayFrom": "ap.trav dod",
        "overseasStayTo": "ap.trav dor", "travelCorrespondenceAddress": "ap.cont str",
        "travelCorrespondencePhone": "ap.cont ph", "travelCorrespondenceFrom": "ap.add corro dte fr",
        "travelCorrespondenceTo": "ap.add corro dte to", "healthDetails": "ap.hac dtl",
        "characterDetails": "ap.ch dtl", "assistanceReceived": "ap.help", "assistantTitle": "ap.help title",
        "assistantOtherTitle": "ap.help title other", "assistantFamilyName": "ap.help name fam",
        "assistantGivenNames": "ap.help name giv", "assistantAddress": "ap.help resi str",
        "assistantPostcode": "ap.help resi hap", "assistantOfficePhone": "ap.help office pn",
        "assistantMobile": "ap.help mob", "assistantRegisteredOrExempt": "ap.help mg reg",
        "assistantPaidOrGift": "ap.help pay", "communicationsRecipient": "ap.com receive",
        "paymentReceiptNumber": "ap.payment receipt no", "declarationAcknowledged": "ap.dec agreed",
    },
    "1023": {
        "fullNameFamily": "ap.name fam", "fullNameGiven": "ap.name giv", "dateOfBirth": "ap.dob",
        "birthTown": "ap.birth town", "birthCountry": "ap.birth cntry", "passportNumber": "ap.pass no",
        "passportCountry": "ap.pass cntry", "identityNumber": "ap.indent no", "identityCountry": "ap.ident cntry",
        "citizenship": "ap.cit", "residentialAddress": "ap.resi str", "correspondenceAddress": "ap.corresp str",
        "clientFileNumber": "ap.file no", "otherApplicantsIncluded": "ap.app",
        "incorrectInformationSource": "ap.incorrect info",
        "incorrectInformation1": "ap.info dtl 1", "correctInformation1": "ap.new dtl 1",
        "incorrectInformation2": "ap.info dtl 2", "correctInformation2": "ap.new dtl 2",
        "reasonIncorrect": "ap.info dtl 3", "visaGrantDate": "ap.visa dog", "visaStayPeriod": "ap.visa stay",
        "visaClass": "ap.visa cl", "applicationDate": "ap.app doa", "applicationStayPeriod": "ap.app ldge",
        "applicationVisaClass": "ap.visa cl 1", "applicantSignatureName": "ap.dec 1", "declarationDate": "ap.dec 4",
    },
    "956a": {
        "action": "ap.app", "personCategory": "ap.person rec", "matterType": "ap.appoint",
        "withdrawMatterType": "ap.withdraw assist",
        "homeAffairsClientId": "ap.diac id", "familyName": "ap.name fam", "givenNames": "ap.name giv",
        "dateOfBirth": "ap.dob", "appointedAgent": "ap.migr",
        "matterDetails": "ap.specific matter", "homeAffairsRequestId": "ap.diac request id",
        "transactionReferenceNumber": "ap.diac trans id", "recipientTitle": "ar.title",
        "recipientFamilyName": "ar.name fam", "recipientGivenNames": "ar.name giv",
        "recipientBusinessAddress": "ar.resadd str", "recipientCorrespondenceAddress": "ar.corradd str",
        "recipientOfficePhone": "ar.off ph", "recipientMobile": "ar.mob", "recipientElectronicConsent": "ar.agree",
        "recipientEmail": "ar.communicate email",
        "withdrawDateOfBirth": "ap.withdraw dob", "withdrawOtherPeople": "ap.withdraw name giv 2",
        "withdrawResidentialAddress": "ap.resadd str", "withdrawCorrespondenceAddress": "ap.corradd str",
        "withdrawPhone": "ap.withdraw mob", "withdrawElectronicConsent": "ap.email",
        "withdrawMatterDetails": "ap.withdraw specific matter", "withdrawRequestId": "ap.withdraw diac request id",
        "withdrawTrn": "ap.withdraw diac trans id", "yourDeclarationDate": "ap.dec date",
        "recipientDeclarationDate": "ar.dec date", "additionalInformation": "ap.add info 2",
    },
    "888": {
        "witnessFamilyName": "ap.dec fam", "witnessGivenNames": "ap.dec giv", "witnessAddressStreet": "ap.dec str",
        "witnessAddressSuburb": "ap.dec sub", "witnessAddressCountry": "ap.dec cntry",
        "witnessAddressPostcode": "ap.dec.code", "witnessMobile": "ap.mob", "witnessEmail": "ap.dec email",
        "applicantFamilyName": "ap.name fam", "applicantGivenNames": "ap.name giv",
        "yearsKnownApplicant": "ap.ap yr", "partnerFamilyName": "as.name fam", "partnerGivenNames": "as.name giv",
        "yearsKnownPartner": "as.as.yr", "howKnownAndContact": "ap.stat dtl",
        "genuineRelationshipReasons": "ap.rel dtl", "otherSupportingMatters": "ap.other dtl",
        "identityEvidenceAttached": "ap.citizen evidence", "witnessSignatureDate": "Date",
    },
    "40": {
        "sponsoredAdults": "sp.fm adult no", "sponsoredChildren": "sp.fm child no",
        "sponsorRelationshipToApplicant": "sp.fm par rel dtl", "visaCategory": "sp.fm cat ap",
        "applicantFamilyName": "sp.fm name fam",
        "applicantGivenNames": "sp.fm name giv 1", "applicantSex": "sp.fm sex", "applicantDateOfBirth": "sp.fm dob",
        "applicantResidentialAddress": "sp.fm resi str", "applicantCorrespondenceAddress": "sp.fm corresp str",
        "applicantRelationshipStatus": "sp.fm mari mar", "partnerFamilyName": "sp.fm spouse name fam",
        "partnerGivenNames": "sp.fm spouse name giv", "partnerSex": "sp.fm spouse sex", "partnerDateOfBirth": "sp.fm spouse dob",
        "partnerAddress": "sp.fm spouse resi str", "applicantFamilyUnit": "sp.fm relative fam 1",
        "communityOrganisationSponsor": "sp.minor", "previousRemainingRelativeSponsorship": "sp.prev rel",
        "otherNames": "sp.alias fam", "arrivalAustraliaDate": "sp.res doa",
        "sponsorSex": "sp.sex", "sponsorDateOfBirth": "sp.dob", "birthCountry": "sp.birth cntry",
        "citizenship": "sp.citizen", "otherCitizenships": "sp.oth cit cntry 1", "permanentResidenceDate": "sp.res dopr",
        "citizenshipDate": "sp.cit dt", "identityEvidenceNumber": "sp.pass no", "remainingRelativeVisa": "sp.visa rel",
        "remainingRelativeVisaDate": "sp.visa rel dt", "residentialAddress": "sp.resi str",
        "correspondenceAddress": "sp.cor str", "officePhone": "sp.office pn", "afterHoursPhone": "sp.after pn",
        "electronicCommunicationConsent": "sp.com dimia", "email": "sp.email",
        "occupation": "sp.occup", "employersLastTwoYears": "sp.emp 1", "governmentBenefits": "sp.benefit fr 1",
        "partnerEmployers": "sp.emp as 1", "partnerBenefits": "sp.benefit as fr 1", "otherIncomeSupport": "sp. benefit oth dtl",
        "otherCitiesLastTwoYears": "sp.resi town 1", "sponsorRelationshipStatus": "sp.mari mar",
        "sponsorPartnerDetails": "sp.rel sp dtl", "otherFamilyUnitMembers": "sp.18 or over fam nam1",
        "adultFamilyInAustralia": "sp.home dtl", "dwellingType": "sp.home type", "bedrooms": "sp.bedrm",
        "peopleInDwelling": "sp.live no", "dwellingOwnership": "sp.house", "accommodationPlan": "sp.accom dtl",
        "organisationLegalName": "sp.legal nam bus", "organisationTradingName": "sp.trading nam bus",
        "organisationIdentifiers": "sp.ABN1", "organisationActivity": "sp.main activity",
        "organisationStreetAddress": "sp.org addressline1", "organisationPostalAddress": "sp.org postaddressline1",
        "organisationPhone": "sp.org telephone", "organisationContactOfficer": "sp.org contact officer",
        "organisationSeniorRepresentative": "sp.org senoir rep nam", "organisationElectronicConsent": "sp. com elect",
        "boardAuthority": "sp. authority sponsor",
        "organisationRelationship": "sp.org rel details", "organisationCapacity": "sp.capacity",
        "pastMinorSponsorships": "sp.dep dtl", "assistanceReceived": "sp.help", "assistantTitle": "sp.help title",
        "assistantOtherTitle": "sp.help title other", "assistantFamilyName": "sp.help name fam",
        "assistantGivenNames": "sp.help name giv", "assistantAddress": "sp.help resi str",
        "assistantPostcode": "sp.help resi hap", "assistantOfficePhone": "sp.help office pn",
        "assistantMobile": "sp.help mob", "communicationsRecipient": "sp.com receive",
        "sponsorshipUndertaking": "sp.dec 1",
        "biometricsConsent": "sp.biodec as 1", "partnerApproval": "sp.dec as 1",
    },
    "80": {
        "familyName": "ap.name fam", "givenNames": "ap.name giv", "sex": "ap.sex", "dateOfBirth": "ap.dob",
        "birthSuburb": "ap.birth suburb", "birthTown": "ap.birth town", "birthRegion": "ap.birth state",
        "birthCountry": "ap.birth cntry", "chineseCommercialCode": "ap.ap.chinese code num",
        "russianDescent": "ap.russian", "patronymicName": "ap.russian name", "otherNames": "ap.name fam other",
        "differentDateOfBirth": "ap.alt dob", "currentCitizenship": "ap.citizenship country dtl",
        "otherCitizenships": "ap.oth cntry", "otherPermanentResidency": "ap.perm res rights cntry",
        "currentPassport": "ap.pass no", "otherCurrentPassports": "ap.other pass no", "previousPassports": "ap.lost pass no",
        "identityDocuments": "ap.id num", "emailAddresses": "ap.email primary", "telephoneNumbers": "ap.mobile num",
        "addressHistory": "ap.address live 1", "internationalTravel": "ap.visit oth country reason 1",
        "employmentHistory": "ap.emp add 1", "tertiaryEducation": "ap.qual course 1",
        "travelReason": "ap.reason for visit", "proposedArrival": "ap.prop doa", "temporaryVisaDeparture": "ap.temp visa doa",
        "furtherStayReason": "ap.reason for fs", "furtherStayCities": "ap.fs cities", "arrivalDetails": "ap.fs doa",
        "departureDetails": "ap.fs prop doa", "plannedAustraliaAddresses": "ap.in aus add line 1",
        "otherAustralianAddresses": "ap.in aus oth add line 1", "currentAustralianVisa": "ap.in aus poe",
        "previousAustralianVisas": "ap.prev in aus visa type 1", "characterDetails": "ap.ch dtl",
        "militaryService": "ap.ms duties 1", "intelligenceEmployment": "ap.intel agent dtl",
        "visaRefusals": "ap.ref visa dtl", "deportations": "ap.deport dtl", "citizenshipRefusals": "ap.ref citizen dtl",
        "partnerDetails": "as.rel to you", "childrenDetails": "m1.rel to you", "parentsDetails": "pt1.rel to you",
        "siblingsDetails": "fm1.rel to you", "otherTravellingFamily": "fm2.rel to you",
        "australianContacts": "ap.contact aus name fam 1", "sponsoringEmployer": "ap.bus dtl",
        "employerOtherAddresses": "ap.emp add 2", "employerEmail": "sp.email dtl", "employerPhones": "sp.ph no dtl",
        "applicantSignature": "ap.dec", "additionalInformation": "ap.ad info 1",
    },
    "1229": {
        "transactionReferenceNumber": "ap.transac ref number",
        "child1FamilyName": "m1.name fam", "child1GivenNames": "m1.name giv", "child1DateOfBirth": "m1.dob",
        "child1PassportCountry": "m1.pass cntry", "child1PassportNumber": "m1.pass no",
        "child2FamilyName": "m2.name fam", "child2GivenNames": "m2.name giv", "child2DateOfBirth": "m2.dob",
        "child2PassportCountry": "m2.pass cntry", "child2PassportNumber": "m2.pass no",
        "child3FamilyName": "m3.name fam", "child3GivenNames": "m3.name giv", "child3DateOfBirth": "m3.dob",
        "child3PassportCountry": "m3.pass cntry", "child3PassportNumber": "m3.pass no",
        "child4FamilyName": "m4.name fam", "child4GivenNames": "m4.name giv", "child4DateOfBirth": "m4.dob",
        "child4PassportCountry": "m4.pass cntry", "child4PassportNumber": "m4.pass no",
        "parent1FamilyName": "parent1.name fam", "parent1GivenNames": "parent1.name giv",
        "parent1AddressStreet": "parent1.resi str", "parent1AddressSuburb": "parent1.resi sub",
        "parent1AddressCountry": "parent1.resi cntry", "parent1AddressPostcode": "parent1.resi pc",
        "parent1TelephoneCountryCode": "parent1.phone cc", "parent1TelephoneAreaCode": "parent1.phone ac",
        "parent1TelephoneNumber": "parent1.phone number", "parent1Mobile": "parent1.mob", "parent1Relationship": "parent1.rel",
        "parent1IdNumber": "parent1.id", "parent1TravelPurpose": "parent1.purpose",
        "parent1SignatureDate": "parent1.dec date",
        "parent2FamilyName": "parent2.name fam", "parent2GivenNames": "parent2.name giv",
        "parent2AddressStreet": "parent2.resi str", "parent2AddressSuburb": "parent2.resi sub",
        "parent2AddressCountry": "parent2.resi cntry", "parent2AddressPostcode": "parent2.resi pc",
        "parent2TelephoneCountryCode": "parent2.phone cc", "parent2TelephoneAreaCode": "parent2.phone ac",
        "parent2TelephoneNumber": "parent2.phone number", "parent2Mobile": "parent2.mob",
        "parent2Relationship": "parent2.rel", "parent2IdNumber": "parent2.id", "parent2TravelPurpose": "parent2.purpose",
        "parent2SignatureDate": "parent2.dec date",
    },
}

CHARACTER_FIELDS_1002 = [
    "ap.ch offence", "ap.ch crime", "ap.ch charged dv", "ap.ch subject dv", "ap.ch interpol",
    "ap.ch sex offence", "ap.ch sex reg", "ap.ch acq", "ap.ch left", "ap.ch sec", "ap.ch war",
    "ap.ch crim org", "ap.ch violent org", "ap.ch mil", "ap.ch train", "ap.ch smug", "ap.ch dep",
    "ap.ch overstay", "ap.ch outstandingdebt",
]
CHARACTER_FIELDS_1006 = [
    "ap.ch offence", "ap.ch crime", "ap.ch family violence", "ap.ch dom violence", "ap.ch interpol",
    "ap.ch sex offence", "ap.ch sex reg", "ap.ch acq", "ap.ch left", "ap.ch sec", "ap.ch war",
    "ap.ch crim org", "ap.ch violent org", "ap.ch mil", "ap.ch train", "ap.ch smug", "ap.ch dep",
    "ap.ch overstay", "ap.ch debt",
]
RADIO_ALIASES: dict[str, dict[str, str]] = {
    "1023": {"incorrectInformationSource": {"visa application": "visa ap", "passenger card": "passenger", "form 1022 - notification of changes in circumstances": "1022"}},
    "956a": {
        "action": {"appoint an authorised recipient": "appoint", "withdraw an authorised recipient": "with"},
        "personCategory": {
            "visa applicant": "visa", "sponsor or sponsor applicant": "sponsor", "nominator or nominator applicant": "nom",
            "proposer or proposer applicant": "proposer", "visa holder whose visa is being considered for cancellation or has been cancelled": "holder",
            "person requesting ministerial intervention": "person",
        },
        "matterType": {"application process": "Application", "cancellation process": "Cancellation", "another matter": "Specific"},
        "withdrawMatterType": {"application process": "Application", "cancellation process": "Cancellation", "another matter": "Specific"},
    },
    "40": {
        "communicationsRecipient": {
            "myself": "self", "authorised recipient": "auth rec", "migration agent": "mg",
            "legal practitioner": "legal", "exempt person": "ag exempt",
        },
        "visaCategory": {"parent / contributory parent": "parent", "aged dependent relative / remaining relative / carer": "aged dependent"},
        "applicantSex": {"indeterminate / intersex / unspecified": "other"}, "partnerSex": {"indeterminate / intersex / unspecified": "other"},
        "sponsorSex": {"indeterminate / intersex / unspecified": "other"},
        "dwellingOwnership": {"rented": "rent", "being purchased": "purch", "owned": "own"},
    },
    "80": {"sex": {"indeterminate / intersex / unspecified": "unspecified"}},
    "1229": {
        "parent1TravelPurpose": {"temporary visit": "temporary", "permanent residence": "permanent", "both": "both"},
        "parent2TravelPurpose": {"temporary visit": "temporary", "permanent residence": "permanent", "both": "both"},
        "parent1Relationship": {"other": "legal g"}, "parent2Relationship": {"other": "legal g"},
    },
}

CHARACTER_MAPS = {
    "1002": CHARACTER_FIELDS_1002,
    "1006": CHARACTER_FIELDS_1006,
    "80": [
        "ap.ch offence", "ap.ch crime", "ap.ch charged dv", "ap.ch subject dv", "ap.ch interpol", "ap.ch sex offence",
        "ap.ch sex reg", "ap.ch acq", "ap.ch left", "ap.ch sec", "ap.ch war", "ap.ch crim org",
        "ap.ch violent org", "ap.ch mil", "ap.ch train", "ap.ch smug", "ap.ch dep", "ap.ch overstay", "ap.ch debt",
    ],
}


def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Yes" if value else "No"
    return str(value).strip()


def _pdf_date(value: str) -> str:
    match = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", value)
    return f"{match.group(3)}/{match.group(2)}/{match.group(1)}" if match else value


def _normal(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", value.casefold()).strip()


def _button_states(field: dict[str, Any]) -> list[str]:
    states = [str(state).lstrip("/") for state in field.get("/_States_", []) if str(state) != "/Off"]
    for kid in field.get("/Kids", []):
        try:
            appearance = kid.get_object().get("/AP", {}).get("/N", {})
            states.extend(str(state).lstrip("/") for state in appearance.keys() if str(state) != "/Off")
        except (AttributeError, KeyError, TypeError):
            continue
    return list(dict.fromkeys(states))


def _answer_map(form_type: str, answers: dict[str, Any], fields: dict[str, Any]) -> dict[str, str]:
    direct = FORM_FIELD_MAPS.get(form_type, {})
    mapped: dict[str, str] = {}
    for answer_key, value in answers.items():
        target = direct.get(answer_key)
        choice_override = None
        if form_type == "1229" and answer_key in {"parent1Documents", "parent2Documents"}:
            prefix = "parent1" if answer_key == "parent1Documents" else "parent2"
            text_value = _normal(_text(value))
            document_patterns = {
                "document_1": r"birth certificate|birth cert|child birth",
                "document_2": r"identity|passport|driver|licen[cs]e|id card|signature",
                "document_3": r"sole responsibility|sole respons|court order|travel order|legal order",
            }
            for suffix, pattern in document_patterns.items():
                if re.search(pattern, text_value):
                    field_name = f"{prefix}.{suffix}"
                    if field_name in fields:
                        mapped[field_name] = "/on"
            continue
        if form_type == "956a" and answer_key == "recipientTitle" and _normal(_text(value)) == "other":
            target = "ar.title other"
        if form_type == "1023" and answer_key == "relationshipStatus":
            marital = {
                "married": "ap.marital mar", "engaged": "ap.marital eng", "de facto": "ap.marital de facto",
                "separated": "ap.marital sep", "divorced": "ap.marital div", "widowed": "ap.marital wid",
                "never married or been in a de facto relationship": "ap.marital nev mar",
            }
            target = marital.get(_normal(_text(value)))
            choice_override = "Yes"
        if form_type == "40" and answer_key in {"applicantRelationshipStatus", "sponsorRelationshipStatus"}:
            relationship = _normal(_text(value))
            suffix = {
                "married": "mar", "de facto": "de facto", "engaged": "eng", "never married or in a de facto relationship": "never",
                "divorced": "div", "separated": "sep", "widowed": "wid",
            }.get(relationship)
            if suffix:
                prefix = "sp.fm mari" if answer_key == "applicantRelationshipStatus" else "sp.mari"
                target = f"{prefix} {suffix}"
                choice_override = "Yes"
        if form_type == "40" and answer_key == "communityOrganisationSponsor" and _normal(_text(value)) == "yes":
            target = "sp.minor"
            choice_override = "yes"
        if form_type == "1229" and re.fullmatch(r"child[1-4]Details", answer_key):
            child_index = re.search(r"\d+", answer_key).group(0)
            parts = {}
            for line in _text(value).splitlines():
                match = re.match(r"\s*(family\s+name|given\s+names|date\s+of\s+birth|passport\s+country|passport\s+number)\s*:\s*(.*)", line, re.I)
                if match:
                    parts[_normal(match.group(1))] = match.group(2).strip()
            keys = {
                "family name": f"m{child_index}.name fam", "given names": f"m{child_index}.name giv",
                "date of birth": f"m{child_index}.dob", "passport country": f"m{child_index}.pass cntry",
                "passport number": f"m{child_index}.pass no",
            }
            for label, child_field in keys.items():
                text_value = parts.get(label)
                if text_value and child_field in fields:
                    mapped[child_field] = _pdf_date(text_value)
            continue
        if not target:
            if form_type in CHARACTER_MAPS:
                match = re.fullmatch(r"character(\d+)", answer_key)
                if match and int(match.group(1)) <= len(CHARACTER_MAPS[form_type]):
                    target = CHARACTER_MAPS[form_type][int(match.group(1)) - 1]
            if form_type == "1002":
                match = re.fullmatch(r"additionalQuestion(\d+)", answer_key)
                if match:
                    target = f"ap.ad q {match.group(1)}"
                match = re.fullmatch(r"additionalInformation(\d+)", answer_key)
                if match:
                    target = f"ap.ad info {match.group(1)}"
                match = re.fullmatch(r"dependent(\d+)(FullName|Sex|DateOfBirth|ResidenceCountry|Citizenship|Migrating)", answer_key)
                if match:
                    number, part = match.groups()
                    target = {
                        "FullName": f"m.child dep {number}", "Sex": f"m.child sex {number}",
                        "DateOfBirth": f"childDOB {number}", "ResidenceCountry": f"m.country current {number}",
                        "Citizenship": f"m.citizenship {number}", "Migrating": f"m.migrating with {number}",
                    }[part]
            if form_type == "1006":
                match = re.fullmatch(r"characterQuestion(\d+)", answer_key)
                if match and int(match.group(1)) <= len(CHARACTER_FIELDS_1006):
                    target = CHARACTER_FIELDS_1006[int(match.group(1)) - 1]
                match = re.fullmatch(r"healthQuestion(\d+)", answer_key)
                if match:
                    target = {"1": "ap.tuberculosis", "2": "ap.tuberculosis contact", "3": "ap.x-ray"}.get(match.group(1))
                match = re.fullmatch(r"familyMember(\d+)(FamilyName|GivenNames|DateOfBirth|ResidentialAddress|ResidentialPostcode|TravelReason|PassportNumber|PassportCountry|PassportIssueDate|PassportExpiryDate|PassportIssuer)", answer_key)
                if match:
                    number, part = match.groups()
                    target = {
                        "FamilyName": f"m{number}.name fam", "GivenNames": f"m{number}.name giv", "DateOfBirth": f"m{number}.dob",
                        "ResidentialAddress": f"m{number}.res address st", "ResidentialPostcode": f"m{number}.res address pc",
                        "TravelReason": f"m{number}.trav purp dtl", "PassportNumber": f"m{number}.pass no",
                        "PassportCountry": f"m{number}.pass cntry", "PassportIssueDate": f"m{number}.pass doi",
                        "PassportExpiryDate": f"m{number}.pass doe", "PassportIssuer": f"m{number}.pass issued",
                    }[part]
        if not target or target not in fields:
            continue
        raw = _text(value)
        if not raw:
            continue
        field = fields[target]
        if field.get("/FT") == "/Btn":
            states = _button_states(field)
            aliases = RADIO_ALIASES.get(form_type, {}).get(answer_key, {})
            choice = choice_override or aliases.get(_normal(raw), raw)
            if isinstance(value, bool):
                choice = "Yes" if value else "No"
            match = next((state for state in states if _normal(state) == _normal(choice)), None)
            if match is None:
                if _normal(choice) == "no" and states and all(_normal(state) == "yes" for state in states):
                    raw = "/Off"
                else:
                    continue
            else:
                raw = f"/{match}"
        elif field.get("/FT") == "/Tx" or field.get("/FT") == "/Ch":
            raw = _pdf_date(raw)
        else:
            continue
        mapped[target] = raw
    return mapped


def fill_official_immigration_pdf(form_type: str, answers: dict[str, Any]) -> bytes:
    """Return the supplied official form PDF with CRM answers mapped into its fields."""
    template_path = FORM_PDF_DIR / f"{form_type}.pdf"
    if form_type not in FORM_FIELD_MAPS or not template_path.is_file():
        raise ValueError("This official form PDF is not available.")
    source = template_path.read_bytes()
    reader = PdfReader(io.BytesIO(source))
    fields = reader.get_fields() or {}
    values = _answer_map(form_type, answers, fields)
    writer = PdfWriter(clone_from=reader)
    if values:
        writer.update_page_form_field_values(None, values, auto_regenerate=True)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def validate_signature_data_url(data_url: str) -> bytes:
    """Validate and decode a drawn or uploaded PNG/JPG signature image."""
    match = re.fullmatch(r"data:image/(png|jpeg);base64,([A-Za-z0-9+/=\r\n]+)", str(data_url or ""))
    if not match:
        raise ValueError("Signature must be a PNG or JPG image.")
    try:
        image_bytes = base64.b64decode(match.group(2), validate=True)
        if not image_bytes or len(image_bytes) > 2 * 1024 * 1024:
            raise ValueError("Signature image is empty or too large.")
        with Image.open(io.BytesIO(image_bytes)) as image:
            if image.format not in {"PNG", "JPEG"} or image.width < 2 or image.height < 2 or image.width * image.height > 16_000_000:
                raise ValueError("Signature image dimensions are invalid.")
            image.verify()
        return image_bytes
    except Exception as exc:
        raise ValueError("Signature must be a valid PNG or JPG image no larger than 2 MB.") from exc


def append_form_signature_record(
    pdf_bytes: bytes,
    form_type: str,
    client_signature: str,
    owner_signature: str,
    client_name: str,
    owner_name: str,
    client_signed_at: str,
    owner_signed_at: str,
) -> bytes:
    """Append a consistent, auditable signature page to a completed CRM form copy."""
    client_image = validate_signature_data_url(client_signature)
    owner_image = validate_signature_data_url(owner_signature)
    reader = PdfReader(io.BytesIO(pdf_bytes))
    if not reader.pages:
        raise ValueError("The completed form PDF has no pages.")

    packet = io.BytesIO()
    page = canvas.Canvas(packet, pagesize=letter)
    page.setFillColorRGB(0.07, 0.18, 0.32)
    page.setFont("Helvetica-Bold", 18)
    page.drawString(54, 735, "Electronic signature record")
    page.setFillColorRGB(0.34, 0.41, 0.52)
    page.setFont("Helvetica", 10)
    page.drawString(54, 714, f"Form {form_type} - signed working copy")
    page.drawString(54, 694, "This page records the client signature and Pangaea Pathways countersignature.")

    blocks = [
        (54, 478, client_image, "Client signature", client_name, client_signed_at),
        (322, 478, owner_image, "Pangaea Pathways signature", owner_name, owner_signed_at),
    ]
    for x, image_y, image_bytes, label, signer_name, signed_at in blocks:
        page.setStrokeColorRGB(0.82, 0.86, 0.91)
        page.roundRect(x, 398, 236, 145, 10, stroke=1, fill=0)
        page.drawImage(ImageReader(io.BytesIO(image_bytes)), x + 12, image_y, width=212, height=48,
                       preserveAspectRatio=True, anchor="c", mask="auto")
        page.setFillColorRGB(0.12, 0.20, 0.31)
        page.setFont("Helvetica-Bold", 10)
        page.drawString(x + 12, 454, label)
        page.setFont("Helvetica", 9)
        page.drawString(x + 12, 436, _signature_ascii(signer_name))
        page.setFillColorRGB(0.39, 0.46, 0.57)
        page.setFont("Helvetica", 8)
        page.drawString(x + 12, 418, f"Signed at: {_signature_ascii(signed_at)}")

    page.setFillColorRGB(0.39, 0.46, 0.57)
    page.setFont("Helvetica", 8)
    page.drawString(54, 56, "Captured through the secure Pangaea Pathways client link and CRM countersign workflow.")
    page.save()
    packet.seek(0)

    writer = PdfWriter(clone_from=reader)
    record_page = writer.add_blank_page(width=letter[0], height=letter[1])
    record_page.merge_page(PdfReader(packet).pages[0])
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def _signature_ascii(value: str) -> str:
    return str(value or "-").replace("\n", " ").encode("ascii", "replace").decode("ascii")[:120]
