// =======================================================================
// --- APLICATIVO PRINCIPAL (CONTROLLER) ---
// =======================================================================

document.addEventListener('DOMContentLoaded', (event) => {

    // --- Referências Globais e Estado Compartilhado ---
    const simContainer = document.getElementById('simulation-container');
    const canvas = document.getElementById('simulationCanvas');
    const ctx = canvas.getContext('2d');
    const chargeControlsContainer = document.getElementById('charge-controls-container');
    const controlsPanel = document.getElementById('controls');
    
    // Referências de UI
    const explanationPanel = document.getElementById('explanation-panel');
    const toggleExplanationBtn = document.getElementById('toggle-explanation-btn');
    const playSpeechBtn = document.getElementById('play-speech-btn');
    const avatar = document.getElementById('avatar');
    const explanationContent = document.getElementById('explanation-content');

    // Botões de modo
    const simBtnE = document.getElementById('sim-btn-e');
    const simBtnB = document.getElementById('sim-btn-b');
    const simBtnCell = document.getElementById('sim-btn-cell');
    const simButtons = [simBtnE, simBtnB, simBtnCell];

    // Painéis de controle
    const eFieldControls = document.getElementById('e-field-controls');
    const bFieldControls = document.getElementById('b-field-controls');
    const eCellControls = document.getElementById('e-cell-controls');
    const simControlPanels = [eFieldControls, bFieldControls, eCellControls];

    // Botões de Ação Específicos
    const addChargeBtn = document.getElementById('add-charge-btn');
    const addCurrentBtn = document.getElementById('add-current-btn');
    const toggleGridBtn = document.getElementById('toggle-grid-btn');
    const togglePhysicsBtn = document.getElementById('toggle-physics-btn');
    
    // --- ADICIONADO: Controles da Eletrólise ---
    const ddpSlider = document.getElementById('ddp-slider');
    const ddpValue = document.getElementById('ddp-value');


    // Estado Compartilhado
    let charges = [];
    let chargeCounter = 0;
    const simMin = -10, simMax = 10;
    let activeHandle = null;
    let voices = [];

    // Estado do Gerenciador
    let currentSim = null;
    let currentSimId = null;
    let lastTimestamp = 0;
    
    // Carrega as vozes
    speechSynthesis.onvoiceschanged = () => {
        voices = speechSynthesis.getVoices();
    };

    // --- Funções Utilitárias Compartilhadas (Globais) ---
    // (Estas funções permanecem idênticas)
    function simToPixel(simCoord, containerWidth) { 
        const simRangeX = simMax - simMin; 
        return ((simCoord - simMin) / simRangeX) * containerWidth; 
    }
    window.simToPixel = simToPixel;

    function pixelToSim(pixelCoord, containerWidth) { 
        const simRangeX = simMax - simMin; 
        return ((pixelCoord / containerWidth) * simRangeX + simMin).toFixed(1); 
    }
    window.pixelToSim = pixelToSim;

    function simToPixelY(simCoord, containerHeight, containerWidth) { 
        const simRangeY = (simMax - simMin) * (containerHeight / containerWidth); 
        const normalizedSimY = simCoord + (simRangeY / 2); 
        return containerHeight - ((normalizedSimY / simRangeY) * containerHeight); 
    }
    window.simToPixelY = simToPixelY;

    function pixelToSimY(pixelCoord, containerHeight, containerWidth) { 
        const simRangeY = (simMax - simMin) * (containerHeight / containerWidth); 
        const invertedPixel = containerHeight - pixelCoord; 
        const normalizedSimY = (invertedPixel / containerHeight) * simRangeY; 
        return (normalizedSimY - (simRangeY / 2)).toFixed(1); 
    }
    window.pixelToSimY = pixelToSimY;

    function drawArrow(x, y, Ex, Ey, mag) {
        const length = 6 * Math.log1p(mag) + 10;
        if (length < 1) return; 
        const headLength = Math.max(Math.min(length * 0.4, 8), 2);
        const headWidth = headLength * 0.7;
        const hue = 240 - 200 * Math.min(Math.log1p(mag) / 4, 1);
        ctx.strokeStyle = `hsl(${hue}, 100%, 60%)`; 
        ctx.lineWidth = 1.5;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(Ey, Ex));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(length, 0);
        ctx.lineTo(length - headLength, -headWidth);
        ctx.moveTo(length, 0);
        ctx.lineTo(length - headLength, headWidth);
        ctx.stroke();
        ctx.restore();
    }
    window.drawArrow = drawArrow;

    // --- Funções de UI Compartilhadas (Globais) ---
    // (Estas funções permanecem idênticas)
    Object.defineProperty(window, 'globalActiveHandle', {
        get: () => activeHandle
    });

    function updateValueDisplays() { 
        charges.forEach(c => { 
            c.elements.qValue.textContent = c.q.toFixed(1); 
            c.elements.xValue.textContent = c.x.toFixed(1); 
            c.elements.yValue.textContent = c.y.toFixed(1); 
            c.elements.handle.style.backgroundColor = c.q >= 0 ? 'var(--positive-charge)' : 'var(--negative-charge)'; 
            c.elements.xSlider.value = c.x;
            c.elements.ySlider.value = c.y;
        }); 
    }
    window.updateValueDisplays = updateValueDisplays;

    function syncHandlesToSliders() { 
        const rect = simContainer.getBoundingClientRect(); 
        if (rect.width === 0) return; 
        charges.forEach(c => { 
            c.elements.handle.style.left = `${simToPixel(c.x, rect.width)}px`; 
            c.elements.handle.style.top = `${simToPixelY(c.y, rect.height, rect.width)}px`; 
        }); 
    }
    window.syncHandlesToSliders = syncHandlesToSliders;

    function resetTimestamp() {
        lastTimestamp = 0;
    }
    window.resetTimestamp = resetTimestamp;

    // --- Lógica de Gerenciamento de Carga (Compartilhada) ---
    function createCharge(q_val = 1.0, x_val = 0.0, y_val = 0.0) { 
        chargeCounter++; 
        const chargeId = `charge-${chargeCounter}`; 
        const controlGroup = document.createElement('div'); 
        controlGroup.className = 'charge-control-group'; 
        controlGroup.id = `controls-${chargeId}`; 
        
        let chargeLabel = 'Carga (q)';
        let chargeName = `Carga ${chargeCounter}`;
        if (currentSimId === 'B_FIELD') {
            chargeLabel = 'Corrente (I)';
            chargeName = `Corrente ${chargeCounter}`;
        } else if (currentSimId === 'E_CELL') {
            chargeLabel = 'Carga (q)'; 
            chargeName = `Elétrodo ${chargeCounter}`; 
        }

        controlGroup.innerHTML = `
            <div class="charge-control-group-header">
                <h3>${chargeName}</h3>
                <button class="remove-charge-btn" title="Remover">&times;</button>
            </div>
            <label>${chargeLabel}: <span class="value-display">${q_val.toFixed(1)}</span></label>
            <input type="range" class="q-slider" min="-5" max="5" value="${q_val}" step="0.1">
            <label>Posição X: <span class="value-display">${x_val.toFixed(1)}</span></label>
            <input type="range" class="x-slider" min="-10" max="10" value="${x_val}" step="0.1">
            <label>Posição Y: <span class="value-display">${y_val.toFixed(1)}</span></label>
            <input type="range" class="y-slider" min="-10" max="10" value="${y_val}" step="0.1">
        `; 
        chargeControlsContainer.appendChild(controlGroup); 
        
        const handle = document.createElement('div'); 
        handle.className = 'charge-handle'; 
        handle.id = chargeId; 
        handle.style.backgroundColor = q_val >= 0 ? 'var(--positive-charge)' : 'var(--negative-charge)'; 
        simContainer.appendChild(handle); 
        
        const newCharge = { 
            id: chargeId, q: q_val, x: x_val, y: y_val, 
            vx: 0, vy: 0, 
            elements: { 
                controlGroup, handle, 
                qSlider: controlGroup.querySelector('.q-slider'), 
                xSlider: controlGroup.querySelector('.x-slider'), 
                ySlider: controlGroup.querySelector('.y-slider'), 
                qValue: controlGroup.querySelector('label:nth-of-type(1) .value-display'), 
                xValue: controlGroup.querySelector('label:nth-of-type(2) .value-display'), 
                yValue: controlGroup.querySelector('label:nth-of-type(3) .value-display'), 
                removeBtn: controlGroup.querySelector('.remove-charge-btn') 
            } 
        }; 
        charges.push(newCharge); 
        
        newCharge.elements.removeBtn.onclick = () => removeCharge(chargeId); 
        ['qSlider', 'xSlider', 'ySlider'].forEach(sliderKey => { 
            newCharge.elements[sliderKey].addEventListener('input', () => handleSliderInput(chargeId)); 
        }); 
        
        newCharge.elements.handle.addEventListener('mousedown', startDrag);
        newCharge.elements.handle.addEventListener('touchstart', startDrag, { passive: false });
        
        syncHandlesToSliders();
        if (currentSim && currentSim.forceUpdate) currentSim.forceUpdate();
        else if (currentSim && currentSim.updateAndDraw) currentSim.updateAndDraw();
    }

    function removeCharge(chargeId) { 
        const chargeToRemove = charges.find(c => c.id === chargeId); 
        if (!chargeToRemove) return; 
        
        if (chargeToRemove.elements && chargeToRemove.elements.controlGroup) chargeToRemove.elements.controlGroup.remove(); 
        if (chargeToRemove.elements && chargeToRemove.elements.handle) chargeToRemove.elements.handle.remove(); 
        const indexToRemove = charges.findIndex(c => c.id === chargeId); 
        if (indexToRemove > -1) { 
            charges.splice(indexToRemove, 1); 
        } 
        
        if (currentSim && currentSim.forceUpdate) currentSim.forceUpdate();
        else if (currentSim && currentSim.updateAndDraw) currentSim.updateAndDraw();
    }

    function handleSliderInput(chargeId) {
        const charge = charges.find(c => c.id === chargeId); if(!charge) return;
        charge.q = parseFloat(charge.elements.qSlider.value);
        charge.x = parseFloat(charge.elements.xSlider.value);
        charge.y = parseFloat(charge.elements.ySlider.value);
        charge.vx = 0; charge.vy = 0;
        
        updateValueDisplays();
        syncHandlesToSliders();
        
        if (currentSim && currentSim.forceUpdate) currentSim.forceUpdate();
        else if (currentSim && currentSim.updateAndDraw) currentSim.updateAndDraw();
    }

    function startDrag(e) { 
        e.preventDefault(); 
        activeHandle = e.target; 
        activeHandle.classList.add('dragging'); 
        
        const charge = charges.find(c => c.id === activeHandle.id);
        if (charge) { charge.vx = 0; charge.vy = 0; }
        
        if (e.type === 'mousedown') {
            document.addEventListener('mousemove', drag); 
            document.addEventListener('mouseup', stopDrag);
        } else if (e.type === 'touchstart') {
            document.addEventListener('touchmove', drag, { passive: false });
            document.addEventListener('touchend', stopDrag);
        }
    }

    function stopDrag() { 
        if (activeHandle) { 
            const charge = charges.find(c => c.id === activeHandle.id);
            if (charge) { charge.vx = 0; charge.vy = 0; }
            activeHandle.classList.remove('dragging'); 
            activeHandle = null; 
        } 
        document.removeEventListener('mousemove', drag); 
        document.removeEventListener('mouseup', stopDrag); 
        document.removeEventListener('touchmove', drag);
        document.removeEventListener('touchend', stopDrag);
        
        if (currentSim && currentSim.forceUpdate) currentSim.forceUpdate();
        else if (currentSim && currentSim.updateAndDraw) currentSim.updateAndDraw();
    }

    function drag(e) {
        if (!activeHandle) return; 
        e.preventDefault();
        
        const charge = charges.find(c => c.id === activeHandle.id); if (!charge) return;
        
        let clientX, clientY;
        if (e.touches) {
            clientX = e.touches[0].clientX; clientY = e.touches[0].clientY;
        } else {
            clientX = e.clientX; clientY = e.clientY;
        }

        const simRect = simContainer.getBoundingClientRect(); 
        let x = clientX, y = clientY;
        const menuRect = controlsPanel.getBoundingClientRect(); 
        if (x > menuRect.left && x < menuRect.right && y > menuRect.top && y < menuRect.bottom) { 
            const distToLeft = x - menuRect.left; 
            const distToRight = menuRect.right - x; 
            const distToTop = y - menuRect.top; 
            const distToBottom = menuRect.bottom - y; 
            const min_dist = Math.min(distToLeft, distToRight, distToTop, distToBottom); 
            if (min_dist === distToLeft) { x = menuRect.left; } 
            else if (min_dist === distToRight) { x = menuRect.right; } 
            else if (min_dist === distToTop) { y = menuRect.top; } 
            else { y = menuRect.bottom; } 
        }
        
        let relativeX = x - simRect.left; 
        let relativeY = y - simRect.top;
        
        relativeX = Math.max(0, Math.min(relativeX, simRect.width)); 
        relativeY = Math.max(0, Math.min(relativeY, simRect.height));
        
        activeHandle.style.left = `${relativeX}px`; 
        activeHandle.style.top = `${relativeY}px`;
        
        charge.x = parseFloat(pixelToSim(relativeX, simRect.width));
        charge.y = parseFloat(pixelToSimY(relativeY, simRect.height, simRect.width));
        
        charge.elements.xSlider.value = charge.x;
        charge.elements.ySlider.value = charge.y;
        
        updateValueDisplays();
        
        if (currentSim && currentSim.forceUpdate) currentSim.forceUpdate();
        else if (currentSim && currentSim.updateAndDraw) currentSim.updateAndDraw();
    }


    // --- Lógica do Avatar (Compartilhada) ---
    function speakTutorial() {
        if (speechSynthesis.speaking) {
            speechSynthesis.cancel();
            if (playSpeechBtn) { playSpeechBtn.textContent = '▶'; playSpeechBtn.title = 'Ouvir explicação'; }
            
            avatar.classList.remove('talking');
            
            return;
        }
        const steps = explanationContent.querySelectorAll('.flow-step p');
        const textToSpeak = Array.from(steps).map(p => p.innerText).join('. ');
        const utterance = new SpeechSynthesisUtterance(textToSpeak);
        utterance.lang = 'pt-BR';
        utterance.rate = 1.0; 
       const ptBRVoices = voices.filter(v => v.lang === 'pt-BR');
        
        // --- MODIFICADO: Procura por vozes masculinas ---
        // Nomes comuns são 'Daniel', 'Felipe' ou 'Masculino'
        const maleVoice = ptBRVoices.find(v => 
            v.name.includes('Male') || 
            v.name.includes('Masculino') || 
            v.name.includes('Daniel') || 
            v.name.includes('Felipe')
        );
        
        if (maleVoice) {
            utterance.voice = maleVoice; // Prioriza a voz masculina encontrada
        } else if (ptBRVoices.length > 0) {
            utterance.voice = ptBRVoices[0]; // Senão, usa a primeira voz pt-BR disponível
        }
        
        utterance.onboundary = (event) => {
            if (event.name === 'word' && !avatar.classList.contains('talking')) {
                avatar.classList.add('talking');
            }
        };
        utterance.onend = () => {
            avatar.classList.remove('talking');
            if (playSpeechBtn) { playSpeechBtn.textContent = '▶'; playSpeechBtn.title = 'Ouvir explicação'; }
        };
        speechSynthesis.speak(utterance);
        if (playSpeechBtn) { playSpeechBtn.textContent = '■'; playSpeechBtn.title = 'Parar'; }
    }

    function stopSpeaking() {
        speechSynthesis.cancel();
        avatar.classList.remove('talking');
        if (playSpeechBtn) { playSpeechBtn.textContent = '▶'; playSpeechBtn.title = 'Ouvir explicação'; }
    }


    // --- FUNÇÃO CORRIGIDA ---
    // Atualiza o HTML e AVISA O MATHJAX para re-renderizar
    function updateExplanationContent(simId) {
        let content = '';

        switch(simId) {
            case 'E_FIELD':
                content = `
                    <div class="flow-step"><p><strong>Fonte:</strong> As <strong>Cargas Elétricas</strong> (bolas vermelhas + e azuis -) são a fonte de tudo. Você pode arrastá-las ou adicionar mais!</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Potencial (V):</strong> Elas criam um <strong>Potencial Elétrico</strong> no espaço, o mapa de fundo. É uma 'paisagem' de energia: vermelha (alta) perto das positivas e azul (baixa) perto das negativas.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Campo (E):</strong> O <strong>Campo Elétrico</strong> (linhas tracejadas) mostra a direção da força. Ele 'empurra' para longe das cargas positivas e 'puxa' para dentro das negativas.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Simulação:</strong> Ao 'Iniciar Simulação', as cargas se movem! <strong>Opostos se atraem, iguais se repelem.</strong> É a Lei de Coulomb em ação.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p>Fórmulas: $F \\propto \\frac{q_1 q_2}{r^2}$ (Coulomb). Potencial $V \\propto \\frac{q}{r}$.</p></div>
                `;
                break;
            case 'B_FIELD':
                content = `
                    <div class="flow-step"><p><strong>Fonte:</strong> A fonte é uma <strong>Corrente Elétrica (I)</strong>. Imagine um fio passando pela tela. Você controla a direção e a intensidade da corrente.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Símbolos:</strong> O símbolo <strong>•</strong> (ponto) significa que a corrente está <strong>saindo</strong> da tela. O <strong>X</strong> significa que ela está <strong>entrando</strong> na tela.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Campo (B):</strong> Toda corrente gera um <strong>Campo Magnético (B)</strong> circular ao seu redor. As linhas mostram o formato desse campo.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Regra:</strong> Use a <strong>Regra da Mão Direita</strong>! Se seu polegar aponta na direção da corrente (• para fora), seus dedos se curvam na direção do campo.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p>Fórmula: $B \\propto \\frac{I}{r}$ (Biot-Savart). O campo fica mais forte perto do fio e mais fraco longe dele.</p></div>
                `;
                break;
            case 'E_CELL':
                 content = `
                    <div class="flow-step"><p><strong>Fonte:</strong> Temos dois <strong>Elétrodos</strong>: o <strong>Ânodo</strong> (vermelho, +) e o <strong>Cátodo</strong> (azul, -). A bateria desenhada acima aplica a voltagem.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Seu Controle:</strong> O slider de <strong>Diferença de Potencial (V)</strong> é seu controle. Aumentar a voltagem 'carrega' mais os elétrodos.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Campo (E):</strong> A voltagem cria um <strong>Campo Elétrico (E)</strong> na solução, que aponta do polo positivo (vermelho) para o negativo (azul).</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Íons:</strong> A solução contém <strong>Ânions</strong> (vermelhos, -) e <strong>Cátions</strong> (azuis, +). O campo força esses íons a se moverem.</p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p><strong>Reação:</strong> Os Ânions (-) vão para o Ânodo (+). Os Cátions (+) vão para o Cátodo (-). <strong>Mais voltagem = movimento mais rápido!</strong></p></div>
                    <div class="flow-arrow">↓</div>
                    <div class="flow-step"><p>Fórmulas: $F = qE$ (Força no íon). $E \\approx V/d$ (Campo).</p></div>
                `;
                break;
        }
        
        explanationContent.innerHTML = content;

        // --- CORREÇÃO DE TIMING ADICIONADA ---
        // Esta função garante que o MathJax será executado
        // mesmo que tenha demorado para carregar.
        const typesetMath = () => {
            // Verifica se o MathJax e seu objeto 'startup' existem
            if (typeof MathJax !== 'undefined' && MathJax.startup) {
                
                // Usa a 'startup.promise'. Isso garante que o MathJax
                // terminou de carregar e está pronto para receber comandos.
                MathJax.startup.promise.then(() => {
                    // Usa 'typesetPromise' para formatar o conteúdo assincronamente
                    MathJax.typesetPromise([explanationContent]);
                });

            } else {
                // Se o MathJax ou o objeto 'startup' ainda não estiverem prontos, 
                // tenta de novo em 100ms
                setTimeout(typesetMath, 100);
            }
        };
        
        // Inicia a tentativa de formatação
        typesetMath();
        // --- FIM DA CORREÇÃO ---

        if (explanationPanel.classList.contains('visible')) {
            stopSpeaking();
        }
    }


    // --- Gerenciador de Simulação (MODIFICADO) ---
    function switchSimulation(newSimId) {
        if (currentSimId === newSimId) return;

        if (currentSim && currentSim.cleanup) {
            currentSim.cleanup();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        simButtons.forEach(btn => btn.classList.remove('active'));
        simControlPanels.forEach(panel => panel.classList.remove('active'));
        
        const allChargeControlGroups = chargeControlsContainer.querySelectorAll('.charge-control-group');
        allChargeControlGroups.forEach(group => group.remove());
        const allChargeHandles = simContainer.querySelectorAll('.charge-handle');
        allChargeHandles.forEach(handle => handle.remove());
        
        charges = [];
        chargeCounter = 0; 
        
        chargeControlsContainer.style.display = 'block';
        charges.forEach(c => c.elements.handle.style.display = 'block');
        
        currentSimId = newSimId;

        switch(newSimId) {
            case 'E_FIELD':
                currentSim = eFieldSim;
                simBtnE.classList.add('active');
                eFieldControls.classList.add('active');
                createCharge(1.0, -3, 0);
                createCharge(-1.0, 3, 0);
                break;
            case 'B_FIELD':
                currentSim = bFieldSim;
                simBtnB.classList.add('active');
                bFieldControls.classList.add('active');
                createCharge(1.0, -3, 0);
                createCharge(1.0, 3, 0);
                break;
            case 'E_CELL':
                currentSim = eCellSim;
                simBtnCell.classList.add('active');
                eCellControls.classList.add('active');
                chargeControlsContainer.style.display = 'none';
                break;
        }

        updateExplanationContent(newSimId); // Esta função agora também chama o MathJax

        const rect = simContainer.getBoundingClientRect();
        if (canvas.width !== rect.width || canvas.height !== rect.height) {
            canvas.width = rect.width; canvas.height = rect.height;
        }

        currentSim.init(canvas, ctx, charges, simMin, simMax, simContainer);
        
        if (newSimId === 'E_CELL' && currentSim.setDDP) {
            currentSim.setDDP(ddpSlider.value);
        }
        
        syncHandlesToSliders();
        resetTimestamp();
    }

    // --- Loop de Animação Principal ---
    function animationLoop(timestamp) {
        if (!lastTimestamp) lastTimestamp = timestamp;
        let deltaTime = (timestamp - lastTimestamp) / 1000.0;
        lastTimestamp = timestamp;

        if (deltaTime > 0.1) deltaTime = 0.1;
        if (deltaTime <= 0) deltaTime = 1 / 60.0;
        
        if (currentSim) {
            currentSim.loop(deltaTime);
        }
        
        requestAnimationFrame(animationLoop);
    }

    // --- Inicialização e Event Listeners (MODIFICADO) ---

    simBtnE.addEventListener('click', () => switchSimulation('E_FIELD'));
    simBtnB.addEventListener('click', () => switchSimulation('B_FIELD'));
    simBtnCell.addEventListener('click', () => switchSimulation('E_CELL'));
    
    addChargeBtn.addEventListener('click', () => {
        createCharge(1.0, Math.random() * 10 - 5, Math.random() * 10 - 5); 
    });
    addCurrentBtn.addEventListener('click', () => {
        createCharge(1.0, Math.random() * 10 - 5, Math.random() * 10 - 5); 
    });

    toggleGridBtn.addEventListener('click', () => {
        if (currentSimId === 'E_FIELD' && eFieldSim.toggleGrid) {
            eFieldSim.toggleGrid();
        }
    });
    togglePhysicsBtn.addEventListener('click', () => {
        if (currentSimId === 'E_FIELD' && eFieldSim.togglePhysics) {
            eFieldSim.togglePhysics();
        }
    });
    
    ddpSlider.addEventListener('input', () => {
        ddpValue.textContent = parseFloat(ddpSlider.value).toFixed(1);
        if (currentSimId === 'E_CELL' && currentSim.setDDP) {
            currentSim.setDDP(ddpSlider.value);
        }
    });


    toggleExplanationBtn.addEventListener('click', () => {
        const isVisible = explanationPanel.classList.toggle('visible');
        if (!isVisible) stopSpeaking();
    });
    playSpeechBtn.addEventListener('click', speakTutorial);

    window.addEventListener('resize', () => { 
        requestAnimationFrame(() => {
            const rect = simContainer.getBoundingClientRect();
            canvas.width = rect.width; 
            canvas.height = rect.height;
            syncHandlesToSliders();
            if (currentSim && currentSim.forceUpdate) currentSim.forceUpdate();
            else if (currentSim && currentSim.updateAndDraw) currentSim.updateAndDraw();
            else if (currentSim && currentSim.loop) currentSim.loop(0);
        }); 
    });

    // --- Início ---
    setTimeout(() => {
        // Inicia com a simulação de Campo Elétrico por padrão
        switchSimulation('E_FIELD');
        animationLoop();
    }, 50);


}); 
