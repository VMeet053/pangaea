// Plain-English instructions for the screens available in the CRM.
const guide = (title, path, summary, steps, tip = '', accessPath = path) => ({
  title, path, summary, steps, tip, accessPath
});

export const guideSections = [
  {
    title: 'Getting started',
    entries: [
      guide('Getting around the CRM', '/dashboard', 'Learn the main controls and find your way around.', [
        'Use the left sidebar to open a module. Select a section with an arrow to see its subpages.',
        'Check the financial year and active branch at the top. Change them when you need to view another available period or branch.',
        'Use the language menu beside the theme button to choose English, Hindi or Gujarati. English is the default.',
        'Select the sun or moon button to change the colour theme. Your browser remembers your choice.',
        'Use the announcement button to open updates, or the profile button to view your profile. On a phone, open the menu first.'
      ], 'You may see different menu items depending on your role and branch.'),
      guide('Dashboard', '/dashboard', 'See a summary of work and move to the next task.', [
        'Open Dashboard from the sidebar.',
        'Review the enquiry and case cards. Check the selected branch and period before comparing totals.',
        'Look at the lead and payment charts for the selected period.',
        'Use View all leads or the task centre link to open the full list and continue working.'
      ], 'The dashboard shows information within your available scope.'),
      guide('My profile', '/profile', 'View and update your own profile details.', [
        'Open the profile menu in the top bar and choose My Profile.',
        'Review your displayed details and profile photo.',
        'Choose Edit Profile, update the available fields and save your changes.',
        'Return to the profile page to check that the new details appear.'
      ])
    ]
  },
  {
    title: 'Common workflows',
    entries: [
      guide('New client to active lead', '/leads', 'Follow a new enquiry from first contact to an active lead.', [
        'Search All Leads for the client to check whether a record already exists.',
        'If the client is new, create a lead and enter their contact details and requested services.',
        'Add a follow-up with the next action and date.',
        'Open the lead later to record notes and update its status.'
      ]),
      guide('Client form to lead', '/client-leads', 'Review a client submission and add it to Leads.', [
        'Create a client form link from Client Leads and share it with the client.',
        'Refresh the submissions list after the client completes the form.',
        'Open the submission and compare the details with the uploaded documents.',
        'Accept the verified submission into Leads. Open the new lead to continue the work.'
      ]),
      guide('Lead to admission', '/admissions', 'Move from client details to an admission record.', [
        'Find the client in All Leads and check their contact and service details.',
        'Open Admissions and choose Add Student when you need a new admission record.',
        'Select the service, college, course and campus as applicable. Check the intake and visa details.',
        'Save the admission and upload documents to the matching categories.',
        'Review fee payments and add a follow-up if more information is needed.'
      ]),
      guide('Invoice and payment', '/finance', 'Record an invoice, payment and any refund.', [
        'Open Finance and find the client invoice, or create a manual invoice if needed.',
        'Check the invoice country, currency, items and total.',
        'Use Record payment to enter a payment that has been received.',
        'If money has been refunded through your finance process, record the refund in Finance, then review the totals.'
      ], 'A refund entry in the CRM does not transfer money.'),
      guide('Daily work review', '/tasks', 'Start the day with tasks, appointments and reminders.', [
        'Review the Dashboard for recent leads and your task summary.',
        'Open Tasks and check your upcoming or overdue work.',
        'Review Appointments and confirm the day’s meetings.',
        'Check passport, visa and EOI reminders where available.',
        'Open each relevant client record and add notes as you complete the work.'
      ])
    ]
  },
  {
    title: 'Clients and daily work',
    entries: [
      guide('All Leads', '/leads', 'Find, review and manage client leads.', [
        'Open Leads, then All Leads. Use the search box or filters to find a client.',
        'Select the plus button to create a lead. Enter the client details, contact information and service details.',
        'Use Save & Next to move through the form. Check the required fields before saving.',
        'Open an existing lead from the list to review its details, documents, notes and services.',
        'Use the actions menu for options such as editing, adding a follow-up or downloading the lead summary.'
      ], 'Search for the client first to help avoid duplicate leads.'),
      guide('Quick Lead', '/client-leads/quick', 'Create a short client record when you have limited details.', [
        'Open the Quick Lead form from Leads or Client Leads when it is available.',
        'Enter the client name and at least one phone number or email address.',
        'Add any other details you already know and save the record.',
        'Open the saved Quick Lead to add notes or follow-ups. Use the transfer option when it is ready for the full Leads list.'
      ], 'A Quick Lead can be completed later.', '/client-leads'),
      guide('Lead transfer', '/leads', 'Move a lead to the appropriate team member or branch.', [
        'Open All Leads and find the client.',
        'Choose Transfer or the available transfer action on the lead.',
        'Select the destination and review the details shown.',
        'Confirm the transfer and check the updated assignment on the lead.'
      ], 'Only destinations available to your account can be selected.'),
      guide('Client Leads', '/client-leads', 'Collect a client form and review it before adding a lead.', [
        'Open Leads, then Client Leads.',
        'Choose Create a client form link and share the link with the client using your usual approved channel.',
        'Refresh Client submissions after the client submits the form.',
        'Open the submission and review the client details and attached documents.',
        'Accept the verified submission into Leads, or reject it with a reason if it needs correction.'
      ], 'Check the documents before accepting a submission.'),
      guide('Client Portal', '/client-portal', 'Review application progress and the document checklist.', [
        'Open Client Portal, choose the search type and enter the application reference or requested ID.',
        'Review the application reference and required documents.',
        'Use the available upload or review controls for the correct document category.',
        'Refresh the page to confirm the latest document status.'
      ]),
      guide('Chat', '/chat', 'Send messages to teammates in the CRM.', [
        'Open Chat and select a teammate from the list.',
        'Read the conversation, then type your message in the message box.',
        'Use the attachment button if you need to include a file.',
        'Send the message and check that it appears in the conversation.'
      ]),
      guide('Appointments', '/appointments', 'Plan meetings and track their outcome.', [
        'Open Appointments and choose the week or list view.',
        'Select New Appointment and enter the client, date, time and other required details.',
        'Save the appointment and check it on the calendar or list.',
        'After the meeting, open it and mark it completed or no show. Use Edit Details if the plan changes.'
      ]),
      guide('Tasks', '/tasks', 'Create and follow up on work items.', [
        'Open Tasks and choose My Tasks or the available scope view.',
        'Select Create Task and enter the task details, assignee and due date.',
        'Save the task and find it in the list.',
        'Open the task to update its status or review its details as work progresses.'
      ]),
      guide('Announcements', '/announcements', 'Read team updates and post announcements when available.', [
        'Open Announcements from the sidebar or the megaphone button.',
        'Read the updates relevant to your role.',
        'If you can create announcements, choose Create announcement and enter the message and intended audience.',
        'Save the announcement and check that it appears in the list.'
      ])
    ]
  },
  {
    title: 'Admissions and eligibility',
    entries: [
      guide('Admissions', '/admissions', 'Manage student admission records and fees.', [
        'Open Admissions and use the search or date filters to find a student.',
        'Choose Add Student to enter the student, service and course details. Select the college and campus where applicable.',
        'Save the record. Open it to review Basic Info, Other Info and History.',
        'Use the document sections to upload files in the correct category.',
        'Use Add payment in the fee section to record a payment and attach the receipt when available.'
      ], 'Check the current visa and intake date before saving.'),
      guide('Colleges & Courses', '/colleges-courses', 'Maintain the college, campus and course catalog.', [
        'Open Colleges & Courses and search the college catalog.',
        'Choose Add college and enter the college details.',
        'Add the campus name and city, then add courses and assign their campuses.',
        'Enter the fee amounts and currency, save, and reopen the college to check the details.'
      ], 'Saved college and course details are used by Admissions and eligibility tools.'),
      guide('Eligibility Check', '/eligibility-check', 'Choose a course screening tool.', [
        'Open Eligibility Check from the sidebar.',
        'Choose AI Eligibility to compare a study profile with saved college courses.',
        'Choose Course Finder when you want to browse a specific country, college, course or city.',
        'Review the results and confirm any missing requirements before making a decision.'
      ]),
      guide('AI Eligibility', '/eligibility-check/ai', 'Compare a study profile with saved courses.', [
        'Open Eligibility Check, then AI Eligibility.',
        'Choose a country and city if you want to narrow the search. Enter the course or study interest.',
        'Enter the budget, currency, IELTS score and academic marks when available.',
        'Select Suggest colleges and review the suggested courses and their requirements.'
      ], 'Check the recorded course requirements before advising a client.', '/eligibility-check'),
      guide('Course Finder', '/eligibility-check/course-finder', 'Browse saved courses with location and study filters.', [
        'Open Eligibility Check, then Course Finder.',
        'Select a country, then a college and course. Choose a city when available.',
        'Enter the budget, currency, IELTS score and academic marks to narrow the results.',
        'Review the shortlist and any requirements marked for review.'
      ], 'If a country is missing, check the saved college and course details.', '/eligibility-check')
    ]
  },
  {
    title: 'Immigration and assessments',
    entries: [
      guide('Immigration Pipeline', '/immigration', 'Track visa cases through their current stages.', [
        'Open Immigration Pipeline to view the pipeline board.',
        'Find the case by client or tracking details and open its review.',
        'Review the document summary and manage documents in the relevant category.',
        'Update the case stage when the work changes. Use the available review actions when a decision is ready.',
        'Find approved cases in the archive after they have been moved there.'
      ]),
      guide('Passport Expiry', '/passport-expiry', 'Find clients whose passports are due to expire.', [
        'Open Passport Expiry.',
        'Choose the expiry window and review the matching records.',
        'Open the client record to confirm the passport date.',
        'Update the client details after receiving a renewed passport.'
      ]),
      guide('Visa Expiry', '/visa-expiry', 'Find upcoming visa expiry dates.', [
        'Open Visa Expiry and choose the relevant time window.',
        'Review the clients and their recorded expiry dates.',
        'Open the client record for the full details and arrange follow-up if needed.',
        'Update the record when a new visa date is confirmed.'
      ]),
      guide('Skills assessment', '/skill-assessment', 'Track assessment clients and their progress.', [
        'Open Skills assessment and find the client in Assessment Clients.',
        'Open the client to review the assessment details and current step.',
        'Upload or review the relevant files and add notes as work progresses.',
        'Use the update controls for the current step, then review the activity log.'
      ]),
      guide('TRA', '/tra', 'Find TRA clients and review their service records.', [
        'Open TRA from the sidebar.',
        'Search or filter the TRA client list.',
        'Open a client to review service details, documents and follow-up notes.',
        'Update the relevant service details as new information is received.'
      ]),
      guide('EOI overview and records', '/eoi', 'Create and review Expression of Interest records.', [
        'Open EOI to see the overview, then choose EOI Records.',
        'Select New EOI or Create EOI and enter the applicant and EOI details.',
        'Save the record, then open it to review the submitted points and dates.',
        'Use Edit when the record changes. Keep separate EOI records for separate submissions.'
      ]),
      guide('EOI Points & Evidence', '/eoi/points', 'Review claims and their supporting evidence.', [
        'Open EOI, then Points & Evidence.',
        'Select the relevant EOI record and review its points.',
        'Attach the supporting evidence for a claim and save the claim details.',
        'Use Recalculate now when needed and review the result alongside the submitted points.'
      ]),
      guide('EOI Alerts & Tasks', '/eoi/alerts', 'Review upcoming changes and follow-up work.', [
        'Open EOI, then Alerts & Tasks.',
        'Review each alert and open its related EOI record.',
        'Acknowledge the alert when you have seen it.',
        'Record the action and supporting evidence before resolving the alert.'
      ]),
      guide('EOI Rules & Settings', '/eoi/rules', 'Find the rules version used for EOI calculations.', [
        'Open EOI, then Rules & Settings when the page is available.',
        'Review the displayed rules version and its effective dates.',
        'Compare the version with the one shown on the EOI record.',
        'Ask the responsible team to review any unexpected calculation before relying on it.'
      ]),
      guide('EOI PDF Uploads', '/eoi/pdf-uploads', 'Review details extracted from an EOI PDF.', [
        'Open EOI, then PDF Uploads.',
        'Choose the EOI PDF and wait for the review form to load.',
        'Compare the extracted details with the original PDF and correct any errors.',
        'Save the reviewed details and check the saved PDF list.'
      ])
    ]
  },
  {
    title: 'Finance',
    entries: [
      guide('Finance Hub', '/finance', 'Review invoices, payments and outstanding balances.', [
        'Open Finance and choose a country to narrow the list if needed.',
        'Review Total Invoiced, Total Paid and Pending Balance. Open an invoice to see its details.',
        'For a manual invoice, select Manual Invoice. Enter the client, country, currency, items and due date.',
        'Check the amounts and save the invoice. Use Record payment when that option is available.',
        'Review the updated totals and use PDF to view the invoice.'
      ], 'Check the country and currency before recording an amount.'),
      guide('Payment Scheduler', '/finance/payment-scheduler', 'Plan instalments for an invoice.', [
        'Open Finance, then Payment Scheduler.',
        'Search for the invoice or client and select Schedule.',
        'Add the instalment amounts and due dates.',
        'Check that the instalments add up to the invoice total, then save the schedule.'
      ], 'The schedule plans payments. Record a received payment in the appropriate invoice workflow.'),
      guide('Refunds', '/finance/refunds', 'Record a refund against an invoice.', [
        'Open Finance, then Refund.',
        'Choose the payment to refund from the list.',
        'Enter the refund amount and the requested details. Check the currency and reference.',
        'Save the refund and review the updated paid and pending totals in Finance.'
      ], 'Recording a refund in the CRM does not send money. Follow your finance process for the actual transfer.')
    ]
  },
  {
    title: 'Forms and resources',
    entries: [
      guide('IMP Forms', '/imp-forms', 'Prepare an immigration working form and review replies.', [
        'Open IMP Forms and choose an available form.',
        'Enter the details in the working form. Move through the sections and save your progress.',
        'Use the PDF preview or download option when available and check the completed fields.',
        'To collect a client reply, use Share with client when available. Review saved replies in Form Replies.'
      ], 'A CRM working copy does not submit an application to Home Affairs.'),
      guide('Form Replies', '/imp-forms/replies', 'Review saved client form responses.', [
        'Open IMP Forms, then Form Replies.',
        'Find the client or form and open the saved reply.',
        'Review the answers and the signing status.',
        'Open or download the signed PDF when it is available.'
      ], '', '/imp-forms'),
      guide('Agreements', '/agreements', 'Review client agreements and related documents.', [
        'Open Agreements from the available workspace link.',
        'Search for the client or agreement in the repository.',
        'Open the agreement and review its details and signing status.',
        'Use the available preview or download option to review the PDF.'
      ], 'Check the client and agreement before sharing a document.', '/leads'),
      guide('Useful Links', '/useful-links', 'Find government and assessment resources.', [
        'Open Useful Links.',
        'Choose a category or search for a resource by name.',
        'Select the relevant link to open the resource.',
        'Return to the CRM and clear the search to browse another category.'
      ]),
      guide('VEVO', '/vevo', 'Review the visa entitlement check workspace.', [
        'Open the VEVO workspace when it is available to you.',
        'Enter the requested visa holder details from the client record.',
        'Run the check using the page control.',
        'Review the result and the check date before using the information.'
      ], 'The result reflects the information returned at the time of the check.', '/useful-links')
    ]
  },
  {
    title: 'People and operations',
    entries: [
      guide('Attendance', '/attendance', 'Track your work time and leave requests.', [
        'Open Attendance and review today’s tracker.',
        'Select Clock In when you start work. Use the break controls when taking a break.',
        'Select Clock Out when you finish and check the recorded time.',
        'Use Leave Request to enter the dates and reason. Review your requests in My Leave History.'
      ], 'Keep today’s active check-in until you have clocked out.'),
      guide('HR Management', '/hr', 'Review attendance and leave records.', [
        'Open HR Management and review the summary cards.',
        'Choose Attendance Logs or Leave Requests.',
        'Search by employee or date to find a record.',
        'Use the available review actions for pending requests. Select Full Report for a wider view.'
      ]),
      guide('Company Tree', '/executive', 'View the reporting structure of the company.', [
        'Open Company Tree and follow the reporting lines between cards.',
        'Select a card to review the name, role and reporting manager.',
        'When editing is available, use Add report to add a person under the selected card.',
        'Use the edit control to update a card and check the reporting line after saving.'
      ], 'The available editing controls depend on your role.'),
      guide('Executive', '/executive/leadership', 'See leaders above director level.', [
        'Open Executive from the sidebar.',
        'Review the leaders and titles shown in the list.',
        'Open Company Tree to see the full reporting structure.',
        'When a leader changes, update the corresponding Company Tree entry if editing is available.'
      ]),
      guide('Directors', '/directors', 'Find director accounts and their branch details.', [
        'Open Directors.',
        'Use the name, country or status filters to find a director.',
        'Review the displayed account and branch information.',
        'For account changes, use the available administration controls or contact the responsible administrator.'
      ]),
      guide('Branches', '/branches', 'Review the company’s branch locations.', [
        'Open Branches and find the branch you need.',
        'Review its name, country and location details.',
        'If you can manage branches, use the available add or edit control.',
        'Save the branch details and confirm the updated entry in the list.'
      ]),
      guide('Branch Admins', '/branch-admins', 'Find branch administrators by branch or status.', [
        'Open Branch Admins.',
        'Search by name or email, or choose a branch and status.',
        'Review each result’s name, branch and current status.',
        'Use the available account controls when a change is needed.'
      ]),
      guide('Create Account', '/create-account', 'Find the account creation and user list screens.', [
        'Open Create Account if it is available in your sidebar.',
        'Review the account list and search for the person first.',
        'For a new person, enter the requested account details and select the appropriate branch.',
        'Save the account and check that the new entry appears in the list.'
      ], 'Ask your administrator if the correct account options are unavailable.'),
      guide('Master Admin', '/access-control', 'Find the roles and users workspace.', [
        'Open Master Admin if it appears in your sidebar.',
        'Review the Roles & Users list and locate the account you need.',
        'Check the displayed role and assigned branches with the responsible administrator.',
        'Use the available account controls only for changes you are responsible for.'
      ]),
      guide('Trash', '/trash', 'Review deleted records and restore items when needed.', [
        'Open Trash and filter by record type or search for the record.',
        'Check the record name and deletion details.',
        'Choose Restore if the record should return to its original list.',
        'Permanent deletion removes the record. Check the selected items carefully before confirming.'
      ], 'Use Restore when the record may still be needed.'),
      guide('Activity Logs', '/activity-logs', 'Review recorded CRM activity by user and date.', [
        'Open Activity Logs.',
        'Review the activity list and the user, date and action shown for each entry.',
        'Use the available filters to narrow the list.',
        'Move between pages to review older entries.'
      ])
    ]
  }
];
