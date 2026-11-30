
/*
 * ============================================================
 * HUMAN FIREWALL - CyT-AL3
 * Training Controller
 *
 * Responsibilities:
 * - Three cybersecurity training videos
 * - Server-recorded video completion
 * - Server-validated checkpoint questions
 * - Server-based progress restoration
 * - Checkpoint retry handling
 * - Module completion verification
 * - Training progression
 *
 * IMPORTANT:
 * - The backend controls question and option order.
 * - Correct answers are never calculated in this file.
 * - XP is never awarded locally.
 * - A module is complete only after backend confirmation.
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
      videoId: 'gJdylzi6lHw',
      description:
        'Understand how attackers compromise credentials and how to protect workplace accounts.',
      learningPoints: [
        'Recognise credential-based attacks.',
        'Apply strong authentication practices.',
        'Understand the role of multi-factor authentication.'
      ]
    },
    {
      id: 'phishing',
      title: 'Phishing Awareness',
      videoId: 'Kqj3f5uAgKE',
      description:
        'Identify suspicious communications and recognise common social engineering techniques.',
      learningPoints: [
        'Identify suspicious links and attachments.',
        'Recognise impersonation and urgency tactics.',
        'Verify unexpected requests through trusted channels.'
      ]
    },
    {
      id: 'data_handling',
      title: 'Secure Data Handling',
      videoId: 'hsNRrEnB_aM',
      description:
        'Understand how sensitive information should be accessed, handled and shared.',
      learningPoints: [
        'Recognise sensitive information.',
        'Apply appropriate information-sharing practices.',
        'Prevent accidental data exposure.'
      ]
    }
  ];

  const REQUIRED_CHECKPOINTS = 2;

  const YOUTUBE_API_URL =
    'https://www.youtube.com/iframe_api';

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
    completionRequestSent: false,
    videoWatchInterval: null,
    videoWatchRequest: null,

    checkpoints: [],
    currentCheckpointIndex: 0,
    checkpointCompleted: false,
    checkpointAwaitingNext: false,
    submittingCheckpoint: false,

    moduleComplete: false,
    openingModule: false,

    completedModules: new Set(),
    moduleProgress: {},

    playerGeneration: 0,
    initialised: false
  };

  // ==========================================================
  // DOM HELPERS
  // ==========================================================

  function $(id) {
    return document.getElementById(id);
  }

  function firstElement(ids) {

    for (const id of ids) {
      const element = $(id);

      if (element) {
        return element;
      }
    }

    return null;
  }

  function setText(ids, value) {

    const element = Array.isArray(ids)
      ? firstElement(ids)
      : $(ids);

    if (element) {
      element.textContent = value;
    }
  }

  function showElement(element) {

    if (!element) return;

    element.classList.remove('hidden');

    element.hidden = false;

    element.style.display = '';
  }

  function hideElement(element) {

    if (!element) return;

    element.classList.add('hidden');

    element.hidden = true;
  }

  function showFeedback(message, type = 'info') {

    let feedback = firstElement([
      'training-feedback',
      'video-feedback',
      'training-video-feedback'
    ]);

    if (!feedback) {
      const container = document.querySelector('.video-container');
      if (container) {
        feedback = document.createElement('div');
        feedback.id = 'training-video-feedback';
        feedback.className = 'feedback hidden';
        feedback.setAttribute('role', 'status');
        feedback.setAttribute('aria-live', 'polite');
        container.insertAdjacentElement('afterend', feedback);
      }
    }

    if (!feedback) {
      console.log(message);
      return;
    }

    feedback.textContent = message;
    feedback.className = `feedback ${type}`;
    feedback.classList.remove('hidden');
    feedback.hidden = false;
  }

  function clearFeedback() {

    [
      'training-feedback',
      'video-feedback',
      'training-video-feedback',
      'checkpoint-feedback',
      'training-checkpoint-feedback'
    ].forEach(id => {

      const element = $(id);

      if (!element) return;

      element.textContent = '';
      element.className = 'feedback hidden';
      element.hidden = true;

    });
  }

  function showCheckpointFeedback(message, type = 'info') {

    const feedback = firstElement([
      'training-checkpoint-feedback',
      'checkpoint-feedback',
      'checkpoint-answer-feedback'
    ]);

    if (!feedback) {
      showFeedback(message, type);
      return;
    }

    feedback.textContent = message;
    feedback.className = `feedback ${type}`;
    feedback.classList.remove('hidden');
    feedback.hidden = false;
  }

  function setButtonState(button, disabled, text) {

    if (!button) return;

    button.disabled = disabled;

    if (typeof text === 'string') {
      button.textContent = text;
    }
  }

  // ==========================================================
  // GENERAL HELPERS
  // ==========================================================

  function normaliseBoolean(value) {

    return value === true ||
      value === 1 ||
      value === 'true';
  }

  function getModuleRecord(moduleId, progress) {

    if (!progress || !progress.modules) {
      return null;
    }

    const modules = progress.modules;

    if (
      !Array.isArray(modules) &&
      typeof modules === 'object'
    ) {
      return modules[moduleId] || null;
    }

    if (Array.isArray(modules)) {

      return modules.find(record => {

        if (!record || typeof record !== 'object') {
          return false;
        }

        const id =
          record.module_id ||
          record.moduleId ||
          record.id;

        return id === moduleId;

      }) || null;
    }

    return null;
  }

  function getModuleFlags(record) {

    if (!record) {
      return {
        videoCompleted: false,
        checkpointCompleted: false,
        completed: false
      };
    }

    const videoCompleted = normaliseBoolean(
      record.video_completed ??
      record.videoCompleted
    );

    const checkpointCompleted = normaliseBoolean(
      record.checkpoint_completed ??
      record.checkpointCompleted
    );

    return {
      videoCompleted,
      checkpointCompleted,
      completed:
        videoCompleted && checkpointCompleted
    };
  }

  function getCompletedModuleIds(progress) {

    const completed = new Set();

    MODULES.forEach(module => {

      const record = getModuleRecord(
        module.id,
        progress
      );

      const flags = getModuleFlags(record);

      if (flags.completed) {
        completed.add(module.id);
      }

    });

    return completed;
  }

  function getFirstIncompleteModuleIndex(progress) {

    for (let index = 0; index < MODULES.length; index++) {

      const record = getModuleRecord(
        MODULES[index].id,
        progress
      );

      const flags = getModuleFlags(record);

      if (!flags.completed) {
        return index;
      }
    }

    return MODULES.length - 1;
  }

  function getQuestionId(question) {

    return question &&
      (
        question.id ||
        question.questionId ||
        question.question_id
      );
  }

  function getQuestionPrompt(question) {

    return question &&
      (
        question.prompt ||
        question.question ||
        question.text
      );
  }

  function getOptionId(option) {

    return option &&
      (
        option.id ||
        option.optionId ||
        option.option_id
      );
  }

  function getOptionText(option) {

    return option &&
      (
        option.text ||
        option.label ||
        option.value
      );
  }

  // ==========================================================
  // SERVER PROGRESS
  // ==========================================================

  async function refreshServerProgress() {

    const progress = await API.getProgress();

    if (
      !progress ||
      typeof progress !== 'object' ||
      !progress.modules
    ) {
      throw new Error(
        'The server returned an invalid training progress response.'
      );
    }

    state.moduleProgress = progress.modules;

    state.completedModules =
      getCompletedModuleIds(progress);

    if (window.App && window.App.state) {
      window.App.state.progress = progress;
    }

    return progress;
  }

  function updateModuleProgressDisplay() {

    const completedCount =
      state.completedModules.size;

    const percentage = Math.round(
      (completedCount / MODULES.length) * 100
    );

    const progressBar = firstElement([
      'training-module-progress',
      'training-progress-fill',
      'module-progress-fill'
    ]);

    if (progressBar) {

      progressBar.style.width = `${percentage}%`;

      progressBar.setAttribute(
        'aria-valuenow',
        String(percentage)
      );
    }

    setText(
      [
        'training-progress-text',
        'module-progress-text'
      ],
      `${completedCount} / ${MODULES.length} MODULES COMPLETED`
    );

    setText(
      'training-module-number',
      String(state.currentModuleIndex + 1).padStart(2, '0')
    );

    setText(
      [
        'module-counter',
        'training-module-counter'
      ],
      `MODULE ${state.currentModuleIndex + 1} / ${MODULES.length}`
    );
  }

  // ==========================================================
  // MODULE INFORMATION
  // ==========================================================

  function renderModuleInformation(module, index) {

    setText(
      [
        'module-title',
        'training-module-title'
      ],
      module.title
    );

    setText(
      [
        'module-description',
        'training-module-description'
      ],
      module.description
    );

    setText(
      [
        'module-counter',
        'training-module-counter'
      ],
      `MODULE ${index + 1} / ${MODULES.length}`
    );

    setText(
      'training-module-number',
      String(index + 1).padStart(2, '0')
    );

    const pointsContainer = firstElement([
      'training-learning-points',
      'learning-points'
    ]);

    if (pointsContainer) {

      pointsContainer.replaceChildren();

      module.learningPoints.forEach(point => {

        const item = document.createElement('li');

        item.textContent = point;

        pointsContainer.appendChild(item);

      });
    }

    updateModuleProgressDisplay();
    updateCurrentModuleStatus();
  }

  function updateCurrentModuleStatus() {
    const progress = $('training-current-progress');
    if (!progress) return;

    const passed = state.checkpoints.filter(question =>
      normaliseBoolean(
        question.correctlyAnswered ??
        question.correctly_answered ??
        question.isCompleted ??
        question.is_completed
      )
    ).length;

    progress.textContent =
      `${state.videoCompleted ? 'VIDEO COMPLETED' : 'VIDEO NOT COMPLETE'} · ${passed} / ${REQUIRED_CHECKPOINTS} CHECKPOINTS PASSED`;
  }

  // ==========================================================
  // YOUTUBE API
  // ==========================================================

  let youtubeApiPromise = null;

  function loadYouTubeAPI() {

    if (window.YT && window.YT.Player) {
      return Promise.resolve(window.YT);
    }

    if (youtubeApiPromise) {
      return youtubeApiPromise;
    }

    youtubeApiPromise = new Promise((resolve, reject) => {

      const timeout = window.setTimeout(() => {

        reject(
          new Error(
            'The YouTube player could not be loaded. Please refresh and try again.'
          )
        );

      }, 20000);

      const previousCallback =
        window.onYouTubeIframeAPIReady;

      window.onYouTubeIframeAPIReady = function () {

        window.clearTimeout(timeout);

        if (typeof previousCallback === 'function') {
          try {
            previousCallback();
          } catch (error) {
            console.warn(error);
          }
        }

        if (window.YT && window.YT.Player) {
          resolve(window.YT);
        } else {
          reject(
            new Error('The YouTube player is unavailable.')
          );
        }
      };

      const existingScript = document.querySelector(
        `script[src="${YOUTUBE_API_URL}"]`
      );

      if (!existingScript) {

        const script = document.createElement('script');

        script.src = YOUTUBE_API_URL;
        script.async = true;

        script.onerror = () => {

          window.clearTimeout(timeout);

          reject(
            new Error(
              'Unable to load the YouTube player.'
            )
          );

        };

        document.head.appendChild(script);
      }

    });

    return youtubeApiPromise;
  }

  // ==========================================================
  // VIDEO PLAYER
  // ==========================================================

  function stopVideoWatchTimer() {
    if (state.videoWatchInterval) {
      window.clearInterval(state.videoWatchInterval);
      state.videoWatchInterval = null;
    }
  }

  async function sendVideoWatchHeartbeat(forcePlaying = null) {
    if (!state.currentModule || !state.playerReady || !state.player) return null;
    if (state.videoWatchRequest) await state.videoWatchRequest;

    let currentTime;
    let duration;
    let isPlaying;

    try {
      currentTime = Number(state.player.getCurrentTime());
      duration = Number(state.player.getDuration());
      isPlaying = forcePlaying === null
        ? state.player.getPlayerState() === window.YT.PlayerState.PLAYING && !document.hidden
        : forcePlaying;
    } catch {
      return null;
    }

    if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration < 30) return null;

    const moduleId = state.currentModule.id;
    state.videoWatchRequest = API.recordVideoWatch(moduleId, {
      action:'heartbeat',
      currentTime,
      duration,
      isPlaying
    });

    try {
      return await state.videoWatchRequest;
    } finally {
      state.videoWatchRequest = null;
    }
  }

  function startVideoWatchTimer() {
    stopVideoWatchTimer();
    sendVideoWatchHeartbeat().catch(error => {
      console.warn('Unable to record video playback interval.', error);
    });
    state.videoWatchInterval = window.setInterval(() => {
      sendVideoWatchHeartbeat().catch(error => {
        console.warn('Unable to record video playback interval.', error);
      });
    }, 10000);
  }

  function destroyPlayer() {

    stopVideoWatchTimer();
    state.playerGeneration++;

    if (state.player) {

      try {
        state.player.destroy();
      } catch (error) {
        console.warn(
          'Unable to destroy the previous video player.',
          error
        );
      }
    }

    state.player = null;
    state.playerReady = false;

  }

  function preparePlayerContainer() {

    const videoContainer = document.querySelector(
      '.video-container'
    );

    if (!videoContainer) {
      throw new Error(
        'The training video container was not found.'
      );
    }

    let playerContainer = $('training-video-player');

    if (!playerContainer) {

      playerContainer = document.createElement('div');

      playerContainer.id = 'training-video-player';

      playerContainer.className =
        'training-video-player';

      videoContainer.replaceChildren(playerContainer);

    } else {

      playerContainer.replaceChildren();

    }

    return playerContainer;
  }

  async function createPlayer(module) {

    destroyPlayer();

    const generation = state.playerGeneration;

    const playerContainer = preparePlayerContainer();

    await loadYouTubeAPI();

    if (generation !== state.playerGeneration) {
      return;
    }

    return new Promise((resolve, reject) => {

      let settled = false;

      const timeout = window.setTimeout(() => {

        if (settled) return;

        settled = true;

        reject(
          new Error(
            'The training video did not initialise. Please try again.'
          )
        );

      }, 25000);

      try {

        state.player = new window.YT.Player(
          playerContainer,
          {
            videoId: module.videoId,

            playerVars: {
              autoplay: 0,
              controls: 1,
              disablekb: 0,
              fs: 1,
              modestbranding: 1,
              rel: 0,
              playsinline: 1
            },

            events: {

              onReady: event => {

                if (generation !== state.playerGeneration) {
                  return;
                }

                state.playerReady = true;

                window.clearTimeout(timeout);

                showFeedback(
                  'Watch the complete training video. The checkpoint questions will become available when playback finishes.',
                  'info'
                );

                if (!settled) {
                  settled = true;
                  resolve(event);
                }
              },

              onStateChange: event => {

                if (generation !== state.playerGeneration) return;

                if (event.data === window.YT.PlayerState.PLAYING) {
                  state.videoEnded = false;
                  startVideoWatchTimer();
                  const retryButton = $('training-video-retry');
                  if (retryButton) hideElement(retryButton);
                  return;
                }

                if (event.data === window.YT.PlayerState.PAUSED) {
                  stopVideoWatchTimer();
                  sendVideoWatchHeartbeat(false).catch(error => {
                    console.warn('Unable to record paused video position.', error);
                  });
                  return;
                }

                if (event.data === window.YT.PlayerState.ENDED) {
                  stopVideoWatchTimer();
                  handleVideoEnded();
                }
              },

              onError: event => {

                if (generation !== state.playerGeneration) {
                  return;
                }

                const messages = {
                  2: 'The video configuration is invalid.',
                  5: 'The video could not be played in the HTML player.',
                  100: 'The requested training video was not found.',
                  101: 'The video owner does not allow embedded playback.',
                  150: 'The video owner does not allow embedded playback.',
                  153: 'The video could not be verified for embedded playback.'
                };

                const message =
                  messages[event.data] ||
                  'The training video could not be played.';

                window.clearTimeout(timeout);

                if (!settled) {
                  settled = true;
                  reject(new Error(message));
                }

                showFeedback(message, 'error');
              }
            }
          }
        );

      } catch (error) {

        window.clearTimeout(timeout);

        if (!settled) {
          settled = true;
          reject(error);
        }

      }

    });
  }

  // ==========================================================
  // VIDEO COMPLETION
  // ==========================================================

  async function handleVideoEnded() {

    if (
      state.completionRequestSent ||
      !state.currentModule
    ) {
      return;
    }

    state.videoEnded = true;
    state.completionRequestSent = true;

    showFeedback(
      'Video completed. Recording your progress...',
      'info'
    );

    try {

      await sendVideoWatchHeartbeat(true);

      await API.completeVideo(state.currentModule.id);

      const progress = await refreshServerProgress();

      const record = getModuleRecord(
        state.currentModule.id,
        progress
      );

      const flags = getModuleFlags(record);

      if (!flags.videoCompleted) {

        throw new Error(
          'The server did not confirm video completion. Please try again.'
        );
      }

      state.videoCompleted = true;
      updateCurrentModuleStatus();

      const retryButton = $('training-video-retry');
      if (retryButton) hideElement(retryButton);

      showFeedback(
        'Video completion recorded. Complete both checkpoint questions to finish this module.',
        'success'
      );

      await loadCheckpoints();

    } catch (error) {

      state.completionRequestSent = false;

      showFeedback(
        error.message ||
        'Unable to record video completion. Please try again.',
        'error'
      );

      showVideoRetryButton();

    }
  }

  function showVideoRetryButton() {

    const videoContainer = document.querySelector('.video-container');
    if (!videoContainer) return;

    let retryButton = $('training-video-retry');

    if (!retryButton) {
      retryButton = document.createElement('button');
      retryButton.type = 'button';
      retryButton.id = 'training-video-retry';
      retryButton.className = 'btn secondary';
      retryButton.textContent = 'RETRY VIDEO COMPLETION';
      retryButton.textContent = 'REPLAY VIDEO TO RECORD MORE WATCH TIME';
      retryButton.addEventListener('click', () => {
        if (!state.videoEnded || !state.currentModule ||
            !state.playerReady || !state.player) return;

        try {
          state.completionRequestSent = false;
          state.videoEnded = false;
          state.player.seekTo(0, true);
          state.player.playVideo();
          hideElement(retryButton);
          showFeedback(
            'Replay the video. Additional playback time will be recorded before completion is retried.',
            'info'
          );
        } catch (error) {
          showFeedback(
            'Unable to restart the video. Please reload the training module.',
            'error'
          );
        }
      });
      videoContainer.insertAdjacentElement('afterend', retryButton);
    }

    showElement(retryButton);
  }

  // ==========================================================
  // CHECKPOINT VISIBILITY
  // ==========================================================

  function getCheckpointContainer() {

    return firstElement([
      'training-checkpoint',
      'checkpoint-container',
      'checkpoints-container',
      'training-checkpoints'
    ]);
  }

  function showCheckpointContainer() {

    const container = getCheckpointContainer();

    if (container) {
      showElement(container);
    }
  }

  function hideCheckpointContainer() {

    const container = getCheckpointContainer();

    if (container) {
      hideElement(container);
    }
  }

  // ==========================================================
  // LOAD CHECKPOINTS
  // ==========================================================

  async function loadCheckpoints() {

    if (!state.currentModule) {
      throw new Error('No training module is selected.');
    }

    showFeedback(
      'Loading checkpoint questions...',
      'info'
    );

    const response = await API.getCheckpoints(
      state.currentModule.id
    );

    if (
      !response ||
      !Array.isArray(response.questions)
    ) {
      throw new Error(
        'The server returned an invalid checkpoint response.'
      );
    }

    if (response.questions.length !== REQUIRED_CHECKPOINTS) {

      throw new Error(
        `This module must contain exactly ${REQUIRED_CHECKPOINTS} checkpoint questions.`
      );
    }

    const questions = response.questions;

    for (const question of questions) {

      if (
        !getQuestionId(question) ||
        !getQuestionPrompt(question) ||
        !Array.isArray(question.options) ||
        question.options.length < 2
      ) {
        throw new Error(
          'A checkpoint question is incomplete.'
        );
      }

      for (const option of question.options) {

        if (
          !getOptionId(option) ||
          !getOptionText(option)
        ) {
          throw new Error(
            'A checkpoint answer option is incomplete.'
          );
        }
      }
    }

    // Preserve the exact question and option order returned
    // by the backend. Do not shuffle either array here.
    state.checkpoints = questions;

    state.currentCheckpointIndex =
      getFirstUnansweredCheckpointIndex(questions);

    state.checkpointCompleted = false;
    state.checkpointAwaitingNext = false;

    showCheckpointContainer();

    hideVideoPlayer();

    showFeedback(
      'Training video completed. Complete both checkpoint questions to proceed.',
      'success'
    );

    if (
      state.currentCheckpointIndex >=
      REQUIRED_CHECKPOINTS
    ) {

      await verifyModuleCompletion();

      return;
    }

    renderCheckpoint();
  }

  function getFirstUnansweredCheckpointIndex(questions) {

    for (let index = 0; index < questions.length; index++) {

      const question = questions[index];

      const answered = normaliseBoolean(
        question.correctlyAnswered ??
        question.correctly_answered ??
        question.isCompleted ??
        question.is_completed
      );

      if (!answered) {
        return index;
      }
    }

    return questions.length;
  }

  // ==========================================================
  // VIDEO VISIBILITY
  // ==========================================================

  function hideVideoPlayer() {

    const videoContainer = document.querySelector(
      '.video-container'
    );

    if (videoContainer) {
      hideElement(videoContainer);
    }
  }

  function showVideoPlayer() {

    const videoContainer = document.querySelector(
      '.video-container'
    );

    if (videoContainer) {
      showElement(videoContainer);
    }
  }

  // ==========================================================
  // CHECKPOINT RENDERING
  // ==========================================================

  function renderCheckpoint() {

    const question =
      state.checkpoints[state.currentCheckpointIndex];

    if (!question) {

      showCheckpointFeedback(
        'No further checkpoint questions are available.',
        'error'
      );

      return;
    }

    const questionContainer = firstElement([
      'training-checkpoint-question',
      'checkpoint-question',
      'checkpoint-prompt'
    ]);

    const optionsContainer = firstElement([
      'training-checkpoint-options',
      'checkpoint-options'
    ]);

    if (!questionContainer || !optionsContainer) {

      showCheckpointFeedback(
        'The checkpoint interface could not be found.',
        'error'
      );

      return;
    }

    questionContainer.textContent =
      getQuestionPrompt(question);

    updateCurrentModuleStatus();
    optionsContainer.replaceChildren();

    const form = document.createElement('form');

    form.id = 'checkpoint-answer-form';

    form.addEventListener('submit', event => {
      event.preventDefault();
      submitCheckpoint();
    });

    question.options.forEach((option, index) => {

      const optionId = getOptionId(option);

      const label = document.createElement('label');

      label.className = 'checkpoint-option';

      const radio = document.createElement('input');

      radio.type = 'radio';
      radio.name = 'checkpoint-answer';

      // Keep the original backend option ID for submission.
      // Never display that ID as an answer label.
      radio.value = optionId;

      radio.required = true;

      const optionText = document.createElement('span');

      optionText.textContent = getOptionText(option);

      label.appendChild(radio);
      label.appendChild(optionText);

      label.addEventListener('click', () => {

        form.querySelectorAll('.checkpoint-option').forEach(
          item => item.classList.remove('selected')
        );

        label.classList.add('selected');

      });

      form.appendChild(label);

    });

    optionsContainer.appendChild(form);

    setText(
      [
        'checkpoint-counter',
        'training-checkpoint-counter'
      ],
      `QUESTION ${state.currentCheckpointIndex + 1} / ${REQUIRED_CHECKPOINTS}`
    );

    setText(
      'checkpoint-feedback',
      ''
    );

    const submitButton = firstElement([
      'training-checkpoint-continue',
      'checkpoint-continue',
      'checkpoint-submit-button'
    ]);

    if (submitButton) {

      showElement(submitButton);

      submitButton.disabled = false;

      submitButton.textContent = 'SUBMIT ANSWER';

      submitButton.onclick = submitCheckpoint;
    }

    clearCheckpointFeedback();

  }

  function clearCheckpointFeedback() {

    const feedback = firstElement([
      'training-checkpoint-feedback',
      'checkpoint-feedback',
      'checkpoint-answer-feedback'
    ]);

    if (!feedback) return;

    feedback.textContent = '';
    feedback.className = 'feedback hidden';
    feedback.hidden = true;
  }

  function getSelectedOption() {

    const form = $('checkpoint-answer-form');

    if (!form) return null;

    const selected = form.querySelector(
      'input[name="checkpoint-answer"]:checked'
    );

    return selected ? selected.value : null;
  }

  // ==========================================================
  // CHECKPOINT ANSWER SUBMISSION
  // ==========================================================

  async function submitCheckpoint() {

    if (
      state.submittingCheckpoint ||
      state.checkpointAwaitingNext ||
      state.checkpointCompleted
    ) {
      return;
    }

    const selectedOption = getSelectedOption();

    if (!selectedOption) {

      showCheckpointFeedback(
        'Select an answer before continuing.',
        'warning'
      );

      return;
    }

    const question =
      state.checkpoints[state.currentCheckpointIndex];

    if (!question) {
      return;
    }

    const questionId = getQuestionId(question);

    const submitButton = firstElement([
      'training-checkpoint-continue',
      'checkpoint-continue',
      'checkpoint-submit-button'
    ]);

    state.submittingCheckpoint = true;

    setButtonState(
      submitButton,
      true,
      'CHECKING ANSWER...'
    );

    try {

      const result = await API.answerCheckpoint(
        state.currentModule.id,
        questionId,
        selectedOption
      );

      if (!result || typeof result.correct !== 'boolean') {

        throw new Error(
          'The server returned an invalid checkpoint result.'
        );
      }

      const explanation =
        typeof result.explanation === 'string'
          ? result.explanation
          : '';

      if (result.correct !== true) {

        showCheckpointFeedback(
          explanation
            ? `Incorrect. ${explanation}`
            : 'That answer is incorrect. Review the question and try again.',
          'error'
        );

        setButtonState(
          submitButton,
          false,
          'TRY AGAIN'
        );

        return;
      }

      // Correctness is accepted only from the backend.
      state.checkpoints[state.currentCheckpointIndex] = {
        ...state.checkpoints[state.currentCheckpointIndex],
        correctlyAnswered:true
      };
      updateCurrentModuleStatus();

      showCheckpointFeedback(
        explanation
          ? `Correct. ${explanation}`
          : 'Correct answer.',
        'success'
      );

      const form = $('checkpoint-answer-form');

      if (form) {

        form.querySelectorAll('input').forEach(input => {
          input.disabled = true;
        });

      }

      const serverSaysComplete =
        normaliseBoolean(
          result.checkpointCompleted ??
          result.checkpoint_completed
        );

      if (
        state.currentCheckpointIndex <
        REQUIRED_CHECKPOINTS - 1
      ) {

        state.checkpointAwaitingNext = true;

        setButtonState(
          submitButton,
          false,
          'NEXT QUESTION'
        );

        submitButton.onclick = () => {

          if (!state.checkpointAwaitingNext) {
            return;
          }

          state.checkpointAwaitingNext = false;

          state.currentCheckpointIndex++;

          renderCheckpoint();

        };

      } else {

        if (serverSaysComplete) {

          await verifyModuleCompletion();

        } else {

          await verifyModuleCompletion();

        }
      }

    } catch (error) {

      showCheckpointFeedback(
        error.message ||
        'Unable to submit your answer. Please try again.',
        'error'
      );

      setButtonState(
        submitButton,
        false,
        'RETRY SUBMISSION'
      );

    } finally {

      state.submittingCheckpoint = false;

    }
  }

  // ==========================================================
  // VERIFY MODULE COMPLETION
  // ==========================================================

  async function verifyModuleCompletion() {

    if (!state.currentModule) {
      return false;
    }

    showCheckpointFeedback(
      'Verifying your module completion...',
      'info'
    );

    const progress = await refreshServerProgress();

    const record = getModuleRecord(
      state.currentModule.id,
      progress
    );

    const flags = getModuleFlags(record);

    state.videoCompleted = flags.videoCompleted;
    state.checkpointCompleted =
      flags.checkpointCompleted;

    if (
      !flags.videoCompleted ||
      !flags.checkpointCompleted
    ) {

      state.moduleComplete = false;

      showCheckpointFeedback(
        'The server has not yet confirmed completion of both the video and checkpoint questions. Please review your progress and try again.',
        'warning'
      );

      const submitButton = firstElement([
        'checkpoint-continue',
        'checkpoint-submit-button'
      ]);

      if (submitButton) {

        setButtonState(
          submitButton,
          false,
          'VERIFY COMPLETION'
        );

        submitButton.onclick = async () => {

          try {
            await verifyModuleCompletion();
          } catch (error) {
            showCheckpointFeedback(
              error.message,
              'error'
            );
          }
        };
      }

      return false;
    }

    state.moduleComplete = true;

    state.completedModules.add(
      state.currentModule.id
    );

    state.checkpointCompleted = true;

    updateModuleProgressDisplay();

    showCheckpointFeedback(
      'Module completed successfully. Your progress has been saved.',
      'success'
    );

    showModuleCompletionButton();

    return true;
  }

  // ==========================================================
  // MODULE COMPLETION BUTTON
  // ==========================================================

  function showModuleCompletionButton() {

    const button = $('training-complete-button');

    if (!button) {

      showFeedback(
        'Module completed. Your progress has been saved.',
        'success'
      );

      return;
    }

    showElement(button);

    button.disabled = false;

    const isLastModule =
      state.currentModuleIndex === MODULES.length - 1;

    button.textContent = isLastModule
      ? 'CONTINUE TO MISSIONS'
      : 'NEXT TRAINING MODULE';

    // The single click handler is installed once by bindEvents().
  }

  // ==========================================================
  // OPEN MODULE
  // ==========================================================

  async function openModule(index) {

    if (state.openingModule) return;

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= MODULES.length
    ) {
      throw new Error('Invalid training module.');
    }

    state.openingModule = true;

    try {

      clearFeedback();

      const module = MODULES[index];

      state.currentModuleIndex = index;
      state.currentModule = module;

      state.videoEnded = false;
      state.videoCompleted = false;
      state.completionRequestSent = false;

      state.checkpoints = [];
      state.currentCheckpointIndex = 0;
      state.checkpointCompleted = false;
      state.checkpointAwaitingNext = false;

      state.moduleComplete = false;

      destroyPlayer();

      hideCheckpointContainer();

      const completeButton = $('training-complete-button');

      if (completeButton) {
        hideElement(completeButton);
      }

      renderModuleInformation(module, index);

      showVideoPlayer();

      const progress = await refreshServerProgress();

      const record = getModuleRecord(
        module.id,
        progress
      );

      const flags = getModuleFlags(record);

      state.videoCompleted = flags.videoCompleted;
      state.checkpointCompleted =
        flags.checkpointCompleted;

      if (flags.completed) {

        state.moduleComplete = true;

        state.completedModules.add(module.id);

        showCheckpointFeedback(
          'This module has already been completed.',
          'success'
        );

        showModuleCompletionButton();

        hideVideoPlayer();

        return;
      }

      if (flags.videoCompleted) {

        // Do not force participants to watch a completed video
        // again after refreshing or resuming their session.
        state.videoEnded = true;

        hideVideoPlayer();

        await loadCheckpoints();

        return;
      }

      const retryButton = $('training-video-retry');
      if (retryButton) hideElement(retryButton);

      await createPlayer(module);

    } finally {

      state.openingModule = false;

    }
  }

  // ==========================================================
  // NEXT MODULE
  // ==========================================================

  async function nextModule() {

    if (!state.moduleComplete) {

      showFeedback(
        'Complete the current module before proceeding.',
        'warning'
      );

      return;
    }

    const nextIndex = state.currentModuleIndex + 1;

    if (nextIndex >= MODULES.length) {

      if (
        window.App &&
        typeof window.App.continueToMissions === 'function'
      ) {

        await window.App.continueToMissions();

      }

      return;
    }

    await openModule(nextIndex);
  }

  // ==========================================================
  // RESTORE TRAINING
  // ==========================================================

  async function initialise() {

    if (state.initialised) {
      state.initialised = false;
    }

    clearFeedback();

    const progress = await refreshServerProgress();

    const firstIncompleteIndex =
      getFirstIncompleteModuleIndex(progress);

    state.completedModules =
      getCompletedModuleIds(progress);

    updateModuleProgressDisplay();

    state.initialised = true;

    // All three modules have been completed.
    if (
      state.completedModules.size === MODULES.length
    ) {

      if (
        window.App &&
        window.App.state
      ) {
        window.App.state.currentModuleIndex =
          MODULES.length - 1;
      }

      showFeedback(
        'All three training modules have been completed.',
        'success'
      );

      if (
        window.App &&
        typeof window.App.continueToMissions === 'function'
      ) {

        await window.App.continueToMissions();

      }

      return;
    }

    // Restore the first module not yet completed.
    await openModule(firstIncompleteIndex);
  }

  // ==========================================================
  // EVENT BINDING
  // ==========================================================

  function bindEvents() {

    const completeButton = $('training-complete-button');

    if (
      completeButton &&
      completeButton.dataset.trainingBound !== 'true'
    ) {

      completeButton.addEventListener('click', async () => {

        if (!state.moduleComplete) {
          return;
        }

        if (
          state.currentModuleIndex === MODULES.length - 1
        ) {

          if (
            window.App &&
            typeof window.App.continueToMissions === 'function'
          ) {
            await window.App.continueToMissions();
          }

        } else {

          await nextModule();

        }

      });

      completeButton.dataset.trainingBound = 'true';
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
    getModules: () => MODULES
  };

})();

// ============================================================
// EXPOSE TRAINING CONTROLLER
// ============================================================

window.Training = Training;
