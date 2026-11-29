
/*
 * ============================================================
 * HUMAN FIREWALL
 * Training Controller
 *
 * Handles:
 * - YouTube training videos
 * - Server-recorded video completion
 * - Server-validated checkpoint questions
 * - Server-based progress restoration
 * - Checkpoint retry handling
 * - Module progression
 *
 * XP is not awarded locally. It must be persisted by the
 * backend before it can be displayed as earned.
 * ============================================================
 */

'use strict';

const Training = (() => {

  // ==========================================================
  // MODULE CONFIGURATION
  // ==========================================================

  const MODULES = [
    {
      id: 'password_security',
      title: 'Password Security',
      description: 'Learn how to protect accounts and credentials.',
      videoId: 'gJdylzi6lHw'
    },
    {
      id: 'phishing',
      title: 'Phishing Awareness',
      description: 'Learn how to recognise and report phishing attempts.',
      videoId: 'Kqj3f5uAgKE'
    },
    {
      id: 'data_handling',
      title: 'Safe Data Handling',
      description: 'Learn how to protect sensitive organisational information.',
      videoId: 'hsNRrEnB_aM'
    }
  ];

  // ==========================================================
  // STATE
  // ==========================================================

  const state = {
    currentModuleIndex: 0,
    currentModule: null,
    player: null,
    playerReady: false,
    playerLoading: false,

    videoEnded: false,
    videoCompleted: false,
    completionRequestSent: false,

    checkpointCompleted: false,
    checkpointAwaitingNext: false,
    checkpoints: [],
    currentCheckpointIndex: 0,
    correctCheckpointIds: new Set(),

    submittingCheckpoint: false,
    moduleComplete: false,

    completedModules: new Set(),
    moduleProgress: new Map(),

    initialised: false,
    restoringProgress: false
  };

  const $ = id => document.getElementById(id);

  function getElement(...ids) {
    for (const id of ids) {
      const element = $(id);
      if (element) return element;
    }

    return null;
  }

  // ==========================================================
  // RESPONSE HELPERS
  // ==========================================================

  function unwrapResponse(response) {
    if (
      response &&
      typeof response === 'object' &&
      response.data &&
      typeof response.data === 'object'
    ) {
      return response.data;
    }

    return response;
  }

  function isTrue(value) {
    return value === true ||
      value === 1 ||
      value === '1' ||
      value === 'true';
  }

  function getFirstDefined(object, keys) {
    if (!object) return undefined;

    for (const key of keys) {
      if (
        object[key] !== undefined &&
        object[key] !== null
      ) {
        return object[key];
      }
    }

    return undefined;
  }

  // ==========================================================
  // DOM HELPERS
  // ==========================================================

  function showMessage(message, type = 'info') {
    const feedback = getElement(
      'training-feedback',
      'video-feedback',
      'checkpoint-feedback'
    );

    if (!feedback) {
      console.log(`[Training] ${message}`);
      return;
    }

    feedback.textContent = message;
    feedback.className = `feedback ${type}`;
    feedback.hidden = false;
  }

  function hideMessage() {
    const feedback = getElement(
      'training-feedback',
      'video-feedback',
      'checkpoint-feedback'
    );

    if (feedback) {
      feedback.hidden = true;
      feedback.textContent = '';
    }
  }

  function setButtonState(button, disabled, text) {
    if (!button) return;

    button.disabled = disabled;

    if (text !== undefined) {
      button.textContent = text;
    }
  }

  function getVideoContainer() {
    return document.querySelector('.video-container') ||
      getElement('video-container');
  }

  function getCheckpointContainer() {
    return getElement(
      'checkpoint-container',
      'checkpoints-container',
      'training-checkpoints'
    );
  }

  function updateModuleHeading() {
    if (!state.currentModule) return;

    const title = getElement(
      'module-title',
      'training-module-title'
    );

    const description = getElement(
      'module-description',
      'training-module-description'
    );

    const counter = getElement(
      'module-counter',
      'training-module-counter'
    );

    if (title) {
      title.textContent = state.currentModule.title;
    }

    if (description) {
      description.textContent = state.currentModule.description;
    }

    if (counter) {
      counter.textContent =
        `MODULE ${state.currentModuleIndex + 1} / ${MODULES.length}`;
    }
  }

  function updateProgressDisplay() {
    const completed = state.completedModules.size;

    const percentage = Math.round(
      (completed / MODULES.length) * 100
    );

    const progress = getElement(
      'training-progress-fill',
      'module-progress-fill'
    );

    const progressText = getElement(
      'training-progress-text',
      'module-progress-text'
    );

    if (progress) {
      progress.style.width = `${percentage}%`;
    }

    if (progressText) {
      progressText.textContent =
        `${completed} of ${MODULES.length} modules completed`;
    }
  }

  // ==========================================================
  // SERVER PROGRESS NORMALISATION
  // ==========================================================

  function getModuleRecords(response) {
    const data = unwrapResponse(response);

    if (!data) return [];

    if (Array.isArray(data.modules)) {
      return data.modules;
    }

    if (
      data.progress &&
      Array.isArray(data.progress.modules)
    ) {
      return data.progress.modules;
    }

    if (
      data.data &&
      Array.isArray(data.data.modules)
    ) {
      return data.data.modules;
    }

    if (Array.isArray(data.moduleProgress)) {
      return data.moduleProgress;
    }

    if (Array.isArray(data.module_progress)) {
      return data.module_progress;
    }

    // Also support progress returned as an object keyed
    // by module ID.
    const keyedProgress =
      data.moduleProgress ||
      data.module_progress ||
      data.modules;

    if (
      keyedProgress &&
      typeof keyedProgress === 'object' &&
      !Array.isArray(keyedProgress)
    ) {
      return Object.entries(keyedProgress).map(
        ([moduleId, progress]) => ({
          moduleId,
          ...(progress || {})
        })
      );
    }

    return [];
  }

  function getModuleId(record) {
    return getFirstDefined(record, [
      'moduleId',
      'module_id',
      'id'
    ]) || null;
  }

  function normaliseModuleProgress(record) {
    return {
      videoCompleted: isTrue(getFirstDefined(record, [
        'videoCompleted',
        'video_completed'
      ])),

      checkpointCompleted: isTrue(getFirstDefined(record, [
        'checkpointCompleted',
        'checkpoint_completed'
      ]))
    };
  }

  async function restoreProgress() {
    if (
      typeof API === 'undefined' ||
      typeof API.getProgress !== 'function'
    ) {
      throw new Error(
        'The training progress API is unavailable. Please refresh and try again.'
      );
    }

    state.restoringProgress = true;
    state.completedModules.clear();
    state.moduleProgress.clear();

    try {
      const response = await API.getProgress();
      const records = getModuleRecords(response);

      records.forEach(record => {
        const moduleId = getModuleId(record);

        if (!moduleId) return;

        const progress = normaliseModuleProgress(record);

        state.moduleProgress.set(moduleId, progress);

        if (
          progress.videoCompleted &&
          progress.checkpointCompleted
        ) {
          state.completedModules.add(moduleId);
        }
      });

      updateProgressDisplay();

    } finally {
      state.restoringProgress = false;
    }
  }

  async function refreshModuleProgress(moduleId) {
    if (
      typeof API === 'undefined' ||
      typeof API.getProgress !== 'function'
    ) {
      return null;
    }

    const response = await API.getProgress();
    const records = getModuleRecords(response);

    const record = records.find(item =>
      getModuleId(item) === moduleId
    );

    if (!record) return null;

    const progress = normaliseModuleProgress(record);

    state.moduleProgress.set(moduleId, progress);

    if (
      progress.videoCompleted &&
      progress.checkpointCompleted
    ) {
      state.completedModules.add(moduleId);
    }

    updateProgressDisplay();

    return progress;
  }

  function findNextIncompleteModule() {
    return MODULES.findIndex(module =>
      !state.completedModules.has(module.id)
    );
  }

  // ==========================================================
  // YOUTUBE API
  // ==========================================================

  function loadYouTubeAPI() {
    return new Promise((resolve, reject) => {

      if (
        window.YT &&
        typeof window.YT.Player === 'function'
      ) {
        resolve();
        return;
      }

      if (state.playerLoading) {
        const started = Date.now();

        const waitForAPI = setInterval(() => {
          if (
            window.YT &&
            typeof window.YT.Player === 'function'
          ) {
            clearInterval(waitForAPI);
            resolve();
            return;
          }

          if (Date.now() - started >= 20000) {
            clearInterval(waitForAPI);
            reject(new Error('YouTube player API timed out.'));
          }
        }, 250);

        return;
      }

      state.playerLoading = true;

      const previousCallback =
        window.onYouTubeIframeAPIReady;

      let settled = false;

      const timeout = setTimeout(() => {
        if (settled) return;

        settled = true;
        state.playerLoading = false;

        reject(new Error('YouTube player API timed out.'));
      }, 20000);

      window.onYouTubeIframeAPIReady = () => {
        state.playerLoading = false;

        if (typeof previousCallback === 'function') {
          try {
            previousCallback();
          } catch (error) {
            console.error(error);
          }
        }

        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          resolve();
        }
      };

      let script = document.querySelector(
        'script[src*="youtube.com/iframe_api"]'
      );

      if (!script) {
        script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;

        script.onerror = () => {
          state.playerLoading = false;

          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            reject(
              new Error('Unable to load YouTube player API.')
            );
          }
        };

        document.head.appendChild(script);
      }
    });
  }

  // ==========================================================
  // VIDEO PLAYER
  // ==========================================================

  function createVideoFrame() {
    const container = getVideoContainer();

    if (!container) {
      throw new Error(
        'The training video container was not found in index.html.'
      );
    }

    container.replaceChildren();

    const playerElement = document.createElement('div');

    playerElement.id = 'training-video-player';
    playerElement.style.width = '100%';
    playerElement.style.minHeight = '390px';

    container.appendChild(playerElement);

    return playerElement;
  }

  async function createPlayer() {
    if (!state.currentModule) return;

    await loadYouTubeAPI();

    const container = getVideoContainer();

    if (!container) {
      throw new Error('The training video container was not found.');
    }

    if (state.player) {
      try {
        state.player.destroy();
      } catch (error) {
        console.warn(
          '[Training] Previous player cleanup failed.',
          error
        );
      }

      state.player = null;
    }

    state.playerReady = false;

    createVideoFrame();

    state.player = new YT.Player('training-video-player', {
      width: '100%',
      height: '390',
      videoId: state.currentModule.videoId,

      playerVars: {
        autoplay: 0,
        controls: 1,
        rel: 0,
        modestbranding: 1,
        playsinline: 1
      },

      events: {
        onReady: () => {
          state.playerReady = true;

          showMessage(
            'Video ready. Watch the complete video to unlock the checkpoint questions.',
            'info'
          );
        },

        onStateChange: event => {
          if (event.data === YT.PlayerState.ENDED) {
            handleVideoEnded();
          }
        },

        onError: event => {
          state.playerReady = false;

          const messages = {
            2: 'The video ID is invalid.',
            5: 'The video could not be played in the HTML5 player.',
            100: 'The requested video was not found.',
            101: 'The video owner does not allow embedded playback.',
            150: 'The video owner does not allow embedded playback.',
            153: 'The video could not be embedded because the request lacked valid client identification.'
          };

          showMessage(
            messages[event.data] ||
              'The video could not be loaded. Please try again.',
            'error'
          );
        }
      }
    });
  }

  // ==========================================================
  // VIDEO COMPLETION
  // ==========================================================

  async function handleVideoEnded() {
    if (!state.currentModule) return;

    state.videoEnded = true;

    if (state.videoCompleted) {
      await loadCheckpoints();
      return;
    }

    if (state.completionRequestSent) return;

    if (
      typeof API === 'undefined' ||
      typeof API.completeVideo !== 'function'
    ) {
      showMessage(
        'The video completion service is unavailable.',
        'error'
      );
      return;
    }

    state.completionRequestSent = true;

    const button = getElement(
      'video-continue',
      'continue-training',
      'training-continue'
    );

    setButtonState(
      button,
      true,
      'RECORDING VIDEO COMPLETION...'
    );

    try {
      await API.completeVideo(state.currentModule.id);

      state.videoCompleted = true;

      const progress = state.moduleProgress.get(
        state.currentModule.id
      ) || {};

      progress.videoCompleted = true;

      state.moduleProgress.set(
        state.currentModule.id,
        progress
      );

      showMessage(
        'Video completion recorded. Loading checkpoint questions.',
        'success'
      );

      await loadCheckpoints();

    } catch (error) {
      state.completionRequestSent = false;

      setButtonState(
        button,
        false,
        'RETRY VIDEO COMPLETION'
      );

      showMessage(
        error.message ||
          'Unable to record video completion. Please retry.',
        'error'
      );
    }
  }

  // ==========================================================
  // CHECKPOINT LOADING
  // ==========================================================

  async function loadCheckpoints() {
    if (!state.currentModule) return;

    if (!state.videoCompleted) {
      showMessage(
        'Complete the training video before attempting the checkpoints.',
        'warning'
      );
      return;
    }

    if (
      typeof API === 'undefined' ||
      typeof API.getCheckpoints !== 'function'
    ) {
      showMessage(
        'The checkpoint service is unavailable.',
        'error'
      );
      return;
    }

    const container = getCheckpointContainer();

    if (container) {
      container.hidden = false;
      container.replaceChildren();
    }

    try {
      const rawResponse = await API.getCheckpoints(
        state.currentModule.id
      );

      const response = unwrapResponse(rawResponse);

      const questions = Array.isArray(response)
        ? response
        : response && Array.isArray(response.questions)
          ? response.questions
          : [];

      if (!questions.length) {
        // The backend may return no questions if the module
        // has already been completed. Verify before proceeding.
        const progress = await refreshModuleProgress(
          state.currentModule.id
        );

        if (
          progress &&
          progress.videoCompleted &&
          progress.checkpointCompleted
        ) {
          state.videoCompleted = true;
          state.checkpointCompleted = true;
          await finishModule();
          return;
        }

        throw new Error(
          'No checkpoint questions were returned by the server.'
        );
      }

      state.checkpoints = questions;
      state.currentCheckpointIndex = 0;
      state.checkpointCompleted = false;
      state.checkpointAwaitingNext = false;
      state.correctCheckpointIds.clear();

      const videoContainer = getVideoContainer();

      if (videoContainer) {
        videoContainer.hidden = true;
      }

      renderCheckpoint();

    } catch (error) {
      showMessage(
        error.message ||
          'Unable to load checkpoint questions. Please retry.',
        'error'
      );

      if (container) {
        const retryButton = document.createElement('button');

        retryButton.type = 'button';
        retryButton.className = 'btn primary';
        retryButton.textContent = 'RETRY CHECKPOINT LOADING';

        retryButton.addEventListener('click', loadCheckpoints);

        container.appendChild(retryButton);
      }
    }
  }

  // ==========================================================
  // CHECKPOINT QUESTION HELPERS
  // ==========================================================

  function getQuestionId(question) {
    return getFirstDefined(question, [
      'questionId',
      'question_id',
      'id'
    ]) || null;
  }

  function getQuestionOptions(question) {
    return Array.isArray(question.options)
      ? question.options
      : [];
  }

  function getOptionValue(option, index) {
    if (option && typeof option === 'object') {
      return getFirstDefined(option, [
        'id',
        'value',
        'optionId',
        'option_id'
      ]) ?? String(index);
    }

    return String(index);
  }

  function getOptionText(option) {
    if (option && typeof option === 'object') {
      return getFirstDefined(option, [
        'text',
        'label',
        'value'
      ]) || '';
    }

    return String(option);
  }

  // ==========================================================
  // CHECKPOINT DISPLAY
  // ==========================================================

  function renderCheckpoint() {
    const container = getCheckpointContainer();

    if (!container) {
      showMessage(
        'The checkpoint container is missing from index.html.',
        'error'
      );
      return;
    }

    const question = state.checkpoints[
      state.currentCheckpointIndex
    ];

    if (!question) {
      if (state.checkpointCompleted) {
        finishModule();
      } else {
        showMessage(
          'The checkpoint questions are not complete.',
          'warning'
        );
      }

      return;
    }

    container.replaceChildren();
    container.hidden = false;

    const heading = document.createElement('h3');

    heading.textContent =
      `Checkpoint ${state.currentCheckpointIndex + 1} of ${state.checkpoints.length}`;

    const prompt = document.createElement('p');

    prompt.className = 'checkpoint-question';
    prompt.textContent =
      question.prompt || question.question || '';

    const form = document.createElement('form');

    form.id = 'checkpoint-answer-form';

    getQuestionOptions(question).forEach((option, index) => {
      const label = document.createElement('label');

      label.className = 'checkpoint-option';

      const input = document.createElement('input');

      input.type = 'radio';
      input.name = 'checkpoint-answer';
      input.value = getOptionValue(option, index);
      input.required = true;

      const text = document.createElement('span');

      text.textContent = getOptionText(option);

      label.append(input, text);
      form.appendChild(label);
    });

    const feedback = document.createElement('div');

    feedback.id = 'checkpoint-answer-feedback';
    feedback.className = 'feedback';
    feedback.hidden = true;

    const button = document.createElement('button');

    button.type = 'button';
    button.id = 'checkpoint-continue';
    button.className = 'btn primary';
    button.textContent = 'SUBMIT ANSWER';

    button.addEventListener('click', submitCheckpoint);

    container.append(
      heading,
      prompt,
      form,
      feedback,
      button
    );

    state.checkpointAwaitingNext = false;
    state.submittingCheckpoint = false;
  }

  // ==========================================================
  // CHECKPOINT SUBMISSION
  // ==========================================================

  async function submitCheckpoint() {
    if (
      state.submittingCheckpoint ||
      !state.currentModule ||
      !state.videoCompleted
    ) {
      return;
    }

    const button = getElement('checkpoint-continue');

    // Move forward only after a server-validated correct answer.
    if (state.checkpointAwaitingNext) {
      if (
        state.currentCheckpointIndex >=
        state.checkpoints.length - 1
      ) {
        if (state.checkpointCompleted) {
          await finishModule();
        } else {
          showMessage(
            'The server has not confirmed completion of both checkpoints. Please retry progress verification.',
            'warning'
          );
        }

        return;
      }

      state.currentCheckpointIndex += 1;
      state.checkpointAwaitingNext = false;

      renderCheckpoint();
      return;
    }

    const question = state.checkpoints[
      state.currentCheckpointIndex
    ];

    if (!question) return;

    const selected = document.querySelector(
      'input[name="checkpoint-answer"]:checked'
    );

    if (!selected) {
      showMessage(
        'Select an answer before continuing.',
        'warning'
      );
      return;
    }

    const questionId = getQuestionId(question);

    if (!questionId) {
      showMessage(
        'The checkpoint question ID is missing.',
        'error'
      );
      return;
    }

    if (
      typeof API === 'undefined' ||
      typeof API.answerCheckpoint !== 'function'
    ) {
      showMessage(
        'The checkpoint submission service is unavailable.',
        'error'
      );
      return;
    }

    state.submittingCheckpoint = true;

    setButtonState(
      button,
      true,
      'CHECKING ANSWER...'
    );

    try {
      const rawResponse = await API.answerCheckpoint(
        state.currentModule.id,
        questionId,
        selected.value
      );

      const response = unwrapResponse(rawResponse);

      const correct = isTrue(getFirstDefined(response, [
        'correct',
        'isCorrect',
        'is_correct'
      ]));

      const explanation = getFirstDefined(response, [
        'explanation',
        'feedback'
      ]) || '';

      const feedback = getElement(
        'checkpoint-answer-feedback'
      );

      if (feedback) {
        feedback.hidden = false;

        feedback.textContent = explanation ||
          (
            correct
              ? 'Correct answer.'
              : 'That answer is incorrect. Review the explanation and try again.'
          );

        feedback.className = correct
          ? 'feedback success'
          : 'feedback error';
      }

      if (!correct) {
        setButtonState(
          button,
          false,
          'TRY AGAIN'
        );

        return;
      }

      // Track unique questions answered correctly.
      state.correctCheckpointIds.add(String(questionId));

      // First use the explicit completion status returned
      // by the checkpoint endpoint.
      let completed = isTrue(getFirstDefined(response, [
        'checkpointCompleted',
        'checkpoint_completed'
      ]));

      // If the endpoint does not return that property,
      // verify using the backend's progress endpoint.
      if (!completed) {
        try {
          const progress = await refreshModuleProgress(
            state.currentModule.id
          );

          completed = Boolean(
            progress &&
            progress.videoCompleted &&
            progress.checkpointCompleted
          );
        } catch (progressError) {
          console.warn(
            '[Training] Progress verification failed:',
            progressError
          );
        }
      }

      // The backend validates each answer. The checkpoint
      // set contains unique question IDs, so two distinct
      // correct questions satisfy the two-question checkpoint.
      if (
        state.correctCheckpointIds.size >=
        state.checkpoints.length
      ) {
        completed = true;
      }

      if (completed) {
        state.checkpointCompleted = true;

        const progress = state.moduleProgress.get(
          state.currentModule.id
        ) || {};

        progress.videoCompleted = true;
        progress.checkpointCompleted = true;

        state.moduleProgress.set(
          state.currentModule.id,
          progress
        );
      }

      state.checkpointAwaitingNext = true;

      const isLastQuestion =
        state.currentCheckpointIndex ===
        state.checkpoints.length - 1;

      if (isLastQuestion && state.checkpointCompleted) {
        setButtonState(
          button,
          false,
          'COMPLETE MODULE'
        );
      } else if (isLastQuestion) {
        setButtonState(
          button,
          false,
          'VERIFY COMPLETION'
        );
      } else {
        setButtonState(
          button,
          false,
          'NEXT QUESTION'
        );
      }

    } catch (error) {
      setButtonState(
        button,
        false,
        'RETRY SUBMISSION'
      );

      showMessage(
        error.message ||
          'Unable to submit your answer. Please retry.',
        'error'
      );

    } finally {
      state.submittingCheckpoint = false;
    }
  }

  // ==========================================================
  // MODULE COMPLETION
  // ==========================================================

  async function finishModule() {
    if (!state.currentModule || state.moduleComplete) {
      return;
    }

    if (
      !state.videoCompleted ||
      !state.checkpointCompleted
    ) {
      showMessage(
        'This module cannot be completed until the video and both checkpoints are completed.',
        'warning'
      );
      return;
    }

    state.moduleComplete = true;

    state.completedModules.add(state.currentModule.id);

    const progress = state.moduleProgress.get(
      state.currentModule.id
    ) || {};

    progress.videoCompleted = true;
    progress.checkpointCompleted = true;

    state.moduleProgress.set(
      state.currentModule.id,
      progress
    );

    updateProgressDisplay();

    const container = getCheckpointContainer();

    if (!container) {
      showMessage(
        'Module completed, but the completion panel could not be displayed.',
        'success'
      );
      return;
    }

    container.replaceChildren();
    container.hidden = false;

    const completionPanel = document.createElement('div');

    completionPanel.className = 'feedback success';

    const heading = document.createElement('h3');

    heading.textContent = 'MODULE COMPLETED';

    const message = document.createElement('p');

    message.textContent =
      `${state.currentModule.title} has been completed successfully.`;

    const nextButton = document.createElement('button');

    nextButton.type = 'button';
    nextButton.className = 'btn primary';
    nextButton.id = 'next-training-module';

    nextButton.textContent =
      findNextIncompleteModule() === -1
        ? 'CONTINUE TO MISSIONS'
        : 'NEXT TRAINING MODULE';

    nextButton.addEventListener('click', nextModule);

    completionPanel.append(
      heading,
      message,
      nextButton
    );

    container.appendChild(completionPanel);

    showMessage(
      'Your module completion has been recorded.',
      'success'
    );
  }

  // ==========================================================
  // MODULE NAVIGATION
  // ==========================================================

  async function openModule(index) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= MODULES.length
    ) {
      return;
    }

    state.currentModuleIndex = index;
    state.currentModule = MODULES[index];

    state.videoEnded = false;
    state.videoCompleted = false;
    state.completionRequestSent = false;

    state.checkpointCompleted = false;
    state.checkpointAwaitingNext = false;

    state.checkpoints = [];
    state.currentCheckpointIndex = 0;
    state.correctCheckpointIds.clear();

    state.submittingCheckpoint = false;
    state.moduleComplete = false;

    hideMessage();
    updateModuleHeading();

    const savedProgress = state.moduleProgress.get(
      state.currentModule.id
    ) || {};

    // Fully completed modules are restored without replay.
    if (
      savedProgress.videoCompleted &&
      savedProgress.checkpointCompleted
    ) {
      state.videoCompleted = true;
      state.videoEnded = true;
      state.checkpointCompleted = true;

      await finishModule();
      return;
    }

    // Resume at checkpoints if the video was already recorded.
    if (savedProgress.videoCompleted) {
      state.videoCompleted = true;
      state.videoEnded = true;
      state.completionRequestSent = true;

      const videoContainer = getVideoContainer();

      if (videoContainer) {
        videoContainer.hidden = true;
      }

      await loadCheckpoints();
      return;
    }

    const videoContainer = getVideoContainer();

    if (videoContainer) {
      videoContainer.hidden = false;
    }

    const checkpointContainer = getCheckpointContainer();

    if (checkpointContainer) {
      checkpointContainer.replaceChildren();
      checkpointContainer.hidden = true;
    }

    const videoButton = getElement(
      'video-continue',
      'continue-training',
      'training-continue'
    );

    if (videoButton) {
      videoButton.disabled = false;
      videoButton.textContent = 'CONTINUE';
    }

    try {
      await createPlayer();
    } catch (error) {
      showMessage(
        error.message ||
          'Unable to initialise the training video.',
        'error'
      );
    }
  }

  async function nextModule() {
    const nextIndex = findNextIncompleteModule();

    if (nextIndex === -1) {
      if (
        window.App &&
        typeof window.App.continueToMissions === 'function'
      ) {
        window.App.continueToMissions();
      }

      return;
    }

    await openModule(nextIndex);
  }

  // ==========================================================
  // VIDEO BUTTON
  // ==========================================================

  async function handleVideoButton() {
    if (!state.currentModule) return;

    if (state.moduleComplete) {
      await nextModule();
      return;
    }

    if (state.videoEnded && !state.videoCompleted) {
      await handleVideoEnded();
      return;
    }

    if (state.videoCompleted) {
      await loadCheckpoints();
      return;
    }

    if (
      state.player &&
      typeof state.player.playVideo === 'function'
    ) {
      state.player.playVideo();
      return;
    }

    showMessage(
      'Load the training video before continuing.',
      'warning'
    );
  }

  // ==========================================================
  // EVENT BINDING
  // ==========================================================

  function bindEvents() {
    const videoButton = getElement(
      'video-continue',
      'continue-training',
      'training-continue'
    );

    if (
      videoButton &&
      !videoButton.dataset.trainingBound
    ) {
      videoButton.dataset.trainingBound = 'true';

      videoButton.addEventListener(
        'click',
        handleVideoButton
      );
    }
  }

  // ==========================================================
  // INITIALISATION
  // ==========================================================

  async function initialise() {
    if (state.initialised) return;

    state.initialised = true;

    bindEvents();

    try {
      await restoreProgress();

      const nextIndex = findNextIncompleteModule();

      if (nextIndex === -1) {
        updateProgressDisplay();

        if (
          window.App &&
          typeof window.App.continueToMissions === 'function'
        ) {
          window.App.continueToMissions();
        }

        return;
      }

      await openModule(nextIndex);

    } catch (error) {
      state.initialised = false;

      showMessage(
        error.message ||
          'Unable to restore training progress. Please refresh and retry.',
        'error'
      );
    }
  }

  // ==========================================================
  // PUBLIC INTERFACE
  // ==========================================================

  return {
    initialise,
    bindEvents,
    openModule,
    nextModule,
    getModules: () => MODULES.slice()
  };

})();

window.Training = Training;
