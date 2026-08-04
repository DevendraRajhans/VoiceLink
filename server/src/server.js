import "dotenv/config";
import http from "http";
import { Server } from "socket.io";
import app from "./app.js";
import { setupSocketHandlers } from "./sockets/socketHandler.js";

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: process.env.CLIENT_URL || "http://localhost:5173",
        methods: ["GET", "POST"]
    }
});

// Attach our isolated socket listeners
setupSocketHandlers(io);

server.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
});
