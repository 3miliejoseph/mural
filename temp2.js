const socket = io();

socket.on('connect', () => {
  console.log('Socket connected');
});

// ── PAINTER STATE ─────────────────────────────────────────────
let myColor   = '#fff';
let myName    = '';
let joined    = false;
let drawing   = false;
let brushSize = 18;
let motionGranted = false;

// ── BRUSH POSITION (normalised 0–1) ──────────────────────────
let brushX = 0.5;
let brushY = 0.5;

// ── IMU INTEGRATION STATE ─────────────────────────────────────
// Velocity accumulators
let velX = 0, velY = 0;
// Gravity estimate (low-pass filtered raw accelerometer)
let gravX = 0, gravY = 0, gravZ = -9.8;
// Stillness counter
let stillCount  = 0;
let lastIMUTime = null;

// Tuning constants — adjust these if tracking feels off
const GRAVITY_ALPHA  = 0.85;   // low-pass weight for gravity separation
const STILL_THRESH   = 0.5;    // m/s² — below this = phone is still
const VEL_DAMP       = 0.86;   // velocity damping per sample (prevents runaway)
const POS_SCALE      = 0.00055;// converts velocity integral to canvas fraction
const DRIFT_SPEED    = 0.004;  // how fast position recentres when still
const STILL_FRAMES   = 25;     // frames of stillness before drift kicks in

// ── MINI CANVAS ───────────────────────────────────────────────
const miniCanvas = document.getElementById('mini-canvas');
const miniCtx    = miniCanvas.getContext('2d');
let MC = 0;

function setupMiniCanvas(){
  const wrap = document.getElementById('mini-wrap');
  MC = miniCanvas.width = miniCanvas.height = wrap.offsetWidth;
  miniCtx.fillStyle = '#0a0a0a';
  miniCtx.fillRect(0, 0, MC, MC);
}

// ── JOIN ──────────────────────────────────────────────────────
function joinMural(){
  console.log('joinMural called');
  myName = document.getElementById('name-input').value.trim() || 'PAINTER';
  console.log('myName:', myName);
  // iOS 13+ requires explicit permission request triggered by user gesture
  if(typeof DeviceMotionEvent !== 'undefined' &&
     typeof DeviceMotionEvent.requestPermission === 'function'){
    console.log('iOS motion permission required');
    document.getElementById('join-btn').style.display      = 'none';
    document.getElementById('permission-btn').style.display = 'block';
  } else {
    // Android / desktop — check if motion is available
    if (typeof DeviceMotionEvent !== 'undefined') {
      console.log('motion available');
      motionGranted = true;
      socket.emit('join', { name: myName });
      startMotion();
    } else {
      // No motion support - use touch mode
      console.log('no motion support');
      motionGranted = false;
      socket.emit('join', { name: myName });
      startTouchMode();
    }
  }
}

async function requestPermission(){
  try{
    const res = await DeviceMotionEvent.requestPermission();
    if(res === 'granted'){
      motionGranted = true;
      socket.emit('join', { name: myName });
      startMotion();
    } else {
      // Permission denied - fall back to touch controls
      motionGranted = false;
      socket.emit('join', { name: myName });
      startTouchMode();
    }
  } catch(e){
    // Permission request failed - fall back to touch controls
    motionGranted = false;
    socket.emit('join', { name: myName });
    startTouchMode();
  }
}

document.getElementById('name-input').addEventListener('keydown', e => {
  if(e.key === 'Enter') joinMural();
});

socket.on('assigned', ({ color, name }) => {
  console.log('assigned event received:', { color, name });
  myColor = color; myName = name; joined = true;
  document.getElementById('join-screen').style.display  = 'none';
  document.getElementById('brush-screen').style.display = 'flex';
  const sw = document.getElementById('color-swatch');
  sw.style.background = color;
  sw.style.boxShadow  = `0 0 40px ${color}55`;
  document.getElementById('painter-name').textContent   = name;
  document.getElementById('painter-name').style.color   = color;
  document.getElementById('hold-btn').style.color       = color;
  document.getElementById('hold-btn').style.borderColor = color;
  document.getElementById('mini-dot').style.background  = color;
  document.getElementById('mini-dot').style.boxShadow   = `0 0 14px ${color}`;
  setupMiniCanvas();
  startSendLoop();
  if (motionGranted) {
    setStatus('TILT TO DRAW');
  } else {
    setStatus('TAP & DRAG TO PAINT');
  }
  
  // Setup color picker
  setupColorPicker();
  
  // Setup stamp picker
  setupStampPicker();
});

// ── COLOR PICKER ──────────────────────────────────────────────
function setupColorPicker() {
  const colorBtns = document.querySelectorAll('.color-btn');
  colorBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const newColor = btn.dataset.color;
      changeColor(newColor);
      // Update active state
      colorBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });
  
  // Set initial active color
  const initialBtn = document.querySelector(`.color-btn[data-color="${myColor}"]`);
  if (initialBtn) initialBtn.classList.add('active');
}

function changeColor(newColor) {
  myColor = newColor;
  socket.emit('change_color', { color: newColor });
  
  // Update UI
  const sw = document.getElementById('color-swatch');
  sw.style.background = newColor;
  sw.style.boxShadow  = `0 0 40px ${newColor}55`;
  document.getElementById('painter-name').style.color   = newColor;
  document.getElementById('hold-btn').style.color       = newColor;
  document.getElementById('hold-btn').style.borderColor = newColor;
  document.getElementById('mini-dot').style.background  = newColor;
  document.getElementById('mini-dot').style.boxShadow   = `0 0 14px ${newColor}`;
}

// ── STAMP PICKER ──────────────────────────────────────────────
function setupStampPicker() {
  const stampBtns = document.querySelectorAll('.stamp-btn');
  stampBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const stampType = btn.dataset.stamp;
      placeStamp(stampType);
      // Visual feedback
      btn.style.transform = 'scale(0.9)';
      setTimeout(() => btn.style.transform = '', 150);
    });
  });
}

function placeStamp(stampType) {
  socket.emit('burst', { 
    x: brushX, 
    y: brushY, 
    size: brushSize * 2,
    stamp: stampType 
  });
}

// ── TOGGLE FUNCTIONS ──────────────────────────────────────────
function toggleColorPicker() {
  const colorRow = document.getElementById('color-row');
  const stampRow = document.getElementById('stamp-row');
  stampRow.style.display = 'none';
  colorRow.style.display = colorRow.style.display === 'none' || colorRow.style.display === '' ? 'flex' : 'none';
}

function toggleStampPicker() {
  const colorRow = document.getElementById('color-row');
  const stampRow = document.getElementById('stamp-row');
  colorRow.style.display = 'none';
  stampRow.style.display = stampRow.style.display === 'none' || stampRow.style.display === '' ? 'flex' : 'none';
}

function clearCanvas() {
  if (confirm('Clear the entire canvas? This will erase all paintings.')) {
    socket.emit('clear');
  }
}

// ── FULL EVENT ───────────────────────────────────────────────
socket.on('full', () => {
  alert('The mural is full! Maximum 20 painters allowed.');
  document.getElementById('join-btn').style.display = 'block';
  document.getElementById('permission-btn').style.display = 'none';
});

// ── CONTROLS ─────────────────────────────────────────────────
function startDraw(e){ e.preventDefault(); drawing=true; setStatus('PAINTING'); }
function stopDraw(e) { e.preventDefault(); drawing=false; setStatus('TAP & DRAG TO PAINT'); }
function setStatus(t){ document.getElementById('status-text').textContent=t; }

// ── IMU MOTION ENGINE ─────────────────────────────────────────
function startMotion(){
  window.addEventListener('devicemotion', onDeviceMotion, true);
}

function startTouchMode(){
  // Touch mode: drag directly on screen to draw
  const canvasWrap = document.getElementById('canvas-wrap');
  canvasWrap.addEventListener('touchstart', onCanvasTouchStart, { passive: false });
  canvasWrap.addEventListener('touchmove', onCanvasTouchMove, { passive: false });
  canvasWrap.addEventListener('touchend', onCanvasTouchEnd, { passive: false });
  canvasWrap.addEventListener('mousedown', onCanvasMouseStart);
  canvasWrap.addEventListener('mousemove', onCanvasMouseMove);
  canvasWrap.addEventListener('mouseup', onCanvasMouseEnd);
  canvasWrap.addEventListener('mouseleave', onCanvasMouseEnd);
  setStatus('TAP & DRAG TO PAINT');
}

let canvasTouchActive = false;
let canvasMouseActive = false;
let lastCanvasTouchX = 0;
let lastCanvasTouchY = 0;

function onCanvasTouchStart(e) {
  e.preventDefault();
  canvasTouchActive = true;
  const touch = e.touches[0];
  const rect = e.target.getBoundingClientRect();
  lastCanvasTouchX = touch.clientX;
  lastCanvasTouchY = touch.clientY;
  drawing = true;
  setStatus('PAINTING');
}

function onCanvasTouchMove(e) {
  if (!canvasTouchActive) return;
  e.preventDefault();
  const touch = e.touches[0];
  const rect = e.target.getBoundingClientRect();
  
  const deltaX = (touch.clientX - lastCanvasTouchX) / window.innerWidth;
  const deltaY = (touch.clientY - lastCanvasTouchY) / window.innerHeight;
  
  brushX += deltaX * 2;
  brushY += deltaY * 2;
  
  brushX = Math.max(0.01, Math.min(0.99, brushX));
  brushY = Math.max(0.01, Math.min(0.99, brushY));
  
  lastCanvasTouchX = touch.clientX;
  lastCanvasTouchY = touch.clientY;
  
  updateMiniMapPosition();
}

function onCanvasTouchEnd(e) {
  e.preventDefault();
  canvasTouchActive = false;
  drawing = false;
  setStatus('TAP & DRAG TO PAINT');
}

// ── CANVAS MOUSE HANDLERS ──────────────────────────────────────
function onCanvasMouseStart(e) {
  e.preventDefault();
  canvasMouseActive = true;
  lastCanvasTouchX = e.clientX;
  lastCanvasTouchY = e.clientY;
  drawing = true;
  setStatus('PAINTING');
}

function onCanvasMouseMove(e) {
  if (!canvasMouseActive) return;
  e.preventDefault();
  
  const deltaX = (e.clientX - lastCanvasTouchX) / window.innerWidth;
  const deltaY = (e.clientY - lastCanvasTouchY) / window.innerHeight;
  
  brushX += deltaX * 2;
  brushY += deltaY * 2;
  
  brushX = Math.max(0.01, Math.min(0.99, brushX));
  brushY = Math.max(0.01, Math.min(0.99, brushY));
  
  lastCanvasTouchX = e.clientX;
  lastCanvasTouchY = e.clientY;
  
  updateMiniMapPosition();
}

function onCanvasMouseEnd(e) {
  e.preventDefault();
  canvasMouseActive = false;
  drawing = false;

function updateMiniMapPosition() {
  if (MC > 0) {
    const dot = document.getElementById('mini-dot');
    const wrap = document.getElementById('mini-wrap');
    dot.style.left = (brushX * wrap.offsetWidth) + 'px';
    dot.style.top = (brushY * wrap.offsetHeight) + 'px';
  }
}

function onDeviceMotion(e){
  if(!joined) return;
  const now = performance.now();
  const dt  = lastIMUTime ? Math.min((now - lastIMUTime) / 1000, 0.05) : 0.016;
  lastIMUTime = now;

  const raw = e.accelerationIncludingGravity;
  if(!raw) return;
  const ax = raw.x || 0;
  const ay = raw.y || 0;
  const az = raw.z || 0;

  // ── 1. Separate gravity using exponential low-pass filter ──
  // Gravity is the slow component; motion is the fast component
  gravX = GRAVITY_ALPHA * gravX + (1 - GRAVITY_ALPHA) * ax;
  gravY = GRAVITY_ALPHA * gravY + (1 - GRAVITY_ALPHA) * ay;
  gravZ = GRAVITY_ALPHA * gravZ + (1 - GRAVITY_ALPHA) * az;

  // Linear acceleration = raw - gravity
  const linX = ax - gravX;
  const linY = ay - gravY;

  // ── 2. Detect stillness ────────────────────────────────────
  const mag = Math.sqrt(linX * linX + linY * linY);
  stillCount = mag < STILL_THRESH ? stillCount + 1 : 0;

  // ── 3. Integrate acceleration → velocity ──────────────────
  // Dead-zone filter: ignore very small accelerations (noise)
  if(mag > STILL_THRESH * 0.4){
    velX += linX * dt;
    velY += linY * dt;
  }

  // Velocity damping — essential to prevent drift runaway
  velX *= VEL_DAMP;
  velY *= VEL_DAMP;

  // ── 4. Integrate velocity → position ──────────────────────
  // Phone X → canvas X (moving phone right = brush right)
  // Phone Y → canvas Y inverted (moving phone up = brush up on screen)
  brushX += velX * POS_SCALE;
  brushY -= velY * POS_SCALE;

  // ── 5. Drift correction when still ────────────────────────
  // After STILL_FRAMES of no movement, gently pull brush toward centre
  // This corrects accumulated drift and keeps the brush on screen
  if(stillCount > STILL_FRAMES){
    brushX += (0.5 - brushX) * DRIFT_SPEED;
    brushY += (0.5 - brushY) * DRIFT_SPEED;
    velX   *= 0.9;
    velY   *= 0.9;
  }

  // ── 6. Clamp to canvas bounds ──────────────────────────────
  brushX = Math.max(0.01, Math.min(0.99, brushX));
  brushY = Math.max(0.01, Math.min(0.99, brushY));

  // ── 7. Update mini-map ─────────────────────────────────────
  updateMiniMapPosition();
}

// ── SEND LOOP — 40fps ──────────────────────────────────────────
function startSendLoop(){
  setInterval(()=>{
    if(!joined) return;
    socket.emit('tilt',{ x:brushX, y:brushY, painting:drawing, brushSize });
  }, 25);
}

// ── DESKTOP FALLBACK — drag on mini canvas to move brush ────────────────────
miniCanvas.addEventListener('mousemove', e=>{
  const r=miniCanvas.getBoundingClientRect();
  if(e.buttons!==1)return;
  brushX=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
  brushY=Math.max(0,Math.min(1,(e.clientY-r.top)/r.height));
  updateMiniMapPosition();
});
miniCanvas.addEventListener('touchmove',  e=>{
  e.preventDefault();
  const r=miniCanvas.getBoundingClientRect();
  brushX=Math.max(0,Math.min(1,(e.touches[0].clientX-r.left)/r.width));
  brushY=Math.max(0,Math.min(1,(e.touches[0].clientY-r.top)/r.height));
  updateMiniMapPosition();
},{ passive:false });
