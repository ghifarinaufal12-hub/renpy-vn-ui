/* global SillyTavern, jQuery */

const EXT_KEY = 'renpy_vn_ui';

const state = {
    enabled: false,
    showSprite: true,
    typewriterSpeed: 16,
    pages: [],
    pageIndex: 0,
    typingTimer: null,
    isTyping: false,
    isGenerating: false,
    didStream: false,
    lastSpriteSrc: '',
    lastRenderedKey: '',
    lastStreamText: '',
    chatObserver: null,
};

function getCtx() {
    return SillyTavern.getContext();
}

function loadSettings() {
    const ctx = getCtx();
    if (!ctx.extensionSettings[EXT_KEY]) {
        ctx.extensionSettings[EXT_KEY] = {
            enabled: false,
            showSprite: true,
            typewriterSpeed: 16,
        };
    }
    const saved = ctx.extensionSettings[EXT_KEY];
    state.enabled = Boolean(saved.enabled);
    state.showSprite = saved.showSprite !== false;
    state.typewriterSpeed = Number.isFinite(saved.typewriterSpeed) ? saved.typewriterSpeed : 16;
}

function saveSettings() {
    const ctx = getCtx();
    ctx.extensionSettings[EXT_KEY] = {
        enabled: state.enabled,
        showSprite: state.showSprite,
        typewriterSpeed: state.typewriterSpeed,
    };
    ctx.saveSettingsDebounced();
}

function escapeHtml(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function formatVNText(rawText) {
    const safe = escapeHtml(rawText);
    return safe.replace(/(\*[^*\n]+\*|"[^"\n]+")/g, (match) => {
        if (match.charAt(0) === '*') {
            return `<span class='renpy-action'>${match}</span>`;
        }
        return `<span class='renpy-quote'>${match}</span>`;
    });
}

function splitIntoPages(text) {
    if (!text || !text.trim()) return ['...'];
    const paragraphs = text
        .split(/\n+/)
        .map(p => p.trim())
        .filter(Boolean);

    if (paragraphs.length > 1 && paragraphs[0] === '...') {
        paragraphs.shift();
    }

    const maxChars = window.innerWidth <= 768 ? 170 : 280;
    const pages = [];

    for (const p of paragraphs) {
        if (p.length <= maxChars) {
            pages.push(p);
        } else {
            const sentences = p.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [p];
            let chunk = '';
            for (const s of sentences) {
                if ((chunk + s).length > maxChars && chunk) {
                    pages.push(chunk.trim());
                    chunk = s;
                } else {
                    chunk += s;
                }
            }
            if (chunk.trim()) pages.push(chunk.trim());
        }
    }
    return pages.length ? pages : [text.trim()];
}

function stopTypewriter() {
    if (state.typingTimer) {
        clearInterval(state.typingTimer);
        state.typingTimer = null;
    }
    state.isTyping = false;
}

function renderCurrentPage(instant = false) {
    stopTypewriter();
    const contentEl = document.getElementById('renpy-text-content');
    const pageEl = document.getElementById('renpy-page-indicator');
    const spriteEl = document.getElementById('renpy-sprite-img');
    if (!contentEl || !pageEl) return;

    contentEl.scrollTop = 0;
    const text = state.pages[state.pageIndex] || '';
    const pageLabel = state.pages.length > 1
        ? `${state.pageIndex + 1} / ${state.pages.length}`
        : '';

    if (instant || state.typewriterSpeed <= 0) {
        contentEl.innerHTML = formatVNText(text);
        pageEl.innerHTML = `${pageLabel} <span class='renpy-caret'>▼</span>`;
        spriteEl?.classList.remove('is-speaking');
        return;
    }

    state.isTyping = true;
    let idx = 0;
    contentEl.textContent = '';
    pageEl.textContent = pageLabel;
    spriteEl?.classList.add('is-speaking');

    state.typingTimer = setInterval(() => {
        idx += 1;
        contentEl.textContent = text.slice(0, idx);
        if (idx >= text.length) {
            stopTypewriter();
            contentEl.innerHTML = formatVNText(text);
            pageEl.innerHTML = `${pageLabel} <span class='renpy-caret'>▼</span>`;
            spriteEl?.classList.remove('is-speaking');
        }
    }, state.typewriterSpeed);
}

function finishOrAdvance() {
    if (state.isTyping) {
        renderCurrentPage(true);
        return;
    }
    if (state.pageIndex < state.pages.length - 1) {
        state.pageIndex += 1;
        renderCurrentPage(false);
    } else {
        openReplyBar(true);
    }
}

function getActiveCharacterAvatar() {
    const ctx = getCtx();
    if (ctx.characterId !== undefined && ctx.characters?.[ctx.characterId]) {
        const char = ctx.characters[ctx.characterId];
        if (char.avatar) {
            return `/characters/${encodeURIComponent(char.avatar)}`;
        }
    }
    return '';
}

function updateSprite(expressionImageSrc = null) {
    const spriteEl = document.getElementById('renpy-sprite-img');
    if (!spriteEl) return;

    if (!state.showSprite) {
        spriteEl.classList.add('is-hidden');
        return;
    }

    let src = expressionImageSrc;
    let isFallback = false;

    if (!src) {
        const stExprImg = document.querySelector('#expression-holder img');
        if (stExprImg && stExprImg.getAttribute('src')) {
            src = stExprImg.getAttribute('src');
        }
    }

    if (!src) {
        src = getActiveCharacterAvatar();
        isFallback = true;
    }

    if (!src) {
        spriteEl.classList.add('is-hidden');
        return;
    }

    state.lastSpriteSrc = src;
    spriteEl.src = src;
    spriteEl.classList.toggle('is-portrait-fallback', isFallback);
    spriteEl.classList.remove('is-hidden');
}

function showLiveStreamingText(liveText) {
    if (!state.enabled || !liveText) return;
    const cleaned = liveText.trim();
    if (!cleaned || cleaned === '...') return;
    if (cleaned === state.lastStreamText) return;

    state.didStream = true;
    state.lastStreamText = cleaned;
    stopTypewriter();

    const contentEl = document.getElementById('renpy-text-content');
    const pageEl = document.getElementById('renpy-page-indicator');
    if (contentEl) {
        contentEl.innerHTML = formatVNText(cleaned);
        contentEl.scrollTop = contentEl.scrollHeight;
    }
    if (pageEl) {
        pageEl.textContent = '';
    }
}

function syncFromLatestMessage(instant = false, force = false) {
    if (!state.enabled) return;

    const ctx = getCtx();
    const chat = ctx.chat || [];
    const namebox = document.getElementById('renpy-namebox');
    const prevBtn = document.getElementById('renpy-btn-prev');
    const nextBtn = document.getElementById('renpy-btn-next');

    if (!chat.length) {
        state.lastRenderedKey = 'empty';
        if (namebox) {
            namebox.textContent = '';
            namebox.classList.add('is-empty');
        }
        state.pages = ['Select a character or tap Reply to begin the story.'];
        state.pageIndex = 0;
        renderCurrentPage(true);
        updateSprite();
        return;
    }

    const lastMsg = chat[chat.length - 1];
    let rawText = lastMsg.mes || '';

    if (!rawText.trim() || rawText.trim() === '...') {
        const domText = document.querySelector('#chat .last_mes .mes_text')?.innerText;
        if (domText && domText.trim() && domText.trim() !== '...') {
            rawText = domText;
        }
    }

    if (state.isGenerating && (!rawText.trim() || rawText.trim() === '...')) {
        return;
    }

    const speakerName = lastMsg.name || (lastMsg.is_user ? (ctx.name1 || 'You') : 'Narrator');
    const renderKey = `${chat.length}:${speakerName}:${rawText}`;
    if (!force && renderKey === state.lastRenderedKey) {
        return;
    }
    state.lastRenderedKey = renderKey;

    if (namebox) {
        namebox.textContent = speakerName;
        namebox.classList.toggle('is-empty', Boolean(lastMsg.is_system));
    }

    const canSwipe = !lastMsg.is_user && !lastMsg.is_system;
    if (prevBtn) prevBtn.disabled = !canSwipe;
    if (nextBtn) nextBtn.disabled = !canSwipe;

    state.pages = splitIntoPages(rawText);
    state.pageIndex = 0;
    renderCurrentPage(instant);
    updateSprite();
}

function openReplyBar(focus = false) {
    const wrap = document.getElementById('renpy-reply-wrap');
    const input = document.getElementById('renpy-reply-input');
    if (!wrap) return;
    wrap.classList.add('is-open');
    if (focus && input) input.focus();
}

function toggleReplyBar() {
    const wrap = document.getElementById('renpy-reply-wrap');
    const input = document.getElementById('renpy-reply-input');
    if (!wrap) return;
    const willOpen = !wrap.classList.contains('is-open');
    wrap.classList.toggle('is-open', willOpen);
    if (willOpen && input) input.focus();
}

function sendPlayerReply() {
    const input = document.getElementById('renpy-reply-input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;

    const stTextarea = document.getElementById('send_textarea');
    const stSendBtn = document.getElementById('send_but');
    if (stTextarea && stSendBtn) {
        stTextarea.value = text;
        stTextarea.dispatchEvent(new Event('input', { bubbles: true }));
        input.value = '';
        document.getElementById('renpy-reply-wrap')?.classList.remove('is-open');
        stSendBtn.click();
    }
}

function triggerSwipe(direction) {
    const selector = direction === 'left'
        ? '#chat .last_mes .swipe_left'
        : '#chat .last_mes .swipe_right';
    const btn = document.querySelector(selector);
    if (btn) btn.click();
}

function openHistoryModal() {
    const modal = document.getElementById('renpy-history-modal');
    const list = document.getElementById('renpy-history-list');
    if (!modal || !list) return;

    const ctx = getCtx();
    const chat = ctx.chat || [];
    list.innerHTML = '';

    for (const msg of chat) {
        const entry = document.createElement('div');
        entry.className = `renpy-hist-entry ${msg.is_user ? 'is-user' : ''}`;

        const nameEl = document.createElement('div');
        nameEl.className = 'renpy-hist-name';
        nameEl.textContent = msg.name || (msg.is_user ? (ctx.name1 || 'You') : 'Narrator');

        const textEl = document.createElement('div');
        textEl.className = 'renpy-hist-text';
        textEl.innerHTML = formatVNText(msg.mes || '');

        entry.appendChild(nameEl);
        entry.appendChild(textEl);
        list.appendChild(entry);
    }

    modal.classList.add('is-open');
    list.scrollTop = list.scrollHeight;
}

function closeHistoryModal() {
    document.getElementById('renpy-history-modal')?.classList.remove('is-open');
}

function setVNEnabled(enabled) {
    state.enabled = enabled;
    document.body.classList.toggle('renpy-vn-active', enabled);
    document.body.classList.remove('renpy-vn-hidden');
    document.body.classList.remove('renpy-show-st-menu');

    const checkbox = document.getElementById('renpy_vn_enabled_checkbox');
    if (checkbox) checkbox.checked = enabled;

    saveSettings();
    if (enabled) {
        syncFromLatestMessage(true, true);
    } else {
        stopTypewriter();
    }
}

function buildVNOverlay() {
    if (document.getElementById('renpy-vn-root')) return;

    const root = document.createElement('div');
    root.id = 'renpy-vn-root';
    root.innerHTML = `
        <div id="renpy-unhide-hint">UI Hidden — Tap here to restore</div>

        <div id="renpy-sprite-stage">
            <img id="renpy-sprite-img" class="is-hidden" alt="Character Sprite" />
        </div>

        <div id="renpy-reply-wrap">
            <textarea id="renpy-reply-input" placeholder="Say or do something..."></textarea>
            <button id="renpy-reply-send" type="button">Send</button>
        </div>

        <div id="renpy-dialogue-wrap">
            <div id="renpy-namebox"></div>
            <div id="renpy-textbox">
                <div id="renpy-text-content"></div>
                <div id="renpy-page-indicator"><span class="renpy-caret">▼</span></div>
                <div id="renpy-quick-menu">
                    <button class="renpy-qbtn" id="renpy-btn-prev" type="button">◀ Prev</button>
                    <button class="renpy-qbtn" id="renpy-btn-next" type="button">Next ▶</button>
                    <button class="renpy-qbtn" id="renpy-btn-reply" type="button">Reply</button>
                    <button class="renpy-qbtn" id="renpy-btn-history" type="button">History</button>
                    <button class="renpy-qbtn" id="renpy-btn-sprite" type="button">Sprite: On</button>
                    <button class="renpy-qbtn" id="renpy-btn-hide" type="button">Hide</button>
                    <button class="renpy-qbtn" id="renpy-btn-stmenu" type="button">ST Menu</button>
                    <button class="renpy-qbtn" id="renpy-btn-exit" type="button">Exit VN</button>
                </div>
            </div>
        </div>

        <div id="renpy-history-modal">
            <div id="renpy-history-box">
                <div id="renpy-history-header">
                    <span>Dialogue History</span>
                    <button class="renpy-qbtn" id="renpy-history-close" type="button">✕ Close</button>
                </div>
                <div id="renpy-history-list"></div>
            </div>
        </div>
    `;

    document.body.appendChild(root);

    document.getElementById('renpy-textbox').addEventListener('click', (e) => {
        if (e.target.closest('#renpy-quick-menu')) return;
        finishOrAdvance();
    });

    document.getElementById('renpy-btn-prev').addEventListener('click', () => triggerSwipe('left'));
    document.getElementById('renpy-btn-next').addEventListener('click', () => triggerSwipe('right'));
    document.getElementById('renpy-btn-reply').addEventListener('click', toggleReplyBar);
    document.getElementById('renpy-btn-history').addEventListener('click', openHistoryModal);
    document.getElementById('renpy-history-close').addEventListener('click', closeHistoryModal);

    document.getElementById('renpy-btn-sprite').addEventListener('click', (e) => {
        state.showSprite = !state.showSprite;
        e.currentTarget.textContent = `Sprite: ${state.showSprite ? 'On' : 'Off'}`;
        saveSettings();
        updateSprite(state.lastSpriteSrc || null);
    });

    document.getElementById('renpy-btn-hide').addEventListener('click', () => {
        document.body.classList.toggle('renpy-vn-hidden');
    });

    document.getElementById('renpy-unhide-hint').addEventListener('click', () => {
        document.body.classList.remove('renpy-vn-hidden');
    });

    document.getElementById('renpy-btn-stmenu').addEventListener('click', () => {
        document.body.classList.toggle('renpy-show-st-menu');
    });

    document.getElementById('renpy-btn-exit').addEventListener('click', () => {
        setVNEnabled(false);
    });

    document.getElementById('renpy-reply-send').addEventListener('click', sendPlayerReply);

    document.getElementById('renpy-reply-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendPlayerReply();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (!state.enabled) return;
        const activeTag = document.activeElement?.tagName;
        const inInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || document.activeElement?.isContentEditable;

        if (e.key === 'Escape') {
            closeHistoryModal();
            document.body.classList.remove('renpy-vn-hidden');
            return;
        }
        if (inInput) return;

        if (e.key.toLowerCase() === 'h') {
            e.preventDefault();
            document.body.classList.toggle('renpy-vn-hidden');
        } else if (e.key === ' ' || e.key === 'Enter') {
            if (!document.getElementById('renpy-history-modal').classList.contains('is-open')) {
                e.preventDefault();
                finishOrAdvance();
            }
        }
    });
}

function buildExtensionSettingsUI() {
    const container = document.getElementById('extensions_settings');
    if (container && !document.getElementById('renpy_vn_settings')) {
        const block = document.createElement('div');
        block.id = 'renpy_vn_settings';
        block.className = 'inline-drawer';
        block.innerHTML = `
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>Ren'Py Visual Novel UI</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content" style="padding: 8px 4px;">
                <label class="checkbox_label" for="renpy_vn_enabled_checkbox">
                    <input id="renpy_vn_enabled_checkbox" type="checkbox" />
                    <span>Enable Classic Ren'Py VN Mode</span>
                </label>
                <div style="margin-top: 8px;">
                    <label for="renpy_vn_speed">Typewriter Speed (ms/char, 0 = instant):</label>
                    <input id="renpy_vn_speed" class="text_pole" type="number" min="0" max="80" value="${state.typewriterSpeed}" />
                </div>
            </div>
        `;
        container.appendChild(block);

        const cb = document.getElementById('renpy_vn_enabled_checkbox');
        cb.checked = state.enabled;
        cb.addEventListener('change', () => setVNEnabled(cb.checked));

        const speedInput = document.getElementById('renpy_vn_speed');
        speedInput.addEventListener('change', () => {
            state.typewriterSpeed = Math.max(0, Math.min(80, Number(speedInput.value) || 0));
            saveSettings();
        });
    }

    const wandMenu = document.getElementById('extensionsMenu');
    if (wandMenu && !document.getElementById('renpy_wand_toggle')) {
        const item = document.createElement('div');
        item.id = 'renpy_wand_toggle';
        item.className = 'list-group-item flex-container flexGap5 interactable';
        item.innerHTML = `<i class="fa-solid fa-book-open"></i><span>Toggle Ren'Py VN Mode</span>`;
        item.addEventListener('click', () => setVNEnabled(!state.enabled));
        wandMenu.appendChild(item);
    }
}

function startChatObserver() {
    const chatEl = document.getElementById('chat');
    if (!chatEl || state.chatObserver) return;

    state.chatObserver = new MutationObserver(() => {
        if (!state.enabled || !state.isGenerating) return;
        const mesTextEl = document.querySelector('#chat .last_mes:not([is_user="true"]) .mes_text');
        if (mesTextEl) {
            showLiveStreamingText(mesTextEl.innerText);
        }
    });

    state.chatObserver.observe(chatEl, {
        childList: true,
        subtree: true,
        characterData: true,
    });
}

function bindEvents() {
    const { eventSource, event_types } = getCtx();

    eventSource.on(event_types.CHAT_CHANGED, () => {
        state.isGenerating = false;
        state.lastStreamText = '';
        syncFromLatestMessage(true, true);
    });

    eventSource.on(event_types.GENERATION_STARTED, (type, params, dryRun) => {
        if (dryRun || params?.quiet_prompt || type === 'quiet') return;
        state.isGenerating = true;
        state.didStream = false;
        state.lastStreamText = '';
        if (!state.enabled) return;

        const namebox = document.getElementById('renpy-namebox');
        const contentEl = document.getElementById('renpy-text-content');
        const pageEl = document.getElementById('renpy-page-indicator');
        const ctx = getCtx();
        const charName = ctx.characters?.[ctx.characterId]?.name || 'Thinking...';
        if (namebox) {
            namebox.textContent = charName;
            namebox.classList.remove('is-empty');
        }
        stopTypewriter();
        if (contentEl) {
            contentEl.innerHTML = "<span class='renpy-action'>...</span>";
        }
        if (pageEl) {
            pageEl.textContent = '';
        }
    });

    if (event_types.STREAM_TOKEN_RECEIVED) {
        eventSource.on(event_types.STREAM_TOKEN_RECEIVED, (text) => {
            if (!state.enabled || typeof text !== 'string') return;
            showLiveStreamingText(text);
        });
    }

    const finalizeGeneration = () => {
        state.isGenerating = false;
        setTimeout(() => syncFromLatestMessage(state.didStream, true), 80);
        setTimeout(() => syncFromLatestMessage(true), 300);
    };

    if (event_types.MESSAGE_RECEIVED) {
        eventSource.on(event_types.MESSAGE_RECEIVED, () => {
            state.isGenerating = false;
            setTimeout(() => syncFromLatestMessage(state.didStream, true), 80);
        });
    }

    eventSource.on(event_types.GENERATION_ENDED, finalizeGeneration);
    if (event_types.GENERATION_STOPPED) {
        eventSource.on(event_types.GENERATION_STOPPED, finalizeGeneration);
    }

    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, () => {
        state.isGenerating = false;
        syncFromLatestMessage(state.didStream);
    });
    eventSource.on(event_types.USER_MESSAGE_RENDERED, () => {
        state.isGenerating = false;
        syncFromLatestMessage(true);
    });
    eventSource.on(event_types.MESSAGE_SWIPED, () => {
        state.isGenerating = false;
        syncFromLatestMessage(false, true);
    });
    eventSource.on(event_types.MESSAGE_UPDATED, () => syncFromLatestMessage(true, true));
    eventSource.on(event_types.MESSAGE_EDITED, () => syncFromLatestMessage(true, true));
    eventSource.on(event_types.MESSAGE_DELETED, () => syncFromLatestMessage(true, true));

    if (event_types.EXPRESSION_UPDATED) {
        eventSource.on(event_types.EXPRESSION_UPDATED, (data) => {
            if (data?.imageSrc) {
                updateSprite(data.imageSrc);
            }
        });
    }
}

jQuery(() => {
    loadSettings();
    buildVNOverlay();
    buildExtensionSettingsUI();
    startChatObserver();
    bindEvents();

    const spriteBtn = document.getElementById('renpy-btn-sprite');
    if (spriteBtn) spriteBtn.textContent = `Sprite: ${state.showSprite ? 'On' : 'Off'}`;

    if (state.enabled) {
        setVNEnabled(true);
    }
});
