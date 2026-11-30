
// ============================================================
// HUMAN FIREWALL PROJECT - CyT-AL3
// Development Backend - complete replacement
// Stack: Node.js, Express, Neon PostgreSQL
// IMPORTANT: Development database only. Do not deploy to production
// without reviewing and approving the changes.
// Uses hf_* tables only; legacy users/scores tables are untouched.
// ============================================================

'use strict';

const express = require('express');
const { Pool } = require('pg');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error('DATABASE_URL is missing. Configure the development database connection string.');
  process.exit(1);
}

// Require full TLS certificate and hostname verification for Neon.
const databaseUrl = new URL(DATABASE_URL);
databaseUrl.searchParams.set('sslmode', 'verify-full');

const pool = new Pool({
  connectionString: databaseUrl.toString(),
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

app.disable('x-powered-by');
app.use(express.json({ limit: '30kb' }));
app.use(express.static('public'));

const SESSION_HOURS = 8;
const CONSENT_VERSION = '1.1';
const PASS_MARK = 50;
const validAssessmentTypes = new Set(['pre', 'post', 'final']);
const moduleOrder = ['password_security', 'phishing', 'data_handling'];
const validModules = new Set(moduleOrder);
const missionOrder = ['password_breach', 'phishing_detective', 'data_guardian'];

// ============================================================
// QUESTION BANK
// Correct answers are stored server-side only.
// ============================================================

const questionBank = [
  // PRE: baseline assessment - applied judgement, not recall
  { id:'PRE-01', type:'pre', topic:'password_security', difficulty:4,
    prompt:'A work account uses a long, unique password stored in an approved manager. A sign-in alert shows repeated attempts from an unfamiliar location, but no successful login. What is the most appropriate response?',
    options:[{"id":"A","text":"Record the alert, compare the source with known service locations and escalate only if the attempts continue."},{"id":"B","text":"Report the attempts and review recent sign-ins before deciding whether a credential change is needed."},{"id":"C","text":"Change the password and revoke active sessions, then review the alert details during the next account check."},{"id":"D","text":"Ask the service desk to validate the source location before taking any action on the account."}], correct:'B',
    explanation:'Repeated attempts may indicate targeting even when authentication fails. Report the activity and follow the account-security process rather than assuming the risk has ended.' },
  { id:'PRE-02', type:'pre', topic:'phishing', difficulty:4,
    prompt:'A supplier’s genuine email thread suddenly contains a revised bank account and an urgent payment deadline. The sender address is unchanged. Which action best reduces the risk of business email compromise?',
    options:[{"id":"A","text":"Reply in the existing thread, then compare the response with the supplier's previous payment instructions."},{"id":"B","text":"Call the supplier using contact details already held and verify the change before updating records."},{"id":"C","text":"Check the revised invoice against the purchase order and prior invoice history before approving the change."},{"id":"D","text":"Ask the internal budget owner to confirm the amount, due date and business reason for the revised account."}], correct:'B',
    explanation:'A legitimate mailbox or thread may be compromised. Changes to payment instructions require independent verification using contact details already held by the organisation.' },
  { id:'PRE-03', type:'pre', topic:'phishing', difficulty:4,
    prompt:'A message passes the organisation’s email banner checks and appears to come from a known colleague. It asks you to authenticate to view a shared document, but the request is unusual. What should guide your decision?',
    options:[{"id":"A","text":"Compare the sender address and display name with the colleague directory, then inspect the document details."},{"id":"B","text":"Open the link from a managed device and rely on the organisation's browser and email warnings."},{"id":"C","text":"Contact the colleague through a known separate channel to confirm the unexpected sign-in request."},{"id":"D","text":"Ask the team lead whether the colleague normally shares documents using this service before proceeding."}], correct:'C',
    explanation:'Email filtering and familiar sender details reduce neither risk to zero nor the possibility of a compromised account. Unusual authentication requests require independent verification.' },
  { id:'PRE-04', type:'pre', topic:'data_handling', difficulty:4,
    prompt:'A project folder contains customer records and general project documents. A temporary contractor needs the project documents for three days. What is the soundest access decision?',
    options:[{"id":"A","text":"Grant access to the existing project folder with an expiry date and ask the contractor to avoid customer records."},{"id":"B","text":"Create a separate folder with required documents and grant time-limited access to the contractor."},{"id":"C","text":"Share the complete folder using named access, download restrictions and an expiry matching the contract."},{"id":"D","text":"Send the required documents through approved email and rely on the contractor's deletion confirmation."}], correct:'B',
    explanation:'Least privilege and data minimisation require access to only the information needed for the task, with appropriate scope and duration.' },
  { id:'PRE-05', type:'pre', topic:'data_handling', difficulty:4,
    prompt:'You are preparing a report for an external meeting. The report contains customer identifiers in an appendix that are not needed by attendees. What should you do before sharing it?',
    options:[{"id":"A","text":"Remove the appendix and inspect the remaining report for unnecessary content and file metadata."},{"id":"B","text":"Retain the appendix but restrict the report to named attendees and the approved partner domain."},{"id":"C","text":"Replace direct identifiers with initials and review whether the remaining details are necessary for the meeting."},{"id":"D","text":"Convert the report to PDF, check its permissions and share it through the approved platform."}], correct:'A',
    explanation:'Share only information required for the stated purpose. Review the complete file, including appendices and metadata, rather than relying on format conversion or partial masking.' },
  { id:'PRE-06', type:'pre', topic:'password_security', difficulty:4,
    prompt:'You approve an MFA request after a caller claiming to be IT says it is part of a routine account check. You then realise you did not initiate a sign-in. What is the priority?',
    options:[{"id":"A","text":"End the call, reject any further prompts and check account activity before deciding whether to report the approval."},{"id":"B","text":"Report the approval immediately and follow the established process to secure the account."},{"id":"C","text":"Change the password through the genuine service, then contact support if another unexpected prompt appears."},{"id":"D","text":"Verify the caller through the staff directory and ask the service desk whether the approval was expected."}], correct:'B',
    explanation:'The approval may have authorised an attacker. Stop interacting with the caller, report promptly and follow the organisation’s account-compromise procedure.' },

  // POST: equivalent coverage and cognitive demand, different contexts
  { id:'POST-01', type:'post', topic:'password_security', difficulty:4,
    prompt:'A team member has access to a shared service account. The service now supports named user accounts and MFA, but migration will take planning. What is the best approach?',
    options:[{"id":"A","text":"Retain the shared account temporarily, rotate its password on role changes and review its access list monthly."},{"id":"B","text":"Plan individual accounts with appropriate permissions and MFA, controlling the shared account meanwhile."},{"id":"C","text":"Keep the shared account but record each user's access and require the team lead to approve each session."},{"id":"D","text":"Restrict the shared password to the team lead and have that person perform tasks on behalf of colleagues."}], correct:'B',
    explanation:'Individual identities improve accountability and allow access to be managed per person. Any transition should maintain controlled access until migration is complete.' },
  { id:'POST-02', type:'post', topic:'phishing', difficulty:4,
    prompt:'A calendar invitation from an external address contains a link to review a document. The meeting is expected, but the organiser’s address differs slightly from the address used previously. What is the safest next step?',
    options:[{"id":"A","text":"Accept the invitation, inspect the document title and check the sign-in page before entering credentials."},{"id":"B","text":"Open the link from a managed device and compare its destination with the service's usual sign-in address."},{"id":"C","text":"Confirm the invitation with the organiser through a previously known contact route."},{"id":"D","text":"Ask the organiser to resend the invitation and compare the sender and reply-to details in both copies."}], correct:'C',
    explanation:'Context that seems familiar can be copied. Verify the changed sender identity and unexpected link independently.' },
  { id:'POST-03', type:'post', topic:'phishing', difficulty:4,
    prompt:'A finance employee receives an email from a regular executive account requesting an exception to a payment control. The request is plausible and well written, but unusually urgent. What should happen?',
    options:[{"id":"A","text":"Check the sender's previous payment instructions and proceed if the requested exception is consistent with them."},{"id":"B","text":"Follow the normal approval route and independently verify the unusual payment exception."},{"id":"C","text":"Reply in the existing thread and request a written confirmation of the deadline before using the exception."},{"id":"D","text":"Ask another finance employee to review the request and approve it if the business rationale is reasonable."}], correct:'B',
    explanation:'Compromised accounts can produce convincing messages. Urgency and familiarity do not replace established financial approval and independent verification.' },
  { id:'POST-04', type:'post', topic:'data_handling', difficulty:4,
    prompt:'An external consultant needs to analyse a limited set of customer cases. The approved sharing platform supports expiry dates and download restrictions. Which arrangement is most appropriate?',
    options:[{"id":"A","text":"Share the full dataset through the approved platform with named access, download restrictions and an expiry."},{"id":"B","text":"Provide only authorised records through named access with suitable restrictions and an expiry."},{"id":"C","text":"Send a password-protected export to the consultant's verified business email and share the password separately."},{"id":"D","text":"Create a restricted link to the required records and ask the consultant to confirm deletion after analysis."}], correct:'B',
    explanation:'Use approved sharing controls, minimise the data disclosed, restrict access to the verified recipient and limit access duration.' },
  { id:'POST-05', type:'post', topic:'data_handling', difficulty:4,
    prompt:'A colleague asks you to export a customer list to a personal device to complete work while travelling. The colleague is authorised to view the records. What should you consider?',
    options:[{"id":"A","text":"Allow the export after confirming the colleague's access rights and recording the business reason for travel."},{"id":"B","text":"Use the device if encryption is enabled, screen locking is active and the colleague agrees to protect the file."},{"id":"C","text":"Check device and transfer approval; otherwise use the organisation-authorised remote-access method."},{"id":"D","text":"Remove direct identifiers from the export and allow local storage if the colleague can delete it afterwards."}], correct:'C',
    explanation:'Permission to access information does not automatically authorise storage on an unmanaged device. Follow approved device and data-transfer controls.' },
  { id:'POST-06', type:'post', topic:'password_security', difficulty:4,
    prompt:'A password manager identifies that a password was reused on a third-party service involved in a breach. The work account has MFA enabled. What is the best response?',
    options:[{"id":"A","text":"Keep the work password because MFA is enabled, then review sign-in activity for any unfamiliar access."},{"id":"B","text":"Replace the reused work password with a unique one and review relevant account activity."},{"id":"C","text":"Change only the third-party password and ask the service desk to monitor the work account for alerts."},{"id":"D","text":"Schedule a work-password reset and retain the current MFA settings unless suspicious activity is detected."}], correct:'B',
    explanation:'Reused credentials may be tested against other services. Replace the exposed work password with a unique one and review account activity; MFA is an additional control, not a reason to ignore exposure.' },

  // FINAL: integrated workplace scenarios requiring applied judgement
  { id:'FINAL-01', type:'final', topic:'password_security', difficulty:5,
    prompt:'A sign-in log shows a successful login to your account from an unfamiliar location, followed by a legitimate login from your usual device. You did not travel or use a VPN. What should you do first?',
    options:[{"id":"A","text":"Record the unfamiliar location, check whether a corporate service used it and report if the sign-in remains unexplained."},{"id":"B","text":"Report suspected compromise promptly and follow the approved process to secure the account."},{"id":"C","text":"Change the password and revoke active sessions, then wait for the next security alert before reporting."},{"id":"D","text":"Ask the service desk to identify the location first, then decide whether account containment is necessary."}], correct:'B',
    explanation:'An unexplained successful sign-in is a potential compromise. Prompt reporting and the approved containment process are more important than waiting for further symptoms.' },
  { id:'FINAL-02', type:'final', topic:'phishing', difficulty:5,
    prompt:'A message from a known manager requests a confidential file. The display name and signature match previous messages, but the reply-to address is external and the deadline is unusually short. What is the strongest response?',
    options:[{"id":"A","text":"Send a version with direct identifiers removed while the sender's identity is being checked."},{"id":"B","text":"Reply to the external address and request confirmation before sharing the confidential file."},{"id":"C","text":"Pause disclosure, verify through a known independent channel and report the suspicious indicators."},{"id":"D","text":"Ask the manager's assistant to confirm the request using the existing email conversation."}], correct:'C',
    explanation:'Display names and signatures can be copied, and reply-to manipulation can redirect communication. Verify independently before disclosing confidential information.' },
  { id:'FINAL-03', type:'final', topic:'data_handling', difficulty:5,
    prompt:'A department requests a dataset for trend analysis. Direct identifiers are not required, but the source file contains names, contact details and case notes. What is the most appropriate preparation?',
    options:[{"id":"A","text":"Provide the source file in a restricted workspace because the department has an approved business purpose."},{"id":"B","text":"Remove names and contact details, then retain the case notes to preserve analytical context."},{"id":"C","text":"Prepare the minimum authorised dataset and assess whether remaining fields can identify people."},{"id":"D","text":"Create a copy with direct identifiers masked and rely on access controls to prevent wider disclosure."}], correct:'C',
    explanation:'Purpose limitation and data minimisation require reducing information to what the analysis needs. Removing names alone may not prevent re-identification from other fields.' },
  { id:'FINAL-04', type:'final', topic:'phishing', difficulty:5,
    prompt:'You receive an unexpected shared-file notification from a cloud service used by your organisation. The notification is technically plausible, but you were not expecting the file and the link requests a fresh sign-in. What should you do?',
    options:[{"id":"A","text":"Open the link on a managed device and check whether the browser blocks the destination before signing in."},{"id":"B","text":"Reply to the notification and ask the named sender to confirm that the document was shared."},{"id":"C","text":"Navigate independently to the known service, check for the share and report the unexpected notice."},{"id":"D","text":"Compare the sender address and document title with previous notifications before deciding whether to sign in."}], correct:'C',
    explanation:'A plausible notification can be imitated. Navigate independently to the trusted service rather than authenticating through an unexpected message link.' },
  { id:'FINAL-05', type:'final', topic:'password_security', difficulty:5,
    prompt:'An attacker repeatedly triggers MFA prompts while a user is working. A caller then offers to stop the prompts if the user reads out a verification code. What should the user do?',
    options:[{"id":"A","text":"Ask the caller to provide a service ticket number and verify it before responding to the MFA prompt."},{"id":"B","text":"Reject prompts you did not initiate, disclose no codes and report through a trusted support route."},{"id":"C","text":"Wait for the prompts to stop, then change the password and monitor the account for further requests."},{"id":"D","text":"Check the caller's name in the staff directory and ask them to confirm the authentication request."}], correct:'B',
    explanation:'This combines MFA fatigue with social engineering. Never disclose codes or approve unsolicited requests; report and secure the account through trusted channels.' },
  { id:'FINAL-06', type:'final', topic:'data_handling', difficulty:5,
    prompt:'A removable drive is found in a restricted office. A label identifies a department, but no owner is known. A colleague suggests checking its contents on an isolated workstation. What is the correct action for a non-technical employee?',
    options:[{"id":"A","text":"Connect it to a managed computer with current endpoint protection and avoid opening unfamiliar files."},{"id":"B","text":"Give it to authorised IT or security staff without connecting it or inspecting its contents."},{"id":"C","text":"Ask the named department to identify the drive and confirm whether its contents are expected."},{"id":"D","text":"Use a personal computer offline to identify the owner before handing the drive to IT."}], correct:'B',
    explanation:'Unknown removable media should be handled by authorised personnel under the organisation’s procedure. Employees should not attempt their own inspection.' },
  { id:'FINAL-07', type:'final', topic:'phishing', difficulty:5,
    prompt:'A supplier’s mailbox is suspected to be compromised. You have received an invoice change request from that mailbox, and a payment is scheduled today. Which action best protects the organisation?',
    options:[{"id":"A","text":"Pause the payment change, alert the appropriate team and verify through an established contact route."},{"id":"B","text":"Reply to the supplier mailbox requesting a second message with the updated payment information."},{"id":"C","text":"Ask the budget owner to approve the revised details because the invoice is due today."},{"id":"D","text":"Make a small test payment to the new account and wait for the supplier to confirm receipt."}], correct:'A',
    explanation:'Once compromise is suspected, messages from that mailbox cannot independently validate payment instructions. Pause the change and use an established out-of-band verification process.' },
  { id:'FINAL-08', type:'final', topic:'data_handling', difficulty:5,
    prompt:'You discover that a restricted report was uploaded to a collaboration space with link access enabled. You do not know whether anyone outside the intended group opened it. What should you do?',
    options:[{"id":"A","text":"Remove the file and recreate it in a restricted folder, then check whether the link remains accessible."},{"id":"B","text":"Report the possible exposure promptly and follow containment steps while preserving relevant details."},{"id":"C","text":"Disable link access and wait for the platform to confirm whether anyone outside the group opened it."},{"id":"D","text":"Contact the intended recipients to establish whether they forwarded the link before escalating the issue."}], correct:'B',
    explanation:'Potential exposure should be reported promptly. The response team can restrict access, assess logs and determine whether further action is required.' },
  { id:'FINAL-09', type:'final', topic:'password_security', difficulty:5,
    prompt:'A team is using a shared password for a low-impact application. The team argues that the account contains no sensitive records. Which recommendation is most defensible?',
    options:[{"id":"A","text":"Retain the shared password, rotate it quarterly and review membership during the next access check."},{"id":"B","text":"Use individual accounts where available; otherwise apply an approved managed credential process."},{"id":"C","text":"Keep one shared password in a restricted team document and record who retrieves it for each task."},{"id":"D","text":"Limit the password to the team lead and require colleagues to request access when the application is needed."}], correct:'B',
    explanation:'Low impact does not remove accountability or credential-reuse risks. Prefer individual identities; where technically unavailable, use an organisation-approved controlled alternative.' },
  { id:'FINAL-10', type:'final', topic:'data_handling', difficulty:5,
    prompt:'You are asked to discuss a customer incident during a video call from a shared public workspace. Participants are authorised, but people nearby may hear the conversation and see your screen. What is the best decision?',
    options:[{"id":"A","text":"Continue with headphones, avoid customer names and position the screen away from people nearby."},{"id":"B","text":"Share only the relevant application window and hide the customer reference from the visible screen."},{"id":"C","text":"Move to a private setting and use approved meeting and screen-sharing controls before discussion."},{"id":"D","text":"Use initials during the call and send the full case details to authorised attendees afterwards."}], correct:'C',
    explanation:'Authorised meeting participants do not eliminate the risk of disclosure to bystanders. Protect spoken information and screen content in a private setting.' },

  // CHECKPOINTS: two applied questions per module; assessed, with feedback on submission
  { id:'CP-PASS-01', type:'checkpoint', module:'password_security', topic:'password_security', difficulty:4,
    prompt:'A user reports a password-manager alert that a credential used for a work service appears in a third-party breach. The work account has not shown suspicious activity. Which response is most appropriate?',
    options:[{"id":"A","text":"Wait for an unsuccessful sign-in alert before changing the credential used for the work service."},{"id":"B","text":"Replace the exposed work credential through the genuine service and review account activity."},{"id":"C","text":"Change the third-party password and retain the work password if it is recorded as unique."},{"id":"D","text":"Ask the service desk to confirm the breach before changing the work credential or reviewing access."}], correct:'B',
    explanation:'A breached or reused credential should be treated as exposed. Replace it safely and review the account; do not wait for proof of misuse.' },
  { id:'CP-PASS-02', type:'checkpoint', module:'password_security', topic:'password_security', difficulty:4,
    prompt:'A user receives repeated MFA prompts and then a call from someone claiming to be the service desk. The caller asks the user to approve one prompt to clear the queue. What should the user do?',
    options:[{"id":"A","text":"Ask the caller to verify the employee number and ticket reference before deciding whether to approve."},{"id":"B","text":"Reject unsolicited prompts, share no codes and report through a known support channel."},{"id":"C","text":"Remain on the call, ignore the prompts and ask the caller to explain the authentication activity."},{"id":"D","text":"Approve one prompt only after the caller confirms the service desk ticket reference."}], correct:'B',
    explanation:'This is consistent with MFA fatigue and social engineering. Do not approve a sign-in you did not initiate or rely on the caller’s identity claim.' },
  { id:'CP-PHISH-01', type:'checkpoint', module:'phishing', topic:'phishing', difficulty:4,
    prompt:'A known colleague sends a cloud-document link from their usual account. The message asks you to re-authenticate, but the colleague is currently on leave. What is the safest response?',
    options:[{"id":"A","text":"Open the document from the familiar account and inspect its contents before entering credentials."},{"id":"B","text":"Verify the request through a separate trusted route and report it if it was not sent."},{"id":"C","text":"Reply to the same email thread and wait for a response before using the document link."},{"id":"D","text":"Ask another team member to open the document and confirm whether the page appears genuine."}], correct:'B',
    explanation:'A known account may be compromised or misused. Verify unexpected requests independently, especially where context is inconsistent.' },
  { id:'CP-PHISH-02', type:'checkpoint', module:'phishing', topic:'phishing', difficulty:4,
    prompt:'A message contains no obvious spelling errors and uses the correct company logo. Its link redirects to a domain that differs from the organisation’s normal sign-in domain. What should you conclude?',
    options:[{"id":"A","text":"Trust the message if the organisation logo, spelling and writing style match previous notifications."},{"id":"B","text":"Treat the domain mismatch as a warning; do not sign in and verify through a trusted route."},{"id":"C","text":"Check for HTTPS and a browser padlock before entering the organisation credentials."},{"id":"D","text":"Confirm that the message reached the work mailbox and that the document name is expected."}], correct:'B',
    explanation:'Branding, spelling and HTTPS do not establish legitimacy. A mismatched destination is a reason to stop and verify through a trusted route.' },
  { id:'CP-DATA-01', type:'checkpoint', module:'data_handling', topic:'data_handling', difficulty:4,
    prompt:'A manager authorises a report for an external partner. The report includes an appendix with personal data that is not relevant to the partner’s task. What should you do?',
    options:[{"id":"A","text":"Send the approved report unchanged because the external partner is an authorised recipient."},{"id":"B","text":"Remove the unnecessary appendix, review the remaining content and use approved sharing controls."},{"id":"C","text":"Password-protect the complete report and send the password through a separate communication channel."},{"id":"D","text":"Replace customer names with initials and share the report through a restricted access link."}], correct:'B',
    explanation:'Authorisation to share a report does not justify disclosing irrelevant personal data. Minimise the content and apply approved sharing controls.' },
  { id:'CP-DATA-02', type:'checkpoint', module:'data_handling', topic:'data_handling', difficulty:4,
    prompt:'A colleague requests access to a folder for a short assignment. The folder contains both required project material and unrelated restricted records. What is the correct access decision?',
    options:[{"id":"A","text":"Grant temporary access to the full folder and remove the permission when the assignment ends."},{"id":"B","text":"Provide a controlled location with only authorised material and access limited to the task period."},{"id":"C","text":"Send a copy of the folder and ask the colleague to remove files outside the assignment scope."},{"id":"D","text":"Grant folder access and identify the restricted records that the colleague should avoid opening."}], correct:'B',
    explanation:'Least privilege applies to temporary work as well. Scope access to the required material and duration rather than relying on the user to avoid unrelated records.' }
];

// ============================================================
// SERVER-SIDE MISSIONS
// ============================================================

const missionBank = {
  password_breach: {
    id:'password_breach',
    title:'PASSWORD BREACH',
    description:'A work account has been compromised. Arrange the incident-response actions into the safest operational sequence before restoring access.',
    gameType:'sequence',
    steps:[
      {id:'PB-CONTAIN',title:'Contain the account',description:'Restrict the compromised account and revoke active sessions to stop further access.'},
      {id:'PB-REPORT',title:'Report the incident',description:'Notify the security or IT response team through the approved incident channel.'},
      {id:'PB-RESET',title:'Reset the credential',description:'Reset the password through the genuine identity service using a unique credential.'},
      {id:'PB-VERIFY',title:'Verify and restore protection',description:'Review sign-in activity, re-establish MFA and restore access only when authorised.'}
    ],
    correctSequence:['PB-CONTAIN','PB-REPORT','PB-RESET','PB-VERIFY']
  },
  phishing_detective: {
    id:'phishing_detective',
    title:'PHISHING DETECTIVE',
    description:'Inspect the email, select the suspicious clues and report the message. Click the parts of the email that need investigation.',
    gameType:'email_investigation',
    investigation:{
      senderName:'IT Service Desk',
      senderAddress:'support@company-security-alerts.com',
      replyTo:'account-review@secure-company-help.net',
      subject:'URGENT: Mailbox access will be suspended',
      date:'Today, 08:14',
      body:[
        'Dear Employee,',
        'Our system detected an issue with your mailbox. Your access will be suspended in 30 minutes unless you verify your account immediately.',
        'Use the secure verification page below to prevent interruption. Failure to act may result in permanent account restriction.',
        'Thank you, IT Service Desk'
      ],
      linkLabel:'VERIFY YOUR MAILBOX NOW',
      linkDestination:'http://company-mailbox-verify.example-login.net/session',
      targets:[
        {id:'sender',label:'Sender address',area:'sender'},
        {id:'reply_to',label:'Reply-to address',area:'reply-to'},
        {id:'link',label:'Link destination',area:'link'},
        {id:'urgency',label:'Urgent threat / deadline',area:'message'},
        {id:'credentials',label:'Request to verify account credentials',area:'message'},
        {id:'greeting',label:'Generic greeting',area:'message'},
        {id:'signature',label:'Email signature',area:'signature'},
        {id:'date',label:'Message date and time',area:'date'}
      ]
    },
    correctFindings:['sender','reply_to','link','urgency','credentials']
  },
  data_guardian: {
    id:'data_guardian',
    title:'DATA GUARDIAN',
    description:'Sort workplace information into the correct handling categories. Select a record, then place it in the appropriate classification zone.',
    gameType:'classification',
    categories:[
      {id:'public',label:'PUBLIC',description:'Approved for unrestricted public release'},
      {id:'internal',label:'INTERNAL',description:'For routine use within the organisation'},
      {id:'confidential',label:'CONFIDENTIAL',description:'Restricted business or customer information'},
      {id:'restricted',label:'RESTRICTED',description:'Highly sensitive information requiring strict controls'}
    ],
    items:[
      {id:'DG-PRESS',name:'Published press release',description:'A statement already approved and published on the organisation website.'},
      {id:'DG-ROSTER',name:'Internal staff rota',description:'A routine team schedule containing employee names and shift allocations.'},
      {id:'DG-CUSTOMER',name:'Customer account export',description:'A file containing customer contact details and account references.'},
      {id:'DG-PAYROLL',name:'Payroll and bank details',description:'Employee salary records, bank account details and national identifiers.'},
      {id:'DG-POLICY',name:'Internal process guide',description:'A non-public operational guide intended for employees.'},
      {id:'DG-KEYS',name:'Recovery codes and access secrets',description:'Authentication recovery material that could enable access to protected systems.'}
    ],
    correctCategories:{
      'DG-PRESS':'public',
      'DG-ROSTER':'internal',
      'DG-CUSTOMER':'confidential',
      'DG-PAYROLL':'restricted',
      'DG-POLICY':'internal',
      'DG-KEYS':'restricted'
    }
  }
};

// ============================================================
// SHARED HELPERS
// ============================================================

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function rankTitle(percentage) {
  if (percentage < 50) return 'Rookie Under Review';
  if (percentage < 60) return 'Cyber Recruit';
  if (percentage < 70) return 'Threat Hunter';
  if (percentage < 80) return 'Cyber Sentinel';
  if (percentage < 90) return 'Cyber Guardian';
  return 'Cyber Overlord';
}

// Generate and persist a separate random order for questions and options.
function createQuestionOrder(rows) {
  const orderedRows = shuffle(rows);
  const questionOrder = orderedRows.map(row => row.question_id);
  const optionOrder = {};

  for (const row of rows) {
    const options = typeof row.options === 'string'
      ? JSON.parse(row.options)
      : row.options;

    optionOrder[row.question_id] = shuffle(options).map(option => option.id);
  }

  return { questionOrder, optionOrder };
}

// Build the public response using the saved order.
// Correct answers and explanations are never sent to the browser here.
function buildOrderedQuestions(rows, questionOrder, optionOrder) {
  const rowMap = new Map(rows.map(row => [row.question_id, row]));

  if (!Array.isArray(questionOrder) ||
      questionOrder.length !== rows.length ||
      questionOrder.some(id => !rowMap.has(id)) ||
      new Set(questionOrder).size !== rows.length) {
    throw createHttpError(500, 'The saved question order is invalid. Please contact the administrator.');
  }

  return questionOrder.map(questionId => {
    const row = rowMap.get(questionId);
    const options = typeof row.options === 'string'
      ? JSON.parse(row.options)
      : row.options;

    const savedOptionIds = optionOrder?.[questionId];
    const optionMap = new Map(options.map(option => [option.id, option]));

    if (!Array.isArray(savedOptionIds) ||
        savedOptionIds.length !== options.length ||
        savedOptionIds.some(id => !optionMap.has(id)) ||
        new Set(savedOptionIds).size !== options.length) {
      throw createHttpError(500, `The saved answer order is invalid for ${questionId}.`);
    }

    return {
      questionId: row.question_id,
      topic: row.topic,
      difficulty: row.difficulty,
      prompt: row.prompt,
      options: savedOptionIds.map(id => {
        const option = optionMap.get(id);
        return { id: option.id, text: option.text };
      })
    };
  });
}

function publicMission(mission) {
  const result = {
    missionId:mission.id,
    title:mission.title,
    description:mission.description,
    gameType:mission.gameType
  };

  if (mission.gameType === 'email_investigation') {
    result.investigation = {
      ...mission.investigation,
      body:[...mission.investigation.body],
      targets:mission.investigation.targets.map(target => ({ ...target }))
    };
    return result;
  }

  if (mission.gameType === 'sequence') {
    // The action cards are deliberately presented in a shuffled order.
    // The correct sequence remains server-side.
    result.steps = shuffle(mission.steps).map(step => ({ ...step }));
    return result;
  }

  if (mission.gameType === 'classification') {
    result.categories = mission.categories.map(category => ({ ...category }));
    result.items = shuffle(mission.items).map(item => ({ ...item }));
    return result;
  }

  throw new Error(`Unsupported mission game type: ${mission.gameType}`);
}

function createHttpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function cleanOptionalName(value, fieldName) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw createHttpError(400, `${fieldName} must be text.`);
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned.length > 80) {
    throw createHttpError(400, `${fieldName} must contain between 1 and 80 characters.`);
  }
  if (/[<>\u0000-\u001f]/.test(cleaned)) {
    throw createHttpError(400, `${fieldName} contains unsupported characters.`);
  }
  return cleaned;
}

async function getAssessmentStatus(sessionId, type, client = pool) {
  const result = await client.query(
    `SELECT status FROM hf_assessment_attempts
     WHERE session_id = $1 AND assessment_type = $2 AND status = 'completed' LIMIT 1`,
    [sessionId, type]
  );
  return result.rowCount > 0;
}

async function requirePreAssessment(sessionId, client = pool) {
  if (!(await getAssessmentStatus(sessionId, 'pre', client))) {
    throw createHttpError(403, 'Complete the pre-training assessment before starting the training modules.');
  }
}

async function requirePreviousModule(sessionId, moduleId, client = pool) {
  const index = moduleOrder.indexOf(moduleId);
  if (index <= 0) return;
  const previousModuleId = moduleOrder[index - 1];
  const result = await client.query(
    `SELECT checkpoint_completed FROM hf_module_progress WHERE session_id = $1 AND module_id = $2`,
    [sessionId, previousModuleId]
  );
  if (result.rowCount !== 1 || result.rows[0].checkpoint_completed !== true) {
    throw createHttpError(403, 'Complete the previous training module and its checkpoint first.');
  }
}

async function requireAllTrainingCompleted(sessionId, client = pool) {
  const result = await client.query(
    `SELECT COUNT(*)::int AS completed_count FROM hf_module_progress
     WHERE session_id = $1 AND checkpoint_completed = TRUE AND module_id = ANY($2::varchar[])`,
    [sessionId, moduleOrder]
  );
  if (result.rows[0].completed_count !== moduleOrder.length) {
    throw createHttpError(403, 'Complete all training videos and checkpoints before accessing the missions.');
  }
}

async function requireAllMissionsCompleted(sessionId, client = pool) {
  const result = await client.query(
    `SELECT COUNT(DISTINCT mission_id)::int AS completed_count FROM hf_mission_attempts
     WHERE session_id = $1 AND mission_id = ANY($2::varchar[]) AND is_completed = TRUE`,
    [sessionId, missionOrder]
  );
  if (result.rows[0].completed_count !== missionOrder.length) {
    throw createHttpError(403, 'Complete all three interactive missions before starting the post-training assessment.');
  }
}

async function enforceAssessmentOrder(sessionId, type, client = pool) {
  if (type === 'pre') return;
  await requirePreAssessment(sessionId, client);
  if (type === 'post') {
    await requireAllTrainingCompleted(sessionId, client);
    await requireAllMissionsCompleted(sessionId, client);
    return;
  }
  if (type === 'final' && !(await getAssessmentStatus(sessionId, 'post', client))) {
    throw createHttpError(403, 'Complete the post-training assessment before starting the final assessment.');
  }
}

// ============================================================
// DATABASE INITIALISATION AND NON-DESTRUCTIVE MIGRATIONS
// ============================================================

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hf_participants (
      participant_id UUID PRIMARY KEY,
      participant_code VARCHAR(24) UNIQUE NOT NULL,
      consent_version VARCHAR(20) NOT NULL,
      consented_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE hf_participants ADD COLUMN IF NOT EXISTS first_name VARCHAR(80);
    ALTER TABLE hf_participants ADD COLUMN IF NOT EXISTS last_name VARCHAR(80);
    ALTER TABLE hf_participants ADD COLUMN IF NOT EXISTS display_name VARCHAR(80);
    ALTER TABLE hf_participants ADD COLUMN IF NOT EXISTS leaderboard_public BOOLEAN NOT NULL DEFAULT TRUE;

    CREATE TABLE IF NOT EXISTS hf_sessions (
      session_id UUID PRIMARY KEY,
      participant_id UUID NOT NULL REFERENCES hf_participants(participant_id),
      token_hash CHAR(64) UNIQUE NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'completed', 'expired', 'revoked')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      completed_at TIMESTAMPTZ
    );

    CREATE TABLE IF NOT EXISTS hf_question_bank (
      question_id VARCHAR(40) PRIMARY KEY,
      assessment_type VARCHAR(20) NOT NULL
        CHECK (assessment_type IN ('pre', 'post', 'final', 'checkpoint')),
      module_id VARCHAR(40),
      topic VARCHAR(40) NOT NULL,
      difficulty SMALLINT NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
      prompt TEXT NOT NULL,
      options JSONB NOT NULL,
      correct_option VARCHAR(4) NOT NULL,
      explanation TEXT NOT NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS hf_assessment_attempts (
      attempt_id UUID PRIMARY KEY,
      session_id UUID NOT NULL REFERENCES hf_sessions(session_id),
      assessment_type VARCHAR(20) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'in_progress'
        CHECK (status IN ('in_progress', 'completed', 'abandoned')),
      question_count INTEGER NOT NULL,
      score INTEGER,
      percentage NUMERIC(5,2),
      rank_title VARCHAR(40),
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      submitted_at TIMESTAMPTZ,
      time_seconds INTEGER
    );

    -- Persist randomised order for each assessment attempt.
    ALTER TABLE hf_assessment_attempts
      ADD COLUMN IF NOT EXISTS question_order JSONB;
    ALTER TABLE hf_assessment_attempts
      ADD COLUMN IF NOT EXISTS option_order JSONB;

    CREATE UNIQUE INDEX IF NOT EXISTS hf_one_completed_or_active_assessment
      ON hf_assessment_attempts(session_id, assessment_type)
      WHERE status IN ('in_progress', 'completed');

    CREATE TABLE IF NOT EXISTS hf_assessment_responses (
      response_id BIGSERIAL PRIMARY KEY,
      attempt_id UUID NOT NULL REFERENCES hf_assessment_attempts(attempt_id),
      question_id VARCHAR(40) NOT NULL REFERENCES hf_question_bank(question_id),
      selected_option VARCHAR(4) NOT NULL,
      is_correct BOOLEAN NOT NULL,
      answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (attempt_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS hf_module_progress (
      session_id UUID NOT NULL REFERENCES hf_sessions(session_id),
      module_id VARCHAR(40) NOT NULL,
      video_completed BOOLEAN NOT NULL DEFAULT FALSE,
      checkpoint_completed BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (session_id, module_id)
    );

    -- Persist randomised order for each participant's module checkpoint.
    ALTER TABLE hf_module_progress
      ADD COLUMN IF NOT EXISTS checkpoint_question_order JSONB;
    ALTER TABLE hf_module_progress
      ADD COLUMN IF NOT EXISTS checkpoint_option_order JSONB;
    ALTER TABLE hf_module_progress
      ADD COLUMN IF NOT EXISTS video_watch_seconds INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE hf_module_progress
      ADD COLUMN IF NOT EXISTS video_duration_seconds INTEGER;
    ALTER TABLE hf_module_progress
      ADD COLUMN IF NOT EXISTS video_last_position_seconds NUMERIC(10,2) NOT NULL DEFAULT 0;
    ALTER TABLE hf_module_progress
      ADD COLUMN IF NOT EXISTS video_last_heartbeat_at TIMESTAMPTZ;
    ALTER TABLE hf_module_progress
      ADD COLUMN IF NOT EXISTS video_watch_started_at TIMESTAMPTZ;

    CREATE TABLE IF NOT EXISTS hf_checkpoint_responses (
      checkpoint_response_id BIGSERIAL PRIMARY KEY,
      session_id UUID NOT NULL REFERENCES hf_sessions(session_id),
      question_id VARCHAR(40) NOT NULL REFERENCES hf_question_bank(question_id),
      selected_option VARCHAR(4) NOT NULL,
      is_correct BOOLEAN NOT NULL,
      attempt_number INTEGER NOT NULL,
      answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS hf_mission_attempts (
      mission_attempt_id BIGSERIAL PRIMARY KEY,
      session_id UUID NOT NULL REFERENCES hf_sessions(session_id),
      mission_id VARCHAR(40) NOT NULL,
      decisions JSONB NOT NULL DEFAULT '[]'::jsonb,
      score INTEGER NOT NULL DEFAULT 0,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Record every mission submission for learning analytics. Older rows
    -- represent successful completions because failed attempts were not stored.
    ALTER TABLE hf_mission_attempts
      ADD COLUMN IF NOT EXISTS attempt_number INTEGER;
    ALTER TABLE hf_mission_attempts
      ADD COLUMN IF NOT EXISTS total INTEGER;
    ALTER TABLE hf_mission_attempts
      ADD COLUMN IF NOT EXISTS percentage NUMERIC(5,2);
    ALTER TABLE hf_mission_attempts
      ADD COLUMN IF NOT EXISTS is_completed BOOLEAN NOT NULL DEFAULT FALSE;

    WITH numbered AS (
      SELECT mission_attempt_id,
             ROW_NUMBER() OVER (
               PARTITION BY session_id, mission_id
               ORDER BY completed_at, mission_attempt_id
             )::INTEGER AS attempt_number
      FROM hf_mission_attempts
      WHERE attempt_number IS NULL
    )
    UPDATE hf_mission_attempts AS attempts
    SET attempt_number = numbered.attempt_number,
        is_completed = TRUE
    FROM numbered
    WHERE attempts.mission_attempt_id = numbered.mission_attempt_id;

    UPDATE hf_mission_attempts
    SET attempt_number = 1
    WHERE attempt_number IS NULL;
  `);

  for (const question of questionBank) {
    await pool.query(
      `INSERT INTO hf_question_bank
        (question_id, assessment_type, module_id, topic, difficulty, prompt, options, correct_option, explanation, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,TRUE)
       ON CONFLICT (question_id) DO UPDATE SET
         assessment_type = EXCLUDED.assessment_type,
         module_id = EXCLUDED.module_id,
         topic = EXCLUDED.topic,
         difficulty = EXCLUDED.difficulty,
         prompt = EXCLUDED.prompt,
         options = EXCLUDED.options,
         correct_option = EXCLUDED.correct_option,
         explanation = EXCLUDED.explanation,
         active = TRUE`,
      [question.id, question.type, question.module || null, question.topic,
        question.difficulty, question.prompt, JSON.stringify(question.options),
        question.correct, question.explanation]
    );
  }

  console.log('Development database ready; hf_* tables checked, random-order columns migrated and question bank synchronised.');
}

// ============================================================
// SESSION AUTHENTICATION
// ============================================================

async function loadSession(req, res, next, allowCompleted) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || token.length < 32) {
      return res.status(401).json({ error: 'A valid session token is required.' });
    }

    const result = await pool.query(
      `SELECT s.session_id, s.participant_id, p.participant_code,
              p.first_name, p.last_name, p.display_name, p.leaderboard_public,
              s.status, s.expires_at
       FROM hf_sessions s JOIN hf_participants p ON p.participant_id = s.participant_id
       WHERE s.token_hash = $1`,
      [sha256(token)]
    );
    if (result.rowCount !== 1) return res.status(401).json({ error: 'Invalid session.' });

    const session = result.rows[0];
    const activeAndValid = session.status === 'active' && new Date(session.expires_at) > new Date();
    const completedAllowed = allowCompleted && session.status === 'completed';
    if (!activeAndValid && !completedAllowed) {
      return res.status(401).json({ error: 'Session is expired or inactive. Register again to start a new session.' });
    }
    req.session = session;
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireSession(req, res, next) {
  return loadSession(req, res, next, false);
}
function requireSessionAccess(req, res, next) {
  return loadSession(req, res, next, true);
}

// ============================================================
// ERROR HANDLING AND HEALTH
// ============================================================

function handleError(error, req, res, next) {
  console.error('API error:', error);
  if (res.headersSent) return next(error);
  res.status(error.statusCode || 500).json({
    error: error.statusCode ? error.message : 'An unexpected server error occurred.'
  });
}

app.get('/api/health', async (req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok:true, database:'connected', environment:'development-backend' });
  } catch (error) { next(error); }
});

// ============================================================
// PARTICIPANT REGISTRATION
// ============================================================

app.post('/api/v2/register', async (req, res, next) => {
  try {
    if (req.body?.consentAccepted !== true) {
      return res.status(400).json({ error:'Participant consent is required before registration.' });
    }

    const firstName = cleanOptionalName(req.body.firstName, 'First name');
    const lastName = cleanOptionalName(req.body.lastName, 'Last name');
    let displayName = cleanOptionalName(req.body.displayName, 'Display name');
    if (!displayName && (firstName || lastName)) {
      displayName = [firstName, lastName].filter(Boolean).join(' ').slice(0, 80);
    }
    const leaderboardPublic = req.body.leaderboardPublic === undefined
      ? true
      : req.body.leaderboardPublic;
    if (typeof leaderboardPublic !== 'boolean') {
      return res.status(400).json({ error:'leaderboardPublic must be true or false.' });
    }

    const participantId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256(rawToken);
    const participantCode = `AGENT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    await withTransaction(async client => {
      await client.query(
        `INSERT INTO hf_participants
          (participant_id, participant_code, consent_version, consented_at,
           first_name, last_name, display_name, leaderboard_public)
         VALUES ($1,$2,$3,NOW(),$4,$5,$6,$7)`,
        [participantId, participantCode, CONSENT_VERSION, firstName, lastName, displayName, leaderboardPublic]
      );
      await client.query(
        `INSERT INTO hf_sessions (session_id, participant_id, token_hash, expires_at)
         VALUES ($1,$2,$3,NOW() + ($4 * INTERVAL '1 hour'))`,
        [sessionId, participantId, tokenHash, SESSION_HOURS]
      );
    });

    res.status(201).json({
      participantCode, sessionId, sessionToken:rawToken,
      displayName, leaderboardPublic,
      expiresInHours:SESSION_HOURS, consentVersion:CONSENT_VERSION
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

// ============================================================
// CURRENT SESSION
// ============================================================

app.get('/api/v2/session', requireSessionAccess, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    sessionId:req.session.session_id,
    participantCode:req.session.participant_code,
    firstName:req.session.first_name,
    lastName:req.session.last_name,
    displayName:req.session.display_name,
    leaderboardPublic:req.session.leaderboard_public,
    status:req.session.status,
    expiresAt:req.session.expires_at
  });
});

app.post('/api/v2/session/complete', requireSessionAccess, async (req, res, next) => {
  try {
    const result = await pool.query(
      `UPDATE hf_sessions
       SET status='completed', completed_at=COALESCE(completed_at,NOW())
       WHERE session_id=$1
       RETURNING status, completed_at`,
      [req.session.session_id]
    );

    if (result.rowCount !== 1) {
      return res.status(404).json({ error:'The participant session could not be found.' });
    }

    res.set('Cache-Control', 'no-store');
    res.json({
      sessionClosed:true,
      status:result.rows[0].status,
      completedAt:result.rows[0].completed_at
    });
  } catch (error) {
    next(error);
  }
});

// ============================================================
// ASSESSMENT START
// Question and option order are generated once and saved per attempt.
// A refresh or resume returns the exact same saved ordering.
// ============================================================

app.post('/api/v2/assessments/:type/start', requireSession, async (req, res, next) => {
  try {
    const type = req.params.type;
    if (!validAssessmentTypes.has(type)) {
      return res.status(400).json({ error:'Assessment type must be pre, post or final.' });
    }

    const result = await withTransaction(async client => {
      await client.query(
        'SELECT session_id FROM hf_sessions WHERE session_id = $1 FOR UPDATE',
        [req.session.session_id]
      );
      await enforceAssessmentOrder(req.session.session_id, type, client);

      const existing = await client.query(
        `SELECT attempt_id, status, question_order, option_order
         FROM hf_assessment_attempts
         WHERE session_id = $1 AND assessment_type = $2
         ORDER BY started_at DESC LIMIT 1 FOR UPDATE`,
        [req.session.session_id, type]
      );

      if (existing.rowCount && existing.rows[0].status === 'completed') {
        throw createHttpError(409, 'This assessment has already been completed in this session.');
      }

      const questions = await client.query(
        `SELECT question_id, topic, difficulty, prompt, options
         FROM hf_question_bank WHERE assessment_type = $1 AND active = TRUE`,
        [type]
      );

      const expectedCount = type === 'final' ? 10 : 6;
      if (questions.rowCount !== expectedCount) {
        throw createHttpError(500, 'The configured question bank has an unexpected question count.');
      }

      if (existing.rowCount && existing.rows[0].status === 'in_progress') {
        const attempt = existing.rows[0];
        let questionOrder = attempt.question_order;
        let optionOrder = attempt.option_order;

        // Older in-progress attempts created before this migration receive
        // one saved order the first time they are resumed.
        if (!Array.isArray(questionOrder) || !optionOrder || typeof optionOrder !== 'object') {
          const generated = createQuestionOrder(questions.rows);
          questionOrder = generated.questionOrder;
          optionOrder = generated.optionOrder;

          await client.query(
            `UPDATE hf_assessment_attempts
             SET question_order = $1::jsonb, option_order = $2::jsonb
             WHERE attempt_id = $3`,
            [JSON.stringify(questionOrder), JSON.stringify(optionOrder), attempt.attempt_id]
          );
        }

        return {
          statusCode:200,
          attemptId:attempt.attempt_id,
          assessmentType:type,
          questions:buildOrderedQuestions(questions.rows, questionOrder, optionOrder)
        };
      }

      const attemptId = crypto.randomUUID();
      const generated = createQuestionOrder(questions.rows);

      await client.query(
        `INSERT INTO hf_assessment_attempts
          (attempt_id, session_id, assessment_type, question_count, question_order, option_order)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb)`,
        [
          attemptId,
          req.session.session_id,
          type,
          questions.rowCount,
          JSON.stringify(generated.questionOrder),
          JSON.stringify(generated.optionOrder)
        ]
      );

      return {
        statusCode:201,
        attemptId,
        assessmentType:type,
        questions:buildOrderedQuestions(
          questions.rows,
          generated.questionOrder,
          generated.optionOrder
        )
      };
    });

    res.set('Cache-Control', 'no-store');
    res.status(result.statusCode).json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

// ============================================================
// ASSESSMENT SUBMISSION - server-side scoring
// ============================================================

app.post('/api/v2/assessments/:type/submit', requireSession, async (req, res, next) => {
  try {
    const type = req.params.type;
    const { attemptId, answers } = req.body || {};
    if (!validAssessmentTypes.has(type)) return res.status(400).json({ error:'Invalid assessment type.' });
    if (typeof attemptId !== 'string' || !Array.isArray(answers)) return res.status(400).json({ error:'attemptId and answers are required.' });

    const result = await withTransaction(async client => {
      const attemptResult = await client.query(
        `SELECT * FROM hf_assessment_attempts
         WHERE attempt_id = $1 AND session_id = $2 AND assessment_type = $3 FOR UPDATE`,
        [attemptId, req.session.session_id, type]
      );
      if (attemptResult.rowCount !== 1 || attemptResult.rows[0].status !== 'in_progress') {
        throw createHttpError(409, 'Assessment attempt is invalid or already submitted.');
      }

      const questionResult = await client.query(
        `SELECT question_id, topic, correct_option, options FROM hf_question_bank
         WHERE assessment_type = $1 AND active = TRUE`,
        [type]
      );
      if (questionResult.rowCount !== attemptResult.rows[0].question_count || answers.length !== questionResult.rowCount) {
        throw createHttpError(400, 'Submit an answer for every question exactly once.');
      }

      const answerMap = new Map();
      for (const answer of answers) {
        if (!answer || typeof answer.questionId !== 'string' || typeof answer.selectedOption !== 'string') {
          throw createHttpError(400, 'Each answer must include questionId and selectedOption.');
        }
        if (answerMap.has(answer.questionId)) throw createHttpError(400, 'Duplicate question answers are not allowed.');
        answerMap.set(answer.questionId, answer.selectedOption);
      }

      const validIds = new Set(questionResult.rows.map(q => q.question_id));
      if (answerMap.size !== validIds.size || [...answerMap.keys()].some(id => !validIds.has(id))) {
        throw createHttpError(400, 'The submitted question set does not match this assessment.');
      }

      let score = 0;
      const topicTotals = {};

      for (const question of questionResult.rows) {
        const selected = answerMap.get(question.question_id);
        if (!question.options.some(option => option.id === selected)) {
          throw createHttpError(400, `Invalid option submitted for ${question.question_id}.`);
        }

        const correct = selected === question.correct_option;
        if (correct) score++;

        if (!topicTotals[question.topic]) topicTotals[question.topic] = { correct:0, total:0 };
        topicTotals[question.topic].total++;
        if (correct) topicTotals[question.topic].correct++;

        await client.query(
          `INSERT INTO hf_assessment_responses (attempt_id, question_id, selected_option, is_correct)
           VALUES ($1,$2,$3,$4)`,
          [attemptId, question.question_id, selected, correct]
        );
      }

      const total = questionResult.rowCount;
      const percentage = Number(((score / total) * 100).toFixed(2));
      const rank = type === 'final' ? rankTitle(percentage) : null;
      const elapsed = Math.max(0, Math.floor(
        (Date.now() - new Date(attemptResult.rows[0].started_at).getTime()) / 1000
      ));

      await client.query(
        `UPDATE hf_assessment_attempts SET status='completed', score=$1, percentage=$2,
         rank_title=$3, submitted_at=NOW(), time_seconds=$4 WHERE attempt_id=$5`,
        [score, percentage, rank, elapsed, attemptId]
      );

      if (type === 'final') {
        await client.query(
          `UPDATE hf_sessions SET status='completed', completed_at=NOW() WHERE session_id=$1`,
          [req.session.session_id]
        );
      }

      return {
        assessmentType:type,
        score,
        total,
        percentage,
        passed:percentage >= PASS_MARK,
        passMark:PASS_MARK,
        rankTitle:rank,
        timeSeconds:elapsed,
        topicBreakdown:topicTotals
      };
    });

    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

// ============================================================
// TRAINING CHECKPOINT RETRIEVAL
// Checkpoint order is saved per session and module.
// ============================================================

app.get('/api/v2/modules/:moduleId/checkpoints', requireSession, async (req, res, next) => {
  try {
    const moduleId = req.params.moduleId;
    if (!validModules.has(moduleId)) {
      return res.status(400).json({ error:'Unknown training module.' });
    }

    const result = await withTransaction(async client => {
      await requirePreAssessment(req.session.session_id, client);
      await requirePreviousModule(req.session.session_id, moduleId, client);

      const progress = await client.query(
        `SELECT video_completed, checkpoint_question_order, checkpoint_option_order
         FROM hf_module_progress
         WHERE session_id=$1 AND module_id=$2
         FOR UPDATE`,
        [req.session.session_id, moduleId]
      );

      if (progress.rowCount !== 1 || progress.rows[0].video_completed !== true) {
        throw createHttpError(403, 'Complete the training video before opening its checkpoint.');
      }

      const questions = await client.query(
        `SELECT question_id, topic, difficulty, prompt, options
         FROM hf_question_bank
         WHERE assessment_type='checkpoint' AND module_id=$1 AND active=TRUE`,
        [moduleId]
      );

      if (questions.rowCount !== 2) {
        throw createHttpError(500, 'The module must have exactly two checkpoint questions.');
      }

      let questionOrder = progress.rows[0].checkpoint_question_order;
      let optionOrder = progress.rows[0].checkpoint_option_order;

      if (!Array.isArray(questionOrder) || !optionOrder || typeof optionOrder !== 'object') {
        const generated = createQuestionOrder(questions.rows);
        questionOrder = generated.questionOrder;
        optionOrder = generated.optionOrder;

        await client.query(
          `UPDATE hf_module_progress
           SET checkpoint_question_order=$1::jsonb,
               checkpoint_option_order=$2::jsonb,
               updated_at=NOW()
           WHERE session_id=$3 AND module_id=$4`,
          [
            JSON.stringify(questionOrder),
            JSON.stringify(optionOrder),
            req.session.session_id,
            moduleId
          ]
        );
      }

      // Return only a completion flag for each checkpoint question.
      // Correct-answer keys and selected options remain server-side.
      const answeredResult = await client.query(
        `SELECT DISTINCT question_id
         FROM hf_checkpoint_responses
         WHERE session_id=$1 AND is_correct=TRUE
           AND question_id = ANY($2::text[])`,
        [req.session.session_id, questionOrder]
      );
      const correctlyAnswered = new Set(
        answeredResult.rows.map(row => row.question_id)
      );

      const orderedQuestions = buildOrderedQuestions(
        questions.rows,
        questionOrder,
        optionOrder
      ).map(question => ({
        ...question,
        correctlyAnswered:correctlyAnswered.has(question.questionId)
      }));

      return {
        moduleId,
        questions:orderedQuestions
      };
    });

    res.set('Cache-Control', 'no-store');
    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

// ============================================================
// TRAINING CHECKPOINT ANSWER
// ============================================================

app.post('/api/v2/modules/:moduleId/checkpoints/:questionId/answer', requireSession, async (req, res, next) => {
  try {
    const { moduleId, questionId } = req.params;
    const { selectedOption } = req.body || {};

    if (!validModules.has(moduleId) || typeof selectedOption !== 'string') {
      return res.status(400).json({ error:'A valid module and selectedOption are required.' });
    }

    const result = await withTransaction(async client => {
      await requirePreAssessment(req.session.session_id, client);
      await requirePreviousModule(req.session.session_id, moduleId, client);
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
        [req.session.session_id, questionId]
      );

      const progress = await client.query(
        `SELECT video_completed, checkpoint_question_order
         FROM hf_module_progress
         WHERE session_id=$1 AND module_id=$2 FOR UPDATE`,
        [req.session.session_id, moduleId]
      );

      if (progress.rowCount !== 1 || progress.rows[0].video_completed !== true) {
        throw createHttpError(403, 'Complete the training video before answering its checkpoint.');
      }

      // Only accept questions belonging to the participant's saved checkpoint.
      const savedQuestionOrder = progress.rows[0].checkpoint_question_order;
      if (!Array.isArray(savedQuestionOrder) || !savedQuestionOrder.includes(questionId)) {
        throw createHttpError(400, 'This question is not part of your saved checkpoint.');
      }

      const questionResult = await client.query(
        `SELECT question_id, options, correct_option, explanation
         FROM hf_question_bank
         WHERE question_id=$1 AND assessment_type='checkpoint'
           AND module_id=$2 AND active=TRUE`,
        [questionId, moduleId]
      );

      if (questionResult.rowCount !== 1) {
        throw createHttpError(404, 'Checkpoint question not found.');
      }

      const question = questionResult.rows[0];
      if (!question.options.some(option => option.id === selectedOption)) {
        throw createHttpError(400, 'Invalid answer option.');
      }

      const count = await client.query(
        `SELECT COUNT(*)::int AS attempts
         FROM hf_checkpoint_responses
         WHERE session_id=$1 AND question_id=$2`,
        [req.session.session_id, questionId]
      );

      const isCorrect = selectedOption === question.correct_option;

      await client.query(
        `INSERT INTO hf_checkpoint_responses
          (session_id, question_id, selected_option, is_correct, attempt_number)
         VALUES ($1,$2,$3,$4,$5)`,
        [req.session.session_id, questionId, selectedOption, isCorrect, count.rows[0].attempts + 1]
      );

      const correctCount = await client.query(
        `SELECT COUNT(DISTINCT question_id)::int AS correct_count
         FROM hf_checkpoint_responses
         WHERE session_id=$1 AND is_correct=TRUE AND question_id IN
         (SELECT question_id FROM hf_question_bank
          WHERE assessment_type='checkpoint' AND module_id=$2 AND active=TRUE)`,
        [req.session.session_id, moduleId]
      );

      const checkpointCompleted = correctCount.rows[0].correct_count >= 2;

      await client.query(
        `INSERT INTO hf_module_progress (session_id, module_id, checkpoint_completed)
         VALUES ($1,$2,$3)
         ON CONFLICT (session_id,module_id) DO UPDATE SET
         checkpoint_completed=hf_module_progress.checkpoint_completed OR EXCLUDED.checkpoint_completed,
         updated_at=NOW()`,
        [req.session.session_id, moduleId, checkpointCompleted]
      );

      return {
        questionId,
        correct:isCorrect,
        explanation:question.explanation,
        checkpointCompleted
      };
    });

    res.json(result);
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

// ============================================================
// TRAINING VIDEO WATCH TELEMETRY
// Estimates playback time from server-timed heartbeats and
// plausible player-position movement. This is an audit measure,
// not proof of attention or human presence.
// ============================================================

app.post('/api/v2/modules/:moduleId/video-watch', requireSession, async (req, res, next) => {
  try {
    const moduleId = req.params.moduleId;
    if (!validModules.has(moduleId)) throw createHttpError(400, 'Unknown training module.');

    const { action, currentTime, duration, isPlaying } = req.body || {};
    if (action !== 'heartbeat') throw createHttpError(400, 'Invalid video tracking action.');
    if (typeof isPlaying !== 'boolean') throw createHttpError(400, 'Playback state is required.');

    const position = Number(currentTime);
    const videoDuration = Number(duration);
    if (!Number.isFinite(position) || !Number.isFinite(videoDuration) ||
        videoDuration < 30 || videoDuration > 86400 ||
        position < 0 || position > videoDuration + 3) {
      throw createHttpError(400, 'Invalid video position or duration.');
    }

    await requirePreAssessment(req.session.session_id);
    await requirePreviousModule(req.session.session_id, moduleId);

    const result = await withTransaction(async client => {
      const existing = await client.query(
        `SELECT video_watch_seconds, video_duration_seconds,
                video_last_position_seconds, video_last_heartbeat_at
         FROM hf_module_progress
         WHERE session_id=$1 AND module_id=$2
         FOR UPDATE`,
        [req.session.session_id, moduleId]
      );

      if (existing.rowCount === 0) {
        await client.query(
          `INSERT INTO hf_module_progress
             (session_id,module_id,video_duration_seconds,video_last_position_seconds,
              video_last_heartbeat_at,video_watch_started_at)
           VALUES ($1,$2,$3,$4,NOW(),NOW())`,
          [req.session.session_id, moduleId, Math.round(videoDuration), position]
        );
        return { watchSeconds:0, durationSeconds:Math.round(videoDuration) };
      }

      const row = existing.rows[0];
      const storedDuration = Number(row.video_duration_seconds || videoDuration);
      if (Math.abs(storedDuration - videoDuration) > Math.max(5, storedDuration * 0.05)) {
        throw createHttpError(400, 'The reported video duration changed unexpectedly.');
      }

      const previousPosition = Number(row.video_last_position_seconds || 0);
      const elapsed = row.video_last_heartbeat_at
        ? Math.max(0, (Date.now() - new Date(row.video_last_heartbeat_at).getTime()) / 1000)
        : 0;
      const positionDelta = position - previousPosition;

      // Only short server-timed intervals with plausible forward playback count.
      const plausiblePlayback = isPlaying &&
        elapsed > 0 && elapsed <= 20 &&
        positionDelta >= 0 && positionDelta <= (elapsed * 2.25) + 3;
      const creditedSeconds = plausiblePlayback
        ? Math.min(15, Math.floor(Math.min(elapsed, positionDelta)))
        : 0;

      const updated = await client.query(
        `UPDATE hf_module_progress
         SET video_watch_seconds=LEAST($3, video_watch_seconds + $4),
             video_duration_seconds=$3,
             video_last_position_seconds=$5,
             video_last_heartbeat_at=NOW(),
             video_watch_started_at=COALESCE(video_watch_started_at,NOW()),
             updated_at=NOW()
         WHERE session_id=$1 AND module_id=$2
         RETURNING video_watch_seconds, video_duration_seconds`,
        [req.session.session_id, moduleId, Math.round(storedDuration), creditedSeconds, position]
      );

      return {
        watchSeconds:updated.rows[0].video_watch_seconds,
        durationSeconds:updated.rows[0].video_duration_seconds
      };
    });

    res.set('Cache-Control', 'no-store');
    res.json({ moduleId, ...result });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

// ============================================================
// TRAINING VIDEO COMPLETION
// Completion requires recorded playback time and a position
// near the end. Client telemetry cannot prove attention or
// prevent a modified browser from fabricating events.
// ============================================================

app.post('/api/v2/modules/:moduleId/video-complete', requireSession, async (req, res, next) => {
  try {
    const moduleId = req.params.moduleId;
    if (!validModules.has(moduleId)) throw createHttpError(400, 'Unknown training module.');
    await requirePreAssessment(req.session.session_id);
    await requirePreviousModule(req.session.session_id, moduleId);

    const result = await pool.query(
      `SELECT video_watch_seconds, video_duration_seconds,
              video_last_position_seconds
       FROM hf_module_progress
       WHERE session_id=$1 AND module_id=$2`,
      [req.session.session_id, moduleId]
    );

    if (result.rowCount !== 1 || !result.rows[0].video_duration_seconds) {
      throw createHttpError(403, 'Video playback has not been recorded. Please play the video before completing the module.');
    }

    const watched = Number(result.rows[0].video_watch_seconds || 0);
    const duration = Number(result.rows[0].video_duration_seconds);
    const lastPosition = Number(result.rows[0].video_last_position_seconds || 0);
    const requiredWatchSeconds = Math.ceil(duration * 0.80);

    if (watched < requiredWatchSeconds || lastPosition < duration * 0.95) {
      throw createHttpError(403,
        `Recorded viewing time is not yet sufficient. At least ${requiredWatchSeconds} seconds and playback near the end of the video are required.`);
    }

    await pool.query(
      `UPDATE hf_module_progress
       SET video_completed=TRUE, updated_at=NOW()
       WHERE session_id=$1 AND module_id=$2`,
      [req.session.session_id, moduleId]
    );

    res.set('Cache-Control', 'no-store');
    res.json({
      moduleId,
      videoCompleted:true,
      watchSeconds:watched,
      durationSeconds:duration,
      requiredWatchSeconds
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

// ============================================================
// MISSION LIST
// ============================================================

app.get('/api/v2/missions', requireSession, async (req, res, next) => {
  try {
    await requirePreAssessment(req.session.session_id);
    await requireAllTrainingCompleted(req.session.session_id);

    const completedResult = await pool.query(
      `SELECT DISTINCT mission_id FROM hf_mission_attempts WHERE session_id=$1 AND is_completed=TRUE`,
      [req.session.session_id]
    );
    const completed = new Set(completedResult.rows.map(row => row.mission_id));
    const missions = missionOrder.map(id => ({
      ...publicMission(missionBank[id]),
      completed:completed.has(id)
    }));

    res.set('Cache-Control', 'no-store');
    res.json({ missions });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

// ============================================================
// MISSION SUBMISSION
// ============================================================

app.post('/api/v2/missions/:missionId/submit', requireSession, async (req, res, next) => {
  try {
    const missionId = req.params.missionId;
    const mission = missionBank[missionId];
    if (!mission) return res.status(404).json({ error:'Mission not found.' });

    let score = 0;
    let total = 0;
    const storedDecisions = [];
    const feedback = [];

    if (mission.gameType === 'email_investigation') {
      const { findings, response } = req.body || {};
      const allowed = new Set(mission.investigation.targets.map(target => target.id));

      if (!Array.isArray(findings) || response !== 'report') {
        return res.status(400).json({ error:'Submit the selected email findings and choose the report action.' });
      }
      if (findings.some(item => typeof item !== 'string') ||
          new Set(findings).size !== findings.length ||
          findings.some(item => !allowed.has(item))) {
        return res.status(400).json({ error:'Finding selections must be unique valid identifiers.' });
      }

      const selected = new Set(findings);
      const correctFindings = new Set(mission.correctFindings);
      total = mission.investigation.targets.length;

      for (const target of mission.investigation.targets) {
        const shouldSelect = correctFindings.has(target.id);
        const selectedFinding = selected.has(target.id);
        const correct = selectedFinding === shouldSelect;
        if (correct) score++;

        const explanation = phishingFindingExplanation(target.id);
        const mistake = correct ? null : (shouldSelect
          ? 'You missed a suspicious indicator.'
          : 'You flagged an element that is not, by itself, a reliable phishing indicator.');
        const consequence = correct ? null : (shouldSelect
          ? phishingMissConsequence(target.id)
          : 'False alarms create investigation noise, consume response time and can make employees less attentive to genuine warnings.');

        storedDecisions.push({
          findingId:target.id,
          selected:selectedFinding,
          isCorrectFinding:shouldSelect,
          correct
        });
        feedback.push({
          findingId:target.id,
          title:target.label,
          identified:selectedFinding,
          correctFinding:shouldSelect,
          correct,
          explanation,
          mistake,
          consequence
        });
      }
      storedDecisions.push({ action:response });

    } else if (mission.gameType === 'sequence') {
      const sequence = req.body && req.body.sequence;
      const expected = mission.correctSequence;
      const allowed = new Set(mission.steps.map(step => step.id));

      if (!Array.isArray(sequence) || sequence.length !== expected.length ||
          sequence.some(id => typeof id !== 'string' || !allowed.has(id)) ||
          new Set(sequence).size !== expected.length) {
        return res.status(400).json({ error:'Submit every incident-response action exactly once.' });
      }

      total = expected.length;
      for (let index = 0; index < expected.length; index++) {
        const selectedId = sequence[index];
        const expectedPosition = expected.indexOf(selectedId) + 1;
        const correct = selectedId === expected[index];
        if (correct) score++;

        const step = mission.steps.find(item => item.id === selectedId);
        const mistake = correct ? null
          : `You placed this action at position ${index + 1}; it belongs at position ${expectedPosition}.`;
        const consequence = correct ? null
          : sequenceConsequence(selectedId, index + 1, expectedPosition);

        storedDecisions.push({
          position:index + 1,
          stepId:selectedId,
          correctPosition:correct,
          expectedPosition
        });
        feedback.push({
          stepId:selectedId,
          title:step.title,
          correct,
          selectedPosition:index + 1,
          expectedPosition,
          explanation:correct
            ? 'This action is correctly placed in the incident-response sequence.'
            : `This action belongs in position ${expectedPosition}.`,
          mistake,
          consequence
        });
      }

    } else if (mission.gameType === 'classification') {
      const placements = req.body && req.body.placements;
      const itemIds = new Set(mission.items.map(item => item.id));
      const categoryIds = new Set(mission.categories.map(category => category.id));

      if (!Array.isArray(placements) || placements.length !== mission.items.length) {
        return res.status(400).json({ error:'Classify every information item before submitting.' });
      }

      const submitted = new Map();
      for (const placement of placements) {
        if (!placement || typeof placement.itemId !== 'string' ||
            typeof placement.categoryId !== 'string' ||
            !itemIds.has(placement.itemId) ||
            !categoryIds.has(placement.categoryId) ||
            submitted.has(placement.itemId)) {
          return res.status(400).json({ error:'The classification contains an invalid or duplicate placement.' });
        }
        submitted.set(placement.itemId, placement.categoryId);
      }

      total = mission.items.length;
      for (const item of mission.items) {
        const selectedCategoryId = submitted.get(item.id);
        const correctCategoryId = mission.correctCategories[item.id];
        const correct = selectedCategoryId === correctCategoryId;
        if (correct) score++;

        const selectedCategory = mission.categories.find(value => value.id === selectedCategoryId);
        const correctCategory = mission.categories.find(value => value.id === correctCategoryId);
        const mistake = correct ? null
          : `You classified this record as ${selectedCategory.label}; it should be ${correctCategory.label}.`;
        const consequence = correct ? null
          : classificationConsequence(item.id, selectedCategoryId, correctCategoryId);

        storedDecisions.push({
          itemId:item.id,
          selectedCategory:selectedCategoryId,
          correctCategory:correctCategoryId,
          correct
        });
        feedback.push({
          itemId:item.id,
          title:item.name,
          correct,
          selectedCategory:selectedCategory.label,
          expectedCategory:correctCategory.label,
          explanation:correct
            ? 'Correct classification. The selected handling level matches the information sensitivity.'
            : `This information should be classified as ${correctCategory.label}.`,
          mistake,
          consequence
        });
      }

    } else {
      return res.status(500).json({ error:'This mission game is not configured correctly.' });
    }

    const percentage = Math.round((score / total) * 100);
    const completed = score === total;

    const saved = await withTransaction(async client => {
      await requirePreAssessment(req.session.session_id, client);
      await requireAllTrainingCompleted(req.session.session_id, client);

      await client.query(
        'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
        [req.session.session_id, missionId]
      );

      const existing = await client.query(
        `SELECT COUNT(*)::INTEGER AS attempt_count,
                BOOL_OR(is_completed) AS already_completed
         FROM hf_mission_attempts
         WHERE session_id=$1 AND mission_id=$2`,
        [req.session.session_id, missionId]
      );

      if (existing.rows[0].already_completed === true) {
        throw createHttpError(409, 'This mission has already been completed in this session.');
      }

      const attemptNumber = Number(existing.rows[0].attempt_count) + 1;
      const inserted = await client.query(
        `INSERT INTO hf_mission_attempts
          (session_id,mission_id,decisions,score,attempt_number,total,percentage,is_completed)
         VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8)
         RETURNING mission_attempt_id,completed_at,attempt_number`,
        [req.session.session_id, missionId, JSON.stringify(storedDecisions),
         score, attemptNumber, total, percentage, completed]
      );

      return inserted.rows[0];
    });

    res.status(200).json({
      missionId,
      missionAttemptId:saved.mission_attempt_id,
      attemptNumber:saved.attempt_number,
      completed,
      feedback,
      completedAt:completed ? saved.completed_at : null,
      retryRequired:!completed,
      message:completed
        ? 'Mission completed successfully.'
        : 'Review the feedback, then try the activity again. Your attempt has been recorded for research analysis.'
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

function sequenceConsequence(stepId, selectedPosition, expectedPosition) {
  const consequences = {
    'PB-CONTAIN':'If containment is delayed, the attacker may keep using the account, access additional information or change account settings before the response team can intervene.',
    'PB-REPORT':'If reporting is delayed, the security team may not know an incident is underway, delaying coordinated response and preservation of useful evidence.',
    'PB-RESET':'Changing the password before containment can leave active sessions available to the attacker. A password reset alone may not terminate existing access.',
    'PB-VERIFY':'Restoring access before the account and sign-in activity are checked can return a compromised account to service while unauthorised access remains possible.'
  };
  return consequences[stepId] || `The action is out of sequence. The response may be delayed until the earlier control at position ${expectedPosition} is completed.`;
}

function phishingMissConsequence(id) {
  const consequences = {
    sender:'The sender identity may be spoofed or come from an attacker-controlled lookalike domain. Missing it can lead the employee to trust a fraudulent request.',
    reply_to:'Replies may be diverted to an attacker-controlled mailbox, allowing the attacker to continue the conversation and collect sensitive information.',
    link:'The destination may lead to a credential-harvesting page or malicious content. Opening it can expose account access or device security.',
    urgency:'The pressure tactic can cause the employee to bypass normal checks and act before verifying the request.',
    credentials:'Entering credentials into the page can give an attacker the password and potentially access the employee account.'
  };
  return consequences[id] || 'Missing this indicator can allow a suspicious message to be treated as legitimate and increase the chance of unsafe action.';
}

function classificationConsequence(itemId, selectedCategoryId, correctCategoryId) {
  const rank = { public:0, internal:1, confidential:2, restricted:3 };
  const lessProtected = rank[selectedCategoryId] < rank[correctCategoryId];
  const itemConsequences = {
    'DG-ROSTER':'A staff rota can reveal employee names, working patterns and periods when locations may be unattended.',
    'DG-CUSTOMER':'Customer contact and account details could be exposed, enabling privacy breaches, impersonation or targeted fraud.',
    'DG-PAYROLL':'Salary, bank and national identity details could be exposed, enabling financial fraud or identity misuse.',
    'DG-KEYS':'Recovery codes and access secrets could let another person bypass normal sign-in controls and take over protected accounts.',
    'DG-POLICY':'An internal operational guide could disclose non-public procedures or business information to people without a work need.',
    'DG-PRESS':'An already published press release does not need restricted handling; excessive restriction can obstruct legitimate use and publication.'
  };
  if (lessProtected) {
    return itemConsequences[itemId] || 'The information may be exposed to people who do not have a legitimate business need to access it.';
  }
  return 'The information is being given a stricter handling level than its sensitivity requires. This can obstruct legitimate work, delay access and encourage staff to use unapproved workarounds.';
}

function phishingFindingExplanation(id) {
  const explanations = {
    sender:'The sender uses an unfamiliar lookalike domain rather than a verified company domain.',
    reply_to:'The reply-to address points to a different, unrelated domain.',
    link:'The link destination is an unfamiliar external domain and does not match the claimed service.',
    urgency:'The short deadline and threat of account suspension pressure the recipient into acting quickly.',
    credentials:'The message attempts to send the employee to a sign-in page to capture account credentials.'
  };
  return explanations[id] || 'Review this part of the message carefully.';
}

// ============================================================
// PARTICIPANT PROGRESS
// ============================================================

app.get('/api/v2/progress', requireSessionAccess, async (req, res, next) => {
  try {
    const [modules, assessments, missions] = await Promise.all([
      pool.query(
        `SELECT module_id, video_completed, checkpoint_completed,
                video_watch_seconds, video_duration_seconds,
                video_last_position_seconds, video_watch_started_at
         FROM hf_module_progress
         WHERE session_id = $1
         ORDER BY module_id`,
        [req.session.session_id]
      ),
      pool.query(
        `SELECT
           a.attempt_id AS "attemptId",
           a.assessment_type,
           a.assessment_type AS "assessmentType",
           a.status,
           a.score,
           a.question_count,
           a.question_count AS total,
           a.percentage,
           a.rank_title,
           a.rank_title AS "rankTitle",
           a.time_seconds,
           a.time_seconds AS "timeSeconds",
           a.started_at,
           a.submitted_at,
           COALESCE((
             SELECT jsonb_object_agg(
               topic_scores.topic,
               jsonb_build_object(
                 'correct', topic_scores.correct,
                 'total', topic_scores.total
               )
             )
             FROM (
               SELECT
                 q.topic,
                 COUNT(*) FILTER (WHERE r.is_correct)::int AS correct,
                 COUNT(*)::int AS total
               FROM hf_assessment_responses r
               JOIN hf_question_bank q ON q.question_id = r.question_id
               WHERE r.attempt_id = a.attempt_id
               GROUP BY q.topic
             ) AS topic_scores
           ), '{}'::jsonb) AS "topicBreakdown"
         FROM hf_assessment_attempts a
         WHERE a.session_id = $1
         ORDER BY a.started_at`,
        [req.session.session_id]
      ),
      pool.query(
        `SELECT mission_id, score, completed_at
         FROM hf_mission_attempts
         WHERE session_id = $1
         ORDER BY completed_at`,
        [req.session.session_id]
      )
    ]);

    res.set('Cache-Control', 'no-store');
    res.json({
      modules:modules.rows,
      assessments:assessments.rows,
      missions:missions.rows
    });
  } catch (error) {
    next(error);
  }
});

// ============================================================
// LEGACY ENDPOINTS (DISABLED)
// ============================================================

app.post('/api/login', (req, res) => {
  res.status(410).json({ error:'Legacy registration is disabled. Use /api/v2/register.' });
});
app.post('/api/submit', (req, res) => {
  res.status(410).json({ error:'Client-calculated score submission is disabled. Use the v2 assessment endpoints.' });
});
app.get('/api/reset-leaderboard', (req, res) => {
  res.status(404).json({ error:'Not found.' });
});

// ============================================================
// GLOBAL ERROR HANDLER AND STARTUP
// ============================================================

app.use(handleError);

async function start() {
  try {
    await initDB();
    app.listen(PORT, () => {
      console.log(`Human Firewall development server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Failed to initialise Human Firewall database:', error);
    process.exit(1);
  }
}

process.on('SIGTERM', async () => {
  await pool.end();
  process.exit(0);
});

start();
