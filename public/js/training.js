
/*
 * ============================================================
 * HUMAN FIREWALL
 * Training Controller
 *
 * Handles:
 * - YouTube training videos
 * - Server-recorded video completion
 * - Server-validated checkpoint questions
 * - Training progress restoration
 * - Checkpoint retry handling
 * - Module progression
 *
 * XP is not awarded locally. It must be recorded by the
 * backend before it can be presented as permanently earned.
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

    videoEnded: false,
    videoCompleted: false,
    completionRequestSent: false,

    checkpointCompleted: false,
    checkpointAwaitingNext: false,

    checkpoints: [],
    currentCheckpointIndex: 0,

    submittingCheckpoint: false,
    moduleComplete: false,

    completedModules: new Set(),
    moduleProgress: new Map(),

    initialised: false,
    playerReady: false,
    playerLoading: false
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

    if (title) {
      title.textContent = state.currentModule.title;
    }

    if (description) {
      description.textContent = state.currentModule.description;
    }

    const counter = getElement(
      'module-counter',
      'training-module-counter'
    );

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

    if (progress) {
      progress.style.width = `${percentage}%`;
    }

    const progressText = getElement(
      'training-progress-text',
      'module-progress-text'
    );

    if (progressText) {
      progressText.textContent =
        `${completed} of ${MODULES.length} modules completed`;
    }
  }

  // ==========================================================
  // PROGRESS RESPONSE NORMALISATION
  // ==========================================================

  function getModuleRecords(response) {
    if (!response) return [];

    if (Array.isArray(response.modules)) {
      return response.modules;
    }

    if (
      response.progress &&
      Array.isArray(response.progress.modules)
    ) {
      return response.progress.modules;
    }

    if (
      response.data &&
      Array.isArray(response.data.modules)
    ) {
      return response.data.modules;
    }

    return [];
  }

  function getModuleId(record) {
    if (!record) return null;

    return record.moduleId ||
      record.module_id ||
      record.id ||
      null;
  }

  function getBoolean(record, names) {
    for (const name of names) {
      if (record[name] !== undefined && record[name] !== null) {
        return record[name] === true ||
          record[name] === 1 ||
          record[name] === 'true';
      }
    }

    return false;
  }

  function normaliseModuleProgress(record) {
    return {
      videoCompleted: getBoolean(record, [
        'videoCompleted',
        'video_completed'
      ]),

      checkpointCompleted: getBoolean(record, [
        'checkpointCompleted',
        'checkpoint_completed'
      ])
    };
  }

  async function restoreProgress() {
    state.completedModules.clear();
    state.moduleProgress.clear();

    if (!API || typeof API.getProgress !== 'function') {
      console.warn(
        '[Training] Progress endpoint is unavailable. Starting from the first module.'
      );

      return;
    }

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

    } catch (error) {
      console.error(
        '[Training] Unable to restore server progress:',
        error
      );

      throw new Error(
        'Your training progress could not be loaded. Please retry before continuing.'
      );
    }

    updateProgressDisplay();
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
        const waitForAPI = setInterval(() => {
          if (
            window.YT &&
            typeof window.YT.Player === 'function'
          ) {
            clearInterval(waitForAPI);
            resolve();
          }
        }, 250);

        setTimeout(() => {
          clearInterval(waitForAPI);

          if (
            !window.YT ||
            typeof window.YT.Player !== 'function'
          ) {
            reject(new Error('YouTube player API timed out.'));
          }
        }, 20000);

        return;
      }

      state.playerLoading = true;

      const previousCallback = window.onYouTubeIframeAPIReady;

      window.onYouTubeIframeAPIReady = () => {
        state.playerLoading = false;

        if (typeof previousCallback === 'function') {
          try {
            previousCallback();
          } catch (error) {
            console.error(error);
          }
        }

        resolve();
      };

      const existingScript = document.querySelector(
        'script[src="https://www.youtube.com/iframe_api"]'
      );

      if (!existingScript) {
        const script = document.createElement('script');

        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;

        script.onerror = () => {
          state.playerLoading = false;
          reject(new Error('Unable to load YouTube player API.'));
        };

        document.head.appendChild(script);
      }

      setTimeout(() => {
        if (
          !window.YT ||
          typeof window.YT.Player !== 'function'
        ) {
          state.playerLoading = false;
          reject(new Error('YouTube player API timed out.'));
        }
      }, 20000);
    });
  }

  // ==========================================================
  // VIDEO PLAYER
  // ==========================================================

  function createVideoFrame() {
    const container = getVideoContainer();

    if (!container) {
      throw new Error('The training video container was not found.');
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
        console.warn('[Training] Previous player cleanup failed.', error);
      }

      state.player = null;
    }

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

    state.completionRequestSent = true;

    const button = getElement(
      'video-continue',
      'continue-training',
      'training-continue'
    );

    setButtonState(button, true, 'RECORDING VIDEO COMPLETION...');

    try {
      await API.completeVideo(state.currentModule.id);

      state.videoCompleted = true;

      const currentProgress = state.moduleProgress.get(
        state.currentModule.id
      ) || {};

      currentProgress.videoCompleted = true;

      state.moduleProgress.set(
        state.currentModule.id,
        currentProgress
      );

      showMessage(
        'Video completed. Loading your checkpoint questions.',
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

    const container = getCheckpointContainer();

    if (container) {
      container.hidden = false;
      container.replaceChildren();
    }

    try {
      const response = await API.getCheckpoints(
        state.currentModule.id
      );

      const questions = Array.isArray(response)
        ? response
        : response && Array.isArray(response.questions)
          ? response.questions
          : [];

      if (!questions.length) {
        throw new Error(
          'No checkpoint questions were returned by the server.'
        );
      }

      state.checkpoints = questions;
      state.currentCheckpointIndex = 0;
      state.checkpointCompleted = false;
      state.checkpointAwaitingNext = false;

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

      const retryButton = getElement(
        'checkpoint-retry',
        'checkpoint-continue'
      );

      if (retryButton) {
        retryButton.hidden = false;
        retryButton.disabled = false;
        retryButton.textContent = 'RETRY CHECKPOINT LOADING';
      }
    }
  }

  // ==========================================================
  // CHECKPOINT DISPLAY
  // ==========================================================

  function getQuestionId(question) {
    return question.questionId ||
      question.question_id ||
      question.id ||
      null;
  }

  function getQuestionOptions(question) {
    if (Array.isArray(question.options)) {
      return question.options;
    }

    return [];
  }

  function getOptionValue(option, index) {
    if (option && typeof option === 'object') {
      return option.id ??
        option.value ??
        option.optionId ??
        option.option_id ??
        String(index);
    }

    return String(index);
  }

  function getOptionText(option) {
    if (option && typeof option === 'object') {
      return option.text ||
        option.label ||
        option.value ||
        '';
    }

    return String(option);
  }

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
      finishModule();
      return;
    }

    container.replaceChildren();
    container.hidden = false;

    const heading = document.createElement('h3');
    heading.textContent =
      `Checkpoint ${state.currentCheckpointIndex + 1} of ${state.checkpoints.length}`;

    const prompt = document.createElement('p');
    prompt.className = 'checkpoint-question';
    prompt.textContent = question.prompt || question.question || '';

    const optionsContainer = document.createElement('div');
    optionsContainer.className = 'checkpoint-options';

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

    optionsContainer.appendChild(form);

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
      optionsContainer,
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

    // The participant has already answered this question.
    // The next click advances to the next checkpoint.
    if (state.checkpointAwaitingNext) {
      state.currentCheckpointIndex += 1;
      state.checkpointAwaitingNext = false;

      if (
        state.currentCheckpointIndex >=
        state.checkpoints.length
      ) {
        if (state.checkpointCompleted) {
          await finishModule();
        } else {
          showMessage(
            'Complete all checkpoint questions before continuing.',
            'warning'
          );
        }

        return;
      }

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

    state.submittingCheckpoint = true;
    setButtonState(button, true, 'CHECKING ANSWER...');

    try {
      const response = await API.answerCheckpoint(
        state.currentModule.id,
        questionId,
        selected.value
      );

      const correct = response &&
        (
          response.correct === true ||
          response.isCorrect === true ||
          response.is_correct === true
        );

      const explanation = response &&
        (
          response.explanation ||
          response.feedback ||
          ''
        );

      const feedback = getElement(
        'checkpoint-answer-feedback'
      );

      if (feedback) {
        feedback.hidden = false;
        feedback.textContent = explanation ||
          (correct
            ? 'Correct answer.'
            : 'That answer is incorrect. Review the explanation and try again.');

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

        state.submittingCheckpoint = false;
        return;
      }

      const completed = response &&
        (
          response.checkpointCompleted === true ||
          response.checkpoint_completed === true
        );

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

      // Keep the final checkpoint transition explicit.
      if (
        state.currentCheckpointIndex ===
          state.checkpoints.length - 1 &&
        state.checkpointCompleted
      ) {
        setButtonState(
          button,
          false,
          'COMPLETE MODULE'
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
    if (
      !state.currentModule ||
      state.moduleComplete
    ) {
      return;
    }

    if (!state.videoCompleted || !state.checkpointCompleted) {
      showMessage(
        'This module cannot be completed until the video and both checkpoints are completed.',
        'warning'
      );
      return;
    }

    state.moduleComplete = true;

    state.completedModules.add(state.currentModule.id);

    updateProgressDisplay();

    const container = getCheckpointContainer();

    if (container) {
      container.replaceChildren();
      container.hidden = false;
    }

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

    const nextIndex = MODULES.findIndex(module =>
      !state.completedModules.has(module.id)
    );

    nextButton.textContent = nextIndex === -1
      ? 'CONTINUE TO MISSIONS'
      : 'NEXT TRAINING MODULE';

    nextButton.addEventListener('click', nextModule);

    completionPanel.append(heading, message, nextButton);
    container.appendChild(completionPanel);

    // Do not award client-only XP. XP must be persisted by
    // the backend before it is displayed as earned.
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

    state.submittingCheckpoint = false;
    state.moduleComplete = false;

    hideMessage();
    updateModuleHeading();

    const savedProgress = state.moduleProgress.get(
      state.currentModule.id
    ) || {};

    // A server-completed module should never be replayed
    // just because the participant refreshed the page.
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

    // If the video was completed but checkpoints were not,
    // resume directly at the checkpoint questions.
    if (savedProgress.videoCompleted) {
      state.videoCompleted = true;
      state.videoEnded = true;
      state.completionRequestSent = true;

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
