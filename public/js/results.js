'use strict';

const Results = (() => {
  let loading = false;
  let observer = null;
  const $ = id => document.getElementById(id);

  function showMessage(message) {
    const element = $('results-message');
    if (!element) return;
    element.textContent = message;
    element.className = 'feedback warning';
    element.hidden = false;
  }

  function renderScore(assessments) {
    const target = $('result-final-score');
    if (!target) return;

    const records = Array.isArray(assessments)
      ? assessments.filter(item =>
          (item.assessment_type || item.assessmentType) === 'final' &&
          item.status === 'completed')
      : [];
    const record = records.length ? records[records.length - 1] : null;

    if (!record) {
      target.textContent = 'Not available';
      showMessage('The completed final assessment score could not be retrieved. Please contact the project administrator.');
      return;
    }

    const score = Number(record.score);
    const total = Number(record.question_count ?? record.total);
    const percentage = Number(record.percentage);

    if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0) {
      target.textContent = 'Not available';
      showMessage('The server returned an invalid final assessment score.');
      return;
    }

    target.textContent = `${score} / ${total}${Number.isFinite(percentage) ? ` (${Math.round(percentage)}%)` : ''}`;
  }

  async function initialise() {
    if (loading) return;
    loading = true;
    try {
      const progress = await API.getProgress();
      if (!progress || !Array.isArray(progress.assessments)) {
        throw new Error('The server returned an unexpected assessment response.');
      }
      renderScore(progress.assessments);
    } catch (error) {
      showMessage(error.message || 'Unable to retrieve your final assessment score.');
    } finally {
      loading = false;
    }
  }

  function isResultsVisible() {
    const screen = $('screen-results');
    return Boolean(screen && screen.classList.contains('active') && !screen.classList.contains('hidden'));
  }

  function bindEvents() {
    const screen = $('screen-results');
    if (!screen || observer) return;
    observer = new MutationObserver(() => {
      if (isResultsVisible()) initialise();
    });
    observer.observe(screen, { attributes:true, attributeFilter:['class','style'] });
    if (isResultsVisible()) initialise();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    bindEvents();
  }

  return { initialise, bindEvents };
})();

window.Results = Results;
