```javascript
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
      {id:'C',text:'Verify with the colleague through a separate trusted channel.'},
      {id:'D',text:'Open the link on your phone instead.'}], correct:'C',
    explanation:'A colleague’s account may be compromised. Verify unusual requests independently before opening links or entering credentials.' },
  { id:'FINAL-03', type:'final', topic:'data_handling', difficulty:3,
    prompt:'A team member requests a full customer export, although their task needs only a small subset. What should you provide?',
    options:[
      {id:'A',text:'The full export to avoid delaying the task.'},
      {id:'B',text:'Only the authorised records needed for the task.'},
      {id:'C',text:'The full export without column headings.'},
      {id:'D',text:'A copy on a personal USB drive.'}], correct:'B',
    explanation:'Apply data minimisation and least privilege: provide only authorised information needed for the task.' },
  { id:'FINAL-04', type:'final', topic:'phishing', difficulty:3,
    prompt:'A QR code on an office notice asks employees to sign in to view a new HR policy. The notice has no clear owner. What should you do?',
    options:[
      {id:'A',text:'Scan it because it is displayed inside the office.'},
      {id:'B',text:'Ask a colleague whether they have scanned it.'},
      {id:'C',text:'Find the policy through the known HR portal or verify with HR.'},
      {id:'D',text:'Scan it using a personal device.'}], correct:'C',
    explanation:'QR codes can conceal malicious destinations. Verify the source and use the known HR portal.' },
  { id:'FINAL-05', type:'final', topic:'password_security', difficulty:3,
    prompt:'You receive an MFA prompt you did not initiate. A caller claiming to be IT asks you to approve it. What should you do?',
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
// Password Breach and Data Guardian remain decision missions.
// Phishing Detective is now an email investigation: the browser
// receives selectable target metadata but never the answer key.
// ============================================================

const missionBank = {
  password_breach: {
    id:'password_breach', title:'PASSWORD BREACH',
    description:'An employee account may have been compromised. Protect the account and prevent further access.',
    decisions:[
      {id:'PB-01',prompt:'An employee reports several unexpected MFA approval requests. What is your first response?',options:[{id:'A',text:'Approve one request to stop the notifications.'},{id:'B',text:'Reject the requests and report the suspicious activity.'},{id:'C',text:'Ignore the requests and continue working.'},{id:'D',text:'Share the MFA code with the help desk.'}],correct:'B',explanation:'Unexpected MFA requests may indicate an attempted account compromise. Reject them and report the activity.'},
      {id:'PB-02',prompt:'The employee entered their password into a suspicious website. What should happen next?',options:[{id:'A',text:'Continue using the account while monitoring it.'},{id:'B',text:'Change it through the genuine service and follow security guidance.'},{id:'C',text:'Send the old password to IT for investigation.'},{id:'D',text:'Delete browser history and take no further action.'}],correct:'B',explanation:'Treat the password as compromised. Change it using the genuine service and report the incident.'},
      {id:'PB-03',prompt:'Can the employee reuse the new password on another work application?',options:[{id:'A',text:'Yes, because it is now a strong password.'},{id:'B',text:'No. Use a unique password for each account and an approved manager.'},{id:'C',text:'Yes, if it is shared with their manager.'},{id:'D',text:'Yes, if one capital letter is changed.'}],correct:'B',explanation:'Unique passwords reduce the impact of a breach on another service. An approved manager helps manage them.'}
    ]
  },
  phishing_detective: {
    id:'phishing_detective', title:'PHISHING DETECTIVE',
    description:'Inspect the email, select the suspicious clues and report the message. Click the parts of the email that need investigation.',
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
    correctFindings:['sender','reply_to','link','urgency','credentials'],
    decisions:[]
  },
  data_guardian: {
    id:'data_guardian', title:'DATA GUARDIAN',
    description:'Protect confidential organisational information while handling an unexpected data exposure.',
    decisions:[
      {id:'DG-01',prompt:'A confidential spreadsheet was sent to an external recipient by mistake. What should you do first?',options:[{id:'A',text:'Wait to see whether the recipient opens it.'},{id:'B',text:'Report the incident immediately through the approved process.'},{id:'C',text:'Delete the sent message and assume it is resolved.'},{id:'D',text:'Send the spreadsheet to another colleague for advice.'}],correct:'B',explanation:'Prompt reporting allows the organisation to assess the exposure and take containment measures.'},
      {id:'DG-02',prompt:'A colleague requests the complete customer database but needs only a few records. What should you provide?',options:[{id:'A',text:'The complete database to avoid delays.'},{id:'B',text:'A copy sent to their personal email.'},{id:'C',text:'Only the authorised information necessary for their task.'},{id:'D',text:'The database on a personal USB drive.'}],correct:'C',explanation:'Data minimisation means providing only the information necessary for an authorised business purpose.'},
      {id:'DG-03',prompt:'Confidential printed documents are left unattended in a shared office. What is appropriate?',options:[{id:'A',text:'Leave them where they are.'},{id:'B',text:'Photograph them to identify their owner.'},{id:'C',text:'Secure them under workplace procedure and notify the responsible team.'},{id:'D',text:'Dispose of them in an ordinary recycling bin.'}],correct:'C',explanation:'Protect unattended confidential documents from unauthorised access and report the exposure.'}
    ]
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

function publicQuestion(row) {
  const options = typeof row.options === 'string' ? JSON.parse(row.options) : row.options;
  return {
    questionId: row.question_id,
    topic: row.topic,
    difficulty: row.difficulty,
    prompt: row.prompt,
    options: shuffle(options).map(option => ({ id: option.id, text: option.text }))
  };
}

function publicMission(mission) {
  const result = {
    missionId: mission.id,
    title: mission.title,
    description: mission.description
  };

  if (mission.id === 'phishing_detective') {
    result.missionType = 'email_investigation';
    result.investigation = {
      ...mission.investigation,
      body: [...mission.investigation.body],
      targets: mission.investigation.targets.map(target => ({ ...target }))
    };
    return result;
  }

  result.missionType = 'decision_scenarios';
  result.decisions = mission.decisions.map(decision => ({
    decisionId: decision.id,
    prompt: decision.prompt,
    options: shuffle(decision.options).map(option => ({ id: option.id, text: option.text }))
  }));
  return result;
}

function createHttpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function cleanOptionalName(value, fieldName) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw createHttpError(400, `${fieldName} must be text.`);
  }

  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (cleaned.length > 80) {
    throw createHttpError(400, `${fieldName} must be 80 characters or fewer.`);
  }
  return cleaned || null;
}

function validateFindings(findings, mission) {
  if (!Array.isArray(findings) || findings.length === 0) {
    throw createHttpError(400, 'Select at least one suspicious email element.');
  }

  if (findings.length > mission.investigation.targets.length) {
    throw createHttpError(400, 'Too many email findings were submitted.');
  }

  const validIds = new Set(mission.investigation.targets.map(target => target.id));
  const unique = new Set();

  for (const finding of findings) {
    if (typeof finding !== 'string' || !validIds.has(finding)) {
      throw createHttpError(400, 'An invalid email finding was submitted.');
    }
    if (unique.has(finding)) {
      throw createHttpError(400, 'Duplicate email findings are not allowed.');
    }
    unique.add(finding);
  }

  return [...unique];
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

async function getAssessmentStatus(sessionId, type, client = pool) {
  const result = await client.query(
    `SELECT status FROM hf_assessment_attempts
     WHERE session_id = $1 AND assessment_type = $2 AND status = 'completed'
     LIMIT 1`,
    [sessionId, type]
  );
  return result.rowCount > 0;
}

async function getModuleProgress(sessionId, client = pool) {
  const result = await client.query(
    `SELECT module_id, video_completed, checkpoint_completed
     FROM hf_module_progress WHERE session_id = $1`,
    [sessionId]
  );
  return result.rows;
}

async function getCompletedMissionIds(sessionId, client = pool) {
  const result = await client.query(
    `SELECT DISTINCT mission_id FROM hf_mission_attempts WHERE session_id = $1`,
    [sessionId]
  );
  return new Set(result.rows.map(row => row.mission_id));
}

async function requirePreAssessment(sessionId, client = pool) {
  const completed = await getAssessmentStatus(sessionId, 'pre', client);
  if (!completed) {
    throw createHttpError(403, 'Complete the pre-training assessment before starting the training modules.');
  }
}

async function requirePreviousModule(sessionId, moduleId, client = pool) {
  const index = moduleOrder.indexOf(moduleId);
  if (index <= 0) return;

  const previousModuleId = moduleOrder[index - 1];
  const result = await client.query(
    `SELECT checkpoint_completed FROM hf_module_progress
     WHERE session_id = $1 AND module_id = $2`,
    [sessionId, previousModuleId]
  );

  if (result.rowCount !== 1 || result.rows[0].checkpoint_completed !== true) {
    throw createHttpError(403, 'Complete the previous training module and its checkpoint first.');
  }
}

async function requireAllTrainingCompleted(sessionId, client = pool) {
  const result = await client.query(
    `SELECT COUNT(*)::int AS completed_count FROM hf_module_progress
     WHERE session_id = $1 AND checkpoint_completed = TRUE
       AND module_id = ANY($2::varchar[])`,
    [sessionId, moduleOrder]
  );

  if (result.rows[0].completed_count !== moduleOrder.length) {
    throw createHttpError(403, 'Complete all training videos and checkpoints before accessing the missions.');
  }
}

async function requireAllMissionsCompleted(sessionId, client = pool) {
  const result = await client.query(
    `SELECT COUNT(DISTINCT mission_id)::int AS completed_count
     FROM hf_mission_attempts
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

  if (type === 'final') {
    const postCompleted = await getAssessmentStatus(sessionId, 'post', client);
    if (!postCompleted) {
      throw createHttpError(403, 'Complete the post-training assessment before starting the final assessment.');
    }
  }
}
