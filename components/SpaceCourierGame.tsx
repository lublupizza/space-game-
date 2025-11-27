import React, { useRef, useEffect, useState, useCallback } from 'react';
import { GameProps } from '../types';
import { useResponsiveGameViewport } from '../hooks/useResponsiveGameViewport';
import { Play, RotateCcw, Trophy, Shield, Rocket } from 'lucide-react';

// --- Configuration Constants ---
const PHYSICS = {
  GRAVITY: 0.4,
  JUMP_FORCE: -10.5,
  MOVE_SPEED: 6,
  BOOST_JUMP_FORCE: -20,
  JETPACK_FORCE: -12,
};

const GAME_CONFIG = {
  PLATFORM_GAP_MIN: 60,
  PLATFORM_GAP_MAX: 100,
  PLATFORM_WIDTH: 110, // Increased from 70
  PLATFORM_HEIGHT: 22, // Increased from 15
  PLANE_SPAWN_CHANCE: 0.003,
  METEOR_SPAWN_CHANCE: 0.01,
  UFO_SPAWN_CHANCE: 0.005,
};

// --- Helper Types ---
interface Entity {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Player extends Entity {
  vx: number;
  vy: number;
  facingRight: boolean;
  state: 'idle' | 'jump' | 'fall';
  hasShield: boolean;
  jetpackTime: number; // Frames remaining
}

interface Platform extends Entity {
  type: 'ground' | 'normal' | 'moving' | 'fragile' | 'boost';
  visited: boolean;
  vx?: number;
}

interface Item extends Entity {
  type: 'jetpack' | 'shield';
  taken: boolean;
  baseY: number; // For floating animation
}

interface Enemy extends Entity {
  type: 'ufo' | 'meteor';
  vx: number;
  vy: number;
  dead: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

interface Plane {
  x: number;
  y: number;
  active: boolean;
  direction: -1 | 1;
}

interface Star {
  x: number;
  y: number;
  size: number;
  alpha: number;
  layer: number;
}

const SpaceCourierGame: React.FC<GameProps> = ({ onScoreUpdate, onGameOver, language = 'en' }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dimensions = useResponsiveGameViewport(containerRef);

  // Game State Refs
  const gameStateRef = useRef<'START' | 'PLAYING' | 'GAME_OVER'>('START');
  const scoreRef = useRef(0);
  const maxAltitudeRef = useRef(0); 
  
  // Entities
  const playerRef = useRef<Player>({ 
    x: 0, y: 0, width: 40, height: 60, vx: 0, vy: 0, 
    facingRight: true, state: 'idle', hasShield: false, jetpackTime: 0 
  });
  
  const platformsRef = useRef<Platform[]>([]);
  const itemsRef = useRef<Item[]>([]);
  const enemiesRef = useRef<Enemy[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const starsRef = useRef<Star[]>([]);
  const planeRef = useRef<Plane>({ x: 0, y: 0, active: false, direction: 1 });
  const keysRef = useRef<{ [key: string]: boolean }>({});

  // React State
  const [uiState, setUiState] = useState<'START' | 'PLAYING' | 'GAME_OVER'>('START');
  const [finalScore, setFinalScore] = useState(0);

  // --- Translation ---
  const t = {
    start: language === 'ru' ? 'ИГРАТЬ' : 'PLAY',
    restart: language === 'ru' ? 'ЕЩЁ РАЗ' : 'RESTART',
    title: language === 'ru' ? 'Космический Курьер' : 'Space Courier',
    subtitle: language === 'ru' ? 'С Земли до звёзд!' : 'From Earth to the Stars!',
    score: language === 'ru' ? 'Высота' : 'Height',
    gameOver: language === 'ru' ? 'УПАЛ!' : 'GAME OVER',
    bannerText: 'ЛюблюPizza',
  };

  // --- Helper Functions ---

  const drawRoundedRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };

  const drawLogo = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => {
    ctx.fillStyle = '#FFFFFF';
    const r = size * 0.2;
    drawRoundedRect(ctx, x, y, size, size, r);

    const heartSize = size * 0.6;
    const hx = x + (size - heartSize) / 2;
    const hy = y + (size - heartSize) / 2 + (heartSize * 0.1); 
    
    ctx.fillStyle = '#FF0000';
    ctx.beginPath();
    const topCurveHeight = heartSize * 0.3;
    ctx.moveTo(hx + heartSize / 2, hy + topCurveHeight);
    ctx.bezierCurveTo(hx + heartSize / 2, hy, hx, hy, hx, hy + topCurveHeight);
    ctx.bezierCurveTo(hx, hy + (heartSize + topCurveHeight) / 2, hx + heartSize, hy + heartSize, hx + heartSize / 2, hy + heartSize);
    ctx.bezierCurveTo(hx + heartSize / 2, hy + heartSize, hx + heartSize, hy + (heartSize + topCurveHeight) / 2, hx + heartSize, hy + topCurveHeight);
    ctx.bezierCurveTo(hx + heartSize, hy, hx + heartSize / 2, hy, hx + heartSize / 2, hy + topCurveHeight);
    ctx.fill();
  };

  const spawnParticles = (x: number, y: number, count: number, color: string, speedVar: number = 4) => {
    for (let i = 0; i < count; i++) {
      particlesRef.current.push({
        x,
        y,
        vx: (Math.random() - 0.5) * speedVar,
        vy: (Math.random() - 0.5) * speedVar,
        life: 1.0,
        color,
        size: Math.random() * 3 + 1
      });
    }
  };

  const generatePlatform = (y: number, prevX: number): Platform => {
    // Increased horizontal reach calculation slightly to account for wider platforms
    const maxReachX = 280; 
    const minX = Math.max(0, prevX - maxReachX);
    const maxX = Math.min(dimensions.width - GAME_CONFIG.PLATFORM_WIDTH, prevX + maxReachX);
    
    // Ensure we don't spawn outside bounds even if calculations are weird
    let x = Math.random() * (maxX - minX) + minX;
    if (x + GAME_CONFIG.PLATFORM_WIDTH > dimensions.width) x = dimensions.width - GAME_CONFIG.PLATFORM_WIDTH;
    if (x < 0) x = 0;
    
    const r = Math.random();
    let type: Platform['type'] = 'normal';
    let vx = 0;

    const isHard = maxAltitudeRef.current > 3000;
    const isMedium = maxAltitudeRef.current > 1000;

    if (isMedium && r > 0.8) {
      type = 'moving';
      vx = (Math.random() > 0.5 ? 2 : -2) * (isHard ? 1.5 : 1);
    } else if (isMedium && r > 0.7 && r <= 0.8) {
      type = 'fragile';
    } else if (r < 0.05) {
      type = 'boost';
    }

    // Chance to spawn item on platform
    if (Math.random() < 0.1) {
       spawnItem(x + GAME_CONFIG.PLATFORM_WIDTH / 2, y - 30);
    }

    return {
      x, y,
      width: GAME_CONFIG.PLATFORM_WIDTH,
      height: GAME_CONFIG.PLATFORM_HEIGHT,
      type,
      visited: false,
      vx
    };
  };

  const spawnItem = (x: number, y: number) => {
      const r = Math.random();
      let type: Item['type'] = 'shield';
      
      // Jetpack is rarer
      if (r < 0.3) type = 'jetpack';
      else type = 'shield';

      itemsRef.current.push({
          x: x - 15, // Center align roughly
          y,
          baseY: y,
          width: 30,
          height: 30,
          type,
          taken: false
      });
  };

  const spawnEnemy = (altitude: number) => {
      // Logic for spawning enemies based on altitude
      // 1500+ -> UFOs
      // 3000+ -> Meteors
      
      if (altitude > 1500 && Math.random() < GAME_CONFIG.UFO_SPAWN_CHANCE) {
          // UFO
          const fromLeft = Math.random() > 0.5;
          enemiesRef.current.push({
              type: 'ufo',
              x: fromLeft ? -60 : dimensions.width + 60,
              y: -50 - Math.random() * 200, // Spawn slightly above current view
              width: 60,
              height: 30,
              vx: (fromLeft ? 1 : -1) * (2 + Math.random() * 2),
              vy: Math.sin(Math.random()) * 0.5,
              dead: false
          });
      }

      if (altitude > 3000 && Math.random() < GAME_CONFIG.METEOR_SPAWN_CHANCE) {
          // Meteor
          const x = Math.random() * dimensions.width;
          enemiesRef.current.push({
              type: 'meteor',
              x,
              y: -100, // Above screen
              width: 40,
              height: 40,
              vx: (Math.random() - 0.5) * 2,
              vy: 4 + Math.random() * 4,
              dead: false
          });
      }
  };

  const initGame = useCallback(() => {
    if (!dimensions.width) return;

    gameStateRef.current = 'PLAYING';
    setUiState('PLAYING');
    scoreRef.current = 0;
    maxAltitudeRef.current = 0;
    setFinalScore(0);
    onScoreUpdate?.(0);

    playerRef.current = {
      x: dimensions.width / 2 - 20,
      y: dimensions.height - 100,
      width: 40,
      height: 60,
      vx: 0,
      vy: 0,
      facingRight: true,
      state: 'idle',
      hasShield: false,
      jetpackTime: 0
    };

    platformsRef.current = [];
    itemsRef.current = [];
    enemiesRef.current = [];
    particlesRef.current = [];
    
    // Ground
    platformsRef.current.push({
      x: 0,
      y: dimensions.height - 40,
      width: dimensions.width,
      height: 40,
      type: 'ground',
      visited: true
    });

    // Initial platforms
    let currentY = dimensions.height - 40;
    let currentX = dimensions.width / 2 - GAME_CONFIG.PLATFORM_WIDTH / 2;

    while (currentY > -100) {
      currentY -= (GAME_CONFIG.PLATFORM_GAP_MIN + Math.random() * (GAME_CONFIG.PLATFORM_GAP_MAX - GAME_CONFIG.PLATFORM_GAP_MIN));
      const newPlat = generatePlatform(currentY, currentX);
      platformsRef.current.push(newPlat);
      currentX = newPlat.x;
    }

    starsRef.current = Array.from({ length: 60 }).map(() => ({
      x: Math.random() * dimensions.width,
      y: Math.random() * dimensions.height,
      size: Math.random() * 2 + 1,
      alpha: Math.random(),
      layer: Math.random() * 0.5 + 0.1
    }));

    planeRef.current = { x: 0, y: 0, active: false, direction: 1 };

  }, [dimensions, onScoreUpdate]);

  // --- Game Loop ---

  const update = () => {
    if (gameStateRef.current !== 'PLAYING') return;

    const player = playerRef.current;
    
    // 1. Horizontal Movement
    if (keysRef.current['ArrowLeft'] || keysRef.current['KeyA']) {
      player.vx = -PHYSICS.MOVE_SPEED;
      player.facingRight = false;
    } else if (keysRef.current['ArrowRight'] || keysRef.current['KeyD']) {
      player.vx = PHYSICS.MOVE_SPEED;
      player.facingRight = true;
    } else {
      player.vx *= 0.8;
    }

    player.x += player.vx;
    if (player.x + player.width < 0) player.x = dimensions.width;
    if (player.x > dimensions.width) player.x = -player.width;

    // 2. Vertical Physics & Jetpack
    if (player.jetpackTime > 0) {
        player.jetpackTime--;
        player.vy = PHYSICS.JETPACK_FORCE;
        // Jetpack trails
        spawnParticles(player.x + 10, player.y + 50, 1, '#FFA000', 2);
        spawnParticles(player.x + 30, player.y + 50, 1, '#FF5722', 2);
    } else {
        player.vy += PHYSICS.GRAVITY;
    }
    
    player.y += player.vy;

    // 3. Platform Collision (only if falling and not jetpacking)
    if (player.vy > 0 && player.jetpackTime <= 0) {
      platformsRef.current.forEach(plat => {
        if (
          player.y + player.height > plat.y &&
          player.y + player.height < plat.y + plat.height + 15 &&
          player.x + player.width > plat.x + 5 &&
          player.x < plat.x + plat.width - 5
        ) {
          if (plat.type === 'boost') {
             player.vy = PHYSICS.BOOST_JUMP_FORCE;
             spawnParticles(player.x + player.width/2, player.y + player.height, 12, '#00FF00');
          } else if (plat.type === 'fragile') {
             player.vy = PHYSICS.JUMP_FORCE;
             plat.y = dimensions.height * 2; 
             spawnParticles(plat.x + plat.width/2, plat.y, 8, '#FFFFFF');
          } else {
             player.vy = PHYSICS.JUMP_FORCE;
             const color = plat.type === 'ground' ? '#4CAF50' : '#FFFF00';
             spawnParticles(player.x + player.width/2, player.y + player.height, 6, color);
          }
        }
      });
    }

    // 4. Item Collision
    itemsRef.current.forEach(item => {
        if (!item.taken && 
            player.x < item.x + item.width &&
            player.x + player.width > item.x &&
            player.y < item.y + item.height &&
            player.y + player.height > item.y) {
            
            item.taken = true;
            if (item.type === 'jetpack') {
                player.jetpackTime = 180; // 3 seconds @ 60fps
                spawnParticles(player.x + player.width/2, player.y, 20, '#FF5722', 6);
            } else if (item.type === 'shield') {
                player.hasShield = true;
                spawnParticles(player.x + player.width/2, player.y, 20, '#00B0FF', 4);
            }
        }
    });

    // 5. Enemy Collision
    enemiesRef.current.forEach(enemy => {
        if (!enemy.dead && 
            player.x < enemy.x + enemy.width - 10 &&
            player.x + player.width > enemy.x + 10 &&
            player.y < enemy.y + enemy.height - 10 &&
            player.y + player.height > enemy.y + 10) {
            
            // If jetpacking, destroy enemy
            if (player.jetpackTime > 0) {
                enemy.dead = true;
                spawnParticles(enemy.x + enemy.width/2, enemy.y + enemy.height/2, 15, '#FF0000', 5);
            }
            // If shield, destroy enemy, lose shield, bounce
            else if (player.hasShield) {
                enemy.dead = true;
                player.hasShield = false;
                player.vy = PHYSICS.JUMP_FORCE; // Safety bounce
                spawnParticles(player.x + player.width/2, player.y, 20, '#00B0FF', 5); // Shield break
            }
            // Else die
            else {
                gameStateRef.current = 'GAME_OVER';
                setUiState('GAME_OVER');
                setFinalScore(Math.floor(scoreRef.current));
                onGameOver?.(Math.floor(scoreRef.current));
            }
        }
    });

    // 6. Camera & World Move
    const threshold = dimensions.height * 0.45;
    if (player.y < threshold) {
      const diff = threshold - player.y;
      player.y = threshold;
      
      maxAltitudeRef.current += diff;
      scoreRef.current = maxAltitudeRef.current / 10;
      onScoreUpdate?.(Math.floor(scoreRef.current));

      // Move everything
      platformsRef.current.forEach(p => p.y += diff);
      itemsRef.current.forEach(i => { i.y += diff; i.baseY += diff; });
      enemiesRef.current.forEach(e => e.y += diff);
      particlesRef.current.forEach(p => p.y += diff);
      
      starsRef.current.forEach(s => {
        s.y += diff * s.layer;
        if (s.y > dimensions.height) {
          s.y = 0;
          s.x = Math.random() * dimensions.width;
        }
      });
      
      // Try spawning enemies during ascent
      spawnEnemy(maxAltitudeRef.current);
    }

    // 7. Entity Updates & Cleanup
    platformsRef.current = platformsRef.current.filter(p => p.y < dimensions.height + 50);
    itemsRef.current = itemsRef.current.filter(i => i.y < dimensions.height + 50 && !i.taken);
    enemiesRef.current = enemiesRef.current.filter(e => e.y < dimensions.height + 100 && !e.dead);
    
    // Spawn new platforms
    const highestPlat = platformsRef.current.reduce((prev, curr) => (prev.y < curr.y ? prev : curr), platformsRef.current[0]);
    if (highestPlat && highestPlat.y > GAME_CONFIG.PLATFORM_GAP_MIN) {
        let nextY = highestPlat.y - (GAME_CONFIG.PLATFORM_GAP_MIN + Math.random() * (GAME_CONFIG.PLATFORM_GAP_MAX - GAME_CONFIG.PLATFORM_GAP_MIN));
        platformsRef.current.push(generatePlatform(nextY, highestPlat.x));
    }

    // Update Moving Platforms
    platformsRef.current.forEach(plat => {
      if (plat.type === 'moving' && plat.vx) {
        plat.x += plat.vx;
        if (plat.x <= 0 || plat.x + plat.width >= dimensions.width) plat.vx *= -1;
      }
    });

    // Animate Items
    const time = Date.now();
    itemsRef.current.forEach(item => {
        item.y = item.baseY + Math.sin(time * 0.005) * 5;
    });

    // Update Enemies
    enemiesRef.current.forEach(e => {
        e.x += e.vx;
        e.y += e.vy;
        if (e.type === 'ufo') {
            e.y += Math.sin(time * 0.005) * 0.5; // Hover
        }
    });

    // 8. Plane Logic
    if (!planeRef.current.active && maxAltitudeRef.current > 1000) {
      if (Math.random() < GAME_CONFIG.PLANE_SPAWN_CHANCE) {
        planeRef.current.active = true;
        planeRef.current.y = Math.random() * (dimensions.height * 0.4); 
        if (Math.random() > 0.5) {
          planeRef.current.direction = 1;
          planeRef.current.x = -300;
        } else {
          planeRef.current.direction = -1;
          planeRef.current.x = dimensions.width + 300;
        }
      }
    } else if (planeRef.current.active) {
       planeRef.current.x += 3 * planeRef.current.direction;
       if (planeRef.current.x > dimensions.width + 400 || planeRef.current.x < -400) {
         planeRef.current.active = false;
       }
    }

    // 9. Particles
    for (let i = particlesRef.current.length - 1; i >= 0; i--) {
      const p = particlesRef.current[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.05;
      if (p.life <= 0) particlesRef.current.splice(i, 1);
    }

    // 10. Fall Death (if not jetpacking)
    if (player.y > dimensions.height) {
      gameStateRef.current = 'GAME_OVER';
      setUiState('GAME_OVER');
      setFinalScore(Math.floor(scoreRef.current));
      onGameOver?.(Math.floor(scoreRef.current));
    }
  };

  // --- Drawing ---

  const drawDetailedPlane = (ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, time: number) => {
      ctx.save();
      if (dir === -1) {
          ctx.translate(x, y);
          ctx.scale(-1, 1);
          ctx.translate(-x, -y);
      }
      
      const bounce = Math.sin(time / 150) * 5;
      const py = y + bounce;

      // Banner
      const bannerW = 160;
      const bannerH = 40;
      const ropeLen = 50;
      const bx = x - 60 - ropeLen - bannerW; 
      const by = py;

      ctx.strokeStyle = '#EEE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 40, py + 5); 
      ctx.lineTo(bx + bannerW, by + bannerH / 2);
      ctx.stroke();

      ctx.fillStyle = '#FFD54F'; 
      ctx.strokeStyle = '#FFA000';
      drawRoundedRect(ctx, bx, by, bannerW, bannerH, 4);
      ctx.stroke();

      ctx.save();
      if (dir === -1) {
          ctx.translate(bx + bannerW/2, by + bannerH/2);
          ctx.scale(-1, 1);
          ctx.translate(-(bx + bannerW/2), -(by + bannerH/2));
      }
      drawLogo(ctx, bx + 10, by + 5, 30);
      ctx.fillStyle = '#C62828';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.bannerText, bx + 45, by + bannerH/2);
      ctx.restore();

      // Plane Body
      const bodyColor = '#E0E0E0';
      const wingColor = '#B71C1C'; 
      
      ctx.fillStyle = wingColor;
      drawRoundedRect(ctx, x - 30, py + 10, 60, 8, 2);

      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.moveTo(x + 40, py + 5); 
      ctx.bezierCurveTo(x + 40, py + 20, x - 40, py + 20, x - 50, py + 5); 
      ctx.lineTo(x - 50, py - 5); 
      ctx.bezierCurveTo(x - 20, py - 10, x + 20, py - 10, x + 40, py - 5); 
      ctx.fill();

      ctx.fillStyle = wingColor;
      ctx.beginPath();
      ctx.moveTo(x - 45, py - 5);
      ctx.lineTo(x - 60, py - 20);
      ctx.lineTo(x - 55, py - 5);
      ctx.fill();

      ctx.fillStyle = wingColor;
      drawRoundedRect(ctx, x - 30, py - 15, 60, 8, 2);

      ctx.strokeStyle = '#555';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 15, py - 15); ctx.lineTo(x - 15, py + 10);
      ctx.moveTo(x + 15, py - 15); ctx.lineTo(x + 15, py + 10);
      ctx.stroke();

      ctx.fillStyle = '#90A4AE';
      ctx.beginPath();
      ctx.ellipse(x + 42, py, 4, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath();
      ctx.arc(x + 42, py, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#333';
      ctx.beginPath();
      ctx.arc(x - 5, py - 8, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF';
      ctx.fillRect(x - 2, py - 10, 4, 3);

      ctx.restore();
  };

  const drawEnemies = (ctx: CanvasRenderingContext2D, time: number) => {
      enemiesRef.current.forEach(e => {
          if (e.dead) return;
          if (e.type === 'ufo') {
              // UFO Body
              ctx.fillStyle = '#9C27B0';
              ctx.beginPath();
              ctx.ellipse(e.x + e.width/2, e.y + e.height/2 + 5, e.width/2, 10, 0, 0, Math.PI*2);
              ctx.fill();
              // Dome
              ctx.fillStyle = '#E1BEE7';
              ctx.beginPath();
              ctx.arc(e.x + e.width/2, e.y + e.height/2, 12, Math.PI, 0);
              ctx.fill();
              // Lights
              ctx.fillStyle = `hsl(${(time / 5) % 360}, 100%, 50%)`;
              for(let i=0; i<3; i++) {
                  ctx.beginPath();
                  ctx.arc(e.x + 15 + i*15, e.y + e.height/2 + 5, 3, 0, Math.PI*2);
                  ctx.fill();
              }
          } else if (e.type === 'meteor') {
              // Fire trail
              ctx.fillStyle = '#FF5722';
              ctx.beginPath();
              ctx.moveTo(e.x + e.width/2, e.y + e.height/2);
              ctx.lineTo(e.x + e.width/2 - 10, e.y - 40);
              ctx.lineTo(e.x + e.width/2 + 10, e.y - 40);
              ctx.fill();
              
              // Rock
              ctx.fillStyle = '#5D4037';
              ctx.beginPath();
              ctx.arc(e.x + e.width/2, e.y + e.height/2, e.width/2, 0, Math.PI*2);
              ctx.fill();
              // Craters
              ctx.fillStyle = '#3E2723';
              ctx.beginPath();
              ctx.arc(e.x + e.width/2 - 5, e.y + e.height/2 - 5, 5, 0, Math.PI*2);
              ctx.fill();
          }
      });
  };

  const drawItems = (ctx: CanvasRenderingContext2D, time: number) => {
      itemsRef.current.forEach(item => {
          if (item.taken) return;
          const bob = Math.sin(time / 200) * 3;
          const cx = item.x + item.width / 2;
          const cy = item.y + item.height / 2 + bob;

          if (item.type === 'shield') {
              ctx.fillStyle = 'rgba(0, 176, 255, 0.6)';
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(cx, cy, 12, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              // Icon
              ctx.fillStyle = 'white';
              ctx.font = '16px serif'; 
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('🛡️', cx, cy);

          } else if (item.type === 'jetpack') {
             ctx.fillStyle = '#FF5722';
             drawRoundedRect(ctx, cx - 8, cy - 10, 16, 20, 4);
             ctx.fillStyle = '#FFC107';
             ctx.fillRect(cx - 5, cy + 5, 3, 8);
             ctx.fillRect(cx + 2, cy + 5, 3, 8);
          }
      });
  };

  const draw = (ctx: CanvasRenderingContext2D, time: number) => {
    ctx.clearRect(0, 0, dimensions.width, dimensions.height);

    // --- Dynamic Background ---
    const altitude = maxAltitudeRef.current;
    
    let starOpacity = 0;
    const gradient = ctx.createLinearGradient(0, 0, 0, dimensions.height);
    
    if (altitude < 1000) {
        gradient.addColorStop(0, '#4facfe');
        gradient.addColorStop(1, '#00f2fe');
        starOpacity = 0;
    } else if (altitude < 3000) {
        gradient.addColorStop(0, '#2e1437'); 
        gradient.addColorStop(1, '#948E99'); 
        starOpacity = (altitude - 1000) / 2000;
    } else {
        gradient.addColorStop(0, '#0f0c29');
        gradient.addColorStop(1, '#302b63');
        starOpacity = 1;
    }
    
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, dimensions.width, dimensions.height);

    // --- Draw Stars ---
    if (starOpacity > 0) {
        starsRef.current.forEach(star => {
            ctx.globalAlpha = star.alpha * starOpacity;
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.globalAlpha = 1;
    }

    // --- Draw Background Elements ---
    if (planeRef.current.active) {
        drawDetailedPlane(ctx, planeRef.current.x, planeRef.current.y, planeRef.current.direction, time);
    }

    // --- Draw Platforms ---
    platformsRef.current.forEach(plat => {
      if (plat.type === 'ground') {
          ctx.fillStyle = '#4CAF50';
          ctx.fillRect(plat.x, plat.y, plat.width, plat.height);
          ctx.fillStyle = '#388E3C';
          ctx.fillRect(plat.x, plat.y, plat.width, 5);
      } else {
          if (plat.type === 'boost') ctx.fillStyle = '#4CAF50';
          else if (plat.type === 'fragile') ctx.fillStyle = '#F44336';
          else if (plat.type === 'moving') ctx.fillStyle = '#2196F3';
          else ctx.fillStyle = '#7986CB';

          drawRoundedRect(ctx, plat.x, plat.y, plat.width, plat.height, 4);
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.fillRect(plat.x + 2, plat.y, plat.width - 4, 4);
      }
    });

    // --- Draw Items & Enemies ---
    drawItems(ctx, time);
    drawEnemies(ctx, time);

    // --- Draw Particles ---
    particlesRef.current.forEach(p => {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // --- Draw Player ---
    const p = playerRef.current;
    ctx.save();
    
    if (!p.facingRight) {
      ctx.translate(p.x + p.width, p.y);
      ctx.scale(-1, 1);
      ctx.translate(-p.x, -p.y);
    }

    // Jetpack on back (if active or active item)
    if (p.jetpackTime > 0) {
       ctx.fillStyle = '#FF5722';
       drawRoundedRect(ctx, p.x - 8, p.y + 20, 10, 20, 2);
       // Flames
       ctx.fillStyle = '#FFC107';
       ctx.beginPath();
       ctx.moveTo(p.x - 6, p.y + 40);
       ctx.lineTo(p.x - 3, p.y + 50 + Math.random()*10);
       ctx.lineTo(p.x, p.y + 40);
       ctx.fill();
    } else {
       // Regular Backpack
       ctx.fillStyle = '#FF5722';
       drawRoundedRect(ctx, p.x - 5, p.y + 18, 10, 25, 3);
    }

    // Legs
    ctx.fillStyle = '#90A4AE';
    drawRoundedRect(ctx, p.x + 5, p.y + 40, 12, 20, 2);
    drawRoundedRect(ctx, p.x + 23, p.y + 40, 12, 20, 2);

    // Body
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, p.x + 5, p.y + 15, 30, 30, 5);
    
    // Logo on Chest
    drawLogo(ctx, p.x + 12, p.y + 20, 16);

    // Head
    ctx.fillStyle = '#ECEFF1';
    ctx.beginPath();
    ctx.arc(p.x + 20, p.y + 12, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4FC3F7';
    drawRoundedRect(ctx, p.x + 18, p.y + 8, 14, 8, 2);

    // Pizza
    ctx.fillStyle = '#FFF59D';
    ctx.strokeStyle = '#FBC02D';
    const boxY = p.y + 28 + Math.sin(time / 100) * 2;
    ctx.beginPath();
    ctx.rect(p.x + 25, boxY, 20, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'red';
    ctx.fillRect(p.x + 33, boxY + 1, 4, 3);

    ctx.restore();

    // Shield Overlay
    if (p.hasShield) {
        ctx.fillStyle = 'rgba(0, 176, 255, 0.2)';
        ctx.strokeStyle = 'rgba(0, 176, 255, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x + p.width/2, p.y + p.height/2, 40, 0, Math.PI*2);
        ctx.fill();
        ctx.stroke();
    }
  };

  const animate = (time: number) => {
    update();
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) draw(ctx, time);
    }
    gameLoopRef.current = requestAnimationFrame(animate);
  };

  const gameLoopRef = useRef<number>(0);

  // --- Input & Listeners ---

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      cancelAnimationFrame(gameLoopRef.current);
    };
  }, []);

  const handleTouchStart = (side: 'left' | 'right') => {
    if (side === 'left') keysRef.current['ArrowLeft'] = true;
    if (side === 'right') keysRef.current['ArrowRight'] = true;
  };

  const handleTouchEnd = () => {
    keysRef.current['ArrowLeft'] = false;
    keysRef.current['ArrowRight'] = false;
  };

  useEffect(() => {
    if (canvasRef.current && dimensions.width > 0) {
      canvasRef.current.width = dimensions.width;
      canvasRef.current.height = dimensions.height;
    }
  }, [dimensions]);

  useEffect(() => {
    if (uiState === 'PLAYING') {
       gameLoopRef.current = requestAnimationFrame(animate);
    }
    return () => cancelAnimationFrame(gameLoopRef.current);
  }, [uiState, dimensions]);


  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden bg-gray-900 select-none">
      <canvas ref={canvasRef} className="block w-full h-full" />

      {uiState === 'PLAYING' && (
        <div className="absolute inset-0 flex">
          <div 
            className="w-1/2 h-full outline-none"
            style={{ touchAction: 'none', WebkitTapHighlightColor: 'transparent' }}
            onTouchStart={(e) => { handleTouchStart('left'); }}
            onTouchEnd={(e) => { e.preventDefault(); handleTouchEnd(); }}
            onMouseDown={() => handleTouchStart('left')}
            onMouseUp={() => handleTouchEnd()}
            onMouseLeave={() => handleTouchEnd()}
          />
          <div 
            className="w-1/2 h-full outline-none"
            style={{ touchAction: 'none', WebkitTapHighlightColor: 'transparent' }}
            onTouchStart={(e) => { handleTouchStart('right'); }}
            onTouchEnd={(e) => { e.preventDefault(); handleTouchEnd(); }}
            onMouseDown={() => handleTouchStart('right')}
            onMouseUp={() => handleTouchEnd()}
            onMouseLeave={() => handleTouchEnd()}
          />
          
          {/* Status HUD */}
          <div className="absolute top-4 right-4 flex flex-col gap-2 items-end pointer-events-none">
             {playerRef.current.hasShield && (
                 <div className="bg-blue-500/80 p-2 rounded-full shadow-lg border border-white/20 animate-pulse">
                     <Shield size={20} color="white" />
                 </div>
             )}
             {playerRef.current.jetpackTime > 0 && (
                 <div className="bg-orange-500/80 p-2 rounded-full shadow-lg border border-white/20 animate-bounce">
                     <Rocket size={20} color="white" />
                 </div>
             )}
          </div>
        </div>
      )}

      {uiState === 'START' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm text-white p-4">
          <div className="w-20 h-20 bg-white rounded-2xl flex items-center justify-center mb-6 shadow-lg shadow-red-500/20">
             <div className="text-red-600 text-5xl">♥</div>
          </div>
          <h1 className="text-3xl font-bold mb-2 text-center text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-red-500">
            {t.title}
          </h1>
          <p className="text-gray-300 mb-8 text-center max-w-xs">{t.subtitle}</p>
          <button
            onClick={initGame}
            className="flex items-center gap-2 px-8 py-3 bg-red-600 hover:bg-red-500 rounded-full font-bold text-lg transition-transform active:scale-95 shadow-lg"
          >
            <Play size={24} fill="currentColor" />
            {t.start}
          </button>
        </div>
      )}

      {uiState === 'GAME_OVER' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 backdrop-blur-md text-white p-4 animate-in fade-in duration-300">
          <h2 className="text-4xl font-black text-red-500 mb-2">{t.gameOver}</h2>
          <div className="flex flex-col items-center bg-white/10 p-6 rounded-2xl border border-white/20 mb-8 w-64">
             <Trophy className="text-yellow-400 w-12 h-12 mb-2" />
             <span className="text-sm text-gray-400 uppercase tracking-wider">{t.score}</span>
             <span className="text-5xl font-mono font-bold">{finalScore}</span>
          </div>
          <button
            onClick={initGame}
            className="flex items-center gap-2 px-8 py-3 bg-white text-gray-900 hover:bg-gray-200 rounded-full font-bold text-lg transition-transform active:scale-95 shadow-xl"
          >
            <RotateCcw size={20} />
            {t.restart}
          </button>
        </div>
      )}
      
      {uiState === 'PLAYING' && (
        <div className="absolute top-4 left-0 w-full text-center pointer-events-none">
          <span className="bg-black/40 px-4 py-2 rounded-full text-white font-mono text-xl border border-white/10 backdrop-blur-sm shadow-lg">
            {Math.floor(scoreRef.current)}
          </span>
        </div>
      )}
    </div>
  );
};

export default SpaceCourierGame;