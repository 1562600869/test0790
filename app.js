(() => {
    'use strict';

    const state = {
        isRunning: false,
        isPaused: false,
        frequencyScale: 'linear',
        peakHold: false,
        peakHoldData: [],
        lastFrequencyData: null,
        audioContext: null,
        analyser: null,
        dataArray: null,
        sampleRate: 48000,
        fftSize: 2048,
        binCount: 1024,
        minFreq: 20,
        maxFreq: 24000,
        minFreqLog: 20,
        hoverX: 0,
        hoverY: 0,
        isHovering: false,
        animationId: null,
        mediaStream: null,
        sourceNode: null,
        lastFrameTime: 0,
        peakDecayRate: 30
    };

    const canvas = document.getElementById('spectrumCanvas');
    const ctx = canvas.getContext('2d');

    const freqValueEl = document.getElementById('freqValue');
    const startBtn = document.getElementById('startBtn');
    const pauseBtn = document.getElementById('pauseBtn');
    const scaleBtn = document.getElementById('scaleBtn');
    const peakBtn = document.getElementById('peakBtn');
    const grantBtn = document.getElementById('grantBtn');
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');
    const sampleRateEl = document.getElementById('sampleRate');
    const fftSizeEl = document.getElementById('fftSize');
    const freqRangeEl = document.getElementById('freqRange');
    const hoverTooltip = document.getElementById('hoverTooltip');
    const tipFreqEl = document.getElementById('tipFreq');
    const tipAmpEl = document.getElementById('tipAmp');
    const permissionModal = document.getElementById('permissionModal');
    const errorMessage = document.getElementById('errorMessage');

    function resizeCanvas() {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        ctx.scale(dpr, dpr);
    }

    function getCanvasSize() {
        const rect = canvas.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
    }

    function initPeakHoldData() {
        state.peakHoldData = new Array(state.binCount).fill(0);
    }

    async function initAudio() {
        try {
            state.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            state.sampleRate = state.audioContext.sampleRate;
            state.maxFreq = state.sampleRate / 2;

            const binWidth = state.sampleRate / state.fftSize;
            state.minFreqLog = binWidth;

            state.analyser = state.audioContext.createAnalyser();
            state.analyser.fftSize = state.fftSize;
            state.analyser.smoothingTimeConstant = 0.7;
            state.binCount = state.analyser.frequencyBinCount;
            state.dataArray = new Uint8Array(state.binCount);
            state.lastFrequencyData = new Uint8Array(state.binCount);
            initPeakHoldData();

            sampleRateEl.textContent = state.sampleRate + ' Hz';
            fftSizeEl.textContent = state.fftSize;
            freqRangeEl.textContent = `${state.minFreq} Hz - ${Math.floor(state.maxFreq)} Hz`;

            state.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            state.sourceNode = state.audioContext.createMediaStreamSource(state.mediaStream);
            state.sourceNode.connect(state.analyser);

            permissionModal.classList.add('hidden');
            errorMessage.classList.add('hidden');

            startAnalyzing();
        } catch (err) {
            console.error('Audio initialization failed:', err);
            permissionModal.classList.add('hidden');
            errorMessage.classList.remove('hidden');
            updateStatus('error', '麦克风权限被拒绝');
        }
    }

    function startAnalyzing() {
        state.isRunning = true;
        state.isPaused = false;
        state.lastFrameTime = 0;
        updateStatus('active', '采集中');
        updateButtons();
        requestAnimationFrame(animate);
    }

    function togglePause() {
        if (!state.isRunning) return;

        state.isPaused = !state.isPaused;

        if (state.isPaused) {
            updateStatus('paused', '已暂停');
            pauseBtn.textContent = '继续';
            pauseBtn.classList.add('danger');
            canvas.style.cursor = 'crosshair';
        } else {
            updateStatus('active', '采集中');
            pauseBtn.textContent = '暂停';
            pauseBtn.classList.remove('danger');
            canvas.style.cursor = 'default';
            hideTooltip();
            state.lastFrameTime = 0;
            requestAnimationFrame(animate);
        }
        updateButtons();
    }

    function toggleScale() {
        state.frequencyScale = state.frequencyScale === 'linear' ? 'log' : 'linear';
        scaleBtn.textContent = state.frequencyScale === 'linear' ? '线性轴' : '对数轴';
        scaleBtn.classList.toggle('active', state.frequencyScale === 'log');
    }

    function togglePeakHold() {
        state.peakHold = !state.peakHold;
        peakBtn.classList.toggle('active', state.peakHold);
        if (state.peakHold) {
            initPeakHoldData();
        }
    }

    function updateStatus(status, text) {
        statusDot.className = 'info-dot';
        if (status === 'active') {
            statusDot.classList.add('active');
        } else if (status === 'paused') {
            statusDot.classList.add('paused');
        }
        statusText.textContent = text;
    }

    function updateButtons() {
        startBtn.disabled = state.isRunning;
        startBtn.classList.toggle('active', !state.isRunning);
        pauseBtn.disabled = !state.isRunning;
    }

    function freqToX(freq, width) {
        if (state.frequencyScale === 'linear') {
            return (freq / state.maxFreq) * width;
        } else {
            const logMin = Math.log10(state.minFreqLog);
            const logMax = Math.log10(state.maxFreq);
            const logFreq = Math.log10(Math.max(freq, state.minFreqLog));
            return ((logFreq - logMin) / (logMax - logMin)) * width;
        }
    }

    function xToFreq(x, width) {
        if (state.frequencyScale === 'linear') {
            return (x / width) * state.maxFreq;
        } else {
            const logMin = Math.log10(state.minFreqLog);
            const logMax = Math.log10(state.maxFreq);
            const logFreq = logMin + (x / width) * (logMax - logMin);
            return Math.pow(10, logFreq);
        }
    }

    function freqToBinIndex(freq) {
        const binWidth = state.sampleRate / state.fftSize;
        return Math.floor(freq / binWidth);
    }

    function getAmplitudeAtFreq(freq) {
        if (!state.lastFrequencyData) return 0;

        const binWidth = state.sampleRate / state.fftSize;
        const exactIndex = freq / binWidth;
        const lowerIndex = Math.floor(exactIndex);
        const upperIndex = Math.min(lowerIndex + 1, state.binCount - 1);

        if (lowerIndex < 0 || lowerIndex >= state.binCount) return 0;

        const t = exactIndex - lowerIndex;
        const lowerAmp = state.lastFrequencyData[lowerIndex];
        const upperAmp = state.lastFrequencyData[upperIndex] || 0;

        return lowerAmp * (1 - t) + upperAmp * t;
    }

    function findFundamentalFreq() {
        let maxAmp = 0;
        let maxIndex = 0;
        const startBin = freqToBinIndex(50);

        for (let i = startBin; i < state.binCount; i++) {
            if (state.dataArray[i] > maxAmp) {
                maxAmp = state.dataArray[i];
                maxIndex = i;
            }
        }

        if (maxAmp < 20) return null;

        const binWidth = state.sampleRate / state.fftSize;

        let peakIndex = maxIndex;
        if (maxIndex > 0 && maxIndex < state.binCount - 1) {
            const y0 = state.dataArray[maxIndex - 1];
            const y1 = state.dataArray[maxIndex];
            const y2 = state.dataArray[maxIndex + 1];
            const d = (y2 - y0) / (2 * (2 * y1 - y0 - y2));
            peakIndex = maxIndex + d;
        }

        return peakIndex * binWidth;
    }

    function updatePeakHoldData(deltaTime, chartHeight) {
        if (!state.peakHold) return;

        const ampPerPixel = 255 / chartHeight;
        const decayAmplitude = state.peakDecayRate * deltaTime * ampPerPixel;

        for (let i = 0; i < state.binCount; i++) {
            if (state.dataArray[i] > state.peakHoldData[i]) {
                state.peakHoldData[i] = state.dataArray[i];
            } else {
                state.peakHoldData[i] -= decayAmplitude;
                if (state.peakHoldData[i] < 0) {
                    state.peakHoldData[i] = 0;
                }
            }
        }
    }

    function drawGrid(width, height) {
        const padding = { top: 80, bottom: 60, left: 70, right: 30 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;

        ctx.strokeStyle = 'rgba(0, 245, 255, 0.1)';
        ctx.lineWidth = 1;

        for (let i = 0; i <= 10; i++) {
            const y = padding.top + (chartHeight / 10) * i;
            ctx.beginPath();
            ctx.moveTo(padding.left, y);
            ctx.lineTo(width - padding.right, y);
            ctx.stroke();

            const amp = Math.round(255 - (255 / 10) * i);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.font = '10px "JetBrains Mono", monospace';
            ctx.textAlign = 'right';
            ctx.fillText(amp.toString(), padding.left - 10, y + 4);
        }

        ctx.strokeStyle = 'rgba(0, 245, 255, 0.15)';
        const freqMarkers = [100, 500, 1000, 2000, 5000, 10000, 20000];

        for (const freq of freqMarkers) {
            const x = padding.left + freqToX(freq, chartWidth);
            if (x >= padding.left && x <= width - padding.right) {
                ctx.beginPath();
                ctx.moveTo(x, padding.top);
                ctx.lineTo(x, height - padding.bottom);
                ctx.stroke();

                ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
                ctx.font = '10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                const label = freq >= 1000 ? (freq / 1000) + 'k' : freq.toString();
                ctx.fillText(label, x, height - padding.bottom + 20);
            }
        }

        ctx.strokeStyle = 'rgba(0, 245, 255, 0.4)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(padding.left, padding.top, chartWidth, chartHeight);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('频率 (Hz)', width / 2, height - 25);

        ctx.save();
        ctx.translate(20, height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText('振幅', 0, 0);
        ctx.restore();
    }

    function drawBars(width, height) {
        const padding = { top: 80, bottom: 60, left: 70, right: 30 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;
        const baseY = padding.top + chartHeight;

        const numBars = state.frequencyScale === 'linear' ? 
            Math.min(256, state.binCount) : 128;

        const barSpacing = 2;

        for (let i = 0; i < numBars; i++) {
            let freq, amp;

            if (state.frequencyScale === 'linear') {
                const binWidth = state.maxFreq / numBars;
                freq = i * binWidth;
                const binIndex = freqToBinIndex(freq);
                const nextBinIndex = freqToBinIndex(freq + binWidth);
                amp = 0;
                for (let j = binIndex; j < Math.min(nextBinIndex, state.binCount); j++) {
                    amp = Math.max(amp, state.dataArray[j]);
                }
            } else {
                const logMin = Math.log10(state.minFreqLog);
                const logMax = Math.log10(state.maxFreq);
                const logFreq1 = logMin + (i / numBars) * (logMax - logMin);
                const logFreq2 = logMin + ((i + 1) / numBars) * (logMax - logMin);
                const freq1 = Math.pow(10, logFreq1);
                const freq2 = Math.pow(10, logFreq2);
                freq = (freq1 + freq2) / 2;

                const binStart = Math.max(1, freqToBinIndex(freq1));
                const binEnd = Math.min(state.binCount - 1, freqToBinIndex(freq2));
                amp = 0;
                for (let j = binStart; j <= binEnd; j++) {
                    amp = Math.max(amp, state.dataArray[j]);
                }
            }

            const x = padding.left + freqToX(freq, chartWidth);
            const barHeight = (amp / 255) * chartHeight;
            const barY = baseY - barHeight;

            let nextFreq;
            if (state.frequencyScale === 'linear') {
                const binWidth = state.maxFreq / numBars;
                nextFreq = (i + 1) * binWidth;
            } else {
                const logMin = Math.log10(state.minFreqLog);
                const logMax = Math.log10(state.maxFreq);
                const logFreq2 = logMin + ((i + 1) / numBars) * (logMax - logMin);
                nextFreq = Math.pow(10, logFreq2);
            }

            const nextX = padding.left + freqToX(nextFreq, chartWidth);
            const barWidth = Math.max(1, nextX - x - barSpacing);

            const gradient = ctx.createLinearGradient(0, barY, 0, baseY);
            gradient.addColorStop(0, '#00f5ff');
            gradient.addColorStop(0.5, '#00aaff');
            gradient.addColorStop(1, '#0066cc');

            ctx.fillStyle = gradient;
            ctx.shadowColor = '#00f5ff';
            ctx.shadowBlur = 8;
            ctx.fillRect(x, barY, barWidth, barHeight);
            ctx.shadowBlur = 0;

            if (state.peakHold && state.peakHoldData.length > 0) {
                let peakAmp = 0;
                if (state.frequencyScale === 'linear') {
                    const binWidth = state.maxFreq / numBars;
                    const binIndex = freqToBinIndex(freq);
                    const nextBinIndex = freqToBinIndex(freq + binWidth);
                    for (let j = binIndex; j < Math.min(nextBinIndex, state.binCount); j++) {
                        peakAmp = Math.max(peakAmp, state.peakHoldData[j]);
                    }
                } else {
                    const logMin = Math.log10(state.minFreqLog);
                    const logMax = Math.log10(state.maxFreq);
                    const logFreq1 = logMin + (i / numBars) * (logMax - logMin);
                    const logFreq2 = logMin + ((i + 1) / numBars) * (logMax - logMin);
                    const f1 = Math.pow(10, logFreq1);
                    const f2 = Math.pow(10, logFreq2);
                    const binStart = Math.max(1, freqToBinIndex(f1));
                    const binEnd = Math.min(state.binCount - 1, freqToBinIndex(f2));
                    for (let j = binStart; j <= binEnd; j++) {
                        peakAmp = Math.max(peakAmp, state.peakHoldData[j]);
                    }
                }

                if (peakAmp > 0) {
                    const peakHeight = (peakAmp / 255) * chartHeight;
                    const peakY = baseY - peakHeight;
                    const pulse = 0.7 + 0.3 * Math.sin(Date.now() / 300 + i * 0.1);

                    ctx.fillStyle = '#ff3366';
                    ctx.shadowColor = '#ff3366';
                    ctx.shadowBlur = 10 * pulse;
                    ctx.beginPath();
                    ctx.arc(x + barWidth / 2, peakY, Math.min(4, barWidth / 2 + 1), 0, Math.PI * 2);
                    ctx.fill();
                    ctx.shadowBlur = 0;
                }
            }
        }
    }

    function drawHoverIndicator(width, height) {
        if (!state.isPaused || !state.isHovering) return;

        const padding = { top: 80, bottom: 60, left: 70, right: 30 };
        const chartWidth = width - padding.left - padding.right;
        const chartHeight = height - padding.top - padding.bottom;

        if (state.hoverX < padding.left || state.hoverX > width - padding.right) return;
        if (state.hoverY < padding.top || state.hoverY > height - padding.bottom) return;

        const chartX = state.hoverX - padding.left;
        const freq = xToFreq(chartX, chartWidth);
        const amp = getAmplitudeAtFreq(freq);

        ctx.strokeStyle = 'rgba(255, 51, 102, 0.6)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 5]);

        ctx.beginPath();
        ctx.moveTo(state.hoverX, padding.top);
        ctx.lineTo(state.hoverX, height - padding.bottom);
        ctx.stroke();

        const barHeight = (amp / 255) * chartHeight;
        const barY = padding.top + chartHeight - barHeight;

        ctx.beginPath();
        ctx.moveTo(padding.left, barY);
        ctx.lineTo(width - padding.right, barY);
        ctx.stroke();

        ctx.setLineDash([]);

        ctx.fillStyle = '#ff3366';
        ctx.shadowColor = '#ff3366';
        ctx.shadowBlur = 15;
        ctx.beginPath();
        ctx.arc(state.hoverX, barY, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        showTooltip(freq, amp);
    }

    function showTooltip(freq, amp) {
        const tooltipX = state.hoverX + 15;
        const tooltipY = state.hoverY - 10;

        hoverTooltip.style.left = tooltipX + 'px';
        hoverTooltip.style.top = tooltipY + 'px';
        tipFreqEl.textContent = freq.toFixed(1);
        tipAmpEl.textContent = amp.toFixed(0);
        hoverTooltip.classList.add('visible');
    }

    function hideTooltip() {
        hoverTooltip.classList.remove('visible');
    }

    function animate(timestamp) {
        if (!state.isRunning || state.isPaused) {
            state.lastFrameTime = 0;
            return;
        }

        state.animationId = requestAnimationFrame(animate);

        if (!state.lastFrameTime) {
            state.lastFrameTime = timestamp;
        }
        const deltaTime = (timestamp - state.lastFrameTime) / 1000;
        state.lastFrameTime = timestamp;

        state.analyser.getByteFrequencyData(state.dataArray);
        state.lastFrequencyData.set(state.dataArray);

        const { width, height } = getCanvasSize();
        const padding = { top: 80, bottom: 60, left: 70, right: 30 };
        const chartHeight = height - padding.top - padding.bottom;

        updatePeakHoldData(deltaTime, chartHeight);

        const fundamentalFreq = findFundamentalFreq();
        if (fundamentalFreq !== null) {
            freqValueEl.textContent = fundamentalFreq.toFixed(0);
        } else {
            freqValueEl.textContent = '--';
        }

        ctx.clearRect(0, 0, width, height);

        drawGrid(width, height);
        drawBars(width, height);
        drawHoverIndicator(width, height);
    }

    function handleMouseMove(e) {
        const rect = canvas.getBoundingClientRect();
        state.hoverX = e.clientX - rect.left;
        state.hoverY = e.clientY - rect.top;
        state.isHovering = true;

        if (state.isPaused && state.isRunning) {
            const { width, height } = getCanvasSize();
            ctx.clearRect(0, 0, width, height);
            drawGrid(width, height);
            drawBars(width, height);
            drawHoverIndicator(width, height);
        }
    }

    function handleMouseLeave() {
        state.isHovering = false;
        hideTooltip();

        if (state.isPaused && state.isRunning) {
            const { width, height } = getCanvasSize();
            ctx.clearRect(0, 0, width, height);
            drawGrid(width, height);
            drawBars(width, height);
        }
    }

    function handleTouch(e) {
        if (e.touches.length > 0) {
            const touch = e.touches[0];
            const rect = canvas.getBoundingClientRect();
            state.hoverX = touch.clientX - rect.left;
            state.hoverY = touch.clientY - rect.top;
            state.isHovering = true;

            if (state.isPaused && state.isRunning) {
                const { width, height } = getCanvasSize();
                ctx.clearRect(0, 0, width, height);
                drawGrid(width, height);
                drawBars(width, height);
                drawHoverIndicator(width, height);
            }
        }
    }

    function cleanup() {
        if (state.animationId) {
            cancelAnimationFrame(state.animationId);
        }
        if (state.mediaStream) {
            state.mediaStream.getTracks().forEach(track => track.stop());
        }
        if (state.sourceNode) {
            state.sourceNode.disconnect();
        }
        if (state.audioContext) {
            state.audioContext.close();
        }
    }

    startBtn.addEventListener('click', initAudio);
    grantBtn.addEventListener('click', initAudio);
    pauseBtn.addEventListener('click', togglePause);
    scaleBtn.addEventListener('click', toggleScale);
    peakBtn.addEventListener('click', togglePeakHold);

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);
    canvas.addEventListener('touchstart', handleTouch, { passive: true });
    canvas.addEventListener('touchmove', handleTouch, { passive: true });

    window.addEventListener('resize', () => {
        resizeCanvas();
        if (state.isPaused && state.isRunning) {
            const { width, height } = getCanvasSize();
            ctx.clearRect(0, 0, width, height);
            drawGrid(width, height);
            drawBars(width, height);
        }
    });

    window.addEventListener('beforeunload', cleanup);

    resizeCanvas();
    updateStatus('ready', '就绪');
})();
