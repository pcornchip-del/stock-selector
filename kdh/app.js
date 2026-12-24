/* 김동호(투자의정석) 전용 추종 관제실 (013) 프론트엔드 SPA */
let DASH = null;
let PORTFOLIO = { items: {} };
let VC_DATA = { sectors: [] };
let VC_QUOTES = {};
let GOING_DATA = null;
let ACTIVE_PATTERN = '';
let CAL_YEAR = 2026;
let CAL_MONTH = 12;
let QR_POLL_TIMER = null;
let QR_CALLBACK = null;
let NAVER_SESSION = { logged_in: false, updated_at: '', message: '' };
let CURRENT_ANALYSIS = null;
let CURRENT_BRIEF_DATE = '';
let ARCHIVE_VIDEOS = [];
let TR_VIEWER_ITEMS = [];
let TR_VIEWER_ACTIVE_DATE = '';

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fmtNum(n, digits = 0) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  return Number(n).toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function fmtPct(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  const v = Number(n);
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function pctClass(n) {
  if (n === null || n === undefined || Number(n) === 0) return 'flat';
  return Number(n) > 0 ? 'up' : 'down';
}

function toast(msg, ms = 3200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

function openModal(id) { $(id).classList.add('open'); }
function closeModal(id) { $(id).classList.remove('open'); }
window.closeModal = closeModal;

function renderSparkline(vals, w = 68, h = 22) {
  if (!vals || vals.length < 2) return '';
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const pts = vals.map((v, i) => {
    const x = (i / (vals.length - 1)) * (w - 4) + 2;
    const y = h - 2 - ((v - min) / span) * (h - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const color = vals[vals.length - 1] >= vals[0] ? '#ef4444' : '#3b82f6';
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="vertical-align:middle;"><polyline fill="none" stroke="${color}" stroke-width="1.6" points="${pts}"/></svg>`;
}

function mdToHtml(md) {
  const lines = String(md || '').split('\n');
  let html = '';
  let inList = false;

  const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };
  const splitRow = (ln) => ln.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const isSepRow = (ln) => /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(ln);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    const trimmed = line.trim();

    // Markdown Table 감지 (현재 줄에 '|' 있고 다음 줄이 구분선 '| :--- |' 인 경우)
    if (trimmed.includes('|') && i + 1 < lines.length && isSepRow(lines[i + 1])) {
      closeList();
      const headers = splitRow(trimmed);
      const aligns = splitRow(lines[i + 1]).map((sep) => {
        if (sep.startsWith(':') && sep.endsWith(':')) return 'center';
        if (sep.endsWith(':')) return 'right';
        return 'left';
      });
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitRow(lines[i]));
        i++;
      }
      i -= 1; // for 루프 증분 보정

      html += `<div style="overflow-x:auto;margin:10px 0 14px;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff;">`
        + `<table style="width:100%;border-collapse:collapse;font-size:12.5px;line-height:1.5;">`
        + `<thead><tr style="background:#f8fafc;border-bottom:1px solid #cbd5e1;">`
        + headers.map((h, idx) => `<th style="padding:7px 10px;text-align:${aligns[idx] || 'left'};font-weight:700;color:#0f172a;white-space:nowrap;">${inlineMd(h)}</th>`).join('')
        + `</tr></thead><tbody>`
        + rows.map((r) => `<tr style="border-bottom:1px solid #f1f5f9;">`
          + headers.map((_, idx) => `<td style="padding:6px 10px;text-align:${aligns[idx] || 'left'};color:#1e293b;vertical-align:top;">${inlineMd(r[idx] ?? '')}</td>`).join('')
          + `</tr>`).join('')
        + `</tbody></table></div>`;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      closeList();
      html += '<hr style="border:none;border-top:1px solid #e2e8f0;margin:14px 0;" />';
    } else if (/^!\[([^\]]*)\]\(([^)]+)\)$/.test(trimmed)) {
      closeList();
      const mImg = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      const alt = esc(mImg[1] || '캡처 이미지');
      const src = esc(mImg[2] || '');
      html += `<div style="margin:8px 0 10px;"><img src="${src}" alt="${alt}" loading="lazy" style="max-width:100%;max-height:460px;border-radius:8px;border:1px solid #cbd5e1;cursor:pointer;background:#f8fafc;" onclick="openGoingImageModal('${src}','${alt}','','${src}')" /></div>`;
    } else if (/^####\s+/.test(line)) {
      closeList();
      html += `<h5 style="margin:10px 0 4px;font-size:13px;color:#334155;">${inlineMd(line.replace(/^####\s+/, ''))}</h5>`;
    } else if (/^###\s+/.test(line)) {
      closeList();
      html += `<h4 style="margin:12px 0 6px;">${inlineMd(line.replace(/^###\s+/, ''))}</h4>`;
    } else if (/^##\s+/.test(line)) {
      closeList();
      html += `<h3 style="margin:14px 0 6px;border-bottom:1px solid var(--border);padding-bottom:4px;">${inlineMd(line.replace(/^##\s+/, ''))}</h3>`;
    } else if (/^#\s+/.test(line)) {
      closeList();
      html += `<h2 style="margin:0 0 8px;">${inlineMd(line.replace(/^#\s+/, ''))}</h2>`;
    } else if (/^\s*[-*]\s+/.test(line)) {
      if (!inList) { html += '<ul style="margin:4px 0 8px 18px;padding:0;">'; inList = true; }
      html += `<li style="margin-bottom:4px;">${inlineMd(line.replace(/^\s*[-*]\s+/, ''))}</li>`;
    } else if (!trimmed) {
      closeList();
    } else {
      closeList();
      html += `<p style="margin:4px 0;">${inlineMd(line)}</p>`;
    }
  }
  closeList();
  return html;
}

function inlineMd(s) {
  const unescaped = String(s ?? '').replace(/\\([\[\]\(\)\.\+\-\~\*\_#])/g, '$1');
  return esc(unescaped)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code style="background:var(--bg);padding:1px 5px;border-radius:4px;font-size:12px;">$1</code>');
}

let STATIC_MODE = location.hostname.endsWith('github.io') || location.protocol === 'file:';
let STATIC_BUNDLE = null;
let _STATIC_PROMISE = null;

function _loadMobilePortfolio() {
  try {
    const raw = localStorage.getItem('kdh_mobile_portfolio');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { updated_at: localStorage.getItem('kdh_mobile_portfolio_at') || '', items: parsed };
      }
    }
  } catch (e) {}
  return { updated_at: '', items: {} };
}

function _saveMobilePortfolio(items) {
  const ts = new Date().toISOString().slice(0, 16).replace('T', ' ');
  localStorage.setItem('kdh_mobile_portfolio', JSON.stringify(items || {}));
  localStorage.setItem('kdh_mobile_portfolio_at', ts);
  return { updated_at: ts, items: items || {} };
}

async function ensureStaticBundle() {
  if (STATIC_BUNDLE) return STATIC_BUNDLE;
  if (!_STATIC_PROMISE) {
    _STATIC_PROMISE = fetch(`./bundle.json?t=${Date.now()}`)
      .then((r) => {
        if (!r.ok) throw new Error('bundle.json 로드 실패');
        return r.json();
      })
      .then((data) => {
        STATIC_BUNDLE = data;
        STATIC_MODE = true;
        document.body.classList.add('static-mode');
        const sub = $('brandSub');
        if (sub && !sub.querySelector('.static-mode-pill')) {
          sub.innerHTML += ` <span class="static-mode-pill">📱 모바일 웹 (${esc(data.generated_at || '')})</span>`;
        }
        return data;
      });
  }
  return _STATIC_PROMISE;
}

function _buildStaticFallbackAnalysis(tk, nm, dash) {
  const stocks = (dash && dash.stocks) || [];
  const kdh = stocks.find((s) => (tk && s.ticker === tk) || (nm && s.name === nm)) || null;
  const ticker = tk || (kdh && kdh.ticker) || '';
  const name = nm || (kdh && kdh.name) || ticker;
  const act = (kdh && kdh.latest_action) || 'watch';
  const l0Light = (act === 'buy' || act === 'accumulate') ? 'green' : ((act === 'avoid' || act === 'take_profit') ? 'red' : 'yellow');
  return {
    ok: true,
    ticker,
    name,
    kdh_stock: kdh,
    intel: {
      quote: kdh ? { price: kdh.price, change_pct: kdh.change_pct, volume: kdh.volume } : {},
      news: [],
    },
    candles: { candles: [] },
    taerin_db: {},
    judgment: {
      verdict: kdh ? `김동호 시그널: ${kdh.action_label || act}` : '모바일 스냅샷 요약',
      summary: kdh ? (kdh.latest_thesis || '김동호 방송 타임라인을 확인하세요.') : '실시간 차트·수급 심층 분석은 PC 앱에서 최신화 후 [모바일 배포] 시 스냅샷에 포함됩니다.',
      signals: [
        {
          label: '① 김동호 시그널',
          light: kdh ? l0Light : 'gray',
          status: kdh ? `${kdh.action_label} (${kdh.mention_count}회 · ${kdh.role_in_sector || ''})` : '최근 방송 미언급',
          detail: (kdh && kdh.latest_thesis ? kdh.latest_thesis.slice(0, 100) : ''),
        },
      ],
    },
    cached_brief: null,
  };
}

async function _handleStaticGet(url) {
  const b = await ensureStaticBundle();
  const u = new URL(url, location.href);
  const path = u.pathname.replace(/^.*\/api\//, '/api/');
  const q = u.searchParams;

  if (path === '/api/dashboard') {
    const dash = { ...(b.dashboard || {}) };
    dash.portfolio = _loadMobilePortfolio();
    return dash;
  }
  if (path === '/api/virtual-portfolio') return b.virtual_portfolio || { ok: false, sectors: [], avoided: [] };
  if (path === '/api/daily-sectors') {
    const dt = (q.get('date') || '').trim();
    const byDt = b.daily_sectors_by_date || {};
    if (dt && byDt[dt]) return byDt[dt];
    return b.daily_sectors || { ok: false, error: '번들에 오늘의 주도 섹터 데이터가 없습니다.' };
  }
  if (path === '/api/value-chains') return b.value_chains || { sectors: [] };
  if (path === '/api/going-sectors') return b.going_sectors || { ok: false, sector_board: [], posts: [] };
  if (path === '/api/going-telegram') {
    const g = b.going_sectors || {};
    return { ok: true, messages: (g.posts || []).slice(0, 20), going: g };
  }
  if (path === '/api/philosophy') return b.philosophy || { ok: false, markdown: '문서 없음' };
  if (path === '/api/naver/session') return { ok: true, logged_in: false, message: '모바일 정적 모드' };
  if (path === '/api/briefing') {
    const dt = q.get('date') || '';
    const mode = q.get('mode') || 'summary';
    const map = b.briefings || {};
    return map[`${dt}:${mode}`] || map[`${dt}:summary`] || { ok: false, date: dt, markdown: `# ${dt} 브리핑 없음` };
  }
  if (path === '/api/transcripts/list') return b.transcripts_list || { ok: true, items: [], gdrive: {} };
  if (path === '/api/transcripts/view') {
    const dt = q.get('date') || '';
    const kind = q.get('kind') || 'lossless';
    const docs = b.transcripts || {};
    return docs[`${dt}:${kind}`] || docs[`${dt}:lossless`] || docs[`${dt}:raw`] || { ok: false, error: '해당 녹취록이 번들에 없습니다.' };
  }
  if (path === '/api/stock/analysis') {
    const tk = (q.get('ticker') || '').trim();
    const nm = (q.get('name') || '').trim();
    const snaps = b.stock_snapshots || {};
    if (tk && snaps[tk]) return snaps[tk];
    if (nm) {
      const hit = Object.values(snaps).find((s) => s && s.name === nm);
      if (hit) return hit;
    }
    return _buildStaticFallbackAnalysis(tk, nm, b.dashboard);
  }
  if (path === '/api/stock/search') {
    const kw = (q.get('q') || '').trim().toLowerCase();
    if (!kw) return { ok: true, results: [] };
    const seen = new Set();
    const results = [];
    const pushItem = (ticker, name, market) => {
      const key = ticker || name;
      if (!key || seen.has(key)) return;
      if ((name || '').toLowerCase().includes(kw) || (ticker || '').toLowerCase().includes(kw)) {
        seen.add(key);
        results.push({ ticker: ticker || '', name: name || '', market: market || 'KRX' });
      }
    };
    ((b.dashboard && b.dashboard.stocks) || []).forEach((s) => pushItem(s.ticker, s.name, s.market));
    ((b.virtual_portfolio && b.virtual_portfolio.sectors) || []).forEach((sec) => {
      (sec.stocks || []).forEach((st) => pushItem(st.ticker, st.name, st.market));
    });
    return { ok: true, results: results.slice(0, 15) };
  }
  if (path === '/api/vc-quotes') {
    const names = (q.get('names') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const quotes = {};
    const byName = {};
    ((b.dashboard && b.dashboard.stocks) || []).forEach((s) => {
      if (s.name && s.price != null) byName[s.name] = { price: s.price, change_pct: s.change_pct, ticker: s.ticker };
    });
    ((b.virtual_portfolio && b.virtual_portfolio.sectors) || []).forEach((sec) => {
      (sec.stocks || []).forEach((st) => {
        if (st.name && st.price != null && !byName[st.name]) {
          byName[st.name] = { price: st.price, change_pct: st.change_pct, ticker: st.ticker };
        }
      });
    });
    names.forEach((n) => { if (byName[n]) quotes[n] = byName[n]; });
    return { ok: true, quotes };
  }
  if (path === '/api/stock/candles') {
    const tk = (q.get('ticker') || '').trim();
    const snap = (b.stock_snapshots || {})[tk];
    return { ok: true, candles: (snap && snap.candles) || { candles: [] } };
  }
  return { ok: false, error: '모바일 정적 웹에서는 PC 전용 기능을 지원하지 않습니다.' };
}

async function apiGet(url) {
  if (STATIC_MODE) return _handleStaticGet(url);
  try {
    const res = await fetch(url);
    if (!res.ok && res.status === 404 && url.includes('/api/dashboard')) {
      STATIC_MODE = true;
      return _handleStaticGet(url);
    }
    return await res.json();
  } catch (e) {
    if (url.includes('/api/')) {
      STATIC_MODE = true;
      return _handleStaticGet(url);
    }
    throw e;
  }
}

async function apiPost(url, body = {}) {
  if (STATIC_MODE) {
    if (url === '/api/portfolio') {
      const pf = _saveMobilePortfolio(body.items || {});
      return { ok: true, portfolio: pf };
    }
    return {
      ok: false,
      error: '모바일 정적 웹(GitHub Pages)에서는 조회 및 내 포트폴리오 로컬 저장만 지원합니다. PC 앱에서 실행 후 [🚀 모바일 배포]를 눌러주세요.',
    };
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

/* ── 초기 로딩 ── */
function applyTheme(mode) {
  const isLight = mode !== 'dark';
  document.body.classList.toggle('light', isLight);
  localStorage.setItem('kdh_theme', isLight ? 'light' : 'dark');
  const btn = $('btnToggleTheme');
  if (btn) btn.textContent = isLight ? '🌙 다크' : '☀️ 화이트';
}

async function init() {
  const saved = localStorage.getItem('kdh_theme') || 'light';
  applyTheme(saved);
  if (window.innerWidth <= 768) {
    const mb = $('macroBody');
    if (mb) mb.style.display = 'none';
    const tb = $('btnToggleMacro');
    if (tb) tb.textContent = '펼치기';
  }
  if (STATIC_MODE) {
    document.body.classList.add('static-mode');
    await ensureStaticBundle().catch(() => {});
  }
  bindEvents();
  if (!STATIC_MODE) refreshNaverSessionStatus();
  await loadDashboard();
  loadDailySectors();
  loadValueChains();
  loadVirtualPortfolio();
}

async function refreshNaverSessionStatus() {
  try {
    const st = await apiGet('/api/naver/session');
    if (st && st.ok) {
      NAVER_SESSION = st;
      updateTopNaverButton();
    }
  } catch (e) {}
}

function updateTopNaverButton() {
  const btn = $('btnTopNaverLogin');
  if (!btn) return;
  if (NAVER_SESSION.logged_in) {
    btn.className = 'btn btn-naver-in';
    btn.textContent = '✅ 네이버 로그인됨';
    btn.title = `${NAVER_SESSION.message || '네이버 세션 유지 중'} · 클릭 시 인앱 QR 재로그인`;
  } else {
    btn.className = 'btn btn-naver-out';
    btn.textContent = '🔐 네이버 QR 로그인';
    btn.title = '앱 전체 공용 네이버 인앱 QR 로그인 (1회 로그인으로 모든 종목 포카라 공유)';
  }
}

async function loadDashboard() {
  try {
    DASH = await apiGet('/api/dashboard');
    PORTFOLIO = DASH.portfolio || { items: {} };
    if (DASH.latest_date) {
      const [y, m] = DASH.latest_date.split('-').map(Number);
      if (y && m) { CAL_YEAR = y; CAL_MONTH = m; }
    }
    renderAll();
  } catch (e) {
    toast('대시보드 로딩 실패: ' + e.message);
  }
}

function renderAll() {
  if (!DASH) return;
  $('latestDateBadge').textContent = DASH.latest_date ? `최신 ${DASH.latest_date}` : '데이터 없음';
  $('bcCountBadge').textContent = `${DASH.broadcast_count}건`;
  $('priceUpdatedAt').textContent = DASH.prices_updated_at ? `시세 갱신: ${DASH.prices_updated_at}` : '시세 미갱신';

  renderAlertBanner();
  renderCalendar();
  renderYoutube();
  renderEventsAndRules();
  renderMacroPanel();
  renderStockFilters();
  renderStocksTable();
  renderRotationBoard();
  renderBacktest();
  renderPortfolio();
  renderCyclingHit();
}

/* ── 1. 🚨 보유 종목 경고 & 주봉 정배열 출발자리 알림 배너 ── */
function renderAlertBanner() {
  const alerts = (DASH && DASH.portfolio_alerts) || [];
  const trendHighlights = (VIRTUAL_PF && VIRTUAL_PF.trend_meta && VIRTUAL_PF.trend_meta.highlights) || [];
  const actionable = trendHighlights.filter((h) => h.stage === 'launch' || h.stage === 'early_aligned');
  const box = $('alertBanner');
  if (!alerts.length && !actionable.length) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  const rows = [];
  if (actionable.length) {
    const chips = actionable.slice(0, 15).map((h) => {
      const w = h.weekly || {};
      const icon = h.stage === 'launch' ? '🚀' : '🔵';
      const sub = h.stage === 'launch'
        ? `W+${w.aligned_weeks || 0}·거래량${Math.round((h.daily || {}).recent3_max_vol_ratio || 0)}%`
        : `W+${w.aligned_weeks || 0}·준비${w.prep_weeks || 0}주`;
      return `<span class="vpf-banner-chip ${h.stage === 'launch' ? 'is-launch' : 'is-early'}" onclick="openStockAnalysis('${esc(h.ticker)}','${esc(h.name)}')" title="${esc((h.triggers || []).join(' / '))}">${icon} ${esc(h.name)} <small>${esc(sub)}</small>${kairosMiniBtnHtml(h.ticker, h.name)}</span>`;
    }).join('');
    const upd = (VIRTUAL_PF.trend_meta && VIRTUAL_PF.trend_meta.updated_at) ? VIRTUAL_PF.trend_meta.updated_at.slice(5, 16) : '';
    rows.push(`
      <div class="alert-row trend-launch-banner">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong>🚀 주봉 정배열 출발자리 (${actionable.length}종목)</strong>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">${chips}</div>
          ${upd ? `<span style="font-size:11px;color:#64748b;">(${esc(upd)})</span>` : ''}
        </div>
        <button class="btn btn-sm" style="white-space:nowrap;border-color:#2563eb;color:#1d4ed8;font-weight:700;" onclick="vpfJumpToActionable()">출발자리만 보기</button>
      </div>
    `);
  }
  alerts.forEach((a) => {
    rows.push(`
      <div class="alert-row ${a.severity}">
        <div>
          <strong>${a.severity === 'danger' ? '🚨 보유 종목 경고' : '🎯 타점 알림'}</strong>
          <span> ${esc(a.message)}</span>
          <span style="font-size:11px;color:var(--text-muted);">(${esc(a.date)})</span>
        </div>
        <button class="btn btn-sm" onclick="openStockDrawer('${esc(a.name)}')">타임라인 보기</button>
      </div>
    `);
  });
  box.innerHTML = rows.join('');
}

window.vpfJumpToActionable = function() {
  const tabBtn = document.querySelector('.tab-btn[data-tab="virtual-pf"]');
  if (tabBtn) tabBtn.click();
  if ($('vpfTrendFilter')) {
    $('vpfTrendFilter').value = 'actionable';
    renderVirtualPortfolio();
  }
};

/* ── 2. 좌측 캘린더 · 유튜브 · 일정 · 원칙 ── */
function renderCalendar() {
  $('calMonthLabel').textContent = `${CAL_YEAR}-${String(CAL_MONTH).padStart(2, '0')}`;
  const bcSet = new Set(DASH.broadcast_dates || []);
  const firstDow = new Date(CAL_YEAR, CAL_MONTH - 1, 1).getDay();
  const daysInMonth = new Date(CAL_YEAR, CAL_MONTH, 0).getDate();
  const dows = ['일', '월', '화', '수', '목', '금', '토'];
  let html = dows.map((d) => `<div class="cal-dow">${d}</div>`).join('');
  for (let i = 0; i < firstDow; i++) html += `<div></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${CAL_YEAR}-${String(CAL_MONTH).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const has = bcSet.has(iso);
    html += `<div class="cal-day ${has ? 'has-bc' : ''}" ${has ? `onclick="openBriefing('${iso}')" title="${iso} 김동호 방송 브리핑 보기"` : ''}>${d}</div>`;
  }
  $('calGrid').innerHTML = html;
}

function renderYoutube() {
  const vids = DASH.youtube_videos || [];
  $('ytList').innerHTML = vids.length ? vids.slice(0, 8).map((v) => `
    <a class="yt-item" href="${esc(v.url)}" target="_blank">
      <div style="font-weight:600;">${esc(v.title)}</div>
      <div class="yt-date">${esc(v.published)}</div>
    </a>
  `).join('') : '<div style="font-size:12px;color:var(--text-muted);">유튜브 RSS를 불러오지 못했습니다.</div>';
}

function renderEventsAndRules() {
  const evs = DASH.upcoming_events || [];
  $('eventsList').innerHTML = evs.length ? evs.slice(0, 8).map((e) => `
    <div class="rule-item" style="border-left-color:var(--primary);">
      <div><strong>${esc(e.date || '예정')}</strong> · ${esc(e.event)}</div>
      <div style="font-size:11.5px;color:var(--text-muted);">${esc(e.watch_points)}</div>
    </div>
  `).join('') : '<div style="font-size:12px;color:var(--text-muted);">등록된 일정 없음</div>';

  const rules = DASH.rules_and_warnings || [];
  $('rulesList').innerHTML = rules.length ? rules.slice(0, 10).map((r) => `
    <div class="rule-item">
      <div>${esc(r.text)}</div>
      <div style="font-size:10.5px;color:var(--text-muted);">${esc(r.date)}</div>
    </div>
  `).join('') : '<div style="font-size:12px;color:var(--text-muted);">원칙 없음</div>';
}

/* ── 3. 상단 매크로 & 300/600일선 관제판 ── */
function renderMacroPanel() {
  const mv = DASH.latest_market_view || {};
  const stanceMap = {
    bullish: 'b-buy', cautious_bullish: 'b-accumulate', neutral: 'b-hold',
    cautious_bearish: 'b-take_profit', bearish: 'b-avoid',
  };
  const badge = $('marketStanceBadge');
  badge.className = `badge ${stanceMap[mv.stance] || 'b-watch'}`;
  badge.textContent = mv.stance_label || mv.stance || '-';

  // 김동호 시장 장세 신호등 렌더링
  const rg = DASH.market_regime;
  const rgBox = $('marketRegimeBox');
  if (rg && rgBox) {
    const m = rg.metrics || {};
    rgBox.className = `regime-banner light-${esc(rg.light || 'green')}`;
    rgBox.innerHTML = `
      <div style="flex:1;min-width:260px;">
        <div class="regime-title">${esc(rg.title)}</div>
        <div style="font-size:11.5px;color:var(--text-muted);margin-bottom:3px;">${esc(rg.subtitle)}</div>
        <div class="regime-guide">💡 ${esc(rg.action_guide)}</div>
      </div>
      <div class="regime-metrics">
        <span class="regime-pill">상승 ${m.up_count ?? 0} / 하락 ${m.down_count ?? 0}</span>
        ${m.spring_greens_avg_pct !== null && m.spring_greens_avg_pct !== undefined ? `<span class="regime-pill">🌿 봄나물 <strong class="${pctClass(m.spring_greens_avg_pct)}">${fmtPct(m.spring_greens_avg_pct)}</strong></span>` : ''}
        ${m.farmland_avg_pct !== null && m.farmland_avg_pct !== undefined ? `<span class="regime-pill">🌾 논밭 <strong class="${pctClass(m.farmland_avg_pct)}">${fmtPct(m.farmland_avg_pct)}</strong></span>` : ''}
      </div>
    `;
  }

  $('marketSummaryBox').innerHTML = `
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
      <strong>${esc(mv.date)} · ${esc(mv.title)}</strong>
      <button class="btn btn-sm" onclick="openBriefing('${esc(mv.date)}')">📰 브리핑 전문</button>
    </div>
    <div style="color:var(--text);">${esc(mv.summary)}</div>
  `;

  const statusLabel = {
    above_300: '<span class="badge b-accumulate">300일선 위</span>',
    between_300_600: '<span class="badge b-take_profit">300~600일선</span>',
    below_600: '<span class="badge b-avoid">600일선 이탈</span>',
    below_300: '<span class="badge b-take_profit">300일선 하회</span>',
  };

  const macros = DASH.macro_panel || [];
  $('macroGrid').innerHTML = macros.map((m) => {
    const digits = m.unit === '원' ? 0 : 2;
    const ma300 = m.mas?.ma300;
    const ma600 = m.mas?.ma600;
    const lv = (m.kdh_levels || [])[0] || '';
    return `
      <div class="macro-card">
        <div class="macro-top">
          <span class="macro-name">${esc(m.name)}</span>
          ${statusLabel[m.status] || ''}
        </div>
        <div class="macro-top">
          <span class="macro-price">${fmtNum(m.price, digits)}<span style="font-size:11px;font-weight:500;">${esc(m.unit)}</span></span>
          <span class="${pctClass(m.change_pct)}" style="font-size:12px;">${fmtPct(m.change_pct)}</span>
        </div>
        <div class="macro-ma">
          ${ma300 ? `<span>300일: ${fmtNum(ma300, digits)} (${fmtPct(m.vs_ma300_pct)})</span>` : ''}
          ${ma600 ? `<span>600일: ${fmtNum(ma600, digits)} (${fmtPct(m.vs_ma600_pct)})</span>` : ''}
          ${m.session_note ? `<span style="font-size:10.5px;opacity:.85;">⏱ ${esc(m.session_note)}</span>` : ''}
        </div>
        ${lv ? `<div class="macro-level">📌 ${esc(lv)}</div>` : ''}
      </div>
    `;
  }).join('');

  const tl = DASH.market_timeline || [];
  $('stanceStrip').innerHTML = tl.map((t) => `
    <div class="stance-pill" onclick="openBriefing('${esc(t.date)}')" title="${esc(t.title)}">
      <strong>${esc(t.date.slice(5))}</strong>
      <span class="badge ${stanceMap[t.stance] || 'b-watch'}">${esc(t.stance_label.split(' ')[0])}</span>
      <span style="color:var(--text-muted);">${t.stock_count}종목</span>
    </div>
  `).join('');
}

/* ── 4. TAB 1: 종목 추종 보드 ── */
function renderStockFilters() {
  const secs = [...new Set((DASH.stocks || []).map((s) => s.sector).filter(Boolean))];
  const sel = $('sectorFilter');
  const prev = sel.value;
  sel.innerHTML = `<option value="">전체 섹터 (${secs.length})</option>` +
    secs.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  sel.value = prev;

  const catalog = DASH.pattern_catalog || [];
  $('patternChips').innerHTML =
    `<button class="filter-chip ${ACTIVE_PATTERN === '' ? 'active' : ''}" onclick="setPatternFilter('')">전체 패턴</button>` +
    catalog.map((p) => `
      <button class="filter-chip ${ACTIVE_PATTERN === p.tag ? 'active' : ''}" onclick="setPatternFilter('${esc(p.tag)}')" title="${esc(p.desc)}">#${esc(p.tag)}</button>
    `).join('');
}

window.setPatternFilter = function(tag) {
  ACTIVE_PATTERN = (ACTIVE_PATTERN === tag) ? '' : tag;
  renderStockFilters();
  renderStocksTable();
};

function getPfItem(name, ticker) {
  const items = PORTFOLIO.items || {};
  return items[ticker] || items[name] || null;
}

function renderStocksTable() {
  const q = ($('stockSearch').value || '').trim().toLowerCase();
  const sec = $('sectorFilter').value;
  const actF = $('actionFilter').value;
  const hideForbidden = Boolean($('hideForbiddenFloor')?.checked);

  const filtered = (DASH.stocks || []).filter((s) => {
    if (q) {
      const hay = `${s.name} ${s.ticker} ${s.sector} ${s.latest_thesis} ${s.entry_zone} ${(s.pattern_tags || []).join(' ')} ${s.floor?.label || ''} ${s.guardrail?.badge || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (sec && s.sector !== sec) return false;
    if (ACTIVE_PATTERN && !(s.pattern_tags || []).includes(ACTIVE_PATTERN)) return false;
    if (hideForbidden && s.floor?.is_forbidden) return false;
    if (actF === 'latest' && !s.is_latest_broadcast) return false;
    if (actF === 'spring_greens' && s.sector_class?.code !== 'spring_greens') return false;
    if (actF === 'farmland' && s.sector_class?.code !== 'farmland') return false;
    if (actF === 'buy_dip' && s.guardrail?.signal !== 'buy_dip') return false;
    if (actF === 'positive' && !['buy', 'accumulate'].includes(s.latest_action)) return false;
    if (actF === 'pokara_double' && s.pokara?.code !== 'double_consensus') return false;
    if (actF === 'pokara_any' && !s.pokara) return false;
    if (actF === 'pokara_conflict' && s.pokara?.code !== 'conflict') return false;
    if (actF === 'upgraded' && s.stance_shift !== 'upgraded') return false;
    if (actF === 'danger' && !(['avoid', 'take_profit'].includes(s.latest_action) || (s.pattern_tags || []).includes('설거지경계'))) return false;
    if (actF === 'portfolio' && !getPfItem(s.name, s.ticker)) return false;
    return true;
  });

  $('stockCountLabel').textContent = `표시 ${filtered.length} / 전체 ${(DASH.stocks || []).length}종목`;
  const btnDc = $('btnQuickDoubleConsensus');
  const btnCf = $('btnQuickConflict');
  if (btnDc) {
    const dcCnt = (DASH.pokara_cross && DASH.pokara_cross.double_consensus_count) || (DASH.stocks || []).filter((s) => s.pokara?.code === 'double_consensus').length;
    const isOn = actF === 'pokara_double';
    btnDc.textContent = `🔥 더블 컨센서스 (${dcCnt})`;
    btnDc.style.background = isOn ? '#059669' : '';
    btnDc.style.color = isOn ? '#ffffff' : '#047857';
  }
  if (btnCf) {
    const cfCnt = (DASH.pokara_cross && DASH.pokara_cross.conflict_count) || (DASH.stocks || []).filter((s) => s.pokara?.code === 'conflict').length;
    const isOn = actF === 'pokara_conflict';
    btnCf.textContent = `⚡ 관점 충돌 (${cfCnt})`;
    btnCf.style.background = isOn ? '#ef4444' : '';
    btnCf.style.color = isOn ? '#ffffff' : '#dc2626';
  }

  const shiftBadge = {
    upgraded: '<span style="color:var(--up);font-size:11px;font-weight:700;">↗ 상향</span>',
    downgraded: '<span style="color:var(--down);font-size:11px;font-weight:700;">↘ 하향</span>',
    new: '<span style="color:var(--green);font-size:11px;font-weight:700;">NEW</span>',
    maintained: '<span style="color:var(--text-muted);font-size:11px;">유지</span>',
  };

  $('stocksTbody').innerHTML = filtered.map((s) => {
    const pf = getPfItem(s.name, s.ticker);
    const starIcon = pf?.status === 'holding' ? '💼' : (pf?.status === 'watch' ? '⭐' : '☆');
    const tagsHtml = (s.pattern_tags || []).map((t) =>
      `<span class="tag-chip ${t === '설거지경계' ? 'danger' : ''}">#${esc(t)}</span>`
    ).join('');
    const btRet = s.backtest ? `<span class="${pctClass(s.backtest.close_return_pct)}">${fmtPct(s.backtest.close_return_pct)}</span>` : '<span class="flat">-</span>';
    const fl = s.floor || {};
    const gr = s.guardrail || {};
    const sc = s.sector_class || {};
    const secBadge = sc.code === 'spring_greens'
      ? `<div class="phil-pill phil-ok" title="${esc(sc.desc)}">${esc(sc.label)}</div>`
      : (sc.code === 'farmland' ? `<div class="phil-pill phil-danger" title="${esc(sc.desc)}">${esc(sc.label)}</div>` : '');
    const flBadge = fl.short_label && fl.short_label !== '-'
      ? `<span class="phil-pill phil-${esc(fl.severity || 'neutral')}" title="${esc(fl.rule || '')}">${esc(fl.short_label)}</span>`
      : '';
    const grBadge = gr.badge
      ? `<span class="phil-pill phil-${esc(gr.severity || 'neutral')}" title="${esc(gr.advice || '')}">${esc(gr.badge)}</span>`
      : '';
    const pk = s.pokara || null;
    const pkBadge = pk
      ? `<span class="phil-pill ${pk.code === 'double_consensus' ? 'phil-ok' : (pk.code === 'conflict' ? 'phil-danger' : 'phil-neutral')}" title="${esc(pk.reason || pk.latest_title || '')}">${esc(pk.label)}</span>`
      : '';
    return `
      <tr onclick="openStockDrawer('${esc(s.name)}')">
        <td onclick="event.stopPropagation()">
          <button class="pf-star ${pf ? 'active' : ''}" title="클릭: ☆ → ⭐관심 → 💼보유 → 해제" onclick="cyclePortfolio('${esc(s.name)}','${esc(s.ticker)}')">${starIcon}</button>
        </td>
        <td>
          <div style="font-weight:700;">
            ${s.is_latest_broadcast ? '<span class="badge b-buy" style="margin-right:4px;font-size:10px;">🔥 최신</span>' : ''}${esc(s.name)}${kairosMiniBtnHtml(s.ticker, s.name)}
            <span style="font-size:11px;color:var(--text-muted);font-weight:400;">${esc(s.ticker)}</span>
          </div>
          <div style="font-size:11px;color:var(--text-muted);">${esc(s.role_in_sector || '')} ${pkBadge}</div>
        </td>
        <td>
          <div>${esc(s.sector || '-')}</div>
          ${secBadge}
        </td>
        <td>
          <div><span class="badge b-${esc(s.latest_action)}">${esc(s.action_label)}</span> ${shiftBadge[s.stance_shift] || ''}</div>
          <div>${flBadge}${grBadge}</div>
        </td>
        <td>${tagsHtml || '<span class="flat">-</span>'}</td>
        <td style="white-space:nowrap;">
          <strong>${s.mention_count}회</strong>
          <div style="font-size:11px;color:var(--text-muted);">${esc(s.first_date.slice(5))}→${esc(s.last_date.slice(5))}</div>
        </td>
        <td style="white-space:nowrap;">
          <div>${s.price ? fmtNum(s.price) + '원' : '-'} ${renderSparkline(s.sparkline)}</div>
          <div class="${pctClass(s.change_pct)}" style="font-size:11.5px;">${fmtPct(s.change_pct)}</div>
        </td>
        <td style="white-space:nowrap;">${btRet}</td>
        <td style="max-width:300px;">
          ${s.hts_memo ? `<div style="margin-bottom:3px;"><span style="display:inline-block;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:700;background:#fef3c7;color:#92400e;border:1px solid #fde68a;" title="김동호 HTS 관심종목 개인 메모 (${esc(s.hts_date || '')})">📝 HTS메모: ${esc(s.hts_memo)}</span></div>` : ''}
          ${s.entry_zone ? `<div style="font-size:12px;font-weight:600;color:var(--green);">🎯 ${esc(s.entry_zone)}</div>` : ''}
          <div style="font-size:11.5px;color:var(--text-muted);">${esc(s.latest_thesis || '').slice(0, 95)}</div>
        </td>
      </tr>
    `;
  }).join('');

  const mWrap = $('stocksMobileList');
  if (mWrap) {
    if (!filtered.length) {
      mWrap.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:26px 10px;font-size:13px;">조건에 맞는 종목이 없습니다.</div>';
    } else {
      mWrap.innerHTML = filtered.map((s) => {
        const pf = getPfItem(s.name, s.ticker);
        const starIcon = pf?.status === 'holding' ? '💼' : (pf?.status === 'watch' ? '⭐' : '☆');
        const fl = s.floor || {};
        const gr = s.guardrail || {};
        const sc = s.sector_class || {};
        const secPill = sc.code === 'spring_greens'
          ? `<span class="phil-pill phil-ok">${esc(sc.label)}</span>`
          : (sc.code === 'farmland' ? `<span class="phil-pill phil-danger">${esc(sc.label)}</span>` : '');
        const flPill = fl.short_label && fl.short_label !== '-'
          ? `<span class="phil-pill phil-${esc(fl.severity || 'neutral')}">${esc(fl.short_label)}</span>`
          : '';
        const grPill = gr.badge
          ? `<span class="phil-pill phil-${esc(gr.severity || 'neutral')}">${esc(gr.badge)}</span>`
          : '';
        const btRetHtml = s.backtest
          ? `<span class="m-st-ret ${pctClass(s.backtest.close_return_pct)}">추천대비 ${fmtPct(s.backtest.close_return_pct)}</span>`
          : '';
        return `
          <article class="m-stock-card" onclick="openStockDrawer('${esc(s.name)}')">
            <div class="m-st-row1">
              <div class="m-st-left">
                <button class="m-st-star" onclick="event.stopPropagation();cyclePortfolio('${esc(s.name)}','${esc(s.ticker)}')">${starIcon}</button>
                <div class="m-st-name-wrap">
                  <div class="m-st-name">
                    ${s.is_latest_broadcast ? '<span class="badge b-buy" style="font-size:10px;padding:1px 5px;">🔥최신</span>' : ''}
                    <span>${esc(s.name)}</span>
                  </div>
                  <div class="m-st-meta">${esc(s.ticker || '')} · ${esc(s.sector || '기타')} · ${s.mention_count}회 (${esc(s.last_date.slice(5))})</div>
                </div>
              </div>
              <div class="m-st-right">
                <div class="m-st-price">${s.price ? fmtNum(s.price) + '원' : '-'}</div>
                <div class="m-st-chg ${pctClass(s.change_pct)}">${fmtPct(s.change_pct)}</div>
              </div>
            </div>
            <div class="m-st-badges">
              <span class="badge b-${esc(s.latest_action)}">${esc(s.action_label)}</span>
              ${shiftBadge[s.stance_shift] || ''}
              ${secPill}${flPill}${grPill}
              ${btRetHtml}
            </div>
            ${(s.entry_zone || s.latest_thesis) ? `
              <div class="m-st-thesis">
                ${s.entry_zone ? `<div class="m-st-entry">🎯 ${esc(s.entry_zone)}</div>` : ''}
                <div>${esc(s.latest_thesis || '').slice(0, 120)}</div>
              </div>
            ` : ''}
          </article>
        `;
      }).join('');
    }
  }
}

/* ── 우측 종목 생애주기 드로어 ── */
window.openStockDrawer = function(name) {
  const s = (DASH.stocks || []).find((x) => x.name === name);
  if (!s) return;
  $('drawerTitle').textContent = `${s.name} (${s.ticker || '비상장/미매핑'})`;
  $('drawerSub').textContent = `${s.sector || '기타'} · ${s.role_in_sector || ''} · 총 ${s.mention_count}회 언급 (${s.first_date} ~ ${s.last_date})`;

  const bt = s.backtest;
  const btHtml = bt ? `
    <div class="kpi-grid" style="grid-template-columns:repeat(2,1fr);margin-bottom:0;">
      <div class="kpi-card"><div class="kpi-label">최초 추천(${esc(bt.entry_date)}) 종가 대비</div><div class="kpi-val ${pctClass(bt.close_return_pct)}">${fmtPct(bt.close_return_pct)}</div></div>
      <div class="kpi-card"><div class="kpi-label">익일 시가 진입 대비</div><div class="kpi-val ${pctClass(bt.next_open_return_pct)}">${fmtPct(bt.next_open_return_pct)}</div></div>
      <div class="kpi-card"><div class="kpi-label">기간 최고 수익률(Max)</div><div class="kpi-val up">${fmtPct(bt.max_gain_pct)}</div></div>
      <div class="kpi-card"><div class="kpi-label">최대 낙폭(MDD)</div><div class="kpi-val down">${fmtPct(bt.mdd_pct)}</div></div>
    </div>
  ` : '';

  const tags = (s.pattern_tags || []).map((t) => `<span class="tag-chip ${t === '설거지경계' ? 'danger' : ''}">#${esc(t)}</span>`).join('');
  const fl = s.floor || {};
  const gr = s.guardrail || {};
  const sc = s.sector_class || {};
  const philCard = `
    <div class="card" style="padding:10px 12px;background:var(--bg);border-left:4px solid ${fl.severity === 'danger' || gr.severity === 'danger' ? 'var(--up)' : (gr.severity === 'ok' ? 'var(--green)' : 'var(--primary)')};">
      <div style="font-weight:800;font-size:12.5px;margin-bottom:5px;">🏛️ 김동호 철학 자동 진단</div>
      <div style="margin-bottom:5px;">
        <span class="phil-pill phil-${sc.code === 'spring_greens' ? 'ok' : (sc.code === 'farmland' ? 'danger' : 'neutral')}">${esc(sc.label || '-')}</span>
        <span class="phil-pill phil-${esc(fl.severity || 'neutral')}">${esc(fl.label || '이평 대기')}</span>
        <span class="phil-pill phil-${esc(gr.severity || 'neutral')}">${esc(gr.badge || '-')}</span>
      </div>
      <div style="font-size:12px;margin-bottom:4px;">${esc(gr.advice || '')}</div>
      <div style="font-size:11px;color:var(--text-muted);display:flex;gap:10px;flex-wrap:wrap;">
        ${fl.ma120 ? `<span>120일: ${fmtNum(fl.ma120)}</span>` : ''}
        ${fl.ma200 ? `<span>200일: ${fmtNum(fl.ma200)} (${fmtPct(fl.vs_ma200_pct)})</span>` : ''}
        ${fl.ma300 ? `<span>300일: ${fmtNum(fl.ma300)} (${fmtPct(fl.vs_ma300_pct)}${fl.days_below_ma300 > 0 ? `, 이탈 ${fl.days_below_ma300}일` : ''})</span>` : ''}
        ${fl.ma600 ? `<span>600일: ${fmtNum(fl.ma600)} (${fmtPct(fl.vs_ma600_pct)})</span>` : ''}
      </div>
    </div>
  `;

  $('drawerBody').innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
      <span class="badge b-${esc(s.latest_action)}">${esc(s.action_label)}</span>
      ${s.price ? `<strong>${fmtNum(s.price)}원</strong> <span class="${pctClass(s.change_pct)}">${fmtPct(s.change_pct)}</span>` : ''}
      ${s.ticker ? `<button class="btn btn-primary btn-sm" style="margin-left:auto;" onclick="openStockAnalysis('${esc(s.ticker)}','${esc(s.name)}')">🔬 심층 분석 (4대신호등·캔들·포카라)</button>` : ''}
    </div>
    ${philCard}
    <div>${tags}</div>
    ${s.entry_zone ? `<div class="card" style="padding:10px;background:var(--bg);"><div style="font-size:11.5px;color:var(--green);font-weight:700;">🎯 진입 타점</div><div>${esc(s.entry_zone)}</div></div>` : ''}
    ${s.invalidation_rule ? `<div class="card" style="padding:10px;background:var(--bg);"><div style="font-size:11.5px;color:var(--up);font-weight:700;">🛑 손절 / 경계 기준</div><div>${esc(s.invalidation_rule)}</div></div>` : ''}
    ${btHtml}
    <div style="font-weight:700;font-size:13px;margin-top:4px;">🕒 김동호 방송 발언 히스토리 (최신순)</div>
    ${(s.timeline || []).map((t) => `
      <div class="timeline-card ${esc(t.action)}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong>${esc(t.date)}</strong>
          <span class="badge b-${esc(t.action)}">${esc(t.action_label)}</span>
        </div>
        ${t.price_notes ? `<div style="font-size:12px;color:var(--yellow);margin-bottom:3px;">💰 ${esc(t.price_notes)}</div>` : ''}
        <div style="font-size:12.5px;">${esc(t.thesis)}</div>
      </div>
    `).join('')}
  `;
  $('stockDrawerBackdrop').classList.add('open');
};

/* ── 5. TAB 2: 순환매 로드맵 & 밸류체인 ── */
function renderRotationBoard() {
  const rm = DASH.rotation_roadmap || [];
  $('roadmapGrid').innerHTML = rm.map((r) => `
    <div class="roadmap-card ${r.phase === 'active' ? 'active' : ''}">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
        <strong>${esc(r.period)}</strong>
        ${r.phase === 'active' ? '<span class="badge b-buy">진행 중</span>' : '<span class="badge b-watch">예정</span>'}
      </div>
      <div style="font-weight:700;margin-bottom:4px;">${esc(r.title)}</div>
      <div style="margin-bottom:6px;">${(r.sectors || []).map((s) => `<span class="tag-chip">${esc(s)}</span>`).join('')}</div>
      <div style="font-size:12px;color:var(--text-muted);">📌 ${esc(r.catalyst)}</div>
      <div style="font-size:12px;margin-top:4px;">💡 ${esc(r.strategy)}</div>
    </div>
  `).join('');

  const cards = DASH.sector_cards || [];
  const stanceColor = { overweight: 'b-buy', positive: 'b-accumulate', neutral: 'b-hold', take_profit: 'b-take_profit', avoid: 'b-avoid' };
  $('sectorBoard').innerHTML = cards.map((sc) => {
    const grp = sc.grouped || {};
    const roles = ['대장주', '신규3인방', '눌림목공략주', '설거지경계주'];
    return `
      <div class="sec-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong>${esc(sc.sector)}</strong>
          <span class="badge ${stanceColor[sc.stance] || 'b-watch'}">${esc(sc.stance)}</span>
        </div>
        ${sc.timeframe ? `<div style="font-size:11.5px;color:var(--primary);margin-bottom:4px;">⏱ ${esc(sc.timeframe)}</div>` : ''}
        <div style="font-size:12px;color:var(--text-muted);">${esc(sc.thesis || '')}</div>
        <div class="role-grid">
          ${roles.map((r) => `
            <div class="role-box">
              <div class="role-box-title">${esc(r)} (${(grp[r] || []).length})</div>
              ${(grp[r] || []).slice(0, 4).map((x) => `
                <div class="role-stock" onclick="openStockDrawer('${esc(x.name)}')">
                  <span>${esc(x.name)}</span>
                  <span class="${pctClass(x.change_pct)}">${x.change_pct !== null && x.change_pct !== undefined ? fmtPct(x.change_pct) : ''}</span>
                </div>
              `).join('') || '<div style="font-size:11px;color:var(--text-muted);">-</div>'}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');
}

async function loadValueChains() {
  try {
    const res = await apiGet('/api/value-chains');
    VC_DATA = res.data || { sectors: [] };
    renderValueChains();
  } catch (e) {}
}

window.openGoingImageModal = function(imgUrl, title, desc, postUrl) {
  if (!imgUrl) return;
  $('goingImgModalTitle').textContent = title || '📡 요약하는 고잉 그림표';
  $('goingImgModalEl').src = imgUrl;
  $('goingImgModalLink').href = postUrl || 'https://t.me/s/one_going';
  const descEl = $('goingImgModalDesc');
  if (desc) {
    descEl.style.display = 'block';
    descEl.textContent = desc;
  } else {
    descEl.style.display = 'none';
  }
  openModal('goingImgModalBackdrop');
};

function _renderManualOverridesList(list) {
  const box = $('msOverridesList');
  if (!box) return;
  if (!list || !list.length) {
    box.innerHTML = '<div style="color:#64748b;padding:8px 0;">아직 수동 지정한 종목이 없습니다.</div>';
    return;
  }
  box.innerHTML = list.map((it) => `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border-bottom:1px solid #f1f5f9;">
      <div style="min-width:0;">
        <strong style="color:#0f172a;">${esc(it.name)}</strong>
        <span style="color:#64748b;font-size:11px;">${esc(it.code || '')}</span>
        → <span class="kdh-ds-going-pill" style="margin-left:2px;">${esc(it.sector)}</span>
        ${it.note ? `<span style="color:#475569;margin-left:4px;">· ${esc(it.note)}</span>` : ''}
      </div>
      <button type="button" class="btn btn-sm" style="padding:2px 7px;font-size:11px;" onclick="removeManualSector('${esc(it.name)}','${esc(it.sector)}')">삭제</button>
    </div>
  `).join('');
}

window.openManualSectorModal = async function(stockName = '', ticker = '', defaultSector = '') {
  if (STATIC_MODE) {
    toast('수동 섹터 지정은 PC/NAS 로컬 서버에서 사용할 수 있습니다.');
    return;
  }
  $('msStockName').value = stockName || '';
  $('msStockTicker').value = ticker || '';
  $('msSubSector').value = '';
  $('msNote').value = '';
  $('msCustomSectorWrap').style.display = 'none';
  $('msSectorCustom').value = '';
  openModal('manualSectorModalBackdrop');

  const res = await apiGet('/api/going-sector-map');
  const secs = (res && res.sectors) || [];
  const sel = $('msSectorSelect');
  sel.innerHTML = secs.map((s) => `<option value="${esc(s.name)}">${esc(s.name)} (${s.stock_count}종목)</option>`).join('')
    + '<option value="__custom__">+ 새 섹터 직접 입력...</option>';
  if (defaultSector && secs.some((s) => s.name === defaultSector)) {
    sel.value = defaultSector;
  }
  _renderManualOverridesList((res && res.manual_overrides) || []);
  if (!stockName) setTimeout(() => $('msStockName').focus(), 50);
  else setTimeout(() => $('msNote').focus(), 50);
};

window.removeManualSector = async function(stockName, sectorName) {
  const res = await apiPost('/api/going-sector-map/remove', {
    stock_name: stockName,
    sector_name: sectorName,
    rebuild_daily: true,
  });
  if (res && res.ok) {
    _renderManualOverridesList((res.summary && res.summary.manual_overrides) || []);
    if (res.daily_sectors && res.daily_sectors.ok) {
      DAILY_SECTORS = res.daily_sectors;
      renderDailySectors();
    }
    toast(`🗑️ ${stockName} (${sectorName}) 수동 지정 삭제 완료`);
  }
};

async function refreshGoingSectors(btnEl) {
  if (STATIC_MODE) {
    toast('모바일 정적 웹에서는 PC/NAS에서 최신화된 고잉 데이터가 표시됩니다.');
    return;
  }
  const origTxt = btnEl ? btnEl.textContent : '';
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ 고잉 AI 비전 분석 중...'; }
  toast('📡 요약하는 고잉(@one_going) 최신 글·그림표 수집 및 분석 중...');
  try {
    const res = await apiPost('/api/going-sectors/refresh', { use_ai: true, sync_vc: true, max_ai: 8 });
    if (res && res.ok) {
      GOING_DATA = res.going || null;
      if (res.value_chains && res.value_chains.sectors) {
        VC_DATA = res.value_chains;
        renderValueChains();
      }
      // 오늘의 주도 섹터 탭 데이터도 즉시 갱신
      if (DAILY_SECTORS && DAILY_SECTORS.ok && GOING_DATA) {
        const posts = (GOING_DATA.posts || []).filter((p) => (p.parsed && p.parsed.is_sector_post) || (p.parsed && ['market_summary', 'sector_breakdown', 'theme_chart'].includes(p.parsed.post_type)));
        DAILY_SECTORS.going_brief = {
          ok: true,
          channel: GOING_DATA.channel || '@one_going',
          channel_url: GOING_DATA.channel_url || 'https://t.me/s/one_going',
          updated_at: GOING_DATA.updated_at || '',
          ai_engine: GOING_DATA.ai_engine || '',
          latest_market_brief: GOING_DATA.latest_market_brief || null,
          sector_board: (GOING_DATA.sector_board || []).slice(0, 10),
          schedules: (GOING_DATA.schedules || []).slice(0, 6),
          chart_gallery: posts.filter((p) => p.image).slice(0, 8).map((p) => ({
            id: p.id, url: p.url, date: p.date,
            headline: (p.parsed && p.parsed.headline) || p.first_line || '',
            summary: (p.parsed && p.parsed.summary) || '',
            image: p.image,
            sectors: ((p.parsed && p.parsed.sectors) || []).map((s) => s.name).filter(Boolean),
          })),
        };
        renderDailySectors();
      }
      const vcInfo = (GOING_DATA && GOING_DATA.vc_sync) || {};
      toast(`✅ 고잉 동기화 완료! (${(GOING_DATA && GOING_DATA.sector_board && GOING_DATA.sector_board.length) || 0}섹터 · 밸류체인 +${vcInfo.added_stocks || 0}종목)`);
    } else {
      toast('고잉 동기화 실패: ' + ((res && res.error) || '알 수 없는 오류'));
    }
  } catch (e) {
    toast('고잉 동기화 오류: ' + e.message);
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = origTxt; }
  }
}

function renderValueChains() {
  const secs = VC_DATA.sectors || [];
  if (!secs.length) {
    $('vcGrid').innerHTML = '<div style="color:var(--text-muted);">밸류체인 데이터가 없습니다.</div>';
    return;
  }
  $('vcGrid').innerHTML = secs.slice(0, 16).map((sec) => {
    const subs = sec.sub_sectors || sec.subsectors || sec.children || [];
    const isGoingSec = sec.source === 'going' || Boolean(sec.going_updated_at);
    return `
      <div class="vc-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
          <div style="font-weight:800;font-size:13.5px;">${esc(sec.name || sec.sector)}</div>
          ${isGoingSec ? `<span class="vc-going-badge" title="요약하는 고잉(@one_going) 연동">📡 고잉${sec.going_updated_at ? ' ' + esc(sec.going_updated_at.slice(5)) : ''}</span>` : ''}
        </div>
        ${sec.summary ? `<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:7px;line-height:1.45;">${esc(sec.summary)}</div>` : ''}
        ${subs.slice(0, 5).map((sub) => {
          const stockObjs = (sub.stocks || []).map((st) => typeof st === 'string' ? { name: st } : st).filter((st) => st && st.name);
          return `
            <div style="margin-bottom:7px;">
              <div style="font-size:11.5px;font-weight:700;color:var(--text-muted);">${esc(sub.name || sub.title)}</div>
              <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:3px;">
                ${stockObjs.slice(0, 10).map((st) => {
                  const nm = st.name;
                  const q = VC_QUOTES[nm];
                  const chg = q ? (q.change_pct !== undefined ? q.change_pct : q.ratio) : undefined;
                  const qTxt = chg !== undefined ? ` <span class="${pctClass(chg)}">${fmtPct(chg)}</span>` : '';
                  const isLeader = chg !== undefined && chg >= 5;
                  const fromGoing = st.source === 'going';
                  return `<span class="filter-chip" style="padding:2px 7px;${isLeader ? 'border-color:var(--up);' : (fromGoing ? 'border-color:#93c5fd;background:#eff6ff;' : '')}" title="${esc(st.desc || '')}" onclick="quickOpenByName('${esc(nm)}')">${isLeader ? '👑 ' : (fromGoing ? '📡 ' : '')}${esc(nm)}${qTxt}</span>`;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }).join('');
}

window.quickOpenByName = async function(name) {
  const kdh = (DASH.stocks || []).find((x) => x.name === name);
  if (kdh && kdh.ticker) {
    openStockAnalysis(kdh.ticker, kdh.name);
    return;
  }
  const res = await apiGet(`/api/stock/search?q=${encodeURIComponent(name)}`);
  const hit = (res.results || [])[0];
  if (hit) openStockAnalysis(hit.ticker, hit.name);
  else toast(`'${name}' 종목코드를 찾지 못했습니다.`);
};

/* ── 6. TAB 3: 실전 성과 백테스트 ── */
function renderBacktest() {
  const bt = DASH.backtest || {};
  $('btKpiGrid').innerHTML = `
    <div class="kpi-card"><div class="kpi-label">백테스트 대상 (긍정 추천)</div><div class="kpi-val">${bt.priced_picks || 0}종목</div></div>
    <div class="kpi-card"><div class="kpi-label">적중률 (승률)</div><div class="kpi-val up">${bt.win_rate !== null && bt.win_rate !== undefined ? bt.win_rate + '%' : '-'}</div></div>
    <div class="kpi-card"><div class="kpi-label">평균 수익률 (추천일 종가)</div><div class="kpi-val ${pctClass(bt.avg_return_pct)}">${fmtPct(bt.avg_return_pct)}</div></div>
    <div class="kpi-card"><div class="kpi-label">익일 시가 진입 평균</div><div class="kpi-val ${pctClass(bt.avg_next_open_return_pct)}">${fmtPct(bt.avg_next_open_return_pct)}</div></div>
    <div class="kpi-card"><div class="kpi-label">평균 최고 수익률 (Max)</div><div class="kpi-val up">${fmtPct(bt.avg_max_gain_pct)}</div></div>
    <div class="kpi-card"><div class="kpi-label">평균 최대 낙폭 (MDD)</div><div class="kpi-val down">${fmtPct(bt.avg_mdd_pct)}</div></div>
    <div class="kpi-card"><div class="kpi-label">5일 / 10일 / 20일 평균</div><div style="font-size:13px;font-weight:700;margin-top:6px;">${fmtPct(bt.avg_5d)} / ${fmtPct(bt.avg_10d)} / ${fmtPct(bt.avg_20d)}</div></div>
  `;

  $('btSectorStats').innerHTML = (bt.sector_stats || []).map((s) => `
    <div class="kpi-card">
      <div class="kpi-label">${esc(s.sector)} (${s.count}종목)</div>
      <div style="font-size:16px;font-weight:800;margin-top:3px;" class="${pctClass(s.avg_return_pct)}">${fmtPct(s.avg_return_pct)}</div>
      <div style="font-size:11.5px;color:var(--text-muted);">승률 ${s.win_rate}%</div>
    </div>
  `).join('');

  $('btTbody').innerHTML = (bt.items || []).map((x) => `
    <tr onclick="openStockDrawer('${esc(x.name)}')">
      <td><strong>${esc(x.name)}</strong> <span style="font-size:11px;color:var(--text-muted);">${esc(x.ticker)}</span></td>
      <td>${esc(x.sector)}</td>
      <td>${esc(x.entry_date)}</td>
      <td>${fmtNum(x.entry_close)}원</td>
      <td>${fmtNum(x.current_price)}원</td>
      <td class="${pctClass(x.close_return_pct)}">${fmtPct(x.close_return_pct)}</td>
      <td class="${pctClass(x.next_open_return_pct)}">${fmtPct(x.next_open_return_pct)}</td>
      <td class="up">${fmtPct(x.max_gain_pct)}</td>
      <td class="down">${fmtPct(x.mdd_pct)}</td>
      <td>${x.days_elapsed}거래일</td>
    </tr>
  `).join('');
}

/* ── 7. TAB 4: 내 포트폴리오 ── */
window.cyclePortfolio = async function(name, ticker) {
  const key = ticker || name;
  const items = { ...(PORTFOLIO.items || {}) };
  const cur = items[key];
  if (!cur) {
    items[key] = { name, ticker, status: 'watch', avg_price: 0, qty: 0, memo: '' };
    toast(`⭐ ${name} 관심 종목 등록`);
  } else if (cur.status === 'watch') {
    items[key] = { ...cur, status: 'holding' };
    toast(`💼 ${name} 보유 종목 전환`);
  } else {
    delete items[key];
    toast(`${name} 포트폴리오에서 제거`);
  }
  await persistPortfolio(items);
};

async function persistPortfolio(items) {
  const res = await apiPost('/api/portfolio', { items });
  if (res.ok) {
    PORTFOLIO = res.portfolio;
    DASH.portfolio = PORTFOLIO;
    DASH.portfolio_alerts = res.portfolio_alerts || [];
    renderAlertBanner();
    renderStocksTable();
    renderPortfolio();
  }
}

function renderPortfolio() {
  const items = Object.entries(PORTFOLIO.items || {});
  const byTicker = new Map((DASH.stocks || []).map((s) => [s.ticker, s]));
  const byName = new Map((DASH.stocks || []).map((s) => [s.name, s]));

  if (!items.length) {
    $('pfTbody').innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:24px;">등록된 보유/관심 종목이 없습니다. 종목 추종 보드에서 ☆ 아이콘을 눌러 추가해 보세요.</td></tr>';
    return;
  }

  $('pfTbody').innerHTML = items.map(([key, it]) => {
    const kdh = byTicker.get(it.ticker) || byName.get(it.name);
    const curP = kdh?.price || 0;
    const avgP = Number(it.avg_price || 0);
    const qty = Number(it.qty || 0);
    let pnlHtml = '-';
    if (curP > 0 && avgP > 0) {
      const pct = ((curP / avgP) - 1) * 100;
      const diff = (curP - avgP) * qty;
      pnlHtml = `<span class="${pctClass(pct)}">${fmtPct(pct)}</span>` + (qty > 0 ? `<div style="font-size:11px;" class="${pctClass(diff)}">${diff > 0 ? '+' : ''}${fmtNum(diff)}원</div>` : '');
    }
    if (it.status === 'holding' && qty >= 3) {
      const q1 = Math.floor(qty / 3);
      const q2 = Math.floor(qty / 3);
      const q3 = qty - q1 - q2;
      pnlHtml += `<div class="split-guide">📐 <strong>1/3 분할매도</strong>: 1차 ${q1}주 · 2차 ${q2}주 · 잔여 ${q3}주 추세추종</div>`;
    }
    const fl = kdh?.floor || {};
    const gr = kdh?.guardrail || {};
    const kdhTxt = kdh
      ? `<div><span class="badge b-${esc(kdh.latest_action)}">${esc(kdh.action_label)}</span> ${fl.short_label && fl.short_label !== '-' ? `<span class="phil-pill phil-${esc(fl.severity || 'neutral')}">${esc(fl.short_label)}</span>` : ''} ${gr.badge ? `<span class="phil-pill phil-${esc(gr.severity || 'neutral')}">${esc(gr.badge)}</span>` : ''}</div><div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">${esc(kdh.entry_zone || kdh.latest_thesis || '').slice(0, 70)}</div>`
      : '<span class="flat">최근 방송 미언급</span>';
    return `
      <tr data-pf-key="${esc(key)}">
        <td>
          <select class="pf-status" style="padding:4px;border-radius:6px;background:var(--bg);border:1px solid var(--border);">
            <option value="watch" ${it.status === 'watch' ? 'selected' : ''}>⭐ 관심</option>
            <option value="holding" ${it.status === 'holding' ? 'selected' : ''}>💼 보유</option>
          </select>
        </td>
        <td onclick="openStockDrawer('${esc(it.name)}')"><strong>${esc(it.name)}</strong> <span style="font-size:11px;color:var(--text-muted);">${esc(it.ticker)}</span></td>
        <td>${curP ? fmtNum(curP) + '원' : '-'}</td>
        <td><input class="pf-avg" type="number" value="${avgP}" style="width:95px;padding:4px 6px;border-radius:6px;background:var(--bg);border:1px solid var(--border);" /></td>
        <td><input class="pf-qty" type="number" value="${qty}" style="width:70px;padding:4px 6px;border-radius:6px;background:var(--bg);border:1px solid var(--border);" /></td>
        <td>${pnlHtml}</td>
        <td>${kdhTxt}</td>
        <td><input class="pf-memo" type="text" value="${esc(it.memo || '')}" placeholder="매매 메모..." style="width:140px;padding:4px 6px;border-radius:6px;background:var(--bg);border:1px solid var(--border);" /></td>
        <td><button class="btn btn-sm btn-danger" onclick="removePf('${esc(key)}')">삭제</button></td>
      </tr>
    `;
  }).join('');
}

window.removePf = async function(key) {
  const items = { ...(PORTFOLIO.items || {}) };
  delete items[key];
  await persistPortfolio(items);
};

/* ── 7-B. 김동호 '사이클링 히트' 계좌 복구 플래너 ── */
function renderCyclingHit() {
  const box = $('cyclingResult');
  if (!box) return;
  const principal = Math.max(100, Number($('cyPrincipal')?.value || 10000));
  const current = Math.max(100, Number($('cyCurrent')?.value || 5000));
  const q1 = Number($('cyQ1')?.value || 0);
  const q2 = Number($('cyQ2')?.value || 0);
  const q3 = Number($('cyQ3')?.value || 0);
  const q4 = Number($('cyQ4')?.value || 0);

  localStorage.setItem('kdh_cycling', JSON.stringify({ principal, current, q1, q2, q3, q4 }));

  const lossPct = ((current / principal) - 1) * 100;
  const keep70 = Math.round(current * 0.7);
  const cash30 = Math.round(current * 0.3);
  const perSlot10 = Math.round(current * 0.1);
  const sumPct = q1 + q2 + q3 + q4;
  // 10% 비중(1슬롯 기준) 연간 누적 수익률(단순 합산 릴레이 공식: 김동호 바이블 4장)
  const relayProfit = Math.round(perSlot10 * (sumPct / 100));
  // 3개 슬롯 평균으로 계산 시 vs 1슬롯 릴레이 비교
  const finalBalance = current + relayProfit;
  const finalVsPrincipal = ((finalBalance / principal) - 1) * 100;

  box.innerHTML = `
    <div class="cycling-box">
      <div class="c-label">현재 계좌 상태</div>
      <div class="c-val ${pctClass(lossPct)}">${fmtPct(lossPct)}</div>
      <div class="c-sub">원금 ${fmtNum(principal)}만 → 현재 ${fmtNum(current)}만</div>
    </div>
    <div class="cycling-box">
      <div class="c-label">1단계: 70% 유지 / 30% 현금화</div>
      <div class="c-val" style="color:var(--primary);">${fmtNum(cash30)}만 원 현금화</div>
      <div class="c-sub">기존 보유 ${fmtNum(keep70)}만 유지 · 30%만 골고루 확보</div>
    </div>
    <div class="cycling-box">
      <div class="c-label">2단계: 10% 비중 × 3개 주도주</div>
      <div class="c-val">${fmtNum(perSlot10)}만 원 / 종목</div>
      <div class="c-sub">봄나물 주도주 3종목 분산 (총 ${fmtNum(perSlot10 * 3)}만)</div>
    </div>
    <div class="cycling-box" style="border-color:${finalBalance >= principal ? 'rgba(16,185,129,0.5)' : 'var(--border)'};background:${finalBalance >= principal ? 'var(--green-soft)' : 'var(--bg)'};">
      <div class="c-label">3단계: 분기 릴레이 누적 (${fmtNum(sumPct)}%)</div>
      <div class="c-val ${pctClass(finalVsPrincipal)}">${fmtNum(finalBalance)}만 원 (${fmtPct(finalVsPrincipal)})</div>
      <div class="c-sub">릴레이 수익 +${fmtNum(relayProfit)}만 · ${finalBalance >= principal ? '🎉 원금 완전 복구 달성!' : `복구까지 ${fmtNum(principal - finalBalance)}만 남음`}</div>
    </div>
  `;
}

/* ── 8. 개별 종목 심층 분석 모달 (4대 신호등 · 캔들 · 006 DB · 1장 브리핑 · 포카라 인앱 QR) ── */
window.openStockAnalysis = async function(ticker, name) {
  CURRENT_ANALYSIS = { ticker, name };
  $('anTitle').textContent = `${name} (${ticker})`;
  $('anSub').textContent = '심층 데이터 조회 중...';
  $('anBody').innerHTML = '<div style="padding:30px;text-align:center;color:var(--text-muted);">네이버 시세 · 캔들 · 4대 신호등 · 006 DB를 불러오는 중...</div>';
  openModal('analysisModalBackdrop');

  let res;
  try {
    res = await apiGet(`/api/stock/analysis?ticker=${encodeURIComponent(ticker)}&name=${encodeURIComponent(name)}`);
  } catch (e) {
    $('anSub').textContent = '조회 오류';
    $('anBody').innerHTML = `<div style="color:var(--up);padding:16px;">심층 분석 요청 실패: ${esc(e.message)}</div>`;
    return;
  }
  if (!res || !res.ok) {
    $('anSub').textContent = '조회 실패';
    $('anBody').innerHTML = `<div style="color:var(--up);padding:16px;">분석 실패: ${esc(res?.error || '알 수 없는 오류')}</div>`;
    return;
  }
  const intel = res.intel || {};
  const q = intel.price || intel.quote || {};
  const parseNum = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(String(v).replace(/,/g, ''));
    return Number.isNaN(n) ? null : n;
  };
  const curP = parseNum(q.close_num ?? q.price ?? q.close ?? q.current_price) ?? res.kdh_stock?.price;
  const chgPct = parseNum(q.ratio ?? q.change_pct ?? q.fluctuations_ratio) ?? res.kdh_stock?.change_pct;
  const extraMeta = [
    q.market_value ? `시총 ${q.market_value}` : '',
    q.per ? `PER ${q.per}` : '',
    q.pbr ? `PBR ${q.pbr}` : '',
    q.foreign_ratio ? `외인 ${q.foreign_ratio}` : '',
  ].filter(Boolean).join(' · ');
  $('anSub').textContent = `${curP ? fmtNum(curP) + '원 (' + fmtPct(chgPct) + ')' : ''}${extraMeta ? ' · ' + extraMeta : ''}`;

  const lights = (res.judgment?.signals || res.judgment?.lights || []).map((l) => `
    <div class="light-card">
      <div style="font-weight:700;font-size:12.5px;margin-bottom:4px;">
        <span class="light-dot dot-${esc(l.light || 'gray')}"></span>${esc(l.label)}
      </div>
      <div style="font-weight:700;font-size:12px;">${esc(l.status)}</div>
      <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">${esc(l.detail || '')}</div>
    </div>
  `).join('');

  const candleSvg = renderCandleSvg(res.candles?.candles || res.candles?.bars || []);
  const newsHtml = (intel.news || []).slice(0, 6).map((n) => `
    <div style="padding:5px 0;border-bottom:1px solid var(--border);font-size:12px;">
      <a href="${esc(n.url || '#')}" target="_blank">${esc(n.title)}</a>
      <span style="color:var(--text-muted);font-size:11px;margin-left:6px;">${esc((n.datetime || '').slice(0, 10))}</span>
    </div>
  `).join('') || '<div class="flat">뉴스 없음</div>';

  const db = res.taerin_db || {};
  const mybox = db.mybox || {};
  const myboxCnt = (mybox.upgrades?.length || 0) + (mybox.reports?.length || 0);
  const briefHtml = renderBriefCard(res.cached_brief);
  const dbIntelHtml = renderTaerinDbIntel(db, intel);

  $('anBody').innerHTML = `
    <div class="lights-grid">${lights}</div>
    <div class="card" style="margin-bottom:12px;">
      <div class="card-head">
        <div class="card-title">📈 캔들 차트</div>
        <div style="display:flex;gap:5px;">
          <button class="btn btn-sm btn-primary" id="btnCandleDay" onclick="reloadCandles('${esc(ticker)}','day')">일봉</button>
          <button class="btn btn-sm" id="btnCandleWeek" onclick="reloadCandles('${esc(ticker)}','week')">주봉</button>
        </div>
      </div>
      <div id="anCandleBox">${candleSvg}</div>
    </div>

    <div class="card" style="margin-bottom:12px;">
      <div class="card-head">
        <div class="card-title">🧠 Gemini 1장 브리핑 & 006 DB 인텔 (리포트/상향 ${myboxCnt}건)</div>
        <button class="btn btn-sm btn-primary" id="btnGenBrief" onclick="generateBrief('${esc(ticker)}','${esc(name)}',true)">✨ 1장 브리핑 생성</button>
      </div>
      <div id="anBriefBox">${briefHtml}</div>
      ${dbIntelHtml}
    </div>

    <div class="card" style="margin-bottom:12px;">
      <div class="card-head">
        <div class="card-title">
          🔐 네이버 프리미엄(포카라) 리서치
          ${NAVER_SESSION.logged_in ? '<span class="badge b-buy" style="margin-left:6px;">✅ 세션 연결됨</span>' : '<span class="badge b-watch" style="margin-left:6px;">로그인 필요</span>'}
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <button class="btn btn-sm ${NAVER_SESSION.logged_in ? 'btn-primary' : ''}" id="btnFetchPokara" onclick="fetchPokara('${esc(name)}','${esc(res.kdh_stock?.sector || '')}',false)">🔎 포카라 검색</button>
          ${NAVER_SESSION.logged_in
            ? ''
            : `<button class="btn btn-sm btn-naver-out" onclick="startQrLogin(() => fetchPokara('${esc(name)}','${esc(res.kdh_stock?.sector || '')}',true))">📱 인앱 QR 로그인</button>`}
        </div>
      </div>
      <div id="anPokaraBox" style="font-size:12.5px;color:var(--text-muted);">${NAVER_SESSION.logged_in
        ? '상단에서 로그인된 네이버 세션을 그대로 사용합니다. <strong>포카라 검색</strong> 버튼만 누르면 바로 조회됩니다.'
        : '상단 <strong>🔐 네이버 QR 로그인</strong>으로 1회만 로그인하면 앱 내 모든 종목에서 재로그인 없이 포카라를 조회할 수 있습니다.'}</div>
    </div>

    <div class="card">
      <div class="card-head"><div class="card-title">📰 최신 종목 뉴스</div></div>
      ${newsHtml}
    </div>
  `;
  // NAS 포카라 DB(0.01초) 즉시 자동 조회
  if (typeof fetchPokara === 'function') {
    fetchPokara(name, res.kdh_stock?.sector || '', false);
  }
};

function renderTaerinDbIntel(db, intel) {
  const parts = [];
  const deal = intel?.deal_summary || {};
  const sup = db?.supply || null;
  const pills = [];
  if (deal.days > 0) {
    pills.push(`5일 외인 ${deal.foreign_5d_eok > 0 ? '+' : ''}${deal.foreign_5d_eok}억 · 기관 ${deal.inst_5d_eok > 0 ? '+' : ''}${deal.inst_5d_eok}억`);
  }
  if (sup && sup.osc_pct !== null && sup.osc_pct !== undefined) {
    pills.push(`006 수급 오실레이터 ${Number(sup.osc_pct).toFixed(0)}% (${esc(sup.osc_zone || '-')})`);
  }
  if (sup && sup.rs_avg !== null && sup.rs_avg !== undefined) {
    pills.push(`RS 평균 ${Number(sup.rs_avg).toFixed(1)}`);
  }
  if (db?.mybox?.backlog) {
    const bl = db.mybox.backlog;
    pills.push(`수주잔고 ${esc(bl.latest_quarter || '')} ${esc(bl.latest_val)}${esc(bl.unit || '')}${bl.is_ath ? ' 🏆신고가' : ''}`);
  }
  if (db?.mybox?.accel) {
    pills.push(`가속모멘텀 #${esc(db.mybox.accel.rank_no)}`);
  }
  if (pills.length) {
    parts.push(`<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">${pills.map((p) => `<span class="regime-pill" style="font-size:11px;">${p}</span>`).join('')}</div>`);
  }
  const upgrades = db?.mybox?.upgrades || [];
  if (upgrades.length) {
    parts.push(`
      <div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--border);font-size:12px;">
        <div style="font-weight:700;margin-bottom:4px;">📌 MYBOX 영익·목표가 상향 (${upgrades.length}건)</div>
        ${upgrades.slice(0, 3).map((u) => `
          <div style="margin-bottom:3px;color:var(--text-muted);">
            <strong style="color:var(--text);">${esc(u.report_date)} ${esc(u.broker)}</strong> · 영익 ${esc(u.op_action || '-')} · 목표가 ${esc(u.tp_new || '-')} — ${esc((u.reason || '').slice(0, 90))}
          </div>
        `).join('')}
      </div>
    `);
  }
  const naverReps = intel?.reports || [];
  if (naverReps.length) {
    parts.push(`
      <div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--border);font-size:12px;">
        <div style="font-weight:700;margin-bottom:4px;">📑 최신 증권사 리포트 (${naverReps.length}건)</div>
        ${naverReps.slice(0, 3).map((r) => `
          <div style="margin-bottom:3px;">
            <a href="${esc(r.url || '#')}" target="_blank">${esc(r.title)}</a>
            <span style="color:var(--text-muted);font-size:11px;margin-left:6px;">${esc(r.broker)} · ${esc(r.date)}</span>
          </div>
        `).join('')}
      </div>
    `);
  }
  return parts.join('');
}

function renderCandleSvg(raw) {
  let bars = [];
  if (Array.isArray(raw)) {
    bars = raw;
  } else if (raw && Array.isArray(raw.dates)) {
    bars = raw.dates.map((d, i) => ({
      date: d,
      open: raw.open?.[i],
      high: raw.high?.[i],
      low: raw.low?.[i],
      close: raw.close?.[i],
      ma20: raw.ma20?.[i],
    }));
  }
  if (!bars.length) return '<div style="padding:20px;text-align:center;color:var(--text-muted);">차트 데이터 없음</div>';
  const slice = bars.slice(-55);
  const w = 820, h = 195, pad = 16;
  const highs = slice.map((b) => Number(b.high || b.close));
  const lows = slice.map((b) => Number(b.low || b.close));
  const maxP = Math.max(...highs), minP = Math.min(...lows);
  const span = maxP - minP || 1;
  const step = (w - pad * 2) / slice.length;
  const yOf = (p) => h - pad - ((p - minP) / span) * (h - pad * 2);

  const shapes = slice.map((b, i) => {
    const x = pad + i * step + step / 2;
    const o = Number(b.open || b.close), c = Number(b.close), hi = Number(b.high || c), lo = Number(b.low || c);
    const col = c >= o ? '#ef4444' : '#3b82f6';
    const top = yOf(Math.max(o, c)), bot = yOf(Math.min(o, c));
    const bh = Math.max(1.5, bot - top);
    const bw = Math.max(2, step * 0.62);
    return `<line x1="${x.toFixed(1)}" y1="${yOf(hi).toFixed(1)}" x2="${x.toFixed(1)}" y2="${yOf(lo).toFixed(1)}" stroke="${col}" stroke-width="1.2"/>
            <rect x="${(x - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${col}"/>`;
  }).join('');

  const maPts = slice
    .map((b, i) => b.ma20 ? `${(pad + i * step + step / 2).toFixed(1)},${yOf(Number(b.ma20)).toFixed(1)}` : null)
    .filter(Boolean).join(' ');

  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:195px;background:var(--bg);border-radius:8px;">
    ${shapes}
    ${maPts ? `<polyline fill="none" stroke="#f59e0b" stroke-width="1.5" points="${maPts}"/>` : ''}
    <text x="${pad}" y="13" fill="#94a3b8" font-size="10">고가 ${fmtNum(maxP)}</text>
    <text x="${pad}" y="${h - 4}" fill="#94a3b8" font-size="10">저가 ${fmtNum(minP)} · 노란선: 20일선</text>
  </svg>`;
}

window.reloadCandles = async function(ticker, tf) {
  const btnDay = $('btnCandleDay');
  const btnWeek = $('btnCandleWeek');
  if (btnDay) btnDay.className = `btn btn-sm ${tf === 'day' ? 'btn-primary' : ''}`;
  if (btnWeek) btnWeek.className = `btn btn-sm ${tf === 'week' ? 'btn-primary' : ''}`;
  $('anCandleBox').innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);">차트 불러오는 중...</div>';
  try {
    const res = await apiGet(`/api/stock/candles?ticker=${encodeURIComponent(ticker)}&timeframe=${tf}`);
    $('anCandleBox').innerHTML = renderCandleSvg(res.candles?.candles || res.candles?.bars || []);
  } catch (e) {
    $('anCandleBox').innerHTML = `<div style="padding:20px;text-align:center;color:var(--up);">차트 조회 오류: ${esc(e.message)}</div>`;
  }
};

/* ── 종목명 옆 간편 차트 버튼 & 모달 ── */
let QUICK_CHART_STATE = { ticker: '', name: '', tf: 'day', bars: [] };

function kairosMiniBtnHtml(ticker, name) {
  const tk = String(ticker || '').trim();
  const nm = String(name || '').trim();
  if (!tk) return '';
  const safeTk = esc(tk).replace(/'/g, "\\'");
  const safeNm = esc(nm).replace(/'/g, "\\'");
  return `<button type="button" class="kairos-link-btn pc-only" title="${esc(nm)} (${esc(tk)}) 카이로스 HTS 바로 열기" onclick="event.stopPropagation();openInKairos('${safeTk}','${safeNm}')">카</button>`;
}

function quickChartBtnHtml(ticker, name, inline = false) {
  const tk = String(ticker || '').trim();
  const nm = String(name || '').trim();
  if (!tk) return '';
  const cls = inline ? 'quick-chart-btn quick-chart-btn-inline' : 'quick-chart-btn';
  const safeTk = esc(tk).replace(/'/g, "\\'");
  const safeNm = esc(nm).replace(/'/g, "\\'");
  return (
    `<button type="button" class="${cls}" title="${esc(nm)} 간편 차트 보기" onclick="event.stopPropagation();openQuickChart('${safeTk}','${safeNm}')">📈 차트</button>` +
    kairosMiniBtnHtml(tk, nm)
  );
}

window.openInKairos = async function(ticker, name) {
  const code = String(ticker || '').replace(/\D/g, '').padStart(6, '0');
  const nm = String(name || '').trim();
  if (!code || code === '000000') return;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1800);
    const resp = await fetch(`http://127.0.0.1:8765/open?code=${encodeURIComponent(code)}&name=${encodeURIComponent(nm)}`, {
      method: 'GET',
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.ok) {
      toast(`🔗 카이로스 연동 완료: ${nm || code} (${code})`);
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    toast(`⚠️ ${data.error || '카이로스 창을 찾지 못했습니다'} (${code} 복사됨)`);
  } catch (e) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    toast(`📋 ${code} 복사됨 · 원클릭 카이로스 자동전환을 쓰려면 PC에서 [카이로스_연동실행.bat]을 켜두세요!`);
  }
};

function _qcParseBars(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.dates)) {
    return raw.dates.map((d, i) => ({
      date: d,
      open: raw.open?.[i],
      high: raw.high?.[i],
      low: raw.low?.[i],
      close: raw.close?.[i],
      volume: raw.volume?.[i],
      ma5: raw.ma5?.[i],
      ma20: raw.ma20?.[i],
      ma60: raw.ma60?.[i],
    }));
  }
  return [];
}

function _qcFormatHover(bar, prevClose) {
  if (!bar) return '캔들 위에 마우스를 올리면 일자별 시가·고가·저가·종가·거래량을 확인할 수 있습니다.';
  const o = Number(bar.open || bar.close || 0);
  const h = Number(bar.high || bar.close || 0);
  const l = Number(bar.low || bar.close || 0);
  const c = Number(bar.close || 0);
  const v = Number(bar.volume || 0);
  const base = Number(prevClose || o || 0);
  const chg = base > 0 ? ((c - base) / base) * 100 : 0;
  const chgCls = chg > 0 ? 'up' : (chg < 0 ? 'down' : 'flat');
  return `
    <strong style="color:#0f172a;">${esc(bar.date || '')}</strong>
    <span>시 <b>${fmtNum(o)}</b></span>
    <span>고 <b class="up">${fmtNum(h)}</b></span>
    <span>저 <b class="down">${fmtNum(l)}</b></span>
    <span>종 <b>${fmtNum(c)}원</b> <b class="${chgCls}">(${fmtPct(chg)})</b></span>
    <span>거래량 <b>${fmtNum(v)}</b></span>
  `;
}

window._qcHoverIdx = function(idx) {
  const bars = QUICK_CHART_STATE.bars || [];
  const bar = bars[idx];
  if (!bar) return;
  const prev = idx > 0 ? bars[idx - 1].close : bar.open;
  const hb = $('qcHoverBar');
  if (hb) hb.innerHTML = _qcFormatHover(bar, prev);
  const guide = $('qcCrossX');
  if (guide) {
    const x = guide.getAttribute(`data-x-${idx}`);
    if (x) {
      guide.setAttribute('x1', x);
      guide.setAttribute('x2', x);
      guide.style.opacity = '1';
    }
  }
};

window._qcHoverLeave = function() {
  const bars = QUICK_CHART_STATE.bars || [];
  const lastIdx = bars.length - 1;
  const hb = $('qcHoverBar');
  if (hb && lastIdx >= 0) {
    hb.innerHTML = _qcFormatHover(bars[lastIdx], lastIdx > 0 ? bars[lastIdx - 1].close : bars[lastIdx].open);
  }
  const guide = $('qcCrossX');
  if (guide) guide.style.opacity = '0';
};

function renderQuickCandleSvg(raw) {
  const allBars = _qcParseBars(raw);
  const slice = allBars.slice(-65);
  QUICK_CHART_STATE.bars = slice;
  if (!slice.length) return '';

  const W = 720, H = 268;
  const padL = 12, padR = 66, padT = 14, priceH = 176, volGap = 14, volH = 44;
  const volTop = padT + priceH + volGap;
  const chartW = W - padL - padR;

  const highs = slice.map((b) => Number(b.high || b.close || 0));
  const lows = slice.map((b) => Number(b.low || b.close || 0));
  const vols = slice.map((b) => Number(b.volume || 0));
  const maxP = Math.max(...highs), minP = Math.min(...lows);
  const span = maxP - minP || 1;
  const maxV = Math.max(...vols, 1);
  const step = chartW / slice.length;
  const yOf = (p) => padT + priceH - ((p - minP) / span) * priceH;

  // 가로 눈금 3개 (고가 / 중간 / 저가)
  const midP = (maxP + minP) / 2;
  const gridLines = [maxP, midP, minP].map((p) => {
    const y = yOf(p).toFixed(1);
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3,3" stroke-width="1"/>
      <text x="${W - padR + 6}" y="${(Number(y) + 3.5).toFixed(1)}" fill="#64748b" font-size="10.5" font-weight="600">${fmtNum(Math.round(p))}</text>
    `;
  }).join('');

  const xAttrs = [];
  const candlesSvg = slice.map((b, i) => {
    const x = padL + i * step + step / 2;
    xAttrs.push(`data-x-${i}="${x.toFixed(1)}"`);
    const o = Number(b.open || b.close), c = Number(b.close), hi = Number(b.high || c), lo = Number(b.low || c);
    const isUp = c >= o;
    const col = isUp ? '#ef4444' : '#3b82f6';
    const top = yOf(Math.max(o, c)), bot = yOf(Math.min(o, c));
    const bh = Math.max(1.5, bot - top);
    const bw = Math.max(2.2, Math.min(9, step * 0.64));
    const vh = Math.max(1, (Number(b.volume || 0) / maxV) * volH);
    const vy = volTop + volH - vh;
    return `
      <line x1="${x.toFixed(1)}" y1="${yOf(hi).toFixed(1)}" x2="${x.toFixed(1)}" y2="${yOf(lo).toFixed(1)}" stroke="${col}" stroke-width="1.2"/>
      <rect x="${(x - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="0.6" fill="${col}"/>
      <rect x="${(x - bw / 2).toFixed(1)}" y="${vy.toFixed(1)}" width="${bw.toFixed(1)}" height="${vh.toFixed(1)}" fill="${isUp ? 'rgba(239,68,68,0.35)' : 'rgba(59,130,246,0.35)'}"/>
    `;
  }).join('');

  const maLine = (key, color) => {
    const pts = slice
      .map((b, i) => b[key] ? `${(padL + i * step + step / 2).toFixed(1)},${yOf(Number(b[key])).toFixed(1)}` : null)
      .filter(Boolean).join(' ');
    return pts ? `<polyline fill="none" stroke="${color}" stroke-width="1.4" points="${pts}"/>` : '';
  };

  // 하단 날짜 3개 (시작 / 중간 / 마지막)
  const dateTicks = [0, Math.floor((slice.length - 1) / 2), slice.length - 1]
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .map((idx) => {
      const x = padL + idx * step + step / 2;
      const anchor = idx === 0 ? 'start' : (idx === slice.length - 1 ? 'end' : 'middle');
      return `<text x="${x.toFixed(1)}" y="${H - 4}" text-anchor="${anchor}" fill="#64748b" font-size="10">${esc((slice[idx].date || '').slice(2))}</text>`;
    }).join('');

  // 투명 호버 존
  const hoverZones = slice.map((_, i) => {
    const x = padL + i * step;
    return `<rect x="${x.toFixed(1)}" y="${padT}" width="${step.toFixed(1)}" height="${priceH + volGap + volH}" fill="transparent" onmouseenter="_qcHoverIdx(${i})"/>`;
  }).join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;max-height:290px;display:block;background:#ffffff;" onmouseleave="_qcHoverLeave()">
      ${gridLines}
      <line x1="${padL}" y1="${volTop - 4}" x2="${W - padR}" y2="${volTop - 4}" stroke="#f1f5f9" stroke-width="1"/>
      ${candlesSvg}
      ${maLine('ma60', '#8b5cf6')}
      ${maLine('ma20', '#f59e0b')}
      ${maLine('ma5', '#10b981')}
      <line id="qcCrossX" ${xAttrs.join(' ')} x1="0" y1="${padT}" x2="0" y2="${volTop + volH}" stroke="#94a3b8" stroke-dasharray="3,2" stroke-width="1" style="opacity:0;pointer-events:none;"/>
      ${dateTicks}
      ${hoverZones}
    </svg>
  `;
}

function _renderQuickChartStats(maStatus) {
  const row = $('qcStatsRow');
  if (!row) return;
  if (!maStatus) { row.innerHTML = ''; return; }
  const pills = [];
  if (maStatus.is_aligned) {
    pills.push('<span class="qc-stat-pill is-aligned">✅ 5·20·60 정배열</span>');
  }
  if (maStatus.bearish_rejection) {
    pills.push('<span class="qc-stat-pill is-warn">⚠️ 고점 윗꼬리 음봉 주의</span>');
  }
  const addMa = (label, m) => {
    if (!m || !m.value) return;
    const cls = m.gap_pct >= 0 ? 'up' : 'down';
    pills.push(`<span class="qc-stat-pill">${label} <b>${fmtNum(m.value)}</b> <span class="${cls}">(${m.gap_pct > 0 ? '+' : ''}${m.gap_pct}%)</span></span>`);
  };
  addMa('5일선', maStatus.ma5);
  addMa('20일선', maStatus.ma20);
  addMa('60일선', maStatus.ma60);
  if (maStatus.recent_high) {
    pills.push(`<span class="qc-stat-pill">60봉 고가 <b>${fmtNum(maStatus.recent_high)}</b> (${maStatus.from_high_pct}%)</span>`);
  }
  row.innerHTML = pills.join('');
}

function _renderQuickChartNaverFallback(ticker, tf, note) {
  const period = tf === 'week' ? 'week' : 'day';
  const imgUrl = `https://ssl.pstatic.net/imgfinance/chart/item/candle/${period}/${encodeURIComponent(ticker)}.png?t=${Date.now()}`;
  $('qcLegendBar').style.display = 'none';
  $('qcStatsRow').innerHTML = '';
  $('qcHoverBar').innerHTML = `<span style="color:#475569;">${esc(note || '네이버 증권 실시간 캔들 차트')}</span>`;
  $('qcChartBox').innerHTML = `<img class="qc-naver-img" src="${imgUrl}" referrerpolicy="no-referrer" alt="${esc(ticker)} 차트" onerror="this.parentElement.innerHTML='<div class=qc-loading>차트 이미지를 불러오지 못했습니다. 상단 [네이버 ↗] 버튼을 눌러 확인하세요.</div>'"/>`;
}

async function _loadQuickChartData() {
  const { ticker, tf } = QUICK_CHART_STATE;
  const btnDay = $('qcBtnDay');
  const btnWeek = $('qcBtnWeek');
  if (btnDay) btnDay.className = `btn btn-sm ${tf === 'day' ? 'btn-primary' : ''}`;
  if (btnWeek) btnWeek.className = `btn btn-sm ${tf === 'week' ? 'btn-primary' : ''}`;
  $('qcChartBox').innerHTML = '<div class="qc-loading">차트 불러오는 중...</div>';
  $('qcLegendBar').style.display = 'flex';

  if (STATIC_MODE) {
    _renderQuickChartNaverFallback(ticker, tf, '모바일/정적 모드 — 네이버 증권 캔들 차트를 표시합니다.');
    return;
  }

  try {
    const res = await apiGet(`/api/stock/candles?ticker=${encodeURIComponent(ticker)}&timeframe=${tf}`);
    const cObj = res.candles || {};
    const raw = cObj.candles || cObj.bars || [];
    const svg = renderQuickCandleSvg(raw);
    if (!svg) {
      _renderQuickChartNaverFallback(ticker, tf, '서버 캔들 데이터 없음 — 네이버 증권 차트로 표시합니다.');
      return;
    }
    const last = cObj.last;
    if (last && last.close) {
      const chgCls = last.chg_pct > 0 ? 'up' : (last.chg_pct < 0 ? 'down' : 'flat');
      $('qcPriceBadge').innerHTML = `${fmtNum(last.close)}원 <span class="${chgCls}">${fmtPct(last.chg_pct)}</span>`;
    }
    $('qcChartBox').innerHTML = svg;
    const bars = QUICK_CHART_STATE.bars || [];
    if (bars.length) {
      const idx = bars.length - 1;
      $('qcHoverBar').innerHTML = _qcFormatHover(bars[idx], idx > 0 ? bars[idx - 1].close : bars[idx].open);
    }
    _renderQuickChartStats(cObj.ma_status);
  } catch (e) {
    _renderQuickChartNaverFallback(ticker, tf, '캔들 API 연결 실패 — 네이버 증권 차트로 표시합니다.');
  }
}

window.openQuickChart = function(ticker, name, tf = 'day') {
  const tk = String(ticker || '').trim();
  if (!tk) { showToast('종목코드가 없습니다.'); return; }
  QUICK_CHART_STATE = { ticker: tk, name: name || tk, tf: tf === 'week' ? 'week' : 'day', bars: [] };
  $('qcTitle').textContent = `📈 ${name || tk}`;
  $('qcCode').textContent = tk;
  $('qcPriceBadge').innerHTML = '';
  $('qcStatsRow').innerHTML = '';
  $('qcNaverLink').href = `https://finance.naver.com/item/fchart.naver?code=${encodeURIComponent(tk)}`;
  openModal('quickChartModalBackdrop');
  _loadQuickChartData();
};

window.switchQuickChartTf = function(tf) {
  if (!QUICK_CHART_STATE.ticker) return;
  QUICK_CHART_STATE.tf = tf === 'week' ? 'week' : 'day';
  _loadQuickChartData();
};

window.openDeepFromQuickChart = function() {
  const { ticker, name } = QUICK_CHART_STATE;
  closeModal('quickChartModalBackdrop');
  if (ticker) openStockAnalysis(ticker, name);
};

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('quickChartModalBackdrop')?.classList.contains('open')) {
    closeModal('quickChartModalBackdrop');
  }
});

function renderBriefCard(b) {
  if (!b || b.ok === false || !(b.markdown || b.catalyst || b.numbers)) {
    return '<div style="color:var(--text-muted);font-size:12px;">우측 버튼을 눌러 Gemini 1장 브리핑을 생성하세요.</div>';
  }
  if (b.markdown) return mdToHtml(b.markdown);
  const engineLabel = b.source_engine === 'quant_summary' ? '정량 요약 엔진 (Gemini 키 미설정 폴백)' : (b.source_engine || 'Gemini');
  return `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12.5px;">
      <div style="padding:8px 10px;border-radius:8px;background:var(--bg);border:1px solid var(--border);">
        <div style="font-size:11px;font-weight:700;color:var(--primary);margin-bottom:3px;">🔥 핵심 재료 (Catalyst)</div>
        <div>${esc(b.catalyst || '-')}</div>
      </div>
      <div style="padding:8px 10px;border-radius:8px;background:var(--bg);border:1px solid var(--border);">
        <div style="font-size:11px;font-weight:700;color:var(--green);margin-bottom:3px;">📈 연속성 (Continuity)</div>
        <div>${esc(b.continuity || '-')}</div>
      </div>
      <div style="padding:8px 10px;border-radius:8px;background:var(--bg);border:1px solid var(--border);">
        <div style="font-size:11px;font-weight:700;color:var(--purple);margin-bottom:3px;">📊 핵심 숫자 (Numbers)</div>
        <div>${esc(b.numbers || '-')}</div>
      </div>
      <div style="padding:8px 10px;border-radius:8px;background:var(--bg);border:1px solid var(--border);">
        <div style="font-size:11px;font-weight:700;color:var(--up);margin-bottom:3px;">⚠️ 리스크 (Risks)</div>
        <div>${esc(b.risks || '-')}</div>
      </div>
    </div>
    <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">생성일: ${esc(b.brief_date || '')} · 엔진: ${esc(engineLabel)}${b.cached ? ' (캐시)' : ''}</div>
  `;
}

window.generateBrief = async function(ticker, name, force) {
  const btn = $('btnGenBrief');
  if (btn) { btn.disabled = true; btn.textContent = '생성 중...'; }
  try {
    const res = await apiPost('/api/stock/brief', { ticker, name, force });
    if (res && res.ok !== false && (res.markdown || res.catalyst || res.numbers)) {
      $('anBriefBox').innerHTML = renderBriefCard(res);
    } else {
      $('anBriefBox').innerHTML = `<div style="color:var(--up);">${esc(res?.error || '생성 실패')}</div>`;
    }
  } catch (e) {
    $('anBriefBox').innerHTML = `<div style="color:var(--up);">요청 오류: ${esc(e.message)}</div>`;
  }
  if (btn) { btn.disabled = false; btn.textContent = '✨ 1장 브리핑 생성'; }
};

/* ── 포카라 검색 + 인앱 QR 코드 로그인 (규칙 준수: 데스크톱 팝업 금지, 인앱 QR 전용) ── */
window.fetchPokara = async function(name, sector, force) {
  const btn = $('btnFetchPokara');
  if (btn) { btn.disabled = true; btn.textContent = '🔎 조회 중...'; }
  $('anPokaraBox').innerHTML = '<div style="color:var(--text-muted);">포카라 프리미엄 채널에서 리서치를 조회하는 중... (최초 조회 시 약 5~10초 소요)</div>';
  let res;
  try {
    res = await apiGet(`/api/stock/pokara?name=${encodeURIComponent(name)}&sector=${encodeURIComponent(sector)}&force=${force ? 1 : 0}`);
  } catch (e) {
    $('anPokaraBox').innerHTML = `<div style="color:var(--up);">포카라 조회 요청 오류: ${esc(e.message)}</div>`;
    if (btn) { btn.disabled = false; btn.textContent = '🔎 포카라 검색'; }
    return;
  }
  if (btn) { btn.disabled = false; btn.textContent = '🔎 포카라 검색'; }

  if (!res || res.ok === false) {
    $('anPokaraBox').innerHTML = `<div style="color:var(--up);">포카라 조회 실패: ${esc(res?.error || '응답 없음')}</div>`;
    return;
  }
  if (res.needs_login || res.status === 'login_required') {
    $('anPokaraBox').innerHTML = `<div style="color:var(--yellow);">네이버 세션 로그인이 필요합니다. <strong>📱 인앱 QR 로그인</strong> 버튼을 눌러 로그인해 주세요.</div>`;
    startQrLogin(() => fetchPokara(name, sector, true));
    return;
  }
  const items = res.articles || res.items || [];
  const isNas = String(res.source || '').startsWith('nas_');
  const paywallNotice = (res.paywalled && !res.logged_in)
    ? `<div style="font-size:12px;color:var(--yellow);background:var(--yellow-soft);padding:7px 10px;border-radius:8px;margin-bottom:8px;">🔐 미로그인 상태(유료 본문 잠금)입니다. 우측 <strong>📱 인앱 QR 로그인</strong> 완료 시 전체 본문 요약이 자동 갱신됩니다.</div>`
    : (isNas
        ? `<div style="font-size:11.5px;color:var(--green);margin-bottom:6px;">⚡ NAS 포카라 추적기 DB 연동 (${items.length}편 매칭${res.sector_fallback ? ' · 섹터 연관' : ''}) ${res.pokara_ui_url ? `· <a href="${esc(res.pokara_ui_url)}" target="_blank">포카라 추적기 열기 ↗</a>` : ''}</div>`
        : (res.logged_in ? `<div style="font-size:11.5px;color:var(--green);margin-bottom:6px;">✅ 네이버 프리미엄 세션 연결됨 · 검색어: ${esc(res.matched_query || name)}</div>` : ''));

  let featuredHtml = '';
  const feat = res.featured;
  if (isNas && items.length) {
    const top = items[0];
    const kps = top.key_points || [];
    const rks = top.risks || [];
    featuredHtml = `
      <div style="padding:10px 12px;border-radius:8px;background:var(--bg);border:1px solid var(--border);margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
          <a href="${esc(top.url || '#')}" target="_blank" style="font-weight:700;">📄 ${esc(top.title)}</a>
          <div style="display:flex;gap:6px;align-items:center;">
            ${top.sentiment ? `<span class="badge ${top.sentiment.includes('긍정') ? 'b-buy' : (top.sentiment.includes('부정') ? 'b-avoid' : 'b-watch')}">${esc(top.sentiment)}</span>` : ''}
            ${top.date ? `<span style="font-size:11px;color:var(--text-muted);">${esc(top.date)}</span>` : ''}
            ${top.pdf_url ? `<a href="${esc(top.pdf_url)}" target="_blank" class="btn btn-sm" style="padding:2px 7px;font-size:11px;">📕 PDF</a>` : ''}
          </div>
        </div>
        ${top.summary ? `<div style="font-size:12.5px;color:var(--text);font-weight:600;margin-bottom:6px;">${esc(top.summary)}</div>` : ''}
        ${kps.length ? `<ul style="margin:4px 0 0 16px;padding:0;font-size:12px;">${kps.slice(0, 4).map((h) => `<li style="margin-bottom:3px;">${esc(h)}</li>`).join('')}</ul>` : ''}
        ${rks.length ? `<div style="margin-top:6px;font-size:11.5px;color:var(--up);">⚠️ 리스크: ${esc(rks.slice(0, 2).join(' / '))}</div>` : ''}
      </div>
    `;
  } else if (feat && feat.summary && (feat.summary.lead || (feat.summary.highlights || []).length)) {
    const sm = feat.summary;
    featuredHtml = `
      <div style="padding:10px 12px;border-radius:8px;background:var(--bg);border:1px solid var(--border);margin-bottom:8px;">
        <div style="font-weight:700;margin-bottom:4px;">
          <a href="${esc(feat.url || '#')}" target="_blank">📄 ${esc(feat.title)}</a>
          ${feat.date ? `<span style="font-size:11px;color:var(--text-muted);margin-left:6px;">${esc(feat.date)}</span>` : ''}
        </div>
        ${sm.lead ? `<div style="font-size:12px;color:var(--text);margin-bottom:6px;">${esc(sm.lead)}</div>` : ''}
        ${(sm.highlights || []).length ? `<ul style="margin:4px 0 0 16px;padding:0;font-size:12px;">${sm.highlights.slice(0, 4).map((h) => `<li style="margin-bottom:3px;">${esc(h)}</li>`).join('')}</ul>` : ''}
      </div>
    `;
  }

  if (!items.length) {
    const linkHtml = res.search_url ? ` <a href="${esc(res.search_url)}" target="_blank">포카라에서 직접 검색 ↗</a>` : '';
    $('anPokaraBox').innerHTML = `${paywallNotice}<div>${esc(res.summary || res.message || `'${res.matched_query || name}' 관련 포카라 글이 없습니다.`)}${linkHtml}</div>`;
    return;
  }
  const restItems = isNas ? items.slice(1, 6) : items.slice(0, 6);
  $('anPokaraBox').innerHTML = paywallNotice + featuredHtml + restItems.map((it) => `
    <div style="padding:6px 0;border-bottom:1px solid var(--border);">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
        <a href="${esc(it.href || it.url || '#')}" target="_blank" style="font-weight:700;">${esc(it.title)}</a>
        ${it.pdf_url ? `<a href="${esc(it.pdf_url)}" target="_blank" style="font-size:11px;white-space:nowrap;">📕 PDF</a>` : ''}
      </div>
      <div style="font-size:11.5px;color:var(--text-muted);">${esc(it.date || '')}${it.date && (it.snippet || it.summary) ? ' · ' : ''}${esc((it.snippet || it.summary || '').slice(0, 140))}</div>
    </div>
  `).join('');
};

window.startQrLogin = async function(onSuccess) {
  QR_CALLBACK = onSuccess || null;
  openModal('qrModalBackdrop');
  $('qrBody').innerHTML = '<div style="padding:24px;">헤드리스 Playwright로 네이버 QR 코드를 생성하는 중... (약 3~5초)</div>';
  try {
    await apiPost('/api/pokara/qr/start');
  } catch (e) {
    $('qrBody').innerHTML = `<div style="color:var(--up);padding:16px;">QR 세션 시작 실패: ${esc(e.message)}</div>`;
    return;
  }
  clearInterval(QR_POLL_TIMER);
  QR_POLL_TIMER = setInterval(pollQrStatus, 1800);
  pollQrStatus();
};

async function pollQrStatus() {
  try {
    const st = await apiGet('/api/pokara/qr/status');
    const state = st.state || st.status || '';
    const qrB64 = st.qr_b64 || st.qr_image_b64 || '';
    const confirmNum = st.confirm_num || st.confirm_number || '';

    if (state === 'logged_in' || state === 'success') {
      clearInterval(QR_POLL_TIMER);
      closeModal('qrModalBackdrop');
      NAVER_SESSION = { logged_in: true, updated_at: '방금 전', message: '네이버 세션 유지 중' };
      updateTopNaverButton();
      refreshNaverSessionStatus();
      toast('✅ 네이버 QR 로그인 완료! 앱 전체에 세션이 공유됩니다.');
      if (QR_CALLBACK) { const cb = QR_CALLBACK; QR_CALLBACK = null; cb(); }
      return;
    }
    if (state === 'error' || state === 'expired' || state === 'cancelled') {
      clearInterval(QR_POLL_TIMER);
      $('qrBody').innerHTML = `<div style="color:var(--up);margin-bottom:10px;">${esc(st.message || 'QR 세션이 만료되었습니다.')}</div>
        <button class="btn btn-primary" onclick="startQrLogin(QR_CALLBACK)">🔄 QR 다시 만들기</button>`;
      return;
    }
    if (qrB64) {
      $('qrBody').innerHTML = `
        <img src="data:image/png;base64,${qrB64}" alt="Naver QR" style="max-width:260px;border-radius:10px;border:1px solid var(--border);background:#fff;padding:6px;" />
        ${confirmNum ? `<div style="margin-top:10px;font-size:18px;font-weight:800;color:var(--primary);">확인 숫자: ${esc(confirmNum)}</div>` : ''}
        <div style="margin-top:6px;font-size:12.5px;color:var(--text-muted);">${esc(st.message || '네이버 앱으로 QR을 스캔하고 확인 숫자를 선택해 주세요.')}</div>
      `;
    } else {
      $('qrBody').innerHTML = `<div style="padding:20px;color:var(--text-muted);">${esc(st.message || 'QR 코드 준비 중...')}</div>`;
    }
  } catch (e) {}
}

/* ── 9. 일간 브리핑 & 무손실 정밀 녹취록 모달 ── */
window.openBriefing = async function(dateStr, mode = 'summary') {
  CURRENT_BRIEF_DATE = dateStr;
  $('briefingTitle').textContent = mode === 'lossless'
    ? `📖 김동호 무손실 정밀 녹취록 (${dateStr})`
    : `📰 김동호 일간 브리핑 (${dateStr})`;
  $('briefingBody').innerHTML = '로딩 중...';
  openModal('briefingModalBackdrop');
  const res = await apiGet(`/api/briefing?date=${encodeURIComponent(dateStr)}&mode=${mode}`);
  const tabs = $('briefingModeTabs');
  if (res.has_lossless) {
    tabs.style.display = 'inline-flex';
    $('btnBriefSummary').className = `btn btn-sm ${mode === 'summary' ? 'btn-primary' : ''}`;
    $('btnBriefLossless').className = `btn btn-sm ${mode === 'lossless' ? 'btn-primary' : ''}`;
  } else {
    tabs.style.display = 'none';
  }
  $('briefingBody').innerHTML = mdToHtml(res.markdown || '내용 없음');
};

/* ── 9-B. 30일 아카이브 & 녹취록앱 연동 모달 ── */
async function openArchiveModal() {
  openModal('archiveModalBackdrop');
  $('archiveTbody').innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--text-muted);">김동호 최근 30일 재생목록 조회 중 (yt-dlp)...</td></tr>';
  const res = await apiGet('/api/archive-30d?limit=32');
  if (!res.ok) {
    $('archiveTbody').innerHTML = `<tr><td colspan="5" style="color:var(--up);padding:16px;">조회 실패: ${esc(res.error)}</td></tr>`;
    return;
  }
  const app = res.transcript_app || {};
  const badge = $('archiveAppBadge');
  badge.className = `badge ${app.installed ? (app.server_alive ? 'b-accumulate' : 'b-hold') : 'b-avoid'}`;
  badge.textContent = app.installed
    ? (app.server_alive ? `● 녹취록앱 실행 중 (김동호 ${app.kdh_lecture_count}건)` : `녹취록앱 설치됨 (김동호 ${app.kdh_lecture_count}건)`)
    : '녹취록앱 미설치';

  ARCHIVE_VIDEOS = res.videos || [];
  const statusBadge = {
    lossless: '<span class="badge b-accumulate">📖 무손실 완료</span>',
    cached: '<span class="badge b-hold">✅ 자막 완료</span>',
    queued: '<span class="badge b-take_profit">⏳ 녹취록앱 대기</span>',
    missing: '<span class="badge b-watch">미수집</span>',
  };
  $('archiveTbody').innerHTML = ARCHIVE_VIDEOS.map((v, idx) => `
    <tr>
      <td><input type="checkbox" class="arch-chk" data-idx="${idx}" ${v.archive_status === 'missing' ? '' : ''} /></td>
      <td style="white-space:nowrap;">${esc(v.published || '-')}</td>
      <td>${statusBadge[v.archive_status] || esc(v.archive_label)}</td>
      <td>${esc(v.title)}</td>
      <td><a href="${esc(v.url)}" target="_blank">영상 ↗</a></td>
    </tr>
  `).join('');
}

/* ── 10. 이벤트 바인딩 ── */
function bindEvents() {
  // 탭 전환 (데스크톱 상단 탭 + 모바일 하단 탭 동기화)
  function switchMainTab(tabName) {
    if (tabName === 'calendar') {
      document.body.classList.add('mobile-show-calendar');
      document.querySelectorAll('.mbn-btn').forEach((b) => b.classList.toggle('active', b.dataset.mtab === 'calendar'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    document.body.classList.remove('mobile-show-calendar');
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
    const pane = $('tab-' + tabName);
    if (pane) pane.classList.add('active');
    if (tabName === 'today-briefing' && typeof window.loadTodayBriefingTab === 'function') {
      window.loadTodayBriefingTab();
    }
    document.querySelectorAll('.mbn-btn').forEach((b) => b.classList.toggle('active', b.dataset.mtab === tabName));
    if (window.innerWidth <= 768) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchMainTab(btn.dataset.tab));
  });
  document.querySelectorAll('.mbn-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchMainTab(btn.dataset.mtab));
  });

  // 메인 메뉴 탭 드래그 앤 드롭 순서 변경 & 저장 (localStorage + 서버 동기화)
  (function initMainTabReorder() {
    const nav = $('mainTabsNav') || document.querySelector('nav.tabs');
    if (!nav) return;
    const STORAGE_KEY = 'kdh_main_tab_order_v1';
    const DEFAULT_ORDER = Array.from(nav.querySelectorAll('.tab-btn')).map((b) => b.dataset.tab);
    const resetBtn = $('btnResetTabOrder');

    function applyTabOrder(order, activateFirst = false) {
      if (!Array.isArray(order) || !order.length) return;
      const btnMap = new Map();
      nav.querySelectorAll('.tab-btn').forEach((b) => btnMap.set(b.dataset.tab, b));
      const ordered = [];
      order.forEach((key) => {
        if (btnMap.has(key)) {
          ordered.push(btnMap.get(key));
          btnMap.delete(key);
        }
      });
      btnMap.forEach((b) => ordered.push(b));
      ordered.forEach((b) => {
        if (resetBtn && resetBtn.parentNode === nav) nav.insertBefore(b, resetBtn);
        else nav.appendChild(b);
      });
      if (activateFirst && ordered.length) {
        switchMainTab(ordered[0].dataset.tab);
      }
    }

    function saveTabOrder(order) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(order)); } catch (e) {}
      if (!STATIC_MODE) {
        apiPost('/api/ui/tab-order', { tab_order: order }).catch(() => {});
      }
    }

    // 1) localStorage 즉시 반영
    let appliedLocal = false;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (Array.isArray(saved) && saved.length) {
        applyTabOrder(saved, true);
        appliedLocal = true;
      }
    } catch (e) {}

    // 2) 서버 저장 순서 동기화
    if (!STATIC_MODE) {
      apiGet('/api/ui/tab-order').then((res) => {
        if (res && res.ok && Array.isArray(res.tab_order) && res.tab_order.length) {
          applyTabOrder(res.tab_order, !appliedLocal);
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(res.tab_order)); } catch (e) {}
        }
      }).catch(() => {});
    }

    let dragSrc = null;
    function clearDragClasses() {
      nav.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.remove('tab-dragging', 'tab-drop-before', 'tab-drop-after');
      });
    }

    nav.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.setAttribute('draggable', 'true');
      btn.title = (btn.title ? btn.title + ' · ' : '') + '드래그하여 메뉴 순서 변경 (맨 앞 메뉴가 기본 첫 화면)';

      btn.addEventListener('dragstart', (e) => {
        dragSrc = btn;
        btn.classList.add('tab-dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', btn.dataset.tab || '');
      });

      btn.addEventListener('dragover', (e) => {
        if (!dragSrc || dragSrc === btn) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = btn.getBoundingClientRect();
        const isBefore = (e.clientX - rect.left) < rect.width / 2;
        nav.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('tab-drop-before', 'tab-drop-after'));
        btn.classList.add(isBefore ? 'tab-drop-before' : 'tab-drop-after');
      });

      btn.addEventListener('dragleave', () => {
        btn.classList.remove('tab-drop-before', 'tab-drop-after');
      });

      btn.addEventListener('drop', (e) => {
        if (!dragSrc || dragSrc === btn) return;
        e.preventDefault();
        const rect = btn.getBoundingClientRect();
        const isBefore = (e.clientX - rect.left) < rect.width / 2;
        if (isBefore) nav.insertBefore(dragSrc, btn);
        else nav.insertBefore(dragSrc, btn.nextSibling);
        clearDragClasses();
        const newOrder = Array.from(nav.querySelectorAll('.tab-btn')).map((b) => b.dataset.tab);
        saveTabOrder(newOrder);
        toast('⇄ 메뉴 순서를 저장했습니다. (맨 앞 탭이 기본 화면으로 열립니다)');
      });

      btn.addEventListener('dragend', () => {
        dragSrc = null;
        clearDragClasses();
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        applyTabOrder(DEFAULT_ORDER, false);
        try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
        if (!STATIC_MODE) {
          apiPost('/api/ui/tab-order', { tab_order: [] }).catch(() => {});
        }
        toast('↺ 메뉴 순서를 기본값으로 초기화했습니다.');
      });
    }
  })();

  // 상단 공용 네이버 인앱 QR 로그인 버튼
  if ($('btnTopNaverLogin')) {
    $('btnTopNaverLogin').addEventListener('click', () => {
      if (NAVER_SESSION.logged_in) {
        if (!confirm(`이미 네이버 세션이 연결되어 있습니다.\n(${NAVER_SESSION.message || '세션 유지 중'})\n\n세션을 새로 갱신(QR 재로그인)하시겠습니까?`)) {
          return;
        }
      }
      startQrLogin(() => {
        refreshNaverSessionStatus();
        if (CURRENT_ANALYSIS?.name && $('analysisModalBackdrop')?.classList.contains('open')) {
          openStockAnalysis(CURRENT_ANALYSIS.ticker, CURRENT_ANALYSIS.name);
        }
      });
    });
  }

  // 테마 토글 (화이트/다크)
  $('btnToggleTheme').addEventListener('click', () => {
    const next = document.body.classList.contains('light') ? 'dark' : 'light';
    applyTheme(next);
  });

  // 브리핑 요약 <-> 무손실 정밀 녹취록 전환
  $('btnBriefSummary').addEventListener('click', () => openBriefing(CURRENT_BRIEF_DATE, 'summary'));
  $('btnBriefLossless').addEventListener('click', () => openBriefing(CURRENT_BRIEF_DATE, 'lossless'));

  // 📚 김동호 투자철학 문서 보기
  $('btnOpenPhilosophy').addEventListener('click', async () => {
    openModal('philosophyModalBackdrop');
    $('philosophyBody').innerHTML = '투자철학 바이블 불러오는 중...';
    const res = await apiGet('/api/philosophy');
    if (res.gdrive_doc_url) $('btnPhilGdriveDoc').href = res.gdrive_doc_url;
    else if (res.gdrive_folder_url) $('btnPhilGdriveDoc').href = res.gdrive_folder_url;
    $('philosophyBody').innerHTML = mdToHtml(res.markdown || '내용 없음');
  });

  // 30일 아카이브 & 녹취록앱 연동
  $('btnOpenArchive').addEventListener('click', openArchiveModal);

  // 📖 녹취록 보기 & 구글드라이브 보관함
  $('btnOpenTranscriptViewer').addEventListener('click', () => openTranscriptViewer());
  $('btnUploadAllGdrive').addEventListener('click', async () => {
    const btn = $('btnUploadAllGdrive');
    btn.disabled = true; btn.textContent = '☁️ 업로드 중...';
    try {
      const res = await apiPost('/api/transcripts/gdrive-upload', { all: true });
      if (res.ok) {
        TR_VIEWER_ITEMS = res.items || TR_VIEWER_ITEMS;
        renderTrViewerList();
        toast(`☁️ 김동호 녹취록 ${res.uploaded_count}건을 구글드라이브 '${res.folder_name}' 폴더에 보관했습니다!`);
      } else {
        toast('구글드라이브 업로드 실패: ' + (res.error || '오류'));
      }
    } catch (e) { toast('업로드 오류: ' + e.message); }
    btn.disabled = false; btn.textContent = '☁️ 전체 구글드라이브 보관';
  });
  $('chkAllArchive').addEventListener('change', (e) => {
    document.querySelectorAll('.arch-chk').forEach((c) => { c.checked = e.target.checked; });
  });
  $('btnSelectMissing').addEventListener('click', () => {
    document.querySelectorAll('.arch-chk').forEach((c) => {
      const v = ARCHIVE_VIDEOS[Number(c.dataset.idx)];
      c.checked = v && v.archive_status === 'missing';
    });
  });
  $('btnImportLossless').addEventListener('click', async () => {
    const btn = $('btnImportLossless');
    btn.disabled = true; btn.textContent = '가져오는 중...';
    const res = await apiPost('/api/transcript-app/import', { force: false });
    btn.disabled = false; btn.textContent = '📥 녹취록앱 완성본 가져오기';
    if (res.ok) {
      if (res.dashboard) { DASH = { ...DASH, ...res.dashboard }; renderAll(); }
      toast(`📥 무손실 강의록 ${res.imported?.length || 0}건 신규 반영 (스캔 ${res.scanned}건)`);
      openArchiveModal();
    } else {
      toast('가져오기 실패: ' + (res.error || '오류'));
    }
  });
  $('btnEnqueueSelected').addEventListener('click', async () => {
    const selected = [];
    document.querySelectorAll('.arch-chk:checked').forEach((c) => {
      const v = ARCHIVE_VIDEOS[Number(c.dataset.idx)];
      if (v) selected.push({ video_id: v.video_id, url: v.url, title: v.title });
    });
    if (!selected.length) { toast('녹취록앱에 보낼 영상을 먼저 체크해 주세요.'); return; }
    const btn = $('btnEnqueueSelected');
    btn.disabled = true; btn.textContent = '등록 중...';
    const res = await apiPost('/api/transcript-app/enqueue', {
      videos: selected,
      capture_slides: $('optCaptureSlides').checked,
      force_audio: $('optForceAudio').checked,
      auto_run: $('optAutoRun').checked,
    });
    btn.disabled = false; btn.textContent = '🎙️ 선택 영상 → 녹취록앱 등록';
    toast(res.ok ? `🎙️ ${res.message}` : `오류: ${res.error}`);
    if (res.ok) openArchiveModal();
  });
  $('btnSync30Days').addEventListener('click', async () => {
    const btn = $('btnSync30Days');
    btn.disabled = true; btn.textContent = '⚡ 30일 수집 중...';
    try {
      const res = await apiPost('/api/sync-new', { days: 30 });
      if (res.dashboard) { DASH = { ...DASH, ...res.dashboard }; renderAll(); }
      toast(`30일 수집 완료: 신규 ${res.added?.length || 0}건, 오류 ${res.errors?.length || 0}건`);
      openArchiveModal();
    } catch (e) { toast('30일 수집 오류: ' + e.message); }
    btn.disabled = false; btn.textContent = '⚡ 미수집 빠른 자막 수집 (30일)';
  });

  // 매크로 접기/펼치기
  $('btnToggleMacro').addEventListener('click', () => {
    const body = $('macroBody');
    const hidden = body.style.display === 'none';
    body.style.display = hidden ? '' : 'none';
    $('btnToggleMacro').textContent = hidden ? '접기' : '펼치기';
  });

  // 캘린더 이동
  $('calPrev').addEventListener('click', () => { CAL_MONTH--; if (CAL_MONTH < 1) { CAL_MONTH = 12; CAL_YEAR--; } renderCalendar(); });
  $('calNext').addEventListener('click', () => { CAL_MONTH++; if (CAL_MONTH > 12) { CAL_MONTH = 1; CAL_YEAR++; } renderCalendar(); });

  // 종목 필터
  $('stockSearch').addEventListener('input', renderStocksTable);
  $('sectorFilter').addEventListener('change', renderStocksTable);
  $('actionFilter').addEventListener('change', renderStocksTable);

  // 드로어 및 심층분석 모달 배경 클릭 닫기
  $('btnCloseDrawer').addEventListener('click', () => $('stockDrawerBackdrop').classList.remove('open'));
  $('stockDrawerBackdrop').addEventListener('click', (e) => { if (e.target.id === 'stockDrawerBackdrop') $('stockDrawerBackdrop').classList.remove('open'); });
  $('analysisModalBackdrop').addEventListener('click', (e) => { if (e.target.id === 'analysisModalBackdrop') closeModal('analysisModalBackdrop'); });

  // QR 닫기
  $('btnCloseQr').addEventListener('click', async () => {
    clearInterval(QR_POLL_TIMER);
    await apiPost('/api/pokara/qr/cancel');
    closeModal('qrModalBackdrop');
  });

  // 전종목 글로벌 검색
  let searchTimer = null;
  if ($('globalSearchInput')) {
    $('globalSearchInput').addEventListener('input', (e) => {
      const q = e.target.value.trim();
      const dd = $('globalSearchDropdown');
      if (!dd) return;
      clearTimeout(searchTimer);
      if (!q) { dd.classList.remove('open'); return; }
      searchTimer = setTimeout(async () => {
        const res = await apiGet(`/api/stock/search?q=${encodeURIComponent(q)}`);
        const list = res.results || [];
        if (!list.length) { dd.classList.remove('open'); return; }
        dd.innerHTML = list.map((x) => `
          <div class="search-item" onclick="selectGlobalSearch('${esc(x.ticker)}','${esc(x.name)}')">
            <strong>${esc(x.name)}</strong>
            <span style="font-size:11.5px;color:var(--text-muted);">${esc(x.ticker)} · ${esc(x.market || '')}</span>
          </div>
        `).join('');
        dd.classList.add('open');
      }, 180);
    });
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.global-search') && $('globalSearchDropdown')) $('globalSearchDropdown').classList.remove('open');
  });

  // 신규 방송 동기화 (선택 버튼이 존재할 때만)
  if ($('btnSyncNew')) $('btnSyncNew').addEventListener('click', async () => {
    const btn = $('btnSyncNew');
    btn.disabled = true; btn.textContent = '🔄 동기화 중...';
    try {
      const res = await apiPost('/api/sync-new', { days: 10 });
      if (res.dashboard) { DASH = { ...DASH, ...res.dashboard }; renderAll(); }
      toast(`동기화 완료: 신규 ${res.added?.length || 0}건, 오류 ${res.errors?.length || 0}건`);
    } catch (e) { toast('동기화 오류: ' + e.message); }
    btn.disabled = false; btn.textContent = '🔄 신규 방송 동기화';
  });

  // 시세·매크로 갱신
  if ($('hideForbiddenFloor')) {
    $('hideForbiddenFloor').addEventListener('change', renderStocksTable);
  }
  const savedCy = localStorage.getItem('kdh_cycling');
  if (savedCy) {
    try {
      const c = JSON.parse(savedCy);
      if ($('cyPrincipal') && c.principal) $('cyPrincipal').value = c.principal;
      if ($('cyCurrent') && c.current) $('cyCurrent').value = c.current;
      if ($('cyQ1') && c.q1 !== undefined) $('cyQ1').value = c.q1;
      if ($('cyQ2') && c.q2 !== undefined) $('cyQ2').value = c.q2;
      if ($('cyQ3') && c.q3 !== undefined) $('cyQ3').value = c.q3;
      if ($('cyQ4') && c.q4 !== undefined) $('cyQ4').value = c.q4;
    } catch (e) {}
  }
  ['cyPrincipal', 'cyCurrent', 'cyQ1', 'cyQ2', 'cyQ3', 'cyQ4'].forEach((id) => {
    if ($(id)) $(id).addEventListener('input', renderCyclingHit);
  });
  if ($('btnCyclingPreset')) {
    $('btnCyclingPreset').addEventListener('click', () => {
      $('cyPrincipal').value = 10000;
      $('cyCurrent').value = 5000;
      $('cyQ1').value = 500;
      $('cyQ2').value = 150;
      $('cyQ3').value = 300;
      $('cyQ4').value = 100;
      renderCyclingHit();
      toast('⚾ 김동호 바이블 예시(1억→5천, 4분기 릴레이 1,050%) 적용 완료!');
    });
  }

  $('btnRefreshPrices').addEventListener('click', async () => {
    const btn = $('btnRefreshPrices');
    btn.disabled = true; btn.textContent = '💹 갱신 중...';
    try {
      const res = await apiPost('/api/refresh-prices');
      if (res.dashboard) { DASH = { ...DASH, ...res.dashboard }; renderAll(); }
      loadVirtualPortfolio();
      toast(`시세 ${res.count || 0}종목 + 매크로 300/600일선 갱신 완료!`);
    } catch (e) { toast('시세 갱신 오류: ' + e.message); }
    btn.disabled = false; btn.textContent = '💹 시세·매크로 갱신';
  });

  if ($('btnPublishGithub')) {
    $('btnPublishGithub').addEventListener('click', async () => {
      const btn = $('btnPublishGithub');
      btn.disabled = true;
      btn.textContent = '🚀 배포 중...';
      toast('GitHub Pages 모바일 웹 번들 생성 및 업로드 중... (약 10~20초 소요)', 8000);
      try {
        const res = await apiPost('/api/publish-github');
        if (res && res.ok) {
          const url = res.site_url || 'https://pcornchip-del.github.io/stock-selector/kdh/';
          toast(`✅ 모바일 배포 완료! ${url} (1~2분 후 반영)`, 7000);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).catch(() => {});
          }
        } else {
          toast('❌ 배포 실패: ' + (res.error || JSON.stringify(res.errors || '')), 6000);
        }
      } catch (e) {
        toast('❌ 배포 오류: ' + e.message, 6000);
      }
      btn.disabled = false;
      btn.textContent = '🚀 모바일 배포';
    });
  }

  // 모바일 정적 웹에서 카이로스 TXT 다운로드 버튼 클릭 시 클라이언트 생성
  document.addEventListener('click', (ev) => {
    if (!STATIC_MODE) return;
    const a = ev.target.closest('a[href*="/api/kairos-txt"]');
    if (!a || !VIRTUAL_PF) return;
    ev.preventDefault();
    const u = new URL(a.getAttribute('href'), location.href);
    const scope = u.searchParams.get('scope') || 'all';
    const lines = [];
    if (scope === 'grouped') {
      (VIRTUAL_PF.sectors || []).forEach((s) => {
        lines.push(`[${s.sector}]`);
        (s.stocks || []).forEach((st) => lines.push(st.ticker));
      });
    } else if (scope === 'all') {
      const seen = new Set();
      (VIRTUAL_PF.sectors || []).forEach((s) => (s.stocks || []).forEach((st) => {
        if (!seen.has(st.ticker)) { seen.add(st.ticker); lines.push(st.ticker); }
      }));
    } else {
      const sec = (VIRTUAL_PF.sectors || []).find((s) => s.slug === scope);
      if (sec) (sec.stocks || []).forEach((st) => lines.push(st.ticker));
    }
    const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/plain;charset=utf-8' });
    const dlUrl = URL.createObjectURL(blob);
    const tmp = document.createElement('a');
    tmp.href = dlUrl;
    tmp.download = `kairos_kdh_${scope}.txt`;
    document.body.appendChild(tmp);
    tmp.click();
    tmp.remove();
    URL.revokeObjectURL(dlUrl);
    toast(`📥 카이로스 TXT (${scope}) 다운로드 완료!`);
  });

  // 포트폴리오 저장
  $('btnSavePortfolio').addEventListener('click', async () => {
    const items = { ...(PORTFOLIO.items || {}) };
    document.querySelectorAll('#pfTbody tr[data-pf-key]').forEach((tr) => {
      const key = tr.dataset.pfKey;
      if (!items[key]) return;
      items[key] = {
        ...items[key],
        status: tr.querySelector('.pf-status').value,
        avg_price: Number(tr.querySelector('.pf-avg').value || 0),
        qty: Number(tr.querySelector('.pf-qty').value || 0),
        memo: tr.querySelector('.pf-memo').value.trim(),
      };
    });
    await persistPortfolio(items);
    toast('💾 포트폴리오 저장 및 경고 재계산 완료!');
  });

  // 당일 대장판독 & 고잉 텔레그램
  $('btnVcLeader').addEventListener('click', async () => {
    const names = [];
    (VC_DATA.sectors || []).slice(0, 16).forEach((s) => {
      (s.sub_sectors || s.subsectors || s.children || []).slice(0, 5).forEach((sub) => {
        (sub.stocks || []).slice(0, 8).forEach((st) => {
          const nm = typeof st === 'string' ? st : st.name;
          if (nm && !names.includes(nm)) names.push(nm);
        });
      });
    });
    toast('👑 당일 대장판독 시세 조회 중...');
    const res = await apiGet(`/api/vc-quotes?names=${encodeURIComponent(names.slice(0, 65).join(','))}`);
    VC_QUOTES = res.quotes || {};
    renderValueChains();
    toast('👑 당일 대장판독 갱신 완료!');
  });

  if ($('btnGoingSyncVc')) {
    $('btnGoingSyncVc').addEventListener('click', () => refreshGoingSectors($('btnGoingSyncVc')));
  }
  if ($('btnOpenManualSectorVc')) {
    $('btnOpenManualSectorVc').addEventListener('click', () => openManualSectorModal());
  }
  if ($('msSectorSelect')) {
    $('msSectorSelect').addEventListener('change', () => {
      $('msCustomSectorWrap').style.display = $('msSectorSelect').value === '__custom__' ? 'block' : 'none';
    });
  }
  if ($('btnMsSave')) {
    $('btnMsSave').addEventListener('click', async () => {
      const btn = $('btnMsSave');
      const stockName = $('msStockName').value.trim();
      const ticker = $('msStockTicker').value.trim();
      const selVal = $('msSectorSelect').value;
      const sectorName = selVal === '__custom__' ? $('msSectorCustom').value.trim() : selVal;
      const subSector = $('msSubSector').value.trim();
      const note = $('msNote').value.trim();
      const rebuildDaily = $('msRebuildDaily').checked;
      if (!stockName || !sectorName) {
        toast('종목명과 섹터를 입력해 주세요.');
        return;
      }
      btn.disabled = true;
      btn.textContent = '⏳ 저장 및 재집계 중...';
      try {
        const res = await apiPost('/api/going-sector-map/assign', {
          stock_name: stockName,
          ticker,
          sector_name: sectorName,
          sub_sector: subSector,
          note,
          sync_vc: true,
          rebuild_daily: rebuildDaily,
        });
        if (res && res.ok) {
          _renderManualOverridesList((res.summary && res.summary.manual_overrides) || []);
          if (res.value_chains && res.value_chains.sectors) {
            VC_DATA = res.value_chains;
            renderValueChains();
          }
          if (res.daily_sectors && res.daily_sectors.ok) {
            DAILY_SECTORS = res.daily_sectors;
            renderDailySectors();
          }
          // 종목 추종 보드도 최신 섹터로 동기화
          try {
            const freshDash = await apiGet('/api/dashboard');
            if (freshDash && freshDash.stocks) { DASH = freshDash; renderAll(); }
          } catch (e) {}
          $('msStockName').value = '';
          $('msStockTicker').value = '';
          $('msSubSector').value = '';
          $('msNote').value = '';
          toast(`✅ ${res.stock_name} → ${res.sector} 수동 지정 및 반영 완료!`);
        } else {
          toast('저장 실패: ' + ((res && res.error) || '알 수 없는 오류'));
        }
      } finally {
        btn.disabled = false;
        btn.textContent = '💾 수동 섹터 저장 & 적용';
      }
    });
  }

  $('btnGoingTg').addEventListener('click', async () => {
    const box = $('goingTgBox');
    if (box.style.display !== 'none') { box.style.display = 'none'; return; }
    box.style.display = 'block';
    box.innerHTML = '요약하는 고잉(@one_going) 최신 글·그림표 조회 중...';
    const res = await apiGet('/api/going-telegram');
    const msgs = res.messages || [];
    box.innerHTML = msgs.length ? msgs.map((m) => {
      const p = m.parsed || {};
      const headline = p.headline || m.first_line || m.firstLine || '';
      const bodyTxt = p.summary || (m.text || '').slice(0, 220);
      const secTags = (p.sectors || []).map((s) => `<span class="going-sent-pill is-${esc(s.sentiment || 'neutral')}" style="margin-right:4px;">${esc(s.name)}</span>`).join('');
      const imgUrl = m.image || ((m.images || [])[0]) || '';
      const safeTitle = esc(headline).replace(/'/g, '&#39;');
      const safeDesc = esc(bodyTxt).replace(/'/g, '&#39;');
      const safeUrl = esc(m.url || 'https://t.me/s/one_going').replace(/'/g, '&#39;');
      return `
        <div class="going-tg-item">
          ${imgUrl ? `<img class="going-tg-thumb" src="${esc(imgUrl)}" alt="고잉 그림표" loading="lazy" onclick="openGoingImageModal('${esc(imgUrl)}','${safeTitle}','${safeDesc}','${safeUrl}')" />` : ''}
          <div style="flex:1;min-width:0;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
              <strong style="font-size:12.5px;color:#0f172a;">${esc(headline)}</strong>
              <a href="${esc(m.url || 'https://t.me/s/one_going')}" target="_blank" style="font-size:11px;color:#2563eb;white-space:nowrap;">${esc(m.date || '')} 원문 ↗</a>
            </div>
            ${secTags ? `<div style="margin-bottom:4px;">${secTags}</div>` : ''}
            <div style="font-size:12px;color:#475569;line-height:1.45;white-space:pre-line;">${esc(bodyTxt)}</div>
          </div>
        </div>
      `;
    }).join('') : '<div class="flat">텔레그램 메시지를 불러오지 못했습니다.</div>';
  });

  // 자막 직접 입력
  if ($('btnOpenTranscript')) $('btnOpenTranscript').addEventListener('click', () => {
    $('trDate').value = new Date().toISOString().slice(0, 10);
    openModal('transcriptModalBackdrop');
  });
  $('btnSubmitTranscript').addEventListener('click', async () => {
    const btn = $('btnSubmitTranscript');
    btn.disabled = true; btn.textContent = '분석 중...';
    const res = await apiPost('/api/transcript/upload', {
      date: $('trDate').value,
      title: $('trTitle').value,
      transcript: $('trContent').value,
    });
    btn.disabled = false; btn.textContent = '✨ 즉시 분석 & 반영';
    if (res.ok) {
      if (res.dashboard) { DASH = { ...DASH, ...res.dashboard }; renderAll(); }
      closeModal('transcriptModalBackdrop');
      $('trContent').value = '';
      toast(`✅ ${res.date} 자막 분석 완료 (${res.engine}, ${res.stock_count}종목)`);
    } else {
      toast('오류: ' + (res.error || '분석 실패'));
    }
  });

  // AI·수집 설정 (+ 텔레그램 주봉 출발자리 알림 설정)
  $('btnOpenSettings').addEventListener('click', async () => {
    openModal('settingsModalBackdrop');
    const [res, tgRes] = await Promise.all([
      apiGet('/api/settings/sync'),
      apiGet('/api/trend/telegram').catch(() => ({ ok: false })),
    ]);
    const st = res.settings || {};
    $('settingsStatus').innerHTML = `
      Gemini API: <strong>${st.gemini_configured ? '✅ 설정됨 (' + esc(st.gemini_api_key_masked) + ')' : '❌ 미설정 (로컬 규칙 폴백 사용 중)'}</strong><br/>
      yt-dlp 설치: <strong>${st.ytdlp_installed ? '✅ 설치됨' : '❌ 미설치'}</strong>
    `;
    $('setGeminiModel').value = st.gemini_model || 'gemini-2.5-flash';
    $('setCookiesBrowser').value = st.ytdlp_cookies_browser || '';

    const tg = (tgRes && tgRes.config) || {};
    if ($('tgSettingsStatus')) {
      $('tgSettingsStatus').innerHTML = tg.has_token && tg.chat_id
        ? `상태: <strong style="color:#047857;">✅ 연동됨 (${esc(tg.bot_token)} / Chat ${esc(tg.chat_id)})</strong>${tg.updated_at ? ` · 저장 ${esc(tg.updated_at)}` : ''}`
        : `상태: <strong style="color:#b45309;">⚠️ 미설정</strong> — Bot Token과 Chat ID를 입력하고 테스트 발송을 눌러주세요.`;
      $('setTgEnabled').checked = !!tg.enabled;
      $('setTgBotToken').value = '';
      $('setTgChatId').value = tg.chat_id || '';
      $('setTgNotifyLaunch').checked = tg.notify_launch !== false;
      $('setTgNotifyEarly').checked = tg.notify_early_aligned !== false;
      $('setTgNotifyImminent').checked = !!tg.notify_imminent;
      $('setTgNotifyCp').checked = !!tg.notify_cp_warn;
    }
  });
  if ($('btnSaveTelegram')) {
    $('btnSaveTelegram').addEventListener('click', async () => {
      const res = await apiPost('/api/trend/telegram', {
        action: 'save',
        enabled: $('setTgEnabled').checked,
        bot_token: $('setTgBotToken').value.trim() || undefined,
        chat_id: $('setTgChatId').value.trim(),
        notify_launch: $('setTgNotifyLaunch').checked,
        notify_early_aligned: $('setTgNotifyEarly').checked,
        notify_imminent: $('setTgNotifyImminent').checked,
        notify_cp_warn: $('setTgNotifyCp').checked,
      });
      if (res.ok) {
        $('setTgBotToken').value = '';
        const tg = res.config || {};
        $('tgSettingsStatus').innerHTML = tg.has_token && tg.chat_id
          ? `상태: <strong style="color:#047857;">✅ 저장 완료 (${esc(tg.bot_token)} / Chat ${esc(tg.chat_id)})</strong>`
          : `상태: <strong style="color:#b45309;">⚠️ 토큰 또는 Chat ID를 입력해 주세요.</strong>`;
        toast('📱 텔레그램 알림 설정 저장 완료!');
      } else {
        toast('❌ 저장 실패: ' + (res.error || '오류'));
      }
    });
  }
  if ($('btnTestTelegram')) {
    $('btnTestTelegram').addEventListener('click', async () => {
      toast('📨 텔레그램 테스트 메시지 발송 중...');
      const res = await apiPost('/api/trend/telegram', {
        action: 'test',
        bot_token: $('setTgBotToken').value.trim() || undefined,
        chat_id: $('setTgChatId').value.trim() || undefined,
      });
      toast(res.ok ? '✅ 텔레그램 테스트 메시지 발송 성공!' : `❌ 발송 실패: ${res.error}`);
    });
  }
  $('btnSaveSettings').addEventListener('click', async () => {
    const res = await apiPost('/api/settings/sync', {
      gemini_api_key: $('setGeminiKey').value || undefined,
      gemini_model: $('setGeminiModel').value,
      ytdlp_cookies_browser: $('setCookiesBrowser').value,
    });
    if (res.ok) {
      $('setGeminiKey').value = '';
      toast('💾 AI·수집 설정 저장 완료 (.env)');
      closeModal('settingsModalBackdrop');
    }
  });
  $('btnTestGemini').addEventListener('click', async () => {
    toast('🔌 Gemini API 연결 테스트 중...');
    const res = await apiPost('/api/settings/sync', { action: 'test' });
    toast(res.ok ? `✅ ${res.message} (${res.engine})` : `❌ ${res.error}`);
  });
  $('btnUpgradeCaches').addEventListener('click', async () => {
    toast('✨ 로컬 캐시를 Gemini 신스키마로 업그레이드 중...');
    const res = await apiPost('/api/upgrade-caches');
    if (res.dashboard) { DASH = { ...DASH, ...res.dashboard }; renderAll(); }
    toast('✨ 캐시 업그레이드 완료!');
  });

  // 김동호 전용 AI 코치
  $('btnOpenCoach').addEventListener('click', () => openModal('coachModalBackdrop'));
  $('coachPresets').querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => { $('coachInput').value = b.dataset.q; sendCoach(); });
  });
  $('btnSendCoach').addEventListener('click', sendCoach);
  $('coachInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendCoach(); });
}

window.selectGlobalSearch = function(ticker, name) {
  if ($('globalSearchDropdown')) $('globalSearchDropdown').classList.remove('open');
  if ($('globalSearchInput')) $('globalSearchInput').value = '';
  openStockAnalysis(ticker, name);
};

async function sendCoach() {
  const input = $('coachInput');
  const q = input.value.trim();
  if (!q) return;
  input.value = '';
  const log = $('coachLog');
  log.innerHTML += `<div class="chat-msg user">${esc(q)}</div>`;
  const thinking = document.createElement('div');
  thinking.className = 'chat-msg bot';
  thinking.textContent = '김동호 방송 데이터 분석 중...';
  log.appendChild(thinking);
  log.scrollTop = log.scrollHeight;

  const res = await apiPost('/api/ask', { question: q });
  thinking.innerHTML = res.ok
    ? mdToHtml(res.answer) + `<div style="font-size:10.5px;color:var(--text-muted);margin-top:6px;">engine: ${esc(res.engine)}</div>`
    : `<span style="color:var(--up);">${esc(res.error || '오류')}</span>`;
  log.scrollTop = log.scrollHeight;
}

async function openTranscriptViewer(selectDate = '') {
  openModal('trViewerModalBackdrop');
  $('trViewerList').innerHTML = '<div style="color:var(--text-muted);font-size:12px;">목록 불러오는 중...</div>';
  const res = await apiGet('/api/transcripts/list');
  if (!res.ok) {
    $('trViewerList').innerHTML = `<div style="color:var(--up);">불러오기 실패</div>`;
    return;
  }
  const gd = res.gdrive || {};
  $('gdStatusBadge').textContent = gd.connected ? `☁️ ${gd.folder_name} 연결됨` : '구글드라이브 확인 필요';
  if (gd.folder_url) $('btnOpenGdriveFolder').href = gd.folder_url;
  TR_VIEWER_ITEMS = res.items || [];
  renderTrViewerList();
  const target = selectDate || (TR_VIEWER_ITEMS[0] ? TR_VIEWER_ITEMS[0].date : '');
  if (target) loadTranscriptDoc(target, 'auto');
}

function renderTrViewerList() {
  if (!TR_VIEWER_ITEMS.length) {
    $('trViewerList').innerHTML = '<div style="color:var(--text-muted);font-size:12px;">보관된 녹취록이 없습니다.</div>';
    return;
  }
  $('trViewerList').innerHTML = TR_VIEWER_ITEMS.map((it) => {
    const active = it.date === TR_VIEWER_ACTIVE_DATE;
    const gd = it.gdrive;
    return `
      <div class="card" style="padding:9px 10px;cursor:pointer;${active ? 'border-color:var(--primary);background:var(--primary-soft);' : ''}" onclick="loadTranscriptDoc('${esc(it.date)}','auto')">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:3px;">
          <strong>${esc(it.date)}</strong>
          <div>
            ${it.has_lossless ? '<span class="badge b-accumulate">📖 무손실</span>' : '<span class="badge b-watch">📝 자막</span>'}
            ${gd ? '<span class="badge b-hold" title="구글드라이브 보관 완료">☁️</span>' : ''}
          </div>
        </div>
        <div style="font-size:12px;color:var(--text);">${esc(it.title).slice(0, 48)}</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">
          ${it.has_lossless ? `무손실 ${it.lossless_kb}KB` : `자막 ${it.raw_kb}KB`}
          ${gd ? ` · <a href="${esc(gd.url)}" target="_blank" onclick="event.stopPropagation()">드라이브 ↗</a>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

let TR_VIEWER_CUR_DOC = null;

window.loadTranscriptDoc = async function(dateStr, kind = 'auto') {
  TR_VIEWER_ACTIVE_DATE = dateStr;
  renderTrViewerList();
  $('trViewerDocTitle').textContent = `${dateStr} 녹취록 로딩 중...`;
  $('trViewerContent').innerHTML = '<div style="padding:20px;color:var(--text-muted);">녹취록 전문을 불러오는 중...</div>';
  const res = await apiGet(`/api/transcripts/view?date=${encodeURIComponent(dateStr)}&kind=${kind}`);
  if (!res.ok) {
    TR_VIEWER_CUR_DOC = null;
    $('trViewerDocTitle').textContent = `${dateStr} 오류`;
    $('trViewerContent').innerHTML = `<div style="color:var(--up);">${esc(res.error)}</div>`;
    return;
  }
  TR_VIEWER_CUR_DOC = res;
  $('trViewerDocTitle').textContent = `${res.date} · ${res.title}`;
  _renderTranscriptPreviewMode(res);
};

function _renderTranscriptPreviewMode(res) {
  const dateStr = res.date;
  const gdocUrl = res.gdoc?.url || '';
  const acts = [];
  if (res.has_lossless) {
    acts.push(`<button class="btn btn-sm ${res.kind === 'lossless' ? 'btn-primary' : ''}" onclick="loadTranscriptDoc('${esc(dateStr)}','lossless')">📖 무손실</button>`);
  }
  if (res.has_raw) {
    acts.push(`<button class="btn btn-sm ${res.kind === 'raw' ? 'btn-primary' : ''}" onclick="loadTranscriptDoc('${esc(dateStr)}','raw')">📝 원본</button>`);
  }
  if (!STATIC_MODE) {
    acts.push(`<button class="btn btn-sm" id="btnOpenGdocEdit" style="border-color:#2563eb;color:#1d4ed8;font-weight:700;" onclick="openInGoogleDocs()">📝 구글독스로 수정 ↗</button>`);
    acts.push(`<button class="btn btn-sm btn-primary" id="btnGdocSyncDone" style="background:#059669;border-color:#059669;font-weight:700;" onclick="syncFromGoogleDocs()">✅ 독스수정완료 (반영)</button>`);
    acts.push(`<button class="btn btn-sm" onclick="enterTranscriptEditMode()" title="브라우저에서 바로 텍스트 편집">✏️ 직접편집</button>`);
  }
  if (res.gdrive?.url) {
    acts.push(`<a href="${esc(res.gdrive.url)}" target="_blank" class="btn btn-sm">☁️ 드라이브 ↗</a>`);
  }
  $('trViewerDocActions').innerHTML = acts.join('');

  const gdocBar = STATIC_MODE ? '' : `
    <div id="gdocLinkBar" style="display:${gdocUrl ? 'flex' : 'none'};align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px;padding:8px 10px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
      <span style="font-weight:700;color:#1d4ed8;">📄 연결된 구글 독스:</span>
      <input id="gdocUrlInput" type="text" value="${esc(gdocUrl)}" placeholder="https://docs.google.com/document/d/.../edit 링크 붙여넣기" style="flex:1;min-width:240px;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#ffffff;color:#0f172a;font-size:12px;" />
      <button type="button" class="btn btn-sm" onclick="saveGdocLinkOnly()">🔗 링크 저장</button>
    </div>
    <div id="gdocCreateGuide" style="display:none;margin-bottom:10px;padding:12px 14px;background:#ffffff;border:1px solid #bfdbfe;border-left:4px solid #2563eb;border-radius:8px;font-size:12.5px;color:#1e293b;line-height:1.6;"></div>
  `;

  if (res.kind === 'lossless') {
    $('trViewerContent').innerHTML = gdocBar + mdToHtml(res.content);
  } else {
    $('trViewerContent').innerHTML = gdocBar + `<pre style="white-space:pre-wrap;font-family:inherit;font-size:13px;margin:0;line-height:1.7;">${esc(res.content)}</pre>`;
  }
}

async function _copyTextReliable(text) {
  const str = String(text || '');
  if (!str) return false;
  // 1) HTTPS / localhost 환경
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch (_) {}
  }
  // 2) HTTP (NAS LAN IP 등) 폴백: 숨김 textarea + execCommand('copy')
  try {
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (_) {
    return false;
  }
}

window.copyCurTranscriptForGdoc = async function() {
  if (!TR_VIEWER_CUR_DOC) return;
  const copied = await _copyTextReliable(TR_VIEWER_CUR_DOC.content || '');
  if (copied) {
    toast('📋 녹취록 전문을 클립보드에 복사했습니다! 구글 독스에 Ctrl+V로 붙여넣으세요.', 4500);
  } else {
    toast('클립보드 복사가 차단되었습니다. 아래 본문을 직접 선택해 복사하거나 [✏️ 직접편집]을 이용해 주세요.', 5000);
  }
};

window.openNewGoogleDocWithCopy = async function() {
  if (!TR_VIEWER_CUR_DOC) return;
  const copied = await _copyTextReliable(TR_VIEWER_CUR_DOC.content || '');
  window.open('https://docs.new', '_blank', 'noopener');
  if (copied) {
    toast('📝 새 구글 독스를 열었습니다! 문서가 열리면 바로 Ctrl+V로 녹취록을 붙여넣으세요.', 6000);
  } else {
    toast('📝 새 구글 독스를 열었습니다. 본문을 복사해 붙여넣은 뒤 링크를 저장해 주세요.', 5500);
  }
};

window.openInGoogleDocs = async function() {
  if (!TR_VIEWER_CUR_DOC) return;
  const gdocUrl = TR_VIEWER_CUR_DOC.gdoc?.url || ($('gdocUrlInput')?.value || '').trim();
  const bar = $('gdocLinkBar');
  const guide = $('gdocCreateGuide');
  if (bar) bar.style.display = 'flex';
  if (gdocUrl) {
    if (guide) guide.style.display = 'none';
    window.open(gdocUrl, '_blank', 'noopener');
    toast('📝 연결된 구글 독스를 열었습니다. 수정 후 [✅ 독스수정완료 (반영)]을 눌러주세요!');
    return;
  }

  // 아직 연결된 독스가 없으면: 1) 서버 자동 생성 시도 (PC gdrive 연결 시 내용 포함 독스 즉시 생성)
  const btn = $('btnOpenGdocEdit');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 구글독스 준비 중...'; }
  try {
    const created = await apiPost('/api/transcript/gdoc-create', {
      date: TR_VIEWER_CUR_DOC.date,
      title: TR_VIEWER_CUR_DOC.title || '',
    });
    if (created && created.ok && created.gdoc?.url) {
      TR_VIEWER_CUR_DOC.gdoc = created.gdoc;
      if ($('gdocUrlInput')) $('gdocUrlInput').value = created.gdoc.url;
      if (created.items) { TR_VIEWER_ITEMS = created.items; renderTrViewerList(); }
      if (guide) guide.style.display = 'none';
      window.open(created.gdoc.url, '_blank', 'noopener');
      toast('✅ 녹취록 내용이 담긴 구글 독스를 생성해 열었습니다! 수정 후 [✅ 독스수정완료 (반영)]을 눌러주세요.', 6000);
      return;
    }
  } catch (_) {
    // 서버 미지원(구버전 재시작 전) 또는 NAS 무인증 환경 → 아래 수동 연결 가이드로 폴백
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '📝 구글독스로 수정 ↗'; }
  }

  // 2) NAS 등 서버 자동 생성 불가 시: 빈 문서를 바로 열지 않고 본문을 확실히 복사한 뒤 단계별 안내 표시
  const content = TR_VIEWER_CUR_DOC.content || '';
  const kb = (new Blob([content]).size / 1024).toFixed(1);
  const copied = await _copyTextReliable(content);
  const gdriveUrl = TR_VIEWER_CUR_DOC.gdrive?.url || '';

  if (guide) {
    guide.style.display = 'block';
    guide.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
        <strong style="color:#1d4ed8;font-size:13px;">
          ${copied ? `✅ 녹취록 전문(${kb}KB)을 클립보드에 복사했습니다!` : 'ℹ️ 이 날짜에 아직 연결된 구글 독스가 없습니다.'}
        </strong>
        <button type="button" class="btn btn-sm" style="padding:2px 8px;font-size:11px;" onclick="document.getElementById('gdocCreateGuide').style.display='none'">닫기</button>
      </div>
      <div style="color:#334155;font-size:12px;margin-bottom:8px;">
        아직 이 날짜(<strong>${esc(TR_VIEWER_CUR_DOC.date)}</strong>)에 연결된 구글 독스 문서가 없어 새 문서를 한 번만 연결해야 합니다.<br/>
        <strong>1)</strong> 아래 <strong>[📝 새 구글 독스 열기]</strong> 클릭 후 열린 문서에 <kbd style="padding:1px 5px;border:1px solid #cbd5e1;border-radius:4px;background:#f1f5f9;color:#0f172a;font-size:11px;">Ctrl+V</kbd> 붙여넣기 (이미지 캡처도 바로 붙여넣기 가능)<br/>
        <strong>2)</strong> 독스 우측 상단 <strong>[공유] → 링크가 있는 모든 사용자(뷰어)</strong> 설정<br/>
        <strong>3)</strong> 독스 주소창 URL을 위 <strong>연결된 구글 독스</strong> 칸에 붙여넣고 <strong>[🔗 링크 저장]</strong> 또는 <strong>[✅ 독스수정완료 (반영)]</strong> 클릭
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="btn btn-sm btn-primary" style="background:#2563eb;border-color:#2563eb;color:#ffffff;font-weight:700;" onclick="openNewGoogleDocWithCopy()">📝 새 구글 독스 열기 (열린 뒤 Ctrl+V) ↗</button>
        <button type="button" class="btn btn-sm" onclick="copyCurTranscriptForGdoc()">📋 본문 다시 복사</button>
        ${gdriveUrl ? `<a href="${esc(gdriveUrl)}" target="_blank" rel="noopener" class="btn btn-sm">☁️ 드라이브 .md 열기 ↗</a>` : ''}
      </div>
    `;
  }

  if (copied) {
    toast('📋 녹취록을 복사했습니다! 안내창의 [새 구글 독스 열기]를 누른 뒤 Ctrl+V로 붙여넣어 주세요.', 5500);
  } else {
    toast('연결된 구글 독스가 없습니다. 안내창의 [본문 다시 복사] → [새 구글 독스 열기] 순서로 진행해 주세요.', 5500);
  }
  if ($('gdocUrlInput')) $('gdocUrlInput').focus();
};

window.saveGdocLinkOnly = async function() {
  if (!TR_VIEWER_CUR_DOC) return;
  const url = ($('gdocUrlInput')?.value || '').trim();
  if (!url) { toast('구글 독스 URL을 입력해 주세요.'); return; }
  const res = await apiPost('/api/transcript/gdoc-link', {
    date: TR_VIEWER_CUR_DOC.date,
    url,
    title: TR_VIEWER_CUR_DOC.title || '',
  });
  if (res && res.ok) {
    TR_VIEWER_CUR_DOC.gdoc = res.gdoc;
    if ($('gdocCreateGuide')) $('gdocCreateGuide').style.display = 'none';
    if (res.items) { TR_VIEWER_ITEMS = res.items; renderTrViewerList(); }
    toast('🔗 구글 독스 링크 저장 완료! 이제 수정 후 [✅ 독스수정완료 (반영)]을 누르세요.');
  } else {
    toast('링크 저장 실패: ' + ((res && res.error) || '올바른 구글 독스 URL인지 확인하세요.'));
  }
};

window.syncFromGoogleDocs = async function() {
  if (!TR_VIEWER_CUR_DOC) return;
  const bar = $('gdocLinkBar');
  const url = ($('gdocUrlInput')?.value || TR_VIEWER_CUR_DOC.gdoc?.url || '').trim();
  if (!url) {
    if (bar) bar.style.display = 'flex';
    if ($('gdocUrlInput')) $('gdocUrlInput').focus();
    toast('먼저 구글 독스 링크를 입력칸에 붙여넣어 주세요.');
    return;
  }
  const btn = $('btnGdocSyncDone');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 독스 불러와 반영 중...'; }
  toast('📥 구글 독스에서 수정본을 불러와 녹취록·종목 보드에 반영 중...');
  try {
    const res = await apiPost('/api/transcript/gdoc-sync', {
      date: TR_VIEWER_CUR_DOC.date,
      url,
      title: TR_VIEWER_CUR_DOC.title || '',
    });
    if (res && res.ok) {
      TR_VIEWER_CUR_DOC = { ...TR_VIEWER_CUR_DOC, content: res.content, gdoc: { ...(TR_VIEWER_CUR_DOC.gdoc || {}), url } };
      if (res.items) { TR_VIEWER_ITEMS = res.items; renderTrViewerList(); }
      if (res.dashboard && res.dashboard.stocks) {
        DASH = res.dashboard;
        renderAll();
      }
      _renderTranscriptPreviewMode(TR_VIEWER_CUR_DOC);
      const imgNote = res.analyzed_images ? ` · 캡처 ${res.analyzed_images}장 비전분석` : '';
      toast(`✅ 구글 독스 수정본 반영 완료! (${res.engine}, ${res.stock_count}종목 재추출${imgNote})`, 5000);
    } else {
      if (bar) bar.style.display = 'flex';
      toast((res && res.error) || '독스 불러오기 실패', 6000);
      if (btn) { btn.disabled = false; btn.textContent = '✅ 독스수정완료 (반영)'; }
    }
  } catch (e) {
    toast('독스 반영 오류: ' + e.message);
    if (btn) { btn.disabled = false; btn.textContent = '✅ 독스수정완료 (반영)'; }
  }
};

window.enterTranscriptEditMode = function() {
  if (!TR_VIEWER_CUR_DOC) return;
  const res = TR_VIEWER_CUR_DOC;
  $('trViewerDocActions').innerHTML = `
    <button type="button" class="btn btn-sm btn-primary" id="btnTrSaveApply" style="background:#059669;border-color:#059669;font-weight:700;" onclick="saveAndApplyTranscript(true)">💾 반영하기 (저장 + 보드 재분석)</button>
    <button type="button" class="btn btn-sm" onclick="saveAndApplyTranscript(false)">📝 텍스트만 저장</button>
    <button type="button" class="btn btn-sm" onclick="cancelTranscriptEdit()">취소</button>
  `;
  $('trViewerContent').innerHTML = `
    <div style="font-size:11.5px;color:#475569;margin-bottom:6px;background:#f8fafc;padding:7px 10px;border-radius:7px;border:1px solid #e2e8f0;">
      부실한 내용 보완, 틀린 종목명·HTS 메모 수정 후 <strong>💾 반영하기</strong>를 누르면 원본이 자동 백업되고 <strong>종목 추종 보드 · 섹터 · 브리핑</strong>이 즉시 재계산됩니다.
    </div>
    <textarea id="trEditTextarea" style="width:100%;height:56vh;padding:12px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;color:#0f172a;font-family:Consolas,monospace;font-size:12.5px;line-height:1.65;resize:vertical;">${esc(res.content || '')}</textarea>
  `;
};

window.cancelTranscriptEdit = function() {
  if (TR_VIEWER_CUR_DOC) _renderTranscriptPreviewMode(TR_VIEWER_CUR_DOC);
};

window.applyCurrentTranscript = async function() {
  if (!TR_VIEWER_CUR_DOC) return;
  await _submitTranscriptSave(TR_VIEWER_CUR_DOC.content || '', true);
};

window.saveAndApplyTranscript = async function(applyToBoard = true) {
  const ta = $('trEditTextarea');
  if (!ta || !TR_VIEWER_CUR_DOC) return;
  await _submitTranscriptSave(ta.value, applyToBoard);
};

async function _submitTranscriptSave(content, applyToBoard) {
  if (!TR_VIEWER_CUR_DOC) return;
  const btn = $('btnTrSaveApply');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 저장 및 재분석 중...'; }
  toast(applyToBoard ? '💾 녹취록 저장 및 종목 보드 재분석 중...' : '📝 녹취록 저장 중...');
  try {
    const res = await apiPost('/api/transcript/save', {
      date: TR_VIEWER_CUR_DOC.date,
      kind: TR_VIEWER_CUR_DOC.kind || 'lossless',
      title: TR_VIEWER_CUR_DOC.title || '',
      content,
      apply_to_board: applyToBoard,
    });
    if (res && res.ok) {
      TR_VIEWER_CUR_DOC = { ...TR_VIEWER_CUR_DOC, content };
      if (res.items) { TR_VIEWER_ITEMS = res.items; renderTrViewerList(); }
      if (res.dashboard && res.dashboard.stocks) {
        DASH = res.dashboard;
        renderAll();
      }
      _renderTranscriptPreviewMode(TR_VIEWER_CUR_DOC);
      toast(applyToBoard
        ? `✅ ${res.date} 녹취록 저장 및 반영 완료! (${res.engine}, ${res.stock_count}종목 추출)`
        : `✅ ${res.date} 녹취록 텍스트 저장 완료!`);
    } else {
      toast('저장 실패: ' + ((res && res.error) || '알 수 없는 오류'));
      if (btn) { btn.disabled = false; btn.textContent = '💾 반영하기 (저장 + 보드 재분석)'; }
    }
  } catch (e) {
    toast('오류: ' + e.message);
    if (btn) { btn.disabled = false; btn.textContent = '💾 반영하기 (저장 + 보드 재분석)'; }
  }
}

window.uploadSingleGdrive = async function(dateStr) {
  toast(`☁️ ${dateStr} 녹취록을 구글드라이브에 보관 중...`);
  const res = await apiPost('/api/transcripts/gdrive-upload', { date: dateStr });
  if (res.ok) {
    TR_VIEWER_ITEMS = res.items || TR_VIEWER_ITEMS;
    renderTrViewerList();
    loadTranscriptDoc(dateStr, 'auto');
    toast(`☁️ ${dateStr} 구글드라이브 보관 완료!`);
  } else {
    toast('업로드 실패: ' + (res.error || '오류'));
  }
};

/* ── 13. 가상 김동호 포트폴리오 (섹터별 고시인성 UI + 카이로스 TXT 연동) ── */
let VIRTUAL_PF = null;
let VPF_SECTOR_FILTER = '';

async function loadVirtualPortfolio() {
  try {
    const res = await apiGet('/api/virtual-portfolio');
    if (res && res.ok) {
      VIRTUAL_PF = res;
      renderVirtualPortfolio();
      renderAlertBanner();
    }
  } catch (e) {
    console.warn('가상 포트폴리오 로딩 실패:', e);
  }
}

function vpfCopyCodes(codes, label) {
  const txt = codes.join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => {
      toast(`📋 ${label} 종목코드 ${codes.length}개 복사 완료! (메모장/카이로스 붙여넣기 가능)`);
    }).catch(() => {
      toast('클립보드 복사 권한이 필요합니다. TXT 다운로드 버튼을 이용해 주세요.');
    });
  } else {
    toast('TXT 다운로드 버튼을 이용해 주세요.');
  }
}
window.vpfCopySectorCodes = function(slug) {
  if (!VIRTUAL_PF) return;
  const sec = (VIRTUAL_PF.sectors || []).find((s) => s.slug === slug);
  if (!sec) return;
  vpfCopyCodes(sec.stocks.map((st) => st.ticker), sec.sector);
};
window.vpfSelectSector = function(slug) {
  VPF_SECTOR_FILTER = (VPF_SECTOR_FILTER === slug) ? '' : slug;
  renderVirtualPortfolio();
};

function renderVirtualPortfolio() {
  if (!VIRTUAL_PF) return;
  const sectors = VIRTUAL_PF.sectors || [];
  const avoided = VIRTUAL_PF.avoided || [];
  const q = ($('vpfSearchInput')?.value || '').trim().toLowerCase();
  const badgeFilter = $('vpfBadgeFilter')?.value || '';
  const trendFilter = $('vpfTrendFilter')?.value || '';

  $('vpfMetaBadge').textContent = `${sectors.length}개 섹터 · ${VIRTUAL_PF.total_stocks || 0}종목`;
  $('vpfSubText').textContent = `${VIRTUAL_PF.source_period || ''} · 종목명 클릭 시 심층분석 모달 오픈`;
  $('vpfPriceTime').textContent = VIRTUAL_PF.prices_updated_at ? `시세 기준: ${VIRTUAL_PF.prices_updated_at}` : '';

  $('vpfPrinciples').innerHTML = (VIRTUAL_PF.principles || []).map((p, i) => `
    <div class="vpf-principle-item"><strong>원칙 ${i + 1}.</strong> ${esc(p)}</div>
  `).join('');

  // 주봉 정배열 출발자리 요약 스트립
  const stripEl = $('vpfTrendSummaryStrip');
  const tm = VIRTUAL_PF.trend_meta || {};
  const tsum = tm.summary || {};
  if (stripEl) {
    if (tm.updated_at) {
      stripEl.classList.remove('hidden');
      const chipBtn = (val, label, cnt, cls) => {
        const act = trendFilter === val ? 'active' : '';
        return `<button type="button" class="vpf-ts-chip ${cls} ${act}" onclick="vpfSetTrendFilter('${val}')">${label} <strong>${cnt || 0}</strong></button>`;
      };
      stripEl.innerHTML = `
        <div class="vpf-ts-head">
          <span class="vpf-ts-title">📈 주봉 정배열(4·13·26·52주) · 출발자리 스캔</span>
          <span class="vpf-ts-time">기준: ${esc(tm.updated_at)}</span>
        </div>
        <div class="vpf-ts-chips">
          ${chipBtn('', '전체', VIRTUAL_PF.total_stocks || 0, 'is-all')}
          ${chipBtn('launch', '🚀 출발자리', tsum.launch, 'is-launch')}
          ${chipBtn('early_aligned', '🔵 정배열 초기', tsum.early_aligned, 'is-early')}
          ${chipBtn('imminent', '🟡 정배열 임박', tsum.imminent, 'is-imminent')}
          ${chipBtn('cp_warn', '🔴 CP·둔화 경고', tsum.cp_warn, 'is-warn')}
        </div>
      `;
    } else {
      stripEl.classList.remove('hidden');
      stripEl.innerHTML = `
        <div class="vpf-ts-head">
          <span class="vpf-ts-title">📈 주봉 정배열(4·13·26·52주) · 출발자리 스캔</span>
          <span class="vpf-ts-time">아직 스캔 기록이 없습니다. 상단 [🚀 주봉 출발자리 스캔] 버튼을 눌러주세요.</span>
        </div>
      `;
    }
  }

  // 비중 막대
  $('vpfAllocBar').innerHTML = sectors.map((s) => `
    <div class="vpf-alloc-seg"
         style="width:${s.weight_pct}%;background:${s.color};"
         title="${esc(s.sector)} (${s.weight_pct}%)"
         onclick="vpfSelectSector('${esc(s.slug)}')">
      ${s.weight_pct >= 10 ? `${s.icon} ${s.weight_pct}%` : `${s.weight_pct}%`}
    </div>
  `).join('');

  // 섹터 필터 칩
  const allActive = !VPF_SECTOR_FILTER ? 'active' : '';
  $('vpfSectorPills').innerHTML = `
    <button class="vpf-pill ${allActive}" onclick="vpfSelectSector('')">
      전체 (${VIRTUAL_PF.total_stocks || 0})
    </button>
  ` + sectors.map((s) => {
    const act = VPF_SECTOR_FILTER === s.slug ? 'active' : '';
    return `
      <button class="vpf-pill ${act}" onclick="vpfSelectSector('${esc(s.slug)}')">
        <span class="vpf-pill-dot" style="background:${s.color};"></span>
        ${s.icon} ${esc(s.sector)} <strong>${s.weight_pct}%</strong>
      </button>
    `;
  }).join('');

  // 섹터별 카드 렌더링
  let shownCount = 0;
  const canDrag = !STATIC_MODE && !q && !badgeFilter && !trendFilter;
  const canDragSector = !STATIC_MODE && !VPF_SECTOR_FILTER && !q && !badgeFilter && !trendFilter;
  const secHtml = sectors.map((s, secIdx) => {
    if (VPF_SECTOR_FILTER && s.slug !== VPF_SECTOR_FILTER) return '';
    const isSecFirst = secIdx <= 0;
    const isSecLast = secIdx >= sectors.length - 1;
    const allStocks = s.stocks || [];
    const secMemoHay = `${s.sector_memo || ''} ${(s.broadcast_memos || []).map((m) => `${m.date || ''} ${m.text || ''}`).join(' ')}`;
    const filteredStocks = allStocks.filter((st) => {
      if (badgeFilter && st.badge !== badgeFilter) return false;
      if (trendFilter) {
        const stg = (st.trend_signal && st.trend_signal.stage) || 'neutral';
        if (trendFilter === 'actionable') {
          if (stg !== 'launch' && stg !== 'early_aligned') return false;
        } else if (stg !== trendFilter) {
          return false;
        }
      }
      if (q) {
        const memoHay = (st.memos || []).map((m) => `${m.date || ''} ${m.text || ''}`).join(' ');
        const hay = `${st.name} ${st.ticker} ${st.role} ${st.target} ${st.desc} ${memoHay} ${secMemoHay} ${s.sector}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (!filteredStocks.length && (q || badgeFilter || trendFilter)) return '';
    shownCount += filteredStocks.length;

    const cards = filteredStocks.map((st) => {
      const origIdx = allStocks.indexOf(st);
      const isFirst = origIdx <= 0;
      const isLast = origIdx >= allStocks.length - 1;
      const hasPrice = st.price !== null && st.price !== undefined;
      const chgCls = st.change_pct > 0 ? 'up' : (st.change_pct < 0 ? 'down' : 'flat');
      const priceBlock = hasPrice
        ? `<span class="vpf-st-price-val">${fmtNum(st.price)}원</span><span class="vpf-st-price-chg ${chgCls}">${fmtPct(st.change_pct)}</span>`
        : `<span class="vpf-st-price-val flat" style="font-size:12px;">시세 미집계</span>`;
      const badgeCls = `vpf-b-${st.badge || 'watch'}`;
      const ts = st.trend_signal && st.trend_signal.ok ? st.trend_signal : null;
      let trendCardCls = '';
      let trendBoxHtml = '';
      if (ts && ts.stage && ts.stage !== 'neutral') {
        const w = ts.weekly || {};
        const d = ts.daily || {};
        if (ts.stage === 'launch') trendCardCls = 'vpf-trend-launch';
        else if (ts.stage === 'early_aligned') trendCardCls = 'vpf-trend-early';
        else if (ts.stage === 'imminent') trendCardCls = 'vpf-trend-imminent';
        else if (ts.stage === 'cp_warn') trendCardCls = 'vpf-trend-warn';

        const metaParts = [];
        if (w.aligned) metaParts.push(`정배열 W+${w.aligned_weeks}`);
        if (w.prep_weeks) metaParts.push(`준비기 ${w.prep_weeks}주${w.short_prep_warn ? '⚠️' : ''}`);
        if (d.recent3_max_vol_ratio >= 130) metaParts.push(`거래량 ${Math.round(d.recent3_max_vol_ratio)}%`);
        if (d.pivot_high) metaParts.push(`피벗 ${d.pivot_dist_pct >= 0 ? '+' : ''}${d.pivot_dist_pct}%`);
        const stopHint = (ts.stage === 'launch' || ts.stage === 'early_aligned')
          ? `<div class="vpf-trend-ref">손절(-8%) ${fmtNum(ts.stop_loss_price)}원 · 1차익절(+20%) ${fmtNum(ts.target_1st_price)}원</div>`
          : '';
        const warnHint = (ts.cp_warnings && ts.cp_warnings.length)
          ? `<div class="vpf-trend-warn-line">⚠️ ${esc(ts.cp_warnings.join(' · '))}</div>`
          : '';
        trendBoxHtml = `
          <div class="vpf-trend-box is-${esc(ts.tone || 'neutral')}" title="${esc((ts.triggers || []).join(' | '))}">
            <div class="vpf-trend-row">
              <span class="vpf-trend-badge is-${esc(ts.tone || 'neutral')}">${esc(ts.stage_label || ts.stage_short)}</span>
              <span class="vpf-trend-meta">${esc(metaParts.join(' · '))}</span>
            </div>
            ${stopHint}
            ${warnHint}
          </div>
        `;
      }
      const memos = Array.isArray(st.memos) ? st.memos : [];
      const memosHtml = memos.length ? `
        <div class="vpf-st-memos">
          ${memos.map((m) => `
            <div class="vpf-memo-item">
              <span class="vpf-memo-date">${esc(m.date || '')}</span>
              <span class="vpf-memo-text">${esc(m.text || '')}</span>
            </div>
          `).join('')}
        </div>
      ` : '';
      const controlsHtml = STATIC_MODE ? '' : `
        <div class="vpf-card-controls">
          <button type="button" class="vpf-ctrl-btn vpf-ctrl-memo" title="종목 정보 수정 및 방송 메모 추가" onclick="openVpfEditStockModal('${esc(s.slug)}','${esc(st.name)}','${esc(st.ticker)}')">✏️ 편집·메모${memos.length ? ` (${memos.length})` : ''}</button>
          <button type="button" class="vpf-ctrl-btn" title="맨 앞으로 이동 (대장주 자리)" ${isFirst ? 'disabled' : ''} onclick="vpfMoveStock('${esc(s.slug)}','${esc(st.name)}','${esc(st.ticker)}','top')">⬆ 맨앞</button>
          <button type="button" class="vpf-ctrl-btn" title="앞으로 1칸 이동" ${isFirst ? 'disabled' : ''} onclick="vpfMoveStock('${esc(s.slug)}','${esc(st.name)}','${esc(st.ticker)}','up')">◀</button>
          <button type="button" class="vpf-ctrl-btn" title="뒤로 1칸 이동" ${isLast ? 'disabled' : ''} onclick="vpfMoveStock('${esc(s.slug)}','${esc(st.name)}','${esc(st.ticker)}','down')">▶</button>
          <button type="button" class="vpf-ctrl-btn vpf-ctrl-del" title="가상포트에서 삭제" onclick="vpfRemoveStock('${esc(s.slug)}','${esc(st.name)}','${esc(st.ticker)}')">✕</button>
        </div>
      `;
      return `
        <div class="vpf-stock-card ${trendCardCls}" data-sector="${esc(s.slug)}" data-ticker="${esc(st.ticker)}" data-name="${esc(st.name)}" draggable="${canDrag ? 'true' : 'false'}">
          <div class="vpf-st-top">
            <div class="vpf-st-id">
              ${canDrag ? `<span class="vpf-drag-handle" title="드래그해서 위치 변경">⋮⋮</span>` : ''}
              <span class="vpf-st-name" onclick="openStockAnalysis('${esc(st.ticker)}','${esc(st.name)}')">${esc(st.name)}</span>
              ${quickChartBtnHtml(st.ticker, st.name)}
              <span class="vpf-st-code">${esc(st.ticker)}</span>
              <span class="vpf-st-mkt">${esc(st.market || '')}</span>
            </div>
            <div class="vpf-st-price">
              ${priceBlock}
            </div>
          </div>
          ${trendBoxHtml}
          <div class="vpf-st-tags">
            <span class="vpf-role-pill ${badgeCls}">${esc(st.role)}</span>
            ${st.target ? `<span class="vpf-target-pill">🎯 ${esc(st.target)}</span>` : ''}
          </div>
          <p class="vpf-st-desc">${esc(st.desc)}</p>
          ${memosHtml}
          ${controlsHtml}
        </div>
      `;
    }).join('');

    const secMemos = Array.isArray(s.broadcast_memos) ? s.broadcast_memos : [];
    const secNote = String(s.sector_memo || '').trim();
    const secMemoCount = secMemos.length + (secNote ? 1 : 0);
    const secNoteHtml = secNote ? `
      <div class="vpf-sector-note-box" title="클릭하여 섹터 메모 수정" onclick="${STATIC_MODE ? '' : `openVpfEditSectorModal('${esc(s.slug)}')`}">
        <div class="vpf-sector-note-head">
          <span>📌 섹터 메모</span>
          ${STATIC_MODE ? '' : `<span style="font-weight:600;color:#0284c7;">✏️ 수정</span>`}
        </div>
        <div class="vpf-sector-note-body">${esc(secNote)}</div>
      </div>
    ` : '';
    const secMemosHtml = secMemos.length ? `
      <div class="vpf-sector-memos" style="${STATIC_MODE ? '' : 'cursor:pointer;'}" title="${STATIC_MODE ? '' : '클릭하여 방송 메모 수정'}" onclick="${STATIC_MODE ? '' : `openVpfEditSectorModal('${esc(s.slug)}')`}">
        ${secMemos.map((m) => `
          <div class="vpf-memo-item">
            <span class="vpf-memo-date">${esc(m.date || '')}</span>
            <span class="vpf-memo-text">${esc(m.text || '')}</span>
          </div>
        `).join('')}
      </div>
    ` : '';
    const schedTables = Array.isArray(s.schedule_tables) ? s.schedule_tables : [];
    const schedTotalRows = schedTables.reduce((acc, t) => acc + ((t.rows || []).length), 0);
    const schedBoxId = `vpfSched_${String(s.slug || s.id || '').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const schedTablesHtml = schedTables.length ? `
      <div class="vpf-sched-wrap">
        <div class="vpf-sched-bar" onclick="vpfToggleSchedule('${schedBoxId}')">
          <div class="vpf-sched-bar-title">
            <span>📅 핵심 모멘텀 일정표</span>
            <span class="vpf-sched-count">${schedTables.length}개 표 · ${schedTotalRows}개 일정</span>
          </div>
          <button type="button" class="vpf-sched-toggle-btn" id="${schedBoxId}_btn">표 펼치기 ▼</button>
        </div>
        <div class="vpf-sched-body" id="${schedBoxId}" style="display:none;">
          ${schedTables.map((tb) => `
            <div class="vpf-sched-section">
              <div class="vpf-sched-title">${esc(tb.title || '')}</div>
              ${tb.subtitle ? `<div class="vpf-sched-sub">${esc(tb.subtitle)}</div>` : ''}
              <div class="vpf-sched-table-wrap">
                <table class="vpf-sched-table">
                  <thead>
                    <tr>${(tb.columns || []).map((c) => `<th>${esc(c)}</th>`).join('')}</tr>
                  </thead>
                  <tbody>
                    ${(tb.rows || []).map((row) => `
                      <tr>${row.map((cell, ci) => `<td class="${ci === 0 ? 'is-key' : ''}">${esc(cell).replace(/\n/g, '<br/>')}</td>`).join('')}</tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';
    const secMoveHtml = STATIC_MODE ? '' : `
      <span class="vpf-sec-move-group">
        <button type="button" class="vpf-ctrl-btn" title="이 섹터를 맨 위로 이동" ${isSecFirst ? 'disabled' : ''} onclick="vpfMoveSector('${esc(s.slug)}','top')">⬆ 맨위</button>
        <button type="button" class="vpf-ctrl-btn" title="섹터 위로 1칸 이동" ${isSecFirst ? 'disabled' : ''} onclick="vpfMoveSector('${esc(s.slug)}','up')">▲</button>
        <button type="button" class="vpf-ctrl-btn" title="섹터 아래로 1칸 이동" ${isSecLast ? 'disabled' : ''} onclick="vpfMoveSector('${esc(s.slug)}','down')">▼</button>
      </span>
    `;

    return `
      <section class="vpf-sector-card" data-sector-slug="${esc(s.slug)}" draggable="${canDragSector ? 'true' : 'false'}" style="border-left-color:${s.color};">
        <div class="vpf-sector-head">
          <div class="vpf-sector-title-row">
            ${canDragSector ? `<span class="vpf-sec-drag-handle" title="드래그해서 섹터 순서 변경">⋮⋮</span>` : ''}
            <span class="vpf-sector-name" style="${STATIC_MODE ? '' : 'cursor:pointer;'}" title="${STATIC_MODE ? '' : '클릭하여 섹터 이름 · 메모 편집'}" onclick="${STATIC_MODE ? '' : `openVpfEditSectorModal('${esc(s.slug)}')`}">${s.icon} ${esc(s.id)}. ${esc(s.sector)}${STATIC_MODE ? '' : ' <span style="font-size:12px;opacity:0.55;">✏️</span>'}</span>
            <span class="vpf-weight-badge" style="background:${s.color};">비중 ${s.weight_pct}%</span>
            <span class="vpf-timing-badge">🗓️ ${esc(s.timing)}</span>
            <span class="vpf-timing-badge">${filteredStocks.length}종목</span>
            ${(s.trend_counts && s.trend_counts.launch) ? `<span class="vpf-sec-trend-pill is-launch">🚀 출발 ${s.trend_counts.launch}</span>` : ''}
            ${(s.trend_counts && s.trend_counts.early_aligned) ? `<span class="vpf-sec-trend-pill is-early">🔵 초기 ${s.trend_counts.early_aligned}</span>` : ''}
            ${(s.trend_counts && s.trend_counts.imminent) ? `<span class="vpf-sec-trend-pill is-imminent">🟡 임박 ${s.trend_counts.imminent}</span>` : ''}
          </div>
          <div class="vpf-sector-actions">
            ${STATIC_MODE ? '' : `<button class="btn btn-sm" style="border-color:#059669;color:#047857;font-weight:700;" onclick="openVpfAddModal('${esc(s.slug)}')">➕ 종목 추가</button>`}
            ${STATIC_MODE ? '' : `<button class="btn btn-sm" style="border-color:#d97706;color:#b45309;font-weight:700;background:#fffbeb;" onclick="openVpfEditSectorModal('${esc(s.slug)}')">📝 섹터 메모${secMemoCount ? ` (${secMemoCount})` : ''}</button>`}
            ${schedTables.length ? `<button class="btn btn-sm" style="border-color:#2563eb;color:#1d4ed8;font-weight:700;background:#eff6ff;" onclick="vpfToggleSchedule('${schedBoxId}')">📅 일정표 (${schedTotalRows})</button>` : ''}
            <a class="btn btn-sm btn-primary" href="/api/kairos-txt?scope=${encodeURIComponent(s.slug)}" download>📥 섹터 TXT</a>
            <button class="btn btn-sm" onclick="vpfCopySectorCodes('${esc(s.slug)}')">📋 코드 복사</button>
            ${secMoveHtml}
          </div>
        </div>
        <div class="vpf-sector-thesis">${esc(s.thesis)}</div>
        ${secNoteHtml}
        ${secMemosHtml}
        ${schedTablesHtml}
        <div class="vpf-stock-grid" data-sector="${esc(s.slug)}">${cards}</div>
      </section>
    `;
  }).filter(Boolean).join('');

  $('vpfCountLabel').textContent = `표시 종목 ${shownCount} / ${VIRTUAL_PF.total_stocks || 0}개`;
  $('vpfSectorsWrap').innerHTML = secHtml || '<div class="card" style="text-align:center;color:var(--text-muted);padding:30px;">검색 조건에 맞는 종목이 없습니다.</div>';
  if (canDrag) _bindVpfDragAndDrop();
  if (canDragSector) _bindVpfSectorDragAndDrop();

  // 회피 종목 카드
  $('vpfAvoidedWrap').innerHTML = avoided.map((av) => {
    const hasP = av.price !== null && av.price !== undefined;
    const chgCls = av.change_pct > 0 ? 'up' : (av.change_pct < 0 ? 'down' : 'flat');
    return `
      <div class="vpf-avoid-item">
        <div class="vpf-avoid-head">
          <span>
            <span style="cursor:pointer;text-decoration:underline;" onclick="openStockAnalysis('${esc(av.ticker)}','${esc(av.name)}')">${esc(av.name)}</span>
            ${quickChartBtnHtml(av.ticker, av.name, true)}
            <span class="vpf-st-code" style="margin-left:4px;">${esc(av.ticker)}</span>
            <span style="font-size:11px;font-weight:600;color:var(--text-muted);margin-left:4px;">${esc(av.sector)}</span>
          </span>
          ${hasP ? `<span class="${chgCls}" style="font-size:12px;">${fmtNum(av.price)}원 (${fmtPct(av.change_pct)})</span>` : ''}
        </div>
        <div class="vpf-avoid-reason">${esc(av.reason)}</div>
      </div>
    `;
  }).join('');
}

// 가상 포트폴리오 이벤트 바인딩
if ($('vpfSearchInput')) $('vpfSearchInput').addEventListener('input', renderVirtualPortfolio);
if ($('vpfBadgeFilter')) $('vpfBadgeFilter').addEventListener('change', renderVirtualPortfolio);
if ($('vpfTrendFilter')) $('vpfTrendFilter').addEventListener('change', renderVirtualPortfolio);
window.vpfSetTrendFilter = function(val) {
  if ($('vpfTrendFilter')) {
    $('vpfTrendFilter').value = val;
    renderVirtualPortfolio();
  }
};
window.vpfToggleSchedule = function(boxId) {
  const body = document.getElementById(boxId);
  const btn = document.getElementById(boxId + '_btn');
  if (!body) return;
  const isClosed = body.style.display === 'none' || getComputedStyle(body).display === 'none';
  body.style.display = isClosed ? 'block' : 'none';
  if (btn) btn.textContent = isClosed ? '접기 ▲' : '표 펼치기 ▼';
};
if ($('btnVpfTrendScan')) {
  $('btnVpfTrendScan').addEventListener('click', async () => {
    const btn = $('btnVpfTrendScan');
    btn.disabled = true;
    btn.textContent = '⏳ 주봉 스캔 중...';
    toast('🚀 전체 섹터 종목의 주봉 4·13·26·52주 정배열 & 출발자리를 스캔 중입니다...');
    try {
      const res = await apiPost('/api/trend/scan', { notify_telegram: true });
      if (res && res.ok) {
        const s = res.summary || {};
        await loadVirtualPortfolio();
        toast(
          `✅ 주봉 스캔 완료 (${res.total_scanned}종목): 출발자리 ${s.launch || 0} · 정배열초기 ${s.early_aligned || 0} · 임박 ${s.imminent || 0}` +
          (res.telegram_sent_count ? ` · 텔레그램 ${res.telegram_sent_count}건 발송` : '')
        );
      } else {
        toast('❌ 스캔 실패: ' + ((res && res.error) || '오류'));
      }
    } catch (e) {
      toast('❌ 스캔 오류: ' + e.message);
    }
    btn.disabled = false;
    btn.textContent = '🚀 주봉 출발자리 스캔';
  });
}
if ($('btnVpfKairosHelp')) {
  $('btnVpfKairosHelp').addEventListener('click', () => {
    $('vpfKairosGuide').classList.toggle('hidden');
  });
}
if ($('btnVpfCopyAll')) {
  $('btnVpfCopyAll').addEventListener('click', () => {
    if (!VIRTUAL_PF) return;
    const codes = [];
    const seen = new Set();
    (VIRTUAL_PF.sectors || []).forEach((s) => (s.stocks || []).forEach((st) => {
      if (!seen.has(st.ticker)) { seen.add(st.ticker); codes.push(st.ticker); }
    }));
    vpfCopyCodes(codes, '전체 포트폴리오');
  });
}

/* ==========================================================================
   김동호 스타일 — 오늘의 주도 섹터 (1:1 리포트 렌더러)
   ========================================================================== */
let DAILY_SECTORS = null;
let DS_CAL_OPEN = false;
let DS_CAL_YEAR = new Date().getFullYear();
let DS_CAL_MONTH = new Date().getMonth() + 1;

async function loadDailySectors(dateStr = '') {
  const root = $('dailySectorsRoot');
  if (!root) return;
  try {
    const qs = dateStr ? `?date=${encodeURIComponent(dateStr)}` : '';
    DAILY_SECTORS = await apiGet(`/api/daily-sectors${qs}`);
    if (DAILY_SECTORS && DAILY_SECTORS.date) {
      const [y, m] = DAILY_SECTORS.date.split('-').map(Number);
      if (y && m) { DS_CAL_YEAR = y; DS_CAL_MONTH = m; }
    }
    renderDailySectors();
  } catch (e) {
    root.innerHTML = `<div class="kdh-ds-loading">오늘의 주도 섹터를 불러오지 못했습니다: ${esc(e.message)}</div>`;
  }
}

function _buildDsCalendarHtml(dates, selectedDate) {
  const dateSet = new Set(dates || []);
  const firstDow = new Date(DS_CAL_YEAR, DS_CAL_MONTH - 1, 1).getDay();
  const lastDay = new Date(DS_CAL_YEAR, DS_CAL_MONTH, 0).getDate();
  const dows = ['일', '월', '화', '수', '목', '금', '토'];
  let cells = dows.map((d, i) =>
    `<div class="kdh-ds-cal-dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</div>`
  ).join('');
  for (let i = 0; i < firstDow; i++) {
    cells += `<div class="kdh-ds-cal-cell empty"></div>`;
  }
  for (let day = 1; day <= lastDay; day++) {
    const dt = `${DS_CAL_YEAR}-${String(DS_CAL_MONTH).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const has = dateSet.has(dt);
    const sel = dt === selectedDate;
    const cls = `kdh-ds-cal-cell${has ? ' has-data' : ''}${sel ? ' is-selected' : ''}`;
    cells += has
      ? `<button type="button" class="${cls}" data-ds-date="${dt}" title="${dt} 주도 섹터 보기"><span>${day}</span><span class="kdh-ds-cal-dot"></span></button>`
      : `<div class="${cls}"><span>${day}</span></div>`;
  }
  return `
    <div id="dsCalPanel" class="kdh-ds-cal-panel ${DS_CAL_OPEN ? '' : 'hidden'}">
      <div class="kdh-ds-cal-head">
        <button type="button" class="kdh-ds-nav-btn" id="dsCalPrevMonth">◀ 이전달</button>
        <div class="kdh-ds-cal-month">${DS_CAL_YEAR}년 ${DS_CAL_MONTH}월</div>
        <button type="button" class="kdh-ds-nav-btn" id="dsCalNextMonth">다음달 ▶</button>
      </div>
      <div class="kdh-ds-cal-grid">${cells}</div>
      <div class="kdh-ds-cal-foot">
        <span>🟢 표시된 날짜 클릭 시 해당 일자의 주도 섹터 리포트로 이동 (총 ${dateSet.size}일 저장됨)</span>
        <span>평일 14:45 · 15:40 · 17:20 자동 누적</span>
      </div>
    </div>
  `;
}

async function refreshDailySectors(stage = 'close') {
  if (STATIC_MODE) {
    toast('모바일 정적 모드에서는 실시간 갱신이 지원되지 않습니다.');
    return;
  }
  const btn = $('btnDsRefresh');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 집계 중...'; }
  try {
    toast('네이버 증권 상승률 상위 200종목·업종·테마 집계 중...');
    const res = await apiPost('/api/daily-sectors/refresh', { stage, use_ai: true });
    if (res && res.ok) {
      DAILY_SECTORS = res;
      renderDailySectors();
      toast(`✅ ${res.date_display} 주도 섹터 갱신 완료!`);
    } else {
      toast('갱신 실패: ' + ((res && res.error) || '알 수 없는 오류'));
    }
  } catch (e) {
    toast('갱신 실패: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔄 지금 갱신'; }
  }
}

function _dsRankBadgeHtml(sec) {
  const rc = sec.rank_change || 'new';
  const lbl = sec.rank_change_label || '신규';
  if (rc === 'up') return `<span class="kdh-ds-badge-up">${esc(lbl)}</span>`;
  if (rc === 'down') return `<span class="kdh-ds-badge-down">${esc(lbl)}</span>`;
  return `<span class="kdh-ds-badge-new">${esc(lbl)}</span>`;
}

function _dsScrollTo(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderDailySectors() {
  const root = $('dailySectorsRoot');
  if (!root) return;
  const d = DAILY_SECTORS;
  if (!d || !d.ok) {
    root.innerHTML = `
      <div class="kdh-ds-loading">
        <p>${esc((d && d.error) || '아직 생성된 오늘의 주도 섹터 데이터가 없습니다.')}</p>
        ${STATIC_MODE ? '' : '<button class="kdh-ds-btn" id="btnDsRefresh">🔄 지금 바로 집계하기</button>'}
      </div>`;
    if ($('btnDsRefresh')) $('btnDsRefresh').addEventListener('click', () => refreshDailySectors('close'));
    return;
  }

  const top3 = d.top3 || [];
  const sectors = (d.sectors || []).slice(0, 8);
  const maxAvg = Math.max(...sectors.map((s) => Number(s.avg_rate || 0)), 1);
  const kospi = (d.indices && d.indices.KOSPI) || {};
  const kosdaq = (d.indices && d.indices.KOSDAQ) || {};
  const uni = d.universe || { total: 200, kosdaq: 0, kospi: 0 };
  const nl = d.new_listing || { stocks: [], count: 0, avg_rate: 0, analysis: {} };
  const dates = d.dates || (d.date ? [d.date] : []);
  const curIdx = dates.indexOf(d.date);
  const olderDate = curIdx >= 0 && curIdx + 1 < dates.length ? dates[curIdx + 1] : '';
  const newerDate = curIdx > 0 ? dates[curIdx - 1] : '';

  const coverCardsHtml = top3.map((sec, idx) => {
    const an = sec.analysis || {};
    const pctW = Math.max(15, Math.min(100, Math.round((Number(sec.avg_rate || 0) / maxAvg) * 100)));
    const miniRows = (sec.stocks || []).slice(0, 3).map((st) => `
      <div class="kdh-ds-mini-row" onclick="openStockAnalysis('${esc(st.code)}','${esc(st.name)}')">
        <div class="kdh-ds-mini-name">
          ${esc(st.name)}${quickChartBtnHtml(st.code, st.name, true)}${st.kdh_mentioned ? `<span class="kdh-ds-kdh-pill">${st.kdh_today ? '🔥오늘방송' : '🔥김동호'}</span>` : ''}
        </div>
        <div class="kdh-ds-mini-right">
          <div class="kdh-ds-rate-red">+${Number(st.change_rate || 0).toFixed(2)}%${st.is_upper_limit ? '<span class="kdh-ds-upper-pill">상한가</span>' : ''}</div>
          <div class="kdh-ds-tv-sub">거래대금 ${fmtNum(st.trading_value_eok)}억</div>
        </div>
      </div>
    `).join('');

    return `
      <div class="kdh-ds-cover-card">
        <div>
          <div class="kdh-ds-card-head">
            <span class="kdh-ds-rank-lbl">${idx + 1}위</span>
            <span class="kdh-ds-sec-name">${esc(sec.name)}${sec.source === 'going' ? '<span class="kdh-ds-going-pill" title="요약하는 고잉(@one_going) 누적 섹터지도 1순위 분류">📡고잉</span>' : ''}</span>
            ${_dsRankBadgeHtml(sec)}
          </div>
          <div class="kdh-ds-catalyst">${esc(an.short_catalyst || '')}</div>
          <div class="kdh-ds-avg-row">
            <span class="kdh-ds-avg-val">+${Number(sec.avg_rate || 0).toFixed(2)}%</span>
            <span class="kdh-ds-avg-sub">평균 · ${sec.count}종목</span>
          </div>
          <div class="kdh-ds-mini-list">${miniRows}</div>
        </div>
        <div class="kdh-ds-gauge-track"><div class="kdh-ds-gauge-fill" style="width:${pctW}%"></div></div>
      </div>
    `;
  }).join('');

  const barRowsHtml = sectors.map((sec, idx) => {
    const pctW = Math.max(12, Math.min(100, Math.round((Number(sec.avg_rate || 0) / maxAvg) * 100)));
    const isTop3 = idx < 3;
    return `
      <div class="kdh-ds-bar-row ${isTop3 ? 'is-top3' : ''}">
        <div class="kdh-ds-bar-rank">${sec.rank}</div>
        <div class="kdh-ds-bar-name" title="${esc(sec.name)}">${esc(sec.name)}${sec.source === 'going' ? '<span class="kdh-ds-going-pill">📡고잉</span>' : ''} ${_dsRankBadgeHtml(sec)}</div>
        <div class="kdh-ds-bar-track"><div class="kdh-ds-bar-fill" style="width:${pctW}%"></div></div>
        <div class="kdh-ds-bar-pct ${isTop3 ? 'kdh-ds-pos' : ''}">+${Number(sec.avg_rate || 0).toFixed(2)}%</div>
        <div class="kdh-ds-bar-cnt">${sec.count}종목</div>
      </div>
    `;
  }).join('');

  const deepSectionsHtml = top3.map((sec, idx) => {
    const an = sec.analysis || {};
    const driversHtml = (an.drivers || []).map((dr) => `
      <div class="kdh-ds-accent-card">
        <div class="kdh-ds-accent-lbl">${esc(dr.label)}</div>
        <div class="kdh-ds-accent-txt">${esc(dr.text)}</div>
      </div>
    `).join('');
    const pts = an.stock_points || {};
    const stockRowsHtml = (sec.stocks || []).slice(0, 6).map((st) => `
      <tr class="clickable" onclick="openStockAnalysis('${esc(st.code)}','${esc(st.name)}')">
        <td><strong>${esc(st.name)}</strong>${quickChartBtnHtml(st.code, st.name, true)}${st.kdh_mentioned ? `<span class="kdh-ds-kdh-pill">${st.kdh_today ? '🔥오늘' : '🔥동호'}</span>` : ''}</td>
        <td class="kdh-ds-rate-red">+${Number(st.change_rate || 0).toFixed(2)}%${st.is_upper_limit ? '<span class="kdh-ds-upper-pill">상한가</span>' : ''}</td>
        <td><strong>${fmtNum(st.trading_value_eok)}억</strong></td>
        <td style="color:var(--ds-muted);">${esc(pts[st.name] || (st.is_upper_limit ? '상한가' : ''))}</td>
      </tr>
    `).join('');
    const outlookHtml = (an.outlook || []).map((o) => `<li>${esc(o)}</li>`).join('');
    const stratHtml = (an.strategy || []).map((st) => `
      <div class="kdh-ds-accent-card">
        <div class="kdh-ds-accent-lbl">${esc(st.label)}</div>
        <div class="kdh-ds-accent-txt">${esc(st.text)}</div>
      </div>
    `).join('');
    const mergedNote = (sec.merged_groups && sec.merged_groups.length)
      ? `<div style="font-size:11.5px;color:var(--ds-muted);margin-top:8px;">함께 묶인 그룹: ${esc(sec.merged_groups.join(', '))}</div>`
      : '';

    return `
      <section class="kdh-ds-section" id="ds-sec-${idx + 1}">
        <div class="kdh-ds-eyebrow">${idx + 1}위 · ${esc(sec.name)} +${Number(sec.avg_rate || 0).toFixed(2)}% · ${sec.count}종목 ${_dsRankBadgeHtml(sec)}</div>
        <h2 class="kdh-ds-h2">${esc(an.headline || sec.name + ' 강세')}</h2>

        <div class="kdh-ds-deep-grid">
          <div>
            <h3 class="kdh-ds-subhead">상승요인</h3>
            <div class="kdh-ds-accent-cards">${driversHtml}</div>
          </div>
          <div>
            <h3 class="kdh-ds-subhead">특징종목</h3>
            <table class="kdh-ds-table">
              <thead><tr><th>종목</th><th>상승률</th><th>거래대금</th><th>포인트</th></tr></thead>
              <tbody>${stockRowsHtml}</tbody>
            </table>
            ${mergedNote}
          </div>
        </div>

        <div class="kdh-ds-deep-grid" style="margin-bottom:0;">
          <div>
            <h3 class="kdh-ds-subhead">향후전망</h3>
            <ul class="kdh-ds-outlook-list">${outlookHtml}</ul>
          </div>
          <div>
            <h3 class="kdh-ds-subhead">투자전략</h3>
            <div class="kdh-ds-accent-cards">${stratHtml}</div>
          </div>
        </div>

        ${an.sources ? `<div class="kdh-ds-sources">${esc(an.sources)}</div>` : ''}
      </section>
    `;
  }).join('');

  const _dsPokaraPill = (st) => {
    const pk = st && st.pokara;
    if (!pk) return '';
    const bg = pk.code === 'double_consensus' ? '#dcfce7;color:#166534;border:1px solid #86efac'
      : (pk.code === 'conflict' ? '#fee2e2;color:#b91c1c;border:1px solid #fca5a5' : '#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe');
    return `<span style="display:inline-block;margin-left:5px;padding:1px 6px;border-radius:999px;font-size:10.5px;font-weight:700;background:${bg};" title="${esc(pk.reason || pk.latest_title || '')}">${esc(pk.label)}</span>`;
  };

  const _dsGoingPill = (st) => {
    const g = st && st.going;
    if (!g) return '';
    return `<span class="kdh-ds-going-pill" title="요약하는 고잉(${esc(g.date || '')}) · ${esc(g.sector || '')} ${esc(g.note || '')}">📡고잉</span>`;
  };

  const powerRowsHtml = (d.power_stocks || []).map((st) => `
    <tr class="clickable" onclick="openStockAnalysis('${esc(st.code)}','${esc(st.name)}')">
      <td>
        <strong>${esc(st.name)}</strong>${kairosMiniBtnHtml(st.code, st.name)}${st.kdh_mentioned ? '<span class="kdh-ds-kdh-pill">🔥동호</span>' : ''}${_dsPokaraPill(st)}${_dsGoingPill(st)}
        ${STATIC_MODE ? '' : `<button type="button" title="이 종목 섹터 수동 지정" style="margin-left:5px;padding:1px 5px;font-size:10.5px;border:1px solid #cbd5e1;background:#ffffff;border-radius:5px;cursor:pointer;color:#475569;" onclick="event.stopPropagation();openManualSectorModal('${esc(st.name)}','${esc(st.code)}')">🏷️</button>`}
      </td>
      <td class="kdh-ds-rate-red">${st.is_upper_limit ? '상한가 ' : ''}+${Number(st.change_rate || 0).toFixed(2)}%</td>
      <td><strong>${fmtNum(st.trading_value_eok)}억</strong></td>
      <td style="color:var(--ds-muted);">${esc(st.theme_hint || '')}</td>
    </tr>
  `).join('');

  // 요약하는 고잉(@one_going) 섹터·그림표 통합 섹션 HTML
  const gb = d.going_brief || {};
  const gbMarket = gb.latest_market_brief || null;
  const gbBoard = gb.sector_board || [];
  const gbCharts = gb.chart_gallery || [];
  const gbScheds = gb.schedules || [];
  const goingSectionHtml = (gb && (gbMarket || gbBoard.length || gbCharts.length)) ? `
    <section class="kdh-ds-section" id="ds-sec-going">
      <div class="going-head-bar">
        <div>
          <div class="kdh-ds-eyebrow">요약하는 고잉 (${esc(gb.channel || '@one_going')}) · ${esc((gb.updated_at || '').replace('T', ' ').slice(0, 16))} · ${esc(gb.ai_engine || 'rule_based')}</div>
          <h2 class="kdh-ds-h2" style="margin-bottom:0;">📡 고잉 실시간 섹터 & 그림표 브리핑</h2>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <a href="${esc(gb.channel_url || 'https://t.me/s/one_going')}" target="_blank" class="kdh-ds-btn" style="text-decoration:none;background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;">텔레그램 채널 ↗</a>
          ${STATIC_MODE ? '' : '<button type="button" class="kdh-ds-btn" id="btnDsGoingRefresh">🔄 고잉 AI 비전 최신화</button>'}
        </div>
      </div>

      ${gbMarket ? `
      <div class="going-brief-card">
        <div class="going-brief-head">
          <div class="going-brief-title">${esc(gbMarket.headline || '최신 국장 요약')}</div>
          <div style="display:flex;gap:8px;align-items:center;font-size:11.5px;color:#64748b;">
            <span>${esc(gbMarket.datetime || gbMarket.date || '')}</span>
            <a href="${esc(gbMarket.url || 'https://t.me/s/one_going')}" target="_blank" style="color:#2563eb;font-weight:700;">원문 ↗</a>
          </div>
        </div>
        ${(gbMarket.market_points && gbMarket.market_points.length)
          ? `<ul class="going-brief-points">${gbMarket.market_points.map((pt) => `<li>${esc(pt)}</li>`).join('')}</ul>`
          : `<div style="font-size:12.5px;color:#334155;line-height:1.6;">${esc(gbMarket.summary || '')}</div>`
        }
        ${gbScheds.length ? `
          <div class="going-sched-strip">
            ${gbScheds.map((sc) => `<span class="going-sched-pill">📅 <strong>${esc(sc.date)}</strong> ${esc(sc.event)}</span>`).join('')}
          </div>
        ` : ''}
      </div>
      ` : ''}

      ${gbBoard.length ? `
      <h3 class="kdh-ds-subhead" style="margin-bottom:8px;">고잉 포착 주도·관심 섹터 (${gbBoard.length})</h3>
      <div class="going-sec-grid">
        ${gbBoard.slice(0, 8).map((sec) => {
          const sentCls = 'is-' + esc(sec.sentiment || 'neutral');
          const firstPost = (sec.source_posts || [])[0];
          return `
            <div class="going-sec-card">
              <div class="going-sec-top">
                <span class="going-sec-name">${esc(sec.name)}</span>
                <span class="going-sent-pill ${sentCls}">${esc(sec.sentiment_label || '관찰')} · ${esc((sec.latest_date || '').slice(5))}</span>
              </div>
              <div class="going-sec-issue">${esc(sec.latest_issue || '')}</div>
              ${(sec.stocks && sec.stocks.length) ? `
                <div class="going-stock-chips">
                  ${sec.stocks.slice(0, 8).map((st) => `<span class="going-stock-chip" title="${esc(st.note || '')}" onclick="quickOpenByName('${esc(st.name)}')">${st.role === 'leader' ? '👑 ' : ''}${esc(st.name)}</span>`).join('')}
                </div>
              ` : '<div style="font-size:11px;color:#94a3b8;">첨부 그림표 참고 (Gemini 키 설정 시 이미지 내 종목 자동 추출)</div>'}
              ${firstPost ? `<div style="margin-top:auto;padding-top:4px;font-size:11px;display:flex;justify-content:space-between;"><span style="color:#64748b;">언급 ${sec.mention_count}회</span><a href="${esc(firstPost.url)}" target="_blank" style="color:#2563eb;">고잉 글 ↗</a></div>` : ''}
            </div>
          `;
        }).join('')}
      </div>
      ` : ''}

      ${gbCharts.length ? `
      <h3 class="kdh-ds-subhead" style="margin-bottom:8px;">고잉 최신 섹터 그림표 갤러리 (클릭하여 확대)</h3>
      <div class="going-chart-grid">
        ${gbCharts.map((ch) => {
          const safeT = esc(ch.headline || '고잉 그림표').replace(/'/g, '&#39;');
          const safeD = esc(ch.summary || '').replace(/'/g, '&#39;');
          const safeU = esc(ch.url || 'https://t.me/s/one_going').replace(/'/g, '&#39;');
          return `
            <div class="going-chart-card" onclick="openGoingImageModal('${esc(ch.image)}','${safeT}','${safeD}','${safeU}')">
              <img class="going-chart-thumb" src="${esc(ch.image)}" alt="${esc(ch.headline || '고잉 그림표')}" loading="lazy" />
              <div class="going-chart-cap">
                <div class="going-chart-date">${esc(ch.date || '')}${ch.sectors && ch.sectors.length ? ' · ' + esc(ch.sectors.slice(0, 2).join(', ')) : ''}</div>
                <div class="going-chart-title">${esc(ch.headline || '(그림표)')}</div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
      ` : ''}
    </section>
  ` : '';

  const sourceNewsHtml = (d.source_news || []).length
    ? `<ul style="margin:12px 0 0 18px;padding:0;font-size:12px;color:var(--ds-muted);display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:4px 16px;">${
        (d.source_news || []).map((n) => `<li><strong>${esc(n.office || '뉴스')}</strong> — ${esc(n.title)}${n.mmdd ? ` (${esc(n.mmdd)})` : ''}</li>`).join('')
      }</ul>`
    : '';

  const nlRowsHtml = (nl.stocks || []).slice(0, 10).map((st) => `
    <tr class="clickable" onclick="openStockAnalysis('${esc(st.code)}','${esc(st.name)}')">
      <td><strong>${esc(st.name)}</strong>${kairosMiniBtnHtml(st.code, st.name)}${st.kdh_mentioned ? '<span class="kdh-ds-kdh-pill">🔥동호</span>' : ''}${_dsPokaraPill(st)}</td>
      <td style="color:var(--ds-muted);">${esc(st.listing_mmdd || '-')}</td>
      <td class="kdh-ds-rate-red">+${Number(st.change_rate || 0).toFixed(2)}%</td>
      <td><strong>${fmtNum(st.trading_value_eok)}억</strong></td>
      <td style="color:var(--ds-muted);">${esc(st.theme_hint || '')}</td>
    </tr>
  `).join('');

  const criteriaHtml = (d.criteria || []).map((c) => `
    <div class="kdh-ds-accent-card">
      <div class="kdh-ds-accent-lbl">${esc(c.num)}</div>
      <div class="kdh-ds-accent-txt">${esc(c.text)}</div>
    </div>
  `).join('');

  root.innerHTML = `
    <div class="kdh-ds-topbar">
      <div class="kdh-ds-title-row">
        <div class="kdh-ds-title-bar"></div>
        <h1 class="kdh-ds-title">오늘의 주도 섹터</h1>
      </div>
      <div class="kdh-ds-meta-ctrl">
        <span class="kdh-ds-date-text">${esc(d.date_display || '')}</span>
        <div class="kdh-ds-date-nav">
          <button type="button" class="kdh-ds-nav-btn" id="btnDsOlder" ${olderDate ? '' : 'disabled'} title="이전 저장일">◀</button>
          <button type="button" class="kdh-ds-nav-btn" id="btnDsCalToggle" title="날짜별 주도 섹터 달력 열기/닫기">📅 ${esc(d.date || '달력')}</button>
          <button type="button" class="kdh-ds-nav-btn" id="btnDsNewer" ${newerDate ? '' : 'disabled'} title="다음 저장일">▶</button>
        </div>
        ${STATIC_MODE ? '' : `
          <select id="dsStageSelect" class="kdh-ds-select">
            <option value="intraday" ${d.stage === 'intraday' ? 'selected' : ''}>장중 (14:45)</option>
            <option value="close" ${d.stage === 'close' ? 'selected' : ''}>종가확정 (15:40)</option>
            <option value="post_broadcast" ${d.stage === 'post_broadcast' ? 'selected' : ''}>녹취록 반영 (17:20+)</option>
          </select>
          <button class="kdh-ds-btn" id="btnDsManualSector" style="background:#ffffff;color:#0f172a;border:1px solid #cbd5e1;" title="종목을 원하는 고잉 섹터로 수동 지정">🏷️ 수동 섹터 지정</button>
          <button class="kdh-ds-btn" id="btnDsRefresh">🔄 지금 갱신</button>
        `}
      </div>
    </div>

    ${_buildDsCalendarHtml(dates, d.date)}

    <div class="kdh-ds-top3-grid">${coverCardsHtml}</div>
    <div class="kdh-ds-cover-foot">
      <span>코스피·코스닥 상승률 상위 200개 종목에서 추출 (우선주·스팩·ETF·ETN·2,000원 이하 제외)${d.prev_snapshot_label ? ` · 순위 변화는 ${esc(d.prev_snapshot_label)} 대비` : ''}</span>
      <strong>김동호 추종 관제실 (013)</strong>
    </div>

    <nav class="kdh-ds-subnav">
      ${goingSectionHtml ? '<a onclick="_dsScrollTo(\'ds-sec-going\')">📡 고잉 요약</a>' : ''}
      <a onclick="_dsScrollTo('ds-sec-power')">💰 핵심 급등주</a>
      <a onclick="_dsScrollTo('ds-sec-market')">시장·순위</a>
      ${top3.map((sec, idx) => `<a onclick="_dsScrollTo('ds-sec-${idx + 1}')">${idx + 1}위 ${esc(sec.name)}</a>`).join('')}
      <a onclick="_dsScrollTo('ds-sec-new')">신규상장</a>
      <a onclick="_dsScrollTo('ds-sec-criteria')">선정 기준</a>
    </nav>

    ${goingSectionHtml}

    ${powerRowsHtml ? `
    <section class="kdh-ds-section" id="ds-sec-power">
      <div class="kdh-ds-eyebrow">거래대금 × 상승률 핵심 주도주 · 상위 ${(d.power_stocks || []).length}종목</div>
      <h2 class="kdh-ds-h2">💰 돈이 몰린 핵심 급등주</h2>
      <div style="overflow-x:auto;">
        <table class="kdh-ds-table">
          <thead><tr><th>종목</th><th>상승률</th><th>거래대금</th><th>대표 테마</th></tr></thead>
          <tbody>${powerRowsHtml}</tbody>
        </table>
      </div>
      <div style="font-size:11.5px;color:var(--ds-muted);margin-top:8px;">상승률 상위 200종목 중 상승률 +7% 이상 · 거래대금 200억 이상(부족 시 +5%·100억↑) 대형 수급주 우선 집계</div>
    </section>
    ` : ''}

    <section class="kdh-ds-section" id="ds-sec-market">
      <h2 class="kdh-ds-h2">${esc(d.market_headline || '오늘의 주도 섹터 순위')}</h2>
      <div class="kdh-ds-index-strip">
        <div class="kdh-ds-index-box">
          <div class="kdh-ds-index-lbl">코스피</div>
          <div class="kdh-ds-index-val">
            ${esc(kospi.close_fmt || '-')}
            <span class="kdh-ds-index-chg ${Number(kospi.change_rate || 0) >= 0 ? 'kdh-ds-pos' : 'kdh-ds-neg'}">
              ${Number(kospi.change_rate || 0) >= 0 ? '+' : ''}${Number(kospi.change_rate || 0).toFixed(2)}%
            </span>
          </div>
        </div>
        <div class="kdh-ds-index-box">
          <div class="kdh-ds-index-lbl">코스닥</div>
          <div class="kdh-ds-index-val">
            ${esc(kosdaq.close_fmt || '-')}
            <span class="kdh-ds-index-chg ${Number(kosdaq.change_rate || 0) >= 0 ? 'kdh-ds-pos' : 'kdh-ds-neg'}">
              ${Number(kosdaq.change_rate || 0) >= 0 ? '+' : ''}${Number(kosdaq.change_rate || 0).toFixed(2)}%
            </span>
          </div>
        </div>
        <div class="kdh-ds-index-box">
          <div class="kdh-ds-index-lbl">분석 대상 ${uni.total}종목</div>
          <div class="kdh-ds-index-val">
            코스닥 ${uni.kosdaq} <span style="font-size:14px;font-weight:700;color:var(--ds-muted);">· 코스피 ${uni.kospi}</span>
          </div>
        </div>
      </div>
      <div class="kdh-ds-bar-list">${barRowsHtml}</div>
      <div class="kdh-ds-commentary">${esc(d.market_commentary || '')}</div>
    </section>

    ${deepSectionsHtml}

    <section class="kdh-ds-section" id="ds-sec-new">
      <div class="kdh-ds-eyebrow">추가 테마 · 신규상장 6개월 미만 +${Number(nl.avg_rate || 0).toFixed(2)}% · ${nl.count}종목${nl.rank ? ` · 전체 ${nl.rank}위` : ''}</div>
      <h2 class="kdh-ds-h2">새내기주 흐름</h2>
      <div class="kdh-ds-deep-grid" style="margin-bottom:0;">
        <div>
          <table class="kdh-ds-table">
            <thead><tr><th>종목</th><th>상장일</th><th>상승률</th><th>거래대금</th><th>테마</th></tr></thead>
            <tbody>${nlRowsHtml || '<tr><td colspan="5" style="color:var(--ds-muted);">해당 종목 없음</td></tr>'}</tbody>
          </table>
          <div style="font-size:11.5px;color:var(--ds-muted);margin-top:8px;">상장일은 일별 시세 첫 거래일 기준</div>
        </div>
        <div class="kdh-ds-accent-cards">
          <div class="kdh-ds-accent-card">
            <div class="kdh-ds-accent-lbl">읽는 법</div>
            <div class="kdh-ds-accent-txt">${esc((nl.analysis && nl.analysis.how_to_read) || '')}</div>
          </div>
          <div class="kdh-ds-accent-card">
            <div class="kdh-ds-accent-lbl">전략</div>
            <div class="kdh-ds-accent-txt">${esc((nl.analysis && nl.analysis.strategy) || '')}</div>
          </div>
        </div>
      </div>
    </section>

    <section class="kdh-ds-section" id="ds-sec-criteria" style="margin-bottom:0;">
      <div class="kdh-ds-eyebrow">선정 기준 · 출처</div>
      <h2 class="kdh-ds-h2">이렇게 골랐습니다</h2>
      <div class="kdh-ds-criteria-grid">${criteriaHtml}</div>
      ${sourceNewsHtml}
    </section>
  `;

  if ($('btnDsCalToggle')) {
    $('btnDsCalToggle').addEventListener('click', () => {
      DS_CAL_OPEN = !DS_CAL_OPEN;
      renderDailySectors();
    });
  }
  if ($('btnDsOlder') && olderDate) {
    $('btnDsOlder').addEventListener('click', () => loadDailySectors(olderDate));
  }
  if ($('btnDsNewer') && newerDate) {
    $('btnDsNewer').addEventListener('click', () => loadDailySectors(newerDate));
  }
  if ($('dsCalPrevMonth')) {
    $('dsCalPrevMonth').addEventListener('click', () => {
      DS_CAL_MONTH -= 1;
      if (DS_CAL_MONTH < 1) { DS_CAL_MONTH = 12; DS_CAL_YEAR -= 1; }
      renderDailySectors();
    });
  }
  if ($('dsCalNextMonth')) {
    $('dsCalNextMonth').addEventListener('click', () => {
      DS_CAL_MONTH += 1;
      if (DS_CAL_MONTH > 12) { DS_CAL_MONTH = 1; DS_CAL_YEAR += 1; }
      renderDailySectors();
    });
  }
  root.querySelectorAll('[data-ds-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      DS_CAL_OPEN = false;
      loadDailySectors(btn.getAttribute('data-ds-date'));
    });
  });
  if ($('btnDsRefresh')) {
    $('btnDsRefresh').addEventListener('click', () => {
      const stg = ($('dsStageSelect') && $('dsStageSelect').value) || 'close';
      refreshDailySectors(stg);
    });
  }
  if ($('btnDsManualSector')) {
    $('btnDsManualSector').addEventListener('click', () => openManualSectorModal());
  }
  if ($('btnDsGoingRefresh')) {
    $('btnDsGoingRefresh').addEventListener('click', () => refreshGoingSectors($('btnDsGoingRefresh')));
  }
}

/* ── 포카라추적기 버튼 링크 자동 적응 (NAS/Tailscale -> :8090, GitHub Pages LTE -> 네이버 포카라) ── */
(function setupPokaraButtonLink() {
  const a = $('btnOpenPokaraApp');
  if (!a) return;
  const host = (window.location.hostname || '').toLowerCase();
  if (host.endsWith('github.io')) {
    a.href = 'https://contents.premium.naver.com/pokara/pokara61';
    a.title = '모바일(LTE/5G)에서는 네이버 프리미엄 포카라 채널로 바로 이동합니다';
  } else if (host && host !== 'localhost' && host !== '127.0.0.1') {
    a.href = `http://${host}:8090`;
  }
})();

/* ── 원클릭 더블 컨센서스 / 관점 충돌 토글 버튼 ── */
if ($('btnQuickDoubleConsensus')) {
  $('btnQuickDoubleConsensus').addEventListener('click', () => {
    const sel = $('actionFilter');
    if (!sel) return;
    sel.value = (sel.value === 'pokara_double') ? '' : 'pokara_double';
    renderStocksTable();
  });
}
if ($('btnQuickConflict')) {
  $('btnQuickConflict').addEventListener('click', () => {
    const sel = $('actionFilter');
    if (!sel) return;
    sel.value = (sel.value === 'pokara_conflict') ? '' : 'pokara_conflict';
    renderStocksTable();
  });
}

/* ── NAS 자동녹취 버튼 & 포카라 딥링크(?stock=종목명) ── */
if ($('btnNasTranscribe')) {
  $('btnNasTranscribe').addEventListener('click', async () => {
    const btn = $('btnNasTranscribe');
    btn.disabled = true;
    btn.textContent = '🎙️ NAS 감지 중...';
    try {
      const res = await apiPost('/api/nas/transcribe', {});
      alert(res.message || res.error || 'NAS 무손실 녹취록 자동 감지를 시작했습니다.');
    } catch (e) {
      alert('NAS 자동녹취 요청 실패: ' + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '🎙️ NAS 자동녹취';
    }
  });
}

(function checkDeepLinkStock() {
  try {
    const params = new URLSearchParams(window.location.search);
    const st = (params.get('stock') || '').trim();
    if (st) {
      setTimeout(() => {
        if (typeof openStockDrawer === 'function') openStockDrawer(st);
      }, 900);
    }
  } catch (_) {}
})();

init();


/* ── 가상 김동호 포트폴리오 종목 추가 / 삭제 ── */
window.openVpfAddModal = function(sectorSlug = '') {
  if (STATIC_MODE) {
    toast('가상 포트폴리오 종목 추가는 PC/NAS 서버에서 사용할 수 있습니다.');
    return;
  }
  const sectors = (VIRTUAL_PF && VIRTUAL_PF.sectors) || [];
  const sel = $('vpfAddSector');
  if (sel) {
    sel.innerHTML = sectors.map((s) => `<option value="${esc(s.slug)}">${s.icon || ''} ${esc(s.id)}. ${esc(s.sector)}</option>`).join('');
    if (sectorSlug) sel.value = sectorSlug;
  }
  if ($('vpfAddName')) $('vpfAddName').value = '';
  if ($('vpfAddRole')) $('vpfAddRole').value = '관심 매수';
  if ($('vpfAddTarget')) $('vpfAddTarget').value = '';
  if ($('vpfAddDesc')) $('vpfAddDesc').value = '';
  openModal('vpfAddModalBackdrop');
  setTimeout(() => $('vpfAddName')?.focus(), 50);
};

window.vpfRemoveStock = async function(sectorSlug, name, ticker) {
  if (!confirm(`'${name}' 종목을 가상 포트폴리오에서 삭제할까요?`)) return;
  const res = await apiPost('/api/virtual-portfolio/remove-stock', { sector_slug: sectorSlug, name, ticker });
  if (res && res.ok) {
    if (res.virtual_portfolio) { VIRTUAL_PF = res.virtual_portfolio; renderVirtualPortfolio(); }
    toast(`🗑️ ${name} 삭제 완료`);
  } else {
    toast('삭제 실패: ' + ((res && res.error) || '오류'));
  }
};

if ($('btnVpfAddSave')) {
  $('btnVpfAddSave').addEventListener('click', async () => {
    const btn = $('btnVpfAddSave');
    const sector_slug = $('vpfAddSector')?.value || '';
    const name = ($('vpfAddName')?.value || '').trim();
    const badge = $('vpfAddBadge')?.value || 'buy';
    const role = ($('vpfAddRole')?.value || '').trim() || '관심 매수';
    const target = ($('vpfAddTarget')?.value || '').trim();
    const desc = ($('vpfAddDesc')?.value || '').trim();
    if (!name) { toast('종목명을 입력해 주세요.'); return; }
    btn.disabled = true;
    btn.textContent = '⏳ 티커·시세 조회 및 추가 중...';
    try {
      const res = await apiPost('/api/virtual-portfolio/add-stock', { sector_slug, name, badge, role, target, desc });
      if (res && res.ok) {
        if (res.virtual_portfolio) { VIRTUAL_PF = res.virtual_portfolio; renderVirtualPortfolio(); }
        closeModal('vpfAddModalBackdrop');
        toast(`✅ ${name} (${res.added?.ticker || '자동매칭'}) 가상 포트폴리오 추가 완료!`);
      } else {
        toast('추가 실패: ' + ((res && res.error) || '오류'));
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '💾 포트폴리오에 추가';
    }
  });
}


/* ── 가상 김동호 포트폴리오 새 섹터 추가 ── */
if ($('btnOpenVpfAddSector')) {
  $('btnOpenVpfAddSector').addEventListener('click', () => {
    if (STATIC_MODE) { toast('새 섹터 추가는 PC/NAS 서버에서 사용할 수 있습니다.'); return; }
    if ($('vpfSecName')) $('vpfSecName').value = '';
    if ($('vpfSecIcon')) $('vpfSecIcon').value = '💳';
    if ($('vpfSecWeight')) $('vpfSecWeight').value = '5';
    if ($('vpfSecTiming')) $('vpfSecTiming').value = '';
    if ($('vpfSecThesis')) $('vpfSecThesis').value = '';
    if ($('vpfSecStocks')) $('vpfSecStocks').value = '';
    openModal('vpfAddSectorModalBackdrop');
    setTimeout(() => $('vpfSecName')?.focus(), 50);
  });
}

if ($('btnVpfAddSectorSave')) {
  $('btnVpfAddSectorSave').addEventListener('click', async () => {
    const btn = $('btnVpfAddSectorSave');
    const sector = ($('vpfSecName')?.value || '').trim();
    const icon = ($('vpfSecIcon')?.value || '💳').trim();
    const weight_pct = Number($('vpfSecWeight')?.value || 5);
    const timing = ($('vpfSecTiming')?.value || '').trim();
    const thesis = ($('vpfSecThesis')?.value || '').trim();
    const color = $('vpfSecColor')?.value || '#0ea5e9';
    const stocks_text = ($('vpfSecStocks')?.value || '').trim();
    if (!sector) { toast('섹터명을 입력해 주세요.'); return; }
    btn.disabled = true;
    btn.textContent = '⏳ 섹터 생성 및 시세 조회 중...';
    try {
      const res = await apiPost('/api/virtual-portfolio/add-sector', {
        sector, icon, weight_pct, timing, thesis, color, stocks_text,
      });
      if (res && res.ok) {
        if (res.virtual_portfolio) { VIRTUAL_PF = res.virtual_portfolio; renderVirtualPortfolio(); }
        closeModal('vpfAddSectorModalBackdrop');
        toast(`✅ '${sector}' 새 섹터 추가 완료! (${(res.sector?.stocks || []).length}종목 포함)`);
      } else {
        toast('섹터 추가 실패: ' + ((res && res.error) || '오류'));
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '💾 새 섹터 생성';
    }
  });
}

/* ── 가상 포트폴리오 종목 위치 이동(드래그 & 버튼) · 종목/섹터 방송 메모 ── */
function _todayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

window.vpfMoveStock = async function(sectorSlug, name, ticker, direction) {
  if (STATIC_MODE) { toast('위치 변경은 PC/NAS 서버에서 사용할 수 있습니다.'); return; }
  const res = await apiPost('/api/virtual-portfolio/reorder-stocks', {
    sector_slug: sectorSlug, name, ticker, direction,
  });
  if (res && res.ok) {
    if (res.virtual_portfolio) { VIRTUAL_PF = res.virtual_portfolio; renderVirtualPortfolio(); }
    const labelMap = { top: '맨 앞으로 이동', up: '앞으로 이동', down: '뒤로 이동', bottom: '맨 뒤로 이동' };
    toast(`✅ ${name} ${labelMap[direction] || '위치 변경'} 완료`);
  } else {
    toast('위치 변경 실패: ' + ((res && res.error) || '오류'));
  }
};

let _VPF_DRAG_SRC = null;
let _VPF_DRAG_KIND = '';

function _bindVpfDragAndDrop() {
  const cards = document.querySelectorAll('#vpfSectorsWrap .vpf-stock-card[draggable="true"]');
  cards.forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      e.stopPropagation();
      _VPF_DRAG_KIND = 'stock';
      _VPF_DRAG_SRC = card;
      card.classList.add('vpf-dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', card.dataset.ticker || card.dataset.name || ''); } catch (_) {}
    });
    card.addEventListener('dragend', (e) => {
      e.stopPropagation();
      card.classList.remove('vpf-dragging');
      document.querySelectorAll('#vpfSectorsWrap .vpf-drag-over').forEach((el) => el.classList.remove('vpf-drag-over'));
      _VPF_DRAG_SRC = null;
      _VPF_DRAG_KIND = '';
    });
    card.addEventListener('dragover', (e) => {
      if (_VPF_DRAG_KIND !== 'stock' || !_VPF_DRAG_SRC || _VPF_DRAG_SRC === card) return;
      if (_VPF_DRAG_SRC.dataset.sector !== card.dataset.sector) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      card.classList.add('vpf-drag-over');
    });
    card.addEventListener('dragleave', () => {
      card.classList.remove('vpf-drag-over');
    });
    card.addEventListener('drop', async (e) => {
      if (_VPF_DRAG_KIND !== 'stock' || !_VPF_DRAG_SRC || _VPF_DRAG_SRC === card) return;
      e.preventDefault();
      e.stopPropagation();
      card.classList.remove('vpf-drag-over');
      const sectorSlug = card.dataset.sector;
      if (_VPF_DRAG_SRC.dataset.sector !== sectorSlug) return;
      const grid = card.closest('.vpf-stock-grid');
      if (!grid) return;
      const allCards = Array.from(grid.querySelectorAll('.vpf-stock-card'));
      const srcIdx = allCards.indexOf(_VPF_DRAG_SRC);
      const dstIdx = allCards.indexOf(card);
      if (srcIdx < 0 || dstIdx < 0 || srcIdx === dstIdx) return;

      if (srcIdx < dstIdx) {
        grid.insertBefore(_VPF_DRAG_SRC, card.nextSibling);
      } else {
        grid.insertBefore(_VPF_DRAG_SRC, card);
      }
      const newOrder = Array.from(grid.querySelectorAll('.vpf-stock-card')).map((el) => ({
        ticker: el.dataset.ticker || '',
        name: el.dataset.name || '',
      }));
      const res = await apiPost('/api/virtual-portfolio/reorder-stocks', {
        sector_slug: sectorSlug,
        order: newOrder,
      });
      if (res && res.ok) {
        if (res.virtual_portfolio) { VIRTUAL_PF = res.virtual_portfolio; renderVirtualPortfolio(); }
        toast('✅ 종목 위치 순서가 저장되었습니다.');
      } else {
        renderVirtualPortfolio();
        toast('순서 저장 실패: ' + ((res && res.error) || '오류'));
      }
    });
  });
}

window.vpfMoveSector = async function(sectorSlug, direction) {
  if (STATIC_MODE) { toast('섹터 순서 변경은 PC/NAS 서버에서 사용할 수 있습니다.'); return; }
  const res = await apiPost('/api/virtual-portfolio/reorder-sectors', {
    sector_slug: sectorSlug, direction,
  });
  if (res && res.ok) {
    if (res.virtual_portfolio) { VIRTUAL_PF = res.virtual_portfolio; renderVirtualPortfolio(); }
    const labelMap = { top: '맨 위로 이동', up: '위로 이동', down: '아래로 이동', bottom: '맨 아래로 이동' };
    toast(`✅ 섹터 ${labelMap[direction] || '순서 변경'} 완료`);
  } else {
    toast('섹터 이동 실패: ' + ((res && res.error) || '오류'));
  }
};

function _bindVpfSectorDragAndDrop() {
  const wrap = $('vpfSectorsWrap');
  if (!wrap) return;
  const secs = wrap.querySelectorAll('.vpf-sector-card[draggable="true"]');
  secs.forEach((secEl) => {
    secEl.addEventListener('dragstart', (e) => {
      if (e.target && e.target.closest && e.target.closest('.vpf-stock-card')) return;
      _VPF_DRAG_KIND = 'sector';
      _VPF_DRAG_SRC = secEl;
      secEl.classList.add('vpf-sec-dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', secEl.dataset.sectorSlug || ''); } catch (_) {}
    });
    secEl.addEventListener('dragend', () => {
      secEl.classList.remove('vpf-sec-dragging');
      wrap.querySelectorAll('.vpf-sec-drag-over').forEach((el) => el.classList.remove('vpf-sec-drag-over'));
      if (_VPF_DRAG_KIND === 'sector') {
        _VPF_DRAG_SRC = null;
        _VPF_DRAG_KIND = '';
      }
    });
    secEl.addEventListener('dragover', (e) => {
      if (_VPF_DRAG_KIND !== 'sector' || !_VPF_DRAG_SRC || _VPF_DRAG_SRC === secEl) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      secEl.classList.add('vpf-sec-drag-over');
    });
    secEl.addEventListener('dragleave', () => {
      secEl.classList.remove('vpf-sec-drag-over');
    });
    secEl.addEventListener('drop', async (e) => {
      if (_VPF_DRAG_KIND !== 'sector' || !_VPF_DRAG_SRC || _VPF_DRAG_SRC === secEl) return;
      e.preventDefault();
      secEl.classList.remove('vpf-sec-drag-over');
      const allSecs = Array.from(wrap.querySelectorAll('.vpf-sector-card'));
      const srcIdx = allSecs.indexOf(_VPF_DRAG_SRC);
      const dstIdx = allSecs.indexOf(secEl);
      if (srcIdx < 0 || dstIdx < 0 || srcIdx === dstIdx) return;

      if (srcIdx < dstIdx) {
        wrap.insertBefore(_VPF_DRAG_SRC, secEl.nextSibling);
      } else {
        wrap.insertBefore(_VPF_DRAG_SRC, secEl);
      }
      const newOrder = Array.from(wrap.querySelectorAll('.vpf-sector-card')).map((el) => el.dataset.sectorSlug || '');
      const res = await apiPost('/api/virtual-portfolio/reorder-sectors', { order: newOrder });
      if (res && res.ok) {
        if (res.virtual_portfolio) { VIRTUAL_PF = res.virtual_portfolio; renderVirtualPortfolio(); }
        toast('✅ 섹터 순서가 저장되었습니다.');
      } else {
        renderVirtualPortfolio();
        toast('섹터 순서 저장 실패: ' + ((res && res.error) || '오류'));
      }
    });
  });
}

/* ── 종목 편집 · 방송 메모 모달 ── */
let _VPF_EDIT_STOCK_MEMOS = [];

function _renderVpfEditStockMemos() {
  const box = $('vpfEditMemoList');
  if (!box) return;
  if (!_VPF_EDIT_STOCK_MEMOS.length) {
    box.innerHTML = '<div class="vpf-memo-empty">등록된 방송 메모가 없습니다. 위 입력창에 방송 내용을 적어 추가하세요.</div>';
    return;
  }
  box.innerHTML = _VPF_EDIT_STOCK_MEMOS.map((m, idx) => `
    <div class="vpf-memo-edit-row">
      <div class="vpf-memo-item">
        <span class="vpf-memo-date">${esc(m.date || '')}</span>
        <span class="vpf-memo-text">${esc(m.text || '')}</span>
      </div>
      <button type="button" class="vpf-ctrl-btn vpf-ctrl-del" title="메모 삭제" onclick="vpfDeleteDraftStockMemo(${idx})">✕</button>
    </div>
  `).join('');
}

window.vpfDeleteDraftStockMemo = function(idx) {
  _VPF_EDIT_STOCK_MEMOS.splice(idx, 1);
  _renderVpfEditStockMemos();
};

function _appendDraftStockMemo() {
  const txtEl = $('vpfEditNewMemoText');
  const dateEl = $('vpfEditNewMemoDate');
  const txt = (txtEl?.value || '').trim();
  if (!txt) return false;
  const dt = (dateEl?.value || _todayIsoDate()).trim();
  _VPF_EDIT_STOCK_MEMOS.unshift({ id: `m_${Date.now()}`, date: dt, text: txt });
  if (txtEl) txtEl.value = '';
  _renderVpfEditStockMemos();
  return true;
}

window.openVpfEditStockModal = function(sectorSlug, name, ticker) {
  if (STATIC_MODE) { toast('종목 편집·메모는 PC/NAS 서버에서 사용할 수 있습니다.'); return; }
  const sectors = (VIRTUAL_PF && VIRTUAL_PF.sectors) || [];
  const sec = sectors.find((s) => s.slug === sectorSlug);
  const st = sec && (sec.stocks || []).find((x) => (ticker && x.ticker === ticker) || x.name === name);
  if (!sec || !st) { toast('종목 정보를 찾지 못했습니다.'); return; }

  $('vpfEditStockTitle').textContent = `✏️ ${st.name} (${st.ticker || ''}) 편집 · 방송 메모`;
  $('vpfEditOrigSector').value = sec.slug;
  $('vpfEditOrigName').value = st.name || '';
  $('vpfEditOrigTicker').value = st.ticker || '';

  const sel = $('vpfEditSector');
  if (sel) {
    sel.innerHTML = sectors.map((s) => `<option value="${esc(s.slug)}">${s.icon || ''} ${esc(s.id)}. ${esc(s.sector)}</option>`).join('');
    sel.value = sec.slug;
  }
  const badgeVal = ['buy', 'hold', 'acc', 'watch', 'trim'].includes(st.badge) ? st.badge : 'watch';
  if ($('vpfEditBadge')) $('vpfEditBadge').value = badgeVal;
  if ($('vpfEditRole')) $('vpfEditRole').value = st.role || '';
  if ($('vpfEditTarget')) $('vpfEditTarget').value = st.target || '';
  if ($('vpfEditDesc')) $('vpfEditDesc').value = st.desc || '';
  if ($('vpfEditNewMemoDate')) $('vpfEditNewMemoDate').value = _todayIsoDate();
  if ($('vpfEditNewMemoText')) $('vpfEditNewMemoText').value = '';

  _VPF_EDIT_STOCK_MEMOS = (Array.isArray(st.memos) ? st.memos : []).map((m) => ({ ...m }));
  _renderVpfEditStockMemos();
  openModal('vpfEditStockModalBackdrop');
  setTimeout(() => $('vpfEditNewMemoText')?.focus(), 50);
};

if ($('btnVpfEditAddMemo')) {
  $('btnVpfEditAddMemo').addEventListener('click', () => {
    if (!_appendDraftStockMemo()) toast('메모 내용을 입력해 주세요.');
  });
}
if ($('vpfEditNewMemoText')) {
  $('vpfEditNewMemoText').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      _appendDraftStockMemo();
    }
  });
}
if ($('btnVpfEditStockSave')) {
  $('btnVpfEditStockSave').addEventListener('click', async () => {
    const btn = $('btnVpfEditStockSave');
    _appendDraftStockMemo(); // 입력창에 남아있는 메모도 자동 반영
    const payload = {
      sector_slug: $('vpfEditOrigSector')?.value || '',
      new_sector_slug: $('vpfEditSector')?.value || '',
      orig_name: $('vpfEditOrigName')?.value || '',
      orig_ticker: $('vpfEditOrigTicker')?.value || '',
      badge: $('vpfEditBadge')?.value || 'watch',
      role: ($('vpfEditRole')?.value || '').trim(),
      target: ($('vpfEditTarget')?.value || '').trim(),
      desc: ($('vpfEditDesc')?.value || '').trim(),
      memos: _VPF_EDIT_STOCK_MEMOS,
    };
    btn.disabled = true;
    btn.textContent = '⏳ 저장 중...';
    try {
      const res = await apiPost('/api/virtual-portfolio/update-stock', payload);
      if (res && res.ok) {
        if (res.virtual_portfolio) { VIRTUAL_PF = res.virtual_portfolio; renderVirtualPortfolio(); }
        closeModal('vpfEditStockModalBackdrop');
        toast(`✅ ${payload.orig_name} 수정 · 메모 저장 완료`);
      } else {
        toast('저장 실패: ' + ((res && res.error) || '오류'));
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '💾 변경사항 저장';
    }
  });
}

/* ── 섹터 방송 메모 · 요약 편집 모달 ── */
let _VPF_EDIT_SECTOR_MEMOS = [];

function _renderVpfEditSectorMemos() {
  const box = $('vpfEditSecMemoList');
  if (!box) return;
  if (!_VPF_EDIT_SECTOR_MEMOS.length) {
    box.innerHTML = '<div class="vpf-memo-empty">등록된 섹터 방송 메모가 없습니다. 방송 날짜와 핵심 내용을 입력해 보세요.</div>';
    return;
  }
  box.innerHTML = _VPF_EDIT_SECTOR_MEMOS.map((m, idx) => `
    <div class="vpf-memo-edit-row">
      <div class="vpf-memo-item">
        <span class="vpf-memo-date">${esc(m.date || '')}</span>
        <span class="vpf-memo-text">${esc(m.text || '')}</span>
      </div>
      <button type="button" class="vpf-ctrl-btn vpf-ctrl-del" title="메모 삭제" onclick="vpfDeleteDraftSectorMemo(${idx})">✕</button>
    </div>
  `).join('');
}

window.vpfDeleteDraftSectorMemo = function(idx) {
  _VPF_EDIT_SECTOR_MEMOS.splice(idx, 1);
  _renderVpfEditSectorMemos();
};

function _appendDraftSectorMemo() {
  const txtEl = $('vpfEditSecNewMemoText');
  const dateEl = $('vpfEditSecNewMemoDate');
  const txt = (txtEl?.value || '').trim();
  if (!txt) return false;
  const dt = (dateEl?.value || _todayIsoDate()).trim();
  _VPF_EDIT_SECTOR_MEMOS.unshift({ id: `sm_${Date.now()}`, date: dt, text: txt });
  if (txtEl) txtEl.value = '';
  _renderVpfEditSectorMemos();
  return true;
}

window.openVpfEditSectorModal = function(sectorSlug) {
  if (STATIC_MODE) { toast('섹터 메모 편집은 PC/NAS 서버에서 사용할 수 있습니다.'); return; }
  const sectors = (VIRTUAL_PF && VIRTUAL_PF.sectors) || [];
  const sec = sectors.find((s) => s.slug === sectorSlug);
  if (!sec) { toast('섹터를 찾지 못했습니다.'); return; }

  $('vpfEditSectorTitle').textContent = `📝 ${sec.icon || ''} ${sec.id}. ${sec.sector} — 섹터 이름 · 메모 편집`;
  $('vpfEditSectorSlug').value = sec.slug;
  if ($('vpfEditSectorIcon')) $('vpfEditSectorIcon').value = sec.icon || '';
  if ($('vpfEditSectorName')) $('vpfEditSectorName').value = sec.sector || '';
  if ($('vpfEditSectorTiming')) $('vpfEditSectorTiming').value = sec.timing || '';
  if ($('vpfEditSectorWeight')) $('vpfEditSectorWeight').value = sec.weight_pct ?? 0;
  if ($('vpfEditSectorThesis')) $('vpfEditSectorThesis').value = sec.thesis || '';
  if ($('vpfEditSectorMemo')) $('vpfEditSectorMemo').value = sec.sector_memo || '';
  if ($('vpfEditSecNewMemoDate')) $('vpfEditSecNewMemoDate').value = _todayIsoDate();
  if ($('vpfEditSecNewMemoText')) $('vpfEditSecNewMemoText').value = '';

  _VPF_EDIT_SECTOR_MEMOS = (Array.isArray(sec.broadcast_memos) ? sec.broadcast_memos : []).map((m) => ({ ...m }));
  _renderVpfEditSectorMemos();
  openModal('vpfEditSectorModalBackdrop');
  setTimeout(() => $('vpfEditSectorMemo')?.focus(), 50);
};

if ($('btnVpfEditSecAddMemo')) {
  $('btnVpfEditSecAddMemo').addEventListener('click', () => {
    if (!_appendDraftSectorMemo()) toast('방송 메모 내용을 입력해 주세요.');
  });
}
if ($('vpfEditSecNewMemoText')) {
  $('vpfEditSecNewMemoText').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      _appendDraftSectorMemo();
    }
  });
}
if ($('btnVpfEditSectorSave')) {
  $('btnVpfEditSectorSave').addEventListener('click', async () => {
    const btn = $('btnVpfEditSectorSave');
    _appendDraftSectorMemo();
    const payload = {
      sector_slug: $('vpfEditSectorSlug')?.value || '',
      icon: ($('vpfEditSectorIcon')?.value || '').trim(),
      sector: ($('vpfEditSectorName')?.value || '').trim(),
      timing: ($('vpfEditSectorTiming')?.value || '').trim(),
      weight_pct: Number($('vpfEditSectorWeight')?.value || 0),
      thesis: ($('vpfEditSectorThesis')?.value || '').trim(),
      sector_memo: ($('vpfEditSectorMemo')?.value || '').trim(),
      broadcast_memos: _VPF_EDIT_SECTOR_MEMOS,
    };
    btn.disabled = true;
    btn.textContent = '⏳ 저장 중...';
    try {
      const res = await apiPost('/api/virtual-portfolio/update-sector', payload);
      if (res && res.ok) {
        if (res.virtual_portfolio) { VIRTUAL_PF = res.virtual_portfolio; renderVirtualPortfolio(); }
        closeModal('vpfEditSectorModalBackdrop');
        toast('✅ 섹터 방송 메모 · 요약 저장 완료');
      } else {
        toast('저장 실패: ' + ((res && res.error) || '오류'));
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '💾 섹터 저장';
    }
  });
}


/* ── 김동호 정밀분석 녹취록: 전체 검색 & 본문 내 찾기(하이라이트/이동) ── */
let TR_FIND_MARKS = [];
let TR_FIND_IDX = -1;
let TR_PENDING_FIND_Q = '';

function _clearTrDocHighlights() {
  const root = $('trViewerContent');
  if (!root) return;
  root.querySelectorAll('mark.tr-find-hit').forEach((m) => {
    const parent = m.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(m.textContent || ''), m);
    parent.normalize();
  });
  TR_FIND_MARKS = [];
  TR_FIND_IDX = -1;
  if ($('trDocFindCount')) $('trDocFindCount').textContent = '';
}

function _applyTrDocFind(query, jumpFirst = true) {
  _clearTrDocHighlights();
  const q = String(query || '').trim();
  const cntEl = $('trDocFindCount');
  if (!q) {
    if (cntEl) cntEl.textContent = '';
    return;
  }
  const root = $('trViewerContent');
  if (!root) return;
  const qLow = q.toLowerCase();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      if (!p || p.closest('#gdocLinkBar') || ['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'BUTTON'].includes(p.tagName)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const textNodes = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode);

  for (const node of textNodes) {
    const val = node.nodeValue;
    const low = val.toLowerCase();
    if (!low.includes(qLow)) continue;
    const frag = document.createDocumentFragment();
    let last = 0;
    let pos = low.indexOf(qLow, last);
    while (pos !== -1) {
      if (pos > last) frag.appendChild(document.createTextNode(val.slice(last, pos)));
      const mark = document.createElement('mark');
      mark.className = 'tr-find-hit';
      mark.style.cssText = 'background:#fef08a;color:#0f172a;padding:0 2px;border-radius:3px;';
      mark.textContent = val.slice(pos, pos + q.length);
      frag.appendChild(mark);
      TR_FIND_MARKS.push(mark);
      last = pos + q.length;
      pos = low.indexOf(qLow, last);
    }
    if (last < val.length) frag.appendChild(document.createTextNode(val.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }

  if (!TR_FIND_MARKS.length) {
    if (cntEl) cntEl.textContent = '0 / 0';
    return;
  }
  if (jumpFirst) _focusTrFindMark(0);
}

function _focusTrFindMark(idx) {
  if (!TR_FIND_MARKS.length) return;
  const n = TR_FIND_MARKS.length;
  TR_FIND_IDX = ((idx % n) + n) % n;
  TR_FIND_MARKS.forEach((m, i) => {
    m.style.background = i === TR_FIND_IDX ? '#fb923c' : '#fef08a';
    m.style.fontWeight = i === TR_FIND_IDX ? '800' : 'inherit';
  });
  TR_FIND_MARKS[TR_FIND_IDX].scrollIntoView({ behavior: 'smooth', block: 'center' });
  if ($('trDocFindCount')) $('trDocFindCount').textContent = `${TR_FIND_IDX + 1} / ${n}`;
}

window.openTranscriptHit = async function(dateStr, query) {
  TR_PENDING_FIND_Q = query || '';
  if ($('trDocFindInput')) $('trDocFindInput').value = TR_PENDING_FIND_Q;
  await loadTranscriptDoc(dateStr, 'auto');
  if (TR_PENDING_FIND_Q) {
    setTimeout(() => _applyTrDocFind(TR_PENDING_FIND_Q, true), 60);
  }
};

// 본문 내 찾기 바 이벤트
if ($('trDocFindInput')) {
  let _findT = null;
  $('trDocFindInput').addEventListener('input', (e) => {
    clearTimeout(_findT);
    _findT = setTimeout(() => _applyTrDocFind(e.target.value, true), 150);
  });
  $('trDocFindInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!TR_FIND_MARKS.length) _applyTrDocFind(e.target.value, true);
      else _focusTrFindMark(TR_FIND_IDX + (e.shiftKey ? -1 : 1));
    }
  });
}
if ($('btnTrFindNext')) $('btnTrFindNext').addEventListener('click', () => _focusTrFindMark(TR_FIND_IDX + 1));
if ($('btnTrFindPrev')) $('btnTrFindPrev').addEventListener('click', () => _focusTrFindMark(TR_FIND_IDX - 1));
if ($('btnTrFindClear')) {
  $('btnTrFindClear').addEventListener('click', () => {
    if ($('trDocFindInput')) $('trDocFindInput').value = '';
    _clearTrDocHighlights();
  });
}

// 좌측 전체 녹취록 검색 이벤트
if ($('trGlobalSearchInput')) {
  let _gSearchT = null;
  const runGlobalSearch = async (q) => {
    const query = String(q || '').trim();
    const clearBtn = $('btnTrGlobalSearchClear');
    if (clearBtn) clearBtn.style.display = query ? 'inline-flex' : 'none';
    if (!query) {
      renderTrViewerList();
      return;
    }
    $('trViewerList').innerHTML = '<div style="color:var(--text-muted);font-size:12px;padding:8px;">전체 녹취록 검색 중...</div>';
    const res = await apiGet(`/api/transcripts/search?q=${encodeURIComponent(query)}`);
    const hits = (res && res.hits) || [];
    if (!hits.length) {
      $('trViewerList').innerHTML = `<div style="color:var(--text-muted);font-size:12px;padding:8px;">'${esc(query)}' 일치 녹취록 없음</div>`;
      return;
    }
    const safeQ = esc(query).replace(/'/g, '&#39;');
    $('trViewerList').innerHTML = hits.map((h) => `
      <div class="card" style="padding:9px 10px;cursor:pointer;${h.date === TR_VIEWER_ACTIVE_DATE ? 'border-color:var(--primary);background:var(--primary-soft);' : ''}" onclick="openTranscriptHit('${esc(h.date)}','${safeQ}')">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:3px;">
          <strong>${esc(h.date)}</strong>
          <span class="badge b-buy">${h.count}건 일치</span>
        </div>
        <div style="font-size:11.5px;font-weight:700;color:var(--text);margin-bottom:3px;">${esc(h.title).slice(0, 44)}</div>
        <div style="font-size:11px;color:var(--text-muted);line-height:1.4;">…${esc(h.snippet)}…</div>
      </div>
    `).join('');
  };
  $('trGlobalSearchInput').addEventListener('input', (e) => {
    clearTimeout(_gSearchT);
    _gSearchT = setTimeout(() => runGlobalSearch(e.target.value), 250);
  });
  $('trGlobalSearchInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(_gSearchT); runGlobalSearch(e.target.value); }
  });
  if ($('btnTrGlobalSearchClear')) {
    $('btnTrGlobalSearchClear').addEventListener('click', () => {
      $('trGlobalSearchInput').value = '';
      runGlobalSearch('');
    });
  }
}


/* ── 앱 메인 통합 찾아보기 & AI 물어보기 바 ── */
(function initMainCommandBar() {
  const findInput = $('mainFindInput');
  const findRes = $('mainFindResult');
  const findBtn = $('btnMainFindGo');
  const askInput = $('mainAskInput');
  const askBtn = $('btnMainAskGo');
  const askBox = $('mainAskAnswerBox');
  const askTitle = $('mainAskQTitle');
  const askBody = $('mainAskAnswerBody');

  let _mFindTimer = null;
  async function runMainFind(rawQ) {
    const q = String(rawQ || '').trim();
    if (!q || !findRes) {
      if (findRes) findRes.style.display = 'none';
      return;
    }
    findRes.style.display = 'block';
    findRes.innerHTML = '<div style="font-size:12px;color:#64748b;padding:6px;">종목 · HTS메모 · 전체 녹취록 검색 중...</div>';

    const ql = q.toLowerCase();
    // 1) 김동호 방송 보드 종목 매칭
    const kdhHits = ((DASH && DASH.stocks) || []).filter((s) => {
      const hay = `${s.name} ${s.ticker} ${s.sector} ${s.hts_memo || ''} ${s.latest_thesis || ''} ${(s.pattern_tags || []).join(' ')}`.toLowerCase();
      return hay.includes(ql);
    }).slice(0, 6);

    // 2) 전종목 시세 검색 + 전체 녹취록 본문 검색 병렬 실행
    const [stRes, trRes] = await Promise.all([
      apiGet(`/api/stock/search?q=${encodeURIComponent(q)}`).catch(() => ({ results: [] })),
      apiGet(`/api/transcripts/search?q=${encodeURIComponent(q)}`).catch(() => ({ hits: [] })),
    ]);
    const stockHits = (stRes.results || []).slice(0, 6);
    const trHits = (trRes.hits || []).slice(0, 6);

    const safeQ = esc(q).replace(/'/g, '&#39;');
    let html = '';

    if (kdhHits.length) {
      html += `<div style="font-size:11.5px;font-weight:800;color:#1d4ed8;margin-bottom:5px;">📊 김동호 보드 종목 (${kdhHits.length})</div>`;
      html += kdhHits.map((s) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;cursor:pointer;border-bottom:1px solid #f1f5f9;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background=''" onclick="$('mainFindResult').style.display='none';openStockDrawer('${esc(s.name)}')">
          <div>
            <strong style="color:#0f172a;">${esc(s.name)}</strong>
            <span style="font-size:11px;color:#64748b;">${esc(s.ticker || '')} · ${esc(s.sector || '')}</span>
            ${s.hts_memo ? `<span style="margin-left:4px;padding:1px 5px;border-radius:999px;font-size:10.5px;background:#fef3c7;color:#92400e;">📝 ${esc(s.hts_memo)}</span>` : ''}
          </div>
          <span style="font-size:11.5px;font-weight:700;" class="${pctClass(s.change_pct)}">${s.price ? fmtNum(s.price) + '원 ' + fmtPct(s.change_pct) : ''}</span>
        </div>
      `).join('');
    }

    if (stockHits.length) {
      html += `<div style="font-size:11.5px;font-weight:800;color:#059669;margin:8px 0 5px;">🔎 전종목 심층분석 바로열기 (${stockHits.length})</div>`;
      html += stockHits.map((x) => {
        const tk = x.code || x.ticker || '';
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;cursor:pointer;border-bottom:1px solid #f1f5f9;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background=''" onclick="$('mainFindResult').style.display='none';openStockAnalysis('${esc(tk)}','${esc(x.name)}')">
            <span><strong style="color:#0f172a;">${esc(x.name)}</strong> <small style="color:#64748b;">${esc(tk)} · ${esc(x.market || '')}</small></span>
            <span style="font-size:11px;color:#2563eb;font-weight:700;">심층분석 ↗</span>
          </div>
        `;
      }).join('');
    }

    if (trHits.length) {
      html += `<div style="font-size:11.5px;font-weight:800;color:#7c3aed;margin:8px 0 5px;">📖 전체 녹취록 본문 일치 (${trHits.length}개 방송)</div>`;
      html += trHits.map((h) => `
        <div style="padding:6px 8px;border-radius:6px;cursor:pointer;border-bottom:1px solid #f1f5f9;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background=''" onclick="$('mainFindResult').style.display='none';openTranscriptViewer('${esc(h.date)}').then(()=>openTranscriptHit('${esc(h.date)}','${safeQ}'))">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
            <strong style="color:#0f172a;">${esc(h.date)} · ${esc(h.title).slice(0, 36)}</strong>
            <span class="badge b-buy">${h.count}건</span>
          </div>
          <div style="font-size:11px;color:#64748b;margin-top:2px;">…${esc(h.snippet)}…</div>
        </div>
      `).join('');
    }

    if (!html) {
      html = `<div style="font-size:12px;color:#64748b;padding:8px;">'${esc(q)}'에 대한 검색 결과가 없습니다.</div>`;
    }
    findRes.innerHTML = html;
  }

  if (findInput) {
    findInput.addEventListener('input', (e) => {
      clearTimeout(_mFindTimer);
      _mFindTimer = setTimeout(() => runMainFind(e.target.value), 240);
    });
    findInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(_mFindTimer); runMainFind(e.target.value); }
      if (e.key === 'Escape' && findRes) findRes.style.display = 'none';
    });
  }
  if (findBtn) findBtn.addEventListener('click', () => runMainFind(findInput?.value));
  document.addEventListener('click', (e) => {
    if (findRes && !e.target.closest('#mainCmdCard')) findRes.style.display = 'none';
  });

  async function runMainAsk() {
    const q = String(askInput?.value || '').trim();
    if (!q || !askBox || !askBody) return;
    if (STATIC_MODE) {
      toast('AI 물어보기는 PC/NAS 로컬 서버에서 사용할 수 있습니다.');
      return;
    }
    askBox.style.display = 'block';
    if (askTitle) askTitle.textContent = `💬 질문: ${q}`;
    askBody.innerHTML = '<div style="color:#64748b;">⏳ 김동호 방송 녹취록·종목 데이터를 바탕으로 답변 작성 중...</div>';
    if (askBtn) { askBtn.disabled = true; askBtn.textContent = '⏳ 답변 중...'; }
    try {
      const res = await apiPost('/api/ask', { question: q });
      if (res && res.ok) {
        askBody.innerHTML = mdToHtml(res.answer) + `<div style="font-size:11px;color:#64748b;margin-top:6px;">engine: ${esc(res.engine || '')}</div>`;
      } else {
        askBody.innerHTML = `<div style="color:var(--up);">${esc((res && res.error) || '답변 생성 실패')}</div>`;
      }
    } catch (e) {
      askBody.innerHTML = `<div style="color:var(--up);">오류: ${esc(e.message)}</div>`;
    } finally {
      if (askBtn) { askBtn.disabled = false; askBtn.textContent = '💬 물어보기'; }
    }
  }

  if (askBtn) askBtn.addEventListener('click', runMainAsk);
  if (askInput) {
    askInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); runMainAsk(); }
    });
  }
})();

/* ═══════════════════════════════════════════════════════════════════════════
   📰 오늘의 브리핑 (종목 위주 정리 · 신규 종목 최상단 · 누적 섹터 재배치 보드)
   ═══════════════════════════════════════════════════════════════════════════ */
let TB_MODE = 'daily'; // 'daily' | 'pullback' | 'scorecard' | 'board'
let TB_DATE = '';
let TB_BOARD_DAYS = 10;
let TB_BOARD_ONLY_NEW = false;
let TB_DAILY_DATA = null;
let TB_BOARD_DATA = null;
let TB_PULLBACK_DATA = null;
let TB_SCORECARD_DATA = null;
let TB_SEARCH = '';
let TB_LIVE_QUOTES = {};

function _getTbQuote(s) {
  if (!s) return null;
  if (s.cur_price !== undefined && s.cur_price !== null) {
    return {
      price: s.cur_price,
      change_pct: s.cur_change_pct ?? s.day_change_pct ?? null,
      candle_type: s.candle_type || '',
    };
  }
  const live = TB_LIVE_QUOTES[s.name] || (s.code && TB_LIVE_QUOTES[s.code]);
  if (live && live.price !== undefined && live.price !== null) {
    return {
      price: live.price,
      change_pct: live.change_pct ?? null,
      candle_type: live.candle_type || '',
    };
  }
  const dashStocks = (DASH && DASH.stocks) || [];
  const hit = dashStocks.find((d) => (s.code && d.ticker === s.code) || (s.name && d.name === s.name));
  if (hit && hit.price !== undefined && hit.price !== null) {
    return {
      price: hit.price,
      change_pct: hit.change_pct ?? null,
      candle_type: hit.candle_type || '',
    };
  }
  return null;
}

function _tbQuoteBadgeHtml(s, compact = false) {
  const q = _getTbQuote(s);
  if (!q || q.price === null || q.price === undefined) return '';
  const chg = q.change_pct !== null && q.change_pct !== undefined && !Number.isNaN(Number(q.change_pct)) ? Number(q.change_pct) : null;
  const isUp = chg !== null && chg > 0;
  const isDown = chg !== null && chg < 0;
  const bg = isUp ? '#fef2f2' : (isDown ? '#eff6ff' : '#f8fafc');
  const border = isUp ? '#fecaca' : (isDown ? '#bfdbfe' : '#cbd5e1');
  const col = isUp ? '#dc2626' : (isDown ? '#2563eb' : '#334155');
  const priceStr = `${Number(q.price).toLocaleString('ko-KR')}원`;
  const chgStr = chg !== null ? ` ${chg > 0 ? '+' : ''}${chg.toFixed(2)}%` : '';
  const pad = compact ? '1px 6px' : '2px 8px';
  const fs = compact ? '11.5px' : '12px';
  return `<span style="display:inline-flex;align-items:center;gap:3px;padding:${pad};border-radius:6px;background:${bg};border:1px solid ${border};color:${col};font-size:${fs};font-weight:700;white-space:nowrap;">${priceStr}${chgStr}</span>`;
}

async function _hydrateTbQuotes(stocks, onDone) {
  if (STATIC_MODE || !Array.isArray(stocks) || !stocks.length) return;
  const missing = [];
  const seen = new Set();
  for (const s of stocks) {
    if (!s || !s.name || seen.has(s.name)) continue;
    if (s.sector === '해외 증시 참고주 (미국)') continue;
    if (_getTbQuote(s)) continue;
    seen.add(s.name);
    missing.push(s.name);
  }
  if (!missing.length) return;
  try {
    const res = await apiGet(`/api/vc-quotes?names=${encodeURIComponent(missing.slice(0, 40).join(','))}`);
    if (res && res.ok && res.quotes) {
      let updated = false;
      Object.entries(res.quotes).forEach(([nm, q]) => {
        if (q && q.price !== undefined && q.price !== null) {
          TB_LIVE_QUOTES[nm] = q;
          if (q.ticker) TB_LIVE_QUOTES[q.ticker] = q;
          updated = true;
        }
      });
      if (updated && typeof onDone === 'function') onDone();
    }
  } catch (e) {}
}

window.loadTodayBriefingTab = async function() {
  if (TB_MODE === 'board') {
    await window.loadBriefingSectorBoard();
  } else if (TB_MODE === 'pullback') {
    await window.loadPullbackWaitingRoom();
  } else if (TB_MODE === 'scorecard') {
    await window.loadBriefingScorecard();
  } else {
    await window.loadDailyBriefingView(TB_DATE);
  }
};

window.setTodayBriefingMode = async function(mode) {
  TB_MODE = ['daily', 'pullback', 'scorecard', 'board'].includes(mode) ? mode : 'daily';
  await window.loadTodayBriefingTab();
};

window.loadPullbackWaitingRoom = async function() {
  const root = $('todayBriefingRoot');
  if (!root) return;
  root.innerHTML = '<div style="padding:24px;text-align:center;color:#64748b;">🎯 눌림목 진입 대기실 시세를 대조하는 중...</div>';
  const res = await apiGet('/api/today-briefing/pullback?days=12');
  if (!res || !res.ok) {
    root.innerHTML = `<div style="padding:20px;color:#dc2626;">${esc((res && res.error) || '눌림목 데이터를 불러올 수 없습니다.')}</div>`;
    return;
  }
  TB_PULLBACK_DATA = res;
  renderPullbackWaitingRoom();
};

window.loadBriefingScorecard = async function() {
  const root = $('todayBriefingRoot');
  if (!root) return;
  root.innerHTML = '<div style="padding:24px;text-align:center;color:#64748b;">📈 신규·강력 언급 종목 수익률 성적표를 계산 중...</div>';
  const res = await apiGet('/api/today-briefing/scorecard');
  if (!res || !res.ok) {
    root.innerHTML = `<div style="padding:20px;color:#dc2626;">${esc((res && res.error) || '성적표 데이터를 불러올 수 없습니다.')}</div>`;
    return;
  }
  TB_SCORECARD_DATA = res;
  renderBriefingScorecard();
};

window.loadDailyBriefingView = async function(dateStr = '') {
  TB_DATE = dateStr || '';
  const root = $('todayBriefingRoot');
  if (!root) return;
  root.innerHTML = '<div style="padding:24px;text-align:center;color:#64748b;">📰 오늘의 브리핑을 불러오는 중...</div>';
  const qs = TB_DATE ? `?date=${encodeURIComponent(TB_DATE)}` : '';
  const res = await apiGet(`/api/today-briefing${qs}`);
  if (!res || !res.ok) {
    root.innerHTML = `<div style="padding:20px;color:#dc2626;">${esc((res && res.error) || '브리핑 데이터를 불러올 수 없습니다.')}</div>`;
    return;
  }
  TB_DAILY_DATA = res;
  TB_DATE = res.date;
  renderTodayBriefingDaily();
  const allDaily = [
    ...(res.top_picks || []),
    ...(res.new_stocks || []),
    ...((res.sector_groups || []).flatMap((g) => g.stocks || [])),
  ];
  _hydrateTbQuotes(allDaily, () => {
    if (TB_MODE === 'daily' && TB_DAILY_DATA === res) renderTodayBriefingDaily();
  });
};

window.loadBriefingSectorBoard = async function() {
  const root = $('todayBriefingRoot');
  if (!root) return;
  root.innerHTML = '<div style="padding:24px;text-align:center;color:#64748b;">🗂️ 브리핑 종목 섹터 재배치 보드를 불러오는 중...</div>';
  const qs = `?days=${TB_BOARD_DAYS}&only_new=${TB_BOARD_ONLY_NEW ? 1 : 0}`;
  const res = await apiGet(`/api/today-briefing/board${qs}`);
  if (!res || !res.ok) {
    root.innerHTML = `<div style="padding:20px;color:#dc2626;">${esc((res && res.error) || '섹터 보드를 불러올 수 없습니다.')}</div>`;
    return;
  }
  TB_BOARD_DATA = res;
  renderBriefingSectorBoard();
  const allBoard = (res.sector_groups || []).flatMap((g) => g.stocks || []);
  _hydrateTbQuotes(allBoard, () => {
    if (TB_MODE === 'board' && TB_BOARD_DATA === res) renderBriefingSectorBoard();
  });
};

window.moveBriefingStockSector = async function(stockName, newSector) {
  if (!stockName || !newSector) return;
  const res = await apiPost('/api/today-briefing/move-sector', { stock: stockName, sector: newSector });
  if (res && res.ok) {
    toast(`✅ [${stockName}] → '${newSector}' 섹터로 재배치 저장 완료!`);
    await window.loadTodayBriefingTab();
  } else {
    toast('섹터 이동 실패: ' + ((res && res.error) || '오류'));
  }
};

window.addBriefingCustomSector = async function() {
  const name = prompt('추가할 새 섹터 이름을 입력하세요 (예: 🔥 내일 매수 후보, ⚡ 핵심 주도주):');
  if (!name || !name.trim()) return;
  const res = await apiPost('/api/today-briefing/add-sector', { sector: name.trim() });
  if (res && res.ok) {
    toast(`📂 '${name.trim()}' 섹터가 추가되었습니다!`);
    await window.loadTodayBriefingTab();
  } else {
    toast('섹터 추가 실패: ' + ((res && res.error) || '오류'));
  }
};

window.copyTodayBriefingText = async function() {
  let lines = [];
  if (TB_MODE === 'daily' && TB_DAILY_DATA) {
    const d = TB_DAILY_DATA;
    lines.push(`# 오늘의 브리핑 (${d.date}) — ${d.title}`);
    lines.push('');
    if (d.new_stocks && d.new_stocks.length) {
      lines.push(`## 🆕 처음 언급된 신규 종목 (${d.new_stocks.length}종목)`);
      d.new_stocks.forEach((s) => {
        const cd = s.code ? `(${s.code})` : '';
        const ts = (s.timestamps || []).filter(Boolean).slice(0, 3).join(', ');
        lines.push(`${s.name}${cd} - ${s.sector}, ${d.date} 처음 언급`);
        if (s.price_info) lines.push(`  ${s.price_info}`);
        lines.push(`  ${s.chart_notes}${ts ? ' (' + ts + ')' : ''}`);
        lines.push('');
      });
    }
    lines.push(`## 📌 섹터별 전체 종목 (${d.total_count}종목)`);
    (d.sector_groups || []).forEach((g) => {
      lines.push(`\n[${g.sector} (${g.stocks.length})]`);
      g.stocks.forEach((s) => {
        const cd = s.code ? `(${s.code})` : '';
        lines.push(`- ${s.name}${cd}${s.is_new ? ' [신규]' : ''}: ${s.price_info || ''} | ${s.chart_notes || ''}`);
      });
    });
  } else if (TB_MODE === 'board' && TB_BOARD_DATA) {
    const b = TB_BOARD_DATA;
    lines.push(`# 김동호 브리핑 누적 종목 섹터 정리 (총 ${b.total_stocks}종목)`);
    (b.sector_groups || []).forEach((g) => {
      if (!g.stocks || !g.stocks.length) return;
      lines.push(`\n## ${g.sector} (${g.stocks.length}종목)`);
      g.stocks.forEach((s) => {
        const cd = s.code ? `(${s.code})` : '';
        lines.push(`- ${s.name}${cd} [${s.appear_count}회, 최근 ${s.last_seen}]${s.is_new_latest ? ' 🆕신규' : ''}`);
      });
    });
  }
  const ok = await _copyTextReliable(lines.join('\n'));
  toast(ok ? '📋 브리핑 종목 정리 텍스트를 클립보드에 복사했습니다!' : '복사에 실패했습니다.');
};

function _tbHeaderHtml() {
  const isDaily = TB_MODE === 'daily';
  const isPullback = TB_MODE === 'pullback';
  const isScore = TB_MODE === 'scorecard';
  const isBoard = TB_MODE === 'board';
  let controls = '';
  if (isDaily && TB_DAILY_DATA) {
    const opts = (TB_DAILY_DATA.dates || []).map((d) =>
      `<option value="${esc(d.date)}" ${d.date === TB_DATE ? 'selected' : ''}>${esc(d.date)} · ${esc(d.title.slice(0, 32))} (${d.stock_count}종목${d.has_v2 ? ' · v2.1' : ''})</option>`
    ).join('');
    controls = `
      <select onchange="loadDailyBriefingView(this.value)" style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:7px;background:#ffffff;color:#0f172a;font-size:12.5px;max-width:340px;">
        ${opts}
      </select>
      <input type="text" value="${esc(TB_SEARCH)}" oninput="TB_SEARCH=this.value.trim().toLowerCase();renderTodayBriefingDaily();" placeholder="종목·키워드 필터..." style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:7px;background:#ffffff;color:#0f172a;font-size:12.5px;width:150px;" />
      <button type="button" class="btn btn-sm" onclick="copyTodayBriefingText()">📋 텍스트 복사</button>
    `;
  } else if (isBoard) {
    controls = `
      <select onchange="TB_BOARD_DAYS=parseInt(this.value,10);loadBriefingSectorBoard();" style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:7px;background:#ffffff;color:#0f172a;font-size:12.5px;">
        <option value="5" ${TB_BOARD_DAYS === 5 ? 'selected' : ''}>최근 5회 방송</option>
        <option value="10" ${TB_BOARD_DAYS === 10 ? 'selected' : ''}>최근 10회 방송</option>
        <option value="0" ${TB_BOARD_DAYS === 0 ? 'selected' : ''}>전체 방송 누적</option>
      </select>
      <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;color:#1e293b;cursor:pointer;padding:4px 8px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:7px;">
        <input type="checkbox" ${TB_BOARD_ONLY_NEW ? 'checked' : ''} onchange="TB_BOARD_ONLY_NEW=this.checked;loadBriefingSectorBoard();" />
        🆕 신규 등장 종목만
      </label>
      <input type="text" value="${esc(TB_SEARCH)}" oninput="TB_SEARCH=this.value.trim().toLowerCase();renderBriefingSectorBoard();" placeholder="종목 검색..." style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:7px;background:#ffffff;color:#0f172a;font-size:12.5px;width:140px;" />
      <button type="button" class="btn btn-sm" onclick="addBriefingCustomSector()">➕ 새 섹터 추가</button>
      <button type="button" class="btn btn-sm" onclick="copyTodayBriefingText()">📋 섹터별 복사</button>
    `;
  } else if (isPullback) {
    controls = `
      <input type="text" value="${esc(TB_SEARCH)}" oninput="TB_SEARCH=this.value.trim().toLowerCase();renderPullbackWaitingRoom();" placeholder="종목·섹터 검색..." style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:7px;background:#ffffff;color:#0f172a;font-size:12.5px;width:160px;" />
      <button type="button" class="btn btn-sm" onclick="loadPullbackWaitingRoom()">🔄 새로고침</button>
    `;
  } else if (isScore) {
    controls = `
      <input type="text" value="${esc(TB_SEARCH)}" oninput="TB_SEARCH=this.value.trim().toLowerCase();renderBriefingScorecard();" placeholder="종목·섹터 검색..." style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:7px;background:#ffffff;color:#0f172a;font-size:12.5px;width:160px;" />
      <button type="button" class="btn btn-sm" onclick="loadBriefingScorecard()">🔄 새로고침</button>
    `;
  }

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid #e2e8f0;">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn btn-sm" onclick="setTodayBriefingMode('daily')" style="${isDaily ? 'background:#1d4ed8;border-color:#1d4ed8;color:#ffffff;font-weight:700;' : ''}">📅 오늘의 브리핑</button>
        <button type="button" class="btn btn-sm" onclick="setTodayBriefingMode('pullback')" style="${isPullback ? 'background:#059669;border-color:#059669;color:#ffffff;font-weight:700;' : ''}">🎯 눌림목 대기실</button>
        <button type="button" class="btn btn-sm" onclick="setTodayBriefingMode('scorecard')" style="${isScore ? 'background:#7c3aed;border-color:#7c3aed;color:#ffffff;font-weight:700;' : ''}">📈 신규·강력 성적표</button>
        <button type="button" class="btn btn-sm" onclick="setTodayBriefingMode('board')" style="${isBoard ? 'background:#0f766e;border-color:#0f766e;color:#ffffff;font-weight:700;' : ''}">🗂️ 섹터 재배치 보드</button>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        ${controls}
      </div>
    </div>
  `;
}

function _tbStockCardHtml(s, sectorsCatalog, dateStr, isNewHighlight = false) {
  const nm = s.name || '';
  const cd = s.code ? `(${s.code})` : '';
  const ts = (s.timestamps || []).filter(Boolean).slice(0, 4).join(', ');
  const secOpts = (sectorsCatalog || []).map((sec) =>
    `<option value="${esc(sec)}" ${sec === s.sector ? 'selected' : ''}>${esc(sec)}</option>`
  ).join('');
  const borderCol = isNewHighlight ? '#93c5fd' : '#e2e8f0';
  const bgCol = isNewHighlight ? '#f8fbff' : '#ffffff';

  return `
    <div style="padding:11px 13px;background:${bgCol};border:1px solid ${borderCol};border-radius:9px;margin-bottom:8px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <strong style="font-size:14.5px;color:#0f172a;cursor:pointer;" onclick="openStockAnalysis('${esc(s.code || '')}','${esc(nm)}')">${esc(nm)}<span style="color:#475569;font-weight:600;font-size:12.5px;">${esc(cd)}</span></strong>
          ${_tbQuoteBadgeHtml(s)}
          ${quickChartBtnHtml(s.code, nm)}
          <span style="padding:2px 7px;border-radius:999px;background:#f1f5f9;color:#334155;font-size:11px;font-weight:600;">${esc(s.sector || '')}</span>
          ${s.is_new ? `<span style="padding:2px 7px;border-radius:999px;background:#dbeafe;color:#1d4ed8;font-size:11px;font-weight:700;">🆕 ${esc(dateStr.slice(5))} 처음 언급</span>` : ''}
          ${s.imp_label === '⭐ 중요도 높음' ? `<span style="padding:2px 7px;border-radius:999px;background:#fef3c7;color:#b45309;font-size:11px;font-weight:700;">⭐ 중요도 높음</span>` : ''}
          ${s.mentioned_in_speech === false ? `<span style="padding:2px 7px;border-radius:999px;background:#f3e8ff;color:#7e22ce;font-size:11px;font-weight:600;">🖥️ 화면포착</span>` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:4px;">
          <span style="font-size:11px;color:#64748b;">섹터:</span>
          <select onchange="moveBriefingStockSector('${esc(nm)}', this.value)" style="padding:2px 6px;border:1px solid #cbd5e1;border-radius:6px;background:#ffffff;color:#1e293b;font-size:11.5px;">
            ${secOpts}
          </select>
        </div>
      </div>
      ${s.price_info ? `<div style="font-size:12.5px;font-weight:600;color:#1d4ed8;margin-bottom:3px;">${esc(s.price_info)}</div>` : ''}
      <div style="font-size:12.5px;color:#334155;line-height:1.55;">
        ${esc(s.chart_notes || '')}${ts ? ` <span style="color:#64748b;font-size:11.5px;">(${esc(ts)})</span>` : ''}
      </div>
    </div>
  `;
}

window.renderTodayBriefingDaily = function() {
  const root = $('todayBriefingRoot');
  if (!root || !TB_DAILY_DATA) return;
  const d = TB_DAILY_DATA;
  const kw = TB_SEARCH;
  const match = (s) => !kw || (s.name || '').toLowerCase().includes(kw) || (s.code || '').toLowerCase().includes(kw) || (s.chart_notes || '').toLowerCase().includes(kw) || (s.sector || '').toLowerCase().includes(kw);

  const topPicks = (d.top_picks || []).filter(match);
  const topPickBlock = topPicks.length ? `
    <div style="margin-bottom:18px;padding:14px;background:#fffbeb;border:1px solid #fcd34d;border-left:4px solid #d97706;border-radius:10px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:6px;">
        <h3 style="margin:0;font-size:15.5px;color:#92400e;">🔥 오늘의 김동호 강력 픽 Top ${topPicks.length} (언급 강도·신선도 최우선)</h3>
        <span style="font-size:12px;color:#78350f;">${d.total_count || topPicks.length}종목 중 김동호가 가장 강하게 강조한 핵심 후보만 압축했습니다</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px;">
        ${topPicks.map((s, idx) => {
          const isWait = s.action_type === 'wait_pullback';
          const actBg = isWait ? '#fef2f2' : (s.action_type === 'ready' ? '#ecfdf5' : '#fefce8');
          const actCol = isWait ? '#b91c1c' : (s.action_type === 'ready' ? '#047857' : '#a16207');
          const cd = s.code ? `(${s.code})` : '';
          return `
            <div style="background:#ffffff;border:1px solid #fde68a;border-radius:9px;padding:11px 12px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;cursor:pointer;" onclick="openStockAnalysis('${esc(s.code || '')}','${esc(s.name)}')">
                  <span style="display:inline-block;width:20px;height:20px;line-height:20px;text-align:center;border-radius:999px;background:#d97706;color:#ffffff;font-size:11px;font-weight:800;margin-right:2px;">${idx + 1}</span>
                  <strong style="font-size:14.5px;color:#0f172a;">${esc(s.name)}</strong>
                  ${quickChartBtnHtml(s.code, s.name, true)}
                  <span style="font-size:12px;color:#64748b;">${esc(cd)}</span>
                </div>
                ${_tbQuoteBadgeHtml(s, true)}
              </div>
              <div style="margin-bottom:5px;display:flex;gap:4px;flex-wrap:wrap;align-items:center;">
                <span style="font-size:11px;padding:2px 6px;border-radius:999px;background:#f1f5f9;color:#334155;font-weight:600;">${esc(s.sector || '')}</span>
                <span style="font-size:11px;padding:2px 7px;border-radius:6px;background:${actBg};color:${actCol};font-weight:700;">${esc(s.action_label || '')}</span>
                ${(s.conviction_reasons || []).map((r) => `<span style="font-size:10.5px;padding:2px 6px;border-radius:6px;background:#fff7ed;color:#c2410c;border:1px solid #fed7aa;">${esc(r)}</span>`).join('')}
              </div>
              ${s.price_info ? `<div style="font-size:12px;font-weight:700;color:#1d4ed8;margin-bottom:3px;">${esc(s.price_info)}</div>` : ''}
              <div style="font-size:12px;color:#334155;line-height:1.5;">${esc((s.chart_notes || '').slice(0, 120))}</div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  const newList = (d.new_stocks || []).filter(match);
  const newBlock = `
    <div style="margin-bottom:18px;padding:14px;background:#f0f7ff;border:1px solid #bfdbfe;border-left:4px solid #2563eb;border-radius:10px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;gap:6px;">
        <h3 style="margin:0;font-size:15.5px;color:#1e3a8a;">🆕 ${esc(d.date)} 처음 언급된 신규 종목 (${newList.length}종목)</h3>
        <span style="font-size:12px;color:#475569;">이전 방송에서 한 번도 안 나온 종목을 놓치지 않게 맨 위에 모았습니다</span>
      </div>
      ${newList.length
        ? newList.map((s) => _tbStockCardHtml(s, d.sectors_catalog, d.date, true)).join('')
        : '<div style="padding:10px;color:#64748b;font-size:12.5px;">조건에 맞는 신규 종목이 없습니다.</div>'}
    </div>
  `;

  const secBlocks = (d.sector_groups || []).map((g) => {
    const list = (g.stocks || []).filter(match);
    if (!list.length) return '';
    return `
      <div style="margin-bottom:16px;">
        <h4 style="margin:0 0 8px 0;font-size:14px;color:#0f172a;padding:6px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;display:flex;align-items:center;justify-content:space-between;">
          <span>${esc(g.icon || '📂')} ${esc(g.sector)}</span>
          <span style="font-size:12px;color:#64748b;font-weight:600;">${list.length}종목</span>
        </h4>
        ${list.map((s) => _tbStockCardHtml(s, d.sectors_catalog, d.date, false)).join('')}
      </div>
    `;
  }).join('');

  const priceTs = d.prices_updated_at || (DASH && DASH.prices_updated_at) || '';
  root.innerHTML = `
    ${_tbHeaderHtml()}
    <div style="margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
      <div>
        <strong style="font-size:15px;color:#0f172a;">${esc(d.date)} · ${esc(d.title)}</strong>
        <span style="margin-left:8px;font-size:12px;color:#64748b;">총 ${d.total_count}종목 · 신규 ${d.new_count}종목 · ${esc(d.engine || '')}${priceTs ? ` · 시세 ${esc(priceTs)}` : ''}</span>
      </div>
    </div>
    ${topPickBlock}
    ${newBlock}
    <div>
      <h3 style="margin:0 0 10px 0;font-size:15px;color:#0f172a;">📌 섹터별 전체 언급 종목</h3>
      ${secBlocks || '<div style="padding:16px;color:#64748b;">표시할 종목이 없습니다.</div>'}
    </div>
  `;
};

window.renderBriefingSectorBoard = function() {
  const root = $('todayBriefingRoot');
  if (!root || !TB_BOARD_DATA) return;
  const b = TB_BOARD_DATA;
  const kw = TB_SEARCH;
  const match = (s) => !kw || (s.name || '').toLowerCase().includes(kw) || (s.code || '').toLowerCase().includes(kw) || (s.sector || '').toLowerCase().includes(kw);

  const colsHtml = (b.sector_groups || []).map((g) => {
    const list = (g.stocks || []).filter(match);
    if (!list.length && kw) return '';
    const secOpts = (b.sectors_catalog || []).map((sec) =>
      `<option value="${esc(sec)}" ${sec === g.sector ? 'selected' : ''}>${esc(sec)}</option>`
    ).join('');
    return `
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #e2e8f0;">
          <strong style="font-size:13.5px;color:#0f172a;">${esc(g.icon || '📂')} ${esc(g.sector)}</strong>
          <span style="font-size:11.5px;padding:1px 7px;border-radius:999px;background:#ffffff;border:1px solid #cbd5e1;color:#334155;font-weight:700;">${list.length}</span>
        </div>
        ${list.length ? list.map((s) => `
          <div style="background:#ffffff;border:1px solid ${s.is_new_latest ? '#93c5fd' : '#e2e8f0'};border-radius:8px;padding:8px 10px;margin-bottom:6px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;cursor:pointer;" onclick="openStockAnalysis('${esc(s.code || '')}','${esc(s.name)}')">
                <strong style="font-size:13px;color:#0f172a;">${esc(s.name)}</strong>
                ${kairosMiniBtnHtml(s.code, s.name)}
                ${s.code ? `<span style="font-size:11px;color:#64748b;">(${esc(s.code)})</span>` : ''}
                ${_tbQuoteBadgeHtml(s, true)}
                ${s.is_new_latest ? '<span style="margin-left:2px;font-size:10.5px;padding:1px 5px;border-radius:4px;background:#dbeafe;color:#1d4ed8;font-weight:700;">🆕신규</span>' : ''}
              </div>
              <span style="font-size:11px;color:#475569;white-space:nowrap;">${s.appear_count}회 · ${esc((s.last_seen || '').slice(5))}</span>
            </div>
            ${s.price_info ? `<div style="font-size:11.5px;color:#1d4ed8;margin-top:2px;">${esc(s.price_info.slice(0, 70))}</div>` : ''}
            <div style="margin-top:5px;display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span style="font-size:11px;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;" title="${esc(s.chart_notes || '')}">${esc((s.chart_notes || '').slice(0, 48))}</span>
              <select onchange="moveBriefingStockSector('${esc(s.name)}', this.value)" title="섹터 재배치" style="padding:1px 4px;border:1px solid #cbd5e1;border-radius:5px;background:#f8fafc;color:#1e293b;font-size:11px;max-width:118px;">
                ${secOpts}
              </select>
            </div>
          </div>
        `).join('') : '<div style="font-size:11.5px;color:#94a3b8;padding:6px 2px;">종목 없음 (다른 섹터에서 이동 가능)</div>'}
      </div>
    `;
  }).join('');

  root.innerHTML = `
    ${_tbHeaderHtml()}
    <div style="margin-bottom:12px;font-size:12.5px;color:#475569;">
      대상 방송: <strong>${(b.covered_dates || []).length}회</strong> (${esc((b.covered_dates || []).slice(-1)[0] || '')} ~ ${esc((b.covered_dates || [])[0] || '')}) · 누적 종목 <strong>${b.total_stocks}종목</strong> — 각 종목 우측 드롭다운으로 섹터를 즉시 재배치할 수 있습니다.
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;align-items:start;">
      ${colsHtml}
    </div>
  `;
};

window.renderPullbackWaitingRoom = function() {
  const root = $('todayBriefingRoot');
  if (!root || !TB_PULLBACK_DATA) return;
  const p = TB_PULLBACK_DATA;
  const kw = TB_SEARCH;
  const list = (p.items || []).filter((s) => !kw || (s.name || '').toLowerCase().includes(kw) || (s.sector || '').toLowerCase().includes(kw) || (s.code || '').includes(kw));
  const c = p.counts || {};

  const fmtPct = (v) => {
    if (v === null || v === undefined) return '-';
    const col = v > 0 ? '#dc2626' : (v < 0 ? '#2563eb' : '#475569');
    return `<strong style="color:${col};">${v > 0 ? '+' : ''}${v.toFixed(1)}%</strong>`;
  };
  const fmtWon = (v) => (v ? Number(v).toLocaleString() + '원' : '-');

  const rowsHtml = list.map((s) => {
    const isBuy = s.zone === 'buy_zone';
    const rowBg = isBuy ? '#f0fdf4' : '#ffffff';
    return `
      <tr style="background:${rowBg};border-bottom:1px solid #e2e8f0;">
        <td style="padding:8px 10px;white-space:nowrap;">
          <span style="font-size:11.5px;font-weight:700;padding:2px 7px;border-radius:6px;background:${isBuy ? '#dcfce7' : '#f1f5f9'};color:${isBuy ? '#15803d' : '#334155'};">${esc(s.zone_label)}</span>
        </td>
        <td style="padding:8px 10px;cursor:pointer;" onclick="openStockAnalysis('${esc(s.code || '')}','${esc(s.name)}')">
          <strong style="color:#0f172a;">${esc(s.name)}</strong>
          ${kairosMiniBtnHtml(s.code, s.name)}
          ${s.code ? `<span style="font-size:11px;color:#64748b;">(${esc(s.code)})</span>` : ''}
          ${s.is_new ? '<span style="margin-left:4px;font-size:10px;padding:1px 5px;border-radius:4px;background:#dbeafe;color:#1d4ed8;font-weight:700;">🆕신규</span>' : ''}
          <div style="font-size:11px;color:#64748b;">${esc(s.sector)} · 언급 ${esc(s.mention_date.slice(5))}</div>
        </td>
        <td style="padding:8px 10px;text-align:right;white-space:nowrap;font-size:12.5px;">${fmtWon(s.base_price)}</td>
        <td style="padding:8px 10px;text-align:right;white-space:nowrap;font-size:12.5px;">
          ${fmtWon(s.cur_price)}
          ${s.candle_type === 'bear' ? '<span style="margin-left:3px;font-size:10px;color:#2563eb;">음봉</span>' : ''}
        </td>
        <td style="padding:8px 10px;text-align:right;white-space:nowrap;">${fmtPct(s.pct_from_base)}</td>
        <td style="padding:8px 10px;text-align:right;white-space:nowrap;font-size:12px;">${fmtPct(s.pct_from_peak)}</td>
        <td style="padding:8px 10px;font-size:11.5px;color:#334155;">
          ${(s.conviction_reasons || []).map((r) => `<span style="display:inline-block;margin:1px 3px 1px 0;padding:1px 5px;border-radius:4px;background:#fff7ed;color:#c2410c;font-size:10.5px;">${esc(r)}</span>`).join('')}
          <div style="color:#64748b;margin-top:2px;">${esc((s.chart_notes || '').slice(0, 72))}</div>
        </td>
      </tr>
    `;
  }).join('');

  root.innerHTML = `
    ${_tbHeaderHtml()}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px;">
      <div style="padding:11px 13px;background:#f0fdf4;border:1px solid #86efac;border-radius:9px;">
        <div style="font-size:11.5px;color:#166534;font-weight:700;">🟢 눌림목 진입 구간 (-5~-15%)</div>
        <div style="font-size:22px;font-weight:800;color:#15803d;">${c.buy_zone || 0}종목</div>
      </div>
      <div style="padding:11px 13px;background:#fefce8;border:1px solid #fde047;border-radius:9px;">
        <div style="font-size:11.5px;color:#854d0e;font-weight:700;">🟡 조정 임박 관찰</div>
        <div style="font-size:22px;font-weight:800;color:#a16207;">${c.near_zone || 0}종목</div>
      </div>
      <div style="padding:11px 13px;background:#eff6ff;border:1px solid #93c5fd;border-radius:9px;">
        <div style="font-size:11.5px;color:#1e40af;font-weight:700;">🔵 기준가 부근 대기</div>
        <div style="font-size:22px;font-weight:800;color:#1d4ed8;">${c.flat || 0}종목</div>
      </div>
      <div style="padding:11px 13px;background:#fef2f2;border:1px solid #fca5a5;border-radius:9px;">
        <div style="font-size:11.5px;color:#991b1b;font-weight:700;">🔴 상승 중 (추격 금지)</div>
        <div style="font-size:22px;font-weight:800;color:#dc2626;">${c.chasing || 0}종목</div>
      </div>
    </div>
    <div style="font-size:12px;color:#475569;margin-bottom:10px;">
      최근 12회 방송의 <strong>김동호 강력·신규 언급 종목</strong>을 언급일 종가와 실시간 대조합니다. (시세 기준: ${esc(p.prices_updated_at || '-')})
    </div>
    <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:9px;background:#ffffff;">
      <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
        <thead>
          <tr style="background:#f8fafc;border-bottom:1px solid #cbd5e1;color:#0f172a;">
            <th style="padding:8px 10px;text-align:left;">진입 상태</th>
            <th style="padding:8px 10px;text-align:left;">종목 (언급일)</th>
            <th style="padding:8px 10px;text-align:right;">언급일 종가</th>
            <th style="padding:8px 10px;text-align:right;">현재가</th>
            <th style="padding:8px 10px;text-align:right;">언급일 대비</th>
            <th style="padding:8px 10px;text-align:right;">고점 대비</th>
            <th style="padding:8px 10px;text-align:left;">김동호 강조 근거</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="7" style="padding:20px;text-align:center;color:#64748b;">표시할 종목이 없습니다.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
};

window.renderBriefingScorecard = function() {
  const root = $('todayBriefingRoot');
  if (!root || !TB_SCORECARD_DATA) return;
  const sc = TB_SCORECARD_DATA;
  const sm = sc.summary || {};
  const kw = TB_SEARCH;
  const recs = (sc.records || []).filter((r) => !kw || (r.name || '').toLowerCase().includes(kw) || (r.sector || '').toLowerCase().includes(kw) || (r.code || '').includes(kw));

  const fmtRet = (v) => {
    if (v === null || v === undefined) return '<span style="color:#94a3b8;">-</span>';
    const col = v > 0 ? '#dc2626' : (v < 0 ? '#2563eb' : '#475569');
    return `<strong style="color:${col};">${v > 0 ? '+' : ''}${v.toFixed(1)}%</strong>`;
  };

  const secCards = (sc.sector_stats || []).map((st) => `
    <div style="padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
      <div style="font-size:12.5px;font-weight:700;color:#0f172a;margin-bottom:4px;">${esc(st.icon)} ${esc(st.sector)} (${st.count})</div>
      <div style="font-size:12px;color:#334155;">승률 <strong>${st.win_rate}%</strong> · 현재 ${fmtRet(st.avg_now)} · 최고 ${fmtRet(st.avg_max)}</div>
    </div>
  `).join('');

  const rowsHtml = recs.map((r) => `
    <tr style="border-bottom:1px solid #f1f5f9;">
      <td style="padding:7px 10px;white-space:nowrap;font-size:12px;color:#475569;">${esc(r.first_date)}</td>
      <td style="padding:7px 10px;cursor:pointer;" onclick="openStockAnalysis('${esc(r.code || '')}','${esc(r.name)}')">
        <strong style="color:#0f172a;">${esc(r.name)}</strong>
        ${kairosMiniBtnHtml(r.code, r.name)}
        <span style="font-size:11px;color:#64748b;">(${esc(r.code)})</span>
      </td>
      <td style="padding:7px 10px;font-size:11.5px;color:#334155;">${esc(r.sector)}</td>
      <td style="padding:7px 10px;text-align:right;font-size:12px;">${Number(r.base_price).toLocaleString()}원</td>
      <td style="padding:7px 10px;text-align:right;font-size:12px;">${Number(r.cur_price).toLocaleString()}원</td>
      <td style="padding:7px 10px;text-align:right;">${fmtRet(r.ret_5d)}</td>
      <td style="padding:7px 10px;text-align:right;">${fmtRet(r.ret_15d)}</td>
      <td style="padding:7px 10px;text-align:right;">${fmtRet(r.ret_now)}</td>
      <td style="padding:7px 10px;text-align:right;">${fmtRet(r.max_ret)}</td>
    </tr>
  `).join('');

  root.innerHTML = `
    ${_tbHeaderHtml()}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:14px;">
      <div style="padding:11px 13px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;">
        <div style="font-size:11.5px;color:#475569;">검증 종목 (1영업일+ 경과)</div>
        <div style="font-size:21px;font-weight:800;color:#0f172a;">${sm.matured_count || 0} / ${sm.total_tracked || 0}종목</div>
      </div>
      <div style="padding:11px 13px;background:#f0fdf4;border:1px solid #86efac;border-radius:9px;">
        <div style="font-size:11.5px;color:#166534;">최초 언급 이후 승률</div>
        <div style="font-size:21px;font-weight:800;color:#15803d;">${sm.win_rate || 0}% <span style="font-size:12px;font-weight:600;">(${sm.win_count || 0}승)</span></div>
      </div>
      <div style="padding:11px 13px;background:#eff6ff;border:1px solid #93c5fd;border-radius:9px;">
        <div style="font-size:11.5px;color:#1e40af;">평균 현재 수익률</div>
        <div style="font-size:21px;font-weight:800;">${fmtRet(sm.avg_now || 0)}</div>
      </div>
      <div style="padding:11px 13px;background:#fff7ed;border:1px solid #fdba74;border-radius:9px;">
        <div style="font-size:11.5px;color:#9a3412;">평균 최고 도달 수익률</div>
        <div style="font-size:21px;font-weight:800;">${fmtRet(sm.avg_max || 0)}</div>
      </div>
    </div>
    <h4 style="margin:0 0 8px 0;font-size:13.5px;color:#0f172a;">📊 섹터별 최초 언급 성적</h4>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px;margin-bottom:16px;">
      ${secCards || '<div style="color:#64748b;font-size:12px;">집계 데이터 부족</div>'}
    </div>
    <h4 style="margin:0 0 8px 0;font-size:13.5px;color:#0f172a;">📋 종목별 최초 언급 수익률 추적 (${recs.length}종목 · 시세 기준 ${esc(sc.prices_updated_at || '-')})</h4>
    <div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:9px;background:#ffffff;">
      <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
        <thead>
          <tr style="background:#f8fafc;border-bottom:1px solid #cbd5e1;color:#0f172a;">
            <th style="padding:8px 10px;text-align:left;">최초 언급일</th>
            <th style="padding:8px 10px;text-align:left;">종목명</th>
            <th style="padding:8px 10px;text-align:left;">섹터</th>
            <th style="padding:8px 10px;text-align:right;">언급일 종가</th>
            <th style="padding:8px 10px;text-align:right;">현재가</th>
            <th style="padding:8px 10px;text-align:right;">+5영업일</th>
            <th style="padding:8px 10px;text-align:right;">+15영업일</th>
            <th style="padding:8px 10px;text-align:right;">현재 수익률</th>
            <th style="padding:8px 10px;text-align:right;">최고 수익률</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="9" style="padding:20px;text-align:center;color:#64748b;">추적 가능한 종목이 없습니다.</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
};
