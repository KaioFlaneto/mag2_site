// =======================================================================
// --- SIMULAÇÃO: ELETRÓLISE (E_CELL) --- (Nome modificado)
// =======================================================================
const eCellSim = (function() {
    // Referências
    let canvas, ctx, simMin, simMax, simContainer;
    // REMOVIDO: toggleIonsBtn

    // Constantes
    // --- MODIFICADO: Altura da placa diminuída de 14 para 12 ---
    const PLATE_HEIGHT_SIM = 12, PLATE_WIDTH_SIM = 0.8, NUM_POINTS_PER_PLATE = 25;
    const ION_SPEED = 7; // Velocidade base, a velocidade real escalará com o E-field
    
    // --- MODIFICADO: Tornando variáveis de estado ---
    let maxIons = 250;
    let currentSpawnInterval = 0.05;

    // Estado
    let electrodes = [], plateCharges = [], fieldLinePaths = [], ions = [], effects = [];
    // REMOVIDO: isIonFlowing
    let spawnTimer = 0, animationOffset = 0;
    let potentialDifference = 5.0; // Estado para DDP

    const potentialCanvas = document.createElement('canvas');
    const potentialCtx = potentialCanvas.getContext('2d');

    function init(sharedCanvas, sharedCtx, sharedCharges, sharedSimMin, sharedSimMax, sharedSimContainer) {
        canvas = sharedCanvas; ctx = sharedCtx; simMin = sharedSimMin; simMax = sharedSimMax; simContainer = sharedSimContainer;
        // REMOVIDO: toggleIonsBtn
        
        cleanup();
        // REMOVIDO: toggleIonsBtn.textContent

        // --- MODIFICADO: Posição X dos eletrodos alterada de -7/7 para -5/5 ---
        electrodes.push({ id: 'anode', q: potentialDifference / 2, x: -5.0, y: 0.0 });
        electrodes.push({ id: 'cathode', q: -potentialDifference / 2, x: 5.0, y: 0.0 });
        
        generatePlateCharges();
        calculatePotentialMap();
        calculateFieldLines();
        draw();
        console.log("E-Cell Initialized");
    }

    function cleanup() {
        fieldLinePaths = []; ions = []; plateCharges = []; electrodes = []; effects = [];
        // REMOVIDO: isIonFlowing = false;
        spawnTimer = 0; animationOffset = 0;
        potentialDifference = 5.0; // Reseta DDP padrão
        console.log("E-Cell Cleaned Up");
    }

    function generatePlateCharges() {
        plateCharges = [];
        electrodes.forEach(electrode => {
            const qPerPoint = electrode.q / NUM_POINTS_PER_PLATE;
            const y_start = electrode.y - (PLATE_HEIGHT_SIM / 2);
            for (let i = 0; i < NUM_POINTS_PER_PLATE; i++) {
                const y = y_start + (i / (NUM_POINTS_PER_PLATE - 1)) * PLATE_HEIGHT_SIM;
                plateCharges.push({ x: electrode.x, y: y, q: qPerPoint });
            }
        });
    }

    function getElectricFieldAt(px, py) {
        let Ex = 0, Ey = 0;
        const min_dist_sq = 0.1;
        plateCharges.forEach(charge => {
            const dx = px - charge.x, dy = py - charge.y;
            const dist_sq = Math.max(dx * dx + dy * dy, min_dist_sq);
            const dist = Math.sqrt(dist_sq);
            Ex += charge.q * dx / (dist * dist * dist);
            Ey += charge.q * dy / (dist * dist * dist);
        });
        return { Ex, Ey };
    }

    function getPotentialAt(px, py) {
        let potential = 0;
        const min_dist = 0.1;
        plateCharges.forEach(charge => {
            const dx = px - charge.x, dy = py - charge.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            potential += charge.q / Math.max(dist, min_dist);
        });
        return potential;
    }

    function calculateFieldLines() {
        fieldLinePaths = [];
        const positivePlatePoints = plateCharges.filter(c => c.q > 0);
        const negativeElectrode = electrodes.find(c => c.q < 0);
        if (!negativeElectrode) return;

        for (let i = 0; i < positivePlatePoints.length; i += 2) {
            const point = positivePlatePoints[i];
            const path = new Path2D();
            let p_x = point.x + PLATE_WIDTH_SIM, p_y = point.y;
            path.moveTo(window.simToPixel(p_x, canvas.width), window.simToPixelY(p_y, canvas.height, canvas.width));
            
            for (let step = 0; step < 200; step++) {
                const { Ex, Ey } = getElectricFieldAt(p_x, p_y);
                const mag = Math.sqrt(Ex * Ex + Ey * Ey);
                if (mag === 0) break;
                p_x += (Ex / mag) * 0.2; p_y += (Ey / mag) * 0.2;
                path.lineTo(window.simToPixel(p_x, canvas.width), window.simToPixelY(p_y, canvas.height, canvas.width));
                if (p_x > canvas.width || p_x < 0 || p_y > simMax || p_y < simMin) break;
                if (Math.abs(p_x - negativeElectrode.x) < PLATE_WIDTH_SIM && Math.abs(p_y - negativeElectrode.y) < PLATE_HEIGHT_SIM / 2) break;
            }
            fieldLinePaths.push({ path: path, strokeStyle: `hsla(210, 100%, 70%, 0.7)` });
        }
    }

    function calculatePotentialMap() {
        const resolution = 80;
        const rect = simContainer.getBoundingClientRect();
        if (rect.width === 0) return;
        const aspectRatio = rect.height / rect.width;
        potentialCanvas.width = resolution;
        potentialCanvas.height = Math.round(resolution * aspectRatio);
        const potentialData = new Float32Array(resolution * Math.round(resolution * aspectRatio));
        let maxAbsPotential = 0;
        for (let y = 0; y < potentialCanvas.height; y++) {
            for (let x = 0; x < potentialCanvas.width; x++) {
                const simX = window.pixelToSim(x * (rect.width / resolution), rect.width);
                const simY = window.pixelToSimY(y * (rect.height / potentialCanvas.height), rect.height, rect.width);
                const potential = getPotentialAt(parseFloat(simX), parseFloat(simY));
                potentialData[y * resolution + x] = potential;
                if (Math.abs(potential) > maxAbsPotential) maxAbsPotential = Math.abs(potential);
            }
        }
        const imageData = potentialCtx.createImageData(potentialCanvas.width, potentialCanvas.height);
        for (let i = 0; i < potentialData.length; i++) {
            const normPotential = maxAbsPotential > 0 ? potentialData[i] / maxAbsPotential : 0;
            let r = 26, g = 32, b = 44;
            const intensity = Math.min(Math.abs(normPotential), 1.0) * 0.8;
            if (normPotential > 0) { r = 245 * intensity + r; g = 101 * intensity + g; b = 101 * intensity + b; }
            else { r = 66 * intensity + r; g = 153 * intensity + g; b = 225 * intensity + b; }
            imageData.data[i * 4] = r; imageData.data[i * 4 + 1] = g; imageData.data[i * 4 + 2] = b; imageData.data[i * 4 + 3] = 255;
        }
        potentialCtx.putImageData(imageData, 0, 0);
    }

    function addEffect(x, y, color) {
        effects.push({ x, y, radius: 2, alpha: 1, color });
    }

    function spawnIons() {
        if (potentialDifference <= 0.1) {
            ions = []; // Limpa os íons se DDP for zero
            effects = [];
            return;
        }
        if (ions.length >= maxIons) return;

        // --- MODIFICADO: Área de spawn ajustada para a nova posição dos eletrodos ---
        const spawnWidth = 8; // (Era 12)
        // Spawn Cation (blue, +)
        const x_cation = (Math.random() * spawnWidth) - (spawnWidth / 2);
        const y_cation = (Math.random() * PLATE_HEIGHT_SIM * 0.9) - (PLATE_HEIGHT_SIM * 0.45);
        ions.push({ x: x_cation, y: y_cation, type: 1, color: '#4299E1' });
        
        // Spawn Anion (red, -)
        const x_anion = (Math.random() * spawnWidth) - (spawnWidth / 2);
        const y_anion = (Math.random() * PLATE_HEIGHT_SIM * 0.9) - (PLATE_HEIGHT_SIM * 0.45);
        ions.push({ x: x_anion, y: y_anion, type: -1, color: '#F56565' });
    }

    function updateIons(deltaTime) {
        const simRangeX = simMax - simMin;
        const simRangeY = simRangeX * (canvas.height / canvas.width);
        const cathode = electrodes.find(e => e.q < 0);
        const anode = electrodes.find(e => e.q > 0);

        for (let i = ions.length - 1; i >= 0; i--) {
            const ion = ions[i];
            const { Ex, Ey } = getElectricFieldAt(ion.x, ion.y);
            const mag = Math.sqrt(Ex * Ex + Ey * Ey);
            if (mag === 0) { ions.splice(i, 1); continue; }

            ion.x += (Ex / mag) * ION_SPEED * ion.type * deltaTime;
            ion.y += (Ey / mag) * ION_SPEED * ion.type * deltaTime;

            const hitCathode = ion.type === 1 && cathode && Math.abs(ion.x - cathode.x) < PLATE_WIDTH_SIM && Math.abs(ion.y - cathode.y) < PLATE_HEIGHT_SIM / 2;
            const hitAnode = ion.type === -1 && anode && Math.abs(ion.x - anode.x) < PLATE_WIDTH_SIM && Math.abs(ion.y - anode.y) < PLATE_HEIGHT_SIM / 2;
            
            const outOfBounds = ion.y > simRangeY/2 || ion.y < -simRangeY/2 || ion.x > simMax || ion.x < simMin;

            if (hitCathode || hitAnode || outOfBounds) {
                if (hitCathode || hitAnode) addEffect(ion.x, ion.y, ion.color);
                ions.splice(i, 1);
            }
        }
    }

    function updateEffects(deltaTime) {
        for (let i = effects.length - 1; i >= 0; i--) {
            const effect = effects[i];
            effect.radius += 25 * deltaTime;
            effect.alpha -= 2.5 * deltaTime;
            if (effect.alpha <= 0) effects.splice(i, 1);
        }
    }

    function draw() {
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(potentialCanvas, 0, 0, canvas.width, canvas.height);
        
        ctx.setLineDash([8, 12]);
        ctx.lineDashOffset = -animationOffset;
        fieldLinePaths.forEach(line => {
            ctx.strokeStyle = line.strokeStyle;
            ctx.lineWidth = 1.5;
            ctx.stroke(line.path);
        });
        ctx.setLineDash([]);
        
        electrodes.forEach(c => {
            const x_pix = window.simToPixel(c.x - PLATE_WIDTH_SIM / 2, canvas.width);
            const y_pix = window.simToPixelY(c.y + PLATE_HEIGHT_SIM / 2, canvas.height, canvas.width);
            const width_pix = (PLATE_WIDTH_SIM / (simMax - simMin)) * canvas.width;
            const height_pix = (PLATE_HEIGHT_SIM / ((simMax - simMin) * (canvas.height/canvas.width))) * canvas.height;
            ctx.fillStyle = c.q > 0 ? 'var(--positive-charge)' : 'var(--negative-charge)';
            ctx.fillRect(x_pix, y_pix, width_pix, height_pix);
            ctx.strokeStyle = '#1A202C';
            ctx.lineWidth = 2;
            ctx.strokeRect(x_pix, y_pix, width_pix, height_pix);
        });

        // --- ADICIONADO: Desenhar a bateria e os fios ---
        const anode = electrodes.find(e => e.q > 0);
        const cathode = electrodes.find(e => e.q < 0);

        if (anode && cathode && potentialDifference > 0.1) { // Só desenha se a DDP estiver ligada
            // Coordenadas do topo central dos eletrodos
            const anode_x_pix = window.simToPixel(anode.x, canvas.width);
            const anode_y_pix = window.simToPixelY(anode.y + PLATE_HEIGHT_SIM / 2, canvas.height, canvas.width);
            
            const cathode_x_pix = window.simToPixel(cathode.x, canvas.width);
            const cathode_y_pix = window.simToPixelY(cathode.y + PLATE_HEIGHT_SIM / 2, canvas.height, canvas.width);

            // Propriedades da bateria
            const battery_y_pos = Math.min(anode_y_pix, cathode_y_pix) - 40; // 40px acima dos eletrodos
            const battery_width = 30;
            const battery_height = 18;
            const battery_center_x = (anode_x_pix + cathode_x_pix) / 2;
            
            ctx.strokeStyle = '#AAAAAA'; // Cor cinza para os fios
            ctx.lineWidth = 2.5;
            ctx.beginPath();

            // Fio do Ânodo (Positivo) para a Bateria
            ctx.moveTo(anode_x_pix, anode_y_pix);
            ctx.lineTo(anode_x_pix, battery_y_pos);
            ctx.lineTo(battery_center_x - battery_width / 2, battery_y_pos);
            
            // Fio do Cátodo (Negativo) para a Bateria
            ctx.moveTo(cathode_x_pix, cathode_y_pix);
            ctx.lineTo(cathode_x_pix, battery_y_pos);
            ctx.lineTo(battery_center_x + battery_width / 2, battery_y_pos);
            ctx.stroke();

            // Desenhar Símbolo da Bateria
            // Lado Positivo (linha longa) - conectado ao Ânodo
            ctx.beginPath();
            ctx.moveTo(battery_center_x - battery_width / 2 + 8, battery_y_pos - battery_height / 2);
            ctx.lineTo(battery_center_x - battery_width / 2 + 8, battery_y_pos + battery_height / 2);
            ctx.strokeStyle = 'var(--positive-charge)'; // Vermelho
            ctx.lineWidth = 4;
            ctx.stroke();
            
            // Lado Negativo (linha curta) - conectado ao Cátodo
            ctx.beginPath();
            ctx.moveTo(battery_center_x + battery_width / 2 - 8, battery_y_pos - (battery_height / 2) + 4);
            ctx.lineTo(battery_center_x + battery_width / 2 - 8, battery_y_pos + (battery_height / 2) - 4);
            ctx.strokeStyle = 'var(--negative-charge)'; // Azul
            ctx.lineWidth = 4;
            ctx.stroke();

            // Desenhar Sinais "+" e "-"
            ctx.fillStyle = 'white';
            ctx.font = 'bold 16px Poppins';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            // Sinal (+) perto do fio do ânodo
            ctx.fillText('+', battery_center_x - battery_width / 2 - 10, battery_y_pos);
            // Sinal (-) perto do fio do cátodo
            ctx.fillText('—', battery_center_x + battery_width / 2 + 10, battery_y_pos); // Usando — (em dash) para melhor visualização
        }
        // --- FIM DA SEÇÃO ADICIONADA ---


        ions.forEach(ion => {
            const px = window.simToPixel(ion.x, canvas.width);
            const py = window.simToPixelY(ion.y, canvas.height, canvas.width);
            ctx.beginPath();
            ctx.arc(px, py, 3.5, 0, 2 * Math.PI);
            ctx.fillStyle = ion.color;
            ctx.fill();
        });

        effects.forEach(effect => {
            const px = window.simToPixel(effect.x, canvas.width);
            const py = window.simToPixelY(effect.y, canvas.height, canvas.width);
            ctx.beginPath();
            ctx.arc(px, py, effect.radius, 0, 2 * Math.PI);
            ctx.fillStyle = `rgba(255, 255, 255, ${effect.alpha})`;
            ctx.fill();
        });
    }

    // --- MODIFICADO: Loop principal ---
    function loop(deltaTime) {
        // Remove 'if (isIonFlowing)'
        animationOffset += 30 * deltaTime;
        spawnTimer += deltaTime;
        
        // Controlar spawn e max ions baseado na DDP
        if (potentialDifference <= 0.1) {
            currentSpawnInterval = 999; // Para de spawnar
            maxIons = 0;
            if (ions.length > 0) ions = []; // Limpa imediatamente
            if (effects.length > 0) effects = [];
        } else {
            // DDP mais alta = mais íons, spawn mais rápido
            maxIons = 50 + potentialDifference * 20; // Limite dinâmico de íons
            currentSpawnInterval = 0.1 / Math.max(0.1, potentialDifference / 2); // Intervalo de spawn dinâmico
        }

        if (spawnTimer >= currentSpawnInterval) { 
            spawnIons(); 
            spawnTimer = 0; 
        }
        updateIons(deltaTime);

        updateEffects(deltaTime);
        draw();
    }
    
    // REMOVIDA: toggleIonFlow()
    
    // --- ADICIONADO: Função para definir a DDP ---
    function setDDP(newDDP) {
        potentialDifference = parseFloat(newDDP);
        
        const anode = electrodes.find(e => e.id === 'anode');
        const cathode = electrodes.find(e => e.id === 'cathode');
        
        if (anode) anode.q = potentialDifference / 2;
        if (cathode) cathode.q = -potentialDifference / 2;

        // Recalcular tudo que depende de 'q'
        generatePlateCharges();
        calculatePotentialMap();
        calculateFieldLines();
    }
    
    function forceUpdate() {
        // Esta função é chamada no resize, recalcula mapas e linhas
        generatePlateCharges(); // Adicionado para garantir que as cargas de placa estejam corretas
        calculatePotentialMap();
        calculateFieldLines();
        draw();
    }

    // --- MODIFICADO: Exportações ---
    return {
        init: init,
        loop: loop,
        cleanup: cleanup,
        setDDP: setDDP, // ADICIONADO
        // REMOVIDO: toggleIonFlow
        forceUpdate: forceUpdate 
    };
})();