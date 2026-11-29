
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
  // PRE: 6 baseline questions
  { id:'PRE-01', type:'pre', topic:'password_security', difficulty:2,
    prompt:'You need to create an account for a new work application. Which approach offers the strongest protection?',
    options:[
      {id:'A',text:'Reuse a familiar password and rely on remembering it.'},
      {id:'B',text:'Create a unique password, store it safely and enable MFA.'},
      {id:'C',text:'Use the company name with the current year added.'},
      {id:'D',text:'Share one strong password with trusted team members.'}], correct:'B',
    explanation:'A unique password limits the impact of another service being breached. MFA adds another layer of protection.' },
  { id:'PRE-02', type:'pre', topic:'phishing', difficulty:2,
    prompt:'An email from a senior manager asks you to open an unexpected attachment urgently. What should you do first?',
    options:[
      {id:'A',text:'Open it because the sender has a senior position.'},
      {id:'B',text:'Reply to the same email and ask if it is genuine.'},
      {id:'C',text:'Verify through a separate trusted channel and report concerns.'},
      {id:'D',text:'Forward it to colleagues and ask them to inspect it.'}], correct:'C',
    explanation:'Verify unexpected requests using a known contact method, not details supplied in the suspicious message.' },
  { id:'PRE-03', type:'pre', topic:'phishing', difficulty:2,
    prompt:'A work email displays “Company Portal”, but the link destination shows an unfamiliar domain. What is safest?',
    options:[
      {id:'A',text:'Avoid the link and use a trusted bookmark or official address.'},
      {id:'B',text:'Open it because the displayed link text looks familiar.'},
      {id:'C',text:'Open it in a private browser window to reduce risk.'},
      {id:'D',text:'Click once and check whether the company logo appears.'}], correct:'A',
    explanation:'Displayed link text can conceal a different destination. Navigate through a trusted bookmark or official address.' },
  { id:'PRE-04', type:'pre', topic:'data_handling', difficulty:2,
    prompt:'A spreadsheet containing employee salary information was sent to the wrong internal recipient. What should you do?',
    options:[
      {id:'A',text:'Ask the recipient to delete it and take no further action.'},
      {id:'B',text:'Report it promptly through the approved incident process.'},
      {id:'C',text:'Delete the sent email from your own mailbox.'},
      {id:'D',text:'Wait to find out whether the recipient opens the file.'}], correct:'B',
    explanation:'A misdirected sensitive file may be a data incident. Report it promptly so the organisation can assess and contain it.' },
  { id:'PRE-05', type:'pre', topic:'data_handling', difficulty:2,
    prompt:'A visitor has forgotten their access badge and asks you to hold open a secure office door. What is appropriate?',
    options:[
      {id:'A',text:'Let them enter if they seem familiar with the office.'},
      {id:'B',text:'Ask another employee to let them through instead.'},
      {id:'C',text:'Direct them politely to reception or the visitor process.'},
      {id:'D',text:'Allow entry if they promise to sign in afterwards.'}], correct:'C',
    explanation:'Do not bypass physical access controls. Visitors must follow the organisation’s approved entry process.' },
  { id:'PRE-06', type:'pre', topic:'password_security', difficulty:3,
    prompt:'You entered your work password into a page that now appears suspicious. What is the best immediate response?',
    options:[
      {id:'A',text:'Close the browser and wait for signs of account misuse.'},
      {id:'B',text:'Change it through the genuine service and report the incident.'},
      {id:'C',text:'Send the password to IT so they can test whether it works.'},
      {id:'D',text:'Keep using the account and monitor messages for changes.'}], correct:'B',
    explanation:'Treat the password as compromised. Change it through the genuine service and report the incident promptly.' },

  // POST: 6 equivalent questions with different scenarios
  { id:'POST-01', type:'post', topic:'password_security', difficulty:2,
    prompt:'A colleague asks to use your account briefly because their account is locked. What should you do?',
    options:[
      {id:'A',text:'Share your password but ask them not to save it.'},
      {id:'B',text:'Approve their sign-in using your own MFA prompt.'},
      {id:'C',text:'Decline and direct them to the approved recovery process.'},
      {id:'D',text:'Create a temporary password and send it through chat.'}], correct:'C',
    explanation:'Accounts are assigned to individuals. Sharing credentials or approving another person’s MFA request removes accountability.' },
  { id:'POST-02', type:'post', topic:'phishing', difficulty:2,
    prompt:'A message says your mailbox will be disabled unless you sign in within 15 minutes. What is safest?',
    options:[
      {id:'A',text:'Use the message link quickly to avoid losing access.'},
      {id:'B',text:'Use a trusted portal bookmark and report the message.'},
      {id:'C',text:'Reply with your employee number to confirm identity.'},
      {id:'D',text:'Forward the message to personal email for later review.'}], correct:'B',
    explanation:'Urgency and threats are common phishing tactics. Check your account through a trusted route and report the message.' },
  { id:'POST-03', type:'post', topic:'phishing', difficulty:2,
    prompt:'A supplier emails new bank details and asks you to update a payment record. What must happen first?',
    options:[
      {id:'A',text:'Verify using a previously known number or established process.'},
      {id:'B',text:'Accept it because the sender address looks familiar.'},
      {id:'C',text:'Reply to the email and request confirmation of the number.'},
      {id:'D',text:'Make a small test payment to check the new account.'}], correct:'A',
    explanation:'Payment-detail changes require independent verification because supplier accounts and email threads can be compromised.' },
  { id:'POST-04', type:'post', topic:'data_handling', difficulty:2,
    prompt:'You must send a confidential report to an external auditor. Which method should you use?',
    options:[
      {id:'A',text:'Send it to the auditor’s personal email address.'},
      {id:'B',text:'Upload it to any free file-sharing website.'},
      {id:'C',text:'Use approved secure sharing and verify the recipient’s access.'},
      {id:'D',text:'Send it to a large mailing list for the auditor to find.'}], correct:'C',
    explanation:'Use approved secure sharing controls and grant access only to the intended, verified recipient.' },
  { id:'POST-05', type:'post', topic:'data_handling', difficulty:2,
    prompt:'An unfamiliar person follows you through a controlled office entrance without showing a badge. What should you do?',
    options:[
      {id:'A',text:'Ignore it because challenging someone may feel uncomfortable.'},
      {id:'B',text:'Allow entry if they are carrying a work laptop.'},
      {id:'C',text:'Follow the challenge procedure or alert security/reception.'},
      {id:'D',text:'Hold the door because they may be late for a meeting.'}], correct:'C',
    explanation:'Tailgating bypasses physical access controls. Follow workplace procedures to challenge or report it safely.' },
  { id:'POST-06', type:'post', topic:'password_security', difficulty:3,
    prompt:'You approved an MFA notification that you did not initiate. What should you do next?',
    options:[
      {id:'A',text:'Ignore it if you can still access your account.'},
      {id:'B',text:'Report the approval immediately and secure the account.'},
      {id:'C',text:'Approve later notifications to stop repeated alerts.'},
      {id:'D',text:'Disable MFA permanently to prevent more prompts.'}], correct:'B',
    explanation:'An unrequested MFA approval may indicate account compromise. Report it immediately and secure the account.' },

  // FINAL: 10 scenario/application questions
  { id:'FINAL-01', type:'final', topic:'password_security', difficulty:3,
    prompt:'Your password manager reports that a work password appeared in a known breach. The account still works. What is best?',
    options:[
      {id:'A',text:'Keep using it because there is no suspicious activity.'},
      {id:'B',text:'Replace it through the genuine service and review MFA/activity.'},
      {id:'C',text:'Change one character and reuse the password.'},
      {id:'D',text:'Wait until the service forces a password reset.'}], correct:'B',
    explanation:'Treat a breached password as exposed. Replace it with a unique password and review account protection.' },
  { id:'FINAL-02', type:'final', topic:'phishing', difficulty:3,
    prompt:'A colleague sends a document link, but the wording is unusual and it asks you to sign in again. What should you do?',
    options:[
      {id:'A',text:'Sign in because the sender is a known colleague.'},
      {id:'B',text:'Ask the sender to resend the same link.'},
      {id:'C',text:'Verify separately with the colleague and report concerns.'},
      {id:'D',text:'Open it on your phone instead of your computer.'}], correct:'C',
    explanation:'A colleague’s account may be compromised. Verify unusual requests independently before opening links or entering credentials.' },
  { id:'FINAL-03', type:'final', topic:'data_handling', difficulty:3,
    prompt:'A team member requests a full customer export, but their task needs only a small subset. What should you provide?',
    options:[
      {id:'A',text:'The full export to avoid delaying the task.'},
      {id:'B',text:'Only the minimum authorised data needed for the task.'},
      {id:'C',text:'The full export after removing its column headings.'},
      {id:'D',text:'A copy on a personal USB drive for convenience.'}], correct:'B',
    explanation:'Apply data minimisation and least privilege: provide only authorised information needed for the task.' },
  { id:'FINAL-04', type:'final', topic:'phishing', difficulty:3,
    prompt:'An office notice with no clear owner displays a QR code to view a new HR policy. What should you do?',
    options:[
      {id:'A',text:'Scan it because it is displayed inside the office.'},
      {id:'B',text:'Ask a colleague whether they have scanned it.'},
      {id:'C',text:'Use the known HR portal or verify the notice with HR.'},
      {id:'D',text:'Scan it using a personal device instead.'}], correct:'C',
    explanation:'QR codes can conceal malicious destinations. Verify the source and use the known HR portal.' },
  { id:'FINAL-05', type:'final', topic:'password_security', difficulty:3,
    prompt:'A caller claiming to be IT asks you to approve an MFA prompt you did not initiate. What should you do?',
    options:[
      {id:'A',text:'Approve it because the caller says they are helping.'},
      {id:'B',text:'Read the caller the one-time authentication code.'},
      {id:'C',text:'Reject it and contact IT through a known official channel.'},
      {id:'D',text:'Approve once and change your password afterwards.'}], correct:'C',
    explanation:'Never approve an authentication request you did not initiate or disclose MFA codes. Verify the caller independently.' },
  { id:'FINAL-06', type:'final', topic:'data_handling', difficulty:3,
    prompt:'You find a USB drive labelled “Payroll” in a meeting room. What is safest?',
    options:[
      {id:'A',text:'Connect it to your work computer to identify its owner.'},
      {id:'B',text:'Hand it to an authorised IT/security contact without connecting it.'},
      {id:'C',text:'Take it home and inspect its files.'},
      {id:'D',text:'Ask a colleague to test it on their computer.'}], correct:'B',
    explanation:'Unknown removable media can contain malware. Do not connect it; hand it to the appropriate security or IT team.' },
  { id:'FINAL-07', type:'final', topic:'phishing', difficulty:3,
    prompt:'A business partner asks you to bypass normal payment approval because the request is time critical. What is correct?',
    options:[
      {id:'A',text:'Follow the request because the partner accepts responsibility.'},
      {id:'B',text:'Use normal approval and independent verification despite urgency.'},
      {id:'C',text:'Ask the sender to repeat the request in capital letters.'},
      {id:'D',text:'Process it if the email signature appears correct.'}], correct:'B',
    explanation:'Urgency must not override financial controls. Follow established approval and verification procedures.' },
  { id:'FINAL-08', type:'final', topic:'data_handling', difficulty:3,
    prompt:'You attach a confidential document to an email sent to the wrong external contact. What should you do first?',
    options:[
      {id:'A',text:'Delete the email from your Sent folder.'},
      {id:'B',text:'Report it immediately through the incident process.'},
      {id:'C',text:'Wait for the recipient to reply before acting.'},
      {id:'D',text:'Send a follow-up and assume the issue is resolved.'}], correct:'B',
    explanation:'Prompt reporting allows the organisation to assess exposure and take appropriate containment action.' },
  { id:'FINAL-09', type:'final', topic:'password_security', difficulty:3,
    prompt:'A shared workstation browser offers to save your work password. What should you do?',
    options:[
      {id:'A',text:'Save it so the next shift can work faster.'},
      {id:'B',text:'Save it only when using a private browser window.'},
      {id:'C',text:'Do not save it; sign out and follow credential policy.'},
      {id:'D',text:'Write it on a note beside the workstation.'}], correct:'C',
    explanation:'Shared devices increase credential exposure risk. Do not store personal work credentials on them.' },
  { id:'FINAL-10', type:'final', topic:'data_handling', difficulty:3,
    prompt:'You need to discuss a confidential customer case while working in a public place. What is safest?',
    options:[
      {id:'A',text:'Discuss it quietly because the information is important.'},
      {id:'B',text:'Use public Wi-Fi and continue the discussion as normal.'},
      {id:'C',text:'Move somewhere private and use approved secure systems.'},
      {id:'D',text:'Use customer names but omit account numbers.'}], correct:'C',
    explanation:'Protect confidential information from being overheard or exposed. Use a private setting and approved systems.' },

  // CHECKPOINT: two questions per training module
  { id:'CP-PASS-01', type:'checkpoint', module:'password_security', topic:'password_security', difficulty:2,
    prompt:'A password is unique but short and predictable. What is the best improvement?',
    options:[
      {id:'A',text:'Keep it because it is unique.'},
      {id:'B',text:'Use a long unique passphrase stored in an approved manager.'},
      {id:'C',text:'Add the company name to make it longer.'},
      {id:'D',text:'Share it with a trusted colleague for safekeeping.'}], correct:'B',
    explanation:'Use long, unique passwords and an approved password manager. Enable MFA where available.' },
  { id:'CP-PASS-02', type:'checkpoint', module:'password_security', topic:'password_security', difficulty:2,
    prompt:'You receive an MFA approval request that you did not initiate. What should you do?',
    options:[
      {id:'A',text:'Approve it to clear the notification.'},
      {id:'B',text:'Reject it and report the unexpected request.'},
      {id:'C',text:'Send the code to a help desk caller.'},
      {id:'D',text:'Disable MFA to stop further prompts.'}], correct:'B',
    explanation:'Reject unexpected MFA prompts and report them. Never share a code or approve a sign-in you did not start.' },
  { id:'CP-PHISH-01', type:'checkpoint', module:'phishing', topic:'phishing', difficulty:2,
    prompt:'An email link appears familiar, but its destination domain is misspelled. What should you do?',
    options:[
      {id:'A',text:'Open it because the logo looks familiar.'},
      {id:'B',text:'Avoid it, use the official address and report the message.'},
      {id:'C',text:'Forward it to your personal account for checking.'},
      {id:'D',text:'Open it on a mobile device instead.'}], correct:'B',
    explanation:'A misspelled or unfamiliar domain is a warning sign. Avoid the link and report it.' },
  { id:'CP-PHISH-02', type:'checkpoint', module:'phishing', topic:'phishing', difficulty:2,
    prompt:'A caller asks you to reveal a one-time sign-in code to verify your identity. What should you do?',
    options:[
      {id:'A',text:'Provide it if the caller knows your name.'},
      {id:'B',text:'Provide only the first half of the code.'},
      {id:'C',text:'Refuse and verify the request through an official contact route.'},
      {id:'D',text:'Send it by email instead of saying it aloud.'}], correct:'C',
    explanation:'One-time codes must not be disclosed. Verify unexpected support requests independently.' },
  { id:'CP-DATA-01', type:'checkpoint', module:'data_handling', topic:'data_handling', difficulty:2,
    prompt:'A colleague requests access to a folder containing information beyond their job requirements. What should you do?',
    options:[
      {id:'A',text:'Grant access because they work for the same organisation.'},
      {id:'B',text:'Grant temporary access and review it next month.'},
      {id:'C',text:'Provide only access needed for their authorised task.'},
      {id:'D',text:'Email them a copy of the entire folder.'}], correct:'C',
    explanation:'Apply least privilege and data minimisation. Access should match an authorised business need.' },
  { id:'CP-DATA-02', type:'checkpoint', module:'data_handling', topic:'data_handling', difficulty:2,
    prompt:'You discover printed customer records left unattended in a shared area. What should you do?',
    options:[
      {id:'A',text:'Leave them because you are not the owner.'},
      {id:'B',text:'Secure them under workplace procedure and notify the responsible team.'},
      {id:'C',text:'Photograph them to identify who owns the records.'},
      {id:'D',text:'Put them in an ordinary recycling bin.'}], correct:'B',
    explanation:'Prevent unauthorised viewing or loss. Secure the records using approved procedures and report the exposure.' }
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
