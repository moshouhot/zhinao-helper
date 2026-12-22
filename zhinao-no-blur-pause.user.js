// ==UserScript==
// @name         知鸟学习平台 - 失去焦点/切屏不暂停
// @namespace    https://www.zhi-niao.com/
// @version      1.3.0
// @description  阻止知鸟学习平台 (zhi-niao.com) 强制全屏防切屏弹窗与失焦暂停，移除页面水印，解锁进度条拖拽，并支持 1X~3X 预设及自定义倍速播放
// @author       moshouhot
// @license      MIT
// @homepageURL  https://github.com/moshouhot/zhinao-helper
// @supportURL   https://github.com/moshouhot/zhinao-helper/issues
// @updateURL    https://raw.githubusercontent.com/moshouhot/zhinao-helper/main/zhinao-no-blur-pause.user.js
// @downloadURL  https://raw.githubusercontent.com/moshouhot/zhinao-helper/main/zhinao-no-blur-pause.user.js
// @match        https://www.zhi-niao.com/*
// @match        https://*.zhi-niao.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const BLOCKED_VISIBILITY_EVENTS = new Set([
        'visibilitychange',
        'webkitvisibilitychange',
        'mozvisibilitychange',
        'msvisibilitychange',
    ]);

    const BLOCKED_FOCUS_EVENTS = new Set([
        'blur',
        'focusout',
    ]);

    const BLOCKED_OP_CODES = new Set([
        'OP_SCREEN_CAPTURE_CONTROL_APP',
        'OP_SECURE_WATER_MARK_APP',
    ]);

    const MIN_RATE = 1;
    const MAX_RATE = 3;
    const PRESET_RATES = [1, 1.5, 2, 3];
    const RATE_STORAGE_KEY = 'zn_tm_playback_rate';

    // 1. 伪装页面可见性与焦点状态（针对事件回调与定时器轮询）
    const defineGetter = (target, prop, value) => {
        if (!target) return;
        try {
            const desc = Object.getOwnPropertyDescriptor(target, prop);
            if (desc && desc.configurable === false) return;
            Object.defineProperty(target, prop, {
                get: () => value,
                configurable: true,
                enumerable: desc ? desc.enumerable : true,
            });
        } catch (e) {
            // 忽略不可重定义的属性
        }
    };

    defineGetter(Document.prototype, 'hidden', false);
    defineGetter(Document.prototype, 'webkitHidden', false);
    defineGetter(Document.prototype, 'visibilityState', 'visible');
    defineGetter(Document.prototype, 'webkitVisibilityState', 'visible');

    try {
        Document.prototype.hasFocus = function () {
            return true;
        };
    } catch (e) {}

    try {
        Object.defineProperty(Document.prototype, 'onvisibilitychange', {
            get: () => null,
            set: () => {},
            configurable: true,
        });
    } catch (e) {}

    try {
        Object.defineProperty(window, 'onblur', {
            get: () => null,
            set: () => {},
            configurable: true,
        });
    } catch (e) {}

    // 2. 在捕获阶段提前拦截窗口/文档级别的失焦与可见性事件，保留表单控件自身的 blur
    const stopIfPageLevelFocusLoss = (event) => {
        if (event.target === window || event.target === document) {
            event.stopImmediatePropagation();
        }
    };

    for (const type of BLOCKED_VISIBILITY_EVENTS) {
        window.addEventListener(type, (e) => e.stopImmediatePropagation(), true);
        document.addEventListener(type, (e) => e.stopImmediatePropagation(), true);
    }

    for (const type of BLOCKED_FOCUS_EVENTS) {
        window.addEventListener(type, stopIfPageLevelFocusLoss, true);
    }

    // 3. 拦截后续脚本绑定到 window/document 上的失焦与切屏监听
    const rawAddEventListener = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
        const eventType = typeof type === 'string' ? type.toLowerCase() : type;
        const isCapture = typeof options === 'boolean' ? options : Boolean(options && options.capture);

        if ((this === window || this === document) && BLOCKED_VISIBILITY_EVENTS.has(eventType)) {
            return;
        }

        if (this === window && BLOCKED_FOCUS_EVENTS.has(eventType) && !isCapture) {
            return;
        }

        return rawAddEventListener.call(this, type, listener, options);
    };

    // 4. 响应数据拦截：移除防切屏与水印开关，并解锁倍速 (isOpenDouble) 与进度条拖拽 (canFF)
    const stripBlockedOps = (data) => {
        if (!data || typeof data !== 'object') return data;
        const body = data.body;
        if (body && typeof body === 'object') {
            if (Array.isArray(body.opertationList)) {
                body.opertationList = body.opertationList.filter(
                    (item) => item && !BLOCKED_OP_CODES.has(item.operationCode)
                );
            }
            if (Array.isArray(body.operationList)) {
                body.operationList = body.operationList.filter(
                    (item) => item && !BLOCKED_OP_CODES.has(item.operationCode)
                );
            }
        }
        return data;
    };

    const clearWatermarkConfig = (data) => {
        if (!data || typeof data !== 'object') return data;
        const body = data.body;
        if (body && typeof body === 'object') {
            if ('waterRule' in body) body.waterRule = '';
            if ('model' in body) body.model = '';
            if ('openWatermark' in body) body.openWatermark = 0;
        }
        return data;
    };

    const unlockCoursePlayback = (data) => {
        if (!data || typeof data !== 'object') return data;
        const body = data.body;
        if (body && typeof body === 'object') {
            body.isOpenDouble = 1;
            body.canFF = '1';
            if ('openWatermark' in body) body.openWatermark = 0;
            if ('isWatermark' in body) body.isWatermark = 0;
            if (Array.isArray(body.courseFileArr)) {
                for (const item of body.courseFileArr) {
                    if (item && typeof item === 'object') {
                        if ('canFF' in item) item.canFF = '1';
                        if ('isOpenDouble' in item) item.isOpenDouble = 1;
                    }
                }
            }
        }
        return data;
    };

    const RESPONSE_PATCHERS = [
        {
            match: (url) => url.includes('queryVasOperation2NativeList.do'),
            patch: stripBlockedOps,
        },
        {
            match: (url) => url.includes('securewatermarkclient/query.do'),
            patch: clearWatermarkConfig,
        },
        {
            match: (url) =>
                url.includes('queryCourseDetail.do') ||
                url.includes('queryStoreCourseDetail.do') ||
                url.includes('selectResourceRule.do'),
            patch: unlockCoursePlayback,
        },
    ];

    const getPatcherForUrl = (url) => {
        if (!url) return null;
        const s = String(url);
        for (const entry of RESPONSE_PATCHERS) {
            if (entry.match(s)) return entry.patch;
        }
        return null;
    };

    const rawXhrOpen = XMLHttpRequest.prototype.open;
    const rawXhrSend = XMLHttpRequest.prototype.send;
    const responseTextDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText');
    const responseDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'response');

    XMLHttpRequest.prototype.open = function (method, url) {
        try {
            this.__znPatcher = getPatcherForUrl(url);
        } catch (e) {
            this.__znPatcher = null;
        }
        return rawXhrOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function () {
        if (this.__znPatcher && responseTextDesc && responseTextDesc.get && responseDesc && responseDesc.get) {
            const xhr = this;
            const patcher = this.__znPatcher;
            let cachedText = null;
            let cachedJson = null;
            let processed = false;

            const processIfReady = () => {
                if (processed || xhr.readyState !== 4) return;
                processed = true;
                try {
                    const rt = xhr.responseType;
                    if (!rt || rt === 'text') {
                        const rawText = responseTextDesc.get.call(xhr);
                        if (typeof rawText === 'string' && rawText) {
                            const parsed = JSON.parse(rawText);
                            patcher(parsed);
                            cachedJson = parsed;
                            cachedText = JSON.stringify(parsed);
                        }
                    } else if (rt === 'json') {
                        const rawObj = responseDesc.get.call(xhr);
                        if (rawObj && typeof rawObj === 'object') {
                            cachedJson = patcher(JSON.parse(JSON.stringify(rawObj)));
                            cachedText = JSON.stringify(cachedJson);
                        }
                    }
                } catch (e) {
                    processed = false;
                }
            };

            try {
                Object.defineProperty(xhr, 'responseText', {
                    configurable: true,
                    get: () => {
                        processIfReady();
                        return cachedText !== null ? cachedText : responseTextDesc.get.call(xhr);
                    },
                });
                Object.defineProperty(xhr, 'response', {
                    configurable: true,
                    get: () => {
                        processIfReady();
                        if (xhr.responseType === 'json' && cachedJson !== null) {
                            return cachedJson;
                        }
                        if ((!xhr.responseType || xhr.responseType === 'text') && cachedText !== null) {
                            return cachedText;
                        }
                        return responseDesc.get.call(xhr);
                    },
                });
            } catch (e) {}
        }
        return rawXhrSend.apply(this, arguments);
    };

    if (typeof window.fetch === 'function') {
        const rawFetch = window.fetch;
        window.fetch = async function (input) {
            const url = typeof input === 'string' ? input : (input && input.url) || String(input);
            const patcher = getPatcherForUrl(url);
            const res = await rawFetch.apply(this, arguments);
            if (!patcher) {
                return res;
            }
            try {
                const clone = res.clone();
                const data = await clone.json();
                patcher(data);
                const headers = new Headers(res.headers);
                headers.delete('content-length');
                return new Response(JSON.stringify(data), {
                    status: res.status,
                    statusText: res.statusText,
                    headers,
                });
            } catch (e) {
                return res;
            }
        };
    }

    // 5. 播放速率（1X~3X：1X / 1.5X / 2X / 3X / 自定义X）与进度条拖拽体验增强
    const clampRate = (value) => {
        const num = typeof value === 'number' ? value : parseFloat(String(value).trim());
        if (!Number.isFinite(num)) return null;
        const clamped = Math.min(MAX_RATE, Math.max(MIN_RATE, num));
        return Math.round(clamped * 100) / 100;
    };

    const loadSavedRate = () => {
        try {
            const raw = sessionStorage.getItem(RATE_STORAGE_KEY);
            const parsed = raw ? clampRate(raw) : null;
            return parsed !== null ? parsed : 1;
        } catch (e) {
            return 1;
        }
    };

    let selectedRate = loadSavedRate();

    const saveRate = (rate) => {
        try {
            sessionStorage.setItem(RATE_STORAGE_KEY, String(rate));
        } catch (e) {}
    };

    const formatRateLabel = (rate) => `${rate}X`;

    const formatTime = (sec) => {
        if (!Number.isFinite(sec) || sec < 0) return '00:00';
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    const getMediaElements = () => {
        return Array.from(document.querySelectorAll('video, audio'));
    };

    const syncAllSpeedUIs = () => {
        const wraps = document.querySelectorAll('.zn-tm-speed-wrap');
        wraps.forEach((wrap) => {
            const btn = wrap.querySelector('.zn-tm-speed-btn');
            if (btn) {
                btn.textContent = formatRateLabel(selectedRate);
                btn.classList.toggle('zn-rate-boost', selectedRate > 1);
            }
            const opts = wrap.querySelectorAll('.zn-tm-speed-opt');
            opts.forEach((opt) => {
                const r = Number(opt.dataset.rate);
                opt.classList.toggle('active', Math.abs(r - selectedRate) < 0.001);
            });
            const input = wrap.querySelector('.zn-tm-rate-input');
            if (input && document.activeElement !== input) {
                input.value = String(selectedRate);
            }
        });
    };

    const applyPlaybackRate = (rawRate, targetMedia) => {
        const rate = clampRate(rawRate);
        if (rate === null) return false;
        selectedRate = rate;
        saveRate(rate);

        const targets = targetMedia ? [targetMedia] : getMediaElements();
        for (const el of targets) {
            try {
                el.defaultPlaybackRate = rate;
                if (Math.abs(el.playbackRate - rate) > 0.001) {
                    el.playbackRate = rate;
                }
            } catch (e) {}
        }

        syncAllSpeedUIs();
        return true;
    };

    const closeAllSpeedMenus = (exceptWrap) => {
        document.querySelectorAll('.zn-tm-speed-wrap.zn-open').forEach((w) => {
            if (w !== exceptWrap) w.classList.remove('zn-open');
        });
    };

    const createSpeedControl = (targetMedia) => {
        const wrap = document.createElement('div');
        wrap.className = 'zn-tm-speed-wrap';

        const btn = document.createElement('div');
        btn.className = 'zn-tm-speed-btn';
        btn.title = '倍速播放 (1X ~ 3X)';
        btn.textContent = formatRateLabel(selectedRate);
        btn.classList.toggle('zn-rate-boost', selectedRate > 1);

        const menu = document.createElement('div');
        menu.className = 'zn-tm-speed-menu';

        for (const preset of PRESET_RATES) {
            const opt = document.createElement('div');
            opt.className = 'zn-tm-speed-opt';
            opt.dataset.rate = String(preset);
            opt.textContent = formatRateLabel(preset);
            if (Math.abs(preset - selectedRate) < 0.001) {
                opt.classList.add('active');
            }
            opt.addEventListener('click', (e) => {
                e.stopPropagation();
                applyPlaybackRate(preset, targetMedia);
                wrap.classList.remove('zn-open');
            });
            menu.appendChild(opt);
        }

        const divider = document.createElement('div');
        divider.className = 'zn-tm-speed-divider';
        menu.appendChild(divider);

        const customRow = document.createElement('div');
        customRow.className = 'zn-tm-custom-row';

        const customLabel = document.createElement('span');
        customLabel.className = 'zn-tm-custom-label';
        customLabel.textContent = '自定义';

        const inputWrap = document.createElement('div');
        inputWrap.className = 'zn-tm-custom-input-wrap';

        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'zn-tm-rate-input';
        input.min = String(MIN_RATE);
        input.max = String(MAX_RATE);
        input.step = '0.1';
        input.placeholder = '1~3';
        input.value = String(selectedRate);

        const applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'zn-tm-rate-apply';
        applyBtn.textContent = 'X';
        applyBtn.title = '应用自定义倍速 (1~3X)';

        const commitCustom = () => {
            const parsed = clampRate(input.value);
            if (parsed === null) {
                input.classList.add('zn-invalid');
                setTimeout(() => input.classList.remove('zn-invalid'), 500);
                return;
            }
            input.value = String(parsed);
            applyPlaybackRate(parsed, targetMedia);
            wrap.classList.remove('zn-open');
        };

        input.addEventListener('click', (e) => e.stopPropagation());
        input.addEventListener('mousedown', (e) => e.stopPropagation());
        input.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
                e.preventDefault();
                commitCustom();
            } else if (e.key === 'Escape') {
                wrap.classList.remove('zn-open');
            }
        });
        input.addEventListener('keyup', (e) => e.stopPropagation());
        input.addEventListener('keypress', (e) => e.stopPropagation());

        applyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            commitCustom();
        });

        inputWrap.appendChild(input);
        inputWrap.appendChild(applyBtn);
        customRow.appendChild(customLabel);
        customRow.appendChild(inputWrap);
        menu.appendChild(customRow);

        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const willOpen = !wrap.classList.contains('zn-open');
            closeAllSpeedMenus(wrap);
            wrap.classList.toggle('zn-open', willOpen);
        });

        menu.addEventListener('click', (e) => e.stopPropagation());
        menu.addEventListener('mousedown', (e) => e.stopPropagation());

        wrap.appendChild(btn);
        wrap.appendChild(menu);
        return wrap;
    };

    const enhanceProgressBar = (bar) => {
        const progressContainer = bar.querySelector('.progress-container');
        if (!progressContainer || progressContainer.dataset.znDragEnhanced === '1') return;
        progressContainer.dataset.znDragEnhanced = '1';

        progressContainer.addEventListener('mousedown', () => {
            progressContainer.classList.add('zn-dragging');
            const stopDrag = () => {
                progressContainer.classList.remove('zn-dragging');
                document.removeEventListener('mouseup', stopDrag, true);
            };
            document.addEventListener('mouseup', stopDrag, true);
        });
    };

    const enhanceVideoControlBar = (bar) => {
        if (!bar) return;
        enhanceProgressBar(bar);

        const rightControls = bar.querySelector('.right-controls');
        if (!rightControls) return;

        const existingSpeedCtrl = rightControls.querySelector('.speed-control');
        if (existingSpeedCtrl) {
            existingSpeedCtrl.classList.add('zn-tm-enhanced');
            if (!existingSpeedCtrl.querySelector('.zn-tm-speed-wrap')) {
                existingSpeedCtrl.appendChild(createSpeedControl(null));
            }
            return;
        }

        if (!rightControls.querySelector('.zn-tm-speed-wrap')) {
            const holder = document.createElement('div');
            holder.className = 'speed-control zn-tm-enhanced zn-tm-injected-speed';
            holder.appendChild(createSpeedControl(null));
            rightControls.appendChild(holder);
        }
    };

    const attachFallbackBarIfNeeded = (media) => {
        if (!media || !media.isConnected) return;
        // 若由主播放器控制条接管，则不重复挂载悬浮条
        if (
            media.closest('#course-video') ||
            media.id === 'course-audio' ||
            document.querySelector('.video-control-bar .zn-tm-speed-wrap')
        ) {
            return;
        }
        const host = media.parentElement;
        if (!host || host.querySelector('.zn-tm-fallback-bar')) return;

        const hostStyle = window.getComputedStyle(host);
        if (hostStyle.position === 'static') {
            host.style.position = 'relative';
        }

        const bar = document.createElement('div');
        bar.className = 'zn-tm-fallback-bar';

        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'zn-tm-fb-btn';
        playBtn.textContent = media.paused ? '播放' : '暂停';
        playBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (media.paused) {
                media.play().catch(() => {});
            } else {
                media.pause();
            }
        });

        const range = document.createElement('input');
        range.type = 'range';
        range.className = 'zn-tm-fb-range';
        range.min = '0';
        range.max = '1000';
        range.value = '0';

        const timeText = document.createElement('span');
        timeText.className = 'zn-tm-fb-time';
        timeText.textContent = '00:00 / 00:00';

        let draggingRange = false;
        const syncProgress = () => {
            const dur = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : 0;
            const cur = Number.isFinite(media.currentTime) ? media.currentTime : 0;
            playBtn.textContent = media.paused ? '播放' : '暂停';
            timeText.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
            if (!draggingRange && dur > 0) {
                range.value = String(Math.round((cur / dur) * 1000));
            }
        };

        range.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            draggingRange = true;
        });
        range.addEventListener('input', (e) => {
            e.stopPropagation();
            const dur = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : 0;
            if (dur > 0) {
                const targetTime = (Number(range.value) / 1000) * dur;
                media.currentTime = targetTime;
                timeText.textContent = `${formatTime(targetTime)} / ${formatTime(dur)}`;
            }
        });
        range.addEventListener('change', (e) => {
            e.stopPropagation();
            draggingRange = false;
        });
        range.addEventListener('mouseup', () => {
            draggingRange = false;
        });

        media.addEventListener('timeupdate', syncProgress);
        media.addEventListener('loadedmetadata', syncProgress);
        media.addEventListener('play', syncProgress);
        media.addEventListener('pause', syncProgress);

        bar.appendChild(playBtn);
        bar.appendChild(range);
        bar.appendChild(timeText);
        bar.appendChild(createSpeedControl(media));
        bar.addEventListener('click', (e) => e.stopPropagation());

        host.appendChild(bar);
        syncProgress();
    };

    const removeRedundantFallbackBars = () => {
        if (!document.querySelector('.video-control-bar .zn-tm-speed-wrap')) return;
        document.querySelectorAll('.zn-tm-fallback-bar').forEach((el) => el.remove());
    };

    const hideWatermarks = () => {
        const suppress = (el) => {
            if (!el || el.classList.contains('video-control-bar') || el.closest('.video-control-bar')) {
                return;
            }
            if (el.dataset.znWmHidden === '1') return;
            el.dataset.znWmHidden = '1';
            el.style.setProperty('display', 'none', 'important');
            el.style.setProperty('background-image', 'none', 'important');
            el.style.setProperty('visibility', 'hidden', 'important');
            el.style.setProperty('opacity', '0', 'important');
        };

        document.querySelectorAll('.zn-watermarker, div[id="fullScreen"]').forEach(suppress);

        document.querySelectorAll('div[style*="data:image/png"]').forEach((el) => {
            if (
                el.style &&
                el.style.pointerEvents === 'none' &&
                typeof el.style.backgroundImage === 'string' &&
                el.style.backgroundImage.includes('data:image/png')
            ) {
                suppress(el);
            }
        });
    };

    const scanAndEnhance = () => {
        hideWatermarks();
        document.querySelectorAll('.video-control-bar').forEach(enhanceVideoControlBar);
        removeRedundantFallbackBars();
        for (const media of getMediaElements()) {
            if (selectedRate !== 1 && !media.ended && Math.abs(media.playbackRate - selectedRate) > 0.001) {
                try {
                    media.defaultPlaybackRate = selectedRate;
                    media.playbackRate = selectedRate;
                } catch (e) {}
            }
            attachFallbackBarIfNeeded(media);
        }
        syncAllSpeedUIs();
    };

    const injectStyles = () => {
        if (document.getElementById('zn-tm-helper-styles')) return;
        const style = document.createElement('style');
        style.id = 'zn-tm-helper-styles';
        style.textContent = `
            .speed-control.zn-tm-enhanced > .speed-btn,
            .speed-control.zn-tm-enhanced > .speed-menu {
                display: none !important;
            }
            .zn-tm-speed-wrap {
                position: relative;
                display: inline-flex;
                align-items: center;
                user-select: none;
            }
            .zn-tm-speed-btn {
                color: #fff;
                cursor: pointer;
                font-size: 14px;
                min-width: 36px;
                padding: 0 6px;
                line-height: 26px;
                text-align: center;
                border-radius: 4px;
                transition: background 0.2s ease, color 0.2s ease;
            }
            .zn-tm-speed-btn:hover {
                background: rgba(255, 255, 255, 0.14);
            }
            .zn-tm-speed-btn.zn-rate-boost {
                color: #fa534a;
                font-weight: 700;
            }
            .zn-tm-speed-menu {
                position: absolute;
                right: 0;
                bottom: 100%;
                margin-bottom: 6px;
                min-width: 128px;
                padding: 6px 0;
                background: rgba(36, 36, 38, 0.96);
                border: 1px solid rgba(255, 255, 255, 0.18);
                border-radius: 6px;
                box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
                opacity: 0;
                visibility: hidden;
                transform: translateY(6px);
                transition: opacity 0.16s ease, transform 0.16s ease, visibility 0.16s ease;
                z-index: 9999;
            }
            .zn-tm-speed-menu::after {
                content: '';
                position: absolute;
                left: 0;
                right: 0;
                top: 100%;
                height: 10px;
            }
            .zn-tm-speed-wrap:hover .zn-tm-speed-menu,
            .zn-tm-speed-wrap.zn-open .zn-tm-speed-menu,
            .zn-tm-speed-wrap:focus-within .zn-tm-speed-menu {
                opacity: 1;
                visibility: visible;
                transform: translateY(0);
            }
            .zn-tm-speed-opt {
                padding: 6px 14px;
                font-size: 13px;
                color: #e5e5e5;
                text-align: center;
                cursor: pointer;
                transition: background 0.15s ease, color 0.15s ease;
            }
            .zn-tm-speed-opt:hover {
                background: rgba(255, 255, 255, 0.14);
                color: #fff;
            }
            .zn-tm-speed-opt.active {
                color: #fa534a;
                font-weight: 700;
                background: rgba(250, 83, 74, 0.12);
            }
            .zn-tm-speed-divider {
                height: 1px;
                margin: 5px 10px;
                background: rgba(255, 255, 255, 0.14);
            }
            .zn-tm-custom-row {
                padding: 4px 10px 4px;
                display: flex;
                flex-direction: column;
                gap: 4px;
            }
            .zn-tm-custom-label {
                font-size: 11px;
                color: #aaa;
                text-align: left;
            }
            .zn-tm-custom-input-wrap {
                display: flex;
                align-items: center;
                gap: 4px;
            }
            .zn-tm-rate-input {
                width: 62px;
                height: 24px;
                padding: 0 6px;
                box-sizing: border-box;
                border: 1px solid rgba(255, 255, 255, 0.28);
                border-radius: 4px;
                background: rgba(0, 0, 0, 0.45);
                color: #fff;
                font-size: 12px;
                outline: none;
            }
            .zn-tm-rate-input:focus {
                border-color: #fa534a;
            }
            .zn-tm-rate-input.zn-invalid {
                border-color: #ff4d4f;
                background: rgba(255, 77, 79, 0.2);
            }
            .zn-tm-rate-apply {
                height: 24px;
                padding: 0 8px;
                border: none;
                border-radius: 4px;
                background: #fa534a;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
            }
            .zn-tm-rate-apply:hover {
                background: #ff6b63;
            }

            /* 扩大进度条可抓取热区并消除拖拽过渡延迟 */
            .video-control-bar .progress-container {
                position: relative;
            }
            .video-control-bar .progress-container::before {
                content: '';
                position: absolute;
                left: 0;
                right: 0;
                top: -10px;
                bottom: -6px;
                cursor: pointer;
            }
            .video-control-bar .progress-container.zn-dragging {
                height: 6px !important;
            }
            .video-control-bar .progress-container.zn-dragging .progress-thumb {
                top: -3px !important;
                transition: none !important;
            }
            .video-control-bar .progress-container.zn-dragging .progress-bar {
                transition: none !important;
            }
            .video-control-bar .progress-container.zn-dragging .progress-bar .progress-tooltip {
                visibility: visible !important;
            }

            /* 兜底独立控制条（用于无 .video-control-bar 的 iframe / MOOC 视频） */
            .zn-tm-fallback-bar {
                position: absolute;
                left: 12px;
                right: 12px;
                bottom: 12px;
                z-index: 9998;
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 6px 12px;
                border-radius: 8px;
                background: rgba(0, 0, 0, 0.72);
                backdrop-filter: blur(8px);
                color: #fff;
                font-size: 12px;
            }
            .zn-tm-fb-btn {
                border: none;
                border-radius: 4px;
                background: rgba(255, 255, 255, 0.16);
                color: #fff;
                padding: 3px 10px;
                cursor: pointer;
                font-size: 12px;
            }
            .zn-tm-fb-btn:hover {
                background: rgba(255, 255, 255, 0.28);
            }
            .zn-tm-fb-range {
                flex: 1;
                cursor: pointer;
                accent-color: #fa534a;
            }
            .zn-tm-fb-time {
                min-width: 82px;
                text-align: center;
                color: #ddd;
                font-variant-numeric: tabular-nums;
            }

            /* 隐藏页面与播放器水印 */
            .zn-watermarker,
            div[id="fullScreen"]:not(.video-control-bar),
            #watermarkDom > div[style*="data:image/png"][style*="pointer-events: none"],
            #watermarkFrame > div[style*="data:image/png"][style*="pointer-events: none"] {
                display: none !important;
                background-image: none !important;
                visibility: hidden !important;
                opacity: 0 !important;
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    };

    const handleMediaEvent = (event) => {
        const target = event.target;
        if (!(target instanceof HTMLMediaElement)) return;
        if (event.type === 'loadedmetadata' || event.type === 'play') {
            if (selectedRate !== 1 && Math.abs(target.playbackRate - selectedRate) > 0.001) {
                try {
                    target.defaultPlaybackRate = selectedRate;
                    target.playbackRate = selectedRate;
                } catch (e) {}
            }
            syncAllSpeedUIs();
        } else if (event.type === 'ratechange') {
            if (!target.ended && !target.paused) {
                const clamped = clampRate(target.playbackRate);
                if (clamped !== null && Math.abs(clamped - selectedRate) > 0.001) {
                    selectedRate = clamped;
                    saveRate(clamped);
                    syncAllSpeedUIs();
                }
            }
        }
    };

    document.addEventListener('loadedmetadata', handleMediaEvent, true);
    document.addEventListener('play', handleMediaEvent, true);
    document.addEventListener('ratechange', handleMediaEvent, true);

    const initUI = () => {
        injectStyles();
        scanAndEnhance();

        document.addEventListener('click', () => closeAllSpeedMenus(null));

        const targetRoot = document.body || document.documentElement;
        if (targetRoot) {
            let scheduled = false;
            const observer = new MutationObserver(() => {
                if (scheduled) return;
                scheduled = true;
                requestAnimationFrame(() => {
                    scheduled = false;
                    scanAndEnhance();
                });
            });
            observer.observe(targetRoot, { childList: true, subtree: true });
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initUI, { once: true });
    } else {
        initUI();
    }
})();
