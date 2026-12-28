(function () {
  'use strict';

  var VERSION = 1;
  var HASH_PREFIX = 'v1=';
  var MAX_MESSAGE_LENGTH = 500;
  var MAX_META_LENGTH = 36;
  var MAX_HASH_PAYLOAD_CHARS = 12000;
  var DRAFT_KEY = 'xin_sui_2027_draft_v2';
  var RETURN_CARD_KEY = 'xin_sui_2027_return_v1';
  var SKIP_ENVELOPE_KEY = 'xin_sui_2027_skip_env_v1';

  // The filename is part of the existing v1 envelope contract. Keep the hash
  // payload strictly about the letter, including the old 1000-unit read limit.
  var CARDS = {
    plum: { key:'plum', id:'A', file:'plum.html', name:'一窗江南' },
    fish: { key:'fish', id:'B', file:'fish.html', name:'双鲤衔春' },
    lion: { key:'lion', id:'C', file:'lion.html', name:'灯里人家' }
  };
  var KEYS = Object.keys(CARDS);
  var edition = window.XinsuiEdition;
  var writer = edition ? edition.href('write', '') : 'index.html';
  KEYS.forEach(function (key) {
    CARDS[key].cover = 'assets/bindings/' + key + '-face.webp';
    CARDS[key].thumb = 'assets/bindings/' + key + '-small.webp';
    if (edition) {
      CARDS[key].cover = edition.file(CARDS[key].cover);
      CARDS[key].thumb = edition.file(CARDS[key].thumb);
      CARDS[key].file = edition.href(key, '');
    }
  });
  function choice(key) {
    return KEYS.indexOf(key) >= 0 ? key : 'plum';
  }

  // Even at the end of the roll the recipient's own text remains live
  // on top of this intaglio border. Nothing is drawn over the handwriting.
  function lining() {
    return `<svg class="river-mark" aria-hidden="true" viewBox="0 0 480 130" fill="none" preserveAspectRatio="none">
      <path fill="#86a9a5" opacity=".21" d="M0 37 26 49 38 48 48 56 63 46 78 48 108 73 148 40 165 52 185 66 205 74 230 68 262 82 334 55 348 60 364 48 399 61 430 33 460 54 480 46V130H0Z"/>
      <path fill="#528388" opacity=".22" d="M0 64 21 51 25 54 39 48 42 57 53 59 62 68 89 76 115 67 143 60 188 86 216 83 237 91H0ZM480 55 440 63 436 61 399 75 392 71 373 72 359 78 335 87 300 88 284 99H480Z"/>
      <path fill="#37616b" opacity=".24" d="M0 68 18 70 42 83 63 81 67 84 80 86 105 87 140 95 69 96 54 105H0ZM480 76 455 68 426 83 405 83 394 87 369 87 364 93 327 99H480Z"/>
      <g stroke="#54848b" opacity=".65" stroke-width=".94" stroke-linecap="round">
        <path d="M18 97h90M28 100h114m11-4h19m27 8h42m-97-2h22m163-2h66m-78 5h52m-252 3h86m95 2h27m32-2h73m-405 3h40m312-16h85"/>
        <path d="M220 59q9-3 14 3 4-8 15-7m13-12q6 1 8 4 5-5 11-4m-82 28q6-1 10 3 2-5 7-5" opacity=".6"/>
      </g>
      <g stroke="#94632c" opacity=".78" stroke-linecap="round">
        <path d="M235 96q26 4 60-1l-12 7h-38Z" fill="#92572e"/>
        <path d="M252 96c2-19 24-21 27 0ZM243 96l-2-15m-1 0h9m36 14 27 11" fill="#80533b"/>
        <path d="M246 82v4"/><rect x="244" y="84" width="5.5" height="7" rx="2" fill="#df5e30" stroke="none"/>
        <path d="M245 106h25m-20 3h6m-29-11h-8m68 8h-7" stroke="#c08943"/>
      </g>
      <circle cx="349" cy="52" r="12.5" fill="#db7551" opacity=".44"/>
    </svg>
    <svg class="letter-rule" aria-hidden="true" viewBox="0 0 400 500" fill="none" preserveAspectRatio="none">
      <path d="M13 13H387V487H13Z" stroke-width="1.3"/>
      <path d="M17 17H383V483H17Z" stroke-width=".5"/>
      <path stroke-width="1.45" d="M13 49h10V23h26V13M13 34h21V13M29 29h10v10H29Z
        M387 49h-10V23h-26V13m36 21h-21V13m5 16h-10v10h10Z
        M13 451h10v26h26v10m-36-21h21v21m-5-16h10v-10H29Z
        M387 451h-10v26h-26v10m36-21h-21v21m5-16h-10v-10h10Z"/>
    </svg>`;
  }

  function layTable(){
    const desk=document.createElement('div');
    desk.className='window-light';
    desk.setAttribute('aria-hidden','true');
    // Broken lattice shadow, plum branches out of focus, and a few petals
    // resting on the desk. The card casts a separate, much sharper shadow.
    desk.innerHTML=`<div class="window-bars"></div>
      <svg class="plum-shade" viewBox="0 0 440 248" fill="currentColor">
        <path d="M455 6Q407 52 337 64L277 91 212 100 156 137 88 155 6 201 90 161 162 142 217 110 293 105 348 77Q401 78 455 42Z"/>
        <path d="M337 71 241 30 177 17 124-5 171 21 239 37 317 75ZM367 67 321 138 258 176 219 246 265 181 331 142 397 58ZM151 141 118 109 62 92 115 112 139 145ZM216 103 175 61 139 40 179 68 209 105ZM324 139 309 119 266 127 307 123 319 144Z"/>
        ${[[346,74,18],[257,38,26],[218,30,11],[188,18,15],[193,86,19],[151,55,9],[96,157,16],[125,120,9],[74,98,23],[267,170,14],[229,220,22],[319,130,18],[323,157,9],[169,137,10],[120,154,9],[49,177,8],[26,189,5],[389,49,37]].map(([x,y,r])=>`<g transform="translate(${x} ${y}) scale(${r})">${[0,72,144,216,288].map(a=>`<ellipse cy="-.59" rx=".50" ry=".62" transform="rotate(${a})"/>`).join('')}</g>`).join('')}
      </svg>
      <div class="fallen-petals">${Array.from({length:6},()=>'<i></i>').join('')}</div>`;
    document.body.prepend(desk);
  }

  function isLocalPreviewHost() {
    var proto = window.location.protocol;
    var host = (window.location.hostname || '').toLowerCase();
    return proto === 'file:' || host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  }

  function bytesToBase64Url(bytes) {
    var chunks = [];
    var chunkSize = 0x8000;
    for (var i = 0; i < bytes.length; i += chunkSize) {
      chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
    }
    return btoa(chunks.join(''))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }

  function base64UrlToBytes(b64url) {
    if (!b64url || !/^[A-Za-z0-9_-]+$/.test(b64url)) {
      throw new Error('invalid_base64url');
    }
    if (b64url.length > MAX_HASH_PAYLOAD_CHARS || b64url.length % 4 === 1) {
      throw new Error('invalid_length');
    }
    var padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4 !== 0) {
      padded += '=';
    }
    var binary = atob(padded);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function encodeLetterPayload(data) {
    var message = String(data.message || '').replace(/\r\n?/g, '\n');
    if (!message.trim()) {
      throw new Error('empty_message');
    }
    if (message.length > MAX_MESSAGE_LENGTH) {
      message = message.slice(0, MAX_MESSAGE_LENGTH);
    }
    var payload = { v: VERSION, m: message };
    var to = String(data.to || '').trim().slice(0, MAX_META_LENGTH);
    var from = String(data.from || '').trim().slice(0, MAX_META_LENGTH);
    if (to) payload.t = to;
    if (from) payload.f = from;

    var json = JSON.stringify(payload);
    var bytes = new TextEncoder().encode(json);
    return HASH_PREFIX + bytesToBase64Url(bytes);
  }

  function getSiteGreeting() {
    var g = window.GREETING;
    if (!g || typeof g !== 'object' || typeof g.message !== 'string' || !g.message.trim()) {
      return null;
    }
    return {
      version: VERSION,
      to: typeof g.to === 'string' ? g.to.trim().slice(0, MAX_META_LENGTH) : '',
      from: typeof g.from === 'string' ? g.from.trim().slice(0, MAX_META_LENGTH) : '',
      message: g.message.replace(/\r\n?/g, '\n')
    };
  }

  function decodeLetterHash(rawHash) {
    if (!rawHash || rawHash === '#') {
      return { status: 'none' };
    }
    var body = rawHash.charAt(0) === '#' ? rawHash.slice(1) : rawHash;
    if (!body) {
      return { status: 'none' };
    }
    if (body.indexOf(HASH_PREFIX) === 0) {
      var encoded = body.slice(HASH_PREFIX.length);
      try {
        var bytes = base64UrlToBytes(encoded);
        var json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        var parsed = JSON.parse(json);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return { status: 'invalid', reason: 'shape' };
        }
        if (parsed.v !== VERSION) {
          return { status: 'invalid', reason: 'version' };
        }
        if (typeof parsed.m !== 'string' || !parsed.m.trim() || parsed.m.length > MAX_MESSAGE_LENGTH * 2) {
          return { status: 'invalid', reason: 'message' };
        }
        if (parsed.t !== undefined && typeof parsed.t !== 'string') {
          return { status: 'invalid', reason: 'recipient' };
        }
        if (parsed.f !== undefined && typeof parsed.f !== 'string') {
          return { status: 'invalid', reason: 'sender' };
        }
        return {
          status: 'ok',
          payload: {
            version: VERSION,
            to: (parsed.t || '').trim().slice(0, MAX_META_LENGTH),
            from: (parsed.f || '').trim().slice(0, MAX_META_LENGTH),
            message: parsed.m.replace(/\r\n?/g, '\n')
          }
        };
      } catch (err) {
        return { status: 'invalid', reason: 'decode_error' };
      }
    }
    if (/^view\b/i.test(body)) {
      return { status: 'view' };
    }
    if (/^cover\b/i.test(body)) {
      return { status: 'cover' };
    }
    if (/^letter\b/i.test(body)) {
      var greeting = getSiteGreeting();
      if (greeting) {
        return { status: 'ok', isGreeting: true, payload: greeting };
      }
      return { status: 'none' };
    }
    return { status: 'invalid', reason: 'version_or_format' };
  }

  function buildShareUrl(cardKey, hashBody) {
    var card = CARDS[choice(cardKey)];
    try {
      return new URL(card.file + '#' + hashBody, window.location.href).href;
    } catch (err) {
      return card.file + '#' + hashBody;
    }
  }

  function copyText(text, inputEl) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }).catch(function () {
        return fallbackCopy(inputEl);
      });
    }
    return Promise.resolve(fallbackCopy(inputEl));
  }

  function fallbackCopy(inputEl) {
    if (!inputEl) return false;
    try {
      inputEl.focus();
      inputEl.select();
      inputEl.setSelectionRange(0, inputEl.value.length);
      return document.execCommand('copy');
    } catch (err) {
      return false;
    }
  }

  function loadDraft() {
    try {
      var raw = window.sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return { to: '', message: '', from: '' };
      var parsed = JSON.parse(raw);
      return {
        card: choice(parsed.card),
        to: typeof parsed.to === 'string' ? parsed.to : '',
        message: typeof parsed.message === 'string' ? parsed.message : '',
        from: typeof parsed.from === 'string' ? parsed.from : ''
      };
    } catch (err) {
      return { to: '', message: '', from: '' };
    }
  }

  function saveDraft(draft) {
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch (err) {
      // Ignore storage errors under restricted file:// contexts
    }
  }

  function saveReturnCard(cardKey, href) {
    try {
      window.sessionStorage.setItem(RETURN_CARD_KEY, JSON.stringify({
        card: cardKey,
        href: href
      }));
    } catch (err) {
      // Ignore storage errors under restricted file:// contexts
    }
  }

  function loadReturnCard() {
    try {
      var raw = window.sessionStorage.getItem(RETURN_CARD_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed.href === 'string' && parsed.href) {
        return parsed;
      }
    } catch (err) {
      // Ignore storage errors
    }
    return null;
  }

  function markSkipEnvelopeOnce(href) {
    try {
      window.sessionStorage.setItem(SKIP_ENVELOPE_KEY, href);
      return true;
    } catch (err) {
      return false;
    }
  }

  function consumeSkipEnvelopeOnce(href) {
    try {
      var stored = window.sessionStorage.getItem(SKIP_ENVELOPE_KEY);
      if (stored && stored === href) {
        window.sessionStorage.removeItem(SKIP_ENVELOPE_KEY);
        return true;
      }
    } catch (err) {
      // Ignore storage errors
    }
    return false;
  }

  function parseIndexRoute(rawHash) {
    var h = (rawHash || '').replace(/^#/, '').trim().toLowerCase();
    if (h === 'pick') h = 'write';
    var match = /^(write|share)(?:\/(lion|plum|fish|moon))?$/.exec(h);
    if (!match) return { view: 'redirect', card: null };
    return { view: match[1] === 'share' ? 'share' : 'compose',
      card: match[2] ? choice(match[2]) : null };
  }

  function picker() {
    var holder = document.createElement('fieldset');
    holder.id = 'cover-picker';
    var legend = document.createElement('legend');
    legend.className = 'ltr-sr-only';
    legend.textContent = '选择封面';
    holder.appendChild(legend);
    KEYS.forEach(function (key) {
      var option = document.createElement('label');
      var radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'cover';
      radio.value = key;
      radio.setAttribute('aria-label', CARDS[key].name);
      var print = document.createElement('img');
      print.width = 50;
      print.height = 62;
      print.src = CARDS[key].thumb;
      print.alt = '';
      print.draggable = false;
      option.title = CARDS[key].name;
      option.append(radio, print);
      holder.appendChild(option);
    });
    return holder;
  }

  function initIndexApp() {
    document.body.classList.add('mw-single-write');

    var isLocalPreview = isLocalPreviewHost();
    var canSave = !!window.XinsuiGift && (edition || (isLocalPreview && location.protocol !== 'file:'));
    var saveAttempt = 0;
    var draft = loadDraft();
    var selectedKey = choice(draft.card);
    var generatedUrl = '';
    // Only retrace an entry actually pushed by this page, never a prior tab URL.
    function navigateForward(hash) {
      try {
        window.history.pushState({ letterFrom: window.location.hash, letterTo: hash }, '', hash);
      } catch (err) {
        window.location.hash = hash;
        return;
      }
      renderRoute();
    }

    function navigateBack(hash) {
      var entry = window.history.state;
      if (entry && entry.letterTo === window.location.hash && entry.letterFrom === hash &&
          window.history.length > 1) {
        window.history.back();
      } else {
        window.location.replace(hash);
      }
    }

    /* Create independent full-screen writing scene */
    var composeScene = document.createElement('section');
    composeScene.id = 'compose-scene';
    composeScene.className = 'ltr-scene ltr-compose ltr-ui ltr-theme-plum mw-compose-sheet';
    composeScene.hidden = true;
    composeScene.setAttribute('aria-label', '写信纸笺');

    composeScene.innerHTML = [
      '<button type="button" class="ltr-quiet-back" id="compose-back" aria-label="返回贺卡">返回</button>',
      '<div class="ltr-compose-inner">',
      '  <div class="ltr-paper-wrap">',
      '    <div class="ltr-writing-stock">',
      '      <div class="ltr-sheet ltr-sheet--reader ltr-paper">',
      '        <div id="compose-ornament" aria-hidden="true"></div>',
      '        <div class="ltr-art-wash" aria-hidden="true"></div>',
      '        <div class="ltr-paper-fields">',
      '          <input class="ltr-paper-input ltr-salutation" id="recipient" name="recipient" type="text" maxlength="' + MAX_META_LENGTH + '" autocomplete="off" placeholder="致……" aria-label="称呼">',
      '          <textarea class="ltr-paper-textarea ltr-message" id="message" name="message" rows="2" maxlength="' + MAX_MESSAGE_LENGTH + '" placeholder="写下想寄出的话……" aria-label="信笺正文"></textarea>',
      '          <input class="ltr-paper-input ltr-signature" id="sender" name="sender" type="text" maxlength="' + MAX_META_LENGTH + '" autocomplete="off" placeholder="落款" aria-label="落款">',
      '        </div>',
      '      </div>',
      '    </div>',
      '    <div class="ltr-compose-foot">',
      '      <p class="ltr-compose-whisper" id="compose-whisper" role="alert" hidden></p>',
      '      <span class="ltr-compose-whisper" id="compose-count" hidden></span>',
      '      <button type="button" class="ltr-seal-btn" id="generate">封笺</button>',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');
    document.body.appendChild(composeScene);

    /* Create independent minimalist sealed share scene */
    var shareScene = document.createElement('section');
    shareScene.id = 'share-scene';
    shareScene.className = 'ltr-scene ltr-share ltr-ui ltr-theme-lion';
    shareScene.hidden = true;
    shareScene.setAttribute('aria-label', '封笺分享');

    shareScene.innerHTML = [
      '<div class="ltr-share-inner">',
      '  <div class="ltr-share-card">',
      '    <div class="ltr-share-env" id="share-envelope" aria-hidden="true"></div>',
      '    <h2 class="ltr-share-title">信笺已封</h2>',
      '    <p class="ltr-share-sub" id="share-card-sub"></p>',
      '    <input class="ltr-sr-only" id="share-url" type="text" tabindex="-1" readonly aria-label="专属信封链接">',
      '    <div class="ltr-share-primary">',
      canSave ? '      <button type="button" class="ltr-btn" id="save-gift">保存贺卡</button>' : '',
      '      <button type="button" class="ltr-btn ltr-btn--primary" id="copy-url">' +
        (isLocalPreview ? '复制本机链接' : '复制链接') + '</button>',
      '      <button type="button" class="ltr-btn" id="system-share" hidden>系统分享</button>',
      '    </div>',
      '    <p class="ltr-share-status" id="copy-status" aria-live="polite"></p>',
      '    <div class="ltr-share-fallback" id="share-url-fallback" hidden>',
      '      <p class="ltr-share-fallback-tip">长按下方完整链接全选复制</p>',
      '      <textarea class="ltr-share-fallback-url" id="share-url-manual" readonly rows="3" aria-label="可长按全选的完整链接"></textarea>',
      '    </div>',
      '    <div class="ltr-share-secondary">',
      '      <a class="ltr-btn ltr-btn--text" id="preview-url" href="lion.html" target="_blank" rel="noopener">预览信件</a>',
      '      <button type="button" class="ltr-btn ltr-btn--text" id="back-to-edit">返回修改</button>',
      '    </div>',
      '    <div class="ltr-share-notice' + (isLocalPreview ? ' ltr-share-notice--warn' : '') + '" id="share-notice">',
      canSave ? '      <p>把贺卡文件发给对方，用电脑浏览器打开。</p>' :
        '      <p>收到完整链接的人都能读到这封信。</p>',
      isLocalPreview
        ? '      <p>本机链接仅供自己预览。</p>'
        : '',
      '    </div>',
      '  </div>',
      '</div>'
    ].join('\n');
    document.body.appendChild(shareScene);

    var composeBackBtn = composeScene.querySelector('#compose-back');
    var paperWrap = composeScene.querySelector('.ltr-paper-wrap');
    var ornamentBox = composeScene.querySelector('#compose-ornament');
    var recipientInput = composeScene.querySelector('#recipient');
    var messageInput = composeScene.querySelector('#message');
    var senderInput = composeScene.querySelector('#sender');
    var whisperEl = composeScene.querySelector('#compose-whisper');
    var counterEl = composeScene.querySelector('#compose-count');
    var generateBtn = composeScene.querySelector('#generate');

    var shareEnvBox = shareScene.querySelector('#share-envelope');
    var shareSubEl = shareScene.querySelector('#share-card-sub');
    var shareUrlInput = shareScene.querySelector('#share-url');
    var copyBtn = shareScene.querySelector('#copy-url');
    var saveBtn = shareScene.querySelector('#save-gift');
    var systemShareBtn = shareScene.querySelector('#system-share');
    var previewLink = shareScene.querySelector('#preview-url');
    var backToEditBtn = shareScene.querySelector('#back-to-edit');
    var copyStatusEl = shareScene.querySelector('#copy-status');
    var shareFallbackEl = shareScene.querySelector('#share-url-fallback');
    var shareManualEl = shareScene.querySelector('#share-url-manual');

    // Some phone browsers move the visual viewport when the keyboard
    // opens, while others resize the page itself. Keep both the signature
    // and the seal inside the visible desk. Leave pinch zoom to the reader.
    function fitWritingDesk() {
      var view = window.visualViewport;
      var useView = view && Math.abs(view.scale - 1) < .02;
      var height = useView ? Math.min(innerHeight, view.height) : innerHeight;
      var inset = useView ? Math.max(0, view.offsetTop) : 0;
      composeScene.style.setProperty('--desk-top', inset + 'px');
      composeScene.style.setProperty('--desk-height', height + 'px');
      composeScene.classList.toggle('short-desk', height <= 580);
      composeScene.classList.toggle('pocket-desk', height < 365);
    }
    window.addEventListener('resize', fitWritingDesk);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', fitWritingDesk);
      window.visualViewport.addEventListener('scroll', fitWritingDesk);
    }
    fitWritingDesk();

    systemShareBtn.hidden = isLocalPreview || typeof navigator.share !== 'function';

    function showManualCopyFallback(url) {
      if (!shareFallbackEl || !shareManualEl) return;
      shareManualEl.value = url;
      shareFallbackEl.hidden = false;
      shareManualEl.style.height = 'auto';
      if (shareManualEl.scrollHeight > 0) {
        shareManualEl.style.height = Math.min(shareManualEl.scrollHeight + 4, 180) + 'px';
      }
      try {
        shareManualEl.focus();
        shareManualEl.select();
        shareManualEl.setSelectionRange(0, url.length);
      } catch (err) {
        // Ignore selection errors on restricted mobile browsers
      }
    }

    if (shareManualEl) {
      var selectManualUrl = function () {
        try {
          shareManualEl.select();
          shareManualEl.setSelectionRange(0, shareManualEl.value.length);
        } catch (err) {
          // Ignore selection errors
        }
      };
      shareManualEl.addEventListener('focus', selectManualUrl);
      shareManualEl.addEventListener('click', selectManualUrl);
    }

    var covers = picker();
    var foot = composeScene.querySelector('.ltr-compose-foot');
    foot.prepend(covers);
    covers.addEventListener('change', function (e) {
      selectedKey = choice(e.target.value);
      syncInputsToDraft();
      updateCover();
      try {
        history.replaceState(null, '', '#write/' + selectedKey);
      } catch (_) {
        window.location.hash = '#write/' + selectedKey;
      }
    });

    function updateCover() {
      covers.querySelectorAll('input').forEach(function (radio) {
        radio.checked = radio.value === selectedKey;
      });
      composeScene.dataset.cover = selectedKey;
      shareScene.dataset.cover = selectedKey;
      document.body.dataset.cover = selectedKey;
    }

    function updateCount() {
      var length = messageInput.value.length;
      counterEl.hidden = length < MAX_MESSAGE_LENGTH - 50;
      counterEl.textContent = counterEl.hidden ? '' : length + ' / ' + MAX_MESSAGE_LENGTH;
    }

    function applyTheme(el, key) {
      el.classList.remove('ltr-theme-lion', 'ltr-theme-plum', 'ltr-theme-fish');
      el.classList.add('ltr-theme-' + key);
    }

    function syncDraftToInputs() {
      if (recipientInput.value !== draft.to) recipientInput.value = draft.to;
      if (messageInput.value !== draft.message) messageInput.value = draft.message;
      if (senderInput.value !== draft.from) senderInput.value = draft.from;
      updateCount();
    }

    function syncInputsToDraft() {
      draft.card = selectedKey;
      draft.to = recipientInput.value;
      draft.message = messageInput.value;
      draft.from = senderInput.value;
      saveDraft(draft);
    }

    function renderRoute() {
      saveAttempt++;
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = '保存贺卡';
      }
      var route = parseIndexRoute(window.location.hash);

      if (route.view === 'redirect') {
        document.documentElement.style.visibility = 'hidden';
        window.location.replace(CARDS.plum.file+'#letter');
        return;
      }

      selectedKey = route.card || choice(draft.card);
      draft.card = selectedKey;
      updateCover();
      if (route.view === 'compose') {
        applyTheme(composeScene, 'plum');
        paperWrap.className = 'ltr-paper-wrap ink-read ink-plum';
        ornamentBox.innerHTML = lining();
        whisperEl.hidden = true;
        whisperEl.textContent = '';
        shareScene.hidden = true;
        composeScene.hidden = false;
        composeScene.scrollTop = 0;
        document.body.style.overflow = 'hidden';
        syncDraftToInputs();
        fitWritingDesk();
      } else if (route.view === 'share') {
        var card = CARDS[selectedKey];
        if (!draft.message.trim()) {
          window.location.replace('#write/' + selectedKey);
          return;
        }
        generatedUrl = buildShareUrl(selectedKey, encodeLetterPayload(draft));
        applyTheme(shareScene, 'plum');
        shareEnvBox.className = 'ltr-share-env';
        shareEnvBox.removeAttribute('aria-hidden');
        var proof = document.createElement('img');
        proof.alt = card.name + '封面';
        proof.src = card.cover;
        proof.width = 144;
        proof.height = 180;
        proof.dataset.cover = selectedKey;
        shareEnvBox.replaceChildren(proof);
        shareSubEl.textContent = card.name;
        shareUrlInput.value = generatedUrl;
        if (shareManualEl) shareManualEl.value = generatedUrl;
        if (shareFallbackEl) shareFallbackEl.hidden = true;
        previewLink.href = generatedUrl;
        copyStatusEl.textContent = '';

        composeScene.hidden = true;
        shareScene.hidden = false;
        shareScene.scrollTop = 0;
        document.body.style.overflow = 'hidden';
      }
    }

    composeBackBtn.addEventListener('click', function () {
      syncInputsToDraft();
      var saved = loadReturnCard();
      if (saved && saved.href) {
        if (markSkipEnvelopeOnce(saved.href)) {
          window.location.href = saved.href;
          return;
        }
      }
      window.location.href = CARDS[selectedKey].file + '#view';
    });

    recipientInput.addEventListener('input', syncInputsToDraft);
    senderInput.addEventListener('input', syncInputsToDraft);
    messageInput.addEventListener('input', function () {
      syncInputsToDraft();
      updateCount();
      if (!whisperEl.hidden && messageInput.value.trim()) {
        whisperEl.hidden = true;
        whisperEl.textContent = '';
      }
    });

    generateBtn.addEventListener('click', function () {
      syncInputsToDraft();
      var rawMsg = messageInput.value;
      if (!rawMsg || !rawMsg.trim()) {
        whisperEl.textContent = '尚未落笔，写下几句再封笺吧';
        whisperEl.hidden = false;
        messageInput.focus();
        return;
      }
      whisperEl.hidden = true;
      whisperEl.textContent = '';
      var hashBody = encodeLetterPayload({
        to: recipientInput.value,
        from: senderInput.value,
        message: rawMsg
      });
      generatedUrl = buildShareUrl(selectedKey, hashBody);
      shareUrlInput.value = generatedUrl;
      previewLink.href = generatedUrl;
      navigateForward('#share/' + selectedKey);
    });

    if (saveBtn) saveBtn.addEventListener('click', async function () {
      var id = ++saveAttempt;
      var card = selectedKey;
      var hash = new URL(generatedUrl).hash;
      var active = function () { return id === saveAttempt && !shareScene.hidden; };
      saveBtn.disabled = true;
      saveBtn.textContent = '装订中…';
      copyStatusEl.textContent = '';
      try {
        await window.XinsuiGift.save(card, hash, active);
        if (active()) copyStatusEl.textContent = '已请求下载。收到文件的人可以读到信件。';
      } catch (error) {
        if (active()) copyStatusEl.textContent = '贺卡未能保存，请重试。';
      } finally {
        if (active()) {
          saveBtn.disabled = false;
          saveBtn.textContent = '保存贺卡';
        }
      }
    });
    copyBtn.addEventListener('click', function () {
      var url = shareUrlInput.value;
      if (!url) return;
      copyText(url, shareUrlInput).then(function (ok) {
        if (ok) {
          if (shareFallbackEl) shareFallbackEl.hidden = true;
          copyStatusEl.textContent = isLocalPreview
            ? '已复制，仅限本机预览。'
            : '链接已复制，可直接发送给亲友。';
        } else {
          copyStatusEl.textContent = '未能自动复制，请长按下方完整链接全选复制。';
          showManualCopyFallback(url);
        }
      });
    });

    systemShareBtn.addEventListener('click', function () {
      var url = shareUrlInput.value;
      if (!url || typeof navigator.share !== 'function') return;
      var card = CARDS[selectedKey];
      navigator.share({
        title: '2027 · 新岁安好 · ' + card.name + '信笺',
        text: '给你寄了一封 2027 新春立体贺卡信笺。',
        url: url
      }).then(function () {
        copyStatusEl.textContent = '已调起系统分享。';
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        copyStatusEl.textContent = '系统分享未完成，可直接点击复制链接。';
      });
    });

    backToEditBtn.addEventListener('click', function () {
      var previous = window.history.state && window.history.state.letterFrom;
      navigateBack(previous && parseIndexRoute(previous).view === 'compose' ? previous : '#write/' + selectedKey);
    });

    window.addEventListener('hashchange', renderRoute);
    renderRoute();
  }

  /* ==================== CARD LETTER READER & VIEWER ==================== */
  function initCardReader(cardKey) {
    const card=CARDS[choice(cardKey)];
    const law=window.XinsuiKinetics, folio=window.XinsuiFolio;
    const curve=law.track(-1,card.id);
    const state={decoded:{status:'none'},preparing:false,visited:false,readerScrollTop:0};
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const slow=navigator.connection?.saveData||/^(slow-)?2g$/.test(navigator.connection?.effectiveType);
    const sceneCanvas=document.querySelector('#scene'), flatStage=document.querySelector('#flat');
    const envelopeStage=document.querySelector('#envelope-stage'), envelopeBtn=document.querySelector('#envelope');
    const material=document.querySelector('#cover-object'), print=document.querySelector('#paper-print');
    const fallback=folio.fallback(print,card);
    const failureNote=flatStage.querySelector('p');
    const retryBtn=document.createElement('button');
    retryBtn.type='button';
    retryBtn.id='retry-scene';
    retryBtn.addEventListener('click',()=>enterTown(true));
    const statusEl=document.createElement('p');
    statusEl.id='scene-status';
    statusEl.hidden=true;
    statusEl.setAttribute('role','status');
    statusEl.textContent='正在准备贺卡…';
    document.body.appendChild(statusEl);
    document.documentElement.dataset.xinsuiFlow='bound';
    const requests=new Map();
    const head={x:0,y:0},pointer={x:0,y:0};
    let sheet,world,staged,stockLoading,villageLoading,contextLost=false,staticTown=false;
    let clock=0,frames=0,raf=0,last=0,idleJob=0,ticket=0,statusTimer,timeoutTimer;
    let currentStop,drag=null,authorizedTap=false,waitForFold=false;
    let pose=law.frame(innerWidth,innerHeight,-1,card.id);
    let heldValue=null,bookOnTable=true,readingUntil=0;
    const morning=document.querySelector('.window-light');
    let readerBody,readerBackdrop,readerSheet,recipientEl,messageEl,senderEl;
    let writeEntryEl,readEntryEl,errorBackdrop;
    const hasLetter=()=>state.decoded.status==='ok';
    const isReaderVisible=()=>hasLetter()&&currentStop===0;
    const isReturnEdge=x=>hasLetter()&&x>=innerWidth-Math.max(92,innerWidth*.22)&&x<=innerWidth-10;
    const live=()=>!staticTown&&!contextLost&&currentStop===1;
    const alertOpen=()=>errorBackdrop&&!errorBackdrop.hidden;

    function hasActiveTextSelection() {
      try {
        var sel = window.getSelection && window.getSelection();
        return !!(sel && String(sel).trim().length > 0);
      } catch (err) {
        return false;
      }
    }

    function ensureWriteEntry() {
      if (writeEntryEl) return;
      writeEntryEl = document.createElement('a');
      writeEntryEl.id = 'write-letter';
      writeEntryEl.className = 'ltr-write-entry ltr-theme-' + card.key;
      writeEntryEl.href = writer + '#write/' + card.key;
      // Keep the small seal laid out from the start. On the first night
      // there is no new font or SVG tree to measure during the final fold.
      writeEntryEl.inert = true;
      writeEntryEl.setAttribute('aria-label', '写信');
      writeEntryEl.innerHTML = [
        '<span class="ltr-write-entry__art" aria-hidden="true">',
        '  <svg class="ltr-write-entry__svg" viewBox="0 0 64 56" fill="none" xmlns="http://www.w3.org/2000/svg">',
        '    <defs>',
        '      <linearGradient id="wePaperGrad" x1="10" y1="18" x2="54" y2="48" gradientUnits="userSpaceOnUse">',
        '        <stop offset="0%" stop-color="#fdf8ee"/>',
        '        <stop offset="58%" stop-color="#f6ebda"/>',
        '        <stop offset="100%" stop-color="#ecdcbf"/>',
        '      </linearGradient>',
        '      <linearGradient id="weFlapGrad" x1="32" y1="18" x2="32" y2="35" gradientUnits="userSpaceOnUse">',
        '        <stop offset="0%" stop-color="#fffdf8"/>',
        '        <stop offset="100%" stop-color="#efe1c8"/>',
        '      </linearGradient>',
        '      <linearGradient id="weGoldGrad" x1="10" y1="18" x2="54" y2="48" gradientUnits="userSpaceOnUse">',
        '        <stop offset="0%" stop-color="#dfb874"/>',
        '        <stop offset="50%" stop-color="#c6964c"/>',
        '        <stop offset="100%" stop-color="#e3be7b"/>',
        '      </linearGradient>',
        '      <radialGradient id="weSealGrad" cx="38%" cy="32%" r="68%">',
        '        <stop offset="0%" stop-color="#d4473a"/>',
        '        <stop offset="65%" stop-color="#b52d22"/>',
        '        <stop offset="100%" stop-color="#8b1d15"/>',
        '      </radialGradient>',
        '    </defs>',
        '    <g class="ltr-we-petals">',
        '      <path class="ltr-we-petal ltr-we-petal--a" d="M51 9 C53.4 7.6 56.2 8.8 55.6 11.2 C55 13.4 51.8 13.8 50.6 11.8 C50 10.8 50.2 9.5 51 9 Z" fill="#f5cbd0" opacity="0.92"/>',
        '      <path class="ltr-we-petal ltr-we-petal--b" d="M12 12 C13.8 10.6 16.4 11.4 15.8 13.4 C15.2 15.2 12.6 15.4 11.6 14 C11.1 13.2 11.3 12.5 12 12 Z" fill="#f9dde0" opacity="0.86"/>',
        '    </g>',
        '    <rect x="10" y="18" width="44" height="29" rx="3" fill="url(#wePaperGrad)" stroke="url(#weGoldGrad)" stroke-width="1.25"/>',
        '    <g class="ltr-we-slip">',
        '      <rect x="15" y="19" width="34" height="19" rx="1.6" fill="#fffdf8" stroke="#dfcaa4" stroke-width="0.8"/>',
        '      <line x1="20" y1="24" x2="36" y2="24" stroke="#d1b07b" stroke-width="0.9" stroke-linecap="round" opacity="0.72"/>',
        '      <line x1="20" y1="28" x2="44" y2="28" stroke="#d1b07b" stroke-width="0.9" stroke-linecap="round" opacity="0.56"/>',
        '      <line x1="20" y1="32" x2="40" y2="32" stroke="#d1b07b" stroke-width="0.9" stroke-linecap="round" opacity="0.46"/>',
        '    </g>',
        '    <path d="M11 46 L27 32.5 M53 46 L37 32.5" stroke="#d2ad6e" stroke-width="0.9" stroke-linecap="round" opacity="0.78"/>',
        '    <path d="M10.8 46.2 C10.8 46.6 11.4 47 12.2 47 L51.8 47 C52.6 47 53.2 46.6 53.2 46.2 L36 31.8 Q32 28.8 28 31.8 Z" fill="url(#wePaperGrad)" stroke="url(#weGoldGrad)" stroke-width="0.85" stroke-linejoin="round"/>',
        '    <g class="ltr-we-flap">',
        '      <path d="M10.8 19.2 C10.8 18.4 11.4 18 12.2 18 L51.8 18 C52.6 18 53.2 18.4 53.2 19.2 L34.2 33.8 Q32 35.4 29.8 33.8 Z" fill="url(#weFlapGrad)" stroke="url(#weGoldGrad)" stroke-width="1.15" stroke-linejoin="round"/>',
        '      <path d="M14.2 19.8 L30.2 32 Q32 33.3 33.8 32 L49.8 19.8" stroke="#fffdf7" stroke-width="0.85" stroke-linecap="round" opacity="0.82"/>',
        '    </g>',
        '    <g class="ltr-we-seal">',
        '      <circle cx="32" cy="33.2" r="4.9" fill="url(#weSealGrad)"/>',
        '      <circle cx="32" cy="33.2" r="3.4" stroke="#f7dfb8" stroke-width="0.65" opacity="0.86"/>',
        '      <circle cx="32" cy="33.2" r="1.2" fill="#f7dfb8" opacity="0.9"/>',
        '    </g>',
        '    <g class="ltr-we-blossom" transform="translate(49.5 39.5)">',
        '      <circle cx="0" cy="-3.4" r="2.2" fill="#f4bcc2"/>',
        '      <circle cx="3.2" cy="-1.1" r="2.2" fill="#f9d8dc"/>',
        '      <circle cx="2" cy="2.8" r="2.2" fill="#f2b2b9"/>',
        '      <circle cx="-2" cy="2.8" r="2.2" fill="#f8d2d6"/>',
        '      <circle cx="-3.2" cy="-1.1" r="2.2" fill="#f4bcc2"/>',
        '      <circle cx="0" cy="0" r="1.15" fill="#d9a24c"/>',
        '    </g>',
        '  </svg>',
        '</span>',
        '<span class="ltr-write-entry__label">写信</span>'
      ].join('');
      writeEntryEl.addEventListener('click', function () {
        saveReturnCard(card.key, window.location.href);
      });
      readEntryEl = document.createElement('button');
      readEntryEl.id = 'read-letter';
      readEntryEl.type = 'button';
      readEntryEl.className = 'ltr-sr-only';
      readEntryEl.setAttribute('aria-label', '重读信笺');
      readEntryEl.hidden = true;
      readEntryEl.addEventListener('click', returnToReaderFrom3D);
      document.body.appendChild(readEntryEl);
      document.body.appendChild(writeEntryEl);
    }

    function measureInk() {
      if (!readerBackdrop || readerBackdrop.hidden) return;
      var scroll = readerBody.scrollHeight > readerBody.clientHeight + 1;
      readerBody.classList.toggle('ink-scroll', scroll);
      readerBody.classList.toggle('ink-above', readerBody.scrollTop > 2);
      readerBody.classList.toggle('ink-below', readerBody.scrollHeight - readerBody.clientHeight - readerBody.scrollTop > 2);
    }

    function ensureReaderDom() {
      if (readerBackdrop) return;

      readerBackdrop = document.createElement('div');
      readerBackdrop.id = 'letter-overlay';
      readerBackdrop.className = 'ltr-theme-plum';
      readerBackdrop.hidden = true;
      readerBackdrop.setAttribute('role', 'region');
      readerBackdrop.setAttribute('aria-label', card.name + '新春信笺');

      readerBackdrop.innerHTML = [
        '<article class="ltr-sheet ltr-sheet--reader">',
        '  ' + lining(),
        '  <div class="ltr-art-wash" aria-hidden="true"></div>',
        '  <div class="ltr-letter-body" tabindex="0" role="group" aria-label="信笺正文，按回车欣赏立体贺卡，按 Esc 返回">',
        '    <p class="ltr-salutation" id="received-recipient" hidden></p>',
        '    <div class="ltr-message" id="received-message"></div>',
        '    <p class="ltr-signature" id="received-sender" hidden></p>',
        '  </div>',
        '  <button type="button" class="ltr-sr-only" aria-label="欣赏立体贺卡"></button>',
        '</article>'
      ].join('\n');

      material.querySelector('.ink-holder').appendChild(readerBackdrop);
      readerBody = readerBackdrop.querySelector('.ltr-letter-body');

      readerSheet = readerBackdrop.querySelector('.ltr-sheet--reader');
      recipientEl = readerBackdrop.querySelector('#received-recipient');
      messageEl = readerBackdrop.querySelector('#received-message');
      senderEl = readerBackdrop.querySelector('#received-sender');

      if (window.ResizeObserver) {
        var measure = new ResizeObserver(measureInk);
        measure.observe(material);
        measure.observe(readerBackdrop);
        measure.observe(readerBody);
        measure.observe(messageEl);
      } else {
        window.addEventListener('resize', measureInk);
      }
      readerBody.addEventListener('scroll', function () {
        if (isReaderVisible()) {
          readingUntil = performance.now()+72;
          state.readerScrollTop = readerBody.scrollTop;
          measureInk();
        }
      }, {passive:true});

    }

    function ensureErrorDom() {
      if (errorBackdrop) return;

      errorBackdrop = document.createElement('div');
      errorBackdrop.id = 'letter-error';
      errorBackdrop.className = 'ltr-backdrop ltr-ui ltr-theme-' + card.key;
      errorBackdrop.hidden = true;
      errorBackdrop.setAttribute('role', 'alertdialog');
      errorBackdrop.setAttribute('aria-modal', 'true');
      errorBackdrop.setAttribute('aria-labelledby', 'letter-error-title');

      errorBackdrop.innerHTML = [
        '<div class="ltr-sheet ltr-sheet--error">',
        '  <p class="ltr-kicker">2027 · 新春纸笺</p>',
        '  <h2 class="ltr-title" id="letter-error-title">这封信笺未能拆开</h2>',
        '  <p class="ltr-error-copy">链接中的数据似乎已损坏、截断或版本不受支持，无法还原信件内容。你仍可欣赏原版立体贺卡，或重新亲书一封。</p>',
        '  <div class="ltr-actions ltr-actions--center">',
        '    <button type="button" class="ltr-btn ltr-btn--primary" id="dismiss-letter-error">欣赏原版贺卡</button>',
        '    <a class="ltr-btn" id="error-writer">我也写一封</a>',
        '  </div>',
        '</div>'
      ].join('\n');

      errorBackdrop.querySelector('#error-writer').href=writer+'#write/'+card.key;
      document.body.appendChild(errorBackdrop);

      var dismissBtn = errorBackdrop.querySelector('#dismiss-letter-error');
      dismissBtn.addEventListener('click', function () {
        errorBackdrop.hidden = true;
        syncAccess();
        if (envelopeBtn && !envelopeBtn.hidden) {
          envelopeBtn.focus();
        }
      });
    }

    function populateLetter(payload) {
      ensureReaderDom();
      if (payload.to) {
        recipientEl.textContent = payload.to;
        recipientEl.hidden = false;
      } else {
        recipientEl.textContent = '';
        recipientEl.hidden = true;
      }
      messageEl.textContent = payload.message;
      var greeting = state.decoded.isGreeting;
      messageEl.classList.toggle('ink-greeting', !!greeting);
      if (greeting) {
        // Preserve the exact text and its paragraph breaks. On a postcard,
        // blank lines can be optically shorter than full lines of handwriting.
        messageEl.textContent = '';
        payload.message.split(/(\n\n)/).forEach(function (line) {
          if (line === '\n\n') {
            var gap = document.createElement('span');
            gap.textContent = line;
            gap.className = 'ink-gap';
            messageEl.appendChild(gap);
          } else messageEl.appendChild(document.createTextNode(line));
        });
      }
      if (payload.from) {
        senderEl.textContent = payload.from;
        senderEl.hidden = false;
      } else {
        senderEl.textContent = '';
        senderEl.hidden = true;
      }
    }

    // Reuse the exact script or resource still in flight. A timed-out request
    // is retired so that a retry does not depend on that load ever completing.
    function loadScript(name) {
      if (requests.has(name))return requests.get(name);
      const request=new Promise((resolve,reject)=>{
        const el=document.createElement('script');
        const timer=setTimeout(()=>finish(false),18000);
        function finish(ok) {
          clearTimeout(timer);
          el.onload=el.onerror=null;
          el.remove();
          if (!ok){requests.delete(name);reject(Error(name+' unavailable'))}
          else resolve();
        }
        el.fetchPriority=state.preparing?'auto':'low';
        el.onload=()=>finish(true);
        el.onerror=()=>finish(false);
        el.src='assets/'+name+'.js';
        document.head.appendChild(el);
      });
      requests.set(name,request);
      return request;
    }

    function preparePaper() {
      if(contextLost)return Promise.reject(Error('context lost'));
      if(sheet)return Promise.resolve(sheet);
      if(stockLoading)return stockLoading;
      const offline=location.protocol==='file:'&&!window.XinsuiOffline?.[card.id];
      const plates=Promise.resolve(offline&&loadScript('bindings/'+card.key+'-data'))
        .then(()=>folio.load(card));
      stockLoading=Promise.all([window.THREE||loadScript('three.min'),plates])
        .then(async ([,layers])=>{
          if(contextLost)throw Error('context lost');
          const fresh=folio.create(sceneCanvas,card,layers);
          await fresh.prime();
          sheet=fresh;
          wake();
          if(!slow)requestAnimationFrame(preheat);
          return sheet;
        }).finally(()=>{stockLoading=null});
      return stockLoading;
    }

    function prepareTown() {
      if(world&&!contextLost)return Promise.resolve(world);
      if(villageLoading)return villageLoading;
      villageLoading=Promise.all([preparePaper(),window.createXinsuiScene||loadScript('card-scene'),
        window.XinsuiDusk||loadScript('dusk')])
        .then(async ()=>{
          if(contextLost)throw Error('context lost');
          if(!staged)staged=await window.createXinsuiScene(sheet,{
            live,isReturnEdge,wake,close:()=>route(-1),reread:returnToReaderFrom3D,
            scrolling:()=>isReaderVisible()&&!state.preparing&&performance.now()<readingUntil,
            handlingPaper:()=>!!drag||curve.moving&&curve.value<0
          });
          // Warm the actual village shaders off-screen, without borrowing the
          // front buffer that still holds the reader's two open wings.
          if(contextLost)throw Error('context lost');
          await staged.warm();
          if(contextLost)throw Error('context lost');
          world=staged;
          wake();
          return world;
        }).finally(()=>{villageLoading=null});
      return villageLoading;
    }

    function preheat() {
      if(slow||world||idleJob||contextLost||villageLoading)return;
      const fn=()=>{
        idleJob=0;
        if(!document.hidden&&!state.preparing&&!staticTown&&curve.value<=0)
          prepareTown().catch(()=>{});
      };
      idleJob=window.requestIdleCallback?requestIdleCallback(fn,{timeout:420}):setTimeout(fn,16);
    }

    function syncAccess() {
      const drawing=live(),reading=isReaderVisible(),covered=currentStop===-1;
      const seen=drawing||staticTown;
      document.documentElement.classList.toggle('still',staticTown);
      envelopeStage.hidden=seen;
      envelopeStage.inert=!!alertOpen()||seen;
      envelopeStage.classList.toggle('ink-read',reading);
      envelopeStage.classList.toggle('ink-travel',!seen&&!covered&&!reading);
      envelopeBtn.hidden=!covered;
      readerBackdrop.inert=!reading;
      readerSheet.setAttribute('aria-busy',String(state.preparing));
      sceneCanvas.inert=!drawing;
      flatStage.inert=!staticTown;
      writeEntryEl.inert=!seen;
      readEntryEl.hidden=!seen||!hasLetter();
      retryBtn.disabled=state.preparing||contextLost;
      retryBtn.textContent=contextLost?'等待画面恢复':state.preparing?'重新载入中…':'重试立体贺卡';
    }

    function arrive(stop) {
      if(currentStop===stop)return;
      currentStop=stop;
      if(stop===1)state.visited=true;
      syncAccess();
      if(stop===0){
        if(hasLetter()){
          readerBody.focus({preventScroll:true});
          readerBody.scrollTop=state.readerScrollTop;
          measureInk();
          preheat();
        }
      } else if(stop===-1&&document.activeElement!==document.body&&!alertOpen()){
        envelopeBtn.focus({preventScroll:true});
      }
    }

    function stopWaiting() {
      ++ticket;
      clearTimeout(statusTimer);
      clearTimeout(timeoutTimer);
      state.preparing=waitForFold=false;
      statusEl.hidden=true;
      syncAccess();
    }

    function showStatic() {
      heldValue=null;
      stopWaiting();
      staticTown=true;
      curve.seek(1);
      failureNote.classList.add('ltr-scene-failed');
      failureNote.replaceChildren('静态预览',retryBtn);
      arrive(1);
      syncAccess();
      wake();
    }

    function route(to,instant=false) {
      heldValue=null;
      if(isReaderVisible())state.readerScrollTop=readerBody.scrollTop;
      if(state.preparing)stopWaiting();
      if(staticTown){
        staticTown=false;
        if(to<=0)curve.seek(0);
        syncAccess();
      }
      if(to===1&&(!world||contextLost))return enterTown(instant);
      if(instant||motion.matches)curve.seek(to);
      else curve.go(to);
      if(to!==currentStop)arrive(null);
      wake();
    }

    function enterTown(instant=false) {
      heldValue=null;
      if(state.preparing)return;
      if(world&&!contextLost){route(1,instant);return}
      // A bare link starts folding at once, using the selected print even
      // when scripts are unavailable. Never insert an extra click at zero.
      if(!instant&&curve.value<0)route(0);
      if(!instant&&isReaderVisible()&&!motion.matches&&sheet&&!contextLost){
        // The opening motion belongs to the letter; its first hinge does
        // not require a prepared village. Native ink stays on both sides.
        state.readerScrollTop=readerBody.scrollTop;
        curve.go(1);
        arrive(null);
        wake();
      }
      const mine=++ticket;
      state.preparing=true;
      syncAccess();
      const reveal=ok=>{
        if(mine!==ticket||!state.preparing)return;
        stopWaiting();
        if(ok&&!contextLost)route(1,instant);
        else if(curve.moving&&curve.value<0)waitForFold=true;
        else showStatic();
      };
      statusTimer=setTimeout(()=>{if(!staticTown)statusEl.hidden=false},960);
      timeoutTimer=setTimeout(()=>reveal(false),18000);
      prepareTown().then(()=>reveal(true),()=>reveal(false));
    }

    function returnToReaderFrom3D() {route(hasLetter()?0:-1)}

    function proceed() {
      if(alertOpen()||hasActiveTextSelection())return;
      if(state.preparing){
        if(curve.moving&&curve.target===1)return returnToReaderFrom3D();
        return;
      }
      if(curve.moving){
        if(curve.target===1) return returnToReaderFrom3D();
        if(curve.target===0&&curve.value<0)return route(-1);
        if(curve.value>0||state.visited)return enterTown();
        return route(0);
      }
      if(currentStop===1){route(-1);return}
      if(curve.value<0&&hasLetter())route(0);
      else enterTown();
    }

    function escape() {
      if(state.preparing){
        if(staticTown||curve.target===1)return returnToReaderFrom3D();
        stopWaiting();return
      }
      if(currentStop===1||curve.value>0)return returnToReaderFrom3D();
      if(currentStop===-1&&state.visited&&hasLetter())return route(0);
      if(currentStop===0&&state.visited)return enterTown();
      route(-1);
    }

    function wake() {
      if(!raf&&!document.hidden)raf=requestAnimationFrame(paint);
    }

    function paint(now) {
      raf=0;
      // Leave input headroom when only the lamp flame or river is moving.
      // A moving leaf, pointer or visit to a shop always owns the next frame.
      const atRest=last&&!motion.matches&&!curve.moving&&!drag&&heldValue===null;
      if(atRest&&!world?.adjusting()&&
         (currentStop===1&&now-last<30||currentStop===-1&&now-last<29&&
          Math.max(Math.abs(pointer.x-head.x),Math.abs(pointer.y-head.y))<.004)){
        wake();return;
      }
      const dt=last?law.clamp((now-last)/1000,0,curve.value<0?.14:.065):1/60;
      last=now;
      const reduced=motion.matches;
      // Only a genuine late resource can keep the outer wings waiting.
      // A reversal never waits for a network or GPU operation.
      const waiting=state.preparing&&!world&&curve.target===1&&curve.value>=.144;
      // Several touch samples can arrive together after a slow frame.
      // Move the visible hinge once per paint, even when the input queue
      // jumps from the middle of the book all the way to the other side.
      if(heldValue!==null){
        const step=Math.min(.064,dt*4.1);
        const delta=heldValue-curve.value;
        if(reduced||Math.abs(delta)<=step){curve.seek(heldValue);heldValue=null}
        else curve.seek(curve.value+Math.sign(delta)*step);
      }
      const value=waiting?curve.value:curve.tick(dt,reduced&&!state.preparing);
      pose=law.frame(innerWidth,innerHeight,value,card.id);
      if(waitForFold&&value>=0)showStatic();
      const present=!staticTown&&!contextLost&&!!sheet;
      const table=pose.roll<1&&!staticTown;
      if(bookOnTable!==table){
        bookOnTable=table;
        morning.classList.toggle('at-night',!table);
      }
      if(!reduced)clock+=dt;
      for(const key of ['x','y']){
        const desired=reduced||value>-.2?0:pointer[key];
        head[key]+=reduced?-head[key]:(desired-head[key])*(1-Math.exp(-8*dt));
      }
      sceneCanvas.style.visibility=present?'':'hidden';
      print.hidden=present;
      document.body.classList.toggle('front',value<0);
      if(present){
        try{
          const town=world&&pose.q>=.185;
          if(town)world.render(pose,dt,reduced,curve.target);
          else sheet.desk(pose);
          sheet.draw(pose,head,clock,!!town);
          frames++;
        }catch(error){
          console.warn('纸页渲染中断',error.message);
          if(pose.q>0)showStatic();
          else {sceneCanvas.style.visibility='hidden';print.hidden=false;fallback(pose)}
        }
      }
      if(table){
        const transform=present?'matrix3d('+sheet.registration(pose.readerWidth).join(',')+')':
          'scale('+pose.width/pose.readerWidth+')';
        material.style.setProperty('--reading-width',pose.readerWidth+'px');
        material.style.setProperty('--pose',transform);
        material.style.setProperty('--feed',pose.roll*100+'%');
        material.style.setProperty('--shade',pose.shadow);
        material.style.setProperty('--reach',Math.max(0,37-46*pose.open)+'%');
        envelopeStage.classList.toggle('is-lifting',pose.q>=.185);
        if(!present)fallback(pose);
      }
      const inkVisible=table&&value>-1;
      if(readerBackdrop.hidden&&inkVisible){
        readerBackdrop.hidden=false;
        readerBody.scrollTop=state.readerScrollTop;
        measureInk();
      } else if(!inkVisible)readerBackdrop.hidden=true;
      arrive(curve.moving||!Number.isInteger(value)?null:value);
      if(heldValue!==null||curve.moving&&!waiting||(!reduced&&present&&(value<0||pose.q>=.185))||world?.adjusting())wake();
      else last=0;
    }

    // Observation only. No input text, test-specific animation controls,
    // or copies of the recipient link are stored in this object.
    Object.defineProperty(window,'__xinsuiDebug',{configurable:true,get() {
      return {...world?.inspect(),id:card.id,cover:card.key,phase:curve.value,
        progress:law.clamp(curve.value),target:law.clamp(curve.target),destination:curve.target,
        stop:currentStop,moving:curve.moving,preparing:state.preparing,frame:frames,
        ink:pose?{roll:pose.roll,width:pose.readerWidth,span:pose.span}:null,
        coverHasBackdrop:!!sheet,coverUntainted:!!sheet&&frames>0,
        paperReady:!!sheet,townReady:!!world,static:staticTown,lost:contextLost};
    }});
    // Native vertical scroll owns long letters. Horizontal travel owns the
    // paper, apart from the village, where it only starts at the right rim.
    function down(e) {
      authorizedTap=false;
      if(alertOpen()||!e.isPrimary||e.button!==0||e.target.closest?.('#write-letter,#retry-scene,#read-letter,dialog')){
        drag=null;return;
      }
      const edge=currentStop===1;
      if(edge&&(!hasLetter()||(!staticTown&&!isReturnEdge(e.clientX))))return;
      const body=isReaderVisible()?readerBody:null;
      if(body)readingUntil=performance.now()+118;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:curve.value,stop:currentStop,
        edge,time:performance.now(),body,top:body?.scrollTop,tracking:false};
    }

    function move(e) {
      if(!motion.matches&&curve.value<0){
        pointer.x=law.clamp((e.clientX-innerWidth/2)*2/pose.width,-1,1);
        pointer.y=law.clamp((e.clientY-innerHeight/2)*2/pose.height,-1,1);
        wake();
      }
      const d=drag;
      if(!d||d.id!==e.pointerId)return;
      const dx=e.clientX-d.x,dy=e.clientY-d.y;
      if(Math.hypot(dx,dy)>7)d.moved=true;
      if(!d.moved)return;
      if(!d.tracking){
        if((d.body&&Math.abs(d.body.scrollTop-d.top)>2)||Math.abs(dy)>Math.abs(dx)*.93)d.scrolling=true;
        if(d.scrolling||Math.abs(dx)<10||d.edge&&dx>0)return;
        d.tracking=true;
        if(d.body)state.readerScrollTop=d.body.scrollTop;
        d.start=curve.value;
        d.sign=d.start===-1&&dx<0?-1:1;
        if(!d.edge&&!motion.matches){
          try{envelopeStage.setPointerCapture(e.pointerId)}catch(_){}
        }
      }
      if(d.scrolling||motion.matches||staticTown||contextLost||state.preparing)return;
      if(d.start>=0&&dx>0&&!world)return;
      const next=law.dragPaper({edge:d.edge,start:d.start,delta:d.sign*dx,
        width:innerWidth,duration:performance.now()-d.time});
      const min=d.start>0&&hasLetter()?0:-1,max=d.start<0&&hasLetter()?0:world?1:0;
      heldValue=law.clamp(next,min,max);
      if(curve.moving)curve.seek(curve.value);
      if(heldValue!==d.start)arrive(null);
      wake();
    }

    function up(e) {
      const d=drag;
      if(!d||d.id!==e.pointerId)return;
      move(e);
      drag=null;
      if(e.pointerType!=='mouse')pointer.x=pointer.y=0;
      const dx=e.clientX-d.x,elapsed=performance.now()-d.time;
      if(!d.moved){
        authorizedTap=!d.edge&&elapsed<620&&currentStop===d.stop;
        return;
      }
      if(!d.tracking||d.scrolling)return;
      if(d.edge&&(staticTown||motion.matches||state.preparing)){
        if(dx<-Math.min(64,innerWidth*.15))return returnToReaderFrom3D();
        return;
      }
      if(d.start===0&&dx>0&&!world&&dx>42)return enterTown();
      if(motion.matches){
        if(Math.abs(dx)<38)return;
        if(d.start===-1&&hasLetter())return route(0);
        if(d.start===-1||dx>0)return enterTown();
        return route(d.start>0&&hasLetter()?0:-1);
      }
      const stop=law.releasePaper({edge:d.edge,start:d.start,delta:d.sign*dx,
        width:innerWidth,duration:elapsed,value:heldValue??curve.value});
      if(stop!==null){
        if(stop===0&&!hasLetter())return d.start===-1?enterTown():route(-1);
        return route(stop);
      }
      // Slow release anywhere between stops leaves the book in the hand.
      // Another drag resumes from that exact angle. A tap completes the fold.
      wake();
    }

    function cancel() {
      heldValue=null;
      drag=null;
      pointer.x=pointer.y=0;
      authorizedTap=false;
    }

    function keys(e) {
      if(alertOpen()||e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key!=='Enter'&&e.key!==' '&&e.key!=='Escape')return;
      if(e.key!=='Escape'&&e.target.closest?.('#write-letter,#read-letter,#retry-scene,dialog'))return;
      if(e.repeat){e.preventDefault();return}
      if(live()&&world?.inspecting()&&e.key==='Escape')return;
      e.preventDefault();
      if(e.key==='Escape')escape();
      else proceed();
    }

    function syncFromHash(changed) {
      cancel();
      stopWaiting();
      if(errorBackdrop)errorBackdrop.hidden=true;
      state.decoded=decodeLetterHash(location.hash||edition?.letter);
      state.readerScrollTop=0;
      state.visited=staticTown=false;
      const skip=!changed&&consumeSkipEnvelopeOnce(location.href);
      populateLetter(hasLetter()?state.decoded.payload:{message:''});
      readerBody.scrollTop=0;
      curve.seek(-1);
      arrive(-1);
      if(state.decoded.status==='invalid'){
        ensureErrorDom();
        errorBackdrop.hidden=false;
        errorBackdrop.querySelector('#dismiss-letter-error').focus();
      } else if(state.decoded.status==='view'||skip)enterTown(true);
      syncAccess();
      wake();
    }

    sceneCanvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault();
      contextLost=true;
      if(curve.value>0||state.preparing)showStatic();
      wake();
    });
    sceneCanvas.addEventListener('webglcontextrestored',()=>{
      contextLost=false;
      // Three restores its render state in its own listener on this canvas.
      // Wait one frame before invalidating the shadow maps and the pond.
      requestAnimationFrame(()=>{
        staged?.invalidate();
        if(staticTown)enterTown(true);
        else {if(isReaderVisible())preheat();wake()}
      });
    });
    window.addEventListener('keydown',keys);
    window.addEventListener('pointerdown',down,true);
    window.addEventListener('pointermove',move,true);
    window.addEventListener('pointerup',up,true);
    window.addEventListener('pointercancel',cancel,true);
    window.addEventListener('blur',cancel);
    envelopeStage.addEventListener('pointerleave',()=>{pointer.x=pointer.y=0});
    envelopeStage.addEventListener('dragstart',e=>e.preventDefault());
    envelopeStage.addEventListener('click',e=>{
      if(e.detail===0||authorizedTap)proceed();
      authorizedTap=false;
    });
    flatStage.addEventListener('dragstart',e=>e.preventDefault());
    flatStage.addEventListener('click',e=>{
      if(staticTown&&!state.preparing&&e.target!==retryBtn&&!e.target.closest('button'))route(-1);
    });
    window.addEventListener('hashchange',()=>syncFromHash(true));
    window.addEventListener('resize',()=>{
      sheet?.resize();staged?.invalidate();wake();
    });
    document.addEventListener('visibilitychange',()=>{last=0;wake()});
    motion.addEventListener?.('change',wake);
    ensureReaderDom();
    ensureWriteEntry();
    syncFromHash(false);
    if(!slow)preparePaper().catch(()=>{});
  }

  /* ==================== BOOTSTRAP ==================== */
  var currentScript = document.currentScript;
  var pageMode = currentScript ? currentScript.getAttribute('data-page') : '';
  var cardAttr = currentScript ? currentScript.getAttribute('data-card') : '';

  function start() {
    // A missing (or empty) stylesheet would stack the editor and trap the
    // letter behind the envelope. Leave the route intact for the boot retry.
    if (!getComputedStyle(document.documentElement).getPropertyValue('--ltr-paper')) {
      var retry = document.getElementById('boot-retry');
      retry.style.cssText = 'max-width:90vw;padding:18px 24px 26px;text-align:center;background:#fbf6ec;color:#3a2b20;border:1px solid #bc9a6c;border-radius:4px';
      retry.querySelector('button').style.cssText = 'min-height:44px;padding:6px 18px;font:inherit;border:0;border-radius:4px;background:#9c271e;color:#fbf6ec;cursor:pointer';
      return;
    }
    layTable();
    if (pageMode === 'index') {
      initIndexApp();
    } else if (cardAttr) {
      initCardReader(cardAttr);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
