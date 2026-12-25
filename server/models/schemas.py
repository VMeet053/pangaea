from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Any, Optional, List, Literal
import re

_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")

def _validate_email(v):
    if v is None:
        return v
    if not isinstance(v, str):
        raise ValueError("Email must be a string")
    if not _EMAIL_RE.match(v.strip()):
        raise ValueError(f"Invalid email address: {v}")
    return v.strip().lower()

class UserCreate(BaseModel):
    email: str
    password: str
    name: str
    role: str
    country: Optional[str] = None
    branchId: Optional[str] = None
    signupSecret: Optional[str] = None

    @field_validator("email")
    @classmethod
    def _e(cls, v): return _validate_email(v)

    @field_validator("password")
    @classmethod
    def password_strength(cls, v: str) -> str:
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if not any(c.isupper() for c in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one digit")
        return v

class CreateUserByAdmin(BaseModel):
    email: str
    password: str
    name: str
    role: str
    country: Optional[str] = None
    state: Optional[str] = None
    city: Optional[str] = None
    area: Optional[str] = None
    branchId: Optional[str] = None

    @field_validator("email")
    @classmethod
    def _e(cls, v): return _validate_email(v)

    @field_validator("password")
    @classmethod
    def password_strength(cls, v: str) -> str:
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if not any(c.isupper() for c in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one digit")
        return v

class GoogleAuthRequest(BaseModel):
    credential: str
    role: Optional[str] = None
    country: Optional[str] = None
    state: Optional[str] = None
    city: Optional[str] = None
    area: Optional[str] = None
    branchId: Optional[str] = None

class UserLogin(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def _e(cls, v): return _validate_email(v)

class VerifyMfa(BaseModel):
    email: str
    code: str

    @field_validator("email")
    @classmethod
    def _e(cls, v): return _validate_email(v)

class VerifyEnableMfa(BaseModel):
    code: str

class UserProfileUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    signingCountry: Optional[str] = Field(default=None, max_length=80)
    oldPassword: Optional[str] = None
    password: Optional[str] = None
    profilePhoto: Optional[str] = Field(default=None, max_length=1_400_000)

    @field_validator("email")
    @classmethod
    def _e(cls, v): return _validate_email(v)

    @field_validator("password")
    @classmethod
    def password_strength(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if not any(c.isupper() for c in v):
            raise ValueError("Password must contain at least one uppercase letter")
        if not any(c.isdigit() for c in v):
            raise ValueError("Password must contain at least one digit")
        return v

class ForgotPasswordRequest(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def _e(cls, v): return _validate_email(v)

class VerifyForgotPasswordOTP(BaseModel):
    email: str
    otp: str

    @field_validator("email")
    @classmethod
    def _e(cls, v): return _validate_email(v)

class ResetPasswordRequest(BaseModel):
    email: str
    otp: str
    newPassword: str

    @field_validator("email")
    @classmethod
    def _e(cls, v): return _validate_email(v)


class BranchCreate(BaseModel):
    name: str
    city: str
    country: str
    state: Optional[str] = None
    area: Optional[str] = None

class CollegeCourseCatalogEntry(BaseModel):
    minimumIelts: Optional[float] = Field(default=None, ge=0, le=9)
    minimumMarks: Optional[float] = Field(default=None, ge=0, le=100)
    courseName: str
    tuitionFees: str = ""
    materialFees: str = ""
    durationMonths: str = ""
    scholarshipFees: str = ""
    campus: str = ""
    city: str = ""
    country: str = ""
    currency: str = "AUD"
    model_config = {"extra": "ignore"}

class CollegeCatalogCreate(BaseModel):
    collegeName: str
    city: str = ""
    country: str = ""
    branches: List[Any] = Field(default_factory=list)
    courses: List[CollegeCourseCatalogEntry] = Field(default_factory=list)
    model_config = {"extra": "ignore"}

class SecondaryApplicant(BaseModel):
    secondaryRelationship: Optional[str] = None
    secondaryFirstName: Optional[str] = None
    secondaryLastName: Optional[str] = None
    secondaryDob: Optional[str] = None
    secondaryPassport: Optional[str] = None
    secondaryContactCode: Optional[str] = "+91"
    secondaryContactNumber: Optional[str] = None
    secondaryEmail: Optional[str] = None
    secondaryAddress: Optional[str] = None
    model_config = {"extra": "ignore"}

class LeadService(BaseModel):
    serviceType: Optional[str] = None
    customServiceName: Optional[str] = None
    workPermitType: Optional[str] = None
    productLine: Optional[str] = None
    skillsAssessmentBody: Optional[str] = None
    traId: Optional[str] = None
    traPassword: Optional[str] = None
    traSecurityQuestion: Optional[str] = None
    traSecurityAnswer: Optional[str] = None
    traSecurityQA: Optional[List[dict]] = None
    englishExam: Optional[str] = None
    englishExamCountry: Optional[str] = None
    admissionCourse: Optional[str] = None
    admissionSubCourse: Optional[str] = None
    admissionCountry: Optional[str] = None
    admissionCreatedAt: Optional[str] = None
    admissionServiceType: Optional[str] = None
    admissionServiceOther: Optional[str] = None
    courseName: Optional[str] = None
    collegeName: Optional[str] = None
    qualification: Optional[str] = None
    intakeDate: Optional[str] = None
    campus: Optional[str] = None
    courseDurationMonths: Optional[int] = None
    admissionStatus: Optional[str] = None
    tuitionFees: Optional[str] = None
    materialFees: Optional[str] = None
    durationMonths: Optional[int] = None
    scholarship: Optional[str] = None
    discount: Optional[str] = None
    flyVisaNetFees: Optional[str] = None
    collegeNetFees: Optional[str] = None
    paymentCurrency: Optional[str] = None
    admissionPayments: Optional[List[dict]] = None
    assignTo: Optional[str] = None
    leadStatus: Optional[str] = None
    leadQuality: Optional[str] = None
    source: Optional[str] = None
    comments: Optional[str] = None
    clientInfo: Optional[dict] = None
    model_config = {"extra": "ignore"}

class LeadContactNumber(BaseModel):
    contactType: Optional[str] = "Personal"
    contactCode: Optional[str] = "+91"
    contactNumber: Optional[str] = None
    isPreferred: Optional[bool] = False
    model_config = {"extra": "ignore"}

class LeadEmailAddress(BaseModel):
    emailType: Optional[str] = "Personal"
    emailAddress: Optional[str] = None  # Using Optional[str] to prevent strict EmailStr errors on blank fields
    isPreferred: Optional[bool] = False
    model_config = {"extra": "ignore"}

class LeadAddress(BaseModel):
    addressType: Optional[str] = "Permanent"
    isDefault: Optional[bool] = False
    addressLine1: Optional[str] = None
    addressLine2: Optional[str] = None
    country: Optional[str] = None
    state: Optional[str] = None
    city: Optional[str] = None
    zipcode: Optional[str] = None
    model_config = {"extra": "ignore"}

class LeadCreate(BaseModel):
    isQuickLead: bool = False
    fullName: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    source: str = "WEBSITE"
    leadStatus: str = "NEW"
    productLine: str = "UK"
    serviceType: Optional[str] = None
    workPermitType: Optional[str] = None
    skillsAssessmentBody: Optional[str] = None
    traId: Optional[str] = None
    traPassword: Optional[str] = None
    traSecurityQuestion: Optional[str] = None
    traSecurityAnswer: Optional[str] = None
    traSecurityQA: Optional[List[dict]] = []
    targetCountryPrimary: Optional[str] = None
    targetCountrySecondary: Optional[str] = None
    branchId: str
    ownerId: Optional[str] = None
    referringPartnerId: Optional[str] = None
    notes: Optional[str] = None
    tags: List[str] = []
    consentContact: bool = False
    
    # Personal info
    firstName: Optional[str] = None
    lastName: Optional[str] = None
    gender: Optional[str] = None
    dateOfBirth: Optional[str] = None
    visaExpiryDate: Optional[str] = None
    maritalStatus: Optional[str] = None
    passportNumber: Optional[str] = None
    countryOfPassport: Optional[str] = None
    passportIssueDate: Optional[str] = None
    passportExpiryDate: Optional[str] = None
    passportIssuePlace: Optional[str] = None
    placeOfBirth: Optional[str] = None
    preferredVisa: Optional[str] = None
    currentVisaType: Optional[str] = None
    travelledCountries: Optional[str] = None
    visaRejected: Optional[str] = None
    visaRejectedCountries: Optional[List[str]] = None
    
    # Contact info
    contactType: Optional[str] = None
    contactCode: Optional[str] = None
    emailType: Optional[str] = None
    addressType: Optional[str] = None
    addressLine1: Optional[str] = None
    addressLine2: Optional[str] = None
    country: Optional[str] = None
    state: Optional[str] = None
    city: Optional[str] = None
    zipcode: Optional[str] = None

    phoneNumbers: Optional[List[LeadContactNumber]] = []
    emailAddresses: Optional[List[LeadEmailAddress]] = []
    addresses: Optional[List[LeadAddress]] = []
    
    # Social links
    facebookLink: Optional[str] = None
    twitterLink: Optional[str] = None
    instagramLink: Optional[str] = None
    youtubeLink: Optional[str] = None
    linkedinLink: Optional[str] = None
    
    # Employer info
    isEmployer: Optional[bool] = None
    companyName: Optional[str] = None
    companyRegNumber: Optional[str] = None
    companyRegDate: Optional[str] = None
    companyStatus: Optional[str] = None
    companyEmail: Optional[str] = None
    companyPhone: Optional[str] = None
    companyWebsite: Optional[str] = None
    companyAddress: Optional[str] = None
    primaryContactName: Optional[str] = None
    primaryContactEmail: Optional[str] = None
    primaryContactPhone: Optional[str] = None
    employerSecondaryContactName: Optional[str] = None
    employerSecondaryContactEmail: Optional[str] = None
    employerSecondaryContactPhone: Optional[str] = None

    tokenAmount: Optional[str] = None
    tokenDueDate: Optional[str] = None
    visaGrantAmount: Optional[str] = None
    visaGrantDueDate: Optional[str] = None

    secondaryRelationship: Optional[str] = None
    secondaryFirstName: Optional[str] = None
    secondaryLastName: Optional[str] = None
    secondaryDob: Optional[str] = None
    secondaryPassport: Optional[str] = None
    secondaryContactCode: Optional[str] = "+91"
    secondaryContactNumber: Optional[str] = None
    secondaryEmail: Optional[str] = None
    secondaryAddress: Optional[str] = None
    secondaryApplicants: Optional[List[SecondaryApplicant]] = []
    services: Optional[List[LeadService]] = []
    traProgress: Optional[dict] = None
    skillAssessmentProgress: Optional[dict] = None
    model_config = {"extra": "ignore"}

class LeadUpdate(BaseModel):
    fullName: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    source: Optional[str] = None
    leadStatus: Optional[str] = None
    productLine: Optional[str] = None
    serviceType: Optional[str] = None
    skillsAssessmentBody: Optional[str] = None
    traId: Optional[str] = None
    traPassword: Optional[str] = None
    traSecurityQuestion: Optional[str] = None
    traSecurityAnswer: Optional[str] = None
    traSecurityQA: Optional[List[dict]] = None
    skillAssessmentProgress: Optional[dict] = None
    targetCountryPrimary: Optional[str] = None
    targetCountrySecondary: Optional[str] = None
    branchId: Optional[str] = None
    ownerId: Optional[str] = None
    referringPartnerId: Optional[str] = None
    notes: Optional[str] = None
    tags: Optional[List[str]] = None
    consentContact: Optional[bool] = None
    
    # Personal info
    firstName: Optional[str] = None
    lastName: Optional[str] = None
    gender: Optional[str] = None
    dateOfBirth: Optional[str] = None
    visaExpiryDate: Optional[str] = None
    maritalStatus: Optional[str] = None
    passportNumber: Optional[str] = None
    countryOfPassport: Optional[str] = None
    passportIssueDate: Optional[str] = None
    passportExpiryDate: Optional[str] = None
    passportIssuePlace: Optional[str] = None
    placeOfBirth: Optional[str] = None
    preferredVisa: Optional[str] = None
    currentVisaType: Optional[str] = None
    travelledCountries: Optional[str] = None
    visaRejected: Optional[str] = None
    visaRejectedCountries: Optional[List[str]] = None
    
    # Contact info
    contactType: Optional[str] = None
    contactCode: Optional[str] = None
    emailType: Optional[str] = None
    addressType: Optional[str] = None
    addressLine1: Optional[str] = None
    addressLine2: Optional[str] = None
    country: Optional[str] = None
    state: Optional[str] = None
    city: Optional[str] = None
    zipcode: Optional[str] = None

    phoneNumbers: Optional[List[LeadContactNumber]] = []
    emailAddresses: Optional[List[LeadEmailAddress]] = []
    addresses: Optional[List[LeadAddress]] = []
    
    # Social links
    facebookLink: Optional[str] = None
    twitterLink: Optional[str] = None
    instagramLink: Optional[str] = None
    youtubeLink: Optional[str] = None
    linkedinLink: Optional[str] = None
    
    # Employer info
    isEmployer: Optional[bool] = None
    companyName: Optional[str] = None
    companyRegNumber: Optional[str] = None
    companyRegDate: Optional[str] = None
    companyStatus: Optional[str] = None
    companyEmail: Optional[str] = None
    companyPhone: Optional[str] = None
    companyWebsite: Optional[str] = None
    companyAddress: Optional[str] = None
    primaryContactName: Optional[str] = None
    primaryContactEmail: Optional[str] = None
    primaryContactPhone: Optional[str] = None
    employerSecondaryContactName: Optional[str] = None
    employerSecondaryContactEmail: Optional[str] = None
    employerSecondaryContactPhone: Optional[str] = None

    secondaryRelationship: Optional[str] = None
    secondaryFirstName: Optional[str] = None
    secondaryLastName: Optional[str] = None
    secondaryDob: Optional[str] = None
    secondaryPassport: Optional[str] = None
    secondaryContactCode: Optional[str] = "+91"
    secondaryContactNumber: Optional[str] = None
    secondaryEmail: Optional[str] = None
    secondaryAddress: Optional[str] = None
    secondaryApplicants: Optional[List[SecondaryApplicant]] = []
    services: Optional[List[LeadService]] = []
    traProgress: Optional[dict] = None
    model_config = {"extra": "ignore"}

class DuplicateLeadRequest(BaseModel):
    productLine: str
    serviceType: Optional[Literal['Student Visa', 'Visitor Visa', 'PR Visa', 'Work Permit', 'TRA', 'Skill Assessment', 'English Exams', 'Admission', 'Other']] = None
    workPermitType: Optional[str] = None
    englishExam: Optional[Literal['PTE Academic', 'IELTS Academic', 'IELTS General Training', 'TOEFL iBT', 'LANGUAGECERT Academic']] = None
    englishExamCountry: Optional[str] = None
    admissionCourse: Optional[str] = None
    admissionSubCourse: Optional[str] = None
    admissionCountry: Optional[str] = None
    skillsAssessmentBody: Optional[str] = None
    traId: Optional[str] = None
    traPassword: Optional[str] = None
    traSecurityQA: Optional[List[dict]] = None
    sourceServiceIndex: Optional[int] = None
    ownerId: str
    comments: Optional[str] = None
    followupType: Optional[str] = None
    sendEmail: bool = False
    sendSms: bool = False
    model_config = {"extra": "ignore"}


class AdmissionServiceUpdate(BaseModel):
    expectedCourse: str
    fullName: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    dateOfBirth: Optional[str] = None
    currentVisaType: Optional[str] = None
    currentVisaDetails: Optional[str] = None
    visaExpiryDate: Optional[str] = None
    admissionStatus: Optional[str] = None
    admissionServiceType: Optional[str] = None
    admissionServiceOther: Optional[str] = None
    collegeName: Optional[str] = None
    courseName: Optional[str] = None
    qualification: Optional[str] = None
    intakeDate: Optional[str] = None
    campus: Optional[str] = None
    tuitionFees: Optional[str] = None
    materialFees: Optional[str] = None
    courseDurationMonths: Optional[int] = None
    scholarship: Optional[str] = None
    discount: Optional[str] = None
    flyVisaNetFees: Optional[str] = None
    collegeNetFees: Optional[str] = None
    model_config = {"extra": "ignore"}


class AdmissionPaymentCreate(BaseModel):
    feeGroup: Literal["Fly Visa", "College"]
    paymentType: str
    paymentDate: str
    method: Literal["Cash", "Bank Transfer"]
    amount: float
    paidBy: Optional[str] = None
    notes: Optional[str] = None
    model_config = {"extra": "ignore"}


class LeadTransferRequest(BaseModel):
    sourceUserId: str
    destinationUserId: str
    destinationBranchId: str
    limit: Optional[int] = None
    transferReason: str


class SingleLeadTransferRequest(BaseModel):
    destinationUserId: str
    destinationBranchId: str

class CaseCreate(BaseModel):
    leadId: str
    productLine: Optional[str] = None
    targetCountry: Optional[str] = None
    visaType: Optional[str] = None
    stage: Optional[str] = "CASE_INITIATED"
    serviceIndex: Optional[int] = None
    model_config = {"extra": "ignore"}

class TaskCreate(BaseModel):
    title: str
    dueDate: str
    assigneeId: str
    leadId: Optional[str] = None
    priority: str = "MEDIUM"
    model_config = {"extra": "ignore"}

class LeaveRequestCreate(BaseModel):
    startDate: str
    endDate: str
    reason: str
    model_config = {"extra": "ignore"}

class InvoiceLine(BaseModel):
    description: str
    quantity: int
    unitExGst: float
    gstRatePct: float

class InvoiceCreate(BaseModel):
    leadId: str
    dueDate: str
    currency: str = "INR"
    notes: Optional[str] = None
    lines: List[InvoiceLine]
    serviceIndex: Optional[int] = None
    model_config = {"extra": "ignore"}

class ManualInvoiceCreate(BaseModel):
    clientName: str = Field(min_length=1, max_length=180)
    clientEmail: Optional[str] = Field(default=None, max_length=254)
    clientPhone: Optional[str] = Field(default=None, max_length=60)
    country: str = Field(min_length=1, max_length=100)
    currency: str = Field(min_length=3, max_length=3)
    dueDate: str
    notes: Optional[str] = Field(default=None, max_length=5000)
    lines: List[InvoiceLine] = Field(min_length=1, max_length=100)
    model_config = {"extra": "ignore"}

class InvoiceUpdate(BaseModel):
    dueDate: Optional[str] = None
    currency: Optional[str] = None
    notes: Optional[str] = None
    lines: Optional[List[InvoiceLine]] = None
    serviceIndex: Optional[int] = None
    model_config = {"extra": "ignore"}

class PaymentCreate(BaseModel):
    invoiceId: str
    amount: float
    method: str
    reference: Optional[str] = None
    model_config = {"extra": "ignore"}

class AppointmentCreate(BaseModel):
    title: str
    appointmentDate: str          # "YYYY-MM-DD"
    appointmentTime: str          # "HH:MM"
    durationMins: int = 30
    type: str = "IN_PERSON"       # IN_PERSON | VIDEO_CALL | PHONE
    leadId: Optional[str] = None
    assigneeId: Optional[str] = None
    notes: Optional[str] = None
    model_config = {"extra": "ignore"}

class AppointmentUpdate(BaseModel):
    title: Optional[str] = None
    appointmentDate: Optional[str] = None
    appointmentTime: Optional[str] = None
    durationMins: Optional[int] = None
    type: Optional[str] = None
    leadId: Optional[str] = None
    assigneeId: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = None  # SCHEDULED | COMPLETED | CANCELLED | NO_SHOW
    model_config = {"extra": "ignore"}
