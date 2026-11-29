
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

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

app.disable('x-powered-by');
app.use(express.json({ limit: '30kb' }));
app.use(express.static('public'));

const SESSION_HOURS = 8;
const CONSENT_VERSION = '1.0';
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
    options:[
      {id:'A',text:'Keep the password unchanged because the failed attempts show the controls are working.'},
      {id:'B',text:'Report the activity, review account security and follow the organisation’s response procedure.'},
      {id:'C',text:'Replace the password with a shorter one that is easier to enter accurately.'},
      {id:'D',text:'Disable MFA temporarily to prevent the repeated authentication traffic.'}], correct:'B',
    explanation:'Repeated attempts may indicate targeting even when authentication fails. Report the activity and follow the account-security process rather than assuming the risk has ended.' },
  { id:'PRE-02', type:'pre', topic:'phishing', difficulty:4,
    prompt:'A supplier’s genuine email thread suddenly contains a revised bank account and an urgent payment deadline. The sender address is unchanged. Which action best reduces the risk of business email compromise?',
    options:[
      {id:'A',text:'Reply within the existing thread and request the supplier to confirm the revised details.'},
      {id:'B',text:'Verify the change through a previously established independent contact route before updating records.'},
      {id:'C',text:'Compare the email signature with an earlier message and proceed if the details match.'},
      {id:'D',text:'Ask a colleague to inspect the message and approve the change if it appears consistent.'}], correct:'B',
    explanation:'A legitimate mailbox or thread may be compromised. Changes to payment instructions require independent verification using contact details already held by the organisation.' },
  { id:'PRE-03', type:'pre', topic:'phishing', difficulty:4,
    prompt:'A message passes the organisation’s email banner checks and appears to come from a known colleague. It asks you to authenticate to view a shared document, but the request is unusual. What should guide your decision?',
    options:[
      {id:'A',text:'Treat the message as safe because the mail system did not flag it.'},
      {id:'B',text:'Use the link only after checking that the displayed organisation name is correct.'},
      {id:'C',text:'Verify the request with the colleague through a separate trusted channel before authenticating.'},
      {id:'D',text:'Forward the message to another employee and use the link if they recognise the sender.'}], correct:'C',
    explanation:'Email filtering and familiar sender details reduce neither risk to zero nor the possibility of a compromised account. Unusual authentication requests require independent verification.' },
  { id:'PRE-04', type:'pre', topic:'data_handling', difficulty:4,
    prompt:'A project folder contains customer records and general project documents. A temporary contractor needs the project documents for three days. What is the soundest access decision?',
    options:[
      {id:'A',text:'Grant access to the whole folder and ask the contractor to avoid customer records.'},
      {id:'B',text:'Copy the whole folder to a shared drive and remove it after the contract ends.'},
      {id:'C',text:'Provide a restricted location containing only the documents needed, with time-limited authorised access.'},
      {id:'D',text:'Email the documents individually because email access is easier to revoke.'}], correct:'C',
    explanation:'Least privilege and data minimisation require access to only the information needed for the task, with appropriate scope and duration.' },
  { id:'PRE-05', type:'pre', topic:'data_handling', difficulty:4,
    prompt:'You are preparing a report for an external meeting. The report contains customer identifiers in an appendix that are not needed by attendees. What should you do before sharing it?',
    options:[
      {id:'A',text:'Remove the appendix from the shared version and check the remaining content and metadata for unnecessary sensitive information.'},
      {id:'B',text:'Keep the appendix because attendees are business partners under confidentiality terms.'},
      {id:'C',text:'Convert the report to PDF because that prevents recipients from accessing embedded information.'},
      {id:'D',text:'Replace customer names with initials but retain all other identifiers.'}], correct:'A',
    explanation:'Share only information required for the stated purpose. Review the complete file, including appendices and metadata, rather than relying on format conversion or partial masking.' },
  { id:'PRE-06', type:'pre', topic:'password_security', difficulty:4,
    prompt:'You approve an MFA request after a caller claiming to be IT says it is part of a routine account check. You then realise you did not initiate a sign-in. What is the priority?',
    options:[
      {id:'A',text:'Wait for a second prompt to determine whether the first approval was genuine.'},
      {id:'B',text:'End the call, report the approval immediately and use the genuine account-recovery process to secure the account.'},
      {id:'C',text:'Change the password later, but do not report it unless account activity changes.'},
      {id:'D',text:'Ask the caller to confirm the request by sending an email from the same address.'}], correct:'B',
    explanation:'The approval may have authorised an attacker. Stop interacting with the caller, report promptly and follow the organisation’s account-compromise procedure.' },

  // POST: equivalent coverage and cognitive demand, different contexts
  { id:'POST-01', type:'post', topic:'password_security', difficulty:4,
    prompt:'A team member has access to a shared service account. The service now supports named user accounts and MFA, but migration will take planning. What is the best approach?',
    options:[
      {id:'A',text:'Retain the shared account and rotate its password after each team member leaves.'},
      {id:'B',text:'Plan migration to individual accounts with appropriate permissions and MFA, while controlling the shared account during transition.'},
      {id:'C',text:'Keep the account but record each person’s use in a spreadsheet.'},
      {id:'D',text:'Give the password only to the team lead and let that person approve everyone’s access.'}], correct:'B',
    explanation:'Individual identities improve accountability and allow access to be managed per person. Any transition should maintain controlled access until migration is complete.' },
  { id:'POST-02', type:'post', topic:'phishing', difficulty:4,
    prompt:'A calendar invitation from an external address contains a link to review a document. The meeting is expected, but the organiser’s address differs slightly from the address used previously. What is the safest next step?',
    options:[
      {id:'A',text:'Open the document because the meeting topic is already known.'},
      {id:'B',text:'Accept the invitation but open the link in a private browsing window.'},
      {id:'C',text:'Confirm the invitation and document request with the organiser using a known contact method before opening the link.'},
      {id:'D',text:'Ask the sender to resend the invitation from the same address.'}], correct:'C',
    explanation:'Context that seems familiar can be copied. Verify the changed sender identity and unexpected link independently.' },
  { id:'POST-03', type:'post', topic:'phishing', difficulty:4,
    prompt:'A finance employee receives an email from a regular executive account requesting an exception to a payment control. The request is plausible and well written, but unusually urgent. What should happen?',
    options:[
      {id:'A',text:'Process it because the sender account and writing style are familiar.'},
      {id:'B',text:'Apply the normal approval and independent verification process without allowing urgency to bypass controls.'},
      {id:'C',text:'Reply to the executive and treat a response in the same thread as confirmation.'},
      {id:'D',text:'Ask another finance employee to approve it instead of the usual approver.'}], correct:'B',
    explanation:'Compromised accounts can produce convincing messages. Urgency and familiarity do not replace established financial approval and independent verification.' },
  { id:'POST-04', type:'post', topic:'data_handling', difficulty:4,
    prompt:'An external consultant needs to analyse a limited set of customer cases. The approved sharing platform supports expiry dates and download restrictions. Which arrangement is most appropriate?',
    options:[
      {id:'A',text:'Share the complete dataset with download enabled so the consultant can work without interruption.'},
      {id:'B',text:'Share the minimum authorised records with named access, suitable restrictions and an expiry aligned to the task.'},
      {id:'C',text:'Send a password-protected archive to the consultant’s personal address.'},
      {id:'D',text:'Create a public link and rely on the consultant not to distribute it.'}], correct:'B',
    explanation:'Use approved sharing controls, minimise the data disclosed, restrict access to the verified recipient and limit access duration.' },
  { id:'POST-05', type:'post', topic:'data_handling', difficulty:4,
    prompt:'A colleague asks you to export a customer list to a personal device to complete work while travelling. The colleague is authorised to view the records. What should you consider?',
    options:[
      {id:'A',text:'Authorisation to view the records automatically permits copying them to any device.'},
      {id:'B',text:'Use the personal device if its screen lock is enabled.'},
      {id:'C',text:'Confirm whether the device and transfer method are approved; otherwise use the organisation’s authorised remote-access method.'},
      {id:'D',text:'Remove the column headings before exporting the list.'}], correct:'C',
    explanation:'Permission to access information does not automatically authorise storage on an unmanaged device. Follow approved device and data-transfer controls.' },
  { id:'POST-06', type:'post', topic:'password_security', difficulty:4,
    prompt:'A password manager identifies that a password was reused on a third-party service involved in a breach. The work account has MFA enabled. What is the best response?',
    options:[
      {id:'A',text:'Take no action because MFA prevents password-only compromise in every situation.'},
      {id:'B',text:'Change the affected work password to a unique value and review relevant sign-in activity and security alerts.'},
      {id:'C',text:'Change the password on the third-party service only because the work account is separate.'},
      {id:'D',text:'Disable MFA and re-enable it after the password change.'}], correct:'B',
    explanation:'Reused credentials may be tested against other services. Replace the exposed work password with a unique one and review account activity; MFA is an additional control, not a reason to ignore exposure.' },

  // FINAL: integrated workplace scenarios requiring applied judgement
  { id:'FINAL-01', type:'final', topic:'password_security', difficulty:5,
    prompt:'A sign-in log shows a successful login to your account from an unfamiliar location, followed by a legitimate login from your usual device. You did not travel or use a VPN. What should you do first?',
    options:[
      {id:'A',text:'Change the password at the next scheduled rotation because the usual device still works.'},
      {id:'B',text:'Report suspected compromise immediately and follow the response process to secure the account and active sessions.'},
      {id:'C',text:'Delete the unfamiliar sign-in notification to prevent unnecessary escalation.'},
      {id:'D',text:'Ask a colleague to sign in and confirm whether the account is functioning.'}], correct:'B',
    explanation:'An unexplained successful sign-in is a potential compromise. Prompt reporting and the approved containment process are more important than waiting for further symptoms.' },
  { id:'FINAL-02', type:'final', topic:'phishing', difficulty:5,
    prompt:'A message from a known manager requests a confidential file. The display name and signature match previous messages, but the reply-to address is external and the deadline is unusually short. What is the strongest response?',
    options:[
      {id:'A',text:'Send a redacted copy because the sender identity appears familiar.'},
      {id:'B',text:'Reply asking the sender to confirm the request and proceed if the reply is consistent.'},
      {id:'C',text:'Pause disclosure, verify the request through a known independent channel and report the suspicious indicators.'},
      {id:'D',text:'Forward the message to the manager’s assistant and follow whichever instruction arrives first.'}], correct:'C',
    explanation:'Display names and signatures can be copied, and reply-to manipulation can redirect communication. Verify independently before disclosing confidential information.' },
  { id:'FINAL-03', type:'final', topic:'data_handling', difficulty:5,
    prompt:'A department requests a dataset for trend analysis. Direct identifiers are not required, but the source file contains names, contact details and case notes. What is the most appropriate preparation?',
    options:[
      {id:'A',text:'Send the source file because internal analysis is a legitimate business purpose.'},
      {id:'B',text:'Prepare the minimum authorised dataset, remove or transform unnecessary identifiers and check whether remaining details could still identify individuals.'},
      {id:'C',text:'Remove names only and leave all other fields unchanged.'},
      {id:'D',text:'Place the source file in a restricted folder and send the folder link to the department.'}], correct:'B',
    explanation:'Purpose limitation and data minimisation require reducing information to what the analysis needs. Removing names alone may not prevent re-identification from other fields.' },
  { id:'FINAL-04', type:'final', topic:'phishing', difficulty:5,
    prompt:'You receive an unexpected shared-file notification from a cloud service used by your organisation. The notification is technically plausible, but you were not expecting the file and the link requests a fresh sign-in. What should you do?',
    options:[
      {id:'A',text:'Sign in if the page uses the organisation’s logo and familiar colours.'},
      {id:'B',text:'Open the link on a managed device because endpoint protection will inspect it.'},
      {id:'C',text:'Navigate independently to the known cloud service and verify whether the share exists; report the unexpected notification.'},
      {id:'D',text:'Ask a colleague to open the link first and confirm the document title.'}], correct:'C',
    explanation:'A plausible notification can be imitated. Navigate independently to the trusted service rather than authenticating through an unexpected message link.' },
  { id:'FINAL-05', type:'final', topic:'password_security', difficulty:5,
    prompt:'An attacker repeatedly triggers MFA prompts while a user is working. A caller then offers to stop the prompts if the user reads out a verification code. What should the user do?',
    options:[
      {id:'A',text:'Read the code only after the caller confirms the user’s employee number.'},
      {id:'B',text:'Reject prompts not initiated by the user, disclose no codes and report the activity through an independently verified support channel.'},
      {id:'C',text:'Approve one prompt to stop the repeated notifications, then reset the password.'},
      {id:'D',text:'Disable MFA until the service desk confirms the cause.'}], correct:'B',
    explanation:'This combines MFA fatigue with social engineering. Never disclose codes or approve unsolicited requests; report and secure the account through trusted channels.' },
  { id:'FINAL-06', type:'final', topic:'data_handling', difficulty:5,
    prompt:'A removable drive is found in a restricted office. A label identifies a department, but no owner is known. A colleague suggests checking its contents on an isolated workstation. What is the correct action for a non-technical employee?',
    options:[
      {id:'A',text:'Connect it only after disabling autorun and scanning it.'},
      {id:'B',text:'Give it to the authorised IT/security team without connecting it or attempting to inspect its contents.'},
      {id:'C',text:'Use a personal device so the corporate network is not exposed.'},
      {id:'D',text:'Ask the department named on the label to open it and identify the owner.'}], correct:'B',
    explanation:'Unknown removable media should be handled by authorised personnel under the organisation’s procedure. Employees should not attempt their own inspection.' },
  { id:'FINAL-07', type:'final', topic:'phishing', difficulty:5,
    prompt:'A supplier’s mailbox is suspected to be compromised. You have received an invoice change request from that mailbox, and a payment is scheduled today. Which action best protects the organisation?',
    options:[
      {id:'A',text:'Hold the change, alert the appropriate internal team and verify the supplier’s instructions through an independently established contact route.'},
      {id:'B',text:'Pay the original amount to the new account only if the invoice number is unchanged.'},
      {id:'C',text:'Ask the same mailbox to confirm the bank details from a second message.'},
      {id:'D',text:'Make a small payment first and proceed with the balance if it succeeds.'}], correct:'A',
    explanation:'Once compromise is suspected, messages from that mailbox cannot independently validate payment instructions. Pause the change and use an established out-of-band verification process.' },
  { id:'FINAL-08', type:'final', topic:'data_handling', difficulty:5,
    prompt:'You discover that a restricted report was uploaded to a collaboration space with link access enabled. You do not know whether anyone outside the intended group opened it. What should you do?',
    options:[
      {id:'A',text:'Delete the report and assume that removes all copies and access history.'},
      {id:'B',text:'Report the exposure promptly and follow the authorised containment process, preserving relevant details for investigation.'},
      {id:'C',text:'Change the file name and move it to another folder.'},
      {id:'D',text:'Ask the intended recipients whether they shared the link before reporting it.'}], correct:'B',
    explanation:'Potential exposure should be reported promptly. The response team can restrict access, assess logs and determine whether further action is required.' },
  { id:'FINAL-09', type:'final', topic:'password_security', difficulty:5,
    prompt:'A team is using a shared password for a low-impact application. The team argues that the account contains no sensitive records. Which recommendation is most defensible?',
    options:[
      {id:'A',text:'Keep the shared password because the application is low impact.'},
      {id:'B',text:'Move to individual accounts where supported; otherwise apply an approved managed credential process with restricted access and accountability.'},
      {id:'C',text:'Send the shared password to the team in an encrypted email and rotate it annually.'},
      {id:'D',text:'Allow the team lead to store the password in a personal password manager.'}], correct:'B',
    explanation:'Low impact does not remove accountability or credential-reuse risks. Prefer individual identities; where technically unavailable, use an organisation-approved controlled alternative.' },
  { id:'FINAL-10', type:'final', topic:'data_handling', difficulty:5,
    prompt:'You are asked to discuss a customer incident during a video call from a shared public workspace. Participants are authorised, but people nearby may hear the conversation and see your screen. What is the best decision?',
    options:[
      {id:'A',text:'Continue if headphones are used and the customer’s name is not spoken.'},
      {id:'B',text:'Share the screen but hide only the customer record number.'},
      {id:'C',text:'Move to a private setting and ensure the meeting and screen sharing use approved controls before discussing the case.'},
      {id:'D',text:'Continue using initials and assume the information cannot be linked to a customer.'}], correct:'C',
    explanation:'Authorised meeting participants do not eliminate the risk of disclosure to bystanders. Protect spoken information and screen content in a private setting.' },

  // CHECKPOINTS: two applied questions per module; assessed, with feedback on submission
  { id:'CP-PASS-01', type:'checkpoint', module:'password_security', topic:'password_security', difficulty:4,
    prompt:'A user reports a password-manager alert that a credential used for a work service appears in a third-party breach. The work account has not shown suspicious activity. Which response is most appropriate?',
    options:[
      {id:'A',text:'Wait for a sign-in alert because the third-party breach does not prove the work account was accessed.'},
      {id:'B',text:'Replace the exposed work credential with a unique one through the genuine service and review account activity.'},
      {id:'C',text:'Change the third-party password only and retain the work password if it is long.'},
      {id:'D',text:'Disable MFA while changing the password to avoid authentication conflicts.'}], correct:'B',
    explanation:'A breached or reused credential should be treated as exposed. Replace it safely and review the account; do not wait for proof of misuse.' },
  { id:'CP-PASS-02', type:'checkpoint', module:'password_security', topic:'password_security', difficulty:4,
    prompt:'A user receives repeated MFA prompts and then a call from someone claiming to be the service desk. The caller asks the user to approve one prompt to clear the queue. What should the user do?',
    options:[
      {id:'A',text:'Approve one request after checking that the caller knows the user’s department.'},
      {id:'B',text:'Reject unsolicited requests, disclose no codes and report the event using a known support channel.'},
      {id:'C',text:'Ignore the prompts but continue the call to establish whether the caller is genuine.'},
      {id:'D',text:'Approve the request only if the caller promises to reset the account immediately.'}], correct:'B',
    explanation:'This is consistent with MFA fatigue and social engineering. Do not approve a sign-in you did not initiate or rely on the caller’s identity claim.' },
  { id:'CP-PHISH-01', type:'checkpoint', module:'phishing', topic:'phishing', difficulty:4,
    prompt:'A known colleague sends a cloud-document link from their usual account. The message asks you to re-authenticate, but the colleague is currently on leave. What is the safest response?',
    options:[
      {id:'A',text:'Open it because the account and address are familiar.'},
      {id:'B',text:'Verify the request through another trusted route and report it if the colleague did not send it.'},
      {id:'C',text:'Open it on a mobile device to reduce exposure to workstation malware.'},
      {id:'D',text:'Ask the colleague to reply to the same message before you sign in.'}], correct:'B',
    explanation:'A known account may be compromised or misused. Verify unexpected requests independently, especially where context is inconsistent.' },
  { id:'CP-PHISH-02', type:'checkpoint', module:'phishing', topic:'phishing', difficulty:4,
    prompt:'A message contains no obvious spelling errors and uses the correct company logo. Its link redirects to a domain that differs from the organisation’s normal sign-in domain. What should you conclude?',
    options:[
      {id:'A',text:'The branding and writing quality are sufficient evidence that the message is genuine.'},
      {id:'B',text:'The destination mismatch is a material warning sign; do not authenticate through it and verify independently.'},
      {id:'C',text:'The link is acceptable if the browser displays a padlock symbol.'},
      {id:'D',text:'The message should be trusted if it was delivered to the work mailbox.'}], correct:'B',
    explanation:'Branding, spelling and HTTPS do not establish legitimacy. A mismatched destination is a reason to stop and verify through a trusted route.' },
  { id:'CP-DATA-01', type:'checkpoint', module:'data_handling', topic:'data_handling', difficulty:4,
    prompt:'A manager authorises a report for an external partner. The report includes an appendix with personal data that is not relevant to the partner’s task. What should you do?',
    options:[
      {id:'A',text:'Send the report unchanged because the manager has approved the recipient.'},
      {id:'B',text:'Remove the unnecessary appendix, check the remaining content and use the approved sharing method for the verified recipient.'},
      {id:'C',text:'Password-protect the complete report and send the password in the same email.'},
      {id:'D',text:'Replace names with initials and share the report using a public link.'}], correct:'B',
    explanation:'Authorisation to share a report does not justify disclosing irrelevant personal data. Minimise the content and apply approved sharing controls.' },
  { id:'CP-DATA-02', type:'checkpoint', module:'data_handling', topic:'data_handling', difficulty:4,
    prompt:'A colleague requests access to a folder for a short assignment. The folder contains both required project material and unrelated restricted records. What is the correct access decision?',
    options:[
      {id:'A',text:'Grant the folder permission temporarily because the assignment is short.'},
      {id:'B',text:'Create or identify a controlled location containing only the authorised material and limit access to the assignment period.'},
      {id:'C',text:'Send the colleague a full copy and ask them to delete unrelated records.'},
      {id:'D',text:'Grant access to the folder but tell the colleague which files must not be opened.'}], correct:'B',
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
     WHERE session_id = $1 AND mission_id = ANY($2::varchar[])`,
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
// TRAINING VIDEO COMPLETION
// This records a client-reported event; it cannot independently
// prove that the participant watched the entire video.
// ============================================================

app.post('/api/v2/modules/:moduleId/video-complete', requireSession, async (req, res, next) => {
  try {
    const moduleId = req.params.moduleId;
    if (!validModules.has(moduleId)) return res.status(400).json({ error:'Unknown training module.' });
    await requirePreAssessment(req.session.session_id);
    await requirePreviousModule(req.session.session_id, moduleId);

    await pool.query(
      `INSERT INTO hf_module_progress (session_id,module_id,video_completed)
       VALUES ($1,$2,TRUE)
       ON CONFLICT (session_id,module_id) DO UPDATE SET
       video_completed=TRUE, updated_at=NOW()`,
      [req.session.session_id, moduleId]
    );

    res.json({ moduleId, videoCompleted:true });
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
      `SELECT DISTINCT mission_id FROM hf_mission_attempts WHERE session_id=$1`,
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
      const correct = new Set(mission.correctFindings);
      total = correct.size;

      for (const target of mission.investigation.targets) {
        const isCorrectFinding = correct.has(target.id);
        const selectedFinding = selected.has(target.id);
        if (isCorrectFinding && selectedFinding) score++;

        storedDecisions.push({
          findingId:target.id,
          selected:selectedFinding,
          isCorrectFinding
        });

        feedback.push({
          findingId:target.id,
          identified:selectedFinding,
          correctFinding:isCorrectFinding,
          correct:selectedFinding === isCorrectFinding,
          explanation:phishingFindingExplanation(target.id)
        });
      }

      const falsePositives = [...selected].filter(id => !correct.has(id)).length;
      score = Math.max(0, score - falsePositives);
      storedDecisions.push({ action:response, falsePositives });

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
        const correct = selectedId === expected[index];
        if (correct) score++;

        const step = mission.steps.find(item => item.id === selectedId);
        storedDecisions.push({
          position:index + 1,
          stepId:selectedId,
          correctPosition:correct
        });
        feedback.push({
          stepId:selectedId,
          title:step.title,
          correct,
          expectedPosition:expected.indexOf(selectedId) + 1,
          explanation:correct
            ? 'This action is correctly placed in the incident-response sequence.'
            : `This action belongs in position ${expected.indexOf(selectedId) + 1}.`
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
        const selectedCategory = submitted.get(item.id);
        const correctCategory = mission.correctCategories[item.id];
        const correct = selectedCategory === correctCategory;
        if (correct) score++;

        const category = mission.categories.find(value => value.id === correctCategory);
        storedDecisions.push({
          itemId:item.id,
          selectedCategory,
          correctCategory
        });
        feedback.push({
          itemId:item.id,
          title:item.name,
          correct,
          expectedCategory:category.label,
          explanation:correct
            ? 'Correct classification. The selected handling level matches the information sensitivity.'
            : `This information should be classified as ${category.label}.`
        });
      }

    } else {
      return res.status(500).json({ error:'This mission game is not configured correctly.' });
    }

    const percentage = Math.round((score / total) * 100);

    const saved = await withTransaction(async client => {
      await requirePreAssessment(req.session.session_id, client);
      await requireAllTrainingCompleted(req.session.session_id, client);

      await client.query(
        'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
        [req.session.session_id, missionId]
      );

      const existing = await client.query(
        `SELECT mission_attempt_id FROM hf_mission_attempts
         WHERE session_id=$1 AND mission_id=$2 LIMIT 1`,
        [req.session.session_id, missionId]
      );

      if (existing.rowCount) {
        throw createHttpError(409, 'This mission has already been completed in this session.');
      }

      const inserted = await client.query(
        `INSERT INTO hf_mission_attempts (session_id,mission_id,decisions,score)
         VALUES ($1,$2,$3::jsonb,$4)
         RETURNING mission_attempt_id,completed_at`,
        [req.session.session_id, missionId, JSON.stringify(storedDecisions), score]
      );

      return inserted.rows[0];
    });

    res.status(201).json({
      missionId,
      missionAttemptId:saved.mission_attempt_id,
      score,
      total,
      maxScore:total,
      percentage,
      completed:true,
      feedback,
      completedAt:saved.completed_at
    });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error:error.message });
    next(error);
  }
});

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
        `SELECT module_id, video_completed, checkpoint_completed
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
// LEADERBOARD
// ============================================================

app.get('/api/leaderboard', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
         ROW_NUMBER() OVER (ORDER BY a.percentage DESC, a.time_seconds ASC, a.submitted_at ASC)::int AS rank,
         CASE WHEN p.leaderboard_public = TRUE AND
                   COALESCE(NULLIF(BTRIM(p.display_name), ''), NULLIF(BTRIM(CONCAT_WS(' ',p.first_name,p.last_name)),'')) IS NOT NULL
              THEN COALESCE(NULLIF(BTRIM(p.display_name), ''), NULLIF(BTRIM(CONCAT_WS(' ',p.first_name,p.last_name)),''))
              ELSE p.participant_code END AS username,
         a.percentage AS final_score,
         a.score AS correct_answers,
         a.question_count AS total_questions,
         a.rank_title,
         a.time_seconds,
         a.submitted_at AS created_at
       FROM hf_assessment_attempts a
       JOIN hf_sessions s ON s.session_id=a.session_id
       JOIN hf_participants p ON p.participant_id=s.participant_id
       WHERE a.assessment_type='final' AND a.status='completed'
       ORDER BY a.percentage DESC, a.time_seconds ASC, a.submitted_at ASC
       LIMIT 50`
    );

    res.set('Cache-Control', 'no-store');
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// ============================================================
// DISABLED LEGACY ENDPOINTS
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
