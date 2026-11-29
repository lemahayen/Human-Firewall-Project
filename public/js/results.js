
/*
 * ============================================================
 * HUMAN FIREWALL
 * Results and Performance Controller
 *
 * Assessment scores and leaderboard records are supplied by
 * the backend. This file does not calculate or modify scores.
 * ============================================================
 */

'use strict';

const Results = (() => {
  const state = {
    data: null,
    leaderboard: [],
    loading: false,
    loaded: false,
    leaderboardUnavailable: false
  };

  const $ = id => document.getElementById(id);

  // ----------------------------------------------------------
  // DOM HELPERS
  // ----------------------------------------------------------

  function createElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) element.className = className;
    if (text !== undefined && text !== null) {
      element.textContent = String(text);
    }

    return element;
  }

  function getContainer() {
    let container = $('results-container');

    if (container) return container;

    const screen = $('screen-results');

    if (!screen) {
      throw new Error('The results screen was not found in index.html.');
    }

    container = document.createElement('div');
    container.id = 'results-container';
    screen.appendChild(container);

    return container;
  }

  function createSection(title, description) {
    const section = createElement('section', 'results-section');
    section.appendChild(createElement('h3', '', title));

    if (description) {
      section.appendChild(createElement('p', '', description));
    }

    return section;
  }

  function createProgressBar(percentage) {
    const safe = Math.max(0, Math.min(100, Number(percentage) || 0));
    const wrapper = createElement('div', 'results-progress');
    const track = createElement('div', 'results-progress-track');
    const fill = createElement('div', 'results-progress-fill');

    fill.style.width = `${safe}%`;
    track.appendChild(fill);
    wrapper.appendChild(track);

    return wrapper;
  }

  function createStatBox(title, value, description) {
    const box = createElement('div', 'stat-box');
    box.appendChild(createElement('h3', '', value));
    box.appendChild(createElement('p', '', title));

    if (description) {
      box.appendChild(createElement('small', '', description));
    }

    return box;
  }

  // ----------------------------------------------------------
  // ASSESSMENT DATA HELPERS
  // ----------------------------------------------------------

  function firstDefined(object, keys) {
    if (!object) return undefined;

    for (const key of keys) {
      if (object[key] !== undefined && object[key] !== null) {
        return object[key];
      }
    }

    return undefined;
  }

  function getScore(result) {
    const value = firstDefined(result, ['score', 'correct']);
    if (value === undefined || value === '') return null;

    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function getTotal(result) {
    const value = firstDefined(result, ['total', 'questionCount', 'question_count']);
    if (value === undefined || value === '') return null;

    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
  }

  function getPercentage(result) {
    if (!result) return null;

    const supplied = firstDefined(result, ['percentage', 'percent']);
    if (supplied !== undefined && supplied !== '') {
      const number = Number(supplied);
      return Number.isFinite(number)
        ? Math.max(0, Math.min(100, number))
        : null;
    }

    const score = getScore(result);
    const total = getTotal(result);

    if (score === null || total === null) return null;
    return Math.round((score / total) * 100);
  }

  function getRank(result) {
    return firstDefined(result, ['rankTitle', 'rank_title', 'rank']) || 'Unranked';
  }

  function getTopicBreakdown(result) {
    const value = firstDefined(result, ['topicBreakdown', 'topic_breakdown']);
    return Array.isArray(value) ? value : [];
  }

  function getTopicName(topic) {
    return firstDefined(topic, ['topic', 'name', 'category']) || 'General';
  }

  function getTopicScore(topic) {
    const number = Number(topic && topic.score);
    return Number.isFinite(number) ? number : 0;
  }

  function getTopicTotal(topic) {
    const number = Number(topic && topic.total);
    return Number.isFinite(number) ? number : 0;
  }

  function getTopicPercentage(topic) {
    const supplied = firstDefined(topic, ['percentage', 'percent']);

    if (supplied !== undefined && supplied !== '') {
      const number = Number(supplied);
      return Number.isFinite(number)
        ? Math.max(0, Math.min(100, number))
        : 0;
    }

    const total = getTopicTotal(topic);
    return total > 0
      ? Math.round((getTopicScore(topic) / total) * 100)
      : 0;
  }

  function calculateImprovement(pre, post) {
    const before = getPercentage(pre);
    const after = getPercentage(post);

    return before === null || after === null
      ? null
      : after - before;
  }

  // ----------------------------------------------------------
  // ASSESSMENT COMPARISON
  // ----------------------------------------------------------

  function renderAssessmentComparison(pre, post, finalResult) {
    const section = createSection(
      'Assessment Performance',
      'Compare your knowledge before and after the training programme.'
    );

    const grid = createElement('div', 'stats-grid');
    const assessments = [
      {
        title: 'Pre-training assessment',
        result: pre,
        description: 'Baseline knowledge'
      },
      {
        title: 'Post-training assessment',
        result: post,
        description: 'Knowledge after training'
      },
      {
        title: 'Final assessment',
        result: finalResult,
        description: 'Scenario-based evaluation'
      }
    ];

    assessments.forEach(item => {
      const percentage = getPercentage(item.result);

      grid.appendChild(createStatBox(
        item.title,
        percentage === null ? 'N/A' : `${Math.round(percentage)}%`,
        item.description
      ));
    });

    section.appendChild(grid);

    const improvement = calculateImprovement(pre, post);

    if (improvement !== null) {
      let message;

      if (improvement > 0) {
        message = `Your assessment performance improved by ${improvement} percentage points.`;
      } else if (improvement < 0) {
        message = `Your assessment performance decreased by ${Math.abs(improvement)} percentage points.`;
      } else {
        message = 'Your assessment performance remained unchanged.';
      }

      section.appendChild(createElement('p', 'results-improvement', message));
    }

    return section;
  }

  // ----------------------------------------------------------
  // FINAL RESULT
  // ----------------------------------------------------------

  function renderFinalResult(finalResult) {
    const section = createSection(
      'Final Assessment Outcome',
      'Your final assessment was evaluated by the server.'
    );

    if (!finalResult) {
      section.appendChild(createElement(
        'p',
        '',
        'Final assessment results are not available.'
      ));
      return section;
    }

    const percentage = getPercentage(finalResult);
    const passed = finalResult.passed === true;
    const status = createElement(
      'div',
      passed ? 'feedback success' : 'feedback warning',
      passed
        ? 'PASS - Assessment completed successfully'
        : 'NOT PASSED - The required pass mark was not achieved'
    );

    section.appendChild(status);

    if (percentage !== null) {
      section.appendChild(createProgressBar(percentage));
      section.appendChild(createElement(
        'p',
        '',
        `Final score: ${Math.round(percentage)}%`
      ));
    }

    const passMark = firstDefined(finalResult, ['passMark', 'pass_mark']);
    section.appendChild(createElement(
      'p',
      '',
      `Pass mark: ${passMark === undefined ? 50 : passMark}%`
    ));

    section.appendChild(createElement(
      'p',
      '',
      `Final rank: ${getRank(finalResult)}`
    ));

    return section;
  }

  // ----------------------------------------------------------
  // TOPIC PERFORMANCE
  // ----------------------------------------------------------

  function renderTopicPerformance(finalResult) {
    const section = createSection(
      'Topic Performance',
      'Review your performance across the cybersecurity topics.'
    );

    const topics = getTopicBreakdown(finalResult);

    if (!topics.length) {
      section.appendChild(createElement(
        'p',
        '',
        'Topic-level performance data is not available.'
      ));
      return section;
    }

    topics.forEach(topic => {
      const percentage = getTopicPercentage(topic);
      const row = createElement('div', 'topic-performance');
      const header = createElement('div', 'topic-performance-header');

      header.appendChild(createElement('strong', '', getTopicName(topic)));
      header.appendChild(createElement(
        'span',
        '',
        `${getTopicScore(topic)} / ${getTopicTotal(topic)} (${Math.round(percentage)}%)`
      ));

      row.appendChild(header);
      row.appendChild(createProgressBar(percentage));
      section.appendChild(row);
    });

    return section;
  }

  // ----------------------------------------------------------
  // LEADERBOARD
  // ----------------------------------------------------------

  function getParticipantDisplayName(participant) {
    /*
     * Prefer the participant's chosen public display name.
     * Fall back to a composed name, then to the pseudonymous code.
     * This also supports older leaderboard records.
     */
    const displayName = firstDefined(participant, [
      'displayName',
      'display_name',
      'participantName',
      'participant_name',
      'name'
    ]);

    if (typeof displayName === 'string' && displayName.trim()) {
      return displayName.trim();
    }

    const firstName = firstDefined(participant, ['firstName', 'first_name']);
    const lastName = firstDefined(participant, ['lastName', 'last_name']);
    const composedName = [firstName, lastName]
      .filter(value => typeof value === 'string' && value.trim())
      .join(' ')
      .trim();

    if (composedName) return composedName;

    return firstDefined(participant, [
      'participantCode',
      'participant_code',
      'username'
    ]) || 'Participant';
  }

  function getLeaderboardScore(participant) {
    const value = firstDefined(participant, [
      'finalScore',
      'final_score',
      'percentage',
      'score'
    ]);

    if (value === undefined || value === '') return 'N/A';

    const number = Number(value);
    return Number.isFinite(number)
      ? `${Math.round(number)}%`
      : String(value);
  }

  function renderLeaderboard() {
    const section = createSection(
      'Cyber Defence Leaderboard',
      'Participants are displayed using their selected public name or pseudonymous code.'
    );

    if (state.leaderboardUnavailable) {
      section.appendChild(createElement(
        'p',
        'feedback warning',
        'The leaderboard could not be loaded. Your assessment results are still available.'
      ));
      return section;
    }

    if (!state.leaderboard.length) {
      section.appendChild(createElement(
        'p',
        '',
        'No completed assessment records are currently available for the leaderboard.'
      ));
      return section;
    }

    const table = document.createElement('table');
    table.className = 'results-leaderboard';

    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');

    ['Rank', 'Participant', 'Final score', 'Cybersecurity title']
      .forEach(label => headerRow.appendChild(createElement('th', '', label)));

    thead.appendChild(headerRow);

    const tbody = document.createElement('tbody');

    state.leaderboard.forEach((participant, index) => {
      const row = document.createElement('tr');

      const rank = firstDefined(participant, ['rank', 'position']) ?? index + 1;
      const title = firstDefined(participant, [
        'rankTitle',
        'rank_title',
        'title'
      ]) || 'Unranked';

      [
        rank,
        getParticipantDisplayName(participant),
        getLeaderboardScore(participant),
        title
      ].forEach(value => {
        row.appendChild(createElement('td', '', value));
      });

      tbody.appendChild(row);
    });

    table.append(thead, tbody);
    section.appendChild(table);

    return section;
  }

  // ----------------------------------------------------------
  // COMPLETE RESULTS PAGE
  // ----------------------------------------------------------

  function render() {
    if (!state.data) return;

    const container = getContainer();
    container.replaceChildren();

    const panel = createElement('div', 'panel');

    panel.appendChild(createElement(
      'h2',
      '',
      'Your Human Firewall Results'
    ));

    panel.appendChild(createElement(
      'p',
      '',
      'Your cybersecurity awareness training results are shown below.'
    ));

    panel.appendChild(renderAssessmentComparison(
      state.data.pre,
      state.data.post,
      state.data.final
    ));

    panel.appendChild(renderFinalResult(state.data.final));
    panel.appendChild(renderTopicPerformance(state.data.final));
    panel.appendChild(renderLeaderboard());

    const logoutButton = createElement(
      'button',
      'btn secondary',
      'END TRAINING SESSION'
    );

    logoutButton.id = 'results-logout';
    logoutButton.type = 'button';

    logoutButton.addEventListener('click', () => {
      if (window.App && typeof window.App.logout === 'function') {
        window.App.logout();
      }
    });

    panel.appendChild(logoutButton);
    container.appendChild(panel);
  }

  // ----------------------------------------------------------
  // LOAD RESULTS
  // ----------------------------------------------------------

  async function initialise() {
    if (state.loading) return;

    state.loading = true;

    const container = getContainer();
    container.replaceChildren();

    const loadingPanel = createElement('div', 'panel');
    loadingPanel.appendChild(createElement(
      'p',
      '',
      'Preparing your cybersecurity performance report...'
    ));
    container.appendChild(loadingPanel);

    try {
      const appState = window.App ? window.App.state : null;

      if (!appState || !appState.assessmentResults) {
        throw new Error('Assessment results could not be accessed.');
      }

      state.data = {
        pre: appState.assessmentResults.pre || null,
        post: appState.assessmentResults.post || null,
        final: appState.assessmentResults.final || null
      };

      if (!state.data.final) {
        throw new Error('Your final assessment has not been completed.');
      }

      state.leaderboardUnavailable = false;

      try {
        const response = await API.getLeaderboard();

        if (Array.isArray(response)) {
          state.leaderboard = response;
        } else if (response && Array.isArray(response.leaderboard)) {
          state.leaderboard = response.leaderboard;
        } else {
          state.leaderboard = [];
        }
      } catch (error) {
        state.leaderboard = [];
        state.leaderboardUnavailable = true;
      }

      state.loaded = true;
      render();
    } catch (error) {
      container.replaceChildren();

      const panel = createElement('div', 'panel');
      panel.appendChild(createElement('h2', '', 'Results unavailable'));
      panel.appendChild(createElement(
        'p',
        '',
        error && error.message
          ? error.message
          : 'Unable to prepare your results.'
      ));

      const retryButton = createElement('button', 'btn primary', 'TRY AGAIN');
      retryButton.type = 'button';
      retryButton.addEventListener('click', initialise);

      panel.appendChild(retryButton);
      container.appendChild(panel);
    } finally {
      state.loading = false;
    }
  }

  return {
    initialise,
    render
  };
})();

window.Results = Results;
