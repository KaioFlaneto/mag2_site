// =======================================================================
// --- SIMULAÇÃO: CAMPO ELÉTRICO (E_FIELD) ---
// =======================================================================
const eFieldSim = (function() {
    // Referências do escopo principal (serão definidas no app.js)
    let canvas, ctx, charges, simMin, simMax;
    let simContainer; // Para obter dimensões

    // Referências DOM específicas (assumimos que existem no HTML)
    const toggleGridBtn = document.getElementById('toggle-grid-btn');
    const togglePhysicsBtn = document.getElementById('toggle-physics-btn');

    // Estado Específico
    let fieldLinePaths = [];
    let animationOffset = 0;
    let isGridMode = false;
    let gridFieldData = [];
    const potentialCanvas = document.createElement('canvas');
    let potentialCtx;
    let isSimulationRunning = false;
    let fieldUpdateTimer = 0;
    const K_COULOMB = 50;
    const DAMPING = 0.985;
    const FIELD_UPDATE_INTERVAL = 0.033; // ~30fps

    function init(sharedCanvas, sharedCtx, sharedCharges, sharedSimMin, sharedSimMax, sharedSimContainer) {
        canvas = sharedCanvas;
        ctx = sharedCtx;
        charges = sharedCharges; // Recebe o array compartilhado
        simMin = sharedSimMin;
        simMax = sharedSimMax;
        simContainer = sharedSimContainer;

        potentialCtx = potentialCanvas.getContext('2d');
        isGridMode = false;
        isSimulationRunning = false;
        fieldLinePaths = [];
        gridFieldData = [];
        animationOffset = 0;
        fieldUpdateTimer = 0;

        // Resetar botões do UI
        toggleGridBtn.textContent = 'Ativar Modo Grade';
        togglePhysicsBtn.textContent = 'Iniciar Simulação';
        
        // Cargas iniciais são criadas pelo app.js agora
        
        // Força atualização no primeiro frame
        fieldUpdateTimer = FIELD_UPDATE_INTERVAL; 
        console.log("E-Field Initialized");
    }

    function cleanup() {
        fieldLinePaths = [];
        gridFieldData = [];
         // Limpar listeners específicos se houver
        console.log("E-Field Cleaned Up");
    }

    // --- Funções de Cálculo ---
    function getElectricFieldAt(px, py) {
        let Ex = 0, Ey = 0;
        const min_dist_sq = 0.1;
        charges.forEach(charge => {
            const dx = px - charge.x;
            const dy = py - charge.y;
            const dist_sq = dx * dx + dy * dy;
            if (dist_sq > 0) {
                const dist_sq_clamped = Math.max(dist_sq, min_dist_sq);
                const dist_clamped = Math.sqrt(dist_sq_clamped);
                Ex += charge.q * dx / (dist_clamped * dist_clamped * dist_clamped);
                Ey += charge.q * dy / (dist_clamped * dist_clamped * dist_clamped);
            }
        });
        return { Ex, Ey };
    }
    function getPotentialAt(px, py) {
        let potential = 0;
        const min_dist = 0.1;
        charges.forEach(charge => {
            const dx = px - charge.x;
            const dy = py - charge.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            potential += charge.q / Math.max(dist, min_dist);
        });
        return potential;
    }
    function calculateFieldLines() {
        fieldLinePaths = [];
        const linesPerCharge = 10, stepSize = 0.1, maxSteps = 250, stopRadius = 0.5;
        const positiveCharges = charges.filter(c => c.q > 0);
        const negativeCharges = charges.filter(c => c.q < 0);

        positiveCharges.forEach(charge => {
            const numLines = Math.round(linesPerCharge * Math.abs(charge.q));
            for (let i = 0; i < numLines; i++) {
                const path = new Path2D();
                const angle = (i / numLines) * 2 * Math.PI;
                let p_x = charge.x + Math.cos(angle) * 0.1;
                let p_y = charge.y + Math.sin(angle) * 0.1;
                path.moveTo(window.simToPixel(p_x, canvas.width), window.simToPixelY(p_y, canvas.height, canvas.width)); // Usa global
                let lastMag = 0;
                for (let step = 0; step < maxSteps; step++) {
                    const { Ex, Ey } = getElectricFieldAt(p_x, p_y);
                    const mag = Math.sqrt(Ex * Ex + Ey * Ey);
                    if (mag === 0) break;
                    lastMag = mag;
                    p_x += (Ex / mag) * stepSize;
                    p_y += (Ey / mag) * stepSize;
                    const nextPixelX = window.simToPixel(p_x, canvas.width); // Usa global
                    const nextPixelY = window.simToPixelY(p_y, canvas.height, canvas.width); // Usa global
                    path.lineTo(nextPixelX, nextPixelY);
                    if (nextPixelX < 0 || nextPixelX > canvas.width || nextPixelY < 0 || nextPixelY > canvas.height) break;
                    if (negativeCharges.some(nc => (p_x - nc.x)**2 + (p_y - nc.y)**2 < stopRadius**2)) break;
                }
                const hue = 240 - 200 * Math.min(Math.log1p(lastMag) / 4, 1);
                fieldLinePaths.push({ path: path, strokeStyle: `hsla(${hue}, 100%, 60%, 0.7)`, lineWidth: 1.5 });
            }
        });
         negativeCharges.forEach(charge => {
            const totalLinesNeeded = Math.round(linesPerCharge * Math.abs(charge.q));
            for (let i = 0; i < totalLinesNeeded; i++) {
                let endsAtPositive = false;
                const points = [];
                const angle = (i / totalLinesNeeded) * 2 * Math.PI;
                let p_x = charge.x + Math.cos(angle) * 0.1;
                let p_y = charge.y + Math.sin(angle) * 0.1;
                points.push({x: window.simToPixel(p_x, canvas.width), y: window.simToPixelY(p_y, canvas.height, canvas.width)}); // Usa global
                let lastMag = 0;
                for (let step = 0; step < maxSteps; step++) {
                    const { Ex, Ey } = getElectricFieldAt(p_x, p_y);
                    const mag = Math.sqrt(Ex * Ex + Ey * Ey);
                    if (mag === 0) break;
                    lastMag = mag;
                    p_x -= (Ex / mag) * stepSize;
                    p_y -= (Ey / mag) * stepSize;
                    const nextPixelX = window.simToPixel(p_x, canvas.width); // Usa global
                    const nextPixelY = window.simToPixelY(p_y, canvas.height, canvas.width); // Usa global
                    points.push({x: nextPixelX, y: nextPixelY});
                    if (nextPixelX < 0 || nextPixelX > canvas.width || nextPixelY < 0 || nextPixelY > canvas.height) break;
                    if (positiveCharges.some(pc => (p_x - pc.x)**2 + (p_y - pc.y)**2 < stopRadius**2)) {
                        endsAtPositive = true;
                        break;
                    }
                }
                if (!endsAtPositive) {
                    points.reverse();
                    const path = new Path2D();
                    if (points.length > 0) {
                        path.moveTo(points[0].x, points[0].y);
                        for(let k = 1; k < points.length; k++) path.lineTo(points[k].x, points[k].y);
                    }
                    const hue = 240 - 200 * Math.min(Math.log1p(lastMag) / 4, 1);
                    fieldLinePaths.push({ path, strokeStyle: `hsla(${hue}, 100%, 60%, 0.7)`, lineWidth: 1.5 });
                }
            }
        });
    }
    function calculatePotentialMap() {
        const resolution = 80; // Resolução aumentada de volta
        const rect = simContainer.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const aspectRatio = rect.height / rect.width;
        potentialCanvas.width = resolution;
        potentialCanvas.height = Math.round(resolution * aspectRatio);
        const potentialData = [];
        let maxAbsPotential = 0;
        for (let y = 0; y < potentialCanvas.height; y++) {
            for (let x = 0; x < potentialCanvas.width; x++) {
                const simX = window.pixelToSim(x * (rect.width / resolution), rect.width); // Usa global
                const simY = window.pixelToSimY(y * (rect.height / Math.round(resolution * aspectRatio)), rect.height, rect.width); // Usa global
                const potential = getPotentialAt(parseFloat(simX), parseFloat(simY));
                potentialData.push(potential);
                if (Math.abs(potential) > maxAbsPotential) maxAbsPotential = Math.abs(potential);
            }
        }
        const imageData = potentialCtx.createImageData(potentialCanvas.width, potentialCanvas.height);
        for (let i = 0; i < potentialData.length; i++) {
            const potential = potentialData[i];
            const normalizedPotential = maxAbsPotential > 0 ? potential / maxAbsPotential : 0;
            let r = 26, g = 32, b = 44;
            const intensity = Math.min(Math.abs(normalizedPotential) * 0.9, 0.7);
            if (normalizedPotential > 0) {
                r = 245 * intensity + r; g = 101 * intensity + g; b = 101 * intensity + b;
            } else {
                r = 66 * intensity + r; g = 153 * intensity + g; b = 225 * intensity + b;
            }
            const pixelIndex = i * 4;
            imageData.data[pixelIndex] = r; imageData.data[pixelIndex + 1] = g; imageData.data[pixelIndex + 2] = b; imageData.data[pixelIndex + 3] = 255;
        }
        potentialCtx.putImageData(imageData, 0, 0);
    }
    function calculateGridField() {
        gridFieldData = [];
        const num_pontos_x = 40;
        const rect = simContainer.getBoundingClientRect();
        if (rect.width === 0) return;
        const proporcao = rect.height / rect.width;
        const num_pontos_y = Math.floor(num_pontos_x * proporcao);
        const y_range_sim = (simMax - simMin) * proporcao;
        for (let i = 0; i < num_pontos_y; i++) {
            const py = (i / (num_pontos_y - 1)) * y_range_sim - y_range_sim / 2;
            for (let j = 0; j < num_pontos_x; j++) {
                const px = (j / (num_pontos_x - 1)) * (simMax - simMin) + simMin;
                const { Ex, Ey } = getElectricFieldAt(px, py);
                const mag = Math.sqrt(Ex * Ex + Ey * Ey);
                if (mag > 0) gridFieldData.push({ x: px, y: py, Ex: Ex / mag, Ey: Ey / mag, mag: mag });
            }
        }
    }
     function updateAndDraw() { // Usado internamente pelo loop timer
        calculatePotentialMap();
        if (isGridMode) {
            calculateGridField();
        } else {
            calculateFieldLines();
        }
    }

    // --- Funções de Física ---
    function updatePhysics(deltaTime) {
        if (deltaTime <= 0) return;
        const rect = simContainer.getBoundingClientRect();
        if (rect.width === 0) return;
        const simRangeX = simMax - simMin;
        const simRangeY = simRangeX * (rect.height / rect.width);
        const simMinY = -simRangeY / 2;
        const simMaxY = simRangeY / 2;
        const min_dist_sq = 0.5 * 0.5;
        const forces = charges.map(() => ({ fx: 0, fy: 0 }));

        for (let i = 0; i < charges.length; i++) {
            for (let j = i + 1; j < charges.length; j++) {
                const chargeA = charges[i]; const chargeB = charges[j];
                const dx = chargeA.x - chargeB.x; const dy = chargeA.y - chargeB.y;
                let dist_sq = dx * dx + dy * dy;
                if (dist_sq < min_dist_sq) dist_sq = min_dist_sq;
                const dist = Math.sqrt(dist_sq);
                const force = K_COULOMB * (chargeA.q * chargeB.q) / dist_sq;
                const fx = (force * dx / dist); const fy = (force * dy / dist);
                forces[i].fx += fx; forces[i].fy += fy;
                forces[j].fx -= fx; forces[j].fy -= fy;
            }
        }
        charges.forEach((charge, i) => {
            if (charge.elements.handle === window.globalActiveHandle) { // Usa global
                charge.vx = 0; charge.vy = 0; return;
            }
            const ax = forces[i].fx; const ay = forces[i].fy;
            charge.vx += ax * deltaTime; charge.vy += ay * deltaTime;
            charge.vx *= DAMPING; charge.vy *= DAMPING;
            charge.x += charge.vx * deltaTime; charge.y += charge.vy * deltaTime;
            if (charge.x < simMin) { charge.x = simMin; charge.vx *= -0.5; }
            if (charge.x > simMax) { charge.x = simMax; charge.vx *= -0.5; }
            if (charge.y < simMinY) { charge.y = simMinY; charge.vy *= -0.5; }
            if (charge.y > simMaxY) { charge.y = simMaxY; charge.vy *= -0.5; }
        });
        window.syncHandlesToSliders(); // Usa global
        window.updateValueDisplays('E_FIELD'); // Usa global
    }

    // --- Funções de Desenho ---
    function draw() {
         if (!canvas || !ctx) return; 
        ctx.clearRect(0, 0, canvas.width, canvas.height); 
        ctx.drawImage(potentialCanvas, 0, 0, canvas.width, canvas.height);
        if (isGridMode) {
            gridFieldData.forEach(p => { 
                 window.drawArrow(window.simToPixel(p.x, canvas.width), window.simToPixelY(p.y, canvas.height, canvas.width), p.Ex, p.Ey, p.mag); // Usa globais
            });
        } else {
            ctx.setLineDash([10, 15]);
            ctx.lineDashOffset = -animationOffset;
            fieldLinePaths.forEach(line => {
                ctx.strokeStyle = line.strokeStyle;
                ctx.lineWidth = line.lineWidth;
                ctx.stroke(line.path);
            });
            ctx.setLineDash([]);
        }
        charges.forEach(c => { 
            const px = window.simToPixel(c.x, canvas.width); // Usa global
            const py = window.simToPixelY(c.y, canvas.height, canvas.width); // Usa global
            ctx.beginPath(); 
            ctx.arc(px, py, 10, 0, 2 * Math.PI); 
            ctx.fillStyle = c.q > 0 ? '#F56565' : '#4299E1'; 
            ctx.fill(); 
            ctx.strokeStyle = '#1A202C'; 
            ctx.lineWidth = 2; 
            ctx.stroke(); 
        });
    }
    
    // --- Loop Principal ---
    function loop(deltaTime) {
         if (isSimulationRunning) {
            fieldUpdateTimer += deltaTime;
            updatePhysics(deltaTime);
            animationOffset += 30 * deltaTime;
        }
        // Atualiza campo mesmo se pausado (para interatividade do drag)
        if (fieldUpdateTimer >= FIELD_UPDATE_INTERVAL) {
            updateAndDraw(); // Chama a função interna
            fieldUpdateTimer = 0;
        }
        draw();
    }
    
    // --- Funções de Controle (chamadas pelo app.js) ---
    function toggleGrid() {
        isGridMode = !isGridMode;
        toggleGridBtn.textContent = isGridMode ? 'Desativar Modo Grade' : 'Ativar Modo Grade';
        fieldUpdateTimer = FIELD_UPDATE_INTERVAL; // Força atualização
    }
    
    function togglePhysics() {
        isSimulationRunning = !isSimulationRunning;
        togglePhysicsBtn.textContent = isSimulationRunning ? 'Pausar Simulação' : 'Iniciar Simulação';
        if (!isSimulationRunning) {
            charges.forEach(c => { c.vx = 0; c.vy = 0; });
        }
    }
    
    function forceUpdate() {
        fieldUpdateTimer = FIELD_UPDATE_INTERVAL;
    }

    // Expõe as funções públicas necessárias pelo app.js
    return {
        init: init,
        loop: loop,
        cleanup: cleanup,
        toggleGrid: toggleGrid,
        togglePhysics: togglePhysics,
        forceUpdate: forceUpdate 
    };
})();