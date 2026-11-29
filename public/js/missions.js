/*
 * HUMAN FIREWALL - Interactive Mission Games
 *
 * Password Breach: incident-response sequencing game.
 * Phishing Detective: clickable email investigation.
 * Data Guardian: interactive information-classification game.
 *
 * All scoring and correctness are validated by the backend.
 */
'use strict';

const Missions = (() => {
  const state = {
    missions: [],
    activeMission: null,
    sequence: [],
    selectedItemId: null,
    placements: Object.create(null),
    findings: new Set(),
    completed: new Set(),
    loading: false
  };

  const $ = id => document.getElementById(id);

  function missionId(mission) {
    return mission && (mission.missionId || mission.id || mission.mission_id);
  }

  function isCompleted(mission) {
    const id = missionId(mission);
    return state.completed.has(id) || mission.completed === true || mission.status === 'completed';
  }

  function el(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined && value !== null) node.textContent = String(value);
    return node;
  }

  function button(text, className, handler, disabled = false) {
    const node = el('button', className || 'btn secondary', text);
    node.type = 'button';
    node.disabled = disabled;
    node.addEventListener('click', handler);
    return node;
  }

  function getContainer() {
    let container = $('missions-container');
    if (container) return container;
    const screen = $('screen-missions');
    if (!screen) throw new Error('The missions screen was not found.');
    container = el('div');
    container.id = 'missions-container';
    screen.appendChild(container);
    return container;
  }

  function message(text, type = 'info') {
    let node = $('mission-message');
    if (!node) {
      node = el('div', `feedback ${type}`);
      node.id = 'mission-message';
      getContainer().prepend(node);
    }
    node.textContent = text;
    node.className = `feedback ${type}`;
    node.hidden = false;
  }

  function addHeader(panel, mission) {
    panel.append(
      el('div', 'eyebrow', 'STAGE 03 // INTERACTIVE INCIDENT RESPONSE'),
      el('h2', '', mission.title),
      el('p', 'mission-description', mission.description)
    );
  }

  function addBackButton(panel) {
    panel.appendChild(button('BACK TO MISSIONS', 'btn secondary', () => {
      if (state.loading) return;
      state.activeMission = null;
      renderOverview();
    }));
  }

  function addSubmit(panel, text, handler, disabled = false) {
    const area = el('div', 'mission-submit-area');
    const feedback = el('div', 'feedback hidden', '');
    feedback.id = 'mission-message';
    const submit = button(text, 'btn primary', handler, disabled);
    submit.id = 'mission-submit';
    area.append(feedback, submit);
    panel.appendChild(area);
  }

  function renderOverview() {
    const container = getContainer();
    container.replaceChildren();

    const panel = el('div', 'panel');
    panel.append(
      el('h2', '', 'CYBER DEFENCE MISSIONS'),
      el('p', '', 'Complete three interactive workplace security games. Each game requires you to investigate, organise or carry out actions rather than answer multiple-choice questions.')
    );

    const grid = el('div', 'mission-grid');
    state.missions.forEach(mission => {
      const id = missionId(mission);
      const done = isCompleted(mission);
      const card = el('article', 'mission-card');
      card.append(
        el('h3', '', mission.title),
        el('p', '', mission.description),
        el('p', 'mission-status', done ? 'MISSION COMPLETED' : 'MISSION AVAILABLE'),
        button(done ? 'COMPLETED' : 'START GAME', done ? 'btn secondary' : 'btn primary', () => openMission(id), done)
      );
      grid.appendChild(card);
    });

    panel.append(
      grid,
      el('p', 'mission-progress', `${state.completed.size} / ${state.missions.length} missions completed`)
    );

    if (state.missions.length && state.missions.every(isCompleted)) {
      panel.appendChild(button('CONTINUE TO POST-ASSESSMENT', 'btn primary', async () => {
        if (window.App && typeof window.App.continueToPostTest === 'function') {
          await window.App.continueToPostTest();
        } else {
          message('The post-assessment module is not available.', 'error');
        }
      }));
    }

    container.appendChild(panel);
  }

  function openMission(id) {
    if (state.loading) return;
    const mission = state.missions.find(item => missionId(item) === id);
    if (!mission) return message('Mission information could not be found.', 'error');
    if (isCompleted(mission)) return message('This mission has already been completed.', 'info');

    state.activeMission = mission;
    state.sequence = Array.isArray(mission.steps) ? [...mission.steps] : [];
    state.selectedItemId = null;
    state.placements = Object.create(null);
    state.findings = new Set();

    if (mission.gameType === 'sequence') renderSequenceGame(mission);
    else if (mission.gameType === 'classification') renderClassificationGame(mission);
    else if (mission.gameType === 'email_investigation') renderPhishingGame(mission);
    else message('This mission game has an unsupported configuration.', 'error');
  }

  // ----------------------------------------------------------
  // GAME 1: PASSWORD BREACH - ORDER THE INCIDENT RESPONSE
  // ----------------------------------------------------------

  function renderSequenceGame(mission) {
    const container = getContainer();
    container.replaceChildren();
    const panel = el('div', 'panel mission-game password-sequence-game');
    addBackButton(panel);
    addHeader(panel, mission);
    panel.append(
      el('div', 'game-instruction', 'INCIDENT RESPONSE SEQUENCE'),
      el('p', '', 'The account is compromised. Arrange the response action cards into the safest order. Use the up and down controls to move each action. Then deploy your response plan.')
    );

    const list = el('ol', 'sequence-list');
    list.id = 'sequence-list';

    state.sequence.forEach((step, index) => {
      const item = el('li', 'sequence-card');
      item.dataset.stepId = step.id;
      const number = el('span', 'sequence-number', String(index + 1).padStart(2, '0'));
      const details = el('div', 'sequence-details');
      details.append(el('strong', '', step.title), el('p', '', step.description));
      const controls = el('div', 'sequence-controls');
      controls.append(
        button('↑', 'btn secondary sequence-move', () => moveSequenceStep(index, -1), index === 0),
        button('↓', 'btn secondary sequence-move', () => moveSequenceStep(index, 1), index === state.sequence.length - 1)
      );
      item.append(number, details, controls);
      list.appendChild(item);
    });

    panel.appendChild(list);
    panel.appendChild(el('p', 'sequence-hint', 'Your response is evaluated by the incident-response system after submission.'));
    addSubmit(panel, 'DEPLOY RESPONSE SEQUENCE', submitSequence, false);
    container.appendChild(panel);
  }

  function moveSequenceStep(index, offset) {
    const target = index + offset;
    if (target < 0 || target >= state.sequence.length) return;
    [state.sequence[index], state.sequence[target]] = [state.sequence[target], state.sequence[index]];
    renderSequenceGame(state.activeMission);
  }

  async function submitSequence() {
    if (!state.activeMission || state.loading) return;
    await submitGame({ sequence:state.sequence.map(step => step.id) });
  }

  // ----------------------------------------------------------
  // GAME 2: PHISHING DETECTIVE - INVESTIGATE A LIVE EMAIL
  // ----------------------------------------------------------

  function toggleFinding(id, node) {
    if (state.loading) return;
    if (state.findings.has(id)) state.findings.delete(id);
    else state.findings.add(id);

    getContainer().querySelectorAll('[data-finding-id]').forEach(target => {
      const selected = state.findings.has(target.dataset.findingId);
      target.classList.toggle('selected', selected);
      target.setAttribute('aria-pressed', String(selected));
    });

    const count = $('phishing-finding-count');
    if (count) count.textContent = `${state.findings.size} clues selected`;
    updatePhishingSubmitState();
  }

  function makeFindingButton(label, value, id, className = 'email-investigation-target') {
    const wrapper = el('div', 'email-field');
    wrapper.appendChild(el('span', 'email-field-label', label));
    const control = button(value, className, () => toggleFinding(id, control));
    control.dataset.findingId = id;
    control.setAttribute('aria-pressed', 'false');
    wrapper.appendChild(control);
    return wrapper;
  }

  function renderPhishingGame(mission) {
    const container = getContainer();
    container.replaceChildren();
    const panel = el('div', 'panel mission-game phishing-investigation');
    addBackButton(panel);
    addHeader(panel, mission);
    panel.append(
      el('div', 'game-instruction', 'EMAIL FORENSICS // SELECT THE EVIDENCE'),
      el('p', '', 'Inspect the message and select every element that indicates suspicious activity. Selected evidence is highlighted. You may change your selections before submitting the security report.')
    );

    const data = mission.investigation;
    const email = el('article', 'phishing-email-card');
    email.appendChild(el('div', 'email-window-bar', 'INCOMING EMAIL // SECURITY REVIEW'));

    const metadata = el('div', 'email-metadata');
    metadata.append(
      makeFindingButton('FROM', `${data.senderName} <${data.senderAddress}>`, 'sender'),
      makeFindingButton('REPLY-TO', data.replyTo, 'reply_to'),
      el('div', 'email-static-field email-subject', `SUBJECT: ${data.subject}`),
      el('div', 'email-static-field', `DATE: ${data.date || 'Not provided'}`)
    );
    email.appendChild(metadata);

    const body = el('div', 'email-body');
    (data.body || []).forEach((paragraph, index) => {
      const id = index === 1 || index === 2 ? 'urgency' : (index === 0 ? 'greeting' : 'signature');
      const target = button(paragraph, 'email-message-target', () => toggleFinding(id, target));
      target.dataset.findingId = id;
      target.setAttribute('aria-pressed', 'false');
      body.appendChild(target);
    });
    const credential = button('The message asks you to verify your account immediately.', 'email-message-target credential-target', () => toggleFinding('credentials', credential));
    credential.dataset.findingId = 'credentials';
    credential.setAttribute('aria-pressed', 'false');
    body.append(
      credential,
      makeFindingButton('LINK TEXT', data.linkLabel, 'link', 'email-message-target'),
      makeFindingButton('LINK DESTINATION', data.linkDestination, 'link', 'email-message-target')
    );
    email.appendChild(body);
    panel.appendChild(email);

    const targetList = el('section', 'investigation-checklist');
    targetList.append(
      el('h3', '', 'EVIDENCE TAGS'),
      el('p', '', 'Select the email elements that should be investigated. The same evidence is highlighted in the message above.')
    );
    const targetGrid = el('div', 'investigation-target-grid');
    data.targets.forEach(target => {
      const control = button(target.label, 'investigation-target', () => toggleFinding(target.id, control));
      control.dataset.findingId = target.id;
      control.setAttribute('aria-pressed', 'false');
      targetGrid.appendChild(control);
    });
    targetList.append(
      targetGrid,
      el('p', 'finding-count', '0 clues selected')
    );
    targetList.lastChild.id = 'phishing-finding-count';
    panel.appendChild(targetList);
    addSubmit(panel, 'SUBMIT SECURITY REPORT', submitPhishing, true);
    container.appendChild(panel);
    updatePhishingSubmitState();
  }

  function updatePhishingSubmitState() {
    const submit = $('mission-submit');
    if (submit) submit.disabled = state.findings.size === 0 || state.loading;
  }

  async function submitPhishing() {
    if (!state.findings.size) return message('Select at least one clue before submitting.', 'warning');
    await submitGame({ findings:[...state.findings], response:'report' });
  }

  // ----------------------------------------------------------
  // GAME 3: DATA GUARDIAN - CLASSIFY THE INFORMATION
  // ----------------------------------------------------------

  function renderClassificationGame(mission) {
    const container = getContainer();
    container.replaceChildren();
    const panel = el('div', 'panel mission-game data-classification-game');
    addBackButton(panel);
    addHeader(panel, mission);
    panel.append(
      el('div', 'game-instruction', 'INFORMATION CLASSIFICATION'),
      el('p', '', 'Review each workplace record. Select a record, then place it into the correct information-handling zone. You must classify every record before submitting.')
    );

    const board = el('div', 'classification-board');
    const itemsPanel = el('section', 'classification-items');
    itemsPanel.append(
      el('h3', '', 'UNSORTED RECORDS'),
      el('p', '', 'Select one record to move it.')
    );

    const items = el('div', 'classification-item-list');
    mission.items.forEach(item => {
      const assigned = state.placements[item.id];
      const selected = state.selectedItemId === item.id;
      const card = button('', `classification-item${selected ? ' selected' : ''}`, () => {
        state.selectedItemId = state.selectedItemId === item.id ? null : item.id;
        renderClassificationGame(mission);
      });
      card.append(
        el('strong', '', item.name),
        el('span', '', item.description),
        el('small', '', assigned ? `PLACED: ${mission.categories.find(c => c.id === assigned)?.label || assigned}` : 'NOT CLASSIFIED')
      );
      card.setAttribute('aria-pressed', String(selected));
      items.appendChild(card);
    });
    itemsPanel.appendChild(items);

    const zones = el('section', 'classification-zones');
    zones.append(
      el('h3', '', 'HANDLING ZONES'),
      el('p', '', state.selectedItemId ? 'Choose the appropriate zone for the selected record.' : 'Select a record first.')
    );
    const zoneGrid = el('div', 'classification-zone-grid');
    mission.categories.forEach(category => {
      const assignedCount = Object.values(state.placements).filter(id => id === category.id).length;
      const zone = button('', 'classification-zone', () => assignSelectedItem(category.id), !state.selectedItemId);
      zone.append(
        el('strong', '', category.label),
        el('span', '', category.description),
        el('small', '', `${assignedCount} RECORDS PLACED`)
      );
      zoneGrid.appendChild(zone);
    });
    zones.appendChild(zoneGrid);
    board.append(itemsPanel, zones);
    panel.appendChild(board);

    const placed = Object.keys(state.placements).length;
    panel.appendChild(el('p', 'classification-progress', `${placed} / ${mission.items.length} RECORDS CLASSIFIED`));
    addSubmit(panel, 'SUBMIT CLASSIFICATION', submitClassification, placed !== mission.items.length);
    container.appendChild(panel);
  }

  function assignSelectedItem(categoryId) {
    if (!state.selectedItemId || !state.activeMission) return;
    state.placements[state.selectedItemId] = categoryId;
    state.selectedItemId = null;
    renderClassificationGame(state.activeMission);
  }

  async function submitClassification() {
    const mission = state.activeMission;
    if (!mission) return;
    const placements = mission.items.map(item => ({
      itemId:item.id,
      categoryId:state.placements[item.id]
    }));
    if (placements.some(item => !item.categoryId)) {
      return message('Classify every record before submitting.', 'warning');
    }
    await submitGame({ placements });
  }

  // ----------------------------------------------------------
  // SUBMISSION AND SERVER RESULT
  // ----------------------------------------------------------

  async function submitGame(payload) {
    if (state.loading || !state.activeMission) return;
    state.loading = true;
    const submit = $('mission-submit');
    if (submit) {
      submit.disabled = true;
      submit.textContent = 'EVALUATING GAME...';
    }

    try {
      const result = await API.submitMission(missionId(state.activeMission), payload);
      if (!result || typeof result.completed !== 'boolean' ||
          !Number.isFinite(Number(result.score)) ||
          !Number.isFinite(Number(result.total)) ||
          !Array.isArray(result.feedback)) {
        throw new Error('The server returned an invalid mission result.');
      }

      const mission = state.activeMission;
      if (result.completed) {
        const id = missionId(mission);
        state.completed.add(id);
        if (window.App && typeof window.App.markMissionCompleted === 'function') {
          window.App.markMissionCompleted(id, result);
        }
      }
      renderResult(result, mission);
    } catch (error) {
      message(error.message || 'Unable to submit this mission.', 'error');
      const retry = $('mission-submit');
      if (retry) {
        retry.disabled = false;
        retry.textContent = 'RETRY SUBMISSION';
      }
    } finally {
      state.loading = false;
    }
  }

  function renderResult(result, mission) {
    const container = getContainer();
    container.replaceChildren();
    const score = Number(result.score);
    const total = Number(result.total);
    const percentage = Number(result.percentage ?? (total ? score / total * 100 : 0));
    const passed = result.completed === true;
    const panel = el('div', 'panel mission-result');
    panel.append(
      el('div', 'eyebrow', passed ? 'MISSION DEBRIEF' : 'MISSION RETRY // AFTER-ACTION REVIEW'),
      el('h2', '', passed ? 'MISSION COMPLETED' : 'MISSION NOT YET COMPLETE'),
      el('p', '', mission.title),
      el('p', 'mission-description', passed
        ? 'All decisions were correct. The mission has been recorded as successfully completed.'
        : 'Review each mistake and its consequence below. Correct your decisions and submit the mission again. You may retry until every decision is correct.')
    );

    const stats = el('div', 'stats-grid');
    const scoreBox = el('div', 'stat-box');
    scoreBox.append(el('h3', '', `${score} / ${total}`), el('p', '', 'Correct decisions'));
    const percentBox = el('div', 'stat-box');
    percentBox.append(el('h3', '', `${Math.round(percentage)}%`), el('p', '', 'Mission accuracy'));
    stats.append(scoreBox, percentBox);
    panel.appendChild(stats);

    const mistakes = (result.feedback || []).filter(item => item.correct !== true);
    panel.appendChild(el('h3', '', passed ? 'SUCCESSFUL ACTION REVIEW' : `MISTAKES IDENTIFIED // ${mistakes.length}`));

    (result.feedback || []).forEach(item => {
      const correct = item.correct === true;
      const card = el('article', `mission-feedback-card ${correct ? 'correct' : 'review'}`);
      const title = item.title || item.stepId || item.findingId || item.itemId || 'Mission decision';
      card.append(
        el('strong', '', title),
        el('p', '', item.explanation || (correct ? 'Correct decision.' : 'This decision needs correction.'))
      );

      if (!correct) {
        card.append(
          el('p', 'mission-mistake', `YOUR MISTAKE: ${item.mistake || 'This decision was incorrect.'}`),
          el('p', 'mission-consequence', `POTENTIAL CONSEQUENCE: ${item.consequence || 'This could expose the organisation or delay its response.'}`)
        );
      } else {
        card.append(el('p', 'mission-correct-note', 'CORRECT DECISION'));
      }
      panel.appendChild(card);
    });

    if (passed) {
      panel.appendChild(button('RETURN TO MISSIONS', 'btn primary', () => {
        state.activeMission = null;
        renderOverview();
      }));
    } else {
      panel.appendChild(button('RETRY MISSION', 'btn primary', () => {
        if (state.loading) return;
        const id = missionId(mission);
        state.activeMission = mission;
        state.sequence = Array.isArray(mission.steps) ? [...mission.steps] : [];
        state.selectedItemId = null;
        state.placements = Object.create(null);
        state.findings = new Set();
        if (mission.gameType === 'sequence') renderSequenceGame(mission);
        else if (mission.gameType === 'classification') renderClassificationGame(mission);
        else if (mission.gameType === 'email_investigation') renderPhishingGame(mission);
      }));
      panel.appendChild(button('RETURN TO MISSIONS', 'btn secondary', () => {
        state.activeMission = null;
        renderOverview();
      }));
    }
    container.appendChild(panel);
  }

  async function initialise() {
    if (state.loading) return;
    state.loading = true;
    const container = getContainer();
    container.replaceChildren(el('div', 'panel', 'Loading interactive missions...'));

    try {
      const response = await API.getMissions();
      const missions = Array.isArray(response) ? response : (response && Array.isArray(response.missions) ? response.missions : null);
      if (!missions || missions.length !== 3) {
        throw new Error('The server must provide exactly three interactive missions.');
      }

      const ids = new Set(missions.map(missionId));
      if (!['password_breach', 'phishing_detective', 'data_guardian'].every(id => ids.has(id))) {
        throw new Error('The server did not return the three required missions.');
      }

      for (const mission of missions) {
        if (mission.gameType === 'sequence' &&
            (!Array.isArray(mission.steps) || mission.steps.length < 3)) {
          throw new Error('The Password Breach game is not configured correctly.');
        }
        if (mission.gameType === 'classification' &&
            (!Array.isArray(mission.items) || !Array.isArray(mission.categories) ||
             mission.items.length < 4 || mission.categories.length < 3)) {
          throw new Error('The Data Guardian game is not configured correctly.');
        }
        if (mission.gameType === 'email_investigation' &&
            (!mission.investigation || !Array.isArray(mission.investigation.targets))) {
          throw new Error('The Phishing Detective game is not configured correctly.');
        }
      }

      state.missions = missions;
      state.completed = new Set(missions.filter(mission => mission.completed === true).map(missionId));
      state.activeMission = null;
      renderOverview();
    } catch (error) {
      container.replaceChildren();
      const panel = el('div', 'panel');
      panel.append(
        el('h2', '', 'UNABLE TO LOAD MISSIONS'),
        el('p', '', error.message || 'An unexpected error occurred.'),
        button('TRY AGAIN', 'btn primary', initialise)
      );
      container.appendChild(panel);
    } finally {
      state.loading = false;
    }
  }

  return { initialise, openMission };
})();

window.Missions = Missions;
