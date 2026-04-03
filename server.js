// ─────────────────────────────────────────────────────────────
//  MURAL — server.js
//  Node.js + Socket.io server
//  Each phone is a brush. Tilt to paint on the shared canvas.
// ─────────────────────────────────────────────────────────────

const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const path       = require('path');
const os         = require('os');
const QRCode     = require('qrcode');

// On Render, RENDER_EXTERNAL_URL is set automatically (e.g. https://mural.onrender.com)
// Locally, fall back to the machine's LAN IP so phones on the same WiFi can connect
const RENDER_URL = process.env.RENDER_EXTERNAL_URL || null;

let localIP = 'localhost';
if (!RENDER_URL) {
  const interfaces = os.networkInterfaces();
  for (let iface in interfaces) {
    for (let addr of interfaces[iface]) {
      if (addr.family === 'IPv4' && !addr.internal) {
        localIP = addr.address;
        break;
      }
    }
  }
}

// The public base URL used for QR codes and the URL display
function publicBase() {
  if (RENDER_URL) return RENDER_URL.replace(/\/$/, ''); // strip trailing slash
  return `http://${localIP}:${PORT}`;
}

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, { cors: { origin: '*' } });
const PORT   = process.env.PORT || 3000;

app.use((req, res, next) => {
  if (req.path === '/' || req.path.endsWith('.html') || req.path === '/config' || req.path === '/qr-code') {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

app.use(express.static(__dirname));

app.get('/config', (req, res) => {
  const base = publicBase();
  // Return the full controller URL so index.html can display it
  res.json({ controllerUrl: `${base}/controller.html` });
});

app.get('/next-color', (req, res) => {
  const color = PALETTE[painterCount % PALETTE.length];
  res.json({ color });
});

app.get('/qr-code', async (req, res) => {
  try {
    const url = `${publicBase()}/controller.html`;
    const qrCodeDataURL = await QRCode.toDataURL(url, { width: 256, height: 256 });
    const base64Data = qrCodeDataURL.replace(/^data:image\/png;base64,/, '');
    const imgBuffer = Buffer.from(base64Data, 'base64');
    res.setHeader('Content-Type', 'image/png');
    res.send(imgBuffer);
  } catch (err) {
    res.status(500).send('Error generating QR code');
  }
});

// ── PAINTER REGISTRY ─────────────────────────────────────────
// Each connected phone gets a painter slot with a unique color
const PALETTE = [
  '#00f0ff', // cyan
  '#ff00aa', // pink
  '#aaff00', // lime
  '#ff6600', // orange
  '#aa44ff', // purple
  '#ffdd00', // yellow
  '#00ffaa', // mint
  '#ff4455', // red
  '#44aaff', // sky blue
  '#ff88cc', // rose
];

const painters = {}; // { socketId: { color, name, x, y, painting, brushSize } }
let painterCount = 0;

function broadcastPainters() {
  const list = Object.values(painters).map(p => ({
    id:    p.id,
    name:  p.name,
    color: p.color,
    x:     p.x,
    y:     p.y,
    painting: p.painting,
    brushSize: p.brushSize,
  }));
  io.emit('painters', list);
}

// ── SOCKET EVENTS ────────────────────────────────────────────
io.on('connection', socket => {
  console.log('connected:', socket.id);
  socket.emit('painters', Object.values(painters).map(p => ({
    id: p.id,
    name: p.name,
    color: p.color,
    x: p.x,
    y: p.y,
    painting: p.painting,
    brushSize: p.brushSize,
  })));

  // Phone joins as a painter
  socket.on('join', ({ name }) => {
    if (Object.keys(painters).length >= 20) {
      socket.emit('full');
      return;
    }
    const color = PALETTE[painterCount % PALETTE.length];
    painterCount++;
    painters[socket.id] = {
      id:        socket.id,
      name:      name || `PAINTER ${painterCount}`,
      color,
      x:         0.5,   // normalised 0–1 position on canvas
      y:         0.5,
      painting:  false,
      brushSize: 18,
    };
    socket.emit('assigned', { color, name: painters[socket.id].name });
    broadcastPainters();
    io.emit('brush_move', {
      id:        socket.id,
      color:     painters[socket.id].color,
      x:         painters[socket.id].x,
      y:         painters[socket.id].y,
      painting:  false,
      brushSize: painters[socket.id].brushSize,
    });
    console.log(`painter joined: ${painters[socket.id].name} — ${color}`);
  });

  // Phone sends tilt data → moves brush position
  socket.on('tilt', ({ x, y, painting, brushSize }) => {
    if (!painters[socket.id]) return;
    painters[socket.id].x        = Math.max(0, Math.min(1, x));
    painters[socket.id].y        = Math.max(0, Math.min(1, y));
    painters[socket.id].painting = painting;
    painters[socket.id].brushSize = brushSize || 18;

    // Broadcast this painter's position to the big screen
    io.emit('brush_move', {
      id:        socket.id,
      color:     painters[socket.id].color,
      x:         painters[socket.id].x,
      y:         painters[socket.id].y,
      painting:  painters[socket.id].painting,
      brushSize: painters[socket.id].brushSize,
    });
  });

  // Phone sends a tap — burst of paint
  socket.on('burst', ({ x, y, size, stamp }) => {
    if (!painters[socket.id]) return;
    io.emit('burst', {
      id:    socket.id,
      color: painters[socket.id].color,
      x, y, size: size || 40,
      stamp: stamp || null,
    });
  });

  // Clear the canvas (any painter can call this)
  socket.on('clear', () => {
    io.emit('clear');
    console.log('canvas cleared by', socket.id);
  });

  // Undo last stroke (broadcasts to display screen)
  socket.on('undo', () => {
    io.emit('undo', { id: socket.id });
    console.log('undo by', socket.id);
  });

  // Change painter color
  socket.on('change_color', ({ color }) => {
    if (!painters[socket.id]) return;
    painters[socket.id].color = color;
    broadcastPainters();
    console.log(`painter ${painters[socket.id].name} changed color to ${color}`);
  });

  socket.on('disconnect', () => {
    if (painters[socket.id]) {
      console.log('painter left:', painters[socket.id].name);
      io.emit('painter_left', { id: socket.id });
      delete painters[socket.id];
      broadcastPainters();
    }
  });
});

// ── START ────────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`MURAL running on http://localhost:${PORT}`);
  console.log(`Controller: http://${localIP}:${PORT}/controller.html`);
});
