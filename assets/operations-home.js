(function () {
  'use strict';

  const beijing = 'Asia/Shanghai';
  const eastern = 'America/New_York';
  const hour = 3600000;
  const day = 24 * hour;
  const now = new Date();
  const currencyLabels = { USD: '美元', CAD: '加元', AUD: '澳元' };
  const cyclingPoints = {
    'us-east': ['America/New_York', '美国', 'us/'],
    'us-west': ['America/Los_Angeles', '美国', 'us/'],
    'ca-ontario': ['America/Toronto', '加拿大', 'ca/'],
    'ca-british-columbia-vancouver': ['America/Vancouver', '加拿大', 'ca/'],
    'au-east': ['Australia/Sydney', '澳大利亚', 'au/'],
    'au-south': ['Australia/Melbourne', '澳大利亚', 'au/']
  };
  const byId = id => document.getElementById(id);
  const dateIn = (date, timeZone) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(date);
  const dayOfWeek = date => new Date(date + 'T00:00:00Z').getUTCDay();

  function addDays(date, change) {
    return new Date(Date.parse(date + 'T00:00:00Z') + change * day).toISOString().slice(0, 10);
  }

  function formatStamp(date) {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: beijing, month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(date);
  }

  function parseStamp(value) {
    const normalized = typeof value === 'string' ? value.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC$/, '$1T$2:00Z') : '';
    return new Date(Date.parse(normalized));
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function setStatus(name, label, tone, dateText) {
    const badge = byId('home' + name + 'Status');
    badge.textContent = label;
    badge.dataset.tone = tone;
    byId('home' + name + 'Date').textContent = dateText;
  }

  function weatherStatus(data) {
    const rows = data?.today_data?.regions || {};
    const stamp = parseStamp(data?.today_data?.generated_at);
    const current = row => row && !row.stale && Number.isFinite(row.current?.temperature);
    const healthy = Object.fromEntries(Object.entries(rows).filter(([, row]) => current(row)));
    const plannedKeys = new Set(Object.values(data?.countries || {}).flatMap(country => country.region_keys || []));
    const planned = plannedKeys.size || Object.keys(rows).length;
    if (!Number.isFinite(+stamp) || !planned) {
      setStatus('Weather', '暂无快照', 'warn', '未读到天气更新日期');
      byId('homeTrendNote').textContent = '暂无可用天气快照';
      return null;
    }
    const updated = plannedKeys.size ? [...plannedKeys].filter(key => healthy[key]).length : Object.keys(healthy).length;
    const fresh = now - stamp <= 36 * hour;
    const label = !fresh ? '沿用旧快照' : updated === planned ? '已更新' : '部分待更新';
    setStatus('Weather', label, fresh && updated === planned ? 'ok' : 'warn',
      formatStamp(stamp) + ' 北京时间 · ' + updated + ' / ' + planned + ' 点');
    if (label !== '已更新') byId('homeTrendNote').textContent = '天气快照 ' + (data.today || dateIn(stamp, beijing)) + ' · ' + label;
    return fresh ? healthy : null;
  }

  function fxStatus(data) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data?.latest_date || '')) {
      setStatus('Fx', '暂无报价', 'warn', '未读到参考汇率日期');
      return false;
    }
    const age = Date.parse(dateIn(now, beijing)) - Date.parse(data.latest_date);
    const fresh = age <= 7 * day;
    setStatus('Fx', fresh ? '工作日报价' : '报价待更新', fresh ? 'neutral' : 'warn',
      data.latest_date + ' · 欧洲央行参考价');
    return fresh;
  }

  function expectedNewsDate() {
    const beijingDate = dateIn(now, beijing);
    const weekday = dayOfWeek(beijingDate);
    if (weekday === 1) return addDays(beijingDate, -1);
    const sinceFriday = weekday === 0 ? 2 : weekday === 6 ? 1 : 0;
    const reference = new Date(+now - sinceFriday * day);
    return addDays(dateIn(reference, eastern), -1);
  }

  function newsStatus(edition) {
    const note = byId('homeNewsNote');
    const coverage = edition?.coverage;
    if (!coverage?.start || !coverage.end) {
      setStatus('News', '暂不可用', 'warn', '未读到简报覆盖日期');
      note.textContent = '可打开新闻页查看最近保留的简报。';
      return null;
    }
    const degraded = (edition.source_runs || []).filter(run => run.status !== 'ok' || run.warning);
    const old = coverage.end < expectedNewsDate();
    const label = old ? '等待新一期' : degraded.length ? '部分来源待补' : '已更新';
    const coveragePeriod = coverage.start === coverage.end ? coverage.start : coverage.start + ' 至 ' + coverage.end;
    setStatus('News', label, old || degraded.length ? 'warn' : 'ok', coveragePeriod + ' · 美东时间');
    const generated = parseStamp(edition.generated_at);
    const lastUpdate = Number.isFinite(+generated) ? '上次生成 ' + formatStamp(generated) + '（北京时间）。' : '';
    const sources = degraded.map(run => run.name || run.id).filter(Boolean);
    const gap = sources.length ? '待核对来源：' + sources.join('、') + '。' : '';
    note.textContent = lastUpdate + gap + (old ? '当前展示最近保留的简报。' :
      !gap && edition.source_runs?.length ? '本期记录的来源均已通过采集检查。' : '');
    return old ? null : new Set(degraded.map(run => run.id));
  }

  function dateIndices(daily, dates) {
    return dates.map(value => daily?.dates?.indexOf(value) ?? -1);
  }

  function snowItem(rows) {
    const point = rows['ca-british-columbia'];
    if (!point) return null;
    const localDate = dateIn(now, 'America/Vancouver');
    const dates = [1, 2, 3].map(offset => addDays(localDate, offset));
    const indices = dateIndices(point.daily, dates);
    const amounts = indices.map(i => point.daily?.snowfall?.[i]);
    if (!amounts.every(value => Number.isFinite(value) && value >= 0)) return null;
    const cm = amounts.reduce((sum, inches) => sum + inches, 0) * 2.54;
    if (cm < 5) return null;
    return {
      id: 'whistler-snow', tone: 'weather', rank: 40, topic: '加拿大 · 不列颠哥伦比亚省',
      title: '惠斯勒未来 3 天预计有新增降雪', badge: '滑雪内容排期',
      action: '可提前准备滑雪与保暖内容，发布前核对最新预报及雪场公告。',
      details: dates[0] + ' 至 ' + dates[2] + '（当地日期），惠斯勒代表点累计新增降雪约 ' + Math.round(cm) + ' cm。',
      url: 'ca/#forecastWrap', linkText: '查看加拿大预报'
    };
  }

  function cyclingItem(rows) {
    const candidates = [];
    for (const [key, [zone, country, url]] of Object.entries(cyclingPoints)) {
      const point = rows[key];
      if (!point?.daily?.dates) continue;
      const today = dateIn(now, zone);
      point.daily.dates.forEach((date, i) => {
        if (date <= today || date > addDays(today, 7) || ![0, 6].includes(dayOfWeek(date))) return;
        const daily = point.daily;
        const values = [daily.temp_max?.[i], daily.temp_min?.[i], daily.precipitation?.[i], daily.windgusts_max?.[i]];
        if (!values.every(Number.isFinite)) return;
        const [highF, lowF, rainIn, gustMph] = values;
        const high = (highF - 32) * 5 / 9;
        const low = (lowF - 32) * 5 / 9;
        const rain = rainIn * 25.4;
        const gust = gustMph * 1.609344;
        if (high < 14 || high > 27 || low < 5 || rain < 0 || rain > 1 || gust < 0 || gust > 30) return;
        candidates.push({ date, high, low, rain, gust, point, country, url });
      });
    }
    candidates.sort((a, b) => a.date.localeCompare(b.date) || a.rain - b.rain || a.gust - b.gust);
    const match = candidates[0];
    if (!match) return null;
    const { date, high, low, rain, gust, point, country, url } = match;
    const city = point.city_zh || point.city;
    return {
      id: 'cycling-weekend', tone: 'weather', rank: 20, topic: country + ' · ' + (point.region_zh || city),
      title: city + '周末预报适合关注骑行内容', badge: date.slice(5) + ' 当地日期',
      action: '可提前准备本地骑行内容，发布或投放前复核逐时预报。',
      details: date + '（当地日期）预报 ' + Math.round(low) + '–' + Math.round(high) +
        '°C，降水 ' + rain.toFixed(1) + ' mm，最大阵风约 ' + Math.round(gust) + ' km/h。筛选依据为日预报。',
      url: url + '#forecastWrap', linkText: '查看监测点预报'
    };
  }

  function fxItem(data) {
    const changes = Object.entries(data.currencies || {}).filter(([code, row]) =>
      currencyLabels[code] && Number.isFinite(row.month_change_pct) && Number.isFinite(row.per_10000_change_cny));
    changes.sort((a, b) => Math.abs(b[1].month_change_pct) - Math.abs(a[1].month_change_pct));
    const largest = changes[0];
    if (!largest || Math.abs(largest[1].month_change_pct) < 0.5) return null;
    const [code, quote] = largest;
    const name = currencyLabels[code];
    const amount = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(Math.abs(quote.per_10000_change_cny));
    const positive = quote.month_change_pct > 0;
    return {
      id: 'fx-' + code, tone: 'fx', rank: 30, topic: '汇率 · ' + name + '兑人民币',
      title: name + '参考价较月初' + (positive ? '上升 ' : '下降 ') + Math.abs(quote.month_change_pct).toFixed(2) + '%',
      badge: '回款测算', action: '按 1 万' + name + '估算，较月初' + (positive ? '多' : '少') + '折合 ¥' + amount + '。',
      details: '参考日期 ' + data.latest_date + '。以当月第一个有效报价为基准，实际到账以结算渠道为准。',
      url: 'fx/', linkText: '查看汇率走势'
    };
  }

  function safeNewsUrl(url) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' ? parsed.href : null;
    } catch { return null; }
  }

  function newsItems(edition, degraded) {
    const today = dateIn(now, eastern);
    const editionAge = now - parseStamp(edition.generated_at);
    const seen = new Set();
    const candidates = [];
    for (const item of edition.items || []) {
      const url = safeNewsUrl(item.url);
      const fact = item.fact_zh || item.title;
      const action = item.action_zh || item.impact_zh;
      if (!url || !fact || !action || seen.has(url) || degraded.has(item.source)) continue;
      if (!['critical', 'high'].includes(item.priority) && !item.emergency_push) continue;
      const endDate = item.active_until || item.deadline_date;
      if (endDate && endDate.slice(0, 10) < today) continue;
      const urgent = item.priority === 'critical' || item.emergency_push === true;
      const subject = [item.title, item.fact_zh].filter(Boolean).join(' ');
      const n = item.source;
      const topicMatches = /(?:\bbicycles?\b|\be-?bikes?\b|\bcycling\b|\bbike helmets?\b|\bsnowboards?\b|\bski(?:s|ing)?\b|\boutdoor (?:gear|equipment)\b)/i.test(subject);
      const platformMatches = /\b(?:FBA|fulfillment|inventory|fees?|shipment|insurance|compliance|reimbursement)\b|入仓|库存|保险|费用/i.test(subject);
      const tradeMatches = /\b(?:de minimis|tariffs?|section 301|section 232|customs procedures?|entry procedures?|forced labor)\b|关税|海关/i.test(subject);
      const ongoing = ['deadline_approaching', 'effective_in_window', 'active_window', 'updated_in_window'].includes(item.monitoring_reason);
      const relevant = (n === 'nws' && urgent && item.status === 'active_alert' && editionAge >= 0 && editionAge <= 12 * hour) ||
        n === 'port_la' ||
        (n === 'ongoing_watchlist' && (ongoing || item.monitoring_reason === 'new_publication')) ||
        (n === 'amazon_seller_news' && platformMatches) ||
        (n === 'cpsc' && topicMatches) ||
        (['federal_register', 'ustr'].includes(n) && tradeMatches);
      if (!relevant) continue;
      seen.add(url);
      candidates.push({
        id: item.id || url, tone: 'news', rank: urgent ? 90 : 55,
        topic: '美国 · ' + (item.category_zh || '新闻'),
        title: fact, badge: item.status_zh || '业务关注', action,
        details: [item.source_name, item.published_date_et && '首次发布 ' + item.published_date_et + '（美东时间）',
          item.effective_date && '生效日期 ' + item.effective_date,
          item.deadline_date && '截止日期 ' + item.deadline_date].filter(Boolean).join(' · '),
        url, linkText: '查看来源'
      });
    }
    return candidates.sort((a, b) => b.rank - a.rank).slice(0, 2);
  }

  function renderCards(cards, newsPending) {
    const list = byId('homeFocusList');
    const opened = new Set([...list.querySelectorAll('details[open]')].map(item => item.dataset.item));
    const visible = cards.filter(Boolean).sort((a, b) => b.rank - a.rank).slice(0, 4);
    if (!visible.length) {
      list.replaceChildren(element('p', 'home-empty', newsPending ? '正在读取新闻。' : '当前可用数据中暂无达到关注条件的新增事项。'));
      return;
    }
    list.replaceChildren(...visible.map(card => {
      const node = element('details', 'home-focus-card');
      node.dataset.item = card.id;
      node.dataset.tone = card.tone;
      node.open = opened.has(card.id);
      const summary = element('summary');
      const copy = element('span', 'home-card-copy');
      copy.append(element('span', 'home-card-topic', card.topic), element('strong', 'home-card-title', card.title),
        element('span', 'home-card-action', card.action));
      const side = element('span', 'home-card-side');
      side.append(element('span', 'home-card-badge', card.badge), element('span', 'home-card-open', '详情'));
      summary.append(copy, side);
      const detail = element('div', 'home-card-detail');
      const link = element('a', 'home-card-source', card.linkText);
      link.href = card.url;
      if (card.tone === 'news') {
        link.target = '_blank';
        link.rel = 'noopener';
      }
      detail.append(element('p', '', card.details), link);
      node.append(summary, detail);
      return node;
    }));
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }

  async function loadNews() {
    if (location.protocol === 'file:') {
      await loadScript('assets/news-data.js');
      return window.NEWS_DATA?.latest;
    }
    const response = await fetch('assets/news-data.json');
    if (!response.ok) throw new Error('News snapshot is unavailable');
    return (await response.json()).latest;
  }

  function setupMap() {
    const heading = byId('homeMapHeading');
    const map = byId('weatherMapGrid');
    const buttons = document.querySelectorAll('[data-weather-map-mode]');
    const note = byId('weatherMapNote');

    async function loadMap() {
      map.dataset.weatherMapStatus = 'loading';
      try {
        if (!window.WEATHER_DATA) throw new Error('Weather snapshot is unavailable');
        await Promise.all([loadScript('assets/vendor/echarts.min.js'), loadScript('assets/weather-maps.js')]);
        await loadScript('assets/weather-map.js');
        if (map.dataset.weatherMapStatus === 'ready') buttons.forEach(button => { button.disabled = false; });
      } catch {
        map.dataset.weatherMapStatus = 'error';
        map.replaceChildren(element('p', 'weather-map-error', '天气地图暂时无法加载。'));
        note.textContent = '可从国家页面查看各监测点预报。';
      }
    }

    if (!('IntersectionObserver' in window)) {
      loadMap();
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      loadMap();
    }, { rootMargin: '90px 0px' });
    observer.observe(heading);
    observer.observe(map);
  }

  byId('homeToday').textContent = new Intl.DateTimeFormat('zh-CN', {
    timeZone: beijing, year: 'numeric', month: 'long', day: 'numeric', weekday: 'short'
  }).format(now) + ' · 北京时间';
  const weather = weatherStatus(window.WEATHER_DATA);
  const fx = window.FX_DATA;
  const localCards = [
    weather && (snowItem(weather) || cyclingItem(weather)),
    fxStatus(fx) && fxItem(fx)
  ];
  renderCards(localCards, true);
  loadNews().then(edition => {
    const degraded = newsStatus(edition);
    renderCards(degraded ? [...newsItems(edition, degraded), ...localCards] : localCards, false);
  }).catch(() => {
    newsStatus(null);
    renderCards(localCards, false);
  });
  setupMap();
})();
