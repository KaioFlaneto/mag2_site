// =======================================================================
// --- SIMULAÇÃO: CAMPO MAGNÉTICO (B_FIELD) ---
// =======================================================================
const bFieldSim = (function() {
    // Referências
    let canvas, ctx, charges, simMin, simMax;

    /**
     * Inicializa a simulação de campo magnético.
     */
    function init(sharedCanvas, sharedCtx, sharedCharges, sharedSimMin, sharedSimMax) {
        canvas = sharedCanvas;
        ctx = sharedCtx;
        charges = sharedCharges; // Recebe o array compartilhado de "cargas" (correntes)
        simMin = sharedSimMin;
        simMax = sharedSimMax;
        
        console.log("B-Field Initialized with currents:", charges);
        updateAndDraw(); // Realiza o desenho inicial
    }

    /**
     * Limpa os recursos da simulação ao trocar de modo.
     */
    function cleanup() {
        console.log("B-Field Cleaned Up");
    }

    /**
     * Calcula o vetor do campo magnético (Bx, By) em um ponto do espaço (px, py).
     */
    function getMagneticFieldAt(px, py) {
        let Bx = 0, By = 0;
        const B_CONSTANT = 4; 
        const min_dist_sq = 0.25; 

        charges.forEach(current => {
            const dx = px - current.x;
            const dy = py - current.y;
            const dist_sq = dx * dx + dy * dy;

            if (dist_sq < min_dist_sq) {
                const dist = Math.sqrt(dist_sq);
                const max_dist = Math.sqrt(min_dist_sq);
                const field_ratio = dist / max_dist;
                Bx -= (B_CONSTANT * current.q * dy / min_dist_sq) * field_ratio;
                By += (B_CONSTANT * current.q * dx / min_dist_sq) * field_ratio;
            } else {
                Bx -= (B_CONSTANT * current.q * dy) / dist_sq;
                By += (B_CONSTANT * current.q * dx) / dist_sq;
            }
        });
        return { Bx, By };
    }

    /**
     * Desenha uma única linha de campo a partir de um ponto inicial.
     */
    function drawFieldLine(startX, startY, lineAlpha) {
        const numSteps = 220;    
        const stepLength = 0.1;

        let currentX = startX;
        let currentY = startY;

        for (let i = 0; i < numSteps; i++) {
            const { Bx, By } = getMagneticFieldAt(currentX, currentY);
            const mag = Math.sqrt(Bx * Bx + By * By);

            if (mag < 0.01) break; 

            const dirX = Bx / mag;
            const dirY = By / mag;

            const nextX = currentX + dirX * stepLength;
            const nextY = currentY + dirY * stepLength;
            
            let tooClose = charges.some(c => (nextX - c.x)**2 + (nextY - c.y)**2 < 0.15);
            if (tooClose) break;

            // Efeito cometa: desenha cada segmento com um alfa decrescente
            const segmentAlpha = lineAlpha * (1 - (i / numSteps));

            ctx.beginPath();
            ctx.moveTo(simToPixel(currentX, canvas.width), simToPixelY(currentY, canvas.height, canvas.width));
            ctx.lineTo(simToPixel(nextX, canvas.width), simToPixelY(nextY, canvas.height, canvas.width));
            ctx.strokeStyle = `rgba(255, 255, 255, ${segmentAlpha})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();

            currentX = nextX;
            currentY = nextY;
        }
    }

    /**
     * Função principal de desenho.
     */
    function draw() {
        if (!canvas || !ctx) return;

        ctx.fillStyle = '#1A202C';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        charges.forEach(c => {
            // Densidade de linhas dinâmica baseada na magnitude da corrente
            const numLines = Math.max(8, Math.min(24, Math.round(12 + Math.abs(c.q) * 3)));
            const radius = 0.6;
            
            // Opacidade da linha baseada na magnitude da corrente
            const lineAlpha = Math.max(0.3, Math.min(0.8, 0.4 + Math.abs(c.q) * 0.1));

            for (let i = 0; i < numLines; i++) {
                const angle = (i / numLines) * 2 * Math.PI;
                const startX = c.x + radius * Math.cos(angle);
                const startY = c.y + radius * Math.sin(angle);
                drawFieldLine(startX, startY, lineAlpha);
            }
        });

        charges.forEach(c => {
            const px = simToPixel(c.x, canvas.width);
            const py = simToPixelY(c.y, canvas.height, canvas.width);
            
            ctx.beginPath();
            ctx.arc(px, py, 12, 0, 2 * Math.PI);
            ctx.fillStyle = '#1A202C';
            ctx.fill();
            
            ctx.beginPath();
            ctx.arc(px, py, 12, 0, 2 * Math.PI);
            ctx.strokeStyle = c.q > 0 ? '#F56565' : '#4299E1';
            ctx.lineWidth = 2.5;
            ctx.stroke();

            ctx.fillStyle = 'white';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            if (c.q > 0) {
                ctx.beginPath();
                ctx.arc(px, py, 4, 0, 2 * Math.PI);
                ctx.fill();
            } else {
                ctx.beginPath();
                ctx.moveTo(px - 5, py - 5);
                ctx.lineTo(px + 5, py + 5);
                ctx.moveTo(px + 5, py - 5);
                ctx.lineTo(px - 5, py + 5);
                ctx.strokeStyle = 'white';
                ctx.lineWidth = 2;
                ctx.stroke();
            }
        });
    }

    function updateAndDraw() {
        draw();
    }

    function loop() {}

    return {
        init: init,
        loop: loop,
        cleanup: cleanup,
        updateAndDraw: updateAndDraw,
        forceUpdate: updateAndDraw
    };
})();