import "dotenv/config";
import http from "http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import app from "./app.js";
import { setupSocketHandlers } from "./sockets/socketHandler.js";
import { pubClient, subClient, connectRedis } from "./utils/redisClient.js";

const PORT = process.env.PORT || 5000;
const clientOrigin = (process.env.CLIENT_URL || "http://localhost:5173").trim().replace(/\/$/, "");
const server = http.createServer(app);

const io = new Server(server, {
    pingTimeout: 86400000, // 24 hours (prevents dropping background tabs like YouTube)
    pingInterval: 25000,
    cors: {
        origin: clientOrigin,
        methods: ["GET", "POST"]
    }
});

// Setup Redis and start server
const startServer = async () => {
    try {
        // Connect to Upstash Redis Database
        await connectRedis();
        
        // Attach Redis Adapter to Socket.io for horizontal scaling
        io.adapter(createAdapter(pubClient, subClient));
        console.log("🚀 Socket.IO Redis Adapter Connected");

        // Attach our isolated socket listeners
        setupSocketHandlers(io);

        server.listen(PORT, () => {
            console.log(`🚀 Server running on port ${PORT}`);
        });
    } catch (err) {
        console.error("Failed to start server:", err);
        process.exit(1);
    }
};

startServer();
