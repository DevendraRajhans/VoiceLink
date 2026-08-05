import { sessionManager } from "../managers/sessionManager.js";

export const setupSocketHandlers = (io) => {
    io.on("connection", (socket) => {
        console.log(`✅ Client Connected: ${socket.id}`);

        socket.on("session:create", async () => {
            const sessionId = await sessionManager.createSession(socket.id);
            socket.join(sessionId);
            socket.emit("session:created", { sessionId });
            console.log(`🏠 Session created: ${sessionId} by Host ${socket.id}`);
        });

        socket.on("session:start", async () => {
            const targetSessionId = await sessionManager.setSessionActive(socket.id);
            if (targetSessionId) {
                io.to(targetSessionId).emit("session:started");
                console.log(`▶️ Session ${targetSessionId} is now ACTIVE (Host is ready)`);
            }
        });

        socket.on("session:join", async ({ sessionId, username, deviceId }) => {
            const result = await sessionManager.joinSession(sessionId, socket.id, username, deviceId);
            
            if (result.error) {
                socket.emit("session:error", { message: result.error });
                return;
            }

            socket.join(sessionId);
            socket.emit("session:joined", { sessionId, hostId: result.hostId, isActive: result.isActive });
            io.to(result.hostId).emit("participant:joined", { participantId: socket.id, username, deviceId });
            console.log(`🔗 Participant ${username} (${socket.id}) joined session ${sessionId}`);
        });

        // --- HOST MODERATION ---
        socket.on("session:kick", async ({ targetId, deviceId, sessionId }) => {
            await sessionManager.kickParticipant(sessionId, targetId, deviceId);
            io.to(targetId).emit("session:kicked");
            
            const pSocket = io.sockets.sockets.get(targetId);
            if (pSocket) pSocket.leave(sessionId);
        });

        socket.on("session:mute_remote", ({ targetId }) => {
            io.to(targetId).emit("session:mute_remote");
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
    const result = await sessionManager.leaveSession(socket.id);
            
    if (result?.destroyed) {
        console.log(`🗑️ Session ${result.sessionId} destroyed (Host left)`);
        io.to(result.sessionId).emit("session:destroyed", { message: "The host ended the session." });
        io.socketsLeave(result.sessionId);
    } else if (result?.participantLeft) {
        console.log(`👋 Participant ${result.participantLeft} left session ${result.sessionId} (Explicit: ${isExplicit})`);
        
        if (isExplicit) {
            io.to(result.hostId).emit("participant:left", { participantId: result.participantLeft });
        }
        
        const pSocket = io.sockets.sockets.get(result.participantLeft);
        if (pSocket) pSocket.leave(result.sessionId);
    }
}
