/*
 * ============================================================
 * HUMAN FIREWALL - Interactive Mission Controller
 *
 * Password Breach: scenario decisions
 * Phishing Detective: clickable email investigation
 * Data Guardian: scenario decisions
 *
 * Mission content and scoring are supplied by the backend.
 * The browser collects choices; it never calculates the score.
 * ============================================================
 */

'use strict';

const Missions = (() => {
  const state = {
    missions: [],
    activeMission: null,
    answers: Object.create(null),
    findings: new Set(),
    completed: new Set(),
    results: Object.create(null),
    loading: false
  };

  const $ = id => document.getElementById(id);

  function missionId(mission) {
    return mission && (mission.missionId || mission.id || mission.mission_id);
  }

  function decisionId(decision) {
    return decision && (decision.decisionId || decision.id || decision.decision_id);
  }

  function getDecisions(mission) {
    return mission.decisions || mission.questions || [];
  }

  function getOptions(decision) {
    return decision.options || decision.choices || [];
  }

  function optionId(option) {
    return typeof option === 'string' ? option : (option.id || option.value || option.optionId || option.option_id);
  }

  function optionText(option) {
    return typeof option === 'string' ? option : (option.text || option.label || option.description || '');
  }

  function titleOf(mission) {
    return mission.title || mission.name || missionId(mission) || 'Cyber Defence Mission';
  }

  function descriptionOf(mission) {
    return mission.description || mission.introduction || '';
  }

  function isPhishing(mission) {
    return missionId(mission) === 'phishing_detective' || mission.missionType === 'email_investigation';
  }

  function isCompleted(mission) {
    const id = missionId(mission);
    return state.completed.has(id) || mission.completed === true || mission.status === 'completed';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function getContainer() {
    let container = $('missions-container');
    if (container) return container;
    const screen = $('screen-missions');
    if (!screen) throw new Error('The missions screen was not found in index.html.');
    container = el('div');
    container.id = 'missions-container';
    screen.appendChild(container);
    return container;
  }

  function message(text, type = 'info') {
    const container = getContainer();
    let node = $('mission-message');
    if (!node) {
      node = el('div', `feedback ${type}`);
      node.id = 'mission-message';
      container.prepend(node);
    }
    node.textContent = text;
    node.className = `feedback ${type}`;
    node.hidden = false;
  }

  function validateDecisionMission(mission) {
    const decisions = getDecisions(mission);
    if (!Array.isArray(decisions) || decisions.length === 0) return false;
    const decisionIds = new Set();
    for (const decision of decisions) {
      const id = decisionId(decision);
      const options = getOptions(decision);
      if (typeof id !== 'string' || !id.trim() || decisionIds.has(id)) return false;
      decisionIds.add(id);
      if (!Array.isArray(options) || options.length < 2) return false;
      const optionIds = new Set();
      for (const option of options) {
        const oid = optionId(option);
        if (typeof oid !== 'string' || !oid.trim() || !optionText(option).trim() || optionIds.has(oid)) return false;
        optionIds.add(oid);
      }
    }
    return true;
  }

  function validatePhishingMission(mission) {
    const data = mission.investigation;
    return !!data &&
      typeof data.senderName === 'string' &&
      typeof data.senderAddress === 'string' &&
      typeof data.replyTo === 'string' &&
      typeof data.subject === 'string' &&
      typeof data.linkLabel === 'string' &&
      typeof data.linkDestination === 'string' &&
      Array.isArray(data.body) &&
      Array.isArray(data.targets) && data.targets.length > 0 &&
      data.targets.every(target => target && typeof target.id === 'string' && typeof target.label === 'string');
  }

  function validateMission(mission) {
    if (!mission || typeof mission !== 'object' || typeof missionId(mission) !== 'string') return false;
    return isPhishing(mission) ? validatePhishingMission(mission) : validateDecisionMission(mission);
  }

  function renderOverview() {
    const container = getContainer();
    container.replaceChildren();
    const panel = el('div', 'panel');
    panel.appendChild(el('h2', '', 'Cyber Defence Missions'));
    panel.appendChild(el('p', '', 'Complete all three operational missions. Your decisions are evaluated and scored by the server.'));
    const grid = el('div', 'mission-grid');

    state.missions.forEach(mission => {
      const id = missionId(mission);
      const done = isCompleted(mission);
      const card = el('article', 'mission-card');
      card.appendChild(el('h3', '', titleOf(mission)));
      card.appendChild(el('p', '', descriptionOf(mission)));
      card.appendChild(el('p', 'mission-status', done ? 'Mission completed' : 'Mission available'));
      const button = el('button', done ? 'btn secondary' : 'btn primary', done ? 'COMPLETED' : 'START MISSION');
      button.type = 'button';
      button.disabled = done;
      button.addEventListener('click', () => openMission(id));
      card.appendChild(button);
      grid.appendChild(card);
    });

    panel.appendChild(grid);
    panel.appendChild(el('p', 'mission-progress', `${state.completed.size} / ${state.missions.length} missions completed`));
    const feedback = el('div', 'feedback hidden');
    feedback.id = 'mission-message';
    panel.appendChild(feedback);

    if (state.missions.length && state.missions.every(isCompleted)) {
      const next = el('button', 'btn primary', 'CONTINUE TO POST-ASSESSMENT');
      next.type = 'button';
      next.addEventListener('click', async () => {
        if (window.App && typeof window.App.continueToPostTest === 'function') {
          await window.App.continueToPostTest();
        } else {
          message('The post-assessment module is not available.', 'error');
        }
      });
      panel.appendChild(next);
    }
    container.appendChild(panel);
  }

    function openMission(id) {
    if (state.loading) return;
    const mission = state.missions.find(item => missionId(item) === id);
    if (!mission) return message('Mission information could not be found.', 'error');
    if (isCompleted(mission)) return message('You have already completed this mission.', 'info');
    if (!validateMission(mission)) return message('The mission contains invalid or incomplete information.', 'error');
    state.activeMission = mission;
    state.answers = Object.create(null);
    state.findings = new Set();
    if (isPhishing(mission)) renderPhishingMission(mission);
    else renderDecisionMission(mission);
  }

  function addBackButton(panel) {
    const back = el('button', 'btn secondary', 'BACK TO MISSIONS');
    back.type = 'button';
    back.addEventListener('click', () => {
      if (state.loading) return;
      state.activeMission = null;
      renderOverview();
    });
    panel.appendChild(back);
  }

  function addMissionHeader(panel, mission) {
    panel.appendChild(el('h2', '', titleOf(mission)));
    panel.appendChild(el('p', '', descriptionOf(mission)));
  }

  function addSubmitArea(panel, buttonText) {
    const feedback = el('div', 'feedback hidden');
    feedback.id = 'mission-message';
    panel.appendChild(feedback);
    const submit = el('button', 'btn primary', buttonText);
    submit.id = 'mission-submit';
    submit.type = 'button';
    submit.addEventListener('click', submitMission);
    panel.appendChild(submit);
  }

  function renderDecisionMission(mission) {
    const container = getContainer();
    container.replaceChildren();
    const panel = el('div', 'panel');
    addBackButton(panel);
    addMissionHeader(panel, mission);

    getDecisions(mission).forEach((decision, index) => {
      const card = el('section', 'question-card');
      card.appendChild(el('h3', '', `DECISION ${index + 1} OF ${getDecisions(mission).length}`));
      card.appendChild(el('p', '', decision.prompt || decision.text || decision.scenario || ''));
      const choices = el('div', 'mission-options');
      getOptions(decision).forEach(option => {
        const id = optionId(option);
        const label = el('label', 'option');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = `mission-${decisionId(decision)}`;
        radio.value = id;
        radio.addEventListener('change', () => { state.answers[decisionId(decision)] = id; });
        label.append(radio, el('span', '', optionText(option)));
        choices.appendChild(label);
      });
      card.appendChild(choices);
      panel.appendChild(card);
    });
    addSubmitArea(panel, 'SUBMIT MISSION DECISIONS');
    container.appendChild(panel);
  }

  function makeEmailField(labelText, value, targetId, className = '') {
    const wrapper = el('div', `email-field ${className}`.trim());
    wrapper.appendChild(el('span', 'email-field-label', labelText));
    const button = el('button', 'email-investigation-target', value);
    button.type = 'button';
    button.dataset.findingId = targetId;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => toggleFinding(targetId, button));
    wrapper.appendChild(button);
    return wrapper;
  }

  function toggleFinding(id, button) {
    if (state.loading) return;
    if (state.findings.has(id)) state.findings.delete(id);
    else state.findings.add(id);
    const selected = state.findings.has(id);
    const panel = getContainer();
    const matching = panel.querySelectorAll(`[data-finding-id="${CSS.escape(id)}"]`);
    matching.forEach(node => {
      node.classList.toggle('selected', selected);
      node.setAttribute('aria-pressed', String(selected));
    });
    updateFindingCount();
  }

  function updateFindingCount() {
    const count = $('phishing-finding-count');
    if (count) {
      const total = state.findings.size;
      count.textContent = `${total} ${total === 1 ? 'clue' : 'clues'} selected`;
    }
  }

  function renderPhishingMission(mission) {
    const container = getContainer();
    container.replaceChildren();
    const panel = el('div', 'panel phishing-investigation');
    addBackButton(panel);
    addMissionHeader(panel, mission);
    panel.appendChild(el('p', 'investigation-instruction', 'Investigate the email. Click each element you believe is suspicious. You can select or deselect clues before submitting your report.'));

    const data = mission.investigation;
    const email = el('article', 'phishing-email-card');
    email.appendChild(el('div', 'email-window-bar', 'INCOMING EMAIL  •  SECURITY REVIEW'));
    const metadata = el('div', 'email-metadata');
    metadata.appendChild(makeEmailField('FROM', `${data.senderName} <${data.senderAddress}>`, 'sender'));
    metadata.appendChild(makeEmailField('REPLY-TO', data.replyTo, 'reply_to'));
    metadata.appendChild(makeEmailField('DATE', data.date || 'Not provided', 'date'));
    metadata.appendChild(el('div', 'email-static-field email-subject', `SUBJECT: ${data.subject}`));
    email.appendChild(metadata);

    const body = el('div', 'email-body');
    (data.body || []).forEach((paragraph, index) => {
      const target = index === 1 || index === 2 ? 'urgency' : (index === 0 ? 'greeting' : 'signature');
      const paragraphButton = el('button', 'email-message-target', paragraph);
      paragraphButton.type = 'button';
      paragraphButton.dataset.findingId = target;
      paragraphButton.setAttribute('aria-pressed', 'false');
      paragraphButton.addEventListener('click', () => toggleFinding(target, paragraphButton));
      body.appendChild(paragraphButton);
    });
    const credentials = el('button', 'email-message-target credential-target', 'The message asks you to verify your account immediately.');
    credentials.type = 'button';
    credentials.dataset.findingId = 'credentials';
    credentials.setAttribute('aria-pressed', 'false');
    credentials.addEventListener('click', () => toggleFinding('credentials', credentials));
    body.appendChild(credentials);
    body.appendChild(makeEmailField('LINK TEXT', data.linkLabel, 'link', 'email-link-label'));
    body.appendChild(makeEmailField('LINK DESTINATION', data.linkDestination, 'link', 'email-link-destination'));
    const signature = el('button', 'email-message-target email-signature', 'Regards, IT Service Desk');
    signature.type = 'button';
    signature.dataset.findingId = 'signature';
    signature.setAttribute('aria-pressed', 'false');
    signature.addEventListener('click', () => toggleFinding('signature', signature));
    body.appendChild(signature);
    email.appendChild(body);
    panel.appendChild(email);

    const targetList = el('section', 'investigation-checklist');
    targetList.appendChild(el('h3', '', 'INVESTIGATION CLUES'));
    targetList.appendChild(el('p', '', 'Use these clue labels as a checklist. Selecting a clue marks it for your report.'));
    const list = el('div', 'investigation-target-grid');
    data.targets.forEach(target => {
      const button = el('button', 'investigation-target', target.label);
      button.type = 'button';
      button.dataset.findingId = target.id;
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => {
        const all = panel.querySelectorAll(`[data-finding-id="${CSS.escape(target.id)}"]`);
        const currentlySelected = state.findings.has(target.id);
        if (currentlySelected) state.findings.delete(target.id);
        else state.findings.add(target.id);
        all.forEach(node => {
          node.classList.toggle('selected', !currentlySelected);
          node.setAttribute('aria-pressed', String(!currentlySelected));
        });
        updateFindingCount();
      });
      list.appendChild(button);
    });
    targetList.appendChild(list);
    const count = el('p', 'finding-count', '0 clues selected');
    count.id = 'phishing-finding-count';
    targetList.appendChild(count);
    panel.appendChild(targetList);

    const report = el('p', 'report-instruction', 'When you have finished your investigation, submit your findings as a security report.');
    panel.appendChild(report);
    addSubmitArea(panel, 'SUBMIT SECURITY REPORT');
    container.appendChild(panel);
  }

         function collectDecisionAnswers(mission) {
    const answers = [];
    for (const decision of getDecisions(mission)) {
      const selectedOption = state.answers[decisionId(decision)];
      if (typeof selectedOption !== 'string' || !getOptions(decision).some(option => optionId(option) === selectedOption)) return null;
      answers.push({ decisionId: decisionId(decision), selectedOption });
    }
    return answers;
  }

  async function submitMission() {
    if (state.loading || !state.activeMission) return;
    const mission = state.activeMission;
    const id = missionId(mission);
    let payload;

    if (isPhishing(mission)) {
      if (!state.findings.size) return message('Select at least one clue before submitting your report.', 'warning');
      payload = { findings: [...state.findings], response: 'report' };
    } else {
      payload = collectDecisionAnswers(mission);
      if (!payload) return message('Please answer every decision before submitting.', 'warning');
    }

    state.loading = true;
    const submit = $('mission-submit');
    if (submit) {
      submit.disabled = true;
      submit.textContent = 'EVALUATING INVESTIGATION...';
    }

    try {
      // API.submitMission accepts either the legacy decision array or
      // the phishing findings object. api.js is updated in the next step.
      const result = await API.submitMission(id, payload);
      if (!result || typeof result !== 'object') throw new Error('The server returned an invalid mission result.');
      state.completed.add(id);
      state.results[id] = result;
      if (window.App && typeof window.App.markMissionCompleted === 'function') window.App.markMissionCompleted(id, result);
      renderResult(result, mission);
    } catch (error) {
      message(error.message || 'Unable to submit this mission.', 'error');
      if (submit) {
        submit.disabled = false;
        submit.textContent = 'TRY SUBMISSION AGAIN';
      }
    } finally {
      state.loading = false;
    }
  }

  function renderResult(result, mission) {
    const container = getContainer();
    container.replaceChildren();
    const score = Number(result.score ?? result.missionScore ?? 0);
    const maxScore = Number(result.maxScore ?? result.max_score ?? (isPhishing(mission) ? 5 : 3));
    const percentage = Number(result.percentage ?? (maxScore > 0 ? Math.round(score / maxScore * 100) : 0));
    const panel = el('div', 'panel');
    panel.appendChild(el('h2', '', 'MISSION COMPLETED'));
    const stats = el('div', 'stats-grid');
    const scoreBox = el('div', 'stat-box');
    scoreBox.append(el('h3', '', `${score} / ${maxScore}`), el('p', '', 'Mission score'));
    const percentBox = el('div', 'stat-box');
    percentBox.append(el('h3', '', `${percentage}%`), el('p', '', 'Performance'));
    stats.append(scoreBox, percentBox);
    panel.appendChild(stats);
    panel.appendChild(el('h3', '', isPhishing(mission) ? 'INVESTIGATION FEEDBACK' : 'MISSION FEEDBACK'));

    const items = result.feedback || result.decisions || result.results || [];
    if (Array.isArray(items) && items.length) {
      items.forEach(item => {
        const card = el('div', 'feedback');
        const heading = item.findingId ? (item.findingId.replace(/_/g, ' ').toUpperCase()) : (item.decisionId || 'Decision');
        card.appendChild(el('strong', '', heading));
        const status = item.correct === true ? 'Correct identification.' : item.correct === false ? 'Review this finding.' : '';
        if (status) card.appendChild(el('p', '', status));
        card.appendChild(el('p', '', item.explanation || item.feedback || item.message || 'Your response has been recorded.'));
        panel.appendChild(card);
      });
    } else {
      panel.appendChild(el('p', '', 'Your decisions have been recorded by the server.'));
    }

    const back = el('button', 'btn primary', 'RETURN TO MISSIONS');
    back.id = 'mission-result-continue';
    back.type = 'button';
    back.addEventListener('click', () => {
      state.activeMission = null;
      renderOverview();
    });
    panel.appendChild(back);
    container.appendChild(panel);
  }

  async function initialise() {
    if (state.loading) return;
    state.loading = true;
    const container = getContainer();
    container.replaceChildren();
    const loading = el('div', 'panel');
    loading.appendChild(el('p', '', 'Loading cybersecurity missions...'));
    container.appendChild(loading);

    try {
      const response = await API.getMissions();
      const missions = Array.isArray(response) ? response : (response && Array.isArray(response.missions) ? response.missions : null);
      if (!missions) throw new Error('The server returned an invalid missions response.');
      if (missions.some(mission => !validateMission(mission))) throw new Error('One or more missions contain invalid information.');
      state.missions = missions;
      state.completed = new Set(missions.filter(isCompleted).map(missionId));
      state.activeMission = null;
      state.answers = Object.create(null);
      state.findings = new Set();
      renderOverview();
    } catch (error) {
      container.replaceChildren();
      const panel = el('div', 'panel');
      panel.append(el('h2', '', 'Unable to load missions'), el('p', '', error.message || 'An unexpected error occurred.'));
      const retry = el('button', 'btn primary', 'TRY AGAIN');
      retry.id = 'mission-retry';
      retry.type = 'button';
      retry.addEventListener('click', initialise);
      panel.appendChild(retry);
      container.appendChild(panel);
    } finally {
      state.loading = false;
    }
  }

  return { initialise, openMission };
})();

window.Missions = Missions;           
