/*
 * ============================================================
 * HUMAN FIREWALL - TRAINING CONTROLLER
 * File: public/js/training.js
 *
 * Three mandatory training modules:
 * 1. Password Security
 * 2. Phishing Awareness
 * 3. Safe Data Handling
 *
 * Requirements:
 * - YouTube video must reach ENDED state.
 * - Video completion is recorded by the backend.
 * - Two checkpoint questions must be answered correctly.
 * - Checkpoint answers are validated by the backend.
 * - Module progression is controlled by server confirmation.
 * ============================================================
 */

'use strict';

const Training = (() => {

  // ==========================================================
  // MODULE CONTENT
  // ==========================================================

  const MODULES = [
    {
      id: 'password_security',
      title: 'PASSWORD SECURITY',
      description:
        'Protect workplace accounts using strong, unique passwords and additional authentication controls.',
      learningPoints:
        '• Use long, unique passwords for every account.\n' +
        '• Never reuse workplace passwords on personal services.\n' +
        '• Use an approved password manager where available.\n' +
        '• Enable multi-factor authentication (MFA).\n' +
        '• Report suspected credential compromise immediately.',
      videoId: 'gJdylzi6lHw'
    },
    {
      id: 'phishing',
      title: 'PHISHING AWARENESS',
      description:
        'Recognise phishing attempts, suspicious links, malicious attachments and social engineering techniques.',
      learningPoints:
        '• Check the sender address, not just the display name.\n' +
        '• Inspect unexpected links before opening them.\n' +
        '• Be cautious of urgent requests and unusual payment instructions.\n' +
        '• Never enter credentials through an unexpected email link.\n' +
        '• Report suspicious messages using your organisation’s approved process.',
      videoId: 'Kqj3f5uAgKE'
    },
    {
      id: 'data_handling',
      title: 'SAFE DATA HANDLING',
      description:
        'Handle, store and share organisational information safely and responsibly.',
      learningPoints:
        '• Share information only with authorised recipients.\n' +
        '• Verify recipients before sending sensitive attachments.\n' +
        '• Use approved storage and file-sharing services.\n' +
        '• Lock your workstation when leaving it unattended.\n' +
        '• Report accidental disclosure immediately.',
      videoId: 'hsNRrEnB_aM'
    }
  ];

  // ==========================================================
  // STATE
  // ==========================================================

  let currentModuleIndex = 0;
  let currentModule = null;
  let player = null;

  let videoEnded = false;
  let videoCompleted = false;
  let completionRequestSent = false;

  let checkpointCompleted = false;
  let checkpointAwaitingNext = false;

  let checkpoints = [];
  let currentCheckpointIndex = 0;

  let submittingCheckpoint = false;
  let moduleComplete = false;
  let openingModule = false;

  const completedModules = new Set();
  const awardedModules = new Set();

  // ==========================================================
  // HELPERS
  // ==========================================================

  function $(id) {
    return document.getElementById(id);
  }

  function showStatus(message, type = 'info') {
    if (
      window.App &&
      typeof window.App.showMessage === 'function'
    ) {
      window.App.showMessage(message, type, 'app-message');
    } else {
      console.log(message);
    }
  }

  function setText(id, value) {
    const element = $(id);

    if (element) {
      element.textContent = value;
    }
  }

  function showElement(id) {
    const element = $(id);

    if (element) {
      element.hidden = false;
      element.classList.remove('hidden');
      element.style.display = '';
    }
  }

  function hideElement(id) {
    const element = $(id);

    if (element) {
      element.hidden = true;
      element.classList.add('hidden');
    }
  }

  function showCheckpointFeedback(message, type = 'info') {
    const element = $('training-checkpoint-feedback');

    if (!element) return;

    element.textContent = message;
    element.className = `feedback ${type}`;
    element.hidden = false;
    element.classList.remove('hidden');
  }

  function clearCheckpointFeedback() {
    const element = $('training-checkpoint-feedback');

    if (!element) return;

    element.textContent = '';
    element.className = 'feedback hidden';
    element.hidden = true;
  }

  function updateModuleProgress() {
    setText(
      'training-module-progress',
      `${completedModules.size} / ${MODULES.length}`
    );
  }

  // ==========================================================
  // VIDEO DISPLAY
  // ==========================================================

  function getVideoContainer() {
    const video = $('training-video-player') || $('training-video');

    return video
      ? video.closest('.video-container')
      : document.querySelector('#screen-training .video-container');
  }

  function setVideoVisible(visible) {
    const container = getVideoContainer();

    if (container) {
      container.hidden = !visible;
      container.classList.toggle('hidden', !visible);
    }
  }

  function setModuleButtonVisible(visible) {
    const button = $('training-complete-button');

    if (!button) return;

    button.hidden = !visible;
    button.classList.toggle('hidden', !visible);
  }

  // ==========================================================
  // YOUTUBE API
  // ==========================================================

  function loadYouTubeAPI() {

    if (window.YT && window.YT.Player) {
      return Promise.resolve();
    }

    if (window.__humanFirewallYouTubePromise) {
      return window.__humanFirewallYouTubePromise;
    }

    window.__humanFirewallYouTubePromise = new Promise(
      (resolve, reject) => {

        const previousCallback =
          window.onYouTubeIframeAPIReady;

        let settled = false;

        const timeout = window.setTimeout(() => {
          if (settled) return;

          settled = true;

          reject(
            new Error(
              'YouTube player API timed out. Refresh the page and try again.'
            )
          );
        }, 20000);

        function finish() {
          if (settled || !window.YT || !window.YT.Player) {
            return;
          }

          settled = true;
          window.clearTimeout(timeout);
          resolve();
        }

        window.onYouTubeIframeAPIReady = () => {

          if (typeof previousCallback === 'function') {
            try {
              previousCallback();
            } catch (error) {
              console.warn('Previous YouTube callback failed:', error);
            }
          }

          finish();
        };

        let script = document.querySelector(
          'script[src="https://www.youtube.com/iframe_api"]'
        );

        if (!script) {
          script = document.createElement('script');
          script.src = 'https://www.youtube.com/iframe_api';
          script.async = true;

          script.onerror = () => {
            if (settled) return;

            settled = true;
            window.clearTimeout(timeout);

            reject(
              new Error('Unable to load the YouTube player API.')
            );
          };

          document.head.appendChild(script);
        } else {
          finish();
        }
      }
    );

    return window.__humanFirewallYouTubePromise;
  }

  // ==========================================================
  // CREATE YOUTUBE PLAYER
  // ==========================================================

  function createVideoPlaceholder() {
    const container = getVideoContainer();

    if (!container) {
      throw new Error('The training video container is missing.');
    }

    container.replaceChildren();

    const placeholder = document.createElement('div');

    placeholder.id = 'training-video-player';
    placeholder.className = 'training-video-player';
    placeholder.style.width = '100%';
    placeholder.style.minHeight = '390px';

    container.appendChild(placeholder);

    return placeholder;
  }

  async function createPlayer(module) {

    if (player && typeof player.destroy === 'function') {
      try {
        player.destroy();
      } catch (error) {
        console.warn('Previous YouTube player cleanup failed:', error);
      }
    }

    player = null;

    const placeholder = createVideoPlaceholder();

    await loadYouTubeAPI();

    return new Promise((resolve, reject) => {

      let settled = false;

      const timeout = window.setTimeout(() => {
        if (settled) return;

        settled = true;

        reject(
          new Error('The training video player did not initialise.')
        );
      }, 20000);

      function finish(error) {
        if (settled) return;

        settled = true;
        window.clearTimeout(timeout);

        if (error) {
          reject(error);
        } else {
          resolve();
        }
      }

      try {

        player = new window.YT.Player(
          placeholder,
          {
            width: '100%',
            height: '390',
            videoId: module.videoId,

            playerVars: {
              playsinline: 1,
              rel: 0,
              controls: 1,
              enablejsapi: 1,
              origin: window.location.origin
            },

            events: {

              onReady: event => {
                const iframe = event.target.getIframe();

                if (iframe) {
                  iframe.title = `${module.title} training video`;
                  iframe.allow =
                    'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
                  iframe.allowFullscreen = true;
                  iframe.style.width = '100%';
                  iframe.style.height = '390px';
                  iframe.style.border = '0';
                }

                finish();
              },

              onStateChange: event => {
                if (
                  event.data === window.YT.PlayerState.ENDED
                ) {
                  handleVideoEnded();
                }
              },

              onError: event => {
                const messages = {
                  2: 'The video ID is invalid.',
                  5: 'The video cannot be played in the HTML5 player.',
                  100: 'The video is unavailable.',
                  101: 'The video owner does not allow embedded playback.',
                  150: 'The video owner does not allow embedded playback.',
                  153: 'YouTube could not verify the request origin or referrer.'
                };

                const detail =
                  messages[event.data] ||
                  'An unexpected YouTube playback error occurred.';

                const message =
                  `${detail} YouTube error ${event.data}.`;

                showStatus(message, 'error');
                finish(new Error(message));
              }
            }
          }
        );

      } catch (error) {
        finish(error);
      }
    });
  }

  // ==========================================================
  // VIDEO COMPLETION
  // ==========================================================

  async function handleVideoEnded() {

    if (
      !currentModule ||
      videoCompleted ||
      completionRequestSent
    ) {
      return;
    }

    videoEnded = true;
    completionRequestSent = true;

    const button = $('training-complete-button');

    if (button) {
      button.disabled = true;
      button.textContent = 'RECORDING VIDEO COMPLETION...';
    }

    try {

      showStatus(
        'Video finished. Recording your training progress...',
        'info'
      );

      await API.completeVideo(currentModule.id);

      videoCompleted = true;

      showStatus(
        'Video completed. Your checkpoint questions are now available.',
        'success'
      );

      const loaded = await loadCheckpoints();

      if (!loaded) {
        if (button) {
          button.disabled = false;
          button.textContent = 'RETRY CHECKPOINT LOADING';
        }

        setModuleButtonVisible(true);
      }

    } catch (error) {

      completionRequestSent = false;

      showStatus(
        `${error.message} Please retry video completion recording.`,
        'error'
      );

      if (button) {
        button.disabled = false;
        button.textContent = 'RETRY VIDEO COMPLETION';
      }

      setModuleButtonVisible(true);
    }
  }

  // ==========================================================
  // LOAD CHECKPOINTS
  // ==========================================================

  async function loadCheckpoints() {

    if (!currentModule || !videoCompleted) {
      return false;
    }

    try {

      const response =
        await API.getCheckpoints(currentModule.id);

      if (
        !response ||
        !Array.isArray(response.questions) ||
        response.questions.length !== 2
      ) {
        throw new Error(
          'The server did not return the expected two checkpoint questions.'
        );
      }

      for (const question of response.questions) {

        if (
          typeof question.questionId !== 'string' ||
          typeof question.prompt !== 'string' ||
          !Array.isArray(question.options) ||
          question.options.length < 2
        ) {
          throw new Error('The server returned an invalid checkpoint question.');
        }

        for (const option of question.options) {
          if (
            typeof option.id !== 'string' ||
            typeof option.text !== 'string'
          ) {
            throw new Error('The server returned an invalid checkpoint option.');
          }
        }
      }

      checkpoints = response.questions;
      currentCheckpointIndex = 0;
      checkpointAwaitingNext = false;
      checkpointCompleted = false;

      // IMPORTANT: reveal the existing HTML checkpoint section.
      showElement('training-checkpoint');

      // The video is finished. The checkpoint button is now the
      // active progression control.
      setVideoVisible(false);
      setModuleButtonVisible(false);

      renderCheckpoint();

      return true;

    } catch (error) {

      showStatus(error.message, 'error');
      return false;
    }
  }

  // ==========================================================
  // DISPLAY CHECKPOINT QUESTION
  // ==========================================================

  function renderCheckpoint() {

    if (currentCheckpointIndex >= checkpoints.length) {
      finishModule();
      return;
    }

    const question = checkpoints[currentCheckpointIndex];

    setText(
      'training-checkpoint-question',
      `CHECKPOINT ${currentCheckpointIndex + 1} OF ${checkpoints.length}: ${question.prompt}`
    );

    const optionsContainer = $('training-checkpoint-options');

    if (!optionsContainer) {
      showStatus('The checkpoint options container is missing.', 'error');
      return;
    }

    optionsContainer.replaceChildren();

    question.options.forEach(option => {

      const label = document.createElement('label');
      label.className = 'option';

      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'training-checkpoint-answer';
      radio.value = option.id;

      const text = document.createElement('span');
      text.textContent = `${option.id}. ${option.text}`;

      label.append(radio, text);
      optionsContainer.appendChild(label);
    });

    const button = $('training-checkpoint-continue');

    if (button) {
      button.hidden = false;
      button.classList.remove('hidden');
      button.disabled = false;
      button.textContent = 'SUBMIT ANSWER';
    }

    checkpointAwaitingNext = false;
    clearCheckpointFeedback();
  }

  // ==========================================================
  // SUBMIT CHECKPOINT ANSWER
  // ==========================================================

  async function submitCheckpoint() {

    if (
      submittingCheckpoint ||
      !currentModule ||
      !videoCompleted
    ) {
      return;
    }

    /*
     * IMPORTANT FIX:
     * Process the already-correct answer BEFORE checking whether
     * both checkpoints are complete. Otherwise the COMPLETE MODULE
     * button becomes unusable after the second correct answer.
     */

    if (checkpointAwaitingNext) {

      if (checkpointCompleted) {
        finishModule();
        return;
      }

      currentCheckpointIndex++;

      if (currentCheckpointIndex >= checkpoints.length) {
        showCheckpointFeedback(
          'Waiting for server confirmation of checkpoint completion.',
          'info'
        );

        await verifyCheckpointCompletion();
        return;
      }

      renderCheckpoint();
      return;
    }

    if (checkpointCompleted) {
      finishModule();
      return;
    }

    const question = checkpoints[currentCheckpointIndex];

    if (!question) {
      showStatus('The current checkpoint question could not be found.', 'error');
      return;
    }

    const selected = document.querySelector(
      'input[name="training-checkpoint-answer"]:checked'
    );

    if (!selected) {
      showCheckpointFeedback(
        'Select an answer before continuing.',
        'warning'
      );
      return;
    }

    const validOption = question.options.some(
      option => option.id === selected.value
    );

    if (!validOption) {
      showCheckpointFeedback(
        'Invalid answer selection. Please try again.',
        'warning'
      );
      return;
    }

    submittingCheckpoint = true;

    const button = $('training-checkpoint-continue');

    if (button) {
      button.disabled = true;
      button.textContent = 'CHECKING ANSWER...';
    }

    try {

      const result = await API.answerCheckpoint(
        currentModule.id,
        question.questionId,
        selected.value
      );

      if (!result || typeof result.correct !== 'boolean') {
        throw new Error('The server returned an invalid checkpoint result.');
      }

      if (result.correct) {

        checkpointAwaitingNext = true;

        showCheckpointFeedback(
          `Correct. ${result.explanation || 'Well done.'}`,
          'success'
        );

        const optionsContainer = $('training-checkpoint-options');

        if (optionsContainer) {
          optionsContainer
            .querySelectorAll('input')
            .forEach(input => {
              input.disabled = true;
            });
        }

        // The server, not the browser, confirms completion.
        if (result.checkpointCompleted === true) {
          checkpointCompleted = true;
        }

        if (button) {
          button.disabled = false;

          button.textContent = checkpointCompleted
            ? 'COMPLETE MODULE'
            : 'NEXT QUESTION';
        }

      } else {

        showCheckpointFeedback(
          `Incorrect. ${result.explanation || 'Review the learning material and try again.'}`,
          'error'
        );

        if (button) {
          button.disabled = false;
          button.textContent = 'TRY AGAIN';
        }
      }

    } catch (error) {

      showCheckpointFeedback(error.message, 'error');

      if (button) {
        button.disabled = false;
        button.textContent = 'RETRY ANSWER';
      }

    } finally {
      submittingCheckpoint = false;
    }
  }

  // ==========================================================
  // VERIFY CHECKPOINT COMPLETION
  // ==========================================================

  async function verifyCheckpointCompletion() {

    try {

      if (typeof API.getProgress !== 'function') {
        throw new Error('Progress verification is unavailable.');
      }

      const progress = await API.getProgress();

      const records = Array.isArray(progress.modules)
        ? progress.modules
        : [];

      const record = records.find(
        item => item.module_id === currentModule.id
      );

      if (
        record &&
        record.video_completed === true &&
        record.checkpoint_completed === true
      ) {
        checkpointCompleted = true;
        checkpointAwaitingNext = true;

        const button = $('training-checkpoint-continue');

        if (button) {
          button.disabled = false;
          button.textContent = 'COMPLETE MODULE';
        }

        showCheckpointFeedback(
          'Both checkpoint questions have been recorded successfully.',
          'success'
        );

      } else {

        showCheckpointFeedback(
          'The server has not yet confirmed both checkpoint answers. Please retry.',
          'warning'
        );

        const button = $('training-checkpoint-continue');

        if (button) {
          button.disabled = false;
          button.textContent = 'RETRY VERIFICATION';
        }
      }

    } catch (error) {

      showCheckpointFeedback(
        `Unable to verify completion: ${error.message}`,
        'error'
      );

      const button = $('training-checkpoint-continue');

      if (button) {
        button.disabled = false;
        button.textContent = 'RETRY VERIFICATION';
      }
    }
  }

  // ==========================================================
  // FINISH MODULE
  // ==========================================================

  function finishModule() {

    if (!currentModule || !checkpointCompleted) {
      showStatus(
        'The server has not confirmed completion of both checkpoint questions.',
        'warning'
      );
      return;
    }

    if (moduleComplete) return;

    moduleComplete = true;

    hideElement('training-checkpoint');
    setVideoVisible(false);

    completedModules.add(currentModule.id);

    /*
     * XP is awarded only after the server confirms module completion.
     * It remains separate from assessment scores.
     */
    if (
      !awardedModules.has(currentModule.id) &&
      window.App &&
      typeof window.App.addGameXP === 'function'
    ) {
      window.App.addGameXP(100);
      awardedModules.add(currentModule.id);
    }

    updateModuleProgress();

    // IMPORTANT: Show the original module progression button.
    const button = $('training-complete-button');

    if (button) {
      button.hidden = false;
      button.classList.remove('hidden');
      button.disabled = false;
      button.style.display = '';

      button.textContent =
        currentModuleIndex === MODULES.length - 1
          ? 'CONTINUE TO MISSIONS'
          : 'NEXT TRAINING MODULE';
    }

    setModuleButtonVisible(true);

    showStatus(
      `${currentModule.title} completed. Both checkpoint questions were answered correctly.`,
      'success'
    );
  }

  // ==========================================================
  // OPEN MODULE
  // ==========================================================

  async function openModule(index) {

    if (
      openingModule ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= MODULES.length
    ) {
      return;
    }

    openingModule = true;

    currentModuleIndex = index;
    currentModule = MODULES[index];

    videoEnded = false;
    videoCompleted = false;
    completionRequestSent = false;

    checkpointCompleted = false;
    checkpointAwaitingNext = false;

    moduleComplete = false;
    checkpoints = [];
    currentCheckpointIndex = 0;
    submittingCheckpoint = false;

    hideElement('training-checkpoint');
    setVideoVisible(true);
    setModuleButtonVisible(true);

    const button = $('training-complete-button');

    if (button) {
      button.disabled = true;
      button.textContent = 'WATCH VIDEO TO CONTINUE';
    }

    setText(
      'training-module-number',
      `MODULE ${index + 1} / ${MODULES.length}`
    );

    setText('training-module-title', currentModule.title);
    setText('training-module-description', currentModule.description);
    setText('training-transcript', currentModule.learningPoints);

    updateModuleProgress();
    clearCheckpointFeedback();

    try {

      showStatus(
        `Loading module ${index + 1} of ${MODULES.length}...`,
        'info'
      );

      await createPlayer(currentModule);

      if (button) {
        button.disabled = false;
        button.textContent = 'WATCH VIDEO TO CONTINUE';
      }

      showStatus(
        'Watch the complete training video. The checkpoint questions unlock when playback finishes.',
        'info'
      );

    } catch (error) {

      showStatus(error.message, 'error');

      if (button) {
        button.disabled = true;
        button.textContent = 'VIDEO UNAVAILABLE';
      }

    } finally {
      openingModule = false;
    }
  }

  // ==========================================================
  // NEXT MODULE
  // ==========================================================

  async function nextModule() {

    if (!moduleComplete || !checkpointCompleted) {
      showStatus(
        'Complete the video and both checkpoint questions before proceeding.',
        'warning'
      );
      return;
    }

    if (currentModuleIndex < MODULES.length - 1) {
      await openModule(currentModuleIndex + 1);
      return;
    }

    if (
      window.App &&
      typeof window.App.continueToMissions === 'function'
    ) {
      await window.App.continueToMissions();
    } else {
      showStatus(
        'The mission progression function is unavailable.',
        'error'
      );
    }
  }

  // ==========================================================
  // EVENT BINDING
  // ==========================================================

  function bindEvents() {

    const videoButton = $('training-complete-button');

    if (
      videoButton &&
      videoButton.dataset.trainingBound !== 'true'
    ) {

      videoButton.addEventListener('click', async () => {

        if (moduleComplete) {
          await nextModule();
          return;
        }

        if (videoCompleted && checkpoints.length === 0) {
          const loaded = await loadCheckpoints();

          if (!loaded) {
            videoButton.disabled = false;
            videoButton.textContent = 'RETRY CHECKPOINT LOADING';
          }

          return;
        }

        if (videoEnded && !videoCompleted) {
          await handleVideoEnded();
          return;
        }

        showStatus(
          'You must watch the complete video before continuing.',
          'warning'
        );
      });

      videoButton.dataset.trainingBound = 'true';
    }

    const checkpointButton = $('training-checkpoint-continue');

    if (
      checkpointButton &&
      checkpointButton.dataset.trainingBound !== 'true'
    ) {

      checkpointButton.addEventListener(
        'click',
        submitCheckpoint
      );

      checkpointButton.dataset.trainingBound = 'true';
    }
  }

  // ==========================================================
  // INITIALISATION
  // ==========================================================

  async function initialise() {
    bindEvents();
    await openModule(0);
  }

  // ==========================================================
  // PUBLIC INTERFACE
  // ==========================================================

  return {
    initialise,
    bindEvents,
    openModule,
    nextModule,

    getModules() {
      return MODULES.map(module => ({
        id: module.id,
        title: module.title
      }));
    }
  };

})();

// Make the training controller available to app.js.
window.Training = Training;
