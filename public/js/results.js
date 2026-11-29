/*
 * ============================================================
 * HUMAN FIREWALL - CyT-AL3
 * Results and Performance Controller
 *
 * Reads saved assessment results from the backend.
 * Uses the existing results layout in index.html.
 * Does not calculate or modify assessment scores.
 * ============================================================
 */

'use strict';

const Results = (() => {
  const state = {
    loading: false,
    loaded: false,
    observer: null
  };

  const $ = id => document.getElementById(id);

  // ----------------------------------------------------------
  // DOM HELPERS
  // ----------------------------------------------------------

  function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = String(value);
  }

  function showMessage(message, type = 'warning') {
    const element = $('results-message');
    if (!element) return;

    element.textContent = message;
    element.className = `feedback ${type}`;
    element.hidden = false;
  }

  function clearMessage() {
    const element = $('results-message');
    if (!element) return;

    element.textContent = '';
    element.className = 'feedback hidden';
    element.hidden = true;
  }

  function formatScore(result) {
    if (!result || result.status !== 'completed') return '--';

    const score = Number(result.score);
    const total = Number(result.question_count ?? result.total);

    if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0) {
      return '--';
    }

    const percentage = Number(result.percentage);

    if (Number.isFinite(percentage)) {
      return `${score}/${total} (${Math.round(percentage)}%)`;
    }

    return `${score}/${total}`;
  }

  function getPercentage(result) {
    if (!result || result.status !== 'completed') return null;

    const supplied = Number(result.percentage);

    if (Number.isFinite(supplied)) {
      return supplied;
    }

    const score = Number(result.score);
    const total = Number(result.question_count ?? result.total);

    if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0) {
      return null;
    }

    return (score / total) * 100;
  }

  function getAssessment(assessments, type) {
    if (!Array.isArray(assessments)) return null;

    const matching = assessments.filter(item =>
      (item.assessment_type || item.assessmentType) === type &&
      item.status === 'completed'
    );

    return matching.length ? matching[matching.length - 1] : null;
  }

  // ----------------------------------------------------------
  // RANK INFORMATION
  // ----------------------------------------------------------

  function getRankDescription(percentage) {
    if (percentage === null) return '';

    if (percentage < 50) {
      return 'Continue developing your cybersecurity awareness. The required pass mark is 50%.';
    }

    if (percentage < 60) {
      return 'You have achieved the Cyber Recruit level.';
    }

    if (percentage < 70) {
      return 'You have demonstrated developing cybersecurity awareness as a Threat Hunter.';
    }

    if (percentage < 80) {
      return 'You have demonstrated strong cybersecurity awareness as a Cyber Sentinel.';
    }

    if (percentage < 90) {
      return 'You have demonstrated very strong cybersecurity awareness as a Cyber Guardian.';
    }

    return 'You have achieved the highest cybersecurity rank: Cyber Overlord.';
  }

  function renderRank(finalResult) {
    if (!finalResult) {
      setText('result-rank', 'Awaiting assessment');
      setText('result-description', 'A completed final assessment is required to determine your rank.');
      return;
    }

    const rank = finalResult.rank_title ||
      finalResult.rankTitle ||
      'Unranked';

    setText('result-rank', rank);
    setText(
      'result-description',
      getRankDescription(getPercentage(finalResult))
    );
  }

  // ----------------------------------------------------------
  // KNOWLEDGE IMPROVEMENT
  // ----------------------------------------------------------

  function renderImprovement(pre, post) {
    const before = getPercentage(pre);
    const after = getPercentage(post);

    if (before === null || after === null) {
      setText(
        'result-improvement',
        'Knowledge improvement will appear after both pre-training and post-training assessments are completed.'
      );
      return;
    }

    const difference = after - before;
    const formatted = `${Math.abs(difference).toFixed(1)} percentage points`;

    if (difference > 0) {
      setText('result-improvement', `Your knowledge improved by ${formatted}.`);
    } else if (difference < 0) {
      setText('result-improvement', `Your score decreased by ${formatted}.`);
    } else {
      setText('result-improvement', 'Your assessment performance remained unchanged.');
    }
  }

  // ----------------------------------------------------------
  // TOPIC PERFORMANCE
  // Backend returns an object:
  // {
  //   password_security: { correct: 2, total: 3 },
  //   phishing: { correct: 3, total: 4 }
  // }
  // ----------------------------------------------------------

  function renderTopics(finalResult) {
    const container = $('result-topic-breakdown');
    if (!container) return;

    container.replaceChildren();

    const breakdown = finalResult && finalResult.topicBreakdown;

    if (!breakdown || typeof breakdown !== 'object') {
      container.textContent = 'Topic results are not available.';
      return;
    }

    const topics = Array.isArray(breakdown)
      ? breakdown
      : Object.entries(breakdown).map(([name, values]) => ({
          topic: name,
          correct: values.correct,
          total: values.total
        }));

    if (!topics.length) {
      container.textContent = 'Topic results are not available.';
      return;
    }

    topics.forEach(topic => {
      const correct = Number(topic.correct ?? topic.score);
      const total = Number(topic.total);

      if (!Number.isFinite(correct) || !Number.isFinite(total) || total <= 0) {
        return;
      }

      const percentage = Math.round((correct / total) * 100);

      const row = document.createElement('div');
      row.className = 'topic-performance';

      const heading = document.createElement('div');
      heading.className = 'topic-performance-header';

      const name = document.createElement('strong');
      name.textContent = String(topic.topic || topic.name || 'General')
        .replaceAll('_', ' ')
        .replace(/\b\w/g, character => character.toUpperCase());

      const score = document.createElement('span');
      score.textContent = `${correct}/${total} (${percentage}%)`;

      heading.append(name, score);

      const track = document.createElement('div');
      track.className = 'results-progress-track';

      const fill = document.createElement('div');
      fill.className = 'results-progress-fill';
      fill.style.width = `${Math.max(0, Math.min(100, percentage))}%`;

      track.appendChild(fill);
      row.append(heading, track);
      container.appendChild(row);
    });

    if (!container.children.length) {
      container.textContent = 'Topic results are not available.';
    }
  }

  // ----------------------------------------------------------
  // LEADERBOARD
  // ----------------------------------------------------------

  function formatTime(seconds) {
    const value = Number(seconds);

    if (!Number.isFinite(value) || value < 0) return '--';

    const minutes = Math.floor(value / 60);
    const remaining = value % 60;

    return `${minutes}m ${remaining}s`;
  }

  function renderLeaderboard(records) {
    const body = $('leaderboard-body');
    if (!body) return;

    body.replaceChildren();

    if (!Array.isArray(records) || !records.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');

      cell.colSpan = 5;
      cell.textContent = 'No completed final assessments are currently available.';

      row.appendChild(cell);
      body.appendChild(row);
      return;
    }

    records.forEach((participant, index) => {
      const row = document.createElement('tr');

      const values = [
        participant.rank ?? index + 1,
        participant.username || participant.participant_code || 'Participant',
        Number.isFinite(Number(participant.final_score))
          ? `${Math.round(Number(participant.final_score))}%`
          : '--',
        participant.rank_title || participant.rankTitle || 'Unranked',
        formatTime(participant.time_seconds ?? participant.timeSeconds)
      ];

      values.forEach(value => {
        const cell = document.createElement('td');
        cell.textContent = String(value);
        row.appendChild(cell);
      });

      body.appendChild(row);
    });
  }

  // ----------------------------------------------------------
  // DISPLAY SAVED RESULTS
  // ----------------------------------------------------------

  function displayResults(progress, leaderboard) {
    const assessments = progress.assessments || [];

    const pre = getAssessment(assessments, 'pre');
    const post = getAssessment(assessments, 'post');
    const finalResult = getAssessment(assessments, 'final');

    setText('result-pre-score', formatScore(pre));
    setText('result-post-score', formatScore(post));
    setText('result-final-score', formatScore(finalResult));

    // XP is a separate gameplay measure. Do not invent or derive it
    // from assessment scores.
    if (!$('result-game-xp')) {
      console.warn('The result-game-xp element was not found.');
    }

    renderImprovement(pre, post);
    renderRank(finalResult);
    renderTopics(finalResult);
    renderLeaderboard(leaderboard);

    state.loaded = true;
  }

  // ----------------------------------------------------------
  // LOAD FROM BACKEND
  // ----------------------------------------------------------

  async function initialise() {
    if (state.loading) return;

    if (!window.API || typeof API.getProgress !== 'function') {
      showMessage('The progress API is unavailable. Please refresh and try again.');
      return;
    }

    state.loading = true;
    clearMessage();

    try {
      // Progress is session-authenticated and includes completed
      // pre, post and final assessment records.
      const progress = await API.getProgress();

      if (!progress || !Array.isArray(progress.assessments)) {
        throw new Error('The server returned an unexpected assessment progress response.');
      }

      let leaderboard = [];

      try {
        const response = await API.getLeaderboard();

        if (Array.isArray(response)) {
          leaderboard = response;
        } else if (response && Array.isArray(response.leaderboard)) {
          leaderboard = response.leaderboard;
        }
      } catch (error) {
        console.error('Leaderboard loading failed:', error);
        showMessage('Your assessment results loaded, but the leaderboard is temporarily unavailable.', 'warning');
      }

      displayResults(progress, leaderboard);

      if (!progress.assessments.some(item => item.status === 'completed')) {
        showMessage('No completed assessment records were returned for this session. Your scores have not been fabricated.', 'warning');
      }
    } catch (error) {
      console.error('Results loading failed:', error);

      showMessage(
        error && error.message
          ? error.message
          : 'Unable to retrieve your saved assessment results.',
        'warning'
      );
    } finally {
      state.loading = false;
    }
  }

  // ----------------------------------------------------------
  // AUTOMATIC RESULTS SCREEN DETECTION
  // ----------------------------------------------------------

  function isResultsVisible() {
    const screen = $('screen-results');

    return Boolean(
      screen &&
      !screen.classList.contains('hidden') &&
      screen.classList.contains('active')
    );
  }

  function bindScreenObserver() {
    const screen = $('screen-results');

    if (!screen || state.observer) return;

    state.observer = new MutationObserver(() => {
      if (isResultsVisible()) {
        initialise();
      }
    });

    state.observer.observe(screen, {
      attributes: true,
      attributeFilter: ['class', 'style']
    });

    if (isResultsVisible()) {
      initialise();
    }
  }

  function bindEvents() {
    bindScreenObserver();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    bindEvents();
  }

  return {
    initialise,
    bindEvents
  };
})();

window.Results = Results;
