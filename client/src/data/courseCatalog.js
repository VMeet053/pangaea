const group = (label, entries) => ({ label, courses: entries.trim().split('\n').map(course => course.trim()).filter(Boolean) });

const sourceCourseCatalog = [
  group('Doctoral Degree (PhD) · Engineering, Built Environment and Technology', `
PhD in Civil Engineering / Structural Engineering
PhD in Mechanical Engineering
PhD in Electrical and Electronic Engineering
PhD in Chemical Engineering
PhD in Biomedical Engineering
PhD in Environmental Engineering
PhD in Mining Engineering
PhD in Petroleum Engineering
PhD in Aerospace / Aeronautical Engineering
PhD in Mechatronics and Robotics
PhD in Computer Science
PhD in Software Engineering
PhD in Artificial Intelligence and Machine Learning
PhD in Cyber Security
PhD in Data Science
PhD in Telecommunications and Networking
PhD in Architecture
PhD in Construction Management
PhD in Urban and Regional Planning`),
  group('Doctoral Degree (PhD) · Business, Law and Society', `
PhD in Business / Management
PhD in Accounting
PhD in Finance
PhD in Economics
PhD in Marketing
PhD in Human Resource Management
PhD in International Business
PhD in Entrepreneurship
PhD in Supply Chain and Logistics
PhD in Law
PhD in International Law
PhD in Criminology
PhD in Political Science and International Relations
PhD in Sociology
PhD in Social Work
PhD in Education`),
  group('Doctoral Degree (PhD) · Health, Science and Environment', `
PhD in Nursing
PhD in Public Health
PhD in Psychology
PhD in Biomedical Science
PhD in Medical Science
PhD in Pharmacy
PhD in Biotechnology
PhD in Microbiology
PhD in Chemistry
PhD in Physics
PhD in Mathematics
PhD in Environmental Science
PhD in Agriculture
PhD in Food Science
PhD in Climate Science`),

  group("Master's Degree (Research) · Engineering and Computing", `
Master of Philosophy in Civil Engineering
Master of Philosophy in Mechanical Engineering
Master of Philosophy in Electrical Engineering
Master of Philosophy in Chemical Engineering
Master of Philosophy in Biomedical Engineering
Master of Philosophy in Environmental Engineering
Master of Philosophy in Computer Science
Master of Philosophy in Information Technology
Master of Philosophy in Cyber Security
Master of Philosophy in Data Science
Master of Philosophy in Artificial Intelligence
Master of Philosophy in Architecture
Master of Philosophy in Construction Management`),
  group("Master's Degree (Research) · Business, Law, Education and Social Sciences", `
Master of Philosophy in Business
Master of Philosophy in Management
Master of Philosophy in Accounting
Master of Philosophy in Finance
Master of Philosophy in Economics
Master of Philosophy in Marketing
Master of Philosophy in International Business
Master of Philosophy in Law
Master of Philosophy in International Relations
Master of Philosophy in Education
Master of Philosophy in Social Work
Master of Philosophy in Psychology`),
  group("Master's Degree (Research) · Health, Science and Agriculture", `
Master of Philosophy in Nursing
Master of Philosophy in Public Health
Master of Philosophy in Biomedical Science
Master of Philosophy in Biotechnology
Master of Philosophy in Pharmacy
Master of Philosophy in Medical Science
Master of Philosophy in Environmental Science
Master of Philosophy in Agriculture
Master of Philosophy in Food Science
Master of Philosophy in Marine Science`),

  group("Master's Degree · Engineering and Construction", `
Master of Professional Engineering (Civil)
Master of Professional Engineering (Mechanical)
Master of Professional Engineering (Electrical)
Master of Professional Engineering (Chemical)
Master of Professional Engineering (Biomedical)
Master of Professional Engineering (Environmental)
Master of Engineering Science
Master of Civil Engineering
Master of Structural Engineering
Master of Construction Management
Master of Project Management
Master of Quantity Surveying
Master of Architecture
Master of Urban Planning
Master of Renewable Energy Engineering`),
  group("Master's Degree · Information Technology and Computing", `
Master of Information Technology
Master of Computer Science
Master of Cyber Security
Master of Data Science
Master of Artificial Intelligence
Master of Business Information Systems
Master of Software Engineering
Master of Information Systems
Master of Networking
Master of Applied Computing
Master of Digital Transformation
Master of Telecommunications`),
  group("Master's Degree · Business, Accounting and Economics", `
Master of Business Administration (MBA)
Master of Business
Master of Management
Master of Professional Accounting
Master of Accounting
Master of Finance
Master of Applied Finance
Master of Financial Planning
Master of Marketing
Master of Human Resource Management
Master of International Business
Master of Supply Chain Management
Master of Logistics Management
Master of Project Management
Master of Economics
Master of Business Analytics
Master of Entrepreneurship and Innovation`),
  group("Master's Degree · Health, Nursing and Psychology", `
Master of Public Health
Master of Nursing
Master of Advanced Nursing Practice
Master of Mental Health
Master of Clinical Psychology
Master of Professional Psychology
Master of Social Work
Master of Health Administration
Master of Health Management
Master of Occupational Therapy
Master of Physiotherapy
Master of Speech Pathology
Master of Biomedical Science
Master of Biotechnology`),
  group("Master's Degree · Education, Law, Arts and Environment", `
Master of Teaching (Early Childhood)
Master of Teaching (Primary)
Master of Teaching (Secondary)
Master of Education
Master of TESOL
Master of Educational Leadership
Master of Laws (LLM)
Master of International Law
Master of Criminology
Master of International Relations
Master of Public Policy
Master of Communication
Master of Journalism
Master of Environmental Management
Master of Environmental Science
Master of Agriculture
Master of Design
Master of Social Sciences`),
  group("Master's Degree · Hospitality and Tourism", `
Master of International Tourism and Hospitality Management
Master of Tourism
Master of Hotel Management
Master of Event Management`),

  group("Bachelor's Degree · Engineering and Built Environment", `
Bachelor of Engineering (Honours) Civil
Bachelor of Engineering (Honours) Mechanical
Bachelor of Engineering (Honours) Electrical
Bachelor of Engineering (Honours) Chemical
Bachelor of Engineering (Honours) Biomedical
Bachelor of Engineering (Honours) Environmental
Bachelor of Engineering (Honours) Mechatronics
Bachelor of Engineering (Honours) Aerospace
Bachelor of Engineering (Honours) Mining
Bachelor of Engineering (Honours) Software
Bachelor of Construction Management
Bachelor of Quantity Surveying
Bachelor of Architecture
Bachelor of Design
Bachelor of Urban and Regional Planning
Bachelor of Surveying`),
  group("Bachelor's Degree · IT, Business and Commerce", `
Bachelor of Information Technology
Bachelor of Computer Science
Bachelor of Cyber Security
Bachelor of Data Science
Bachelor of Software Engineering
Bachelor of Artificial Intelligence
Bachelor of Information Systems
Bachelor of Business
Bachelor of Business Administration
Bachelor of Commerce
Bachelor of Accounting
Bachelor of Finance
Bachelor of Economics
Bachelor of Marketing
Bachelor of Human Resource Management
Bachelor of International Business
Bachelor of Business Analytics
Bachelor of Project Management
Bachelor of Supply Chain and Logistics`),
  group("Bachelor's Degree · Health, Science and Community", `
Bachelor of Nursing
Bachelor of Midwifery
Bachelor of Public Health
Bachelor of Biomedical Science
Bachelor of Medical Laboratory Science
Bachelor of Pharmacy
Bachelor of Exercise and Sport Science
Bachelor of Psychology
Bachelor of Social Work
Bachelor of Occupational Therapy
Bachelor of Physiotherapy
Bachelor of Speech Pathology
Bachelor of Medical Imaging
Bachelor of Nutrition and Dietetics
Bachelor of Science
Bachelor of Biotechnology
Bachelor of Environmental Science
Bachelor of Agriculture
Bachelor of Veterinary Science`),
  group("Bachelor's Degree · Education, Law, Arts and Services", `
Bachelor of Education (Early Childhood)
Bachelor of Education (Primary)
Bachelor of Education (Secondary)
Bachelor of Laws (LLB)
Bachelor of Criminology
Bachelor of Arts
Bachelor of Communication
Bachelor of Journalism
Bachelor of International Relations
Bachelor of Social Science
Bachelor of Design
Bachelor of Fine Arts
Bachelor of Hospitality Management
Bachelor of Tourism Management
Bachelor of Event Management
Bachelor of Sport and Exercise Science`),

  group('Diploma Degree · Business and IT', `
Diploma of Business
Diploma of Leadership and Management
Diploma of Project Management
Diploma of Human Resource Management
Diploma of Accounting
Diploma of Payroll Services
Diploma of Marketing and Communication
Diploma of Social Media Marketing
Diploma of Information Technology
Diploma of IT (Advanced Networking)
Diploma of IT (Advanced Programming)
Diploma of Cyber Security
Diploma of Software Development`),
  group('Diploma Degree · Construction, Engineering and Design', `
Diploma of Civil Construction Design
Diploma of Building and Construction (Building)
Diploma of Building Surveying
Diploma of Surveying
Diploma of Engineering Technical
Diploma of Interior Design
Diploma of Architectural Technology
Diploma of Landscape Design`),
  group('Diploma Degree · Hospitality, Health and Community Services', `
Diploma of Hospitality Management
Diploma of Travel and Tourism Management
Diploma of Event Management
Diploma of Commercial Cookery
Diploma of Nursing
Diploma of Community Services
Diploma of Counselling
Diploma of Early Childhood Education and Care
Diploma of Mental Health
Diploma of Laboratory Technology
Diploma of Remedial Massage`),
  group('Diploma Degree · Other Areas', `
Diploma of Agriculture
Diploma of Horticulture
Diploma of Automotive Technology
Diploma of Graphic Design
Diploma of Fashion Design
Diploma of Music
Diploma of Screen and Media
Diploma of Sport`),

  group('Trade Course · Building and Construction Trades', `
Carpentry
Bricklaying / Blocklaying
Painting and Decorating
Wall and Floor Tiling
Plastering
Roof Plumbing
Solid Plastering
Wall and Ceiling Lining
Cabinet Making
Joinery
Floor Finishing
Stonemasonry
Glazing
Shopfitting
Civil Construction Plant Operations
Scaffolding`),
  group('Trade Course · Mechanical, Automotive and Engineering Trades', `
Automotive Mechanical Technology - Light Vehicle
Automotive Mechanical Technology - Heavy Vehicle
Automotive Electrical Technology
Diesel Motor Mechanics
Motorcycle Mechanical Technology
Automotive Body Repair
Automotive Refinishing
Welding
Engineering - Fabrication Trade
Engineering - Mechanical Trade
Fitting and Machining
Boilermaking
Refrigeration and Air Conditioning
Industrial Electronics and Instrumentation`),
  group('Trade Course · Electrical, Plumbing and Other Trades', `
Electrotechnology Electrician
Electrical Fitting
Data and Voice Communications
Plumbing
Gas Fitting
Air Conditioning and Refrigeration
Landscape Construction
Horticulture
Commercial Cookery
Baking
Hairdressing
Beauty Therapy
Furniture Making`),

  group('Certificate IV · Business, Management and IT', `
Certificate IV in Business
Certificate IV in Business Administration
Certificate IV in Leadership and Management
Certificate IV in Project Management Practice
Certificate IV in Accounting and Bookkeeping
Certificate IV in Marketing and Communication
Certificate IV in Human Resource Management
Certificate IV in Entrepreneurship and New Business
Certificate IV in Information Technology
Certificate IV in Cyber Security
Certificate IV in Programming
Certificate IV in Information Technology (Networking)`),
  group('Certificate IV · Construction, Engineering and Trades', `
Certificate IV in Building and Construction
Certificate IV in Building Project Support
Certificate IV in Civil Construction
Certificate IV in Civil Construction Supervision
Certificate IV in Engineering
Certificate IV in Engineering Drafting
Certificate IV in Work Health and Safety
Certificate IV in Plumbing and Services
Certificate IV in Automotive Mechanical Diagnosis
Certificate IV in Automotive Electrical Technology`),
  group('Certificate IV · Community, Health and Hospitality', `
Certificate IV in Ageing Support
Certificate IV in Disability Support
Certificate IV in Mental Health
Certificate IV in Community Services
Certificate IV in Youth Work
Certificate IV in Allied Health Assistance
Certificate IV in School Based Education Support
Certificate IV in Training and Assessment
Certificate IV in Kitchen Management
Certificate IV in Hospitality
Certificate IV in Travel and Tourism
Certificate IV in Fitness`),

  group('Certificate III · Construction and Engineering Trades', `
Certificate III in Carpentry
Certificate III in Bricklaying and Blocklaying
Certificate III in Painting and Decorating
Certificate III in Wall and Floor Tiling
Certificate III in Solid Plastering
Certificate III in Wall and Ceiling Lining
Certificate III in Cabinet Making
Certificate III in Engineering Fabrication Trade
Certificate III in Engineering Mechanical Trade
Certificate III in Engineering Fixed and Mobile Plant Mechanic
Certificate III in Electrotechnology Electrician
Certificate III in Plumbing
Certificate III in Roof Plumbing
Certificate III in Civil Construction`),
  group('Certificate III · Automotive, Hospitality and Personal Services', `
Certificate III in Light Vehicle Mechanical Technology
Certificate III in Heavy Commercial Vehicle Mechanical Technology
Certificate III in Automotive Electrical Technology
Certificate III in Automotive Body Repair Technology
Certificate III in Automotive Refinishing Technology
Certificate III in Commercial Cookery
Certificate III in Patisserie
Certificate III in Baking
Certificate III in Hospitality
Certificate III in Hairdressing
Certificate III in Barbering
Certificate III in Beauty Services`),
  group('Certificate III · Individual Support and Early Childhood', `
Certificate III in Individual Support
Certificate III in Early Childhood Education and Care`),
  group('Certificate III · Business, IT, Agriculture and Other Areas', `
Certificate III in Business
Certificate III in Accounts Administration
Certificate III in Information Technology
Certificate III in Supply Chain Operations
Certificate III in Warehousing Operations
Certificate III in Driving Operations
Certificate III in Agriculture
Certificate III in Horticulture
Certificate III in Landscape Construction
Certificate III in Fitness
Certificate III in Sport, Aquatics and Recreation
Certificate III in Animal Care Services`),
];

const seenCourseNames = new Set();
export const COURSE_CATALOG = sourceCourseCatalog.map(section => ({
  ...section,
  courses: section.courses.filter(course => {
    const normalized = course.toLocaleLowerCase();
    if (seenCourseNames.has(normalized)) return false;
    seenCourseNames.add(normalized);
    return true;
  }),
})).filter(section => section.courses.length);

export const COURSE_NAME_SET = new Set(seenCourseNames);
