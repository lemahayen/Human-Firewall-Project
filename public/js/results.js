/*
 * HUMAN FIREWALL - CyT-AL3
 * Participant results controller.
 * Individual participant results only; no public leaderboard is provided.
 */
'use strict';

const Results = (() => {
  let loading = false;
  let observer = null;
  let previewMode = false;
  const $ = id => document.getElementById(id);

  function showMessage(message) {
    const element = $('results-message');
    if (!element) return;
    element.textContent = message;
    element.className = 'feedback warning';
    element.classList.remove('hidden');
  }

  function assessmentFor(assessments, type) {
    if (!Array.isArray(assessments)) return null;
    const records = assessments.filter(record =>
      (record.assessment_type || record.assessmentType) === type &&
      record.status === 'completed'
    );
    return records.length ? records[records.length - 1] : null;
  }

  function percentage(record) {
    if (!record) return null;
    const value = Number(record.percentage);
    if (Number.isFinite(value)) return value;
    const score = Number(record.score);
    const total = Number(record.question_count ?? record.total);
    return Number.isFinite(score) && Number.isFinite(total) && total > 0
      ? (score / total) * 100 : null;
  }

  function scoreText(record) {
    if (!record) return 'Not available';
    const score = Number(record.score);
    const total = Number(record.question_count ?? record.total);
    const pct = percentage(record);
    if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0) return 'Not available';
    return `${score} / ${total}${pct !== null ? ` (${Math.round(pct)}%)` : ''}`;
  }

  function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value;
  }

  function renderImprovement(pre, post) {
    const before = percentage(pre);
    const after = percentage(post);
    if (before === null || after === null) {
      setText('result-improvement', 'Improvement data is not available.');
      return;
    }
    const difference = after - before;
    if (difference > 0) {
      setText('result-improvement', `Your score improved by ${difference.toFixed(1)} percentage points, from ${before.toFixed(1)}% to ${after.toFixed(1)}%.`);
    } else if (difference < 0) {
      setText('result-improvement', `Your score changed by ${Math.abs(difference).toFixed(1)} percentage points, from ${before.toFixed(1)}% to ${after.toFixed(1)}%.`);
    } else {
      setText('result-improvement', `Your score remained at ${after.toFixed(1)}% across both assessments.`);
    }
  }

  function renderRank(record) {
    if (!record) {
      setText('result-rank', 'Not available');
      setText('result-description', 'Your final assessment rank could not be retrieved.');
      return;
    }
    const rank = record.rank_title || record.rankTitle || 'Rank unavailable';
    const pct = percentage(record);
    setText('result-rank', rank);
    setText('result-description', pct === null
      ? 'Your rank is based on your final assessment result.'
      : `Final assessment result: ${Math.round(pct)}%. Your rank is calculated using the programme assessment bands.`);
  }

  function renderTopics(record) {
    const target = $('result-topic-breakdown');
    if (!target) return;
    const breakdown = record && (record.topicBreakdown || record.topic_breakdown);
    if (!breakdown || typeof breakdown !== 'object' || !Object.keys(breakdown).length) {
      target.textContent = 'Topic performance is not available for this assessment.';
      return;
    }

    const list = document.createElement('div');
    list.className = 'topic-results';
    Object.entries(breakdown).forEach(([topic, result]) => {
      const correct = Number(result && result.correct);
      const total = Number(result && result.total);
      if (!Number.isFinite(correct) || !Number.isFinite(total) || total <= 0) return;
      const item = document.createElement('div');
      item.className = 'progressline';
      const label = document.createElement('span');
      label.textContent = topic.replace(/[_-]+/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
      const score = document.createElement('strong');
      score.textContent = `${correct} / ${total}`;
      item.append(label, score);
      list.appendChild(item);
    });
    target.replaceChildren(list);
    if (!list.children.length) target.textContent = 'Topic performance is not available for this assessment.';
  }

  function render(assessments) {
    const pre = assessmentFor(assessments, 'pre');
    const post = assessmentFor(assessments, 'post');
    const finalRecord = assessmentFor(assessments, 'final');
    setText('result-pre-score', scoreText(pre));
    setText('result-post-score', scoreText(post));
    setText('result-final-score', scoreText(finalRecord));
    renderImprovement(pre, post);
    renderRank(finalRecord);
    renderTopics(finalRecord);
    if (!finalRecord) showMessage('Your final assessment result could not be retrieved. Please contact the project administrator.');
  }

  async function initialise() {
    if (loading) return;
    loading = true;
    try {
      const progress = await API.getProgress();
      if (!progress || !Array.isArray(progress.assessments)) {
        throw new Error('The server returned an unexpected assessment response.');
      }
      render(progress.assessments);
    } catch (error) {
      showMessage(error.message || 'Unable to retrieve your assessment results.');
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
      if (!previewMode && isResultsVisible()) initialise();
    });
    observer.observe(screen, { attributes:true, attributeFilter:['class','style'] });
    if (isResultsVisible()) initialise();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindEvents);
  else bindEvents();


  function renderPreview() {
    previewMode = true;
    if (observer) observer.disconnect();

    const sample = [
      { assessment_type:'pre', status:'completed', score:2, question_count:6 },
      { assessment_type:'post', status:'completed', score:5, question_count:6 },
      {
        assessment_type:'final', status:'completed', score:8, question_count:10,
        rank_title:'Cyber Guardian',
        topic_breakdown:{
          password_security:{correct:3,total:3},
          phishing:{correct:3,total:4},
          secure_data_handling:{correct:2,total:3}
        }
      }
    ];
    render(sample);
    const surveyButton = $('feedback-survey-button');
    if (surveyButton) {
      surveyButton.setAttribute('aria-disabled','true');
      surveyButton.dataset.previewDisabled = 'true';
      surveyButton.addEventListener('click', event => {
        event.preventDefault();
        event.stopImmediatePropagation();
        showMessage('The feedback survey is disabled in preview mode. No participant session or record has been changed.');
      }, { once:true, capture:true });
    }
    const message = $('results-message');
    if (message) {
      message.textContent = 'PREVIEW MODE: These are sample results for layout testing only. No participant data has been accessed or changed.';
      message.className = 'feedback warning';
      message.classList.remove('hidden');
    }
  }

  return { initialise, bindEvents, renderPreview };
})();

window.Results = Results;
