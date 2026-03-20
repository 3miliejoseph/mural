# MURAL
### Community art controlled by your phone

Tilt your phone to move your brush across a shared canvas.
Everyone paints together in real time.

---

## How it works
- Open `index.html` on a big screen (laptop, TV, projector)
- Anyone can join by opening `controller.html` on their phone — no app needed
- Each painter gets a unique neon color
- **Tilt** your phone to move your brush anywhere on the canvas
- **Hold** the big button to paint
- **Tap BURST** to splatter paint from your brush position
- **Shake** your phone to clear the canvas
- Up to 10 painters simultaneously

---

## Local development

```bash
npm install
npm run dev
```

- Game screen: `http://localhost:3000`
- Controller:  `http://localhost:3000/controller.html`

**Test on your phone locally:**
Find your computer's local IP address:
- Mac: `ipconfig getifaddr en0`
- Windows: `ipconfig` → IPv4 Address

Then open `http://YOUR-IP:3000/controller.html` on your phone.
Both devices must be on the same WiFi network.

---

## Deploy to Render

1. Push this repo to GitHub
2. Go to **render.com** → New Web Service
3. Connect your GitHub repo
4. Settings:
   - **Build command:** `npm install`
   - **Start command:** `node server.js`
   - **Free tier** is fine
5. Your live URL: `https://mural.onrender.com`

The server also serves the HTML files — no separate Vercel deployment needed.
Share `https://mural.onrender.com/controller.html` for people to join.

---

## Tech stack

| Technology | Purpose |
|---|---|
| Node.js + Express | Server |
| Socket.io | Real-time WebSocket communication |
| HTML Canvas | Paint rendering on big screen |
| DeviceMotionEvent API | Phone tilt/accelerometer |
| Render | Hosting |

---

## Built for
Google Creative Fellowship — Creative Technologist role

Demonstrates: Node.js back-end, WebSocket real-time multi-device sync,
hardware interfaces (phone gyroscope/accelerometer), generative visual output,
experimental UI, community-scale interactive experience.
