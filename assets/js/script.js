/* ============================================================
   着物観光地LP - スクリプト
   - 観光地データ読込
   - 検索バー（FV/グリッド）
   - ピル季節推し
   - エリアタブ
   - グリッドフィルタ/ソート/ページング
   - スクロールイン演出
   - カウントアップ
   ============================================================ */

const DATA_URL = 'assets/data/spots.json';
const PAGE_SIZE = 20;

let spots = [];
let filteredSpots = [];
let displayCount = PAGE_SIZE;

/* ============================================================
   季節推しデータ（月ごと）
   ============================================================ */
const SEASON_PILLS = {
  1:  ['kyoto-gion', 'asakusa', 'kamakura'],
  2:  ['kyoto-gion', 'kamakura', 'hida-takayama'],
  3:  ['kyoto-gion', 'kamakura', 'hida-takayama'],
  4:  ['kyoto-arashiyama', 'asakusa', 'kawagoe'],
  5:  ['kamakura', 'kyoto-arashiyama', 'kanazawa'],
  6:  ['kamakura', 'kyoto-arashiyama', 'dazaifu'],
  7:  ['beppu', 'hakodate', 'asakusa'],
  8:  ['beppu', 'hakodate', 'asakusa'],
  9:  ['kyoto-arashiyama', 'nara', 'kanazawa'],
  10: ['kyoto-arashiyama', 'hida-takayama', 'kamakura'],
  11: ['kyoto-arashiyama', 'hida-takayama', 'kamakura'],
  12: ['asakusa', 'kyoto-gion', 'ginza'],
};

const POPULAR_PILLS = ['asakusa', 'kyoto-gion', 'kamakura'];

/* ============================================================
   起動
   ============================================================ */
document.addEventListener('DOMContentLoaded', async () => {
  await loadSpots();
  initFvSearch();
  initFvPills();
  initAreaTabs();
  initGridSearch();
  initGridFilters();
  initLoadMore();
  initScrollFadeIn();
  initStatsCount();
  initHeaderScroll();
  renderGrid();
});

/* ============================================================
   データ読込
   ============================================================ */
async function loadSpots() {
  // file:// プロトコル対応：window.SPOTS（spots-data.js）から読込
  // ローカルサーバー経由なら fetch も使用可能
  if (window.SPOTS && Array.isArray(window.SPOTS)) {
    spots = window.SPOTS;
    filteredSpots = [...spots];
    const totalEl = document.getElementById('totalCount');
    if (totalEl) totalEl.textContent = spots.length;
    return;
  }
  // フォールバック：fetch（ローカルサーバー時のみ動作）
  try {
    const res = await fetch(DATA_URL);
    spots = await res.json();
    filteredSpots = [...spots];
    const totalEl = document.getElementById('totalCount');
    if (totalEl) totalEl.textContent = spots.length;
  } catch (e) {
    console.error('観光地データの読込に失敗しました。spots-data.js が読み込まれているか確認してください。', e);
  }
}

/* ============================================================
   FV検索バー
   ============================================================ */
function initFvSearch() {
  const input = document.getElementById('searchInput');
  const suggest = document.getElementById('searchSuggest');
  if (!input || !suggest) return;

  let debounceTimer;
  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => updateSuggest(input.value, suggest), 150);
  });

  input.addEventListener('focus', () => {
    if (input.value) updateSuggest(input.value, suggest);
  });

  document.addEventListener('click', (e) => {
    if (!input.contains(e.target) && !suggest.contains(e.target)) {
      suggest.classList.remove('is-open');
    }
  });
}

function updateSuggest(q, suggestEl) {
  q = q.trim();
  if (!q) {
    suggestEl.classList.remove('is-open');
    return;
  }

  const hits = searchSpots(q).slice(0, 8);
  if (hits.length === 0) {
    suggestEl.innerHTML = `
      <div class="suggest-empty">
        「${escapeHtml(q)}」に該当する観光地は見つかりませんでした。<br>
        <a href="#area" style="color:var(--c-accent);font-weight:500">エリアから探す →</a>
      </div>
    `;
    suggestEl.classList.add('is-open');
    return;
  }

  suggestEl.innerHTML = hits.map(s => `
    <div class="suggest-item" role="option" data-id="${s.id}" tabindex="0">
      <div>
        <div class="suggest-name">${escapeHtml(s.name)}</div>
        <div class="suggest-meta">${escapeHtml(s.prefecture)} / ${escapeHtml(s.area)}${s.store_count ? ` ・ ${s.store_count}店舗` : ''}</div>
      </div>
      <span style="color:var(--c-text-muted);font-size:18px">→</span>
    </div>
  `).join('');

  suggestEl.classList.add('is-open');

  suggestEl.querySelectorAll('.suggest-item').forEach(item => {
    item.addEventListener('click', () => {
      const id = item.dataset.id;
      const spot = spots.find(s => s.id === id);
      if (spot && spot.status === 'published') {
        // 本来は記事URLへ遷移
        // window.location.href = `/${spot.slug}/`;
        alert(`記事へ遷移：${spot.name}\n（モック：実装時は記事ページへ）`);
      } else {
        alert(`${spot.name} は近日公開予定です`);
      }
    });
  });
}

/* 検索ロジック：完全一致→前方一致→部分一致→かな部分一致 */
function searchSpots(q) {
  const lq = q.toLowerCase();
  const score = (s) => {
    const name = s.name.toLowerCase();
    const kana = s.kana.toLowerCase();
    const pref = s.prefecture.toLowerCase();
    const area = s.area.toLowerCase();
    if (name === lq || kana === lq) return 1;
    if (name.startsWith(lq) || kana.startsWith(lq)) return 2;
    if (name.includes(lq) || kana.includes(lq)) return 3;
    if (pref.includes(lq) || area.includes(lq)) return 4;
    return 99;
  };
  return spots
    .map(s => ({ s, score: score(s) }))
    .filter(x => x.score < 99)
    .sort((a, b) => a.score - b.score)
    .map(x => x.s);
}

/* ============================================================
   FV ピル（季節推し＋人気観光地）
   ============================================================ */
function initFvPills() {
  const container = document.getElementById('fvPills');
  if (!container) return;

  const month = new Date().getMonth() + 1;
  const seasonIds = SEASON_PILLS[month] || SEASON_PILLS[6];
  const popularIds = POPULAR_PILLS;

  // 季節推し3つ＋人気3つ
  const seasonSpots = seasonIds.map(id => spots.find(s => s.id === id)).filter(Boolean);
  const popularSpots = popularIds.map(id => spots.find(s => s.id === id)).filter(Boolean);

  const seasonHtml = seasonSpots.map(s => `
    <button class="pill pill-season" data-id="${s.id}">
      <span class="pill-tag">今月のおすすめ</span>
      <span>${escapeHtml(s.name)}</span>
    </button>
  `).join('');

  const popularHtml = popularSpots.map(s => `
    <button class="pill pill-popular" data-id="${s.id}">
      <span class="pill-tag">人気</span>
      <span>${escapeHtml(s.name)}</span>
    </button>
  `).join('');

  container.innerHTML = seasonHtml + popularHtml;

  container.querySelectorAll('.pill').forEach(p => {
    p.addEventListener('click', () => {
      const id = p.dataset.id;
      const spot = spots.find(s => s.id === id);
      if (spot) alert(`記事へ遷移：${spot.name}\n（モック：実装時は記事ページへ）`);
    });
  });
}

/* ============================================================
   エリアタブ（17件以上の公開済み親観光地を表示）
   ============================================================ */
function initAreaTabs() {
  const tabs = document.querySelectorAll('.area-tab');
  const content = document.getElementById('areaContent');
  if (!tabs.length || !content) return;

  function render(area) {
    let list = spots.filter(s => s.type === 'main' && s.status === 'published');
    if (area !== 'all') list = list.filter(s => s.area === area);

    if (list.length === 0) {
      content.innerHTML = '<p style="text-align:center;color:var(--c-text-muted);grid-column:1/-1">このエリアには公開済みの観光地がありません</p>';
      return;
    }

    content.innerHTML = list.map(s => renderSpotCard(s)).join('');
  }

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => {
        t.classList.remove('is-active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('is-active');
      tab.setAttribute('aria-selected', 'true');
      render(tab.dataset.area);
    });
  });

  render('all');
}

/* ============================================================
   グリッド検索
   ============================================================ */
function initGridSearch() {
  const input = document.getElementById('gridSearch');
  if (!input) return;
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      applyFilters();
      renderGrid();
    }, 200);
  });
}

/* ============================================================
   グリッドフィルタ/ソート
   ============================================================ */
function initGridFilters() {
  ['filterArea', 'filterStatus', 'filterType', 'sortOrder'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('change', () => {
        applyFilters();
        displayCount = PAGE_SIZE;
        renderGrid();
      });
    }
  });
}

function applyFilters() {
  const q = document.getElementById('gridSearch')?.value.trim().toLowerCase() || '';
  const area = document.getElementById('filterArea')?.value || 'all';
  const status = document.getElementById('filterStatus')?.value || 'all';
  const type = document.getElementById('filterType')?.value || 'all';
  const sort = document.getElementById('sortOrder')?.value || 'popular';

  filteredSpots = spots.filter(s => {
    if (area !== 'all' && s.area !== area) return false;
    if (status !== 'all' && s.status !== status) return false;
    if (type !== 'all' && s.type !== type) return false;
    if (q) {
      const hit = s.name.toLowerCase().includes(q)
        || s.kana.toLowerCase().includes(q)
        || s.prefecture.toLowerCase().includes(q)
        || s.area.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  filteredSpots.sort((a, b) => {
    switch (sort) {
      case 'kana':
        return a.kana.localeCompare(b.kana, 'ja');
      case 'price_asc':
        return (a.min_price ?? Infinity) - (b.min_price ?? Infinity);
      case 'rating_desc':
        return (b.rating ?? 0) - (a.rating ?? 0);
      case 'popular':
      default:
        return (a.popular_rank ?? Infinity) - (b.popular_rank ?? Infinity);
    }
  });
}

/* ============================================================
   グリッド描画
   ============================================================ */
function renderGrid() {
  applyFilters();
  const container = document.getElementById('gridContainer');
  if (!container) return;

  const visible = filteredSpots.slice(0, displayCount);
  container.innerHTML = visible.map(s => renderSpotCard(s)).join('');

  // 件数表示
  const countEl = document.getElementById('gridResultCount');
  if (countEl) {
    countEl.textContent = `${filteredSpots.length}件の観光地が見つかりました（${visible.length}件表示中）`;
  }

  // もっと見るボタン
  const moreBtn = document.getElementById('loadMore');
  const remainEl = document.getElementById('remainingCount');
  const remain = filteredSpots.length - visible.length;
  if (moreBtn) {
    if (remain <= 0) {
      moreBtn.style.display = 'none';
    } else {
      moreBtn.style.display = '';
      if (remainEl) remainEl.textContent = `（残り${remain}件）`;
    }
  }
}

function renderSpotCard(s) {
  const isComingSoon = s.status === 'coming_soon';
  const isAround = s.type === 'around';

  const classes = ['spot-card'];
  if (isAround) classes.push('is-around');
  if (isComingSoon) classes.push('is-coming-soon');

  const tag = isAround ? '' : '';
  const areaText = isAround
    ? `${s.parent_name}`
    : `${s.prefecture}・${s.area}`;

  const meta = isComingSoon
    ? '<div class="spot-card-meta"><span style="color:var(--c-text-muted);font-size:11px">公開予定</span></div>'
    : `<div class="spot-card-meta">
        ${s.rating ? `<span class="meta-rating">★ ${s.rating}</span>` : ''}
        ${s.store_count ? `<span class="meta-stores">${s.store_count}店舗</span>` : ''}
        ${s.min_price ? `<span class="meta-price">¥${s.min_price.toLocaleString()}〜</span>` : ''}
      </div>`;

  return `
    <a class="${classes.join(' ')}" href="${isComingSoon ? '#' : '#'}" data-id="${s.id}">
      <div class="spot-card-img">
        <img src="${s.thumbnail}" alt="${escapeHtml(s.name)}" loading="lazy" onerror="this.style.background='var(--c-bg-alt)';this.removeAttribute('src')" />
      </div>
      <div class="spot-card-body">
        <h3 class="spot-card-name">${escapeHtml(s.name)}</h3>
        <p class="spot-card-area">${escapeHtml(areaText)}</p>
        ${meta}
      </div>
    </a>
  `;
}

/* ============================================================
   もっと見る
   ============================================================ */
function initLoadMore() {
  const btn = document.getElementById('loadMore');
  if (!btn) return;
  btn.addEventListener('click', () => {
    displayCount += PAGE_SIZE;
    renderGrid();
  });
}

/* ============================================================
   スクロールフェードイン
   ============================================================ */
function initScrollFadeIn() {
  document.querySelectorAll('section').forEach(sec => sec.classList.add('fade-in'));
  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll('.fade-in').forEach(el => el.classList.add('is-visible'));
    return;
  }
  const obs = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('is-visible');
        obs.unobserve(e.target);
      }
    });
  }, { threshold: .15 });
  document.querySelectorAll('.fade-in').forEach(el => obs.observe(el));
}

/* ============================================================
   数字カウントアップ
   ============================================================ */
function initStatsCount() {
  const nums = document.querySelectorAll('.stat-num');
  if (!nums.length) return;
  if (!('IntersectionObserver' in window)) {
    nums.forEach(n => animateNumber(n));
    return;
  }
  const obs = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        animateNumber(e.target);
        obs.unobserve(e.target);
      }
    });
  }, { threshold: .5 });
  nums.forEach(n => obs.observe(n));
}

function animateNumber(el) {
  const target = parseFloat(el.dataset.count);
  const decimal = parseInt(el.dataset.decimal || '0');
  const prefix = el.dataset.prefix || '';
  const suffix = el.dataset.suffix || '';
  const duration = 1400;
  const start = performance.now();
  function step(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const v = target * eased;
    el.textContent = prefix + v.toFixed(decimal) + suffix;
    if (progress < 1) requestAnimationFrame(step);
    else el.textContent = prefix + target.toFixed(decimal) + suffix;
  }
  requestAnimationFrame(step);
}

/* ============================================================
   ヘッダースクロール挙動
   ============================================================ */
function initHeaderScroll() {
  const header = document.getElementById('siteHeader');
  if (!header) return;
  let lastY = 0;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (y > 80) header.style.boxShadow = 'var(--shadow-sm)';
    else header.style.boxShadow = 'none';
    lastY = y;
  });
}

/* ============================================================
   ユーティリティ
   ============================================================ */
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[m]);
}
