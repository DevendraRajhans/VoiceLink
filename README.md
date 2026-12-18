#  VoiceLink

VoiceLink is a MERN stack web application that allows a smartphone to be used as a wireless microphone for another device using WebRTC. The application establishes a low-latency peer-to-peer audio connection, making it useful for presentations, meetings, classrooms, and public speaking.

##  Features

-  Use a smartphone as a microphone
-  Connect to a laptop or desktop through a web browser
-  Stream live audio with low latency using WebRTC
-  Cross-platform (works on any modern browser)
-  Peer-to-peer communication
-  Fast connection using QR Code / Room ID (Planned)
-  Audio controls (Planned)
-  Multiple connection modes (Future Scope)

##  Tech Stack

### Frontend
- React.js
- HTML5
- CSS3
- JavaScript

### Backend
- Node.js
- Express.js

### Database
- Redis (Upstash)

### Real-Time Communication
- WebRTC
- Socket.IO


## ⚙️ Installation

### Clone the repository

```bash
git clone https://github.com/DevendraRajhans/VoiceLink.git
cd VoiceLink
```

### Install Frontend

```bash
cd client
npm install
```

### Install Backend

```bash
cd ../server
npm install
```

### Environment Variables

- `server/.env`:
  ```env
  PORT=5000
  CLIENT_URL=http://localhost:5173
  REDIS_URL=rediss://...
  ```
- `client/.env`:
  ```env
  VITE_SERVER_URL=http://localhost:5000
  ```

## ▶️ Running the Project

### Start Backend

```bash
cd server
npm run dev
```

### Start Frontend

```bash
cd client
npm run dev
```

The frontend will run on:

```
http://localhost:5173
```

The backend will run on:

```
http://localhost:5000
```

##  Roadmap

- [ ] Project Initialization
- [ ] User Authentication
- [ ] Room Creation & Joining
- [ ] WebRTC Audio Streaming
- [ ] QR Code Pairing
- [ ] Device Selection
- [ ] Volume Controls
- [ ] Background Audio Support
- [ ] Connection History
- [ ] Multi-device Support

##  Contributing

Contributions are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Commit your changes.
4. Push to your branch.
5. Open a Pull Request.

##  License

This project is licensed under the MIT License.

---

Made using MERN + WebRTC