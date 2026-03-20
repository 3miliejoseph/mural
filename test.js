const io = require('socket.io-client');
const socket = io('http://localhost:3000');

socket.on('connect', () => {
  console.log('Connected');
  socket.emit('join', { name: 'TEST' });
});

socket.on('assigned', (data) => {
  console.log('Assigned:', data);
});

socket.on('full', () => {
  console.log('Full');
});