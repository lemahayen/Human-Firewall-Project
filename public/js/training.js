
/*
 * ============================================================
 * HUMAN FIREWALL - CyT-AL3
 * Training Controller
 *
 * Handles:
 * - YouTube training videos
 * - Server-recorded video completion
 * - Server-validated checkpoint questions
 * - Server-confirmed module completion
 * - Progress restoration
 * - Checkpoint retry handling
 * - Module progression
 *
 * IMPORTANT:
 * Module completion is confirmed by the backend.
 * Browser-side answers alone never complete a module.
 * ============================================================
 */

'use strict';

const Training = (() => {

  // ==========================================================
  // MODULE DEFINITIONS
  // ==========================================================

  const MODULES = [
    {
      id: 'password_security',
      title: 'Password Security',
      description: 'Learn how to protect accounts and credentials.',
      videoId: 'gJdylzi6lHw',
      learningPoints: [
        'Use long, unique passwords for different accounts.',
        'Use a trusted password manager to manage credentials.',
        'Enable multi-factor authentication wherever possible.',
        'Never share passwords or approve unexpected MFA requests.',
        'Change compromised credentials immediately.'
      ]
    },
    {
      id: 'phishing',
      title: 'Phishing Awareness',
      description: 'Recognise suspicious messages, links and requests.',
      videoId: 'Kqj3f5uAgKE',
      learningPoints: [
        'Check the sender and the complete email address.',
        'Inspect links before opening them.',
        'Be cautious of urgent or unexpected requests.',
        'Never disclose credentials through suspicious links.',
        'Report suspected phishing through approved channels.'
      ]
    },
    {
      id: 'data_handling',
      title: 'Safe Data Handling',
      description: 'Protect confidential information and business data.',
      videoId: 'hsNRrEnB_aM',
      learningPoints: [
        'Classify information according to its sensitivity.',
        'Share confidential data only with authorised recipients.',
        'Use approved storage and transfer services.',
        'Verify recipients before sending sensitive information.',
        'Report accidental disclosure or suspected data loss.'
      ]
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
    videoEnded: false,
    videoCompleted: false,

    checkpoints: [],
    checkpointIndex: 0,
    correctCheckpointIds: new Set(),

    checkpointCompleted: false,
    moduleComplete: false,

    completedModules: new Set(),
    moduleProgress: [],

    initialised: false,
    initialising: false,
    restoringProgress: false,
    submittingCheckpoint: false,
    verifyingCompletion: false,

    playerGeneration: 0
  };

  // ==========================================================
  // GENERAL HELPERS
  // ==========================================================

  function getElement(...selectors) {
    for (const selector of selectors) {
      const element = document.querySelector(selector);

      if (element) {
        return element;
      }
    }

    return null;
  }

  function getApi() {
    return window.API || window.api || null;
  }

  function getApp() {
    return window.App || null;
  }

  function showMessage(message, type = 'info') {
    const element = getElement(
      '#training-feedback',
      '#video-feedback',
      '#checkpoint-feedback',
      '#training-checkpoint-feedback'
    );

    if (!element) {
      console.log('[Training]', message);
      return;
    }

    element.textContent = message;
    element.hidden = false;
    element.style.display = 'block';
    element.dataset.type = type;
    element.className = `training-feedback ${type}`;
  }

  function clearMessage() {
    const elements = document.querySelectorAll(
      '#training-feedback, ' +
      '#video-feedback, ' +
      '#checkpoint-feedback, ' +
      '#training-checkpoint-feedback'
    );

    elements.forEach(element => {
      element.textContent = '';
      element.hidden = true;
      element.style.display = 'none';
    });
  }

  function setButton(button, text, disabled = false) {
    if (!button) return;

    button.textContent = text;
    button.disabled = disabled;
  }

  function normaliseBoolean(value) {
    return value === true ||
      value === 1 ||
      value === 'true';
  }

  function getProgressModules(progress) {
    if (!progress) return [];

    if (Array.isArray(progress.modules)) {
      return progress.modules;
    }

    if (
      progress.modules &&
      typeof progress.modules === 'object'
    ) {
      return Object.entries(progress.modules).map(
        ([moduleId, record]) => ({
          module_id: moduleId,
          ...record
        })
      );
    }

    return [];
  }

  function findModuleProgress(moduleId, records) {
    return records.find(record => {
      return (
        record.module_id === moduleId ||
        record.moduleId === moduleId ||
        record.id === moduleId
      );
    }) || null;
  }

  // ==========================================================
  // DOM ELEMENTS
  // ==========================================================

  function getVideoContainer() {
    return getElement(
      '.video-container',
      '#video-container',
      '#training-video-container'
    );
  }

  function getCheckpointContainer() {
    return getElement(
      '#training-checkpoint',
      '#training-checkpoints',
      '#checkpoint-container',
      '#checkpoints-container',
      '#training-checkpoint-container'
    );
  }

  function getTrainingButton() {
    return getElement(
      '#training-complete-button',
      '#video-continue',
      '#continue-training',
      '#training-continue'
    );
  }

  function getCheckpointFeedback() {
    return getElement(
      '#training-checkpoint-feedback',
      '#checkpoint-feedback',
      '#training-feedback'
    );
  }

  // ==========================================================
  // MODULE DISPLAY
  // ==========================================================

  function updateModuleHeading() {
    const module = state.currentModule;

    if (!module) return;

    const number = getElement(
      '#training-module-number',
      '#module-counter',
      '#training-module-counter'
    );

    const title = getElement(
      '#training-module-title',
      '#module-title'
    );

    const description = getElement(
      '#training-module-description',
      '#module-description'
    );

    const transcript = getElement(
      '#training-transcript'
    );

    if (number) {
      number.textContent =
        `MODULE ${String(state.currentModuleIndex + 1).padStart(2, '0')} / ${MODULES.length}`;
    }

    if (title) {
      title.textContent = module.title;
    }

    if (description) {
      description.textContent = module.description;
    }

    if (transcript) {
      transcript.replaceChildren();

      const heading = document.createElement('p');
      heading.textContent = 'Key learning points';
      transcript.appendChild(heading);

      const list = document.createElement('ul');

      module.learningPoints.forEach(point => {
        const item = document.createElement('li');
        item.textContent = point;
        list.appendChild(item);
      });

      transcript.appendChild(list);
    }
  }

  function updateProgressDisplay() {
    const completed = state.completedModules.size;
    const total = MODULES.length;
    const percentage = Math.round((completed / total) * 100);

    const progressBar = getElement(
      '#training-progress-fill',
      '#module-progress-fill',
      '#training-module-progress'
    );

    const progressText = getElement(
      '#training-progress-text',
      '#module-progress-text'
    );

    const completedText = getElement(
      '#completed-modules',
      '#completed-modules-count'
    );

    if (progressBar) {
      progressBar.style.width = `${percentage}%`;

      if (progressBar.tagName === 'PROGRESS') {
        progressBar.value = percentage;
      }
    }

    if (progressText) {
      progressText.textContent =
        `${completed} of ${total} modules completed`;
    }

    if (completedText) {
      completedText.textContent = `${completed} / ${total}`;
    }
  }

  // ==========================================================
  // SERVER PROGRESS
  // ==========================================================

  async function fetchServerProgress() {
    const api = getApi();

    if (!api || typeof api.getProgress !== 'function') {
      throw new Error(
        'The progress API is unavailable. Check api.js.'
      );
    }

    return await api.getProgress();
  }

  function applyServerProgress(progress) {
    const records = getProgressModules(progress);

    state.moduleProgress = records;
    state.completedModules.clear();

    MODULES.forEach(module => {
      const record = findModuleProgress(
        module.id,
        records
      );

      if (!record) return;

      const videoDone = normaliseBoolean(
        record.video_completed ??
        record.videoCompleted
      );

      const checkpointsDone = normaliseBoolean(
        record.checkpoint_completed ??
        record.checkpointCompleted
      );

      if (videoDone && checkpointsDone) {
        state.completedModules.add(module.id);
      }
    });

    updateProgressDisplay();

    return records;
  }

  async function restoreProgress() {
    state.restoringProgress = true;

    try {
      const progress = await fetchServerProgress();
      applyServerProgress(progress);
      return true;
    } finally {
      state.restoringProgress = false;
    }
  }

  async function getCurrentModuleProgress() {
    const progress = await fetchServerProgress();
    const records = applyServerProgress(progress);

    return findModuleProgress(
      state.currentModule.id,
      records
    );
  }

  // ==========================================================
  // VIDEO PLAYER
  // ==========================================================

  function loadYouTubeAPI() {
    if (window.YT && window.YT.Player) {
      return Promise.resolve();
    }

    if (window.trainingYouTubePromise) {
      return window.trainingYouTubePromise;
    }

    window.trainingYouTubePromise = new Promise(
      (resolve, reject) => {

        const previousCallback =
          window.onYouTubeIframeAPIReady;

        const timeout = setTimeout(() => {
          reject(
            new Error('YouTube player API timed out.')
          );
        }, 20000);

        window.onYouTubeIframeAPIReady = () => {
          clearTimeout(timeout);

          if (typeof previousCallback === 'function') {
            try {
              previousCallback();
            } catch (error) {
              console.warn(
                'Previous YouTube callback failed.',
                error
              );
            }
          }

          resolve();
        };

        const existingScript = document.querySelector(
          'script[src*="youtube.com/iframe_api"]'
        );

        if (!existingScript) {
          const script = document.createElement('script');

          script.src =
            'https://www.youtube.com/iframe_api';

          script.async = true;

          script.onerror = () => {
            clearTimeout(timeout);
            reject(
              new Error('Unable to load YouTube player API.')
            );
          };

          document.head.appendChild(script);
        }
      }
    );

    return window.trainingYouTubePromise;
  }

  function createVideoFrame() {
    const container = getVideoContainer();

    if (!container) {
      throw new Error(
        'The video container was not found in index.html.'
      );
    }

    container.style.display = 'block';

    container.replaceChildren();

    const playerElement = document.createElement('div');
    playerElement.id = 'training-video-player';

    container.appendChild(playerElement);

    return playerElement;
  }

  async function createPlayer() {
    const generation = ++state.playerGeneration;

    if (state.player) {
      try {
        state.player.destroy();
      } catch (error) {
        console.warn('Unable to destroy previous player.', error);
      }

      state.player = null;
    }

    state.playerReady = false;
    state.videoEnded = false;

    const module = state.currentModule;

    if (!module) return;

    await loadYouTubeAPI();

    if (generation !== state.playerGeneration) return;

    const playerElement = createVideoFrame();

    state.player = new window.YT.Player(
      playerElement.id,
      {
        videoId: module.videoId,

        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1
        },

        events: {
          onReady: () => {
            if (generation !== state.playerGeneration) return;

            state.playerReady = true;

            const button = getTrainingButton();

            setButton(
              button,
              'WATCH VIDEO',
              false
            );

            clearMessage();
          },

          onStateChange: event => {
            if (generation !== state.playerGeneration) return;

            if (
              event.data === window.YT.PlayerState.ENDED
            ) {
              handleVideoEnded();
            }
          },

          onError: event => {
            if (generation !== state.playerGeneration) return;

            showMessage(
              `The training video could not be played. YouTube error: ${event.data}. Check whether the video permits embedding.`,
              'error'
            );
          }
        }
      }
    );
  }

  async function handleVideoEnded() {
    if (state.videoEnded || state.videoCompleted) {
      return;
    }

    state.videoEnded = true;

    const button = getTrainingButton();

    setButton(button, 'RECORDING VIDEO COMPLETION...', true);

    showMessage(
      'Video finished. Recording your training progress...',
      'info'
    );

    try {
      const api = getApi();

      if (!api || typeof api.completeVideo !== 'function') {
        throw new Error(
          'The video completion API is unavailable.'
        );
      }

      const response = await api.completeVideo(
        state.currentModule.id
      );

      if (
        response &&
        (
          response.ok === false ||
          response.success === false
        )
      ) {
        throw new Error(
          response.message ||
          'The server did not accept video completion.'
        );
      }

      const record = await getCurrentModuleProgress();

      if (!record || !normaliseBoolean(
        record.video_completed ??
        record.videoCompleted
      )) {
        throw new Error(
          'The server has not confirmed video completion. Please retry.'
        );
      }

      state.videoCompleted = true;

      showMessage(
        'Video completion confirmed. Complete the checkpoint questions to finish this module.',
        'success'
      );

      await loadCheckpoints();

    } catch (error) {
      console.error(
        '[Training] Video completion failed:',
        error
      );

      setButton(
        button,
        'RETRY VIDEO COMPLETION',
        false
      );

      showMessage(
        error.message ||
        'Unable to record video completion. Please try again.',
        'error'
      );
    }
  }

  // ==========================================================
  // CHECKPOINT LOADING
  // ==========================================================

  async function loadCheckpoints() {
    const api = getApi();

    if (!api || typeof api.getCheckpoints !== 'function') {
      throw new Error(
        'The checkpoint API is unavailable. Check api.js.'
      );
    }

    const container = getCheckpointContainer();

    if (!container) {
      throw new Error(
        'The checkpoint container was not found in index.html.'
      );
    }

    const videoContainer = getVideoContainer();

    if (videoContainer) {
      videoContainer.style.display = 'none';
    }

    const button = getTrainingButton();

    if (button) {
      button.style.display = 'none';
    }

    container.style.display = 'block';
    container.hidden = false;

    const response = await api.getCheckpoints(
      state.currentModule.id
    );

    const questions = Array.isArray(response)
      ? response
      : (
        response.questions ||
        response.checkpoints ||
        []
      );

    if (!questions.length) {
      await verifyModuleCompletion();

      if (!state.moduleComplete) {
        showMessage(
          'No checkpoint questions were returned. The module remains incomplete until the server confirms checkpoint completion.',
          'error'
        );
      }

      return;
    }

    state.checkpoints = questions;
    state.checkpointIndex = 0;
    state.correctCheckpointIds.clear();

    renderCheckpoint();
  }

  // ==========================================================
  // CHECKPOINT DISPLAY
  // ==========================================================

  function renderCheckpoint() {
    const container = getCheckpointContainer();

    if (!container) return;

    const question = state.checkpoints[
      state.checkpointIndex
    ];

    if (!question) return;

    container.replaceChildren();

    const wrapper = document.createElement('div');
    wrapper.className = 'training-checkpoint-content';

    const heading = document.createElement('h3');
    heading.textContent =
      `Checkpoint ${state.checkpointIndex + 1} / ${state.checkpoints.length}`;

    const prompt = document.createElement('p');
    prompt.textContent =
      question.prompt ||
      question.question ||
      question.text ||
      'Select the correct answer.';

    const optionsContainer = document.createElement('div');
    optionsContainer.id = 'training-checkpoint-options';

    const options = question.options || [];

    options.forEach(option => {
      const label = document.createElement('label');
      label.className = 'checkpoint-option';

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'training-checkpoint-answer';
      radio.value = option.id ?? option.value ?? option.optionId;

      const text = document.createElement('span');
      text.textContent =
        option.text ??
        option.label ??
        option.value ??
        '';

      label.appendChild(radio);
      label.appendChild(text);

      optionsContainer.appendChild(label);
    });

    const feedback = document.createElement('div');
    feedback.id = 'training-checkpoint-feedback';
    feedback.className = 'training-feedback';
    feedback.hidden = true;

    const continueButton = document.createElement('button');
    continueButton.type = 'button';
    continueButton.id = 'training-checkpoint-continue';
    continueButton.textContent = 'SUBMIT ANSWER';

    continueButton.addEventListener(
      'click',
      submitCheckpoint
    );

    wrapper.appendChild(heading);
    wrapper.appendChild(prompt);
    wrapper.appendChild(optionsContainer);
    wrapper.appendChild(feedback);
    wrapper.appendChild(continueButton);

    container.appendChild(wrapper);

    clearMessage();
  }

  // ==========================================================
  // CHECKPOINT SUBMISSION
  // ==========================================================

  async function submitCheckpoint() {
    if (state.submittingCheckpoint) return;

    const question = state.checkpoints[
      state.checkpointIndex
    ];

    if (!question) return;

    const selected = document.querySelector(
      'input[name="training-checkpoint-answer"]:checked'
    );

    if (!selected) {
      showMessage(
        'Please select an answer before continuing.',
        'warning'
      );
      return;
    }

    const api = getApi();

    if (!api || typeof api.answerCheckpoint !== 'function') {
      showMessage(
        'The checkpoint submission API is unavailable.',
        'error'
      );
      return;
    }

    state.submittingCheckpoint = true;

    const button = getElement(
      '#training-checkpoint-continue'
    );

    setButton(button, 'CHECKING ANSWER...', true);

    try {
      const questionId =
        question.questionId ??
        question.question_id ??
        question.id;

      const response = await api.answerCheckpoint(
        state.currentModule.id,
        questionId,
        selected.value
      );

      const correct = normaliseBoolean(
        response.correct ??
        response.isCorrect ??
        response.is_correct
      );

      const feedback = getCheckpointFeedback();

      if (feedback) {
        feedback.textContent =
          response.explanation ||
          response.feedback ||
          (
            correct
              ? 'Correct answer.'
              : 'That answer is incorrect. Please try again.'
          );

        feedback.hidden = false;
        feedback.style.display = 'block';
      }

      if (!correct) {
        setButton(button, 'TRY AGAIN', false);

        showMessage(
          response.explanation ||
          response.feedback ||
          'Incorrect answer. Review the explanation and try again.',
          'error'
        );

        return;
      }

      state.correctCheckpointIds.add(String(questionId));

      showMessage(
        response.explanation ||
        response.feedback ||
        'Correct answer.',
        'success'
      );

      if (
        state.checkpointIndex <
        state.checkpoints.length - 1
      ) {
        state.checkpointIndex++;

        setTimeout(() => {
          renderCheckpoint();
        }, 600);

        return;
      }

      // All displayed questions have been answered.
      // This is NOT sufficient to complete the module.
      // The backend must confirm checkpoint completion.

      setButton(
        button,
        'VERIFY COMPLETION',
        false
      );

      button.onclick = verifyModuleCompletion;

      showMessage(
        'All checkpoint answers have been submitted. Verify your completion with the server.',
        'info'
      );

      await verifyModuleCompletion();

    } catch (error) {
      console.error(
        '[Training] Checkpoint submission failed:',
        error
      );

      setButton(button, 'RETRY SUBMISSION', false);

      showMessage(
        error.message ||
        'Unable to submit your answer. Please try again.',
        'error'
      );

    } finally {
      state.submittingCheckpoint = false;
    }
  }

  // ==========================================================
  // SERVER COMPLETION VERIFICATION
  // ==========================================================

  async function verifyModuleCompletion() {
    if (state.verifyingCompletion) return;

    state.verifyingCompletion = true;

    const button = getElement(
      '#training-checkpoint-continue'
    );

    setButton(
      button,
      'VERIFYING WITH SERVER...',
      true
    );

    try {
      const record = await getCurrentModuleProgress();

      if (!record) {
        throw new Error(
          'The server has not returned progress for this module.'
        );
      }

      state.videoCompleted = normaliseBoolean(
        record.video_completed ??
        record.videoCompleted
      );

      state.checkpointCompleted = normaliseBoolean(
        record.checkpoint_completed ??
        record.checkpointCompleted
      );

      if (
        state.videoCompleted &&
        state.checkpointCompleted
      ) {
        finishModule();
        return;
      }

      setButton(
        button,
        'VERIFY COMPLETION',
        false
      );

      if (!state.videoCompleted) {
        showMessage(
          'The server has not confirmed video completion. Please retry the video completion step.',
          'warning'
        );
      } else {
        showMessage(
          'Your answers were received, but the server has not yet confirmed checkpoint completion. Please try verification again.',
          'warning'
        );
      }

    } catch (error) {
      console.error(
        '[Training] Completion verification failed:',
        error
      );

      setButton(
        button,
        'RETRY VERIFICATION',
        false
      );

      showMessage(
        error.message ||
        'Unable to verify module completion. Please retry.',
        'error'
      );

    } finally {
      state.verifyingCompletion = false;
    }
  }

  // ==========================================================
  // MODULE COMPLETION
  // ==========================================================

  function finishModule() {
    if (
      !state.videoCompleted ||
      !state.checkpointCompleted
    ) {
      showMessage(
        'The module cannot be completed until the server confirms both video and checkpoint completion.',
        'error'
      );

      return;
    }

    const module = state.currentModule;

    if (!module) return;

    state.moduleComplete = true;

    state.completedModules.add(module.id);

    updateProgressDisplay();

    const container = getCheckpointContainer();

    if (container) {
      container.replaceChildren();

      container.style.display = 'block';
      container.hidden = false;

      const heading = document.createElement('h3');
      heading.textContent = 'MODULE COMPLETED';

      const message = document.createElement('p');
      message.textContent =
        `${module.title} has been successfully completed and confirmed by the server.`;

      const nextButton = document.createElement('button');
      nextButton.type = 'button';
      nextButton.textContent =
        state.completedModules.size === MODULES.length
          ? 'CONTINUE TO MISSIONS'
          : 'NEXT MODULE';

      nextButton.addEventListener(
        'click',
        nextModule
      );

      container.appendChild(heading);
      container.appendChild(message);
      container.appendChild(nextButton);
    }

    const videoContainer = getVideoContainer();

    if (videoContainer) {
      videoContainer.style.display = 'none';
    }

    const button = getTrainingButton();

    if (button) {
      button.style.display = 'none';
    }

    showMessage(
      `${module.title} completed successfully.`,
      'success'
    );
  }

  // ==========================================================
  // MODULE NAVIGATION
  // ==========================================================

  async function openModule(index) {
    if (
      index < 0 ||
      index >= MODULES.length
    ) {
      return;
    }

    state.currentModuleIndex = index;
    state.currentModule = MODULES[index];

    state.videoEnded = false;
    state.videoCompleted = false;
    state.checkpointCompleted = false;
    state.moduleComplete = false;

    state.checkpoints = [];
    state.checkpointIndex = 0;
    state.correctCheckpointIds.clear();

    clearMessage();

    updateModuleHeading();

    const checkpointContainer = getCheckpointContainer();

    if (checkpointContainer) {
      checkpointContainer.replaceChildren();
      checkpointContainer.style.display = 'none';
      checkpointContainer.hidden = true;
    }

    const button = getTrainingButton();

    if (button) {
      button.style.display = '';
      setButton(button, 'LOADING MODULE...', true);
    }

    try {
      const record = await getCurrentModuleProgress();

      if (record) {
        state.videoCompleted = normaliseBoolean(
          record.video_completed ??
          record.videoCompleted
        );

        state.checkpointCompleted = normaliseBoolean(
          record.checkpoint_completed ??
          record.checkpointCompleted
        );
      }

      if (
        state.videoCompleted &&
        state.checkpointCompleted
      ) {
        finishModule();
        return;
      }

      if (state.videoCompleted) {
        await loadCheckpoints();
        return;
      }

      setButton(button, 'LOADING VIDEO...', true);

      await createPlayer();

    } catch (error) {
      console.error(
        '[Training] Unable to open module:',
        error
      );

      setButton(button, 'RETRY MODULE', false);

      showMessage(
        error.message ||
        'Unable to load this training module.',
        'error'
      );
    }
  }

  async function nextModule() {
    const nextIndex = MODULES.findIndex(
      (module, index) => {
        return (
          index > state.currentModuleIndex &&
          !state.completedModules.has(module.id)
        );
      }
    );

    if (nextIndex !== -1) {
      await openModule(nextIndex);
      return;
    }

    const remaining = MODULES.find(
      module => !state.completedModules.has(module.id)
    );

    if (remaining) {
      const remainingIndex = MODULES.indexOf(remaining);
      await openModule(remainingIndex);
      return;
    }

    const app = getApp();

    if (
      app &&
      typeof app.continueToMissions === 'function'
    ) {
      app.continueToMissions();
    } else {
      showMessage(
        'All training modules are complete. The application could not open the missions screen.',
        'error'
      );
    }
  }

  // ==========================================================
  // TRAINING BUTTON
  // ==========================================================

  async function handleTrainingButton() {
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

    if (!state.player || !state.playerReady) {
      showMessage(
        'The video is still loading. Please wait.',
        'warning'
      );

      return;
    }

    try {
      const playerState = state.player.getPlayerState();

      if (
        playerState === window.YT.PlayerState.PLAYING
      ) {
        state.player.pauseVideo();

        setButton(
          getTrainingButton(),
          'RESUME VIDEO',
          false
        );
      } else {
        state.player.playVideo();

        setButton(
          getTrainingButton(),
          'VIDEO PLAYING...',
          false
        );

        clearMessage();
      }

    } catch (error) {
      console.error(
        '[Training] Video control failed:',
        error
      );

      showMessage(
        'Unable to control the video. Please reload the training module.',
        'error'
      );
    }
  }

  // ==========================================================
  // EVENT BINDING
  // ==========================================================

  function bindEvents() {
    const button = getTrainingButton();

    if (button && !button.dataset.trainingBound) {
      button.addEventListener(
        'click',
        handleTrainingButton
      );

      button.dataset.trainingBound = 'true';
    }
  }

  // ==========================================================
  // INITIALISATION
  // ==========================================================

  async function initialise() {
    if (state.initialising) return;

    state.initialising = true;

    bindEvents();

    try {
      await restoreProgress();

      const firstIncompleteIndex = MODULES.findIndex(
        module => !state.completedModules.has(module.id)
      );

      if (firstIncompleteIndex === -1) {
        const app = getApp();

        if (
          app &&
          typeof app.continueToMissions === 'function'
        ) {
          app.continueToMissions();
        }

        state.initialised = true;
        return;
      }

      state.initialised = true;

      await openModule(firstIncompleteIndex);

    } catch (error) {
      console.error(
        '[Training] Initialisation failed:',
        error
      );

      state.initialised = false;

      showMessage(
        error.message ||
        'Unable to restore training progress. Please refresh and try again.',
        'error'
      );

    } finally {
      state.initialising = false;
    }
  }

  // ==========================================================
  // PUBLIC INTERFACE
  // ==========================================================

  return {
    initialise,
    openModule,
    nextModule,
    restoreProgress,

    getState() {
      return {
        currentModuleIndex: state.currentModuleIndex,
        currentModule: state.currentModule,
        videoCompleted: state.videoCompleted,
        checkpointCompleted: state.checkpointCompleted,
        moduleComplete: state.moduleComplete,
        completedModules: Array.from(
          state.completedModules
        )
      };
    }
  };

})();

window.Training = Training;
