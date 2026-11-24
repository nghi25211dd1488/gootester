// GOOtester V12 — Authentication, Verification, Reset, OAuth Link & Admin Step-Up Module
// Zero browser token storage; strict CSP & safe DOM only.
import {
  apiFetch,
  clearAlertBanner,
  renderAlertBanner,
  safeHref,
  safeNextPath,
  setHidden,
  setText
} from './dom.js';

const PANELS = ['panelAuthMain', 'panelVerifyEmail', 'panelPasswordReset', 'panelOAuthLink', 'panelAdminStepup'];

const VALID_PLANS = {
  basic: 'Basic ($14 / app)',
  standard: 'Standard ($24 / app)',
  premium: 'Premium ($49 / app)'
};

export function createLoginState(searchStr = '') {
  const params = new URLSearchParams(searchStr);
  const rawPlan = (params.get('plan') || '').toLowerCase();
  const selectedPlan = Object.prototype.hasOwnProperty.call(VALID_PLANS, rawPlan) ? rawPlan : '';
  const nextDest = safeNextPath(params.get('next') || '', '/app');
  const modeParam = (params.get('mode') || '').toLowerCase();
  return {
    selectedPlan,
    nextDest,
    authMode: modeParam === 'register' ? 'register' : 'login',
    oauthError: params.get('error') || '',
    verifyToken: params.get('verify_token') || '',
    resetToken: params.get('reset_token') || '',
    linkToken: params.get('link_token') || '',
    linkProvider: params.get('provider') || '',
    stepupRequested: params.get('stepup') === '1'
  };
}

export function showPanel(panelId, doc = globalThis.document) {
  for (const id of PANELS) {
    setHidden(id, id !== panelId, doc);
  }
}

export function setAuthMode(state, mode, doc = globalThis.document) {
  state.authMode = mode === 'register' ? 'register' : 'login';
  const tabIn = doc.getElementById('tabSignIn');
  const tabUp = doc.getElementById('tabSignUp');
  if (tabIn) {
    tabIn.classList.toggle('active', state.authMode === 'login');
    tabIn.setAttribute('aria-selected', state.authMode === 'login' ? 'true' : 'false');
  }
  if (tabUp) {
    tabUp.classList.toggle('active', state.authMode === 'register');
    tabUp.setAttribute('aria-selected', state.authMode === 'register' ? 'true' : 'false');
  }
  setHidden('nameFieldWrap', state.authMode !== 'register', doc);
  setText(
    'authHeading',
    state.authMode === 'register' ? 'Create your developer account' : 'Sign in to your console',
    doc
  );
  setText(
    'btnSubmitEmail',
    state.authMode === 'register' ? 'Create account' : 'Sign in to console',
    doc
  );
  const pwdInput = doc.getElementById('inpPassword');
  if (pwdInput) {
    pwdInput.setAttribute('autocomplete', state.authMode === 'register' ? 'new-password' : 'current-password');
  }
  clearAlertBanner('authAlertBox', doc);
}

export function buildOAuthStartHref(provider, selectedPlan, nextDest) {
  const safeProvider = provider === 'github' ? 'github' : 'google';
  const qs = new URLSearchParams();
  if (selectedPlan && Object.prototype.hasOwnProperty.call(VALID_PLANS, selectedPlan)) {
    qs.set('plan', selectedPlan);
  }
  const safeNext = safeNextPath(nextDest, '/app');
  if (safeNext && safeNext !== '/app') {
    qs.set('next', safeNext);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return safeHref(`/api/auth/${safeProvider}/start${suffix}`) || `/api/auth/${safeProvider}/start`;
}

export async function handleEmailAuthSubmit(state, doc = globalThis.document, fetchImpl = globalThis.fetch, navigate = null) {
  clearAlertBanner('authAlertBox', doc);
  const btn = doc.getElementById('btnSubmitEmail');
  const email = (doc.getElementById('inpEmail')?.value || '').trim();
  const password = doc.getElementById('inpPassword')?.value || '';
  const name = (doc.getElementById('inpName')?.value || '').trim();

  if (btn) btn.disabled = true;
  const endpoint = state.authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
  const res = await apiFetch(endpoint, {
    method: 'POST',
    body: { email, password, name },
    fetchImpl
  });
  if (btn) btn.disabled = false;

  if (!res.ok) {
    if (res.error?.code === 'EMAIL_VERIFICATION_REQUIRED') {
      const resendInput = doc.getElementById('inpResendEmail');
      if (resendInput && email) resendInput.value = email;
      showPanel('panelVerifyEmail', doc);
      renderAlertBanner(
        'authAlertBox',
        {
          tone: 'warning',
          title: 'Email verification required',
          message:
            res.error.message ||
            'Please verify your email address with the verification token sent to your inbox before accessing the console.',
          code: res.error.code,
          request_id: res.error.request_id
        },
        doc
      );
      return { outcome: 'verification_required', res };
    }

    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'error',
        title: 'Authentication failed',
        message: res.error?.message || 'Unable to authenticate.',
        code: res.error?.code,
        request_id: res.error?.request_id
      },
      doc
    );
    return { outcome: 'error', res };
  }

  if (
    state.authMode === 'register' &&
    (res.data?.verification_required || res.data?.pending_verification || res.data?.user?.email_verified === 0 || res.data?.user?.email_verified === false)
  ) {
    const resendInput = doc.getElementById('inpResendEmail');
    if (resendInput && email) resendInput.value = email;
    showPanel('panelVerifyEmail', doc);
    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'info',
        title: 'Account created — check your email',
        message:
          res.data?.message ||
          'Check your email for a single-use verification token and enter it below to activate console access.'
      },
      doc
    );
    return { outcome: 'verification_pending', res };
  }

  let destination = '/app';
  if (state.nextDest.startsWith('/admin') && res.data?.user?.role === 'admin') {
    destination = state.nextDest;
  } else if (state.selectedPlan) {
    destination = `/app?plan=${encodeURIComponent(state.selectedPlan)}`;
  } else {
    destination = safeNextPath(state.nextDest, '/app');
  }

  if (typeof navigate === 'function') {
    navigate(destination);
  } else if (typeof globalThis.window !== 'undefined') {
    globalThis.window.location.href = destination;
  }
  return { outcome: 'authenticated', destination, res };
}

export async function handleVerifyTokenSubmit(doc = globalThis.document, fetchImpl = globalThis.fetch) {
  clearAlertBanner('authAlertBox', doc);
  const btn = doc.getElementById('btnConfirmVerify');
  const token = (doc.getElementById('inpVerifyToken')?.value || '').trim();
  if (!token) {
    renderAlertBanner('authAlertBox', { tone: 'error', message: 'Enter a verification token.' }, doc);
    return { ok: false };
  }
  if (btn) btn.disabled = true;
  const res = await apiFetch('/api/auth/verify-email', {
    method: 'POST',
    body: { token },
    fetchImpl
  });
  if (btn) btn.disabled = false;

  if (!res.ok) {
    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'error',
        title: 'Verification failed',
        message: res.error?.message || 'Verification token is invalid or expired.',
        code: res.error?.code,
        request_id: res.error?.request_id
      },
      doc
    );
    return res;
  }

  showPanel('panelAuthMain', doc);
  renderAlertBanner(
    'authAlertBox',
    {
      tone: 'success',
      title: 'Email verified',
      message: res.data?.message || 'Your email is verified. You can now sign in to your developer console.'
    },
    doc
  );
  return res;
}

export async function handleResendVerifySubmit(doc = globalThis.document, fetchImpl = globalThis.fetch) {
  clearAlertBanner('authAlertBox', doc);
  const btn = doc.getElementById('btnResendVerify');
  const email = (doc.getElementById('inpResendEmail')?.value || '').trim();
  if (btn) btn.disabled = true;
  const res = await apiFetch('/api/auth/resend-verification', {
    method: 'POST',
    body: { email },
    fetchImpl
  });
  if (btn) btn.disabled = false;

  if (!res.ok) {
    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'error',
        message: res.error?.message || 'Unable to process verification request right now.',
        code: res.error?.code,
        request_id: res.error?.request_id
      },
      doc
    );
    return res;
  }

  renderAlertBanner(
    'authAlertBox',
    {
      tone: 'info',
      title: 'Verification request received',
      message:
        res.data?.message ||
        'If an unverified account matches that email, a fresh single-use verification token has been issued.'
    },
    doc
  );
  return res;
}

export async function handleResetRequestSubmit(doc = globalThis.document, fetchImpl = globalThis.fetch) {
  clearAlertBanner('authAlertBox', doc);
  const btn = doc.getElementById('btnRequestReset');
  const email = (doc.getElementById('inpResetEmail')?.value || '').trim();
  if (btn) btn.disabled = true;
  const res = await apiFetch('/api/auth/password-reset/request', {
    method: 'POST',
    body: { email },
    fetchImpl
  });
  if (btn) btn.disabled = false;

  if (!res.ok) {
    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'error',
        message: res.error?.message || 'Unable to process password reset request.',
        code: res.error?.code,
        request_id: res.error?.request_id
      },
      doc
    );
    return res;
  }

  renderAlertBanner(
    'authAlertBox',
    {
      tone: 'info',
      title: 'Reset request received',
      message:
        res.data?.message ||
        'If an account exists for that email, password reset instructions have been sent.'
    },
    doc
  );
  return res;
}

export async function handleResetConfirmSubmit(doc = globalThis.document, fetchImpl = globalThis.fetch) {
  clearAlertBanner('authAlertBox', doc);
  const btn = doc.getElementById('btnConfirmReset');
  const token = (doc.getElementById('inpResetToken')?.value || '').trim();
  const newPassword = doc.getElementById('inpResetNewPassword')?.value || '';
  if (btn) btn.disabled = true;
  const res = await apiFetch('/api/auth/password-reset/confirm', {
    method: 'POST',
    body: { token, new_password: newPassword, password: newPassword },
    fetchImpl
  });
  if (btn) btn.disabled = false;

  if (!res.ok) {
    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'error',
        title: 'Password reset failed',
        message: res.error?.message || 'Reset token is invalid or expired.',
        code: res.error?.code,
        request_id: res.error?.request_id
      },
      doc
    );
    return res;
  }

  showPanel('panelAuthMain', doc);
  renderAlertBanner(
    'authAlertBox',
    {
      tone: 'success',
      title: 'Password updated',
      message:
        res.data?.message ||
        'Your password has been updated and all prior sessions were revoked. Sign in with your new password.'
    },
    doc
  );
  return res;
}

export async function handleOAuthLinkSubmit(state, doc = globalThis.document, fetchImpl = globalThis.fetch, navigate = null) {
  clearAlertBanner('authAlertBox', doc);
  const btn = doc.getElementById('btnConfirmLink');
  const token = (doc.getElementById('inpLinkToken')?.value || '').trim();
  const email = (doc.getElementById('inpLinkEmail')?.value || '').trim();
  const password = doc.getElementById('inpLinkPassword')?.value || '';

  if (btn) btn.disabled = true;
  const res = await apiFetch('/api/auth/link/confirm', {
    method: 'POST',
    body: {
      token,
      link_token: token,
      email,
      password,
      provider: state.linkProvider || undefined
    },
    fetchImpl
  });
  if (btn) btn.disabled = false;

  if (!res.ok) {
    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'error',
        title: 'Identity linking failed',
        message: res.error?.message || 'Could not confirm identity ownership.',
        code: res.error?.code,
        request_id: res.error?.request_id
      },
      doc
    );
    return res;
  }

  const destination = safeNextPath(state.nextDest, '/app');
  if (typeof navigate === 'function') {
    navigate(destination);
  } else if (typeof globalThis.window !== 'undefined') {
    globalThis.window.location.href = destination;
  }
  return res;
}

export async function handleAdminStepupSubmit(state, doc = globalThis.document, fetchImpl = globalThis.fetch, navigate = null) {
  clearAlertBanner('authAlertBox', doc);
  const btn = doc.getElementById('btnConfirmStepup');
  const password = doc.getElementById('inpStepupPassword')?.value || '';
  const confirmationCode = (doc.getElementById('inpStepupCode')?.value || '').trim();

  if (btn) btn.disabled = true;
  const res = await apiFetch('/api/admin/stepup', {
    method: 'POST',
    body: {
      password,
      confirmation_code: confirmationCode || undefined
    },
    fetchImpl
  });
  if (btn) btn.disabled = false;

  if (!res.ok) {
    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'error',
        title: 'Step-up verification failed',
        message: res.error?.message || 'Administrator step-up verification was rejected.',
        code: res.error?.code,
        request_id: res.error?.request_id
      },
      doc
    );
    return res;
  }

  const destination = safeNextPath(state.nextDest, '/admin');
  if (typeof navigate === 'function') {
    navigate(destination);
  } else if (typeof globalThis.window !== 'undefined') {
    globalThis.window.location.href = destination;
  }
  return res;
}

export function initLoginPage(doc = globalThis.document, searchStr = null, fetchImpl = globalThis.fetch) {
  const qs = searchStr !== null ? searchStr : (globalThis.window?.location?.search || '');
  const state = createLoginState(qs);

  if (state.selectedPlan) {
    setHidden('planPillWrap', false, doc);
    setText('selectedPlanBadge', `Selected plan: ${VALID_PLANS[state.selectedPlan]}`, doc);
  }

  const googleLink = doc.getElementById('googleOAuthLink');
  const githubLink = doc.getElementById('githubOAuthLink');
  if (googleLink) {
    googleLink.setAttribute('href', buildOAuthStartHref('google', state.selectedPlan, state.nextDest));
  }
  if (githubLink) {
    githubLink.setAttribute('href', buildOAuthStartHref('github', state.selectedPlan, state.nextDest));
  }

  setAuthMode(state, state.authMode, doc);

  // Route initial panel from query parameters safely
  if (state.stepupRequested) {
    showPanel('panelAdminStepup', doc);
  } else if (
    state.oauthError === 'LINK_CONFIRMATION_REQUIRED' ||
    state.oauthError === 'oauth_link_required' ||
    state.linkToken
  ) {
    showPanel('panelOAuthLink', doc);
    const linkTok = doc.getElementById('inpLinkToken');
    if (linkTok && state.linkToken) linkTok.value = state.linkToken;
    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'warning',
        title: 'OAuth email collision detected',
        message:
          'Automatic account linking is disabled for security. Confirm ownership of your existing account below to link this OAuth provider.',
        code: 'LINK_CONFIRMATION_REQUIRED'
      },
      doc
    );
  } else if (state.verifyToken) {
    showPanel('panelVerifyEmail', doc);
    const vTok = doc.getElementById('inpVerifyToken');
    if (vTok) vTok.value = state.verifyToken;
  } else if (state.resetToken) {
    showPanel('panelPasswordReset', doc);
    const rTok = doc.getElementById('inpResetToken');
    if (rTok) rTok.value = state.resetToken;
  } else if (state.oauthError) {
    showPanel('panelAuthMain', doc);
    renderAlertBanner(
      'authAlertBox',
      {
        tone: 'error',
        title: 'Authentication error',
        message: `Sign-in could not be completed (${state.oauthError.replace(/_/g, ' ')}).`,
        code: state.oauthError
      },
      doc
    );
  } else {
    showPanel('panelAuthMain', doc);
  }

  doc.getElementById('tabSignIn')?.addEventListener('click', () => setAuthMode(state, 'login', doc));
  doc.getElementById('tabSignUp')?.addEventListener('click', () => setAuthMode(state, 'register', doc));
  doc.getElementById('btnOpenReset')?.addEventListener('click', () => {
    clearAlertBanner('authAlertBox', doc);
    showPanel('panelPasswordReset', doc);
  });
  doc.getElementById('btnOpenVerify')?.addEventListener('click', () => {
    clearAlertBanner('authAlertBox', doc);
    showPanel('panelVerifyEmail', doc);
  });
  doc.getElementById('btnOpenLink')?.addEventListener('click', () => {
    clearAlertBanner('authAlertBox', doc);
    showPanel('panelOAuthLink', doc);
  });

  const backToMain = () => {
    clearAlertBanner('authAlertBox', doc);
    showPanel('panelAuthMain', doc);
  };
  doc.getElementById('btnBackFromVerify')?.addEventListener('click', backToMain);
  doc.getElementById('btnBackFromReset')?.addEventListener('click', backToMain);
  doc.getElementById('btnBackFromLink')?.addEventListener('click', backToMain);
  doc.getElementById('btnBackFromStepup')?.addEventListener('click', backToMain);

  doc.getElementById('emailAuthForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleEmailAuthSubmit(state, doc, fetchImpl);
  });
  doc.getElementById('verifyTokenForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleVerifyTokenSubmit(doc, fetchImpl);
  });
  doc.getElementById('resendVerifyForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleResendVerifySubmit(doc, fetchImpl);
  });
  doc.getElementById('resetRequestForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleResetRequestSubmit(doc, fetchImpl);
  });
  doc.getElementById('resetConfirmForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleResetConfirmSubmit(doc, fetchImpl);
  });
  doc.getElementById('oauthLinkForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleOAuthLinkSubmit(state, doc, fetchImpl);
  });
  doc.getElementById('adminStepupForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    handleAdminStepupSubmit(state, doc, fetchImpl);
  });

  return state;
}

if (typeof document !== 'undefined' && document.getElementById('emailAuthForm')) {
  initLoginPage();
}
