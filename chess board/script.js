document.addEventListener('DOMContentLoaded', () => {
    const boardElement = document.getElementById('chess-board');
    const turnIndicator = document.getElementById('turn-indicator');
    const gameStatusEl = document.getElementById('game-status');
    const restartBtn = document.getElementById('restart-btn');
    const startBtn = document.getElementById('start-btn');
    const timeControlSelect = document.getElementById('time-control');
    const profileBtn = document.getElementById('profile-btn');

    const initialBoard = [
        ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
        ['p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
        ['', '', '', '', '', '', '', ''],
        ['', '', '', '', '', '', '', ''],
        ['', '', '', '', '', '', '', ''],
        ['', '', '', '', '', '', '', ''],
        ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
        ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R']
    ];

    // Use filled (black) glyphs for both sides; color via CSS
    const pieceSymbols = {
        'r': '&#9820;', 'n': '&#9822;', 'b': '&#9821;', 'q': '&#9819;', 'k': '&#9818;', 'p': '&#9823;',
        'R': '&#9820;', 'N': '&#9822;', 'B': '&#9821;', 'Q': '&#9819;', 'K': '&#9818;', 'P': '&#9823;'
    };

    const BOT_DELAY_MS = 350;
    const DIFFICULTY_KEY = 'difficulty';
    const DIFFICULTY = {
        beginner: { depth: 1, randomness: 0.4, eval: 'material' },
        intermediate: { depth: 2, randomness: 0.2, eval: 'material_king' },
        expert: { depth: 3, randomness: 0.1, eval: 'material_mobility_king' },
        master: { depth: 4, randomness: 0.0, eval: 'material_mobility_king_ps_center' }
    };
    function getSelectedDifficulty(){
        const v = localStorage.getItem(DIFFICULTY_KEY);
        return v && DIFFICULTY[v] ? v : 'beginner';
    }
    function setSelectedDifficulty(level){
        if (DIFFICULTY[level]) localStorage.setItem(DIFFICULTY_KEY, level);
    }
    const DEFAULT_TIME_CONTROL_MS = 5 * 60 * 1000; // 5 minutes

    const STATE = {
        board: [],
        turn: 'white',
        selected: null,
        legalMoves: [],
        enPassant: null, // {r,c} valid for one move
        captured: { white: [], black: [] },
        // Game meta
        mode: 'human_vs_bot', // 'human_vs_bot' | 'two_player'
        botColor: 'black',
        gameOver: false,
        started: false,
        // Timers
        timeControlMs: DEFAULT_TIME_CONTROL_MS,
        timeLeft: { white: DEFAULT_TIME_CONTROL_MS, black: DEFAULT_TIME_CONTROL_MS },
        lastTick: null,
        timerInterval: null
    };
    // Expose for global access in interval callbacks
    window.STATE = STATE;

    // Sidebar UI for labels/timers
    const leftLabelEl = document.querySelector('.left-sidebar .player-label');
    const rightLabelEl = document.querySelector('.right-sidebar .player-label');
    const leftTimerEl = document.querySelector('.left-sidebar .timer');
    const rightTimerEl = document.querySelector('.right-sidebar .timer');

    // --- Payment / Leaderboard wiring (login removed) ---
    const leaderboardBtn = document.getElementById('leaderboard-btn');
    const overlayMask = document.getElementById('overlay-mask');
    // Payment removed
    const leaderboardModal = document.getElementById('leaderboard-modal');
    const leaderboardList = document.getElementById('leaderboard-list');
    const leaderboardClose = document.getElementById('leaderboard-close');
    // Result modal elements
    const resultModal = document.getElementById('result-modal');
    const resultSummaryEl = document.getElementById('result-summary');
    const resultPointsEl = document.getElementById('result-points');
    const resultCloseBtn = document.getElementById('result-close');
    const resultProfileBtn = document.getElementById('result-profile');

    // Fit board to viewport: compute tile size so page avoids vertical scroll
    function fitBoardToViewport() {
        const container = document.querySelector('.game-container');
        const header = container ? container.querySelector('header') : null;
        const statusBar = container ? container.querySelector('.status-bar') : null;
        const trays = container ? container.querySelector('.captured-trays') : null;
        const main = container ? container.querySelector('main') : null;
        const left = main ? main.querySelector('.left-sidebar') : null;
        const right = main ? main.querySelector('.right-sidebar') : null;

        const vH = window.innerHeight;
        const overhead = (header?.offsetHeight || 0) + (statusBar?.offsetHeight || 0) + (trays?.offsetHeight || 0) + 24; // container padding/margins
        // Let the board shrink enough to keep everything visible; remove large floor
        const availableH = Math.max(0, vH - overhead);
        const availableW = (container?.clientWidth || window.innerWidth) - ((left?.offsetWidth || 0) + (right?.offsetWidth || 0)) - 16;
        let tile = Math.floor(Math.min(availableH / 8, availableW / 8));
        // Allow smaller minimum tiles so captured trays fit without clipping
        tile = Math.max(28, Math.min(tile, 64));
        document.documentElement.style.setProperty('--tile', tile + 'px');
    }

    const STORAGE = { currentUser: 'currentUser' };
    function getCurrentUsername() { return localStorage.getItem(STORAGE.currentUser) || ''; }

    function showOverlay() { if (overlayMask) overlayMask.style.display = 'block'; }
    function hideOverlay() { if (overlayMask) overlayMask.style.display = 'none'; }
    function showModal(modal) { showOverlay(); if (modal) modal.classList.remove('hidden'); }
    function hideModal(modal) { if (modal) modal.classList.add('hidden'); }

    // Payments: gate gameplay until fundraising payment is completed
    // Use dynamic API base URL (works for both local and production)
    const API_BASE = window.API_BASE || window.location.origin;
    let stripe = null;
    let cardElement = null;
    const paymentModal = document.getElementById('payment-modal');
    const paymentAmountEl = document.getElementById('payment-amount');
    const paymentErrorEl = document.getElementById('payment-error');
    const payCancelBtn = document.getElementById('pay-cancel');
    const payConfirmBtn = document.getElementById('pay-confirm');

    function showPaymentModal(){ if (paymentModal) paymentModal.classList.remove('hidden'); }
    function hidePaymentModal(){ if (paymentModal) paymentModal.classList.add('hidden'); }

    async function ensurePaymentBeforeStart(){
        const username = getCurrentUsername();
        const paidKey = `hasPaid_${username || 'anon'}`;
        if (localStorage.getItem(paidKey) === '1') { startGame(); return; }
        // Fetch price
        let price = 10; let currency = 'usd';
        try {
            const resp = await fetch(`${API_BASE}/api/settings/price`);
            const data = await resp.json().catch(() => ({ ok:false }));
            if (resp.ok && data.ok) { price = Number(data.fundraisingPrice||price); currency = String(data.currency||currency); }
        } catch {}
        if (paymentAmountEl) paymentAmountEl.textContent = `Amount: $${(price).toFixed(2)}`;
        // Init Stripe once
        if (!stripe && window.Stripe) {
            stripe = window.Stripe('pk_test_51SOPqTBsRg1xxMOJoC0vYguYxuajQOyJmmbpduIzJ2uEIFwXLEAN4Qpb9QSDnwEvMjZE0pNyL4wX4Z3BoDSCqF3G00mFirjyop');
            const elements = stripe.elements({ appearance: { theme: 'night' } });
            cardElement = elements.create('card');
            try { cardElement.mount('#card-element'); } catch {}
        }
        showPaymentModal();

        // Create intent when user confirms
        function onCancel(){ hidePaymentModal(); }
        async function onConfirm(){
            paymentErrorEl.textContent = '';
            try {
                const resp = await fetch(`${API_BASE}/api/payments/create-intent`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username })
                });
                const data = await resp.json().catch(() => ({ ok:false, error:'Invalid response' }));
                if (!resp.ok || !data.ok) { paymentErrorEl.textContent = data.error || 'Payment initialization failed.'; return; }
                const clientSecret = data.clientSecret;
                const result = await stripe.confirmCardPayment(clientSecret, {
                    payment_method: { card: cardElement, billing_details: { name: username || 'Player' } }
                });
                if (result.error) { paymentErrorEl.textContent = result.error.message || 'Payment failed.'; return; }
                // Success
                localStorage.setItem(paidKey, '1');
                // Server will update totals via webhook or fallback endpoint
                // Notify API (fallback if webhook not used)
                try { await fetch(`${API_BASE}/api/users/${encodeURIComponent(username)}/paid`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: price })
                }); } catch {}
                hidePaymentModal();
                startGame();
            } catch (e) { paymentErrorEl.textContent = e.message || 'Payment failed.'; }
        }
        if (payCancelBtn) { payCancelBtn.onclick = onCancel; }
        if (payConfirmBtn) { payConfirmBtn.onclick = onConfirm; }
    }

    // Login removed

    // Payment removed

    function updateLeaderboardUI() {
        if (!leaderboardList) return;
        App.updateLeaderboardList(leaderboardList);
    }

    const POINTS_BY_DIFFICULTY = {
        beginner: { win: 5, draw: 2, loss: 0 },
        intermediate: { win: 10, draw: 5, loss: 0 },
        expert: { win: 15, draw: 7, loss: 0 },
        master: { win: 25, draw: 10, loss: 0 }
    };
    function getPointsConfig(){
        // Prefer admin-configured points via shared App; fallback to local defaults
        if (window.App && typeof App.getDifficultyPoints === 'function') {
            try { return App.getDifficultyPoints(); } catch {}
        }
        const d = getSelectedDifficulty();
        return POINTS_BY_DIFFICULTY[d] || POINTS_BY_DIFFICULTY.intermediate;
    }
    function getHumanColor() { return STATE.mode === 'human_vs_bot' ? (STATE.botColor === 'white' ? 'black' : 'white') : null; }
    async function awardOutcomeForHuman(outcome, winnerColor) {
        const username = getCurrentUsername(); if (!username) return;
        const P = getPointsConfig();
        const delta = outcome === 'draw' ? P.draw : (outcome === 'win' ? P.win : P.loss);
        try {
            await fetch(`${API_BASE}/api/users/${encodeURIComponent(username)}/stats`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ outcome, pointsDelta: delta })
            });
        } catch {}
        updateLeaderboardUI();
    }

    function finalizeGame(outcome, winnerColor) {
        STATE.gameOver = true;
        if (STATE.timerInterval) { clearInterval(STATE.timerInterval); STATE.timerInterval = null; }
        if (STATE.mode === 'human_vs_bot') {
            const human = getHumanColor();
            const rel = outcome === 'draw' ? 'draw' : (winnerColor === human ? 'win' : 'loss');
            awardOutcomeForHuman(rel, winnerColor);

            // Show result popup with points granted
            const P = getPointsConfig();
            const delta = rel === 'draw' ? P.draw : (rel === 'win' ? P.win : P.loss);
            const sign = delta >= 0 ? '+' : '';
            if (resultSummaryEl) resultSummaryEl.textContent = `Result: ${rel.toUpperCase()}`;
            if (resultPointsEl) resultPointsEl.textContent = `Points awarded: ${sign}${delta}`;
            if (resultModal) showModal(resultModal);
        }
    }

    function setupBoard() {
        boardElement.innerHTML = '';
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const sq = document.createElement('div');
                sq.classList.add('square', (r + c) % 2 === 0 ? 'light' : 'dark');
                sq.dataset.row = r;
                sq.dataset.col = c;
                sq.addEventListener('click', onSquareClick);
                boardElement.appendChild(sq);
            }
        }
    }

    function initState() {
        STATE.board = initialBoard.map(row => row.map(ch => {
            if (!ch) return null;
            const white = ch === ch.toUpperCase();
            return { type: ch.toLowerCase(), color: white ? 'white' : 'black', hasMoved: false };
        }));
        STATE.turn = 'white';
        STATE.selected = null;
        STATE.legalMoves = [];
        STATE.enPassant = null;
        STATE.gameOver = false;
        // Reset captured trays on new game / restart
        STATE.captured.white = [];
        STATE.captured.black = [];
        // Reset timers (paused until Start)
        STATE.timeLeft.white = STATE.timeControlMs;
        STATE.timeLeft.black = STATE.timeControlMs;
        STATE.lastTick = null;
        if (STATE.timerInterval) { clearInterval(STATE.timerInterval); STATE.timerInterval = null; }
        STATE.started = false;
        // Payments removed

        updatePlayerLabels();
        updateTurnText();
        if (gameStatusEl) gameStatusEl.textContent = '';
        renderBoard();
        renderTimers();
    }

    // Start the game: begin timer and allow moves
    function startGame() {
        if (STATE.timerInterval) { clearInterval(STATE.timerInterval); STATE.timerInterval = null; }
        STATE.started = true;
        STATE.lastTick = Date.now();
        STATE.timerInterval = setInterval(tickTimer, 200);
        renderTimers();
        maybeTriggerBot();
    }

    function updateTurnText() {
        if (!turnIndicator) return;
        const cap = STATE.turn[0].toUpperCase() + STATE.turn.slice(1);
        turnIndicator.textContent = `${cap} to move`;
    }

    function renderBoard() {
        const squares = boardElement.children;
        for (let i = 0; i < 64; i++) {
            const r = Math.floor(i / 8), c = i % 8;
            const sq = squares[i];
            sq.classList.remove('selected', 'move', 'capture', 'check-king');
            sq.innerHTML = '';
            const p = STATE.board[r][c];
            if (p) {
                const el = document.createElement('div');
                el.classList.add('piece', p.color === 'white' ? 'white' : 'black');
                const symKey = p.color === 'white' ? p.type.toUpperCase() : p.type;
                el.innerHTML = pieceSymbols[symKey];
                const botPiece = STATE.mode === 'human_vs_bot' && p.color === STATE.botColor;
                if (!botPiece) {
                    el.addEventListener('pointerdown', (e) => window.piecePointerDown(e, r, c));
                }
                sq.appendChild(el);
            }
        }
        const kp = findKing(STATE.board, STATE.turn);
        if (kp && isSquareAttacked(STATE.board, kp.r, kp.c, opposite(STATE.turn))) {
            squares[kp.r * 8 + kp.c].classList.add('check-king');
        }
        if (STATE.selected) {
            squares[STATE.selected.r * 8 + STATE.selected.c].classList.add('selected');
            for (const m of STATE.legalMoves) {
                const idx = m.to.r * 8 + m.to.c;
                squares[idx].classList.add(m.capture ? 'capture' : 'move');
            }
        }

        renderCaptured();
    }

    function onSquareClick(e) {
        if (!STATE.started) return; // block interactions until Start
        if (STATE.mode === 'human_vs_bot' && STATE.turn === STATE.botColor) return; // block during bot turn
        const r = parseInt(e.currentTarget.dataset.row, 10);
        const c = parseInt(e.currentTarget.dataset.col, 10);
        const clicked = STATE.board[r][c];

        if (STATE.selected) {
            const move = STATE.legalMoves.find(m => m.to.r === r && m.to.c === c);
            if (move) {
                applyMove(move);
                return;
            }
            if (clicked && clicked.color === STATE.turn) {
                selectSquare({ r, c });
            } else {
                STATE.selected = null;
                STATE.legalMoves = [];
                renderBoard();
            }
        } else {
            if (clicked && clicked.color === STATE.turn) selectSquare({ r, c });
        }
    }

    function selectSquare(pos) {
        STATE.selected = pos;
        STATE.legalMoves = generateMoves(STATE.board, pos, STATE);
        renderBoard();
    }

    function opposite(color) { return color === 'white' ? 'black' : 'white'; }
    function inBounds(r, c) { return r >= 0 && r < 8 && c >= 0 && c < 8; }
    function cloneBoard(b) { return b.map(row => row.map(p => (p ? { ...p } : null))); }

    function findKing(board, color) {
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p && p.type === 'k' && p.color === color) return { r, c };
        }
        return null;
    }

    function isSquareAttacked(board, r, c, byColor) {
        // Pawns
        const dir = byColor === 'white' ? -1 : 1; // white moves up
        for (const dc of [-1, 1]) {
            const rr = r + dir, cc = c + dc;
            if (inBounds(rr, cc)) {
                const p = board[rr][cc];
                if (p && p.type === 'p' && p.color === byColor) return true;
            }
        }
        // Knights
        const kD = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
        for (const [dr, dc] of kD) {
            const rr = r + dr, cc = c + dc;
            if (inBounds(rr, cc)) {
                const p = board[rr][cc];
                if (p && p.type === 'n' && p.color === byColor) return true;
            }
        }
        // Bishops/Queens (diagonals)
        const diag = [[1,1],[1,-1],[-1,1],[-1,-1]];
        for (const [dr, dc] of diag) {
            let rr = r + dr, cc = c + dc;
            while (inBounds(rr, cc)) {
                const p = board[rr][cc];
                if (p) { if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true; break; }
                rr += dr; cc += dc;
            }
        }
        // Rooks/Queens (lines)
        const line = [[1,0],[-1,0],[0,1],[0,-1]];
        for (const [dr, dc] of line) {
            let rr = r + dr, cc = c + dc;
            while (inBounds(rr, cc)) {
                const p = board[rr][cc];
                if (p) { if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true; break; }
                rr += dr; cc += dc;
            }
        }
        // King
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const rr = r + dr, cc = c + dc;
            if (inBounds(rr, cc)) {
                const p = board[rr][cc];
                if (p && p.type === 'k' && p.color === byColor) return true;
            }
        }
        return false;
    }

    function generateMoves(board, from, state) {
        const p = board[from.r][from.c];
        if (!p) return [];
        const color = p.color, dir = color === 'white' ? -1 : 1; // white up, black down
        const push = (to, opts = {}) => ({ from, to, piece: p, capture: !!opts.capture, castle: !!opts.castle, enPassant: !!opts.enPassant, promotion: opts.promotion || null });

        const raw = [];
        if (p.type === 'p') {
            const r = from.r, c = from.c;
            if (inBounds(r + dir, c) && !board[r + dir][c]) {
                const promo = (color === 'white' && r + dir === 0) || (color === 'black' && r + dir === 7) ? 'q' : null;
                raw.push(push({ r: r + dir, c }, { promotion: promo }));
                const startRow = color === 'white' ? 6 : 1;
                if (r === startRow && !board[r + 2 * dir][c]) raw.push(push({ r: r + 2 * dir, c }));
            }
            for (const dc of [-1, 1]) {
                const rr = r + dir, cc = c + dc;
                if (inBounds(rr, cc)) {
                    const t = board[rr][cc];
                    if (t && t.color !== color) {
                        const promo = (color === 'white' && rr === 0) || (color === 'black' && rr === 7) ? 'q' : null;
                        raw.push(push({ r: rr, c: cc }, { capture: true, promotion: promo }));
                    }
                }
            }
            // En passant
            const ep = state.enPassant;
            if (ep && ep.r === r + dir && Math.abs(ep.c - c) === 1) {
                raw.push(push({ r: ep.r, c: ep.c }, { capture: true, enPassant: true }));
            }
        } else if (p.type === 'n') {
            const d = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
            for (const [dr, dc] of d) {
                const rr = from.r + dr, cc = from.c + dc;
                if (!inBounds(rr, cc)) continue;
                const t = board[rr][cc];
                if (!t || t.color !== color) raw.push(push({ r: rr, c: cc }, { capture: !!t }));
            }
        } else if (p.type === 'b' || p.type === 'r' || p.type === 'q') {
            const dirs = [];
            if (p.type !== 'r') dirs.push([1,1],[1,-1],[-1,1],[-1,-1]);
            if (p.type !== 'b') dirs.push([1,0],[-1,0],[0,1],[0,-1]);
            for (const [dr, dc] of dirs) {
                let rr = from.r + dr, cc = from.c + dc;
                while (inBounds(rr, cc)) {
                    const t = board[rr][cc];
                    if (!t) raw.push(push({ r: rr, c: cc }));
                    else { if (t.color !== color) raw.push(push({ r: rr, c: cc }, { capture: true })); break; }
                    rr += dr; cc += dc;
                }
            }
        } else if (p.type === 'k') {
            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
                if (!dr && !dc) continue;
                const rr = from.r + dr, cc = from.c + dc;
                if (!inBounds(rr, cc)) continue;
                const t = board[rr][cc];
                if (!t || t.color !== color) raw.push(push({ r: rr, c: cc }, { capture: !!t }));
            }
            // Castling
            if (!p.hasMoved && !isSquareAttacked(board, from.r, from.c, opposite(color))) {
                const row = from.r;
                // King-side
                if (board[row][5] === null && board[row][6] === null) {
                    const rook = board[row][7];
                    if (rook && rook.type === 'r' && rook.color === color && !rook.hasMoved) {
                        if (!isSquareAttacked(board, row, 5, opposite(color)) && !isSquareAttacked(board, row, 6, opposite(color))) {
                            raw.push(push({ r: row, c: 6 }, { castle: true }));
                        }
                    }
                }
                // Queen-side
                if (board[row][1] === null && board[row][2] === null && board[row][3] === null) {
                    const rook = board[row][0];
                    if (rook && rook.type === 'r' && rook.color === color && !rook.hasMoved) {
                        if (!isSquareAttacked(board, row, 3, opposite(color)) && !isSquareAttacked(board, row, 2, opposite(color))) {
                            raw.push(push({ r: row, c: 2 }, { castle: true }));
                        }
                    }
                }
            }
        }

        // Filter out moves that leave own king in check
        const legal = [];
        for (const m of raw) {
            const next = cloneBoard(board);
            // Apply move on clone
            if (m.enPassant) {
                next[m.from.r][m.from.c] = null;
                next[m.to.r][m.to.c] = { ...p };
                const capRow = p.color === 'white' ? m.to.r + 1 : m.to.r - 1; // captured pawn behind target
                next[capRow][m.to.c] = null;
            } else if (m.castle) {
                next[m.from.r][m.from.c] = null;
                next[m.to.r][m.to.c] = { ...p };
                if (m.to.c === 6) {
                    next[m.to.r][5] = { ...next[m.to.r][7], hasMoved: true };
                    next[m.to.r][7] = null;
                } else {
                    next[m.to.r][3] = { ...next[m.to.r][0], hasMoved: true };
                    next[m.to.r][0] = null;
                }
            } else {
                next[m.to.r][m.to.c] = { ...p };
                next[m.from.r][m.from.c] = null;
            }
            if (m.promotion) next[m.to.r][m.to.c].type = m.promotion;
            next[m.to.r][m.to.c].hasMoved = true;

            const kp = findKing(next, color);
            if (kp && !isSquareAttacked(next, kp.r, kp.c, opposite(color))) legal.push(m);
        }
        return legal;
    }

    function applyMove(m) {
        const p = STATE.board[m.from.r][m.from.c];
        let capturedPiece = null;

        // Potential capture (including en passant) before we mutate
        if (m.enPassant) {
            const capRow = p.color === 'white' ? m.to.r + 1 : m.to.r - 1;
            capturedPiece = STATE.board[capRow][m.to.c];
        } else {
            capturedPiece = STATE.board[m.to.r][m.to.c];
        }

        // En-passant target
        STATE.enPassant = null;
        if (p.type === 'p' && Math.abs(m.to.r - m.from.r) === 2) {
            STATE.enPassant = { r: (m.from.r + m.to.r) / 2, c: m.from.c };
        }

        // Special cases
        if (m.enPassant) {
            const capRow = p.color === 'white' ? m.to.r + 1 : m.to.r - 1;
            STATE.board[capRow][m.to.c] = null;
        } else if (m.castle) {
            if (m.to.c === 6) {
                STATE.board[m.to.r][5] = STATE.board[m.to.r][7];
                STATE.board[m.to.r][7] = null;
                if (STATE.board[m.to.r][5]) STATE.board[m.to.r][5].hasMoved = true;
            } else {
                STATE.board[m.to.r][3] = STATE.board[m.to.r][0];
                STATE.board[m.to.r][0] = null;
                if (STATE.board[m.to.r][3]) STATE.board[m.to.r][3].hasMoved = true;
            }
        }

        // Move piece
        STATE.board[m.to.r][m.to.c] = STATE.board[m.from.r][m.from.c];
        STATE.board[m.from.r][m.from.c] = null;
        STATE.board[m.to.r][m.to.c].hasMoved = true;

        // Promotion
        if (m.promotion && STATE.board[m.to.r][m.to.c].type === 'p') {
            if (STATE.mode === 'human_vs_bot' && p.color === STATE.botColor) {
                STATE.board[m.to.r][m.to.c].type = 'q';
            } else {
                let choice = prompt('Promote to (q,r,b,n):', 'q');
                choice = (choice || 'q').toLowerCase();
                if (!['q', 'r', 'b', 'n'].includes(choice)) choice = 'q';
                STATE.board[m.to.r][m.to.c].type = choice;
            }
        }

        // Record capture into trays
        if (capturedPiece) {
            STATE.captured[capturedPiece.color].push({ type: capturedPiece.type, color: capturedPiece.color });
        }

        // Switch turn
        STATE.selected = null;
        STATE.legalMoves = [];
        STATE.turn = opposite(STATE.turn);
        STATE.lastTick = Date.now();

        // Result evaluation
        const hasMoves = playerHasMoves(STATE.board, STATE.turn, STATE);
        const kp = findKing(STATE.board, STATE.turn);
        const inCheck = kp && isSquareAttacked(STATE.board, kp.r, kp.c, opposite(STATE.turn));
        if (!hasMoves) {
            if (inCheck) {
                const winner = opposite(STATE.turn);
                if (gameStatusEl) gameStatusEl.textContent = `${STATE.turn === 'white' ? 'White' : 'Black'} is checkmated. ${winner === 'white' ? 'White' : 'Black'} wins!`;
                finalizeGame('checkmate', winner);
            } else {
                if (gameStatusEl) gameStatusEl.textContent = 'Stalemate. Draw.';
                finalizeGame('draw');
            }
        } else {
            gameStatusEl.textContent = inCheck ? `${STATE.turn === 'white' ? 'White' : 'Black'} is in check.` : '';
        }

        updateTurnText();
        renderBoard();
        if (!STATE.gameOver) maybeTriggerBot();
    }

    function playerHasMoves(board, color, state) {
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p && p.color === color) {
                const ms = generateMoves(board, { r, c }, state);
                if (ms.length) return true;
            }
        }
        return false;
    }

    if (restartBtn) restartBtn.addEventListener('click', () => initState());
    if (startBtn) startBtn.addEventListener('click', () => { ensurePaymentBeforeStart(); });
    if (profileBtn) profileBtn.addEventListener('click', () => {
        window.location.href = 'profile.html';
    });
    if (timeControlSelect) {
        timeControlSelect.addEventListener('change', () => {
            const ms = parseInt(timeControlSelect.value, 10);
            if (!Number.isNaN(ms) && ms > 0) {
                STATE.timeControlMs = ms;
                initState();
            }
        });
    }

    // Auth & Payment & Leaderboard events
    // Payment removed: no events
    if (leaderboardBtn) leaderboardBtn.addEventListener('click', () => { updateLeaderboardUI(); showModal(leaderboardModal); });
    if (leaderboardClose) leaderboardClose.addEventListener('click', () => { hideModal(leaderboardModal); });
    if (resultCloseBtn) resultCloseBtn.addEventListener('click', () => { hideModal(resultModal); hideOverlay(); });
    if (resultProfileBtn) resultProfileBtn.addEventListener('click', () => { window.location.href = 'profile.html'; });

    // Payments removed

    window.addEventListener('resize', fitBoardToViewport);

    setupBoard();
    fitBoardToViewport();

    // --- Difficulty selection UI wiring ---
    (function initDifficultyUI(){
        const modal = document.getElementById('difficulty-modal');
        const buttons = document.querySelectorAll('.choose-difficulty');
        // If none selected yet, show modal; otherwise keep current selection
        const current = getSelectedDifficulty();
        // Show on load to let user confirm/change difficulty
        if (modal) { showModal(modal); }
        if (buttons && buttons.length) {
            buttons.forEach(btn => {
                btn.addEventListener('click', () => {
                    const level = btn.getAttribute('data-level');
                    setSelectedDifficulty(level);
                    // Apply to bot params immediately
                    STATE.botParams = DIFFICULTY[getSelectedDifficulty()];
                    hideModal(modal);
                    hideOverlay();
                    // Provide feedback
                    if (gameStatusEl) gameStatusEl.textContent = `Difficulty set: ${getSelectedDifficulty()}`;
                });
            });
        }
        // Initialize bot params
        STATE.botParams = DIFFICULTY[current];
    })();

    // --- Drag & Direction Indication ---
    function ensureDragSupport() {
        const board = document.getElementById('chess-board');
        if (!board) return;
        let drag = {
            active: false,
            from: null,
            ghost: null,
            boardRect: null,
            tile: 0,
            hover: null,
            line: null
        };

        function ensureLine() {
            if (!drag.line) {
                const line = document.createElement('div');
                line.id = 'drag-line';
                board.appendChild(line);
                drag.line = line;
            }
        }

        function piecePointerDown(e, r, c) {
            if (!STATE.started) return; // block drag before Start
            const p = STATE.board[r][c];
            if (!p || p.color !== STATE.turn) return;
            e.preventDefault();
            STATE.selected = { r, c };
            STATE.legalMoves = generateMoves(STATE.board, { r, c }, STATE);
            renderBoard();

            // Setup drag visuals
            drag.boardRect = board.getBoundingClientRect();
            drag.tile = drag.boardRect.width / 8;
            const startX = (c + 0.5) * drag.tile;
            const startY = (r + 0.5) * drag.tile;

            // Hide original piece at source square
            const srcSq = board.children[r * 8 + c];
            const srcPiece = srcSq.querySelector('.piece');
            if (srcPiece) srcPiece.style.visibility = 'hidden';

            // Create ghost
            const ghost = document.createElement('div');
            ghost.classList.add('piece', p.color === 'white' ? 'white' : 'black');
            ghost.innerHTML = pieceSymbols[p.color === 'white' ? p.type.toUpperCase() : p.type];
            ghost.style.position = 'absolute';
            ghost.style.left = `${startX}px`;
            ghost.style.top = `${startY}px`;
            ghost.style.transform = 'translate(-50%, -50%)';
            ghost.style.zIndex = '50';
            ghost.style.pointerEvents = 'none';
            board.appendChild(ghost);

            ensureLine();
            drag.line.style.left = `${startX}px`;
            drag.line.style.top = `${startY}px`;
            drag.line.style.width = `0px`;
            drag.line.style.display = 'block';
            drag.line.classList.remove('illegal');

            drag.active = true;
            drag.from = { r, c };
            drag.ghost = ghost;
            drag.hover = null;

            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerUp);
        }

        function onPointerMove(e) {
            if (!drag.active) return;
            const localX = e.clientX - drag.boardRect.left;
            const localY = e.clientY - drag.boardRect.top;

            // Move ghost
            drag.ghost.style.left = `${localX}px`;
            drag.ghost.style.top = `${localY}px`;

            // Detect hovered square
            const r = Math.floor(localY / drag.tile);
            const c = Math.floor(localX / drag.tile);
            let legal = false;
            if (r >= 0 && r < 8 && c >= 0 && c < 8) {
                drag.hover = { r, c };
                legal = !!STATE.legalMoves.find(m => m.to.r === r && m.to.c === c);
                // Update line
                const startX = (drag.from.c + 0.5) * drag.tile;
                const startY = (drag.from.r + 0.5) * drag.tile;
                const endX = (c + 0.5) * drag.tile;
                const endY = (r + 0.5) * drag.tile;
                const dx = endX - startX, dy = endY - startY;
                const dist = Math.sqrt(dx*dx + dy*dy);
                const angle = Math.atan2(dy, dx);
                drag.line.style.left = `${startX}px`;
                drag.line.style.top = `${startY}px`;
                drag.line.style.width = `${dist}px`;
                drag.line.style.transform = `rotate(${angle}rad)`;
                drag.line.classList.toggle('illegal', !legal);
                drag.line.style.display = 'block';
            } else {
                drag.hover = null;
                drag.line.style.display = 'none';
            }
        }

        function onPointerUp() {
            if (!drag.active) return;
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);

            // Cleanup visuals
            if (drag.line) { drag.line.style.display = 'none'; drag.line.classList.remove('illegal'); }
            if (drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);

            const sourceSq = board.children[drag.from.r * 8 + drag.from.c];
            const sourcePiece = sourceSq.querySelector('.piece');
            if (sourcePiece) sourcePiece.style.visibility = '';

            // Apply if legal
            let moved = false;
            if (drag.hover) {
                const move = STATE.legalMoves.find(m => m.to.r === drag.hover.r && m.to.c === drag.hover.c);
                if (move) {
                    applyMove(move);
                    moved = true;
                }
            }
            if (!moved) {
                // Snap back: clear selection and re-render
                STATE.selected = null;
                STATE.legalMoves = [];
                renderBoard();
            }
            drag.active = false;
            drag.from = null;
            drag.hover = null;
            drag.ghost = null;
        }
        // Expose handler for renderBoard to attach
        window.piecePointerDown = piecePointerDown;
    }

    function renderCaptured() {
        const wEl = document.getElementById('white-captured');
        const bEl = document.getElementById('black-captured');
        if (!wEl || !bEl) return;
        wEl.innerHTML = '';
        bEl.innerHTML = '';
        for (const p of STATE.captured.white) {
            const el = document.createElement('div');
            el.classList.add('piece', 'white');
            el.innerHTML = pieceSymbols[p.type.toUpperCase()];
            wEl.appendChild(el);
        }
        for (const p of STATE.captured.black) {
            const el = document.createElement('div');
            el.classList.add('piece', 'black');
            el.innerHTML = pieceSymbols[p.type];
            bEl.appendChild(el);
        }
        // After trays change height, refit board to keep everything visible without scroll
        try { fitBoardToViewport(); } catch {}
    }

    ensureDragSupport();
    initState();
    // --- Bot logic ---
    function maybeTriggerBot() {
        if (STATE.gameOver) return;
        if (!STATE.started) return;
        if (STATE.mode === 'human_vs_bot' && STATE.turn === STATE.botColor) {
            if (gameStatusEl) gameStatusEl.textContent = 'Bot thinking…';
            setTimeout(() => {
                const move = computeBotMove(STATE.board, STATE.botColor, STATE);
                if (move) applyMove(move);
            }, BOT_DELAY_MS);
        }
    }

    function pieceValue(t) {
        switch (t) { case 'p': return 1; case 'n': return 3; case 'b': return 3; case 'r': return 5; case 'q': return 9; case 'k': return 1000; default: return 0; }
    }

    // --- Evaluation helpers ---
    function evaluateMaterial(board, color) {
        let score = 0;
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p) { const v = pieceValue(p.type); score += p.color === color ? v : -v; }
        }
        return score;
    }
    function evaluateKingSafety(board, color) {
        const king = findKing(board, color); if (!king) return 0;
        let score = 0;
        // Penalty if king is in check
        if (isSquareAttacked(board, king.r, king.c, opposite(color))) score -= 0.5;
        // Reward safe adjacent squares
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const rr = king.r + dr, cc = king.c + dc;
            if (!inBounds(rr, cc)) continue;
            if (!isSquareAttacked(board, rr, cc, opposite(color))) score += 0.05;
        }
        return score;
    }
    function countMovesFor(board, color) {
        let count = 0;
        const dummyState = { enPassant: null };
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p && p.color === color) count += generateMoves(board, { r, c }, dummyState).length;
        }
        return count;
    }
    function evaluateMobility(board, color) {
        const my = countMovesFor(board, color);
        const opp = countMovesFor(board, opposite(color));
        return (my - opp) * 0.02; // small weight
    }
    const CENTER_SQ = [ {r:3,c:3}, {r:3,c:4}, {r:4,c:3}, {r:4,c:4} ];
    function evaluateCenter(board, color) {
        let score = 0;
        for (const sq of CENTER_SQ) {
            const p = board[sq.r][sq.c];
            if (p) score += p.color === color ? 0.1 : -0.1;
        }
        return score;
    }
    const PST = {
        n: [
            [-5,-4,-3,-3,-3,-3,-4,-5],
            [-4,-2, 0, 0, 0, 0,-2,-4],
            [-3, 0, 1, 1, 1, 1, 0,-3],
            [-3, 0, 1, 2, 2, 1, 0,-3],
            [-3, 0, 1, 2, 2, 1, 0,-3],
            [-3, 0, 1, 1, 1, 1, 0,-3],
            [-4,-2, 0, 0, 0, 0,-2,-4],
            [-5,-4,-3,-3,-3,-3,-4,-5]
        ],
        b: [
            [-2,-1,-1,-1,-1,-1,-1,-2],
            [-1, 0, 0, 0, 0, 0, 0,-1],
            [-1, 0, 1, 1, 1, 1, 0,-1],
            [-1, 0, 1, 2, 2, 1, 0,-1],
            [-1, 0, 1, 2, 2, 1, 0,-1],
            [-1, 0, 1, 1, 1, 1, 0,-1],
            [-1, 0, 0, 0, 0, 0, 0,-1],
            [-2,-1,-1,-1,-1,-1,-1,-2]
        ],
        r: [
            [0, 0, 0, 1, 1, 0, 0, 0],
            [0, 0, 0, 1, 1, 0, 0, 0],
            [0, 0, 0, 1, 1, 0, 0, 0],
            [0, 0, 0, 1, 1, 0, 0, 0],
            [0, 0, 0, 1, 1, 0, 0, 0],
            [0, 0, 0, 1, 1, 0, 0, 0],
            [0, 0, 0, 1, 1, 0, 0, 0],
            [0, 0, 0, 1, 1, 0, 0, 0]
        ],
        q: [
            [0, 0, 0, 0, 0, 0, 0, 0],
            [0, 0, 1, 1, 1, 1, 0, 0],
            [0, 1, 1, 2, 2, 1, 1, 0],
            [0, 1, 2, 2, 2, 2, 1, 0],
            [0, 1, 2, 2, 2, 2, 1, 0],
            [0, 1, 1, 2, 2, 1, 1, 0],
            [0, 0, 1, 1, 1, 1, 0, 0],
            [0, 0, 0, 0, 0, 0, 0, 0]
        ],
        p: [
            [0, 0, 0, 0, 0, 0, 0, 0],
            [0, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0],
            [0, 0.1, 0.2, 0.3, 0.3, 0.2, 0.1, 0],
            [0, 0.05, 0.1, 0.2, 0.2, 0.1, 0.05, 0],
            [0, 0.0, 0.05, 0.1, 0.1, 0.05, 0.0, 0],
            [0,-0.05, 0.0, 0.0, 0.0, 0.0,-0.05, 0],
            [0,-0.1,-0.1,-0.1,-0.1,-0.1,-0.1, 0],
            [0, 0, 0, 0, 0, 0, 0, 0]
        ]
    };
    function evaluatePieceSquareTables(board, color) {
        let score = 0;
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            const p = board[r][c]; if (!p) continue;
            const table = PST[p.type]; if (!table) continue;
            // Flip for black
            const rr = p.color === 'white' ? r : 7 - r;
            const val = table[rr][c];
            score += p.color === color ? val : -val;
        }
        return score * 0.1; // scale
    }
    function evaluateBoard(board, color, evalType) {
        let score = 0;
        // Always include material
        score += evaluateMaterial(board, color);
        if (evalType === 'material') return score;
        // Add king safety
        score += evaluateKingSafety(board, color);
        if (evalType === 'material_king') return score;
        // Add mobility
        score += evaluateMobility(board, color);
        if (evalType === 'material_mobility_king') return score;
        // Add PST and center control for master
        score += evaluatePieceSquareTables(board, color);
        score += evaluateCenter(board, color);
        return score;
    }

    function applyMoveOnClone(board, m) {
        const next = cloneBoard(board);
        const p = next[m.from.r][m.from.c];
        if (m.enPassant) {
            next[m.from.r][m.from.c] = null;
            next[m.to.r][m.to.c] = { ...p };
            const capRow = p.color === 'white' ? m.to.r + 1 : m.to.r - 1;
            next[capRow][m.to.c] = null;
        } else if (m.castle) {
            next[m.from.r][m.from.c] = null;
            next[m.to.r][m.to.c] = { ...p };
            if (m.to.c === 6) {
                next[m.to.r][5] = { ...next[m.to.r][7], hasMoved: true };
                next[m.to.r][7] = null;
            } else {
                next[m.to.r][3] = { ...next[m.to.r][0], hasMoved: true };
                next[m.to.r][0] = null;
            }
        } else {
            next[m.to.r][m.to.c] = { ...p };
            next[m.from.r][m.from.c] = null;
        }
        if (m.promotion) next[m.to.r][m.to.c].type = m.promotion;
        next[m.to.r][m.to.c].hasMoved = true;
        return next;
    }

    function minimax(board, botColor, depth, maximizing, alpha, beta, evalType) {
        // Terminal / depth
        if (depth === 0) return evaluateBoard(board, botColor, evalType);
        const side = maximizing ? botColor : opposite(botColor);
        const stateLite = { enPassant: null };
        // Generate moves for current side
        const moves = [];
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p && p.color === side) {
                const ms = generateMoves(board, { r, c }, stateLite);
                for (const m of ms) moves.push(m);
            }
        }
        if (!moves.length) {
            // No moves: evaluate based on check or stalemate
            const k = findKing(board, side);
            const inCheck = k && isSquareAttacked(board, k.r, k.c, opposite(side));
            if (inCheck) {
                // Checkmated: bad for the side
                return side === botColor ? -999 : 999;
            } else {
                return 0; // stalemate
            }
        }
        // Explore
        if (maximizing) {
            let best = -Infinity;
            for (const m of moves) {
                const next = applyMoveOnClone(board, m);
                const val = minimax(next, botColor, depth - 1, false, alpha, beta, evalType);
                best = Math.max(best, val);
                alpha = Math.max(alpha, val);
                if (beta <= alpha) break;
            }
            return best;
        } else {
            let best = Infinity;
            for (const m of moves) {
                const next = applyMoveOnClone(board, m);
                const val = minimax(next, botColor, depth - 1, true, alpha, beta, evalType);
                best = Math.min(best, val);
                beta = Math.min(beta, val);
                if (beta <= alpha) break;
            }
            return best;
        }
    }
    function computeBotMove(board, color, state) {
        const params = STATE.botParams || DIFFICULTY[getSelectedDifficulty()];
        const depth = Math.max(1, params.depth|0);
        const evalType = params.eval;
        const randomness = params.randomness || 0;
        const stateLite = { enPassant: null };
        // Get all legal moves for bot
        const moves = [];
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p && p.color === color) {
                const ms = generateMoves(board, { r, c }, stateLite);
                for (const m of ms) moves.push(m);
            }
        }
        if (!moves.length) return null;
        // Score each move
        let best = moves[0];
        let bestScore = -Infinity;
        for (const m of moves) {
            const next = applyMoveOnClone(board, m);
            let score;
            if (depth === 1) {
                // One-ply eval
                score = evaluateBoard(next, color, evalType);
                if (m.capture) score += 0.5 * pieceValue(board[m.to.r][m.to.c]?.type || 'p');
                if (m.promotion) score += 4;
                const oppKing = findKing(next, opposite(color));
                if (oppKing && isSquareAttacked(next, oppKing.r, oppKing.c, color)) score += 0.25;
            } else {
                // Minimax search
                score = minimax(next, color, depth - 1, false, -Infinity, Infinity, evalType);
            }
            // Inject randomness noise
            if (randomness > 0) {
                score += (Math.random() * 2 - 1) * (randomness * 2.0);
            }
            if (score > bestScore) { bestScore = score; best = m; }
        }
        return best;
    }

    // --- Timers ---
    function tickTimer() {
        if (STATE.gameOver) return;
        const now = Date.now();
        const elapsed = now - (STATE.lastTick || now);
        STATE.lastTick = now;
        STATE.timeLeft[STATE.turn] -= elapsed;
        if (STATE.timeLeft[STATE.turn] <= 0) {
            STATE.timeLeft[STATE.turn] = 0;
            handleTimeout(STATE.turn);
        }
        renderTimers();
    }

    function handleTimeout(color) {
        const loser = color === 'white' ? 'White' : 'Black';
        const winner = color === 'white' ? 'Black' : 'White';
        if (gameStatusEl) gameStatusEl.textContent = `${loser} ran out of time. ${winner} wins!`;
        finalizeGame('timeout', color === 'white' ? 'black' : 'white');
    }

    function formatMs(ms) {
        const total = Math.max(0, Math.floor(ms / 1000));
        const m = Math.floor(total / 60);
        const s = total % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    function renderTimers() {
        if (leftTimerEl) leftTimerEl.textContent = formatMs(STATE.timeLeft.white);
        if (rightTimerEl) rightTimerEl.textContent = formatMs(STATE.timeLeft.black);
    }

    function updatePlayerLabels() {
        const uName = getCurrentUsername();
        if (STATE.mode === 'human_vs_bot') {
            if (leftLabelEl) leftLabelEl.textContent = `White (${uName || 'You'})`;
            if (rightLabelEl) rightLabelEl.textContent = 'Black (Bot)';
        } else {
            if (leftLabelEl) leftLabelEl.textContent = `White (${uName || 'Player'})`;
            if (rightLabelEl) rightLabelEl.textContent = 'Black Player';
        }
    }
});