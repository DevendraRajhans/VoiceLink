import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";

const app = express();

app.use(cors());

const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: "http://localhost:5173",
        methods: ["GET", "POST"]
    }
});

io.on("connection", (socket) => {
    console.log("✅ Client Connected:", socket.id);

    socket.on("disconnect", () => {
        console.log("❌ Client Disconnected:", socket.id);
    });
});

app.get("/", (req, res) => {
    res.send("VoiceLink Backend Running");
});

server.listen(5000, () => {
    console.log("🚀 Server running on port 5000");
});