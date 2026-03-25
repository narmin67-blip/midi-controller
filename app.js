// MIDI Controller Application
// Использует Web MIDI API для работы с Arturia MiniLab 3

class MIDIController {
    constructor() {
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
        this.setupEventListeners();
        this.checkMIDISupport();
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
        
        // Транспортные кнопки
        document.getElementById('playBtn').addEventListener('click', () => this.play());
        document.getElementById('pauseBtn').addEventListener('click', () => this.pause());
        document.getElementById('stopBtn').addEventListener('click', () => this.stop());
        
        // Слайдеры
        document.getElementById('tempoSlider').addEventListener('input', (e) => {
            this.tempo = parseInt(e.target.value);
            document.getElementById('tempoValue').textContent = `${this.tempo} BPM`;
        });
        
        document.getElementById('volumeSlider').addEventListener('input', (e) => {
            this.volume = parseInt(e.target.value);
            document.getElementById('volumeValue').textContent = `${this.volume}%`;
        });
        
        document.getElementById('reverbSlider').addEventListener('input', (e) => {
            this.effects.reverb = parseInt(e.target.value);
            document.getElementById('reverbValue').textContent = `${this.effects.reverb}%`;
        });
        
        document.getElementById('delaySlider').addEventListener('input', (e) => {
            this.effects.delay = parseInt(e.target.value);
            document.getElementById('delayValue').textContent = `${this.effects.delay}%`;
        });
        
        document.getElementById('filterSlider').addEventListener('input', (e) => {
            this.effects.filter = parseInt(e.target.value);
            document.getElementById('filterValue').textContent = `${this.effects.filter}%`;
        });
        
        document.getElementById('distortionSlider').addEventListener('input', (e) => {
            this.effects.distortion = parseInt(e.target.value);
            document.getElementById('distortionValue').textContent = `${this.effects.distortion}%`;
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
        const paramName = this.ccMapping[ccNumber];
        
        if (paramName) {
            this.updateParameter(paramName, value);
            this.logMIDI(`CC ${ccNumber}: ${paramName} = ${value}`);
        } else {
            this.logMIDI(`CC ${ccNumber}: ${value}`);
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
                this.tempo = 60 + Math.round((percent / 100) * 120);
                document.getElementById('tempoSlider').value = this.tempo;
                document.getElementById('tempoValue').textContent = `${this.tempo} BPM`;
                break;
            case 'volume':
                this.volume = percent;
                document.getElementById('volumeSlider').value = this.volume;
                document.getElementById('volumeValue').textContent = `${this.volume}%`;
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
                break;
            case 'filter':
                this.effects.filter = percent;
                document.getElementById('filterSlider').value = this.effects.filter;
                document.getElementById('filterValue').textContent = `${this.effects.filter}%`;
                break;
            case 'distortion':
                this.effects.distortion = percent;
                document.getElementById('distortionSlider').value = this.effects.distortion;
                document.getElementById('distortionValue').textContent = `${this.effects.distortion}%`;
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
        this.isPlaying = true;
        this.logMIDI('▶️ Play');
        document.getElementById('playBtn').classList.add('active');
        document.getElementById('pauseBtn').classList.remove('active');
    }
    
    pause() {
        this.isPlaying = false;
        this.logMIDI('⏸️ Pause');
        document.getElementById('pauseBtn').classList.add('active');
        document.getElementById('playBtn').classList.remove('active');
    }
    
    stop() {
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
}

// Инициализация приложения при загрузке страницы
document.addEventListener('DOMContentLoaded', () => {
    window.midiController = new MIDIController();
});
