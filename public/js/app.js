
/*
 * ============================================================
 * HUMAN FIREWALL
 * Main application controller
 *
 * Responsibilities:
 * - Participant registration and consent
 * - Participant name and leaderboard privacy settings
 * - Session management
 * - Server-based progress restoration
 * - Screen navigation
 * - Assessment and training integration
 * - Mission and results integration
 *
 * IMPORTANT:
 * The backend is the source of truth for participant progress.
 * Browser-only XP is not treated as permanently earned XP.
 * ============================================================
 */

'use strict';

const App = (() => {

  // ==========================================================
  // APPLICATION STATE
  // ==========================================================

  const state = {
    currentScreen: 'registration',

    participantCode: null,
    participant: null,
    session: null,
    progress: null,

    startedAt: null,

    assessmentResults: {
      pre: null,
      post: null,
      final: null
    },

    missionResults: [],

    gameXP: 0,

    completedMissions: [],

    currentModuleIndex: 0
  };

  // ==========================================================
  // APPLICATION CONFIGURATION
  // ==========================================================

  const screens = [
    'registration',
    'pretest',
    'training',
    'missions',
    'posttest',
    'finalquiz',
    'results'
  ];

  const EXPECTED_MODULES = [
    'password_security',
    'phishing',
    'data_handling'
  ];

  const EXPECTED_MISSIONS = [
    'password_breach',
    'phishing_detective',
    'data_guardian'
  ];

  const ASSESSMENT_TYPES = [
    'pre',
    'post',
    'final'
  ];

  let registrationInProgress = false;
  let initialisationInProgress = false;
  let navigationInProgress = false;

  // ==========================================================
  // DOM HELPER
  // ==========================================================

  function $(id) {
    return document.getElementById(id);
  }

  // ==========================================================
  // GENERAL HELPERS
  // ==========================================================

  function firstDefined(object, keys) {

    if (!object || typeof object !== 'object') {
      return undefined;
    }

    for (const key of keys) {

      if (
        Object.prototype.hasOwnProperty.call(object, key) &&
        object[key] !== undefined &&
        object[key] !== null
      ) {
        return object[key];
      }

    }

    return undefined;
  }

  function normaliseId(value) {
    return String(value || '').trim().toLowerCase();
  }

  function isCompleted(record) {

    if (record === true) {
      return true;
    }

    if (!record || typeof record !== 'object') {
      return false;
    }

    const completed = firstDefined(record, [
      'completed',
      'isCompleted',
      'is_completed',
      'complete'
    ]);

    if (completed === true) {
      return true;
    }

    const status = String(
      firstDefined(record, [
        'status',
        'state'
      ]) || ''
    ).toLowerCase();

    if (
      status === 'completed' ||
      status === 'complete' ||
      status === 'submitted' ||
      status === 'passed'
    ) {
      return true;
    }

    const completedAt = firstDefined(record, [
      'completedAt',
      'completed_at',
      'submittedAt',
      'submitted_at'
    ]);

    return Boolean(completedAt);
  }

  function toRecords(value) {

    if (Array.isArray(value)) {
      return value;
    }

    if (value && typeof value === 'object') {

      return Object.entries(value).map(([key, record]) => {

        if (record && typeof record === 'object') {
          return {
            id: key,
            ...record
          };
        }

        return {
          id: key,
          completed: record === true
        };

      });

    }

    return [];
  }

  function findRecord(records, identifiers) {

    const list = toRecords(records);

    return list.find(record => {

      const recordId = normaliseId(
        firstDefined(record, [
          'id',
          'moduleId',
          'module_id',
          'missionId',
          'mission_id',
          'assessmentType',
          'assessment_type',
          'type',
          'name'
        ])
      );

      return identifiers.some(
        identifier => recordId === normaliseId(identifier)
      );

    }) || null;
  }

  function getAssessmentRecord(type) {

    const assessments = state.progress &&
      state.progress.assessments;

    if (!assessments) {
      return null;
    }

    if (
      !Array.isArray(assessments) &&
      typeof assessments === 'object'
    ) {

      const direct = assessments[type];

      if (direct) {
        return direct;
      }

      const alternate = assessments[
        `${type}_assessment`
      ];

      if (alternate) {
        return alternate;
      }
    }

    return findRecord(assessments, [
      type,
      `${type}_assessment`
    ]);
  }

  function isAssessmentCompleted(type) {

    const record = getAssessmentRecord(type);

    return isCompleted(record);
  }

  function getModuleRecord(moduleId) {

    const modules = state.progress &&
      state.progress.modules;

    if (!modules) {
      return null;
    }

    if (
      !Array.isArray(modules) &&
      typeof modules === 'object' &&
      modules[moduleId]
    ) {
      return modules[moduleId];
    }

    return findRecord(modules, [moduleId]);
  }

  function isModuleCompleted(moduleId) {

    const record = getModuleRecord(moduleId);

    if (!record) {
      return false;
    }

    if (isCompleted(record)) {
      return true;
    }

    const videoCompleted = firstDefined(record, [
      'videoCompleted',
      'video_completed'
    ]) === true;

    const checkpointCompleted = firstDefined(record, [
      'checkpointCompleted',
      'checkpoint_completed'
    ]) === true;

    return videoCompleted && checkpointCompleted;
  }

  function areAllModulesCompleted() {

    return EXPECTED_MODULES.every(
      moduleId => isModuleCompleted(moduleId)
    );
  }

  function getMissionRecord(missionId) {

    const missions = state.progress &&
      state.progress.missions;

    if (!missions) {
      return null;
    }

    if (
      !Array.isArray(missions) &&
      typeof missions === 'object' &&
      missions[missionId]
    ) {
      return missions[missionId];
    }

    return findRecord(missions, [missionId]);
  }

  function isMissionCompleted(missionId) {

    return isCompleted(
      getMissionRecord(missionId)
    );
  }

  function areAllMissionsCompleted() {

    return EXPECTED_MISSIONS.every(
      missionId => isMissionCompleted(missionId)
    );
  }

  function hasRecognisableProgress(progress) {

    if (!progress || typeof progress !== 'object') {
      return false;
    }

    return (
      Object.prototype.hasOwnProperty.call(progress, 'modules') ||
      Object.prototype.hasOwnProperty.call(progress, 'assessments') ||
      Object.prototype.hasOwnProperty.call(progress, 'missions')
    );
  }

  // ==========================================================
  // SCREEN NAVIGATION
  // ==========================================================

  function showScreen(screenName) {

    if (!screens.includes(screenName)) {
      console.error(
        `Unknown application screen: ${screenName}`
      );
      return false;
    }

    const target = $(`screen-${screenName}`);

    if (!target) {
      console.error(
        `Screen element not found: screen-${screenName}`
      );
      return false;
    }

    document.querySelectorAll('.screen').forEach(screen => {
      screen.classList.remove('active');
    });

    target.classList.add('active');

    state.currentScreen = screenName;

    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });

    updateNavigation();

    return true;
  }

  // ==========================================================
  // NAVIGATION AND PARTICIPANT PROGRESS
  // ==========================================================

  function updateNavigation() {

    const codeElement = $('participant-code');

    if (codeElement) {

      codeElement.textContent =
        state.participantCode || 'NOT REGISTERED';

    }

    const progressElement = $('overall-progress');

    if (progressElement) {

      const currentIndex = screens.indexOf(
        state.currentScreen
      );

      const percentage = Math.max(
        0,
        Math.round(
          (currentIndex / (screens.length - 1)) * 100
        )
      );

      progressElement.style.width = `${percentage}%`;
    }
  }

  // ==========================================================
  // FEEDBACK MESSAGES
  // ==========================================================

  function showMessage(
    message,
    type = 'error',
    targetId = 'app-message'
  ) {

    const target = $(targetId);

    if (!target) {
      console.error(message);
      return;
    }

    target.textContent = message;
    target.className = `feedback ${type}`;
    target.classList.remove('hidden');
  }

  function clearMessage(targetId = 'app-message') {

    const target = $(targetId);

    if (target) {
      target.textContent = '';
      target.className = 'feedback hidden';
    }
  }

  // ==========================================================
  // BUTTON LOADING STATE
  // ==========================================================

  function setButtonLoading(
    button,
    loading,
    originalText = ''
  ) {

    if (!button) return;

    button.disabled = loading;

    if (loading) {

      if (!button.dataset.originalText) {
        button.dataset.originalText =
          button.textContent;
      }

      button.textContent = 'PLEASE WAIT...';

    } else {

      button.textContent =
        originalText ||
        button.dataset.originalText ||
        'CONTINUE';

    }
  }

  // ==========================================================
  // REGISTRATION FIELD VALIDATION
  // ==========================================================

  function getRegistrationDetails() {

    const firstNameElement = $('participant-first-name');
    const lastNameElement = $('participant-last-name');
    const displayNameElement = $('participant-display-name');
    const leaderboardElement = $('leaderboard-public');

    if (
      !firstNameElement ||
      !lastNameElement ||
      !displayNameElement ||
      !leaderboardElement
    ) {
      throw new Error(
        'The participant registration form is incomplete. Please check the registration fields.'
      );
    }

    const firstName = firstNameElement.value.trim();
    const lastName = lastNameElement.value.trim();
    const displayName = displayNameElement.value.trim();

    if (!firstName) {
      firstNameElement.focus();
      throw new Error('Please enter your first name.');
    }

    if (!lastName) {
      lastNameElement.focus();
      throw new Error('Please enter your last name.');
    }

    if (firstName.length > 80) {
      firstNameElement.focus();
      throw new Error(
        'First name must not exceed 80 characters.'
      );
    }

    if (lastName.length > 80) {
      lastNameElement.focus();
      throw new Error(
        'Last name must not exceed 80 characters.'
      );
    }

    if (displayName.length > 80) {
      displayNameElement.focus();
      throw new Error(
        'Display name must not exceed 80 characters.'
      );
    }

    return {
      firstName,
      lastName,
      displayName:
        displayName || `${firstName} ${lastName}`,
      leaderboardPublic: leaderboardElement.checked
    };
  }

  // ==========================================================
  // PARTICIPANT REGISTRATION
  // ==========================================================

  async function register() {

    if (registrationInProgress) return;

    clearMessage();

    const consent = $('consent-accepted');
    const button = $('register-button');

    if (!consent || !consent.checked) {

      showMessage(
        'Please read the participant information and provide consent before continuing.',
        'warning'
      );

      return;
    }

    let participantDetails;

    try {

      participantDetails = getRegistrationDetails();

    } catch (error) {

      showMessage(error.message, 'warning');

      return;
    }

    registrationInProgress = true;

    try {

      setButtonLoading(button, true);

      const registration = await API.register({

        consentAccepted: true,

        firstName: participantDetails.firstName,

        lastName: participantDetails.lastName,

        displayName: participantDetails.displayName,

        leaderboardPublic:
          participantDetails.leaderboardPublic

      });

      if (
        !registration ||
        typeof registration.participantCode !== 'string' ||
        !registration.participantCode
      ) {
        throw new Error(
          'Registration was unsuccessful. The server did not return a participant code.'
        );
      }

      state.participantCode =
        registration.participantCode;

      state.participant = {
        firstName: participantDetails.firstName,
        lastName: participantDetails.lastName,
        displayName: participantDetails.displayName,
        leaderboardPublic:
          participantDetails.leaderboardPublic
      };

      state.session = registration;
      state.startedAt = Date.now();

      await refreshProgress();

      const codeElement = $('registration-code');

      if (codeElement) {
        codeElement.textContent =
          registration.participantCode;
      }

      showMessage(
        `Registration successful. Your participant code is ${registration.participantCode}.`,
        'success'
      );

      showScreen('pretest');

      if (
        !window.Assessments ||
        typeof window.Assessments.start !== 'function'
      ) {
        throw new Error(
          'The assessment module could not be loaded.'
        );
      }

      await window.Assessments.start('pre');

    } catch (error) {

      showMessage(
        error.message ||
        'Registration failed. Please try again.',
        'error'
      );

    } finally {

      registrationInProgress = false;

      setButtonLoading(
        button,
        false,
        'BEGIN MISSION >'
      );
    }
  }

  // ==========================================================
  // SERVER PROGRESS
  // ==========================================================

  async function refreshProgress() {

    const progress = await API.getProgress();

    if (!hasRecognisableProgress(progress)) {
      throw new Error(
        'The server returned an unrecognised progress response. Your session has not been moved to another stage.'
      );
    }

    state.progress = progress;

    // Restore completed mission IDs from server records.
    state.completedMissions = EXPECTED_MISSIONS.filter(
      missionId => isMissionCompleted(missionId)
    );

    // Restore assessment results when supplied by the server.
    for (const type of ASSESSMENT_TYPES) {

      const record = getAssessmentRecord(type);

      if (record && isCompleted(record)) {

        state.assessmentResults[type] = {
          ...record
        };

      }
    }

    return progress;
  }

  // ==========================================================
  // SESSION VALIDATION
  // ==========================================================

  async function validateSession() {

    if (!API.getToken()) {
      return false;
    }

    try {

      state.session = await API.getSession();

      const participantCode = firstDefined(
        state.session,
        [
          'participantCode',
          'participant_code'
        ]
      );

      if (
        !state.session ||
        typeof participantCode !== 'string' ||
        !participantCode
      ) {
        throw new Error(
          'The server returned an invalid session.'
        );
      }

      state.participantCode = participantCode;

      state.participant = {

        firstName: firstDefined(
          state.session,
          ['firstName', 'first_name']
        ) || '',

        lastName: firstDefined(
          state.session,
          ['lastName', 'last_name']
        ) || '',

        displayName: firstDefined(
          state.session,
          ['displayName', 'display_name']
        ) || '',

        leaderboardPublic:
          firstDefined(
            state.session,
            ['leaderboardPublic', 'leaderboard_public']
          ) !== false

      };

      await refreshProgress();

      return true;

    } catch (error) {

      // A temporary progress-fetch failure must not destroy
      // an otherwise valid local session token.
      if (
        error.message &&
        error.message.includes('unrecognised progress response')
      ) {
        throw error;
      }

      if (
        error.status === 401 ||
        error.status === 403
      ) {

        API.clearSession();

        state.session = null;
        state.participantCode = null;
        state.participant = null;
        state.progress = null;

        return false;
      }

      throw error;
    }
  }

  // ==========================================================
  // RESUME PARTICIPANT AT THE CORRECT STAGE
  // ==========================================================

  async function resumeParticipant() {

    if (!state.progress) {
      throw new Error(
        'Participant progress is not available.'
      );
    }

    // 1. Pre-training assessment.
    if (!isAssessmentCompleted('pre')) {

      showScreen('pretest');

      await window.Assessments.start('pre');

      return;
    }

    // 2. Training modules.
    if (!areAllModulesCompleted()) {

      showScreen('training');

      if (
        !window.Training ||
        typeof window.Training.initialise !== 'function'
      ) {
        throw new Error(
          'The training module could not be loaded.'
        );
      }

      await window.Training.initialise();

      return;
    }

    // 3. Interactive missions.
    if (!areAllMissionsCompleted()) {

      showScreen('missions');

      if (
        !window.Missions ||
        typeof window.Missions.initialise !== 'function'
      ) {
        throw new Error(
          'The mission module could not be loaded.'
        );
      }

      await window.Missions.initialise();

      return;
    }

    // 4. Post-training assessment.
    if (!isAssessmentCompleted('post')) {

      showScreen('posttest');

      await window.Assessments.start('post');

      return;
    }

    // 5. Final assessment.
    if (!isAssessmentCompleted('final')) {

      showScreen('finalquiz');

      await window.Assessments.start('final');

      return;
    }

    // 6. All stages completed.
    const finalResult = getAssessmentRecord('final');

    if (!finalResult) {

      showMessage(
        'Your final assessment is marked as completed, but its result is not available in the progress response.',
        'warning'
      );

      showScreen('results');

      return;
    }

    showScreen('results');

    if (
      window.Results &&
      typeof window.Results.render === 'function'
    ) {

      await window.Results.render(finalResult);

    } else {

      showMessage(
        'Your results have been recorded, but the results display is unavailable.',
        'warning'
      );
    }
  }

  // ==========================================================
  // TRAINING MODULE
  // ==========================================================

  async function continueToTraining() {

    if (navigationInProgress) return;

    navigationInProgress = true;

    clearMessage();

    try {

      await refreshProgress();

      if (!isAssessmentCompleted('pre')) {
        throw new Error(
          'Complete the pre-training assessment before starting training.'
        );
      }

      if (
        !window.Training ||
        typeof window.Training.initialise !== 'function'
      ) {
        throw new Error(
          'The training module could not be loaded.'
        );
      }

      showScreen('training');

      await window.Training.initialise();

    } catch (error) {

      showMessage(
        error.message ||
        'Unable to open the training module.'
      );

    } finally {

      navigationInProgress = false;

    }
  }

  // ==========================================================
  // INTERACTIVE MISSIONS
  // ==========================================================

  async function continueToMissions() {

    if (navigationInProgress) return;

    navigationInProgress = true;

    clearMessage();

    try {

      await refreshProgress();

      if (!areAllModulesCompleted()) {
        throw new Error(
          'Complete all three training modules before starting the missions.'
        );
      }

      showScreen('missions');

      if (
        !window.Missions ||
        typeof window.Missions.initialise !== 'function'
      ) {
        throw new Error(
          'The mission module could not be loaded.'
        );
      }

      await window.Missions.initialise();

    } catch (error) {

      showMessage(
        error.message ||
        'Unable to open the missions.'
      );

    } finally {

      navigationInProgress = false;

    }
  }

  // ==========================================================
  // POST-TRAINING ASSESSMENT
  // ==========================================================

  async function continueToPostTest() {

    if (navigationInProgress) return;

    navigationInProgress = true;

    clearMessage();

    try {

      await refreshProgress();

      if (!areAllModulesCompleted()) {
        throw new Error(
          'Complete all training modules before continuing.'
        );
      }

      if (!areAllMissionsCompleted()) {
        throw new Error(
          'Complete all three missions before starting the post-training assessment.'
        );
      }

      if (
        !window.Assessments ||
        typeof window.Assessments.start !== 'function'
      ) {
        throw new Error(
          'The assessment module could not be loaded.'
        );
      }

      showScreen('posttest');

      await window.Assessments.start('post');

    } catch (error) {

      showMessage(
        error.message ||
        'Unable to start the post-assessment.'
      );

    } finally {

      navigationInProgress = false;

    }
  }

  // ==========================================================
  // FINAL ASSESSMENT
  // ==========================================================

  async function continueToFinalQuiz() {

    if (navigationInProgress) return;

    navigationInProgress = true;

    clearMessage();

    try {

      await refreshProgress();

      if (!isAssessmentCompleted('post')) {
        throw new Error(
          'Complete the post-training assessment before starting the final assessment.'
        );
      }

      if (
        !window.Assessments ||
        typeof window.Assessments.start !== 'function'
      ) {
        throw new Error(
          'The assessment module could not be loaded.'
        );
      }

      showScreen('finalquiz');

      await window.Assessments.start('final');

    } catch (error) {

      showMessage(
        error.message ||
        'Unable to start the final assessment.'
      );

    } finally {

      navigationInProgress = false;

    }
  }

  // ==========================================================
  // FINAL RESULTS
  // ==========================================================

  async function showResults(result) {

    if (!result) {

      showMessage(
        'The final assessment results could not be retrieved.',
        'error'
      );

      return;
    }

    state.assessmentResults.final = result;

    showScreen('results');

    if (
      window.Results &&
      typeof window.Results.render === 'function'
    ) {

      try {

        await window.Results.render(result);

      } catch (error) {

        showMessage(
          error.message ||
          'Unable to display the results.'
        );

      }

    } else {

      showMessage(
        'Your final assessment has been recorded. The results display is not available yet.',
        'warning'
      );

    }
  }

  // ==========================================================
  // GAME XP
  // ==========================================================

  function addGameXP() {

    /*
     * XP is not awarded locally.
     *
     * A permanent XP system requires backend persistence.
     * This compatibility method deliberately does not increase
     * the displayed XP value.
     */

    state.gameXP = 0;

    const xpElement = $('game-xp');

    if (xpElement) {
      xpElement.textContent = '0';
    }

    return state.gameXP;
  }

  // ==========================================================
  // MISSION COMPLETION TRACKING
  // ==========================================================

  function markMissionCompleted(missionId, result) {

    if (
      typeof missionId !== 'string' ||
      !missionId.trim()
    ) {
      throw new Error(
        'Invalid mission identifier.'
      );
    }

    if (!EXPECTED_MISSIONS.includes(missionId)) {
      throw new Error(
        'Unknown mission identifier.'
      );
    }

    if (state.completedMissions.includes(missionId)) {
      return false;
    }

    /*
     * This updates the current interface after a successful
     * mission submission. Permanent completion is restored
     * from the backend progress endpoint.
     */

    state.completedMissions.push(missionId);

    state.missionResults.push({
      missionId,
      result
    });

    return true;
  }

  // ==========================================================
  // LOGOUT
  // ==========================================================

  function logout() {

    const confirmed = window.confirm(
      'Are you sure you want to leave this session? Your completed records will remain stored.'
    );

    if (!confirmed) return;

    API.clearSession();

    state.currentScreen = 'registration';

    state.participantCode = null;
    state.participant = null;
    state.session = null;
    state.progress = null;
    state.startedAt = null;

    state.assessmentResults = {
      pre: null,
      post: null,
      final: null
    };

    state.missionResults = [];
    state.gameXP = 0;
    state.completedMissions = [];
    state.currentModuleIndex = 0;

    window.location.reload();
  }

  // ==========================================================
  // EVENT BINDING
  // ==========================================================

  function bindClickEvent(
    elementId,
    callback,
    bindingName
  ) {

    const target = $(elementId);

    if (!target) return;

    const flag = `app${bindingName}Bound`;

    if (target.dataset[flag] === 'true') {
      return;
    }

    target.addEventListener('click', callback);

    target.dataset[flag] = 'true';
  }

  function bindEvents() {

    bindClickEvent(
      'register-button',
      register,
      'Register'
    );

    bindClickEvent(
      'continue-training',
      continueToTraining,
      'Training'
    );

    bindClickEvent(
      'continue-missions',
      continueToMissions,
      'Missions'
    );

    bindClickEvent(
      'continue-posttest',
      continueToPostTest,
      'Posttest'
    );

    bindClickEvent(
      'continue-finalquiz',
      continueToFinalQuiz,
      'Finalquiz'
    );

    bindClickEvent(
      'logout-button',
      logout,
      'Logout'
    );
  }

  // ==========================================================
  // APPLICATION INITIALISATION
  // ==========================================================

  async function initialise() {

    if (initialisationInProgress) return;

    initialisationInProgress = true;

    bindEvents();

    try {

      const authenticated = await validateSession();

      if (authenticated) {

        state.startedAt = Date.now();

        showMessage(
          'Your existing participant session has been restored. Checking your recorded progress...',
          'success'
        );

        if (
          !window.Assessments ||
          typeof window.Assessments.start !== 'function'
        ) {
          throw new Error(
            'The assessment module could not be loaded.'
          );
        }

        await resumeParticipant();

      } else {

        showScreen('registration');

      }

    } catch (error) {

      showMessage(
        error.message ||
        'The application could not be initialised.',
        'error'
      );

      /*
       * Do not silently create a new participant session
       * when an existing session could not be restored.
       */

      if (!state.participantCode) {
        showScreen('registration');
      }

    } finally {

      initialisationInProgress = false;

    }
  }

  // ==========================================================
  // PUBLIC APPLICATION INTERFACE
  // ==========================================================

  return {

    state,

    $,

    showScreen,

    showMessage,

    clearMessage,

    refreshProgress,

    validateSession,

    continueToTraining,

    continueToMissions,

    continueToPostTest,

    continueToFinalQuiz,

    showResults,

    addGameXP,

    markMissionCompleted,

    logout,

    bindEvents,

    initialise

  };

})();

// ============================================================
// EXPOSE APPLICATION CONTROLLER
// ============================================================

window.App = App;

// ============================================================
// START APPLICATION
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  App.initialise();
});
