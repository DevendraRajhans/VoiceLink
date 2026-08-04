import "dotenv/config"

import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";

const app = express();

app.use(cors());

const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: process.env.CLIENT_URL,
        methods: ["GET", "POST"]
    }
});

io.on("connection", (socket) => {
    console.log(" Client Connected:", socket.id);

    socket.on("disconnect", () => {
        console.log(" Client Disconnected:", socket.id);
    });
});

app.get("/", (req, res) => {
    res.send("VoiceLink Backend Running");
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
    console.log(" Server running on port 5000");
});
