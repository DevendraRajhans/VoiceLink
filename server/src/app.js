import express from "express";
import cors from "cors";

const app = express();

const clientOrigin = (process.env.CLIENT_URL || "http://localhost:5173").trim().replace(/\/$/, "");

// Configure CORS to allow requests from the React frontend
app.use(cors({
    origin: clientOrigin,
    methods: ["GET", "POST"]
}));

// Built-in middleware to parse JSON bodies
app.use(express.json());

// Basic health check route
app.get("/", (req, res) => {
    res.send("VoiceLink Backend Running");
});

export default app;