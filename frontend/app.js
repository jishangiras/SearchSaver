'use strict';

/* ── DOM refs ── */
const form             = document.getElementById('analyzeForm');
const submitBtn        = document.getElementById('submitBtn');
const inputCard        = document.getElementById('inputCard');
const logCard          = document.getElementById('logCard');
const logBody          = document.getElementById('logBody');
const logStatus        = document.getElementById('logStatus');
const elapsedTimer     = document.getElementById('elapsedTimer');
const resultsSection   = document.getElementById('resultsSection');
const summaryBanner    = document.getElementById('summaryBanner');
const summaryText      = document.getElementById('summaryText');
const savingsAmount    = document.getElementById('savingsAmount');
const savingsDetail    = document.getElementById('savingsDetail');
const savingsAnnual    = document.getElementById('savingsAnnual');
const statTotal        = document.getElementById('statTotal');
const statFixed        = document.getElementById('statFixed');
const statAvg          = document.getElementById('statAvg');
const fixesTableBody   = document.getElementById('fixesTableBody');
const verificationCard = document.getElementById('verificationCard');
const verifyList       = document.getElementById('verifyList');
const unfixableCard    = document.getElementById('unfixableCard');
const unfixableList    = document.getElementById('unfixableList');
const settingsOutput   = document.getElementById('settingsOutput');
const copyBtn          = document.getElementById('copyBtn');
const downloadBtn      = document.getElementById('downloadBtn');
const resetBtn         = document.getElementById('resetBtn');
const formError        = document.getElementById('formError');
const demoFillBtn      = document.getElementById('demoFillBtn');

/* ── Step → progress-pill mapping ── */
const STEP_MAP = {
  'list_indices':          1,
  'get_shards':            1,
  'get_cluster_info':      1,
  'search':                2,
  'esql':                  2,
  'async_search':          2,
  'get_mappings':          3,
  'get_field_capabilities':3,
  'close_index':           5,
  'put_index_settings':    5,
  'put_mapping':           5,
  'open_index':            5,
  'refresh_index':         5,
  'create_index':          5,
  'bulk':                  5,
};

let elapsedInterval = null;
let analysisStart   = null;
let currentStep     = 0;

/* ── Demo scenarios ── */
let _isDemoMode = false;

/* ── Server config (default cluster + read-only gate) ── */
let _cfg = { default_es_url: '', demo_cluster_readonly: false };
let _lockedCluster = false;  // true when the analysed cluster is the read-only shared demo cluster

(async function loadConfig() {
  try {
    const r = await fetch('/api/config');
    if (!r.ok) return;
    _cfg = await r.json();
    // Pre-fill the form with the hosted default cluster so a visitor can run a
    // real analysis in one click (the API key is supplied server-side).
    const urlInput = document.getElementById('esUrl');
    if (_cfg.default_es_url && urlInput && !urlInput.value) {
      urlInput.value = _cfg.default_es_url;
    }
  } catch { /* no config endpoint → leave form blank */ }
})();

function _exitDemo() {
  _isDemoMode = false;
  _clearReplay();
  document.querySelectorAll('.demo-card, .dsw-btn').forEach(c => c.classList.remove('active'));
  const switcher = document.getElementById('demoSwitcher');
  if (switcher) switcher.style.display = 'none';
  _exitToolMode();
  resultsSection.style.display = 'none';
  inputCard.style.display = 'block';
  resetSubmitBtn();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function _enterToolMode() {
  document.body.classList.add('mode-tool');
  const backBtn = document.getElementById('backBtn');
  if (backBtn) backBtn.style.display = 'inline';
}

function _exitToolMode() {
  document.body.classList.remove('mode-tool');
  const backBtn = document.getElementById('backBtn');
  if (backBtn) backBtn.style.display = 'none';
}

function _loadDemo(demoId) {
  const demo = (window.DEMOS || []).find(d => d.id === demoId);
  if (!demo) { console.warn('Demo not found:', demoId); return; }

  // Are we entering demo mode fresh, or just switching between demos?
  const firstEntry = !_isDemoMode;

  // Update landing page cards active state
  document.querySelectorAll('.demo-card').forEach(c => c.classList.remove('active'));
  const card = document.querySelector(`.demo-card[data-demo="${demoId}"]`);
  if (card) card.classList.add('active');

  // Update inline switcher active state
  document.querySelectorAll('.dsw-btn').forEach(b => {
    const on = b.dataset.demo === demoId;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });

  _isDemoMode = true;
  _enterToolMode();

  const switcher = document.getElementById('demoSwitcher');
  if (switcher) switcher.style.display = 'flex';

  document.getElementById('avgOrderValue').value = demo.aov;
  updateAovEstimate();

  inputCard.style.display      = 'none';
  logCard.style.display        = 'none';
  resultsSection.style.display = 'block';

  // Reset results before re-populating (fixes re-click)
  verificationCard.style.display = 'none';
  unfixableCard.style.display    = 'none';
  if (summaryBanner) summaryBanner.style.display = 'none';

  const data = { ...demo.result, _meta: { es_url: '', product_index: 'products' } };
  showResults(data, false);   // suppress internal scroll; we control it below

  ['applyBtn', 'applyBtnBottom'].forEach(id => {
    const b = document.getElementById(id);
    if (b) { b.disabled = true; b.title = 'Connect your real cluster to apply'; }
  });

  // Scroll to the top of the tool only when first entering from the landing page.
  // When switching between demos we keep the viewport steady so the segmented
  // control stays put and the content swaps in place.
  if (firstEntry) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// Use document-level delegation so it never crashes if element is missing.
// Both the landing cards (.demo-card) and the in-tool segmented switcher
// (.dsw-btn) carry data-demo — handle them together so switching works.
document.addEventListener('click', e => {
  const card = e.target.closest('.demo-card');
  const tab  = e.target.closest('.dsw-btn');
  const trigger = card || tab;
  if (trigger && trigger.dataset.demo) {
    e.preventDefault();
    if (trigger.classList.contains('active')) return;   // re-click, no flicker
    const id = trigger.dataset.demo;
    if (id === 'ecommerce') {
      _runLiveDemo();                 // the only industry with real seeded data
    } else if (tab) {
      _loadDemo(id);                  // instant switch between samples in the tool
    } else {
      _loadDemoWithReplay(id);        // landing card → play the agent steps first
    }
    return;
  }
  if (e.target.closest('#demoBannerCTA') || e.target.id === 'backBtn') {
    e.preventDefault();
    _exitDemo();
  }
});

/* ── AOV live estimate ── */
const aovEstimate = document.getElementById('aovEstimate');
document.getElementById('avgOrderValue').addEventListener('input', updateAovEstimate);

function updateAovEstimate() {
  const aov = parseFloat(document.getElementById('avgOrderValue').value) || 0;
  if (aov <= 0) { aovEstimate.classList.remove('visible'); return; }
  const monthly = Math.round(300 * 0.03 * aov);
  const annual  = monthly * 12;
  aovEstimate.innerHTML =
    `A typical site recovers <strong>~$${monthly.toLocaleString()}/mo</strong> · <strong>$${annual.toLocaleString()}/yr</strong>. Run the agent to see your real number.`;
  aovEstimate.classList.add('visible');
}
updateAovEstimate();

/* ── Run live demo ──
   The "Run live demo" link runs a *real* analysis against the configured demo
   cluster (the only one seeded with data is the e-commerce catalogue). */
demoFillBtn.addEventListener('click', (e) => {
  e.preventDefault();
  _runLiveDemo();
});

/* Reset the log/progress UI and start the elapsed timer (shared by live runs). */
function _startAnalysisUI() {
  _isDemoMode = false;
  _clearReplay();
  document.querySelectorAll('.demo-card, .dsw-btn').forEach(c => c.classList.remove('active'));
  const sw = document.getElementById('demoSwitcher');
  if (sw) sw.style.display = 'none';
  _enterToolMode();
  submitBtn.disabled    = true;
  submitBtn.textContent = '⏳ Analysing…';
  inputCard.style.display = 'none';
  resultsSection.style.display = 'none';

  logCard.style.display = 'block';
  logBody.innerHTML     = '';
  logStatus.textContent = 'Agent running…';
  currentStep           = 0;
  resetProgressPills();
  const pulse = document.getElementById('pulseIndicator');
  if (pulse) { pulse.style.animation = ''; pulse.style.background = ''; }

  analysisStart = Date.now();
  elapsedTimer.textContent = '0s';
  clearInterval(elapsedInterval);
  elapsedInterval = setInterval(() => {
    elapsedTimer.textContent = `${Math.floor((Date.now() - analysisStart) / 1000)}s`;
  }, 1000);
}

async function runLiveAnalysis(payload) {
  _startAnalysisUI();
  await streamAnalysis(payload);
}

/* Live E-commerce demo — a real run against the server-configured demo cluster. */
function _runLiveDemo() {
  const url = (_cfg.default_es_url || document.getElementById('esUrl').value || '').trim();
  if (!url) {
    // No cluster configured (e.g. running locally with nothing set) → sample replay.
    _loadDemoWithReplay('ecommerce');
    return;
  }
  document.getElementById('esUrl').value = url;
  document.getElementById('avgOrderValue').value = 85;
  updateAovEstimate();
  runLiveAnalysis({ es_url: url, es_api_key: '', avg_order_value: 85 });
}

/* ── Sample demos: replay the agent's analysis steps, then reveal canned results ──
   Used for the industries we don't have live data for (SaaS / Healthcare / Jobs).
   Makes the sample feel like the real run without depending on a cluster. */
let _replayTimers = [];
function _clearReplay() { _replayTimers.forEach(clearTimeout); _replayTimers = []; }

function _loadDemoWithReplay(demoId) {
  const demo = (window.DEMOS || []).find(d => d.id === demoId);
  if (!demo) { console.warn('Demo not found:', demoId); return; }
  _clearReplay();

  _isDemoMode = true;
  _enterToolMode();
  document.querySelectorAll('.demo-card, .dsw-btn').forEach(c => c.classList.remove('active'));
  const card = document.querySelector(`.demo-card[data-demo="${demoId}"]`);
  if (card) card.classList.add('active');

  inputCard.style.display      = 'none';
  resultsSection.style.display = 'none';
  const sw = document.getElementById('demoSwitcher');
  if (sw) sw.style.display = 'none';

  logCard.style.display = 'block';
  logBody.innerHTML     = '';
  logStatus.textContent = 'Agent running…';
  currentStep           = 0;
  resetProgressPills();
  const pulse = document.getElementById('pulseIndicator');
  if (pulse) { pulse.style.animation = ''; pulse.style.background = ''; }
  window.scrollTo({ top: 0, behavior: 'smooth' });

  analysisStart = Date.now();
  elapsedTimer.textContent = '0s';
  clearInterval(elapsedInterval);
  elapsedInterval = setInterval(() => {
    elapsedTimer.textContent = `${Math.floor((Date.now() - analysisStart) / 1000)}s`;
  }, 1000);

  const r      = demo.result || {};
  const total  = r.total_zero_result_queries_analysed || (r.fixes || []).length;
  const fixed  = r.queries_fixed || (r.fixes || []).length;
  const events = total ? (total * 30 + 8) : 600;
  const steps  = [
    '🔍 Discovering indices…',
    `📊 Found ${total} zero-result queries across ${events.toLocaleString()} log events…`,
    '🗂  Reading catalogue structure…',
    '✦ Classifying fixes with Gemini 2.5 Flash…',
    `⚙️  Generating ${fixed} synonym & spelling rules…`,
    '💰 Calculating recovered revenue…',
  ];

  let t = 350;
  steps.forEach((msg) => {
    _replayTimers.push(setTimeout(() => { appendLogLine(msg); advanceStep(msg); }, t));
    t += 620;
  });
  _replayTimers.push(setTimeout(() => {
    logStatus.textContent = '✓ Agent complete';
    if (pulse) { pulse.style.animation = 'none'; pulse.style.background = 'var(--money)'; }
    markAllDone();
    stopElapsed();
  }, t));
  _replayTimers.push(setTimeout(() => { _loadDemo(demoId); }, t + 450));
}

/* ── Form submit ── */
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.innerHTML = '';

  const esUrl  = document.getElementById('esUrl').value.trim();
  const apiKey = document.getElementById('esApiKey').value.trim();
  const aov    = parseFloat(document.getElementById('avgOrderValue').value) || 85;

  if (!esUrl) {
    showFormError('Please enter an Elasticsearch URL.');
    return;
  }
  if (!esUrl.startsWith('http://') && !esUrl.startsWith('https://')) {
    showFormError('URL must start with http:// or https://');
    return;
  }

  await runLiveAnalysis({ es_url: esUrl, es_api_key: apiKey, avg_order_value: aov });
});

/* ── SSE streaming ── */
async function streamAnalysis(payload, attempt = 1) {
  let gotResult = false;
  try {
    const resp = await fetch('/api/analyze', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
    });

    if (!resp.ok) {
      const text = await resp.text();
      showError(`Server error ${resp.status}: ${text}`);
      stopElapsed();
      showInputCard();
      return;
    }

    const reader  = resp.body.getReader();
    const decoder = new TextDecoder();
    let   buffer  = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (!raw) continue;

        let event;
        try { event = JSON.parse(raw); } catch { continue; }

        if (event.type === 'step') {
          appendLogLine(event.message);
          advanceStep(event.message);
        } else if (event.type === 'result') {
          gotResult = true;
          stopElapsed();
          showResults(event.data);
        } else if (event.type === 'error') {
          stopElapsed();
          showError(event.message);
          showInputCard();
        } else if (event.type === 'done') {
          stopElapsed();
          if (!gotResult) {
            // Stream ended with no result — almost always a transient Gemini
            // MALFORMED_FUNCTION_CALL. Auto-retry once before surfacing an error.
            if (attempt < 2) {
              appendLogLine('⚠️  Model hiccup — retrying analysis…');
              resetProgressPills();
              currentStep = 0;
              return streamAnalysis(payload, attempt + 1);
            }
            showError('The model returned no result (a transient hiccup). Please run it again.');
            showInputCard();
            return;
          }
          logStatus.textContent = '✓ Agent complete';
          const pulse = document.getElementById('pulseIndicator');
          pulse.style.animation = 'none';
          pulse.style.background = 'var(--money)';
          markAllDone();
        }
      }
    }
  } catch (err) {
    stopElapsed();
    showError(`Connection error: ${err.message}`);
    showInputCard();
  }
}

/* ── Log helpers ── */
function appendLogLine(msg) {
  const span = document.createElement('span');
  span.className  = 'log-line new';
  span.textContent = `${msg}`;
  logBody.appendChild(span);
  logBody.scrollTop = logBody.scrollHeight;
  setTimeout(() => span.classList.remove('new'), 400);
}

/* ── Progress pills ── */
function resetProgressPills() {
  document.querySelectorAll('.prog-step').forEach(el => {
    el.classList.remove('active', 'done');
  });
}

function advanceStep(msg) {
  // Infer step number from tool name embedded in message
  let step = null;
  for (const [tool, s] of Object.entries(STEP_MAP)) {
    if (msg.toLowerCase().includes(tool.toLowerCase().replace(/_/g, ' ')) ||
        msg.toLowerCase().includes(tool.toLowerCase())) {
      step = s;
      break;
    }
  }
  // Fallback: keywords in message
  if (!step) {
    if (msg.includes('Discover') || msg.includes('indices'))          step = 1;
    else if (msg.includes('Quer') || msg.includes('Analys'))          step = 2;
    else if (msg.includes('catalogue') || msg.includes('Catalogue'))  step = 3;
    else if (msg.includes('Generat') || msg.includes('synonym'))      step = 4;
    else if (msg.includes('Apply') || msg.includes('settings'))       step = 5;
    else if (msg.includes('Revenue') || msg.includes('revenue'))      step = 6;
  }
  if (!step) return;

  // Mark previous steps done, current active
  for (let i = 1; i <= 6; i++) {
    const el = document.querySelector(`.prog-step[data-step="${i}"]`);
    if (!el) continue;
    if (i < step)  { el.classList.remove('active'); el.classList.add('done'); }
    else if (i === step) { el.classList.add('active'); el.classList.remove('done'); }
    else           { el.classList.remove('active', 'done'); }
  }
  currentStep = step;
}

function markAllDone() {
  document.querySelectorAll('.prog-step').forEach(el => {
    el.classList.remove('active');
    el.classList.add('done');
  });
}

/* ── Elapsed timer ── */
function stopElapsed() {
  clearInterval(elapsedInterval);
  elapsedInterval = null;
}

/* ── Show / hide input card ── */
function showInputCard() {
  inputCard.style.display = 'block';
  resetSubmitBtn();
}

/* ── Show results ── */
function showResults(data, scrollToResults = true) {
  logCard.style.display        = 'none';
  resultsSection.style.display = 'block';

  // Wire up apply button
  const meta = data._meta || {};
  // Apply is locked when the analysed cluster is the read-only shared demo cluster.
  const analysedUrl = (meta.es_url || document.getElementById('esUrl').value || '').replace(/\/+$/, '');
  _lockedCluster = !!_cfg.demo_cluster_readonly && !!_cfg.default_es_url
    && analysedUrl === _cfg.default_es_url.replace(/\/+$/, '');
  const lockedNote = document.getElementById('applyLockedNote');
  if (lockedNote) lockedNote.style.display = _lockedCluster ? 'block' : 'none';
  _allFixes = (data.fixes || []).slice().sort(
    (a, b) => (b.revenue_recovered_usd || 0) - (a.revenue_recovered_usd || 0)
  );
  _applyPayload = {
    es_url:        meta.es_url || document.getElementById('esUrl').value,
    es_api_key:    document.getElementById('esApiKey').value,
    product_index: meta.product_index || 'products',
    elasticsearch_settings_applied: typeof data.elasticsearch_settings_applied === 'string'
      ? data.elasticsearch_settings_applied
      : JSON.stringify(data.elasticsearch_settings_applied),
    test_queries: _allFixes.slice(0, 3).map(f => f.query),
  };
  const ctaBar = document.getElementById('applyCTABar');
  if (ctaBar) ctaBar.style.display = '';
  document.getElementById('journeyStep2').style.display = '';
  document.getElementById('journeyStep2Done').style.display = 'none';
  document.getElementById('step3Code').style.display = 'none';
  const s3 = document.getElementById('journeyStep3');
  s3.classList.remove('journey-step--active');
  s3.classList.add('journey-step--waiting');
  // Rebuild the button with its #applyFixCount span intact so re-renders
  // (e.g. switching demos) and _updateApplyCount() can keep finding it.
  const applyBtn = document.getElementById('applyBtn');
  applyBtn.disabled = false;
  applyBtn.innerHTML = 'Apply <span id="applyFixCount">' + (data.queries_fixed || 0) + '</span> selected →';

  // Summary banner
  if (data.summary) {
    summaryText.textContent    = data.summary;
    summaryBanner.style.display = 'flex';
  }

  // Animated dollar counter
  const monthly = Number(data.monthly_revenue_recovered_usd) || 0;
  animateCounter(savingsAmount, monthly, (v) => `$${Math.round(v).toLocaleString()}`);

  const aov    = parseFloat(document.getElementById('avgOrderValue').value) || 85;
  const fixed  = data.queries_fixed || 0;
  const annual = Number(data.annual_revenue_recovered_usd) || monthly * 12;

  savingsDetail.textContent =
    `${fixed} searches fixed × 3% conversion × $${aov} AOV`;
  savingsAnnual.textContent =
    `$${Math.round(annual).toLocaleString()} in annual recovered revenue`;

  // Stats
  statTotal.textContent = data.total_zero_result_queries_analysed ?? '0';
  statFixed.textContent = fixed;
  statAvg.textContent   = fixed > 0
    ? `$${Math.round(monthly / fixed).toLocaleString()}`
    : 'n/a';

  // Fixes table — sort by revenue desc, colour-code by priority tier
  const fixes = (data.fixes || []).slice().sort(
    (a, b) => (b.revenue_recovered_usd || 0) - (a.revenue_recovered_usd || 0)
  );

  // Priority thresholds (top 30% = high, bottom 30% = low)
  const revs  = fixes.map(f => f.revenue_recovered_usd || 0);
  const max   = revs[0] || 1;
  const _tier = rev => rev >= max * 0.5 ? 'high' : rev >= max * 0.15 ? 'medium' : 'low';

  // Safety check: count distinct filter/analyzer changes
  let settingChanges = 0;
  try {
    const s = typeof data.elasticsearch_settings_applied === 'string'
      ? JSON.parse(data.elasticsearch_settings_applied)
      : data.elasticsearch_settings_applied;
    const filters  = Object.keys(s?.settings?.analysis?.filter  || s?.analysis?.filter  || {}).length;
    const analyzers= Object.keys(s?.settings?.analysis?.analyzer|| s?.analysis?.analyzer|| {}).length;
    const mappings = Object.keys(s?.mappings?.properties || {}).length;
    settingChanges = filters + analyzers + mappings;
  } catch {}
  const safetyEl = document.getElementById('safetyChangeCount');
  if (safetyEl) safetyEl.textContent = `✓ ${settingChanges} analyser settings will be added`;

  fixesTableBody.innerHTML = '';
  for (let i = 0; i < fixes.length; i++) {
    const fix   = fixes[i];
    const type  = escHtml((fix.fix_type || 'SYNONYM').toLowerCase());
    const label = escHtml(fix.fix_type  || 'SYNONYM');
    const rev   = Math.round(fix.revenue_recovered_usd || 0);
    const freq  = Math.round(fix.frequency_per_month   || 0);
    const desc  = escHtml(fix.fix_description || '');
    const query = escHtml(fix.query || '');
    const tier  = _tier(rev);

    const tr = document.createElement('tr');
    tr.className = `fix-row fix-row--${tier}`;
    tr.dataset.index = i;
    tr.innerHTML = `
      <td class="col-check"><input type="checkbox" class="fix-checkbox" data-index="${i}" checked></td>
      <td><code style="font-family:var(--mono);font-size:13px">${query}</code></td>
      <td><span class="fix-badge fix-badge--${type}">${label}</span> ${desc}</td>
      <td>${freq.toLocaleString()}/mo</td>
      <td class="revenue-cell">
        $${rev.toLocaleString()}/mo
        <span class="priority-pill priority-pill--${tier}">${tier}</span>
      </td>
    `;
    fixesTableBody.appendChild(tr);
  }

  // Checkbox interactions (the row-change listener is bound once at init)
  _updateApplyCount();

  // Select all toggle
  const selAll = document.getElementById('selectAllFixes');
  if (selAll) {
    selAll.onchange = () => {
      fixesTableBody.querySelectorAll('.fix-checkbox').forEach(cb => {
        cb.checked = selAll.checked;
        cb.closest('tr').classList.toggle('fix-row--unchecked', !selAll.checked);
      });
      _updateApplyCount();
    };
  }

  // Verification
  const verif = data.verification_results || [];
  if (verif.length > 0) {
    verifyList.innerHTML = '';
    for (const v of verif) {
      const li = document.createElement('li');
      li.innerHTML = `
        <span><code style="font-family:var(--mono);font-size:13px">"${escHtml(v.query)}"</code></span>
        <span class="verify-before">0 results</span>
        <span class="verify-arrow">→</span>
        <span class="verify-after">${Number(v.results_count_after).toLocaleString()} results</span>
      `;
      verifyList.appendChild(li);
    }
    verificationCard.style.display = 'block';
  }

  // Unfixable
  const unfixable = data.unfixable || [];
  if (unfixable.length > 0) {
    unfixableList.innerHTML = '';
    for (const u of unfixable) {
      const li = document.createElement('li');
      li.innerHTML = `<code style="font-family:var(--mono);font-size:13px">"${escHtml(u.query)}"</code>
        <span style="color:var(--text-muted)"> · ${escHtml(u.reason || 'product not in catalogue')}</span>`;
      unfixableList.appendChild(li);
    }
    unfixableCard.style.display = 'block';
  }

  // ES settings code block
  let settings = data.elasticsearch_settings_applied || '';
  try {
    const parsed = typeof settings === 'string' ? JSON.parse(settings) : settings;
    settings = JSON.stringify(parsed, null, 2);
  } catch { /* keep as-is */ }
  settingsOutput.textContent = settings || '(no settings payload returned)';

  if (scrollToResults) {
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

/* ── Row checkbox changes — bound once (avoids stacked listeners on re-render) ── */
fixesTableBody.addEventListener('change', e => {
  if (e.target.classList.contains('fix-checkbox')) {
    const tr = e.target.closest('tr');
    if (tr) tr.classList.toggle('fix-row--unchecked', !e.target.checked);
    _updateApplyCount();
  }
});

/* ── Animated counter (ease-out quart, 1800ms) ── */
function animateCounter(el, target, formatter) {
  const duration = 1800;
  const start    = performance.now();

  (function tick(now) {
    const elapsed  = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased    = 1 - Math.pow(1 - progress, 4);
    el.textContent = formatter(eased * target);
    if (progress < 1) requestAnimationFrame(tick);
    else el.textContent = formatter(target);
  })(performance.now());
}

/* ── Selection count + revenue helper ── */
function _updateApplyCount() {
  const checkedBoxes = Array.from(fixesTableBody.querySelectorAll('.fix-checkbox:checked'));
  const total        = fixesTableBody.querySelectorAll('.fix-checkbox').length;
  const n            = checkedBoxes.length;

  // Sum revenue of selected fixes
  const selectedRev = checkedBoxes.reduce((sum, cb) => {
    const fix = _allFixes[parseInt(cb.dataset.index)];
    return sum + (fix ? (fix.revenue_recovered_usd || 0) : 0);
  }, 0);
  const revStr = '$' + Math.round(selectedRev).toLocaleString() + '/mo';

  // Apply button is active for real fixes (n>0) outside sample-demo mode. On the
  // read-only shared cluster it stays clickable but opens an explainer instead of
  // writing (see _openApplyModal). Pure sample demos have nothing to apply.
  const canApply = n > 0 && !_isDemoMode;
  const lockTitle = _lockedCluster
    ? 'See how these fixes would be applied on your own cluster'
    : '';

  // Top apply button (step 2)
  const btn      = document.getElementById('applyBtn');
  const countEl  = document.getElementById('applyFixCount');
  if (countEl) countEl.textContent = n;
  if (btn) { btn.disabled = !canApply; btn.title = lockTitle; }

  // Selection bar above table
  const selSum = document.getElementById('selectionSummary');
  const selRev = document.getElementById('selectionRev');
  if (selSum) selSum.textContent = n === total
    ? `All ${n} fix${n !== 1 ? 'es' : ''} selected`
    : `${n} of ${total} fix${total !== 1 ? 'es' : ''} selected`;
  if (selRev) selRev.textContent = revStr + ' estimated recovery';

  // CTA bar below table
  const ctaSum  = document.getElementById('ctaSummary');
  const ctaRev  = document.getElementById('ctaRev');
  const ctaBtn  = document.getElementById('applyBtnBottom');
  if (ctaSum) ctaSum.textContent = `${n} fix${n !== 1 ? 'es' : ''} selected`;
  if (ctaRev) ctaRev.textContent = '~' + revStr + ' recovered';
  if (ctaBtn) { ctaBtn.disabled = !canApply; ctaBtn.title = lockTitle; }

  // Sync select-all checkbox state
  const selAll = document.getElementById('selectAllFixes');
  if (selAll) selAll.indeterminate = n > 0 && n < total;
}

/* ── Apply fixes flow ── */
let _applyPayload = null;
let _allFixes     = [];
let _modalMode    = 'confirm';   // 'confirm' = real apply · 'explainer' = read-only demo cluster

function _openApplyModal() {
  if (!_applyPayload) return;

  const checkedIndices = Array.from(
    fixesTableBody.querySelectorAll('.fix-checkbox:checked')
  ).map(cb => parseInt(cb.dataset.index));
  const selectedFixes = checkedIndices.map(i => _allFixes[i]).filter(Boolean);

  _applyPayload.test_queries = selectedFixes.slice(0, 3).map(f => f.query);

  const n = selectedFixes.length;
  _modalMode = _lockedCluster ? 'explainer' : 'confirm';

  const titleEl    = document.getElementById('modalTitle');
  const bodyEl     = document.getElementById('modalBody');
  const indexRow   = document.getElementById('modalIndexRow');
  const stepsEl    = document.getElementById('modalSteps');
  const factRow    = document.getElementById('modalFactRow');
  const confirmEl  = document.getElementById('confirmApply');
  const cancelEl   = document.getElementById('cancelApply');

  if (_modalMode === 'explainer') {
    // Read-only shared demo cluster — explain how it would work, don't write.
    titleEl.textContent = 'How these fixes get applied';
    bodyEl.innerHTML =
      `This is our shared demo cluster, so it's <strong>read-only</strong> — nothing is changed here. ` +
      `On <strong>your own</strong> Elasticsearch cluster, applying the ${n} selected fix${n !== 1 ? 'es' : ''} would:`;
    if (stepsEl)  stepsEl.style.display  = 'block';
    if (factRow)  factRow.style.display  = 'none';
    if (indexRow) indexRow.style.display = 'none';
    confirmEl.textContent = 'Connect your cluster →';
    cancelEl.textContent  = 'Close';
  } else {
    titleEl.textContent = 'Apply fixes to your index?';
    bodyEl.textContent =
      'SearchSaver will briefly close your index (~2 seconds), apply the new analyser settings, then reopen it automatically.';
    if (stepsEl)  stepsEl.style.display  = 'none';
    if (factRow)  factRow.style.display  = 'flex';
    if (indexRow) indexRow.style.display = '';
    document.getElementById('modalIndex').textContent = _applyPayload.product_index || 'products';
    confirmEl.textContent = `Yes, apply ${n} fix${n !== 1 ? 'es' : ''}`;
    cancelEl.textContent  = 'Cancel';
  }

  // Populate fix list in modal
  const listEl = document.getElementById('modalFixesList');
  if (listEl) {
    listEl.innerHTML = '';
    selectedFixes.forEach(fix => {
      const div = document.createElement('div');
      div.className = 'modal-fix-item';
      const type = (fix.fix_type || 'SYNONYM').toLowerCase();
      const rev  = Math.round(fix.revenue_recovered_usd || 0);
      div.innerHTML = `
        <span class="modal-fix-query">${escHtml(fix.query || '')}</span>
        <span style="display:flex;align-items:center;gap:8px">
          <span class="fix-badge fix-badge--${type}" style="margin:0">${escHtml(fix.fix_type || 'SYNONYM')}</span>
          <span class="modal-fix-rev">+$${rev.toLocaleString()}/mo</span>
        </span>`;
      listEl.appendChild(div);
    });
  }

  document.getElementById('confirmModal').style.display = 'flex';
}

['applyBtn', 'applyBtnBottom'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', _openApplyModal);
});

document.getElementById('cancelApply').addEventListener('click', () => {
  document.getElementById('confirmModal').style.display = 'none';
});

document.getElementById('confirmApply').addEventListener('click', async () => {
  document.getElementById('confirmModal').style.display = 'none';

  // Read-only demo cluster: "Connect your cluster →" sends them to the form
  // (with their own URL) rather than writing to the shared cluster.
  if (_modalMode === 'explainer') {
    _exitToolMode();
    resultsSection.style.display = 'none';
    inputCard.style.display = 'block';
    document.getElementById('esUrl').value    = '';
    document.getElementById('esApiKey').value = '';
    updateAovEstimate();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.getElementById('esUrl').focus();
    return;
  }

  const btn = document.getElementById('applyBtn');
  btn.disabled = true;
  btn.textContent = 'Applying…';

  try {
    const resp = await fetch('/api/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(_applyPayload),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.detail || 'Apply failed');

    // Update verification results if returned
    if (data.verification_results?.length) {
      const vl = document.getElementById('verifyList');
      vl.innerHTML = '';
      for (const v of data.verification_results) {
        const li = document.createElement('li');
        li.innerHTML = `
          <span><code style="font-family:var(--mono);font-size:13px">"${escHtml(v.query)}"</code></span>
          <span class="verify-before">0 results</span>
          <span class="verify-arrow">→</span>
          <span class="verify-after">${Number(v.results_count_after).toLocaleString()} results</span>`;
        vl.appendChild(li);
      }
      document.getElementById('verificationCard').style.display = 'block';
    }

    // Step 2 → done, Step 3 → active
    document.getElementById('journeyStep2').style.display = 'none';
    document.getElementById('journeyStep2Done').style.display = '';
    const s3 = document.getElementById('journeyStep3');
    s3.classList.remove('journey-step--waiting');
    s3.classList.add('journey-step--active');
    document.getElementById('step3Code').style.display = 'block';
  } catch (err) {
    btn.disabled = false;
    btn.textContent = 'Apply fixes →';
    alert(`Failed to apply: ${err.message}`);
  }
});

/* ── Copy snippet ── */
const _copySnippetBtn = document.getElementById('copySnippetBtn');
if (_copySnippetBtn) _copySnippetBtn.addEventListener('click', async () => {
  const text = document.querySelector('.code-snippet')?.textContent || '';
  try { await navigator.clipboard.writeText(text); } catch {}
  const btn = document.getElementById('copySnippetBtn');
  btn.textContent = '✓ Copied!';
  setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
});

/* ── Copy button ── */
copyBtn.addEventListener('click', async () => {
  const text = settingsOutput.textContent;
  try {
    await navigator.clipboard.writeText(text);
    copyBtn.textContent = '✓ Copied!';
  } catch {
    // Fallback: select the text
    const range = document.createRange();
    range.selectNodeContents(settingsOutput);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    copyBtn.textContent = 'Selected (Ctrl+C to copy)';
  }
  setTimeout(() => { copyBtn.textContent = 'Copy'; }, 2000);
});

/* ── Download button ── */
downloadBtn.addEventListener('click', () => {
  const text = settingsOutput.textContent;
  const blob = new Blob([text], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'searchsaver-es-settings.json';
  a.click();
  URL.revokeObjectURL(url);
});

/* ── Reset button ── */
resetBtn.addEventListener('click', () => {
  resultsSection.style.display   = 'none';
  summaryBanner.style.display    = 'none';
  verificationCard.style.display = 'none';
  unfixableCard.style.display    = 'none';
  logCard.style.display          = 'none';
  formError.innerHTML            = '';
  logBody.innerHTML              = '';
  fixesTableBody.innerHTML       = '';
  verifyList.innerHTML           = '';
  unfixableList.innerHTML        = '';
  savingsAmount.textContent      = '$0';

  const pulse = document.getElementById('pulseIndicator');
  pulse.style.animation = '';
  pulse.style.background = '';
  resetProgressPills();
  _applyPayload = null;
  _allFixes     = [];
  _isDemoMode   = false;
  _clearReplay();
  _exitToolMode();
  document.querySelectorAll('.demo-card, .dsw-btn').forEach(c => c.classList.remove('active'));
  const sw2 = document.getElementById('demoSwitcher');
  if (sw2) sw2.style.display = 'none';
  const selAll = document.getElementById('selectAllFixes');
  if (selAll) { selAll.checked = true; selAll.indeterminate = false; }
  const ctaBar = document.getElementById('applyCTABar');
  if (ctaBar) ctaBar.style.display = 'none';
  document.getElementById('confirmModal').style.display = 'none';
  document.getElementById('journeyStep2').style.display = '';
  document.getElementById('journeyStep2Done').style.display = 'none';
  document.getElementById('step3Code').style.display = 'none';
  const s3r = document.getElementById('journeyStep3');
  s3r.classList.remove('journey-step--active');
  s3r.classList.add('journey-step--waiting');
  showInputCard();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

/* ── Helpers ── */
function resetSubmitBtn() {
  submitBtn.disabled    = false;
  submitBtn.textContent = 'Find & Fix Zero-Result Searches →';
}

function showFormError(msg) {
  formError.innerHTML = `<div class="error-message">${escHtml(msg)}</div>`;
}

function showError(msg) {
  appendLogLine(`❌ ERROR: ${msg}`);
  logStatus.textContent = 'Agent failed';
  const pulse = document.getElementById('pulseIndicator');
  pulse.style.animation = 'none';
  pulse.style.background = '#ef4444';
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
