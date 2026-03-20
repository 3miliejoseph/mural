MURAL
A communal wall painting, controlled by your phone
Open the canvas on a big screen. Scan the QR code with your phone. Paint together in real time — everyone's brush on the same wall, simultaneously.

Try it
Canvas: https://your-app.onrender.com
Controller: scan the QR code on screen, or open https://your-app.onrender.com/controller.html

Built with
Node.js · Socket.io · HTML Canvas · DeviceMotionEvent API

Run locally
bashnpm install
node server.js
Both devices must be on the same WiFi. Find your local IP (ipconfig getifaddr en0 on Mac) and open http://YOUR-IP:3000/controller.html on your phone.

## Tech stack

| Technology | Purpose |
|---|---|
| Node.js + Express | Server and static file serving |
| Socket.io | Real-time WebSocket communication |
| HTML Canvas | Wall texture, brick rendering, paint strokes |
| CSS Gradients | Sky, clouds, and atmospheric depth |
| DeviceMotionEvent API | Phone gyroscope / accelerometer |
| Canvas Composite Operations | Multiply blending so paint absorbs wall texture |
| Render | Hosting |
