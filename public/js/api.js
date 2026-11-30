/*
 * HUMAN FIREWALL
 * API communication layer
 *
 * Handles communication between the frontend and backend.
 * Protected requests use the pseudonymous session token.
 * Supports both decision-based missions and the interactive
 * Phishing Detective findings submission.
 */

'use strict';

const API = (() => {
  const BASE_URL = '/api/v2';
  const TOKEN_KEY = 'hf_session_token';
  const CODE_KEY = 'hf_participant_code';

  // =========================================================
  // SESSION MANAGEMENT
  // =========================================================

  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY);
  }

  function getParticipantCode() {
    return sessionStorage.getItem(CODE_KEY);
  }

  function saveSession(data) {
    if (
      !data ||
      typeof data.sessionToken !== 'string' ||
      typeof data.participantCode !== 'string'
    ) {
      throw new Error('The server returned incomplete session information.');
    }

    sessionStorage.setItem(TOKEN_KEY, data.sessionToken);
    sessionStorage.setItem(CODE_KEY, data.participantCode);
  }

  function clearSession() {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(CODE_KEY);
  }

  // =========================================================
  // HTTP REQUEST HANDLING
  // =========================================================

  async function request(url, options = {}, authenticated = true) {
    const headers = {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    };

    if (authenticated) {
      const token = getToken();

      if (!token) {
        throw new Error('Your session has expired. Please register again.');
      }

      headers.Authorization = `Bearer ${token}`;
    }

    let response;

    try {
      response = await fetch(url, {
        ...options,
        headers,
        cache: 'no-store'
      });
    } catch {
      throw new Error(
        'Unable to connect to the server. Check your connection and try again.'
      );
    }

    let data = {};
    const responseText = await response.text();

    if (responseText) {
      try {
        data = JSON.parse(responseText);
      } catch {
        throw new Error('The server returned an invalid response.');
      }
    }

    if (!response.ok) {
      if (response.status === 401) {
        clearSession();
      }

      throw new Error(
        data.error || data.message || `Request failed (${response.status}).`
      );
    }

    return data;
  }

  function post(url, body, authenticated = true) {
    return request(
      url,
      {
        method: 'POST',
        body: JSON.stringify(body)
      },
      authenticated
    );
  }

  function safeId(value, label) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new Error(`${label} is missing or invalid.`);
    }
    return encodeURIComponent(value);
  }

  // =========================================================
  // MISSION SUBMISSION NORMALISATION
  // =========================================================

  function buildMissionSubmission(payload) {
    // Existing missions submit an array of decision answers.
    // Keep the established backend request shape unchanged.
    if (Array.isArray(payload)) {
      return { decisions: payload };
    }

    // Interactive mission payloads are passed through using
    // their game-specific shape. The backend validates every action.
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      if (Array.isArray(payload.findings)) {
        const findings = [...new Set(payload.findings)];
        if (findings.length !== payload.findings.length ||
            findings.some(id => typeof id !== 'string' || !id.trim())) {
          throw new Error('The phishing investigation contains invalid or duplicate findings.');
        }
        return {
          findings,
          response:typeof payload.response === 'string' ? payload.response : 'report'
        };
      }

      if (Array.isArray(payload.sequence)) {
        if (payload.sequence.some(id => typeof id !== 'string' || !id.trim())) {
          throw new Error('The incident-response sequence is invalid.');
        }
        return { sequence:[...payload.sequence] };
      }

      if (Array.isArray(payload.placements)) {
        if (payload.placements.some(item =>
          !item ||
          typeof item.itemId !== 'string' ||
          typeof item.categoryId !== 'string'
        )) {
          throw new Error('The data-classification placements are invalid.');
        }
        return {
          placements:payload.placements.map(item => ({
            itemId:item.itemId,
            categoryId:item.categoryId
          }))
        };
      }
    }

    throw new Error('The mission submission is invalid.');
  }

  // =========================================================
  // PUBLIC API METHODS
  // =========================================================

  return {
    // -------------------------------------------------------
    // Session
    // -------------------------------------------------------

    getToken,
    getParticipantCode,
    clearSession,

    async register(consentOrDetails) {
      // Supports the original register(true) call and a future
      // registration form that sends a details object.
      const body = typeof consentOrDetails === 'boolean'
        ? { consentAccepted: consentOrDetails }
        : consentOrDetails && typeof consentOrDetails === 'object'
          ? { ...consentOrDetails }
          : { consentAccepted: false };

      const data = await post(`${BASE_URL}/register`, body, false);
      saveSession(data);
      return data;
    },

    getSession() {
      return request(`${BASE_URL}/session`);
    },

    endSession() {
      return post(`${BASE_URL}/session/complete`, {});
    },

    // -------------------------------------------------------
    // Assessments
    // -------------------------------------------------------

    startAssessment(type) {
      return post(
        `${BASE_URL}/assessments/${safeId(type, 'Assessment type')}/start`,
        {}
      );
    },

    submitAssessment(type, attemptId, answers) {
      return post(
        `${BASE_URL}/assessments/${safeId(type, 'Assessment type')}/submit`,
        { attemptId, answers }
      );
    },

    // -------------------------------------------------------
    // Training modules
    // -------------------------------------------------------

    getCheckpoints(moduleId) {
      return request(`${BASE_URL}/modules/${safeId(moduleId, 'Module ID')}/checkpoints`);
    },

    answerCheckpoint(moduleId, questionId, selectedOption) {
      return post(
        `${BASE_URL}/modules/${safeId(moduleId, 'Module ID')}/checkpoints/${safeId(questionId, 'Question ID')}/answer`,
        { selectedOption }
      );
    },

    recordVideoWatch(moduleId, payload) {
      return post(
        `${BASE_URL}/modules/${safeId(moduleId, 'Module ID')}/video-watch`,
        payload
      );
    },

    completeVideo(moduleId) {
      return post(
        `${BASE_URL}/modules/${safeId(moduleId, 'Module ID')}/video-complete`,
        {}
      );
    },

    // -------------------------------------------------------
    // Interactive missions
    // -------------------------------------------------------

    getMissions() {
      return request(`${BASE_URL}/missions`);
    },

    submitMission(missionId, payload) {
      const body = buildMissionSubmission(payload);

      return post(
        `${BASE_URL}/missions/${safeId(missionId, 'Mission ID')}/submit`,
        body
      );
    },

    // -------------------------------------------------------
    // Participant progress
    // -------------------------------------------------------

    getProgress() {
      return request(`${BASE_URL}/progress`);
    },

  };
})();

// Make the API available to other frontend modules.
window.API = API;
