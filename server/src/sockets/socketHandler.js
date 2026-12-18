import { sessionManager } from "../managers/sessionManager.js";

export const setupSocketHandlers = (io) => {
    io.on("connection", (socket) => {
        console.log(`✅ Client Connected: ${socket.id}`);

        socket.on("session:create", async () => {
            try {
                const sessionId = await sessionManager.createSession(socket.id);
                socket.join(sessionId);
                socket.emit("session:created", { sessionId });
                console.log(`🏠 Session created: ${sessionId} by Host ${socket.id}`);
            } catch (err) {
                console.error("session:create error:", err);
                socket.emit("session:error", { message: "Failed to create session." });
            }
        });

        socket.on("session:start", async () => {
            try {
                const targetSessionId = await sessionManager.setSessionActive(socket.id);
                if (targetSessionId) {
                    io.to(targetSessionId).emit("session:started");
                    console.log(`▶️ Session ${targetSessionId} is now ACTIVE (Host is ready)`);
                }
            } catch (err) {
                console.error("session:start error:", err);
            }
        });

        socket.on("session:check_status", async ({ sessionId }) => {
            try {
                if (!sessionId) return;
                const status = await sessionManager.getSessionStatus(sessionId);
                if (status.exists && status.isActive) {
                    socket.emit("session:started");
                }
            } catch (err) {
                console.error("session:check_status error:", err);
            }
        });

        socket.on("session:join", async ({ sessionId, username, deviceId }) => {
            try {
                const result = await sessionManager.joinSession(sessionId, socket.id, username, deviceId);
                
                if (result.error) {
                    socket.emit("session:error", { message: result.error });
                    return;
                }

                socket.join(sessionId);
                socket.emit("session:joined", { sessionId, hostId: result.hostId, isActive: result.isActive });
                io.to(result.hostId).emit("participant:joined", { participantId: socket.id, username, deviceId });
                console.log(`🔗 Participant ${username} (${socket.id}) joined session ${sessionId}`);
            } catch (err) {
                console.error("session:join error:", err);
                socket.emit("session:error", { message: "Failed to join session." });
            }
        });

        // --- HOST MODERATION ---
        socket.on("session:kick", async ({ targetId, deviceId, sessionId }) => {
            try {
                const hostSessionId = await sessionManager.getHostSession(socket.id);
                if (!hostSessionId || hostSessionId !== sessionId) return;

                await sessionManager.kickParticipant(sessionId, targetId, deviceId);
                io.to(targetId).emit("session:kicked");
                io.in(targetId).socketsLeave(sessionId);
            } catch (err) {
                console.error("session:kick error:", err);
            }
        });

        socket.on("session:mute_remote", async ({ targetId }) => {
            try {
                const hostSessionId = await sessionManager.getHostSession(socket.id);
                if (!hostSessionId) return;

                const isMember = await sessionManager.isParticipantInSession(hostSessionId, targetId);
                if (!isMember) return;

                io.to(targetId).emit("session:mute_remote");
            } catch (err) {
                console.error("session:mute_remote error:", err);
            }
        });
        
        socket.on("webrtc:mute_status", ({ targetId, isMuted }) => {
            io.to(targetId).emit("webrtc:mute_status", { senderId: socket.id, isMuted });
        });

        // --- WebRTC SIGNALING ---
        socket.on("webrtc:offer", ({ targetId, sdp }) => {
            io.to(targetId).emit("webrtc:offer", { senderId: socket.id, sdp });
        });

        socket.on("webrtc:answer", ({ targetId, sdp }) => {
            io.to(targetId).emit("webrtc:answer", { senderId: socket.id, sdp });
        });

        socket.on("webrtc:ice-candidate", ({ targetId, candidate }) => {
            io.to(targetId).emit("webrtc:ice-candidate", { senderId: socket.id, candidate });
        });

        socket.on("session:leave", async () => {
            await handleLeave(socket, io, true);
        });

        socket.on("disconnect", async () => {
            console.log(`❌ Client Disconnected: ${socket.id}`);
            await handleLeave(socket, io, false);
        });
    });
};

async function handleLeave(socket, io, isExplicit = false) {
    try {
        const result = await sessionManager.leaveSession(socket.id);
                
        if (result?.destroyed) {
            console.log(`🗑️ Session ${result.sessionId} destroyed (Host left)`);
            io.to(result.sessionId).emit("session:destroyed", { message: "The host ended the session." });
            io.socketsLeave(result.sessionId);
        } else if (result?.participantLeft) {
            console.log(`👋 Participant ${result.participantLeft} left session ${result.sessionId} (Explicit: ${isExplicit})`);
            if (result.hostId) {
                io.to(result.hostId).emit("participant:left", { participantId: result.participantLeft });
            }
            io.in(result.participantLeft).socketsLeave(result.sessionId);
        }
    } catch (err) {
        console.error("handleLeave error:", err);
    }
}
