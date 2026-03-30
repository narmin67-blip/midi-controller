// MIDI Controller Application
// Использует Web MIDI API для работы с Arturia MiniLab 3

class MIDIController {
    constructor() {
        console.log('MIDIController: конструктор вызван');
        this.midiAccess = null;
        this.inputDevice = null;
        this.outputDevice = null;
        this.isPlaying = false;
        this.tempo = 120;
        this.volume = 75;
        this.effects = {
            reverb: 30,
            delay: 20,
            filter: 50,
            distortion: 0
        };
        
        // Web Audio API
        this.audioContext = null;
        this.audioBuffer = null;
        this.audioSource = null;
        this.gainNode = null;
        this.reverbNode = null;
        this.delayNode = null;
        this.filterNode = null;
        this.distortionNode = null;
        this.analyserNode = null;
        this.startTime = 0;
        this.pauseTime = 0;
        this.isPaused = false;
        this.animationFrame = null;
        this.learnMode = false;
        this.learnTarget = null;
        
        // MIDI CC (Control Change) маппинг для Arturia MiniLab 3
        this.ccMapping = {
            74: 'tempo',        // Энкодер 1
            7: 'volume',        // Энкодер 2 (Master Volume)
            91: 'reverb',       // Энкодер 3 (Reverb)
            93: 'delay',        // Энкодер 4 (Delay)
            74: 'filter',       // Энкодер 5 (Filter)
            71: 'distortion'    // Энкодер 6 (Distortion)
        };
        
        // Note маппинг для пэдов (Arturia MiniLab 3 pads)
        this.padMapping = {
            36: 'play',         // Пэд 1 (C2)
            37: 'pause',        // Пэд 2 (C#2)
            38: 'stop'          // Пэд 3 (D2)
        };
        
        this.init();
    }
    
    init() {
        console.log('MIDIController: init вызван');
        this.setupEventListeners();
        this.checkMIDISupport();
        this.loadMapping();
    }
    
    checkMIDISupport() {
        if (!navigator.requestMIDIAccess) {
            this.showStatus('error', 'Ваш браузер не поддерживает Web MIDI API');
            return false;
        }
        return true;
    }
    
    setupEventListeners() {
        // Кнопка подключения MIDI
        document.getElementById('connectBtn').addEventListener('click', () => {
            this.connectMIDI();
        });
        
        // Кнопка режима обучения
        const learnBtn = document.getElementById('learnModeBtn');
        console.log('Кнопка режима обучения найдена:', learnBtn);
        if (learnBtn) {
            learnBtn.addEventListener('click', () => {
                console.log('Кнопка режима обучения нажата');
                this.toggleLearnMode();
            });
        } else {
            console.error('Кнопка режима обучения не найдена!');
        }
        
        // Кнопка загрузки аудиофайла
        document.getElementById('loadAudioBtn').addEventListener('click', () => {
            console.log('Кнопка загрузки нажата');
            const fileInput = document.getElementById('audioFileInput');
            console.log('File input:', fileInput);
            fileInput.click();
        });
        
        // Выбор аудиофайла
        document.getElementById('audioFileInput').addEventListener('change', (e) => {
            console.log('Файл выбран:', e.target.files);
            this.loadAudioFile(e.target.files[0]);
        });
        
        // Прогресс бар
        document.querySelector('.progress-bar').addEventListener('click', (e) => {
            this.seekToPosition(e);
        });
        
        // Транспортные кнопки
        document.getElementById('playBtn').addEventListener('click', () => this.play());
        document.getElementById('pauseBtn').addEventListener('click', () => this.pause());
        document.getElementById('stopBtn').addEventListener('click', () => this.stop());
        
        // Слайдеры
        document.getElementById('tempoSlider').addEventListener('input', (e) => {
            this.tempo = parseInt(e.target.value);
            document.getElementById('tempoValue').textContent = `${this.tempo} BPM`;
            console.log(`Темп изменён на: ${this.tempo} BPM`);
            
            // Обновляем скорость воспроизведения, если аудио воспроизводится
            if (this.audioSource && this.isPlaying) {
                const playbackRate = this.tempo / 120;
                console.log(`Установка playbackRate: ${playbackRate}`);
                this.audioSource.playbackRate.value = playbackRate;
            } else {
                console.log('Аудио не воспроизводится, скорость будет применена при следующем воспроизведении');
            }
        });
        
        document.getElementById('volumeSlider').addEventListener('input', (e) => {
            this.volume = parseInt(e.target.value);
            document.getElementById('volumeValue').textContent = `${this.volume}%`;
            // Применяем громкость к аудио
            if (this.gainNode) {
                this.gainNode.gain.value = this.volume / 100;
            }
        });
        
        document.getElementById('reverbSlider').addEventListener('input', (e) => {
            this.effects.reverb = parseInt(e.target.value);
            document.getElementById('reverbValue').textContent = `${this.effects.reverb}%`;
        });
        
        document.getElementById('delaySlider').addEventListener('input', (e) => {
            this.effects.delay = parseInt(e.target.value);
            document.getElementById('delayValue').textContent = `${this.effects.delay}%`;
            // Применяем delay к аудио
            if (this.delayGainNode) {
                this.delayGainNode.gain.value = this.effects.delay / 100;
            }
        });
        
        document.getElementById('filterSlider').addEventListener('input', (e) => {
            this.effects.filter = parseInt(e.target.value);
            document.getElementById('filterValue').textContent = `${this.effects.filter}%`;
            // Применяем фильтр к аудио
            if (this.filterNode) {
                const filterFreq = 200 + (this.effects.filter / 100) * 19800;
                this.filterNode.frequency.value = filterFreq;
            }
        });
        
        document.getElementById('distortionSlider').addEventListener('input', (e) => {
            this.effects.distortion = parseInt(e.target.value);
            document.getElementById('distortionValue').textContent = `${this.effects.distortion}%`;
            // Применяем distortion к аудио
            if (this.distortionNode) {
                this.distortionNode.curve = this.makeDistortionCurve(this.effects.distortion);
            }
        });
    }
    
    async connectMIDI() {
        try {
            this.showStatus('connecting', 'Подключение к MIDI...');
            
            this.midiAccess = await navigator.requestMIDIAccess();
            
            // Слушаем подключение/отключение устройств
            this.midiAccess.onstatechange = (event) => {
                this.handleMIDIDeviceChange(event);
            };
            
            // Получаем первое доступное входное устройство
            const inputs = Array.from(this.midiAccess.inputs.values());
            if (inputs.length > 0) {
                this.inputDevice = inputs[0];
                this.inputDevice.onmidimessage = (event) => this.handleMIDIMessage(event);
                this.showStatus('connected', `Подключено: ${this.inputDevice.name}`);
                this.logMIDI('MIDI устройство успешно подключено!');
            } else {
                this.showStatus('error', 'MIDI устройства не найдены');
            }
            
            // Получаем выходное устройство (если есть)
            const outputs = Array.from(this.midiAccess.outputs.values());
            if (outputs.length > 0) {
                this.outputDevice = outputs[0];
            }
            
        } catch (error) {
            console.error('Ошибка подключения MIDI:', error);
            this.showStatus('error', 'Ошибка подключения MIDI: ' + error.message);
        }
    }
    
    handleMIDIDeviceChange(event) {
        const device = event.port;
        if (device.state === 'connected') {
            if (device.type === 'input' && !this.inputDevice) {
                this.inputDevice = device;
                this.inputDevice.onmidimessage = (event) => this.handleMIDIMessage(event);
                this.showStatus('connected', `Подключено: ${device.name}`);
            }
        } else if (device.state === 'disconnected') {
            if (device === this.inputDevice) {
                this.inputDevice = null;
                this.showStatus('disconnected', 'MIDI устройство отключено');
            }
        }
    }
    
    handleMIDIMessage(event) {
        const [status, data1, data2] = event.data;
        const messageType = status >> 4;
        const channel = status & 0x0F;
        
        // Note On (0x9)
        if (messageType === 0x9 && data2 > 0) {
            this.handleNoteOn(data1, data2);
        }
        // Note Off (0x8)
        else if (messageType === 0x8 || (messageType === 0x9 && data2 === 0)) {
            this.handleNoteOff(data1);
        }
        // Control Change (0xB)
        else if (messageType === 0xB) {
            this.handleControlChange(data1, data2);
        }
        // Pitch Bend (0xE)
        else if (messageType === 0xE) {
            this.handlePitchBend(data1, data2);
        }
    }
    
    handleNoteOn(note, velocity) {
        const noteName = this.getNoteName(note);
        this.logMIDI(`Note On: ${noteName} (Velocity: ${velocity})`);
        
        // Проверяем, является ли это пэдом
        if (this.padMapping[note]) {
            this.handlePadPress(this.padMapping[note]);
        } else {
            // Обычная нота - можно добавить воспроизведение звука
            this.playNote(note, velocity);
        }
    }
    
    handleNoteOff(note) {
        const noteName = this.getNoteName(note);
        this.logMIDI(`Note Off: ${noteName}`);
        this.stopNote(note);
    }
    
    handleControlChange(ccNumber, value) {
        console.log(`CC сообщение получено: CC ${ccNumber}, значение: ${value}`);
        
        // Если в режиме обучения
        if (this.learnMode) {
            this.handleLearnMode(ccNumber);
            return;
        }
        
        const paramName = this.ccMapping[ccNumber];
        
        if (paramName) {
            this.updateParameter(paramName, value);
            this.logMIDI(`CC ${ccNumber}: ${paramName} = ${value}`);
        } else {
            this.logMIDI(`CC ${ccNumber}: ${value} (не назначен)`);
        }
    }
    
    handlePitchBend(lsb, msb) {
        const value = ((msb << 7) | lsb) - 8192;
        this.logMIDI(`Pitch Bend: ${value}`);
    }
    
    handlePadPress(action) {
        switch (action) {
            case 'play':
                this.play();
                break;
            case 'pause':
                this.pause();
                break;
            case 'stop':
                this.stop();
                break;
        }
    }
    
    updateParameter(paramName, midiValue) {
        // Конвертируем MIDI значение (0-127) в процент (0-100)
        const percent = Math.round((midiValue / 127) * 100);
        
        switch (paramName) {
            case 'tempo':
                this.tempo = 40 + Math.round((percent / 100) * 200);
                document.getElementById('tempoSlider').value = this.tempo;
                document.getElementById('tempoValue').textContent = `${this.tempo} BPM`;
                console.log(`Темп изменён через MIDI на: ${this.tempo} BPM`);
                // Обновляем скорость воспроизведения, если аудио воспроизводится
                if (this.audioSource && this.isPlaying) {
                    const playbackRate = this.tempo / 120;
                    console.log(`Установка playbackRate через MIDI: ${playbackRate}`);
                    this.audioSource.playbackRate.value = playbackRate;
                }
                break;
            case 'volume':
                this.volume = percent;
                document.getElementById('volumeSlider').value = this.volume;
                document.getElementById('volumeValue').textContent = `${this.volume}%`;
                // Применяем громкость к аудио
                if (this.gainNode) {
                    this.gainNode.gain.value = this.volume / 100;
                }
                break;
            case 'reverb':
                this.effects.reverb = percent;
                document.getElementById('reverbSlider').value = this.effects.reverb;
                document.getElementById('reverbValue').textContent = `${this.effects.reverb}%`;
                break;
            case 'delay':
                this.effects.delay = percent;
                document.getElementById('delaySlider').value = this.effects.delay;
                document.getElementById('delayValue').textContent = `${this.effects.delay}%`;
                // Применяем delay к аудио
                if (this.delayGainNode) {
                    this.delayGainNode.gain.value = this.effects.delay / 100;
                }
                break;
            case 'filter':
                this.effects.filter = percent;
                document.getElementById('filterSlider').value = this.effects.filter;
                document.getElementById('filterValue').textContent = `${this.effects.filter}%`;
                // Применяем фильтр к аудио
                if (this.filterNode) {
                    const filterFreq = 200 + (this.effects.filter / 100) * 19800;
                    this.filterNode.frequency.value = filterFreq;
                }
                break;
            case 'distortion':
                this.effects.distortion = percent;
                document.getElementById('distortionSlider').value = this.effects.distortion;
                document.getElementById('distortionValue').textContent = `${this.effects.distortion}%`;
                // Применяем distortion к аудио
                if (this.distortionNode) {
                    this.distortionNode.curve = this.makeDistortionCurve(this.effects.distortion);
                }
                break;
        }
    }
    
    playNote(note, velocity) {
        // Здесь можно добавить воспроизведение звука через Web Audio API
        console.log(`Playing note: ${note} with velocity: ${velocity}`);
    }
    
    stopNote(note) {
        // Здесь можно добавить остановку звука
        console.log(`Stopping note: ${note}`);
    }
    
    play() {
        // Если есть загруженный аудиофайл, воспроизводим его
        if (this.audioBuffer) {
            this.playAudio();
            return;
        }
        
        // Иначе просто обновляем UI для MIDI управления
        this.isPlaying = true;
        this.logMIDI('▶️ Play');
        document.getElementById('playBtn').classList.add('active');
        document.getElementById('pauseBtn').classList.remove('active');
    }
    
    pause() {
        // Если есть загруженный аудиофайл, ставим на паузу
        if (this.audioBuffer) {
            this.pauseAudio();
            return;
        }
        
        // Иначе просто обновляем UI для MIDI управления
        this.isPlaying = false;
        this.logMIDI('⏸️ Pause');
        document.getElementById('pauseBtn').classList.add('active');
        document.getElementById('playBtn').classList.remove('active');
    }
    
    stop() {
        // Если есть загруженный аудиофайл, останавливаем
        if (this.audioBuffer) {
            this.stopAudio();
            return;
        }
        
        // Иначе просто обновляем UI для MIDI управления
        this.isPlaying = false;
        this.logMIDI('⏹️ Stop');
        document.getElementById('playBtn').classList.remove('active');
        document.getElementById('pauseBtn').classList.remove('active');
    }
    
    getNoteName(noteNumber) {
        const notes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        const octave = Math.floor(noteNumber / 12) - 1;
        const note = notes[noteNumber % 12];
        return `${note}${octave}`;
    }
    
    showStatus(status, message) {
        const statusElement = document.getElementById('connectionStatus');
        const statusIcon = statusElement.querySelector('.status-icon');
        const statusText = statusElement.querySelector('.status-text');
        
        statusElement.className = 'status ' + status;
        
        switch (status) {
            case 'connected':
                statusIcon.textContent = '✅';
                break;
            case 'disconnected':
                statusIcon.textContent = '❌';
                break;
            case 'connecting':
                statusIcon.textContent = '⏳';
                break;
            case 'error':
                statusIcon.textContent = '⚠️';
                break;
        }
        
        statusText.textContent = message;
    }
    
    logMIDI(message) {
        const logElement = document.getElementById('midiLog');
        const timestamp = new Date().toLocaleTimeString();
        const logEntry = document.createElement('p');
        logEntry.textContent = `[${timestamp}] ${message}`;
        logEntry.style.animation = 'fadeIn 0.3s ease';
        
        // Удаляем старые записи, если их слишком много
        while (logElement.children.length > 10) {
            logElement.removeChild(logElement.firstChild);
        }
        
        logElement.appendChild(logEntry);
        logElement.scrollTop = logElement.scrollHeight;
    }
    
    // ========== Аудио методы ==========
    
    async initAudioContext() {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        
        if (this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
        }
    }
    
    async loadAudioFile(file) {
        console.log('loadAudioFile вызван с файлом:', file);
        
        if (!file) {
            this.logMIDI('Файл не выбран');
            return;
        }
        
        try {
            console.log('Инициализация AudioContext...');
            await this.initAudioContext();
            
            console.log('Чтение файла...');
            const arrayBuffer = await file.arrayBuffer();
            console.log('Размер буфера:', arrayBuffer.byteLength);
            
            console.log('Декодирование аудио...');
            this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
            console.log('Аудио декодировано, длительность:', this.audioBuffer.duration);
            
            // Обновляем информацию о треке
            document.querySelector('.track-name').textContent = file.name;
            document.querySelector('.track-duration').textContent = this.formatTime(this.audioBuffer.duration);
            document.getElementById('totalTime').textContent = this.formatTime(this.audioBuffer.duration);
            
            // Сбрасываем прогресс
            this.pauseTime = 0;
            this.updateProgress(0);
            
            this.logMIDI(`Загружен файл: ${file.name}`);
            
            // Создаём аудио ноды
            this.createAudioNodes();
            
        } catch (error) {
            console.error('Ошибка загрузки аудиофайла:', error);
            this.logMIDI(`Ошибка загрузки: ${error.message}`);
        }
    }
    
    createAudioNodes() {
        // Создаём ноды для эффектов
        this.gainNode = this.audioContext.createGain();
        this.filterNode = this.audioContext.createBiquadFilter();
        this.delayNode = this.audioContext.createDelay(1.0);
        this.delayGainNode = this.audioContext.createGain();
        this.reverbNode = this.audioContext.createConvolver();
        this.distortionNode = this.audioContext.createWaveShaper();
        this.analyserNode = this.audioContext.createAnalyser();
        
        // Настраиваем фильтр
        this.filterNode.type = 'lowpass';
        this.filterNode.frequency.value = 20000;
        
        // Настраиваем delay
        this.delayNode.delayTime.value = 0.3;
        this.delayGainNode.gain.value = 0;
        
        // Настраиваем distortion
        this.distortionNode.curve = this.makeDistortionCurve(0);
        
        // Настраиваем анализатор
        this.analyserNode.fftSize = 2048;
        
        // Создаём импульс для реверберации
        this.createReverbImpulse();
        
        // Применяем начальные значения эффектов
        this.applyEffects();
    }
    
    createReverbImpulse() {
        const sampleRate = this.audioContext.sampleRate;
        const length = sampleRate * 2; // 2 секунды
        const impulse = this.audioContext.createBuffer(2, length, sampleRate);
        
        for (let channel = 0; channel < 2; channel++) {
            const channelData = impulse.getChannelData(channel);
            for (let i = 0; i < length; i++) {
                channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2);
            }
        }
        
        this.reverbNode.buffer = impulse;
    }
    
    makeDistortionCurve(amount) {
        const samples = 44100;
        const curve = new Float32Array(samples);
        const deg = Math.PI / 180;
        
        for (let i = 0; i < samples; i++) {
            const x = (i * 2) / samples - 1;
            curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
        }
        
        return curve;
    }
    
    applyEffects() {
        if (!this.gainNode) return;
        
        // Громкость
        this.gainNode.gain.value = this.volume / 100;
        
        // Фильтр
        const filterFreq = 200 + (this.effects.filter / 100) * 19800;
        this.filterNode.frequency.value = filterFreq;
        
        // Delay
        this.delayGainNode.gain.value = this.effects.delay / 100;
        
        // Distortion
        this.distortionNode.curve = this.makeDistortionCurve(this.effects.distortion);
        
        // Реверберация (через wet/dry mix)
        // Упрощённая реализация
    }
    
    playAudio() {
        if (!this.audioBuffer) {
            this.logMIDI('Сначала загрузите аудиофайл');
            return;
        }
        
        if (this.isPlaying && !this.isPaused) {
            return; // Уже воспроизводится
        }
        
        try {
            this.initAudioContext();
            
            // Создаём новый источник
            this.audioSource = this.audioContext.createBufferSource();
            this.audioSource.buffer = this.audioBuffer;
            
            // Устанавливаем скорость воспроизведения на основе темпа
            const playbackRate = this.tempo / 120; // 120 BPM - это нормальная скорость
            console.log(`playAudio: Установка playbackRate = ${playbackRate} (tempo = ${this.tempo} BPM)`);
            this.audioSource.playbackRate.value = playbackRate;
            
            // Подключаем ноды
            this.connectAudioNodes();
            
            // Воспроизводим
            const offset = this.isPaused ? this.pauseTime : 0;
            this.audioSource.start(0, offset);
            this.startTime = this.audioContext.currentTime - offset;
            this.isPlaying = true;
            this.isPaused = false;
            
            // Обновляем UI
            document.getElementById('playBtn').classList.add('active');
            document.getElementById('pauseBtn').classList.remove('active');
            
            this.logMIDI('▶️ Play');
            
            // Запускаем обновление прогресса
            this.updateProgressLoop();
            
            // Обрабатываем завершение воспроизведения
            this.audioSource.onended = () => {
                if (this.isPlaying && !this.isPaused) {
                    this.stopAudio();
                }
            };
            
        } catch (error) {
            console.error('Ошибка воспроизведения:', error);
            this.logMIDI(`Ошибка воспроизведения: ${error.message}`);
        }
    }
    
    connectAudioNodes() {
        // Подключаем источник к эффектам
        this.audioSource.connect(this.gainNode);
        this.gainNode.connect(this.filterNode);
        this.filterNode.connect(this.distortionNode);
        
        // Dry signal (без эффектов)
        this.distortionNode.connect(this.analyserNode);
        this.analyserNode.connect(this.audioContext.destination);
        
        // Wet signal (с эффектами)
        this.distortionNode.connect(this.delayNode);
        this.delayNode.connect(this.delayGainNode);
        this.delayGainNode.connect(this.analyserNode);
        
        this.distortionNode.connect(this.reverbNode);
        this.reverbNode.connect(this.analyserNode);
    }
    
    pauseAudio() {
        if (!this.isPlaying || this.isPaused) {
            return;
        }
        
        if (this.audioSource) {
            this.audioSource.stop();
            this.pauseTime = this.audioContext.currentTime - this.startTime;
            this.isPaused = true;
            this.isPlaying = false;
            
            document.getElementById('pauseBtn').classList.add('active');
            document.getElementById('playBtn').classList.remove('active');
            
            this.logMIDI('⏸️ Pause');
            
            if (this.animationFrame) {
                cancelAnimationFrame(this.animationFrame);
            }
        }
    }
    
    stopAudio() {
        if (this.audioSource) {
            try {
                this.audioSource.stop();
            } catch (e) {
                // Игнорируем ошибку, если источник уже остановлен
            }
        }
        
        this.isPlaying = false;
        this.isPaused = false;
        this.pauseTime = 0;
        
        document.getElementById('playBtn').classList.remove('active');
        document.getElementById('pauseBtn').classList.remove('active');
        
        this.updateProgress(0);
        
        this.logMIDI('⏹️ Stop');
        
        if (this.animationFrame) {
            cancelAnimationFrame(this.animationFrame);
        }
    }
    
    updateProgressLoop() {
        if (!this.isPlaying || this.isPaused) {
            return;
        }
        
        const playbackRate = this.tempo / 120;
        const currentTime = (this.audioContext.currentTime - this.startTime) * playbackRate;
        const progress = (currentTime / this.audioBuffer.duration) * 100;
        
        this.updateProgress(progress);
        document.getElementById('currentTime').textContent = this.formatTime(currentTime);
        
        if (currentTime >= this.audioBuffer.duration) {
            this.stop();
            return;
        }
        
        this.animationFrame = requestAnimationFrame(() => this.updateProgressLoop());
    }
    
    updateProgress(percent) {
        document.getElementById('progressBar').style.width = `${Math.min(percent, 100)}%`;
    }
    
    seekToPosition(event) {
        if (!this.audioBuffer) {
            return;
        }
        
        const progressBar = event.currentTarget;
        const rect = progressBar.getBoundingClientRect();
        const clickX = event.clientX - rect.left;
        const percent = clickX / rect.width;
        
        const newTime = percent * this.audioBuffer.duration;
        
        if (this.isPlaying) {
            this.audioSource.stop();
            this.pauseTime = newTime;
            this.play();
        } else {
            this.pauseTime = newTime;
            this.updateProgress(percent * 100);
            document.getElementById('currentTime').textContent = this.formatTime(newTime);
        }
    }
    
    formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }
    
    // ========== Режим обучения ==========
    
    toggleLearnMode() {
        console.log('toggleLearnMode вызван');
        this.learnMode = !this.learnMode;
        const btn = document.getElementById('learnModeBtn');
        
        console.log('Кнопка найдена:', btn);
        console.log('Режим обучения:', this.learnMode);
        
        if (this.learnMode) {
            btn.classList.add('active');
            btn.textContent = '✅ Выход из обучения';
            this.logMIDI('🎓 Режим обучения включён. Поверните энкодер для назначения.');
            this.showLearnDialog();
        } else {
            btn.classList.remove('active');
            btn.textContent = '🎓 Режим обучения';
            this.logMIDI('🎓 Режим обучения выключён');
            this.learnTarget = null;
        }
    }
    
    showLearnDialog() {
        console.log('showLearnDialog вызван');
        
        const message = `
🎓 Режим обучения MIDI маппинга

Выберите параметр для назначения:
1. Темп (BPM)
2. Громкость
3. Реверберация
4. Delay
5. Фильтр
6. Distortion

Введите номер параметра (1-6):
        `;
        
        console.log('Показываем диалог...');
        const choice = prompt(message);
        console.log('Выбор пользователя:', choice);
        
        if (choice === null) {
            console.log('Пользователь отменил диалог');
            this.toggleLearnMode();
            return;
        }
        
        const paramMap = {
            '1': 'tempo',
            '2': 'volume',
            '3': 'reverb',
            '4': 'delay',
            '5': 'filter',
            '6': 'distortion'
        };
        
        if (paramMap[choice]) {
            this.learnTarget = paramMap[choice];
            this.logMIDI(`🎯 Выбран параметр: ${this.learnTarget}. Поверните энкодер...`);
        } else {
            this.logMIDI('❌ Неверный выбор. Попробуйте снова.');
            this.showLearnDialog();
        }
    }
    
    handleLearnMode(ccNumber) {
        if (this.learnTarget) {
            // Удаляем старое назначение для этого CC
            for (const key in this.ccMapping) {
                if (this.ccMapping[key] === this.learnTarget) {
                    delete this.ccMapping[key];
                }
            }
            
            // Добавляем новое назначение
            this.ccMapping[ccNumber] = this.learnTarget;
            
            this.logMIDI(`✅ Назначено: CC ${ccNumber} → ${this.learnTarget}`);
            
            // Сохраняем в localStorage
            this.saveMapping();
            
            // Выходим из режима обучения
            this.toggleLearnMode();
        }
    }
    
    saveMapping() {
        try {
            localStorage.setItem('midiMapping', JSON.stringify(this.ccMapping));
            this.logMIDI('💾 Маппинг сохранён');
        } catch (e) {
            console.error('Ошибка сохранения маппинга:', e);
        }
    }
    
    loadMapping() {
        try {
            const saved = localStorage.getItem('midiMapping');
            if (saved) {
                this.ccMapping = JSON.parse(saved);
                this.logMIDI('📂 Маппинг загружен');
            }
        } catch (e) {
            console.error('Ошибка загрузки маппинга:', e);
        }
    }
}

// Инициализация приложения при загрузке страницы
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        console.log('DOMContentLoaded событие сработало');
        window.midiController = new MIDIController();
    });
} else {
    console.log('DOM уже загружен, создаём контроллер');
    window.midiController = new MIDIController();
}
